"""Community verification, credibility analysis, freshness rules, and spatial hotspot insights.

Scoring v2 (26/11/2026) — trust is no longer just raw votes + age. Each report is
judged with five signals:

1. Votes with recency weighting: a vote cast in the last 6 hours counts fully,
   older votes count half. Fresh community consensus outweighs stale votes, so
   a report disputed long ago can recover when new confirms arrive.
2. Corroboration: independent reports within 650 m in the last 24 h back each
   other up (+0.5 trust, +0.5 more when at least 2 neighbours arrived within
   3 h). A corroborated report needs a stronger opposition to be hidden
   (balance <= -5 instead of -3).
3. Water-level consistency: a report whose water level deviates more than
   25 cm from the median of its neighbours is flagged INCONSISTENT_WATER_LEVEL
   and loses 0.5 trust.
4. Author reputation: the author's earlier reports' vote history
   (authorPriorConfirm / authorPriorDispute) gives NEW / TRUSTED / MIXED /
   UNRELIABLE with a -0.5..+0.5 adjustment.
5. Freshness: unchanged — linear decay from 1 at creation to 0 after 24 h.

All new inputs are optional with safe defaults, so old callers that only send
votes + createdAt get exactly the v1 behaviour.

Scoring v3 (26/11/2026) — a trained model replaces the hand-written trust
formula on the /score path (see train_model.py). Two logistic regressions
(pure Python, no dependencies) learn from synthetic scenarios labelled by
the v2 rules: one predicts credibility (mapped to trustScore), one predicts
hidden. Every signal is continuous, so the 650 m / 25 cm / 6 h cliffs are
gone. Risk flags and the /insights clustering still use the v2 rules, and
when model.json is missing the service falls back to v2 entirely.
"""

import json
import math
import os
import statistics
from datetime import datetime, timezone


MAX_REPORTS = 1000
FRESHNESS_SECONDS = 24 * 60 * 60
CLUSTER_RADIUS_M = 650.0
RECENT_VOTE_SECONDS = 6 * 60 * 60
NEARBY_WINDOW_SECONDS = 24 * 60 * 60
BURST_WINDOW_SECONDS = 3 * 60 * 60
WATER_DEVIATION_CM = 25
HIDE_THRESHOLD = -3
HIDE_THRESHOLD_CORROBORATED = -5


# ---- Scoring v3: trained model (logistic regression, see train_model.py) ----
# Same 10 signals as v2, but every signal is continuous: corroboration decays
# with distance and time instead of flipping at 650 m / 24 h, and water
# deviation is a ratio instead of a 25 cm cliff. The weights live in
# model.json (trained offline); when the file is missing or invalid the
# service falls back to the v2 rules, so scoring never breaks.
ML_FEATURES = (
    "balance",
    "log_confirm",
    "log_dispute",
    "freshness",
    "nearby_weight",
    "nearest_dist",
    "water_dev",
    "reputation",
    "duplicate",
    "water",
)
ML_MODEL_FILE = "model.json"
_MODEL_CACHE = None
_MODEL_TRIED = False


def _model_path():
    here = os.path.dirname(os.path.abspath(__file__))
    return os.path.join(here, ML_MODEL_FILE)


def load_model():
    """Load model.json once; return None when it is missing or invalid."""
    global _MODEL_CACHE, _MODEL_TRIED
    if _MODEL_TRIED:
        return _MODEL_CACHE
    _MODEL_TRIED = True
    try:
        with open(_model_path(), encoding="utf-8") as handle:
            data = json.load(handle)
        if data.get("features") != list(ML_FEATURES):
            raise ValueError("model features do not match ML_FEATURES")
        for head in ("credibility", "hidden"):
            weights = data[head]["weights"]
            if len(weights) != len(ML_FEATURES) or len(data["mean"]) != len(ML_FEATURES):
                raise ValueError("model weights do not match feature count")
        if not 0.0 < data["hidden"]["threshold"] < 1.0:
            raise ValueError("model hidden threshold out of range")
        _MODEL_CACHE = data
    except (OSError, ValueError, KeyError, TypeError):
        _MODEL_CACHE = None
    return _MODEL_CACHE


def model_available():
    return load_model() is not None


def ml_features(parsed, index, now):
    """Continuous features for the trained model, from one parsed report."""
    target = parsed[index]
    age_seconds = max(0.0, (now - target["created_at"]).total_seconds())
    freshness = max(0.0, 1.0 - age_seconds / FRESHNESS_SECONDS)
    balance = weighted_balance(
        target["confirm"], target["dispute"],
        target["confirm_recent"], target["dispute_recent"],
    )
    _reputation, reputation_bonus = author_reputation(
        target["prior_confirm"], target["prior_dispute"]
    )
    nearby_count, _burst_count, nearby_median_water = nearby_stats(parsed, index)
    nearby_weight = 0.0
    nearest_dist = 2.0  # 2.0 = no neighbour within range
    if target["latitude"] is not None and target["longitude"] is not None:
        for j, other in enumerate(parsed):
            if j == index or other["status"] != "ACTIVE":
                continue
            if other["latitude"] is None or other["longitude"] is None:
                continue
            dt_hours = abs((target["created_at"] - other["created_at"]).total_seconds()) / 3600.0
            if dt_hours > 24.0:
                continue
            dist = haversine_m(
                target["latitude"], target["longitude"],
                other["latitude"], other["longitude"],
            )
            if dist > 1500.0:
                continue
            nearby_weight += math.exp(-dist / 650.0) * math.exp(-dt_hours / 24.0)
            nearest_dist = min(nearest_dist, dist / 650.0)
    nearby_weight = min(nearby_weight, 3.0)
    if target["water_level"] is not None and nearby_median_water is not None:
        water_dev = min(abs(target["water_level"] - nearby_median_water) / WATER_DEVIATION_CM, 3.0)
    else:
        water_dev = 0.0
    water = 0.0 if target["water_level"] is None else min(target["water_level"] / 100.0, 1.5)
    return [
        balance,
        math.log1p(target["confirm"]),
        math.log1p(target["dispute"]),
        freshness,
        nearby_weight,
        nearest_dist,
        water_dev,
        reputation_bonus,
        1.0 if target["duplicate_photo"] else 0.0,
        water,
    ]


def ml_predict(parsed, index, now):
    """Return (p_credibility, p_hidden, trust_score, hidden) from the model.

    Raises RuntimeError when no model is loaded; callers fall back to v2.
    """
    model = load_model()
    if model is None:
        raise RuntimeError("trained model is not available")

    feats = ml_features(parsed, index, now)

    def _prob(head):
        z = head["bias"]
        for weight, mean, std, value in zip(head["weights"], model["mean"], model["std"], feats):
            z += weight * ((value - mean) / std if std else 0.0)
        if z >= 0:
            return 1.0 / (1.0 + math.exp(-z))
        exp_z = math.exp(z)
        return exp_z / (1.0 + exp_z)

    p_cred = _prob(model["credibility"])
    p_hid = _prob(model["hidden"])
    trust = round((p_cred - 0.5) * 10.0, 3)
    hidden = p_hid >= model["hidden"]["threshold"]
    return p_cred, p_hid, trust, hidden


def _ml_confidence(p_cred, *, confirm, dispute, duplicate_photo, water_level, inconsistent):
    """Confidence from the model probability, with hard-evidence overrides."""
    if (
        (dispute >= 2 and dispute > confirm)
        or (duplicate_photo and confirm == 0 and (water_level or 0) >= 80)
        or (inconsistent and confirm == 0)
    ):
        return "SUSPICIOUS"
    if p_cred >= 0.8:
        return "HIGH"
    if p_cred >= 0.55:
        return "MEDIUM"
    if p_cred >= 0.35:
        return "LOW"
    return "SUSPICIOUS"


def _ml_reason(p_cred, trust, risk_flags, *, nearby_count, inconsistent,
               water_level, nearby_median_water, reputation,
               onsite_confirm=0, onsite_cleared=0):
    parts = [f"Model huấn luyện chấm độ tin cậy {p_cred:.0%} (điểm {trust})"]
    if nearby_count >= 2:
        parts.append(f"có {nearby_count} báo cáo độc lập khác cùng khu vực củng cố")
    if "ONSITE_CONFIRMED" in risk_flags:
        parts.append(f"có {onsite_confirm} lượt xác nhận đang ngập tại chỗ (GPS <= 200 m)")
    if "ONSITE_CLEARED_SIGNAL" in risk_flags:
        parts.append(f"có {onsite_cleared} lượt báo đã rút nước tại chỗ")
    if inconsistent:
        parts.append(
            f"mức nước lệch {abs(water_level - nearby_median_water):.0f} cm "
            f"so với trung vị khu vực ({nearby_median_water:.0f} cm)"
        )
    if "DUPLICATE_PHOTO" in risk_flags:
        parts.append("ảnh trùng SHA-256 với báo cáo khác")
    if reputation == "TRUSTED":
        parts.append("tác giả có lịch sử báo cáo được xác nhận tốt")
    elif reputation == "UNRELIABLE":
        parts.append("tác giả có lịch sử báo cáo bị phản đối nhiều")
    return "; ".join(parts)


def _onsite_adjustment(onsite_confirm, onsite_cleared):
    """Trust adjustment from GPS-verified onsite confirmations (<= 200 m)."""
    bonus = 0.5 if onsite_confirm >= 1 else 0.0
    penalty = 0.5 if (onsite_cleared >= 2 and onsite_cleared > onsite_confirm) else 0.0
    return bonus - penalty


def ml_explain(parsed, index, now):
    """Feature-level contribution breakdown for the credibility logistic head."""
    model = load_model()
    if model is None:
        raise RuntimeError("trained model is not available")
    feats = ml_features(parsed, index, now)

    def _prob(head):
        z = head["bias"]
        for weight, mean, std, value in zip(head["weights"], model["mean"], model["std"], feats):
            z += weight * ((value - mean) / std if std else 0.0)
        if z >= 0:
            return 1.0 / (1.0 + math.exp(-z))
        exp_z = math.exp(z)
        return exp_z / (1.0 + exp_z)

    p_cred = _prob(model["credibility"])
    p_hid = _prob(model["hidden"])
    contributions = []
    for name, weight, mean, std, value in zip(
        ML_FEATURES, model["credibility"]["weights"], model["mean"], model["std"], feats
    ):
        z_val = (value - mean) / std if std else 0.0
        contributions.append({
            "feature": name,
            "value": round(value, 4),
            "contribution": round(weight * z_val, 4),
        })
    top_factors = sorted(contributions, key=lambda item: abs(item["contribution"]), reverse=True)[:3]
    return {
        "engine": "ml",
        "credibilityProbability": round(p_cred, 4),
        "hiddenProbability": round(p_hid, 4),
        "bias": round(model["credibility"]["bias"], 4),
        "contributions": contributions,
        "topFactors": top_factors,
    }


def vote_count(report, field):
    value = report.get(field)
    if type(value) is not int or not 0 <= value <= 2_147_483_647:
        raise ValueError(f"{field} must be a nonnegative 32-bit integer")
    return value


def optional_vote_count(report, field, default=None):
    """Optional vote-like field. Missing/None means "no information" -> default."""
    value = report.get(field)
    if value is None:
        return default
    if type(value) is not int or not 0 <= value <= 2_147_483_647:
        raise ValueError(f"{field} must be a nonnegative 32-bit integer")
    return value


def optional_coord(report, field, low, high):
    value = report.get(field)
    if value is None:
        return None
    if not isinstance(value, (int, float)) or isinstance(value, bool) or not low <= value <= high:
        raise ValueError(f"{field} must be a number between {low} and {high}")
    return float(value)


def parse_timestamp(timestamp, field_name):
    if not isinstance(timestamp, str):
        raise ValueError(f"{field_name} must be a timestamp")
    if timestamp.endswith("Z"):
        timestamp = timestamp[:-1] + "+00:00"
    try:
        parsed = datetime.fromisoformat(timestamp)
        if parsed.tzinfo is None:
            raise ValueError("missing time zone")
        return parsed
    except ValueError:
        raise ValueError(f"{field_name} must include an ISO 8601 date, time and offset") from None


def haversine_m(lat1, lng1, lat2, lng2):
    r = 6_371_000.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))


def weighted_balance(confirm, dispute, confirm_recent, dispute_recent):
    """Recent votes (last 6 h) weigh 1.0, older votes weigh 0.5.

    When the caller sends no recency split, every vote counts as recent,
    so the result equals the plain balance.
    """
    confirm_recent = confirm if confirm_recent is None else confirm_recent
    dispute_recent = dispute if dispute_recent is None else dispute_recent
    if confirm_recent > confirm or dispute_recent > dispute:
        raise ValueError("recent votes cannot exceed total votes")
    old_confirm = confirm - confirm_recent
    old_dispute = dispute - dispute_recent
    return (confirm_recent + 0.5 * old_confirm) - (dispute_recent + 0.5 * old_dispute)


def author_reputation(prior_confirm, prior_dispute):
    """Author track record from their earlier reports (excluding this one).

    Returns (label, trust_adjustment). Fewer than 3 prior votes -> NEW (neutral).
    """
    total = prior_confirm + prior_dispute
    if total < 3:
        return "NEW", 0.0
    if prior_dispute >= 3 and prior_dispute > prior_confirm:
        return "UNRELIABLE", -0.5
    if prior_confirm >= 5 and prior_dispute == 0:
        return "TRUSTED", 0.5
    if prior_confirm > prior_dispute:
        return "MIXED", 0.25
    return "MIXED", 0.0


def hide_threshold(nearby_count):
    """Adaptive hide threshold: corroborated reports need stronger opposition."""
    return HIDE_THRESHOLD_CORROBORATED if nearby_count >= 2 else HIDE_THRESHOLD


def is_hidden(balance, nearby_count):
    return balance <= hide_threshold(nearby_count)


def nearby_stats(parsed, index):
    """Corroboration of one report against the rest of the batch.

    Neighbours are other ACTIVE reports within 650 m created at most 24 h
    apart. burst = neighbours created at most 3 h apart (same rain event).
    Returns (nearby_count, burst_count, nearby_median_water or None).
    """
    target = parsed[index]
    if target["latitude"] is None or target["longitude"] is None:
        return 0, 0, None
    neighbours = []
    for j, other in enumerate(parsed):
        if j == index or other["status"] != "ACTIVE":
            continue
        if other["latitude"] is None or other["longitude"] is None:
            continue
        if abs((target["created_at"] - other["created_at"]).total_seconds()) > NEARBY_WINDOW_SECONDS:
            continue
        if haversine_m(target["latitude"], target["longitude"], other["latitude"], other["longitude"]) > CLUSTER_RADIUS_M:
            continue
        neighbours.append(other)
    if not neighbours:
        return 0, 0, None
    burst = sum(
        1 for other in neighbours
        if abs((target["created_at"] - other["created_at"]).total_seconds()) <= BURST_WINDOW_SECONDS
    )
    waters = [other["water_level"] for other in neighbours if other["water_level"] is not None]
    median_water = statistics.median(waters) if waters else None
    return len(neighbours), burst, median_water


def assess_credibility(confirm, dispute, freshness, *, duplicate_photo=False, water_level=None,
                       status="ACTIVE", nearby_count=0, burst_count=0, nearby_median_water=None,
                       reputation="NEW", reputation_bonus=0.0, balance=None,
                       onsite_confirm=0, onsite_cleared=0):
    if balance is None:
        balance = confirm - dispute
    hidden = is_hidden(balance, nearby_count)
    inconsistent = (
        water_level is not None
        and nearby_median_water is not None
        and abs(water_level - nearby_median_water) > WATER_DEVIATION_CM
    )
    risk_flags = []
    if duplicate_photo:
        risk_flags.append("DUPLICATE_PHOTO")
    if water_level is not None and water_level >= 80:
        risk_flags.append("EXTREME_WATER_LEVEL")
    if dispute >= 2 and dispute > confirm:
        risk_flags.append("HIGH_DISPUTE_RATIO")
    if status == "RESOLVED":
        risk_flags.append("RESOLVED")
    if nearby_count >= 2:
        risk_flags.append("CORROBORATED")
    if onsite_confirm >= 1:
        risk_flags.append("ONSITE_CONFIRMED")
    if onsite_cleared >= 2 and onsite_cleared > onsite_confirm:
        risk_flags.append("ONSITE_CLEARED_SIGNAL")
    if inconsistent:
        risk_flags.append("INCONSISTENT_WATER_LEVEL")
    if reputation == "UNRELIABLE":
        risk_flags.append("UNRELIABLE_AUTHOR")

    if (hidden or (dispute >= 2 and dispute > confirm)
            or (duplicate_photo and confirm == 0 and (water_level or 0) >= 80)
            or (inconsistent and confirm == 0)):
        confidence = "SUSPICIOUS"
    elif (confirm >= 2 and balance >= 2 and not duplicate_photo) or (
            confirm >= 1 and balance >= 1 and nearby_count >= 2 and not duplicate_photo):
        confidence = "HIGH"
    elif confirm >= 1 or freshness >= 0.5:
        confidence = "MEDIUM"
    else:
        confidence = "LOW"

    reasons = []
    if status == "RESOLVED":
        reasons.append("Đã đánh dấu rút nước")
    if hidden:
        reasons.append("Bị cộng đồng phản đối nhiều nên tự động ẩn")
    elif confidence == "HIGH":
        reasons.append(f"Được cộng đồng xác nhận cao (+{confirm}/-{dispute})")
    elif confidence == "SUSPICIOUS":
        reasons.append("Có dấu hiệu bất thường cần kiểm chứng thêm")
    elif confirm == 0 and dispute == 0:
        reasons.append("Chưa có lượt xác minh cộng đồng")
    else:
        reasons.append(f"Mức đồng thuận hiện tại (+{confirm}/-{dispute})")

    if duplicate_photo:
        reasons.append("ảnh trùng SHA-256 với báo cáo khác")
    if water_level is not None and water_level >= 80:
        reasons.append(f"mức nước báo cao bất thường ({water_level} cm)")
    if nearby_count >= 2:
        reasons.append(f"có {nearby_count} báo cáo độc lập khác cùng khu vực củng cố")
    if onsite_confirm >= 1:
        reasons.append(f"có {onsite_confirm} lượt xác nhận đang ngập tại chỗ (GPS <= 200 m)")
    if onsite_cleared >= 2 and onsite_cleared > onsite_confirm:
        reasons.append(f"có {onsite_cleared} lượt báo đã rút nước tại chỗ")
    if inconsistent:
        reasons.append(
            f"mức nước lệch {abs(water_level - nearby_median_water):.0f} cm so với trung vị khu vực "
            f"({nearby_median_water:.0f} cm)"
        )
    if reputation == "TRUSTED":
        reasons.append("tác giả có lịch sử báo cáo được xác nhận tốt")
    elif reputation == "UNRELIABLE":
        reasons.append("tác giả có lịch sử báo cáo bị phản đối nhiều")

    return confidence, risk_flags, "; ".join(reasons)


def _parse_report(report, index, *, require_location=False):
    if not isinstance(report, dict):
        raise ValueError(f"reports[{index}] must be an object")
    report_id = report.get("id")
    if not isinstance(report_id, str) or not report_id.strip() or len(report_id) > 128:
        raise ValueError(f"reports[{index}].id must be a string of 1 to 128 characters")
    created_at = parse_timestamp(report.get("createdAt"), f"reports[{index}].createdAt")
    confirm = vote_count(report, "confirmCount")
    dispute = vote_count(report, "disputeCount")
    confirm_recent = optional_vote_count(report, "confirmRecent")
    dispute_recent = optional_vote_count(report, "disputeRecent")
    water_level = report.get("waterLevelCm")
    if water_level is not None and (type(water_level) is not int or not 0 <= water_level <= 500):
        raise ValueError(f"reports[{index}].waterLevelCm must be an integer between 0 and 500")
    status = report.get("status", "ACTIVE")
    if status not in ("ACTIVE", "RESOLVED"):
        raise ValueError(f"reports[{index}].status must be ACTIVE or RESOLVED")
    latitude = optional_coord(report, "latitude", -90, 90)
    longitude = optional_coord(report, "longitude", -180, 180)
    if require_location and (latitude is None or longitude is None):
        raise ValueError(f"reports[{index}].latitude/longitude are required")
    prior_confirm = optional_vote_count(report, "authorPriorConfirm", 0)
    prior_dispute = optional_vote_count(report, "authorPriorDispute", 0)
    onsite_confirm = optional_vote_count(report, "onsiteConfirmCount", 0)
    onsite_cleared = optional_vote_count(report, "onsiteClearedCount", 0)
    return {
        "id": report_id,
        "confirm": confirm,
        "dispute": dispute,
        "confirm_recent": confirm_recent,
        "dispute_recent": dispute_recent,
        "created_at": created_at,
        "water_level": water_level,
        "status": status,
        "duplicate_photo": bool(report.get("duplicatePhoto", False)),
        "latitude": latitude,
        "longitude": longitude,
        "prior_confirm": prior_confirm,
        "prior_dispute": prior_dispute,
        "onsite_confirm": onsite_confirm,
        "onsite_cleared": onsite_cleared,
        "address": str(report.get("address") or "")[:120],
    }


def score_reports(payload, *, now=None):
    reports = payload.get("reports") if isinstance(payload, dict) else None
    if not isinstance(reports, list) or len(reports) > MAX_REPORTS:
        raise ValueError(f"reports must be an array with at most {MAX_REPORTS} items")

    now = now or datetime.now(timezone.utc)
    parsed = [_parse_report(report, i) for i, report in enumerate(reports)]

    results = []
    for index, report in enumerate(parsed):
        age_seconds = max(0, (now - report["created_at"]).total_seconds())
        freshness = max(0.0, 1 - age_seconds / FRESHNESS_SECONDS)
        balance = weighted_balance(
            report["confirm"], report["dispute"],
            report["confirm_recent"], report["dispute_recent"],
        )
        nearby_count, burst_count, nearby_median_water = nearby_stats(parsed, index)
        reputation, reputation_bonus = author_reputation(
            report["prior_confirm"], report["prior_dispute"]
        )
        inconsistent = (
            report["water_level"] is not None
            and nearby_median_water is not None
            and abs(report["water_level"] - nearby_median_water) > WATER_DEVIATION_CM
        )
        corroboration_bonus = (0.5 if nearby_count >= 2 else 0.0) + (0.5 if burst_count >= 2 else 0.0)
        onsite_bonus = _onsite_adjustment(report["onsite_confirm"], report["onsite_cleared"])
        inconsistency_penalty = -0.5 if inconsistent else 0.0
        trust = balance + freshness + corroboration_bonus + reputation_bonus + onsite_bonus + inconsistency_penalty

        confidence, risk_flags, ai_reason = assess_credibility(
            report["confirm"],
            report["dispute"],
            freshness,
            duplicate_photo=report["duplicate_photo"],
            water_level=report["water_level"],
            status=report["status"],
            nearby_count=nearby_count,
            burst_count=burst_count,
            nearby_median_water=nearby_median_water,
            reputation=reputation,
            reputation_bonus=reputation_bonus,
            balance=balance,
            onsite_confirm=report["onsite_confirm"],
            onsite_cleared=report["onsite_cleared"],
        )

        results.append(
            {
                "id": report["id"],
                "trustScore": round(trust, 3),
                "hidden": is_hidden(balance, nearby_count),
                "confidenceLevel": confidence,
                "riskFlags": risk_flags,
                "aiReason": ai_reason,
                "nearbyCount": nearby_count,
                "authorReputation": reputation,
                "scoreBreakdown": {
                    "engine": "rules",
                    "weightedBalance": round(balance, 3),
                    "freshness": round(freshness, 3),
                    "corroborationBonus": corroboration_bonus,
                    "reputationBonus": reputation_bonus,
                    "onsiteBonus": onsite_bonus,
                    "inconsistencyPenalty": inconsistency_penalty,
                },
            }
        )
    return {"results": results}


def score_reports_ml(payload, *, now=None):
    """Score with the trained model (v3). Same result shape as score_reports.

    trustScore comes from the credibility probability ((p - 0.5) * 10) and
    hidden from the hidden probability against the tuned threshold. Risk
    flags still come from the v2 rules (they are hard evidence, not learned).
    Raises RuntimeError when no model is loaded; server.py then uses v2.
    """
    if load_model() is None:
        raise RuntimeError("trained model is not available")
    reports = payload.get("reports") if isinstance(payload, dict) else None
    if not isinstance(reports, list) or len(reports) > MAX_REPORTS:
        raise ValueError(f"reports must be an array with at most {MAX_REPORTS} items")

    now = now or datetime.now(timezone.utc)
    parsed = [_parse_report(report, i) for i, report in enumerate(reports)]

    results = []
    for index, report in enumerate(parsed):
        age_seconds = max(0, (now - report["created_at"]).total_seconds())
        freshness = max(0.0, 1 - age_seconds / FRESHNESS_SECONDS)
        balance = weighted_balance(
            report["confirm"], report["dispute"],
            report["confirm_recent"], report["dispute_recent"],
        )
        nearby_count, burst_count, nearby_median_water = nearby_stats(parsed, index)
        reputation, reputation_bonus = author_reputation(
            report["prior_confirm"], report["prior_dispute"]
        )
        inconsistent = (
            report["water_level"] is not None
            and nearby_median_water is not None
            and abs(report["water_level"] - nearby_median_water) > WATER_DEVIATION_CM
        )
        p_cred, _p_hid, trust, hidden = ml_predict(parsed, index, now)
        onsite_bonus = _onsite_adjustment(report["onsite_confirm"], report["onsite_cleared"])
        if onsite_bonus != 0.0:
            trust = round(max(-5.0, min(5.0, trust + onsite_bonus)), 3)
        breakdown = ml_explain(parsed, index, now)
        breakdown["onsiteBonus"] = onsite_bonus
        _confidence_v2, risk_flags, _reason_v2 = assess_credibility(
            report["confirm"],
            report["dispute"],
            freshness,
            duplicate_photo=report["duplicate_photo"],
            water_level=report["water_level"],
            status=report["status"],
            nearby_count=nearby_count,
            burst_count=burst_count,
            nearby_median_water=nearby_median_water,
            reputation=reputation,
            reputation_bonus=reputation_bonus,
            balance=balance,
            onsite_confirm=report["onsite_confirm"],
            onsite_cleared=report["onsite_cleared"],
        )
        confidence = _ml_confidence(
            p_cred,
            confirm=report["confirm"],
            dispute=report["dispute"],
            duplicate_photo=report["duplicate_photo"],
            water_level=report["water_level"],
            inconsistent=inconsistent,
        )
        ai_reason = _ml_reason(
            p_cred, trust, risk_flags,
            nearby_count=nearby_count,
            inconsistent=inconsistent,
            water_level=report["water_level"],
            nearby_median_water=nearby_median_water,
            reputation=reputation,
            onsite_confirm=report["onsite_confirm"],
            onsite_cleared=report["onsite_cleared"],
        )
        results.append(
            {
                "id": report["id"],
                "trustScore": trust,
                "hidden": hidden,
                "confidenceLevel": confidence,
                "riskFlags": risk_flags,
                "aiReason": ai_reason,
                "nearbyCount": nearby_count,
                "authorReputation": reputation,
                "scoreBreakdown": breakdown,
            }
        )
    return {"results": results}


def analyze_insights(payload, *, now=None):
    reports = payload.get("reports") if isinstance(payload, dict) else None
    if not isinstance(reports, list) or len(reports) > MAX_REPORTS:
        raise ValueError(f"reports must be an array with at most {MAX_REPORTS} items")

    now = now or datetime.now(timezone.utc)
    parsed = [_parse_report(report, i, require_location=True) for i, report in enumerate(reports)]
    active_points = []
    severe_count = 0
    suspicious_count = 0
    resolved_count = 0

    for index, report in enumerate(parsed):
        age_seconds = max(0, (now - report["created_at"]).total_seconds())
        freshness = max(0.0, 1 - age_seconds / FRESHNESS_SECONDS)
        balance = weighted_balance(
            report["confirm"], report["dispute"],
            report["confirm_recent"], report["dispute_recent"],
        )
        nearby_count, burst_count, nearby_median_water = nearby_stats(parsed, index)
        reputation, reputation_bonus = author_reputation(
            report["prior_confirm"], report["prior_dispute"]
        )
        confidence, _, _ = assess_credibility(
            report["confirm"], report["dispute"], freshness,
            duplicate_photo=report["duplicate_photo"], water_level=report["water_level"],
            status=report["status"], nearby_count=nearby_count, burst_count=burst_count,
            nearby_median_water=nearby_median_water, reputation=reputation,
            reputation_bonus=reputation_bonus, balance=balance,
        )
        hidden = is_hidden(balance, nearby_count)
        if model_available():
            # v3: let the trained model decide visibility; v2 stays as fallback.
            try:
                _p_cred, _p_hid, _trust, hidden = ml_predict(parsed, index, now)
            except RuntimeError:
                pass

        if confidence == "SUSPICIOUS":
            suspicious_count += 1
        if report["status"] == "RESOLVED":
            resolved_count += 1
            continue
        if hidden:
            continue

        # waterLevelCm is optional: a missing level means "unknown", treated
        # as 0 cm here (same convention as _ml_confidence's `or 0`).
        # Without this, `None > 30` raises TypeError and kills the /insights
        # request thread (server.py only catches ValueError/RuntimeError).
        water_level = report["water_level"] or 0
        if water_level > 30:
            severe_count += 1
        active_points.append(
            {
                "id": report["id"],
                "lat": report["latitude"],
                "lng": report["longitude"],
                "water": water_level,
                "address": report["address"],
            }
        )

    # Deterministic BFS connected-components clustering within CLUSTER_RADIUS_M
    # so hotspot membership does not depend on input report ordering.
    visited = set()
    hotspots = []
    for i in range(len(active_points)):
        if i in visited:
            continue
        queue = [i]
        visited.add(i)
        cluster = []
        while queue:
            cur = queue.pop(0)
            cur_pt = active_points[cur]
            cluster.append(cur_pt)
            for j, cand in enumerate(active_points):
                if j in visited:
                    continue
                if haversine_m(cur_pt["lat"], cur_pt["lng"], cand["lat"], cand["lng"]) <= CLUSTER_RADIUS_M:
                    visited.add(j)
                    queue.append(j)
        if len(cluster) >= 2:
            c_lat = sum(p["lat"] for p in cluster) / len(cluster)
            c_lng = sum(p["lng"] for p in cluster) / len(cluster)
            max_water = max(p["water"] for p in cluster)
            avg_water = round(sum(p["water"] for p in cluster) / len(cluster), 1)
            sev = "nang" if max_water > 30 else ("vua" if max_water >= 15 else "nhe")
            max_dist = max(haversine_m(c_lat, c_lng, p["lat"], p["lng"]) for p in cluster)
            hotspots.append(
                {
                    "id": f"hotspot-{len(hotspots) + 1}",
                    "centerLat": round(c_lat, 6),
                    "centerLng": round(c_lng, 6),
                    "radiusM": round(max(250.0, max_dist + 180.0)),
                    "reportCount": len(cluster),
                    "maxWaterLevelCm": max_water,
                    "avgWaterLevelCm": avg_water,
                    "severity": sev,
                    "sampleAddresses": [p["address"] for p in cluster if p["address"]][:3],
                }
            )

    hotspots.sort(key=lambda h: (-h["reportCount"], -h["maxWaterLevelCm"]))
    hotspots = hotspots[:10]

    total_active = len(active_points)
    if severe_count >= 5 or any(h["reportCount"] >= 4 for h in hotspots):
        risk_level = "CRITICAL"
        advisory = (
            f"Cảnh báo ngập diện rộng: {severe_count} điểm ngập sâu (>30 cm) và {len(hotspots)} cụm ngập tập trung. "
            "Hạn chế di chuyển qua vùng trũng và ưu tiên lộ trình tránh ngập."
        )
    elif severe_count >= 2 or len(hotspots) >= 1:
        risk_level = "HIGH"
        advisory = (
            f"Cảnh báo mức cao: ghi nhận {total_active} điểm ngập hoạt động ({severe_count} điểm nặng). "
            "Nên kiểm tra tuyến đường vòng trước khi xuất phát."
        )
    elif total_active >= 1:
        risk_level = "MODERATE"
        advisory = (
            f"Có {total_active} điểm ngập đang hoạt động. Chú ý giảm tốc độ và theo dõi xác minh từ cộng đồng."
        )
    else:
        risk_level = "LOW"
        advisory = "Hiện chưa ghi nhận điểm ngập đang hoạt động trên hệ thống."

    return {
        "generatedAt": now.isoformat(),
        "totalActive": total_active,
        "severeCount": severe_count,
        "suspiciousCount": suspicious_count,
        "resolvedCount": resolved_count,
        "riskLevel": risk_level,
        "advisory": advisory,
        "hotspots": hotspots,
    }
