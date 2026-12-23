import random
import unittest
from datetime import datetime, timezone

from scoring import (
    analyze_insights,
    load_model,
    ml_predict,
    model_available,
    score_reports,
    score_reports_ml,
)
from train_model import generate_parsed_batch, v2_labels


NOW = datetime(2026, 11, 26, 12, tzinfo=timezone.utc)
REPORT = {
    "id": "test-1",
    "confirmCount": 2,
    "disputeCount": 0,
    "createdAt": "2026-11-26T07:00:00+07:00",
}


class ScoringTests(unittest.TestCase):
    def score(self, **changes):
        report = {**REPORT, **changes}
        return score_reports({"reports": [report]}, now=NOW)["results"][0]

    def score_many(self, reports):
        return score_reports({"reports": reports}, now=NOW)["results"]

    def test_freshness_uses_elapsed_time(self):
        self.assertEqual(self.score()["trustScore"], 2.5)
        self.assertEqual(self.score(createdAt="2026-11-25T12:00:00Z")["trustScore"], 2)
        self.assertEqual(self.score(createdAt="2026-11-24T12:00:00Z")["trustScore"], 2)
        self.assertEqual(self.score(createdAt="2026-11-27T12:00:00Z")["trustScore"], 3)

    def test_retracted_or_changed_votes_restore_visibility(self):
        self.assertTrue(self.score(disputeCount=5)["hidden"])
        self.assertFalse(self.score(disputeCount=4)["hidden"])
        self.assertFalse(self.score(confirmCount=3, disputeCount=4)["hidden"])

    def test_credibility_and_risk_flags(self):
        high = self.score(confirmCount=3, disputeCount=0)
        self.assertEqual(high["confidenceLevel"], "HIGH")
        self.assertEqual(high["riskFlags"], [])

        dup_extreme = self.score(confirmCount=0, disputeCount=0, duplicatePhoto=True, waterLevelCm=120)
        self.assertEqual(dup_extreme["confidenceLevel"], "SUSPICIOUS")
        self.assertIn("DUPLICATE_PHOTO", dup_extreme["riskFlags"])
        self.assertIn("EXTREME_WATER_LEVEL", dup_extreme["riskFlags"])

        disputed = self.score(confirmCount=1, disputeCount=3)
        self.assertEqual(disputed["confidenceLevel"], "SUSPICIOUS")
        self.assertIn("HIGH_DISPUTE_RATIO", disputed["riskFlags"])

    def test_insights_clustering_and_risk_summary(self):
        reports = [
            {
                "id": "r1",
                "latitude": 10.7475,
                "longitude": 106.6413,
                "waterLevelCm": 35,
                "confirmCount": 2,
                "disputeCount": 0,
                "createdAt": "2026-11-26T11:30:00Z",
                "address": "Hậu Giang",
            },
            {
                "id": "r2",
                "latitude": 10.7480,
                "longitude": 106.6420,
                "waterLevelCm": 45,
                "confirmCount": 3,
                "disputeCount": 0,
                "createdAt": "2026-11-26T11:45:00Z",
                "address": "Minh Phụng",
            },
            {
                "id": "r3",
                "latitude": 10.8000,
                "longitude": 106.7000,
                "waterLevelCm": 15,
                "confirmCount": 0,
                "disputeCount": 4,
                "createdAt": "2026-11-26T11:00:00Z",
                "address": "Điểm bị ẩn",
            },
        ]
        insights = analyze_insights({"reports": reports}, now=NOW)
        self.assertEqual(insights["totalActive"], 2)
        self.assertEqual(insights["severeCount"], 2)
        self.assertEqual(insights["suspiciousCount"], 1)
        self.assertEqual(insights["riskLevel"], "HIGH")
        self.assertEqual(len(insights["hotspots"]), 1)
        self.assertEqual(insights["hotspots"][0]["reportCount"], 2)
        self.assertEqual(insights["hotspots"][0]["severity"], "nang")

    def test_insights_tolerates_missing_water_level(self):
        # A5 (06/12/2026): a report without waterLevelCm used to crash
        # /insights with TypeError at scoring.py `water_level > 30` (and
        # the hotspot max()/sum() below it). Missing level means unknown
        # and counts as 0 cm for severity and hotspot stats.
        no_water = {
            "id": "r1",
            "latitude": 10.7475,
            "longitude": 106.6413,
            "confirmCount": 2,
            "disputeCount": 0,
            "createdAt": "2026-11-26T11:30:00Z",
            "address": "Hau Giang",
        }
        alone = analyze_insights({"reports": [no_water]}, now=NOW)
        self.assertEqual(alone["totalActive"], 1)
        self.assertEqual(alone["severeCount"], 0)
        self.assertEqual(alone["hotspots"], [])
        self.assertEqual(alone["riskLevel"], "MODERATE")

        with_water = {
            "id": "r2",
            "latitude": 10.7480,
            "longitude": 106.6420,
            "waterLevelCm": 45,
            "confirmCount": 3,
            "disputeCount": 0,
            "createdAt": "2026-11-26T11:45:00Z",
            "address": "Minh Phung",
        }
        clustered = analyze_insights({"reports": [no_water, with_water]}, now=NOW)
        self.assertEqual(clustered["totalActive"], 2)
        self.assertEqual(clustered["severeCount"], 1)
        self.assertEqual(clustered["riskLevel"], "HIGH")
        self.assertEqual(len(clustered["hotspots"]), 1)
        self.assertEqual(clustered["hotspots"][0]["reportCount"], 2)
        self.assertEqual(clustered["hotspots"][0]["maxWaterLevelCm"], 45)
        self.assertEqual(clustered["hotspots"][0]["avgWaterLevelCm"], 22.5)
        self.assertEqual(clustered["hotspots"][0]["severity"], "nang")

    def test_batch_preserves_order(self):
        reports = [{**REPORT, "id": "b"}, {**REPORT, "id": "a"}]
        results = score_reports({"reports": reports}, now=NOW)["results"]
        self.assertEqual([item["id"] for item in results], ["b", "a"])
        self.assertEqual(score_reports({"reports": []}), {"results": []})

    def test_invalid_inputs(self):
        for changes in (
            {"createdAt": "2026-11-26T01:00:00"},
            {"createdAt": "not-a-date"},
            {"confirmCount": True},
            {"disputeCount": -1},
            {"confirmCount": 1.5},
            {"id": " "},
            {"latitude": 100},
            {"authorPriorConfirm": -1},
            {"confirmRecent": 3},
        ):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                self.score(**changes)
        with self.assertRaises(ValueError):
            score_reports({"reports": [REPORT] * 1001}, now=NOW)

    # ---- Scoring v2: corroboration, consistency, reputation, recency ----

    def _cluster(self, main_changes, neighbour_count=2):
        base = {
            "latitude": 10.7475,
            "longitude": 106.6413,
            "waterLevelCm": 30,
            "confirmCount": 1,
            "disputeCount": 0,
            "createdAt": "2026-11-26T12:00:00Z",
        }
        main = {"id": "main", **base, **main_changes}
        neighbours = []
        for i in range(neighbour_count):
            neighbours.append(
                {
                    "id": f"nb-{i}",
                    **base,
                    "latitude": 10.7475 + 0.0004 * (i + 1),
                    "longitude": 106.6413 + 0.0004 * (i + 1),
                    "createdAt": "2026-11-26T11:40:00Z",
                }
            )
        return self.score_many([main, *neighbours])

    def test_corroboration_boosts_trust_and_relaxes_hide_threshold(self):
        alone = self.score(confirmCount=2, disputeCount=0)
        self.assertEqual(alone["nearbyCount"], 0)
        self.assertEqual(alone["trustScore"], 2.5)

        clustered = self._cluster({"confirmCount": 2, "disputeCount": 0})
        main = clustered[0]
        self.assertEqual(main["nearbyCount"], 2)
        self.assertIn("CORROBORATED", main["riskFlags"])
        # balance 2 + freshness 1.0 (just created) + 0.5 corroboration + 0.5 burst
        self.assertEqual(main["trustScore"], 4.0)

        # Balance -3 hides a lone report, but not one backed by 2 neighbours.
        self.assertTrue(self.score(confirmCount=1, disputeCount=4)["hidden"])
        backed = self._cluster({"confirmCount": 1, "disputeCount": 4})[0]
        self.assertFalse(backed["hidden"])
        # Balance -5 still hides even a corroborated report.
        self.assertTrue(self._cluster({"confirmCount": 0, "disputeCount": 5})[0]["hidden"])

    def test_inconsistent_water_level_flagged_and_penalised(self):
        clustered = self._cluster(
            {"waterLevelCm": 90, "confirmCount": 1, "disputeCount": 0}, neighbour_count=3
        )
        main = clustered[0]
        self.assertIn("INCONSISTENT_WATER_LEVEL", main["riskFlags"])
        # trust = balance 1 + freshness 1.0 + 1.0 corroboration - 0.5 inconsistency
        self.assertEqual(main["trustScore"], 2.5)
        # Neighbours at 30 cm stay consistent (median of their neighbours is 30).
        self.assertNotIn("INCONSISTENT_WATER_LEVEL", clustered[1]["riskFlags"])

    def test_author_reputation_adjusts_trust(self):
        trusted = self.score(authorPriorConfirm=6, authorPriorDispute=0)
        self.assertEqual(trusted["authorReputation"], "TRUSTED")
        self.assertEqual(trusted["trustScore"], 3.0)

        unreliable = self.score(authorPriorConfirm=1, authorPriorDispute=5)
        self.assertEqual(unreliable["authorReputation"], "UNRELIABLE")
        self.assertEqual(unreliable["trustScore"], 2.0)
        self.assertIn("UNRELIABLE_AUTHOR", unreliable["riskFlags"])

        new_author = self.score(authorPriorConfirm=1, authorPriorDispute=1)
        self.assertEqual(new_author["authorReputation"], "NEW")
        self.assertEqual(new_author["trustScore"], 2.5)

    def test_recent_votes_weigh_more_than_old_votes(self):
        # 4 old disputes weigh only half: weighted balance -2 -> visible.
        old_disputes = self.score(confirmCount=0, disputeCount=4, confirmRecent=0, disputeRecent=0)
        self.assertFalse(old_disputes["hidden"])
        self.assertEqual(old_disputes["trustScore"], -1.5)
        # Same 4 disputes, all recent: weighted balance -4 -> hidden.
        fresh_disputes = self.score(confirmCount=0, disputeCount=4, confirmRecent=0, disputeRecent=4)
        self.assertTrue(fresh_disputes["hidden"])
        # New confirms can rescue an old-disputed report.
        rescued = self.score(confirmCount=2, disputeCount=4, confirmRecent=2, disputeRecent=0)
        self.assertFalse(rescued["hidden"])


class MLTests(unittest.TestCase):
    """Scoring v3: the trained model (logistic regression, model.json)."""

    def score_ml(self, **changes):
        report = {**REPORT, **changes}
        return score_reports_ml({"reports": [report]}, now=NOW)["results"][0]

    def _cluster_ml(self, main_changes, neighbour_count=2):
        base = {
            "latitude": 10.7475,
            "longitude": 106.6413,
            "waterLevelCm": 30,
            "confirmCount": 1,
            "disputeCount": 0,
            "createdAt": "2026-11-26T12:00:00Z",
        }
        main = {"id": "main", **base, **main_changes}
        neighbours = []
        for i in range(neighbour_count):
            neighbours.append(
                {
                    "id": f"nb-{i}",
                    **base,
                    "latitude": 10.7475 + 0.0004 * (i + 1),
                    "longitude": 106.6413 + 0.0004 * (i + 1),
                    "createdAt": "2026-11-26T11:40:00Z",
                }
            )
        return score_reports_ml({"reports": [main, *neighbours]}, now=NOW)["results"]

    def test_model_file_loads(self):
        self.assertTrue(model_available())
        model = load_model()
        self.assertEqual(model["version"], "v3")
        self.assertEqual(len(model["features"]), 10)
        self.assertEqual(len(model["credibility"]["weights"]), 10)
        self.assertEqual(len(model["hidden"]["weights"]), 10)
        self.assertTrue(0.0 < model["hidden"]["threshold"] < 1.0)
        self.assertIn("metrics", model)

    def test_ml_agrees_with_v2_on_clear_cases(self):
        # Lone report with 5 disputes and no confirms is hidden by both engines.
        lone = self.score_ml(disputeCount=5)
        self.assertTrue(lone["hidden"])
        self.assertEqual(lone["confidenceLevel"], "SUSPICIOUS")
        # Strong confirms, no disputes: visible with positive trust.
        strong = self.score_ml(confirmCount=5)
        self.assertFalse(strong["hidden"])
        self.assertGreater(strong["trustScore"], 0)
        self.assertEqual(strong["confidenceLevel"], "HIGH")
        # Corroborated report survives 4 disputes vs 1 confirm; unbacked does not.
        backed = self._cluster_ml({"confirmCount": 1, "disputeCount": 4})[0]
        self.assertFalse(backed["hidden"])
        crushed = self._cluster_ml({"confirmCount": 0, "disputeCount": 5})[0]
        self.assertTrue(crushed["hidden"])
        # Same shape as the v2 result, with the model named in the reason.
        self.assertIn("nearbyCount", backed)
        self.assertIn("Model", backed["aiReason"])

    def test_ml_heldout_accuracy(self):
        # Fresh synthetic scenarios the model never trained on (seed 999).
        rng = random.Random(999)
        correct_cred = correct_hid = total = 0
        for _ in range(300):
            parsed = generate_parsed_batch(rng, NOW)
            cred_label, hid_label = v2_labels(parsed, 0, NOW)
            p_cred, _p_hid, _trust, hidden = ml_predict(parsed, 0, NOW)
            correct_cred += int((p_cred >= 0.5) == bool(cred_label))
            correct_hid += int(hidden == bool(hid_label))
            total += 1
        self.assertGreaterEqual(correct_cred / total, 0.80)
        self.assertGreaterEqual(correct_hid / total, 0.90)

    def test_ml_missing_model_raises_instead_of_silently_using_rules(self):
        import scoring

        saved_cache, saved_tried = scoring._MODEL_CACHE, scoring._MODEL_TRIED
        try:
            scoring._MODEL_CACHE = None
            scoring._MODEL_TRIED = True
            with self.assertRaises(RuntimeError):
                score_reports_ml({"reports": [REPORT]}, now=NOW)
        finally:
            scoring._MODEL_CACHE, scoring._MODEL_TRIED = saved_cache, saved_tried

    def test_onsite_confirm_and_cleared_signals_in_v2_and_v3(self):
        base_v2 = score_reports({"reports": [REPORT]}, now=NOW)["results"][0]
        onsite_v2 = score_reports({"reports": [{**REPORT, "onsiteConfirmCount": 2}]}, now=NOW)["results"][0]
        self.assertEqual(onsite_v2["trustScore"], round(base_v2["trustScore"] + 0.5, 3))
        self.assertIn("ONSITE_CONFIRMED", onsite_v2["riskFlags"])
        self.assertEqual(onsite_v2["scoreBreakdown"]["onsiteBonus"], 0.5)

        cleared_v2 = score_reports({"reports": [{**REPORT, "onsiteClearedCount": 3, "onsiteConfirmCount": 1}]}, now=NOW)["results"][0]
        self.assertIn("ONSITE_CONFIRMED", cleared_v2["riskFlags"])
        self.assertIn("ONSITE_CLEARED_SIGNAL", cleared_v2["riskFlags"])
        self.assertEqual(cleared_v2["scoreBreakdown"]["onsiteBonus"], 0.0)

        base_ml = self.score_ml()
        onsite_ml = self.score_ml(onsiteConfirmCount=1)
        self.assertIn("ONSITE_CONFIRMED", onsite_ml["riskFlags"])
        self.assertEqual(onsite_ml["scoreBreakdown"]["onsiteBonus"], 0.5)
        self.assertGreaterEqual(onsite_ml["trustScore"], base_ml["trustScore"])

    def test_ml_explain_mathematical_consistency(self):
        import math
        res = self.score_ml(confirmCount=4, disputeCount=1)
        bd = res["scoreBreakdown"]
        self.assertEqual(bd["engine"], "ml")
        self.assertEqual(len(bd["contributions"]), 10)
        self.assertEqual(len(bd["topFactors"]), 3)
        z = bd["bias"] + sum(item["contribution"] for item in bd["contributions"])
        p_reconstructed = 1.0 / (1.0 + math.exp(-z))
        self.assertAlmostEqual(p_reconstructed, bd["credibilityProbability"], places=3)
        sorted_top = sorted(bd["contributions"], key=lambda item: abs(item["contribution"]), reverse=True)[:3]
        self.assertEqual([x["feature"] for x in bd["topFactors"]], [x["feature"] for x in sorted_top])

    def test_insights_bfs_clustering_order_independent(self):
        # Chain A - B - C where A-B = 400m, B-C = 400m, A-C = 800m (> 650m).
        a = {"id": "a", "latitude": 10.7475, "longitude": 106.6413, "waterLevelCm": 35, "confirmCount": 2, "disputeCount": 0, "createdAt": "2026-11-26T11:30:00Z"}
        b = {"id": "b", "latitude": 10.7511, "longitude": 106.6413, "waterLevelCm": 40, "confirmCount": 2, "disputeCount": 0, "createdAt": "2026-11-26T11:35:00Z"}
        c = {"id": "c", "latitude": 10.7547, "longitude": 106.6413, "waterLevelCm": 25, "confirmCount": 2, "disputeCount": 0, "createdAt": "2026-11-26T11:40:00Z"}
        res1 = analyze_insights({"reports": [a, b, c]}, now=NOW)
        res2 = analyze_insights({"reports": [c, a, b]}, now=NOW)
        self.assertEqual(len(res1["hotspots"]), 1)
        self.assertEqual(res1["hotspots"][0]["reportCount"], 3)
        self.assertEqual(len(res2["hotspots"]), 1)
        self.assertEqual(res2["hotspots"][0]["reportCount"], 3)


if __name__ == "__main__":
    unittest.main()
