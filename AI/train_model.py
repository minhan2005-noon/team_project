"""Train the flood-report credibility model (scoring v3).

Why a trained model instead of hand-written rules?
- The v2 rules use hard cutoffs (650 m, 25 cm, 6 h). A report 640 m away
  counts fully, one 660 m away counts zero; water 24 cm off is fine, 26 cm
  off is penalised. A trained model learns smooth weights instead.
- There is no labelled real-world dataset yet, so the training data is
  SYNTHETIC: random report scenarios labelled by the v2 expert rules.
  The model therefore learns the rules' decision boundary in smooth form;
  it cannot beat the rules, only soften them. When real community votes
  accumulate, retrain on real labels (see README).

What is trained (pure Python, no dependencies — gradient descent with L2):
1. credibility: P(report is trusted). Label 1 when v2 says not hidden and
   confidence HIGH/MEDIUM. Its probability maps to trustScore.
2. hidden: P(report should be hidden). Label 1 when v2 hides it. Its
   threshold is tuned on the training set for the best F1.

Weights are saved to model.json next to scoring.py; scoring.py loads them
and falls back to the v2 rules when the file is missing or invalid.

Usage: python3 train_model.py [--samples N] [--seed S] [--out model.json]
"""

import argparse
import json
import math
import os
import random
from datetime import datetime, timedelta, timezone

from scoring import (
    ML_FEATURES,
    assess_credibility,
    author_reputation,
    is_hidden,
    ml_features,
    nearby_stats,
    weighted_balance,
)

NOW = datetime(2026, 11, 26, 12, tzinfo=timezone.utc)
BASE_LAT, BASE_LNG = 10.7475, 106.6413


def _skewed(rng, cap):
    """Small counts are common, large counts are rare."""
    return min(int(rng.expovariate(1.0 / 2.0)), cap)


def generate_parsed_batch(rng, now):
    """One random scenario: a main report plus 0-4 neighbours.

    Returns parsed reports in the internal format _parse_report produces,
    so ml_features / nearby_stats / assess_credibility work on them directly.
    """
    confirm = _skewed(rng, 10)
    dispute = _skewed(rng, 8)
    age_hours = min(rng.expovariate(1.0 / 10.0), 48.0)
    created = now - timedelta(hours=age_hours)
    water = None if rng.random() < 0.2 else rng.randint(0, 120)
    main = {
        "id": "main",
        "confirm": confirm,
        "dispute": dispute,
        "confirm_recent": rng.randint(0, confirm),
        "dispute_recent": rng.randint(0, dispute),
        "created_at": created,
        "water_level": water,
        "status": "RESOLVED" if rng.random() < 0.08 else "ACTIVE",
        "duplicate_photo": rng.random() < 0.05,
        "latitude": BASE_LAT,
        "longitude": BASE_LNG,
        "prior_confirm": _skewed(rng, 8),
        "prior_dispute": _skewed(rng, 6),
        "address": "",
    }
    parsed = [main]
    for j in range(rng.choice([0, 0, 1, 2, 2, 3, 4])):
        dist_m = rng.uniform(50, 1500)
        bearing = rng.uniform(0, 2 * math.pi)
        dlat = (dist_m * math.cos(bearing)) / 111_320.0
        dlng = (dist_m * math.sin(bearing)) / (111_320.0 * math.cos(math.radians(BASE_LAT)))
        nb_created = created + timedelta(hours=rng.uniform(-30, 30))
        if water is None or rng.random() < 0.2:
            nb_water = None
        else:
            nb_water = max(0, water + rng.randint(-15, 15))
            if rng.random() < 0.12:  # occasional outlier -> inconsistency case
                nb_water = max(0, water + rng.choice([-60, 60]))
        parsed.append(
            {
                "id": f"nb-{j}",
                "confirm": _skewed(rng, 5),
                "dispute": _skewed(rng, 4),
                "confirm_recent": None,
                "dispute_recent": None,
                "created_at": nb_created,
                "water_level": nb_water,
                "status": "ACTIVE",
                "duplicate_photo": False,
                "latitude": BASE_LAT + dlat,
                "longitude": BASE_LNG + dlng,
                "prior_confirm": 0,
                "prior_dispute": 0,
                "address": "",
            }
        )
    return parsed


def v2_labels(parsed, index, now):
    """Labels from the v2 expert rules: (credibility, hidden)."""
    target = parsed[index]
    age_seconds = max(0.0, (now - target["created_at"]).total_seconds())
    freshness = max(0.0, 1.0 - age_seconds / (24 * 60 * 60))
    balance = weighted_balance(
        target["confirm"], target["dispute"],
        target["confirm_recent"], target["dispute_recent"],
    )
    nearby_count, burst_count, nearby_median_water = nearby_stats(parsed, index)
    reputation, reputation_bonus = author_reputation(
        target["prior_confirm"], target["prior_dispute"]
    )
    confidence, _flags, _reason = assess_credibility(
        target["confirm"], target["dispute"], freshness,
        duplicate_photo=target["duplicate_photo"],
        water_level=target["water_level"], status=target["status"],
        nearby_count=nearby_count, burst_count=burst_count,
        nearby_median_water=nearby_median_water, reputation=reputation,
        reputation_bonus=reputation_bonus, balance=balance,
    )
    hidden = is_hidden(balance, nearby_count)
    credibility = 0 if (hidden or confidence not in ("HIGH", "MEDIUM")) else 1
    return credibility, (1 if hidden else 0)


def build_dataset(seed, n, now=NOW):
    """Return [(features, credibility_label, hidden_label), ...]."""
    rng = random.Random(seed)
    rows = []
    for _ in range(n):
        parsed = generate_parsed_batch(rng, now)
        feats = ml_features(parsed, 0, now)
        cred, hid = v2_labels(parsed, 0, now)
        rows.append((feats, cred, hid))
    return rows


def _sigmoid(z):
    if z >= 0:
        return 1.0 / (1.0 + math.exp(-z))
    exp_z = math.exp(z)
    return exp_z / (1.0 + exp_z)


def _standardize(rows, mean, std):
    return [
        [((value - m) / s if s else 0.0) for value, m, s in zip(feats, mean, std)]
        for feats in rows
    ]


def train_logreg(xs, ys, *, epochs=1000, lr=0.8, l2=0.1, seed=7):
    """Full-batch gradient descent logistic regression. Returns (weights, bias)."""
    rng = random.Random(seed)
    n_feat = len(xs[0])
    weights = [rng.uniform(-0.1, 0.1) for _ in range(n_feat)]
    bias = 0.0
    n = len(xs)
    best_loss = float("inf")
    stale = 0
    for epoch in range(epochs):
        grad_w = [0.0] * n_feat
        grad_b = 0.0
        loss = 0.0
        for xi, yi in zip(xs, ys):
            z = bias
            for w, x in zip(weights, xi):
                z += w * x
            p = _sigmoid(z)
            loss += -(yi * math.log(max(p, 1e-12)) + (1 - yi) * math.log(max(1 - p, 1e-12)))
            err = p - yi
            for j in range(n_feat):
                grad_w[j] += err * xi[j]
            grad_b += err
        loss = loss / n + 0.5 * l2 * sum(w * w for w in weights) / n
        for j in range(n_feat):
            weights[j] -= lr * (grad_w[j] / n + l2 * weights[j] / n)
        bias -= lr * grad_b / n
        if best_loss - loss < 1e-6:
            stale += 1
            if stale >= 100:
                break
        else:
            best_loss = loss
            stale = 0
    return weights, bias


def _predict_proba(xs, weights, bias):
    out = []
    for xi in xs:
        z = bias + sum(w * x for w, x in zip(weights, xi))
        out.append(_sigmoid(z))
    return out


def _accuracy(probs, labels, threshold=0.5):
    correct = sum(1 for p, y in zip(probs, labels) if (p >= threshold) == bool(y))
    return correct / len(labels) if labels else 0.0


def tune_threshold(probs, labels):
    """Threshold on the hidden probability maximising F1 for the hidden class."""
    best_threshold, best_f1 = 0.5, -1.0
    for step in range(5, 100, 5):
        threshold = step / 100.0
        tp = fp = fn = 0
        for p, y in zip(probs, labels):
            pred = p >= threshold
            if pred and y:
                tp += 1
            elif pred and not y:
                fp += 1
            elif not pred and y:
                fn += 1
        precision = tp / (tp + fp) if tp + fp else 0.0
        recall = tp / (tp + fn) if tp + fn else 0.0
        f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
        if f1 > best_f1:
            best_threshold, best_f1 = threshold, f1
    return best_threshold, best_f1


def main():
    parser = argparse.ArgumentParser(description="Train the flood credibility model (v3).")
    parser.add_argument("--samples", type=int, default=3000)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--out", default=None, help="model.json path (default: next to this file)")
    args = parser.parse_args()

    rows = build_dataset(args.seed, args.samples)
    rng = random.Random(123)
    indices = list(range(len(rows)))
    rng.shuffle(indices)
    cut = int(0.8 * len(rows))
    train_idx, valid_idx = indices[:cut], indices[cut:]

    train_feats = [rows[i][0] for i in train_idx]
    n_feat = len(ML_FEATURES)
    mean = [sum(f[j] for f in train_feats) / len(train_feats) for j in range(n_feat)]
    var = [sum((f[j] - mean[j]) ** 2 for f in train_feats) / len(train_feats) for j in range(n_feat)]
    std = [math.sqrt(v) if v > 1e-12 else 1.0 for v in var]

    x_train = _standardize(train_feats, mean, std)
    x_valid = _standardize([rows[i][0] for i in valid_idx], mean, std)
    y_cred_train = [rows[i][1] for i in train_idx]
    y_hid_train = [rows[i][2] for i in train_idx]
    y_cred_valid = [rows[i][1] for i in valid_idx]
    y_hid_valid = [rows[i][2] for i in valid_idx]

    cred_w, cred_b = train_logreg(x_train, y_cred_train)
    hid_w, hid_b = train_logreg(x_train, y_hid_train)
    hid_threshold, hid_f1_train = tune_threshold(
        _predict_proba(x_train, hid_w, hid_b), y_hid_train
    )

    cred_valid = _predict_proba(x_valid, cred_w, cred_b)
    hid_valid = _predict_proba(x_valid, hid_w, hid_b)
    metrics = {
        "credibility_accuracy": round(_accuracy(cred_valid, y_cred_valid), 4),
        "hidden_accuracy": round(_accuracy(hid_valid, y_hid_valid, hid_threshold), 4),
        "hidden_f1_train": round(hid_f1_train, 4),
        "hidden_rate_train": round(sum(y_hid_train) / len(y_hid_train), 4),
        "hidden_threshold": hid_threshold,
        "validation_samples": len(valid_idx),
    }
    model = {
        "version": "v3",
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
        "samples": args.samples,
        "train_seed": args.seed,
        "metrics": metrics,
        "notes": (
            "Synthetic data labelled by the v2 expert rules (train_model.py); "
            "retrain on real community labels when they accumulate."
        ),
    }
    out_path = args.out or os.path.join(os.path.dirname(os.path.abspath(__file__)), "model.json")
    with open(out_path, "w", encoding="utf-8") as handle:
        json.dump(model, handle, ensure_ascii=False, indent=2)
    print(f"Wrote {out_path}")
    print("Metrics:", json.dumps(metrics, indent=2))
    print("Credibility weights:", dict(zip(ML_FEATURES, [round(w, 3) for w in cred_w])))
    print("Hidden weights:", dict(zip(ML_FEATURES, [round(w, 3) for w in hid_w])))


if __name__ == "__main__":
    main()
