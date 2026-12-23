"""Evaluate the flood-report scoring model (v3) with CV, calibration, and ablation.

Pure Python stdlib (no external ML packages). Evaluates on synthetic scenarios
generated from the v2 expert rules (honest disclaimer: NOT field ground truth).

Usage:
    python3 evaluate_model.py [--samples 3000] [--valid-samples 600] [--folds 5] [--out report.json]
"""

import argparse
import json
import math
import random
from datetime import datetime, timezone

from retrain import binary_metrics, expected_calibration_error, roc_auc
from scoring import ML_FEATURES, load_model
from train_model import (
    _predict_proba,
    _standardize,
    build_dataset,
    train_logreg,
    tune_threshold,
)

FEATURE_GROUPS = {
    "votes": ("balance", "log_confirm", "log_dispute"),
    "freshness": ("freshness",),
    "spatial_corroboration": ("nearby_weight", "nearest_dist"),
    "water_consistency": ("water_dev", "water"),
    "author_reputation": ("reputation",),
    "duplicate_photo": ("duplicate",),
}


def _score_loaded_model(model, rows):
    mean, std = model["mean"], model["std"]
    xs = _standardize([r[0] for r in rows], mean, std)
    y_cred = [r[1] for r in rows]
    y_hid = [r[2] for r in rows]
    p_cred = _predict_proba(xs, model["credibility"]["weights"], model["credibility"]["bias"])
    p_hid = _predict_proba(xs, model["hidden"]["weights"], model["hidden"]["bias"])
    hid_thresh = model["hidden"]["threshold"]

    cred_m = binary_metrics(p_cred, y_cred, 0.5)
    cred_m["roc_auc"] = roc_auc(p_cred, y_cred)
    cred_m["ece"] = expected_calibration_error(p_cred, y_cred)

    hid_m = binary_metrics(p_hid, y_hid, hid_thresh)
    hid_m["roc_auc"] = roc_auc(p_hid, y_hid)
    hid_m["ece"] = expected_calibration_error(p_hid, y_hid)

    # Majority-class baseline for hidden (always predict 0)
    hid_baseline_acc = round(sum(1 for y in y_hid if y == 0) / len(y_hid), 4) if y_hid else 0.0
    return {
        "credibility": cred_m,
        "hidden": hid_m,
        "hiddenMajorityBaselineAccuracy": hid_baseline_acc,
        "hiddenPositiveRate": round(sum(y_hid) / len(y_hid), 4) if y_hid else 0.0,
    }


def k_fold_cv(rows, *, folds=5, seed=42):
    """Stratified k-fold cross-validation by hidden class."""
    rng = random.Random(seed)
    pos = [r for r in rows if r[2] == 1]
    neg = [r for r in rows if r[2] == 0]
    rng.shuffle(pos)
    rng.shuffle(neg)
    buckets = [[] for _ in range(folds)]
    for i, r in enumerate(pos):
        buckets[i % folds].append(r)
    for i, r in enumerate(neg):
        buckets[i % folds].append(r)

    cred_f1s, cred_aucs = [], []
    hid_f1s, hid_recs, hid_aucs = [], [], []
    n_feat = len(ML_FEATURES)
    for k in range(folds):
        valid_rows = buckets[k]
        train_rows = [r for j, b in enumerate(buckets) if j != k for r in b]
        train_feats = [r[0] for r in train_rows]
        mean = [sum(f[j] for f in train_feats) / len(train_feats) for j in range(n_feat)]
        var = [sum((f[j] - mean[j]) ** 2 for f in train_feats) / len(train_feats) for j in range(n_feat)]
        std = [math.sqrt(v) if v > 1e-12 else 1.0 for v in var]
        x_tr = _standardize(train_feats, mean, std)
        x_va = _standardize([r[0] for r in valid_rows], mean, std)
        y_c_tr, y_h_tr = [r[1] for r in train_rows], [r[2] for r in train_rows]
        y_c_va, y_h_va = [r[1] for r in valid_rows], [r[2] for r in valid_rows]

        cw, cb = train_logreg(x_tr, y_c_tr)
        hw, hb = train_logreg(x_tr, y_h_tr)
        ht, _ = tune_threshold(_predict_proba(x_tr, hw, hb), y_h_tr)

        pc = _predict_proba(x_va, cw, cb)
        ph = _predict_proba(x_va, hw, hb)
        cm = binary_metrics(pc, y_c_va, 0.5)
        hm = binary_metrics(ph, y_h_va, ht)
        cred_f1s.append(cm["f1"])
        ca = roc_auc(pc, y_c_va)
        if ca is not None:
            cred_aucs.append(ca)
        hid_f1s.append(hm["f1"])
        hid_recs.append(hm["recall"])
        ha = roc_auc(ph, y_h_va)
        if ha is not None:
            hid_aucs.append(ha)

    def _mean_std(vals):
        if not vals:
            return {"mean": None, "std": None}
        m = sum(vals) / len(vals)
        s = math.sqrt(sum((v - m) ** 2 for v in vals) / len(vals))
        return {"mean": round(m, 4), "std": round(s, 4)}

    return {
        "folds": folds,
        "credibilityF1": _mean_std(cred_f1s),
        "credibilityAuc": _mean_std(cred_aucs),
        "hiddenF1": _mean_std(hid_f1s),
        "hiddenRecall": _mean_std(hid_recs),
        "hiddenAuc": _mean_std(hid_aucs),
    }


def ablation_study(train_rows, valid_rows):
    """Drop each feature group one at a time and measure F1/AUC delta."""
    def _eval_mask(keep_indices):
        tr_f = [[r[0][j] for j in keep_indices] for r in train_rows]
        va_f = [[r[0][j] for j in keep_indices] for r in valid_rows]
        n = len(keep_indices)
        mean = [sum(f[j] for f in tr_f) / len(tr_f) for j in range(n)]
        var = [sum((f[j] - mean[j]) ** 2 for f in tr_f) / len(tr_f) for j in range(n)]
        std = [math.sqrt(v) if v > 1e-12 else 1.0 for v in var]
        x_tr = _standardize(tr_f, mean, std)
        x_va = _standardize(va_f, mean, std)
        cw, cb = train_logreg(x_tr, [r[1] for r in train_rows])
        hw, hb = train_logreg(x_tr, [r[2] for r in train_rows])
        ht, _ = tune_threshold(_predict_proba(x_tr, hw, hb), [r[2] for r in train_rows])
        pc = _predict_proba(x_va, cw, cb)
        ph = _predict_proba(x_va, hw, hb)
        cm = binary_metrics(pc, [r[1] for r in valid_rows], 0.5)
        hm = binary_metrics(ph, [r[2] for r in valid_rows], ht)
        return cm["f1"], hm["f1"]

    all_idx = list(range(len(ML_FEATURES)))
    base_cred_f1, base_hid_f1 = _eval_mask(all_idx)
    results = []
    for group, names in FEATURE_GROUPS.items():
        keep = [i for i, name in enumerate(ML_FEATURES) if name not in names]
        c_f1, h_f1 = _eval_mask(keep)
        results.append({
            "droppedGroup": group,
            "droppedFeatures": list(names),
            "credibilityF1": c_f1,
            "credibilityF1Delta": round(c_f1 - base_cred_f1, 4),
            "hiddenF1": h_f1,
            "hiddenF1Delta": round(h_f1 - base_hid_f1, 4),
        })
    return {
        "baselineCredibilityF1": base_cred_f1,
        "baselineHiddenF1": base_hid_f1,
        "groups": results,
    }


def run_evaluation(*, samples=3000, valid_samples=600, folds=5):
    model = load_model()
    if model is None:
        raise RuntimeError("model.json not found")
    train_rows = build_dataset(42, samples)
    valid_rows = build_dataset(999, valid_samples)
    held_out = _score_loaded_model(model, valid_rows)
    cv = k_fold_cv(train_rows, folds=folds, seed=42)
    ablation = ablation_study(train_rows, valid_rows)
    return {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "modelVersion": model.get("version"),
        "disclaimer": "Evaluated on synthetic scenarios labelled by v2 rules, not field ground truth.",
        "heldOut": held_out,
        "crossValidation": cv,
        "ablation": ablation,
    }


def main():
    parser = argparse.ArgumentParser(description="Evaluate AI scoring model (CV, AUC, ECE, ablation).")
    parser.add_argument("--samples", type=int, default=3000)
    parser.add_argument("--valid-samples", type=int, default=600)
    parser.add_argument("--folds", type=int, default=5)
    parser.add_argument("--out", default=None)
    args = parser.parse_args()

    report = run_evaluation(
        samples=args.samples,
        valid_samples=args.valid_samples,
        folds=args.folds,
    )
    if args.out:
        with open(args.out, "w", encoding="utf-8") as handle:
            json.dump(report, handle, ensure_ascii=False, indent=2)
        print(f"Wrote {args.out}")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
