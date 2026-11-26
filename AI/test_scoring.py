import unittest
from datetime import datetime, timezone

from scoring import analyze_insights, score_reports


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
        ):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                self.score(**changes)
        with self.assertRaises(ValueError):
            score_reports({"reports": [REPORT] * 1001}, now=NOW)
