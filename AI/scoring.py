"""Community verification, credibility analysis, freshness rules, and spatial hotspot insights."""

import math
from datetime import datetime, timezone


MAX_REPORTS = 1000
FRESHNESS_SECONDS = 24 * 60 * 60
CLUSTER_RADIUS_M = 650.0


def vote_count(report, field):
    value = report.get(field)
    if type(value) is not int or not 0 <= value <= 2_147_483_647:
        raise ValueError(f"{field} must be a nonnegative 32-bit integer")
    return value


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


def assess_credibility(confirm, dispute, freshness, *, duplicate_photo=False, water_level=None, status="ACTIVE"):
    balance = confirm - dispute
    hidden = balance <= -3
    risk_flags = []
    if duplicate_photo:
        risk_flags.append("DUPLICATE_PHOTO")
    if water_level is not None and water_level >= 80:
        risk_flags.append("EXTREME_WATER_LEVEL")
    if dispute >= 2 and dispute > confirm:
        risk_flags.append("HIGH_DISPUTE_RATIO")
    if status == "RESOLVED":
        risk_flags.append("RESOLVED")

    if hidden or (dispute >= 2 and dispute > confirm) or (duplicate_photo and confirm == 0 and (water_level or 0) >= 80):
        confidence = "SUSPICIOUS"
    elif confirm >= 2 and balance >= 2 and not duplicate_photo:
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

    return confidence, risk_flags, "; ".join(reasons)


def score_reports(payload, *, now=None):
    reports = payload.get("reports") if isinstance(payload, dict) else None
    if not isinstance(reports, list) or len(reports) > MAX_REPORTS:
        raise ValueError(f"reports must be an array with at most {MAX_REPORTS} items")

    now = now or datetime.now(timezone.utc)
    results = []
    for index, report in enumerate(reports):
        if not isinstance(report, dict):
            raise ValueError(f"reports[{index}] must be an object")
        report_id = report.get("id")
        if not isinstance(report_id, str) or not report_id.strip() or len(report_id) > 128:
            raise ValueError(f"reports[{index}].id must be a string of 1 to 128 characters")
        created_at = parse_timestamp(report.get("createdAt"), f"reports[{index}].createdAt")

        confirm = vote_count(report, "confirmCount")
        dispute = vote_count(report, "disputeCount")
        age_seconds = max(0, (now - created_at).total_seconds())
        freshness = max(0.0, 1 - age_seconds / FRESHNESS_SECONDS)
        balance = confirm - dispute

        duplicate_photo = bool(report.get("duplicatePhoto", False))
        water_level = report.get("waterLevelCm")
        if water_level is not None and (type(water_level) is not int or not 0 <= water_level <= 500):
            raise ValueError(f"reports[{index}].waterLevelCm must be an integer between 0 and 500")
        status = report.get("status", "ACTIVE")
        if status not in ("ACTIVE", "RESOLVED"):
            raise ValueError(f"reports[{index}].status must be ACTIVE or RESOLVED")

        confidence, risk_flags, ai_reason = assess_credibility(
            confirm,
            dispute,
            freshness,
            duplicate_photo=duplicate_photo,
            water_level=water_level,
            status=status,
        )

        results.append(
            {
                "id": report_id,
                "trustScore": round(balance + freshness, 3),
                "hidden": balance <= -3,
                "confidenceLevel": confidence,
                "riskFlags": risk_flags,
                "aiReason": ai_reason,
            }
        )
    return {"results": results}


def analyze_insights(payload, *, now=None):
    reports = payload.get("reports") if isinstance(payload, dict) else None
    if not isinstance(reports, list) or len(reports) > MAX_REPORTS:
        raise ValueError(f"reports must be an array with at most {MAX_REPORTS} items")

    now = now or datetime.now(timezone.utc)
    active_points = []
    severe_count = 0
    suspicious_count = 0
    resolved_count = 0

    for index, report in enumerate(reports):
        if not isinstance(report, dict):
            raise ValueError(f"reports[{index}] must be an object")
        report_id = report.get("id")
        if not isinstance(report_id, str) or not report_id.strip() or len(report_id) > 128:
            raise ValueError(f"reports[{index}].id must be a string of 1 to 128 characters")
        lat = report.get("latitude")
        lng = report.get("longitude")
        if not isinstance(lat, (int, float)) or isinstance(lat, bool) or not -90 <= lat <= 90:
            raise ValueError(f"reports[{index}].latitude is invalid")
        if not isinstance(lng, (int, float)) or isinstance(lng, bool) or not -180 <= lng <= 180:
            raise ValueError(f"reports[{index}].longitude is invalid")
        water = report.get("waterLevelCm")
        if type(water) is not int or not 0 <= water <= 500:
            raise ValueError(f"reports[{index}].waterLevelCm is invalid")
        confirm = vote_count(report, "confirmCount")
        dispute = vote_count(report, "disputeCount")
        created_at = parse_timestamp(report.get("createdAt"), f"reports[{index}].createdAt")
        status = report.get("status", "ACTIVE")
        duplicate_photo = bool(report.get("duplicatePhoto", False))

        age_seconds = max(0, (now - created_at).total_seconds())
        freshness = max(0.0, 1 - age_seconds / FRESHNESS_SECONDS)
        balance = confirm - dispute
        hidden = balance <= -3
        confidence, _, _ = assess_credibility(
            confirm, dispute, freshness, duplicate_photo=duplicate_photo, water_level=water, status=status
        )

        if confidence == "SUSPICIOUS":
            suspicious_count += 1
        if status == "RESOLVED":
            resolved_count += 1
            continue
        if hidden:
            continue

        if water > 30:
            severe_count += 1
        active_points.append(
            {
                "id": report_id,
                "lat": float(lat),
                "lng": float(lng),
                "water": water,
                "address": str(report.get("address") or "")[:120],
            }
        )

    # Greedy spatial clustering to detect flood hotspot zones within CLUSTER_RADIUS_M.
    visited = set()
    hotspots = []
    for i, seed in enumerate(active_points):
        if i in visited:
            continue
        cluster = [seed]
        visited.add(i)
        for j in range(i + 1, len(active_points)):
            if j in visited:
                continue
            cand = active_points[j]
            if haversine_m(seed["lat"], seed["lng"], cand["lat"], cand["lng"]) <= CLUSTER_RADIUS_M:
                cluster.append(cand)
                visited.add(j)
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
