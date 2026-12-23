"""Train lai mo hinh cham diem tin cay tren phieu xac minh that.

Nguon du lieu: file JSON do backend export (xem README), KHONG goi
endpoint truc tiep. Dinh dang file export:

    {
      "exportedAt": "2026-11-27T10:00:00Z",
      "reports": [{"id", "latitude", "longitude", "waterLevelCm",
                   "createdAt", "hidden"}],
      "votes": [{"reportId", "userId", "verdict", "createdAt"}],
      "labels": [{"reportId", "photoId", "reportedWaterLevelCm", "createdAt"}]
    }

- verdict chi co 2 gia tri: "DUNG" (xac nhan) hoac "SAI" (phan doi).
- Moi (reportId, userId) chi tinh 1 phieu: neu mot nguoi doi y, chi
  phieu moi nhat duoc tinh. Phieu hoa (so DUNG bang so SAI) bi bo qua
  vi khong cho nhan ro rang.
- Nhan hoc truc tiep tu phieu that, khong qua luat v2: credibility = 1
  khi so DUNG nhieu hon so SAI, 0 khi nguoc lai. Nhan hidden theo dung
  luat an cua dich vu (chech lech phieu <= -3, hoac <= -5 neu co tu 2
  bao cao lan can cung co).
- Dac trung (feature) dung dung ham ml_features trong scoring.py,
  thuat toan dung dung train_logreg / tune_threshold trong
  train_model.py. Chi khac train_model.py o cho: du lieu la phieu that
  thay vi tinh huong tong hop gan nhan bang luat v2.

Quy tac quyet dinh GIU hay THAY model (ghi trong retrain_report.json):
- GIU model cu neu so mau that co nhan < 100. Ly do: mau qua it, train
  lai de qua khop va lam hong model dang chay. Trong truong hop nay
  KHONG ghi de model.json.
- Khi du 100 mau: train tren 80% mau, danh gia tren 20% con lai. Chi
  THAY model moi neu do chinh xac held-out cua ca hai dau (credibility
  va hidden) deu dat tu 0.70 tro len; neu khong thi GIU model cu va ghi
  ro ly do. Nguong 0.70 la nguong an toan tam thoi, co the dieu chinh
  khi da co nhieu du lieu that hon.

Trang thai hien tai (27/11/2026): chua co phieu that nao (0 mau) nen
chay script se cho ra quyet dinh GIU model cu. Day la ket qua trung
thuc, khong phai loi.

Su dung:
    python3 retrain.py export.json
    python3 retrain.py export.json --model model.json --report retrain_report.json
"""

import argparse
import json
import math
import os
import random
from datetime import datetime, timezone

from scoring import (
    ML_FEATURES,
    is_hidden,
    ml_features,
    nearby_stats,
    weighted_balance,
)
from train_model import (
    _accuracy,
    _predict_proba,
    _standardize,
    train_logreg,
    tune_threshold,
)

MIN_REAL_SAMPLES = 100
MIN_HELD_OUT_ACCURACY = 0.70
MIN_HELD_OUT_F1 = 0.65
MIN_HIDDEN_RECALL = 0.60
RECENT_VOTE_SECONDS = 6 * 60 * 60


def binary_metrics(probs, labels, threshold=0.5):
    """Compute accuracy, precision, recall, F1, confusion counts and Brier score."""
    tp = fp = tn = fn = 0
    brier = 0.0
    for p, y in zip(probs, labels):
        pred = p >= threshold
        if pred and y:
            tp += 1
        elif pred and not y:
            fp += 1
        elif not pred and y:
            fn += 1
        else:
            tn += 1
        brier += (p - y) ** 2
    n = len(labels)
    acc = (tp + tn) / n if n else 0.0
    prec = tp / (tp + fp) if tp + fp else 0.0
    rec = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * prec * rec / (prec + rec) if prec + rec else 0.0
    return {
        "accuracy": round(acc, 4),
        "precision": round(prec, 4),
        "recall": round(rec, 4),
        "f1": round(f1, 4),
        "brier_score": round(brier / n, 4) if n else 0.0,
        "tp": tp,
        "fp": fp,
        "tn": tn,
        "fn": fn,
    }


def roc_auc(probs, labels):
    """Exact ROC-AUC via rank averaging (pure Python). Returns None if single class."""
    n_pos = sum(1 for y in labels if y == 1)
    n_neg = len(labels) - n_pos
    if n_pos == 0 or n_neg == 0:
        return None
    paired = sorted(zip(probs, labels), key=lambda item: item[0])
    rank_sum = 0.0
    i = 0
    n = len(paired)
    while i < n:
        j = i + 1
        while j < n and paired[j][0] == paired[i][0]:
            j += 1
        avg_rank = (i + 1 + j) / 2.0
        for k in range(i, j):
            if paired[k][1] == 1:
                rank_sum += avg_rank
        i = j
    auc = (rank_sum - n_pos * (n_pos + 1) / 2.0) / (n_pos * n_neg)
    return round(auc, 4)


def expected_calibration_error(probs, labels, bins=10):
    """Expected Calibration Error (ECE) over equal-width probability bins."""
    n = len(labels)
    if n == 0:
        return 0.0
    ece = 0.0
    for b in range(bins):
        low = b / bins
        high = (b + 1) / bins
        bucket = [
            (p, y) for p, y in zip(probs, labels)
            if (low <= p < high) or (b == bins - 1 and p == 1.0)
        ]
        if not bucket:
            continue
        avg_p = sum(p for p, _ in bucket) / len(bucket)
        avg_y = sum(y for _, y in bucket) / len(bucket)
        ece += (len(bucket) / n) * abs(avg_p - avg_y)
    return round(ece, 4)


def stratified_split(rows, train_ratio=0.8, seed=123):
    """Stratified train/validation index split preserving rare hidden=1 cases."""
    rng = random.Random(seed)
    strata = {}
    for idx, (_feats, cred, hid) in enumerate(rows):
        strata.setdefault((cred, hid), []).append(idx)
    # Merge any singleton stratum into its hidden-class group so both splits see it.
    merged = {}
    for key, idxs in strata.items():
        if len(idxs) < 2:
            merged.setdefault(("hid", key[1]), []).extend(idxs)
        else:
            merged.setdefault(key, []).extend(idxs)
    train_idx, valid_idx = [], []
    for idxs in merged.values():
        rng.shuffle(idxs)
        if len(idxs) == 1:
            train_idx.extend(idxs)
            continue
        cut = max(1, min(len(idxs) - 1, int(round(train_ratio * len(idxs)))))
        train_idx.extend(idxs[:cut])
        valid_idx.extend(idxs[cut:])
    rng.shuffle(train_idx)
    rng.shuffle(valid_idx)
    return train_idx, valid_idx


def _parse_time(value, field):
    if not isinstance(value, str):
        raise ValueError(f"{field} must be a timestamp string")
    text = value[:-1] + "+00:00" if value.endswith("Z") else value
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        raise ValueError(f"{field} must be an ISO 8601 timestamp") from None
    if parsed.tzinfo is None:
        raise ValueError(f"{field} must include a time zone")
    return parsed


def load_export(path):
    """Doc va kiem tra dinh dang file export JSON cua backend."""
    with open(path, encoding="utf-8") as handle:
        data = json.load(handle)
    if not isinstance(data, dict):
        raise ValueError("export file must contain a JSON object")
    reports = data.get("reports")
    votes = data.get("votes")
    labels = data.get("labels", [])
    if not isinstance(reports, list):
        raise ValueError("export reports must be an array")
    if not isinstance(votes, list):
        raise ValueError("export votes must be an array")
    if not isinstance(labels, list):
        raise ValueError("export labels must be an array")
    exported_at = _parse_time(data.get("exportedAt"), "exportedAt")

    parsed_reports = {}
    for i, report in enumerate(reports):
        if not isinstance(report, dict):
            raise ValueError(f"reports[{i}] must be an object")
        report_id = report.get("id")
        if not isinstance(report_id, str) or not report_id.strip():
            raise ValueError(f"reports[{i}].id must be a non-empty string")
        if report_id in parsed_reports:
            raise ValueError(f"duplicate report id: {report_id}")
        lat = report.get("latitude")
        lng = report.get("longitude")
        for name, value, low, high in (
            ("latitude", lat, -90, 90),
            ("longitude", lng, -180, 180),
        ):
            if value is not None and (
                not isinstance(value, (int, float))
                or isinstance(value, bool)
                or not low <= value <= high
            ):
                raise ValueError(f"reports[{i}].{name} is out of range")
        water = report.get("waterLevelCm")
        if water is not None and (type(water) is not int or not 0 <= water <= 500):
            raise ValueError(f"reports[{i}].waterLevelCm must be an integer 0-500")
        parsed_reports[report_id] = {
            "id": report_id,
            "latitude": float(lat) if lat is not None else None,
            "longitude": float(lng) if lng is not None else None,
            "water_level": water,
            "created_at": _parse_time(report.get("createdAt"), f"reports[{i}].createdAt"),
        }

    # Chi tinh phieu moi nhat cua moi (reportId, userId).
    latest_vote = {}
    for i, vote in enumerate(votes):
        if not isinstance(vote, dict):
            raise ValueError(f"votes[{i}] must be an object")
        report_id = vote.get("reportId")
        user_id = vote.get("userId")
        verdict = vote.get("verdict")
        if report_id not in parsed_reports:
            raise ValueError(f"votes[{i}].reportId does not match any report")
        if not isinstance(user_id, str) or not user_id.strip():
            raise ValueError(f"votes[{i}].userId must be a non-empty string")
        if verdict not in ("DUNG", "SAI"):
            raise ValueError(f"votes[{i}].verdict must be DUNG or SAI")
        created = _parse_time(vote.get("createdAt"), f"votes[{i}].createdAt")
        key = (report_id, user_id)
        if key not in latest_vote or created > latest_vote[key][1]:
            latest_vote[key] = (verdict, created)
    return exported_at, parsed_reports, latest_vote


def build_real_dataset(export_path):
    """Tra ve (rows, stats) tu file export.

    rows: [(features, credibility_label, hidden_label), ...] chi gom cac
    bao cao co nhan ro rang tu phieu that. stats: so lieu dem de ghi
    vao retrain_report.json.
    """
    exported_at, reports, latest_vote = load_export(export_path)

    counts = {report_id: {"confirm": 0, "dispute": 0, "confirm_recent": 0, "dispute_recent": 0}
              for report_id in reports}
    for (report_id, _user_id), (verdict, created) in latest_vote.items():
        slot = counts[report_id]
        recent = (exported_at - created).total_seconds() <= RECENT_VOTE_SECONDS
        if verdict == "DUNG":
            slot["confirm"] += 1
            if recent:
                slot["confirm_recent"] += 1
        else:
            slot["dispute"] += 1
            if recent:
                slot["dispute_recent"] += 1

    # Dinh dang noi bo cua scoring.py de dung lai ml_features / nearby_stats.
    parsed = []
    for report in reports.values():
        slot = counts[report["id"]]
        parsed.append({
            "id": report["id"],
            "confirm": slot["confirm"],
            "dispute": slot["dispute"],
            "confirm_recent": slot["confirm_recent"],
            "dispute_recent": slot["dispute_recent"],
            "created_at": report["created_at"],
            "water_level": report["water_level"],
            "status": "ACTIVE",
            "duplicate_photo": False,
            "latitude": report["latitude"],
            "longitude": report["longitude"],
            "prior_confirm": 0,
            "prior_dispute": 0,
            "address": "",
        })

    rows = []
    skipped_ties = 0
    skipped_no_votes = 0
    for index, target in enumerate(parsed):
        confirm = target["confirm"]
        dispute = target["dispute"]
        if confirm == 0 and dispute == 0:
            skipped_no_votes += 1
            continue
        if confirm == dispute:
            skipped_ties += 1
            continue
        credibility = 1 if confirm > dispute else 0
        balance = weighted_balance(
            confirm, dispute,
            target["confirm_recent"], target["dispute_recent"],
        )
        nearby_count, _burst, _median = nearby_stats(parsed, index)
        hidden = 1 if is_hidden(balance, nearby_count) else 0
        rows.append((ml_features(parsed, index, exported_at), credibility, hidden))

    stats = {
        "reports_total": len(reports),
        "votes_total": len(latest_vote),
        "labelled_samples": len(rows),
        "skipped_no_votes": skipped_no_votes,
        "skipped_ties": skipped_ties,
        "credibility_positive": sum(r[1] for r in rows),
        "hidden_positive": sum(r[2] for r in rows),
    }
    return rows, stats, exported_at


def train_on_rows(rows, *, seed=123):
    """Train 2 dau logistic giong train_model.py, tra ve (model, metrics, n_train, n_valid)."""
    train_idx, valid_idx = stratified_split(rows, train_ratio=0.8, seed=seed)
    if not train_idx or not valid_idx:
        raise ValueError("not enough samples to split train/held-out")

    train_feats = [rows[i][0] for i in train_idx]
    n_feat = len(ML_FEATURES)
    mean = [sum(f[j] for f in train_feats) / len(train_feats) for j in range(n_feat)]
    var = [sum((f[j] - mean[j]) ** 2 for f in train_feats) / len(train_feats)
           for j in range(n_feat)]
    std = [math.sqrt(v) if v > 1e-12 else 1.0 for v in var]
    x_train = _standardize(train_feats, mean, std)
    x_valid = _standardize([rows[i][0] for i in valid_idx], mean, std)

    y_cred_train = [rows[i][1] for i in train_idx]
    y_hid_train = [rows[i][2] for i in train_idx]
    y_cred_valid = [rows[i][1] for i in valid_idx]
    y_hid_valid = [rows[i][2] for i in valid_idx]
    if len(set(y_cred_train)) < 2 or len(set(y_hid_train)) < 2:
        raise ValueError("training split is missing one class for a head")

    cred_w, cred_b = train_logreg(x_train, y_cred_train)
    hid_w, hid_b = train_logreg(x_train, y_hid_train)
    hid_threshold, hid_f1_train = tune_threshold(
        _predict_proba(x_train, hid_w, hid_b), y_hid_train
    )
    cred_valid = _predict_proba(x_valid, cred_w, cred_b)
    hid_valid = _predict_proba(x_valid, hid_w, hid_b)
    cred_m = binary_metrics(cred_valid, y_cred_valid, 0.5)
    hid_m = binary_metrics(hid_valid, y_hid_valid, hid_threshold)
    metrics = {
        "credibility_accuracy": cred_m["accuracy"],
        "credibility_f1": cred_m["f1"],
        "credibility_auc": roc_auc(cred_valid, y_cred_valid),
        "credibility_brier": cred_m["brier_score"],
        "hidden_accuracy": hid_m["accuracy"],
        "hidden_precision": hid_m["precision"],
        "hidden_recall": hid_m["recall"],
        "hidden_f1": hid_m["f1"],
        "hidden_auc": roc_auc(hid_valid, y_hid_valid),
        "hidden_brier": hid_m["brier_score"],
        "hidden_ece": expected_calibration_error(hid_valid, y_hid_valid),
        "hidden_f1_train": round(hid_f1_train, 4),
        "hidden_rate_train": round(sum(y_hid_train) / len(y_hid_train), 4),
        "hidden_threshold": hid_threshold,
        "validation_samples": len(valid_idx),
    }
    model = {
        "version": "v3-real",
        "features": list(ML_FEATURES),
        "mean": [round(m, 6) for m in mean],
        "std": [round(s, 6) for s in std],
        "credibility": {"weights": [round(w, 6) for w in cred_w], "bias": round(cred_b, 6)},
        "hidden": {
            "weights": [round(w, 6) for w in hid_w],
            "bias": round(hid_b, 6),
            "threshold": hid_threshold,
        },
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "samples": len(rows),
        "train_seed": seed,
        "metrics": metrics,
        "notes": "Trained on real community votes (retrain.py); labels come from votes, not from v2 rules.",
    }
    return model, metrics, len(train_idx), len(valid_idx)


def main():
    parser = argparse.ArgumentParser(description="Retrain the credibility model on real votes.")
    parser.add_argument("export", help="path to the backend export JSON file")
    parser.add_argument("--model", default=None, help="model.json path (default: next to this file)")
    parser.add_argument("--report", default=None, help="retrain_report.json path (default: next to this file)")
    parser.add_argument("--min-samples", type=int, default=MIN_REAL_SAMPLES)
    parser.add_argument("--seed", type=int, default=123)
    args = parser.parse_args()

    here = os.path.dirname(os.path.abspath(__file__))
    model_path = args.model or os.path.join(here, "model.json")
    report_path = args.report or os.path.join(here, "retrain_report.json")

    rows, stats, exported_at = build_real_dataset(args.export)
    report = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "exportedAt": exported_at.isoformat(),
        "inputFile": args.export,
        "realSamples": stats["labelled_samples"],
        "reportsTotal": stats["reports_total"],
        "votesTotal": stats["votes_total"],
        "skippedNoVotes": stats["skipped_no_votes"],
        "skippedTies": stats["skipped_ties"],
        "credibilityPositive": stats["credibility_positive"],
        "hiddenPositive": stats["hidden_positive"],
        "trainSamples": 0,
        "heldOutSamples": 0,
        "heldOutAccuracy": None,
        "hiddenAccuracy": None,
        "hiddenThreshold": None,
        "decision": "KEEP",
        "reason": "",
        "modelKept": True,
        "modelPath": model_path,
    }

    if stats["labelled_samples"] < args.min_samples:
        report["reason"] = (
            f"Chi co {stats['labelled_samples']} mau that co nhan, "
            f"duoi nguong toi thieu {args.min_samples} mau. Giu nguyen model cu "
            "(v3, train tren 3.000 mau tong hop) de tranh qua khop; "
            "chua ghi de model.json."
        )
    else:
        try:
            model, metrics, n_train, n_valid = train_on_rows(rows, seed=args.seed)
        except ValueError as error:
            report["reason"] = f"Khong train duoc tren du lieu that: {error}. Giu nguyen model cu."
        else:
            report["trainSamples"] = n_train
            report["heldOutSamples"] = n_valid
            report["heldOutAccuracy"] = metrics["credibility_accuracy"]
            report["heldOutF1"] = metrics["credibility_f1"]
            report["hiddenAccuracy"] = metrics["hidden_accuracy"]
            report["hiddenPrecision"] = metrics["hidden_precision"]
            report["hiddenRecall"] = metrics["hidden_recall"]
            report["hiddenF1"] = metrics["hidden_f1"]
            report["hiddenThreshold"] = metrics["hidden_threshold"]
            if (
                metrics["credibility_accuracy"] >= MIN_HELD_OUT_ACCURACY
                and metrics["credibility_f1"] >= MIN_HELD_OUT_F1
                and metrics["hidden_accuracy"] >= MIN_HELD_OUT_ACCURACY
                and metrics["hidden_f1"] >= MIN_HELD_OUT_F1
                and metrics["hidden_recall"] >= MIN_HIDDEN_RECALL
            ):
                report["decision"] = "REPLACE"
                report["modelKept"] = False
                report["reason"] = (
                    f"Du {stats['labelled_samples']} mau that; held-out "
                    f"credibility acc={metrics['credibility_accuracy']} f1={metrics['credibility_f1']}, "
                    f"hidden acc={metrics['hidden_accuracy']} f1={metrics['hidden_f1']} recall={metrics['hidden_recall']} "
                    f"deu dat nguong. Da ghi model moi vao {model_path}."
                )
                with open(model_path, "w", encoding="utf-8") as handle:
                    json.dump(model, handle, ensure_ascii=False, indent=2)
            else:
                report["reason"] = (
                    f"Du {stats['labelled_samples']} mau that nhung held-out "
                    f"credibility (acc={metrics['credibility_accuracy']}, f1={metrics['credibility_f1']}) / "
                    f"hidden (acc={metrics['hidden_accuracy']}, f1={metrics['hidden_f1']}, recall={metrics['hidden_recall']}) "
                    f"chua dat nguong an toan. Giu nguyen model cu; chua ghi de model.json."
                )

    with open(report_path, "w", encoding="utf-8") as handle:
        json.dump(report, handle, ensure_ascii=False, indent=2)
    print(f"Mau that co nhan: {report['realSamples']}")
    print(f"Quyet dinh: {report['decision']}")
    print(f"Ly do: {report['reason']}")
    print(f"Da ghi {report_path}")


if __name__ == "__main__":
    main()
