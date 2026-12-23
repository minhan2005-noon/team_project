"""Gom anh + nhan muc nuoc thanh tap train cho viec uoc luong tu anh.

Doc cung file JSON export cua backend nhu retrain.py (xem README):
truong "labels" chua tung anh co nhan, moi nhan gom reportId, photoId
va muc nuoc do nguoi bao (reportedWaterLevelCm).

Script chi GOM tap du lieu, KHONG train mo hinh. Hien tai chi co anh
mau (0-3 nhan) nen tap du lieu chua du de train: can toi thieu 200 anh
co nhan (xem MIN_LABELLED_PHOTOS_TO_TRAIN trong water_estimator.py).
Khi du so luong, tap nay moi dung de train mo hinh that.

Su dung:
    python3 build_photo_dataset.py export.json
    python3 build_photo_dataset.py export.json --out photo_dataset.json
"""

import argparse
import json
import os
from datetime import datetime, timezone

from water_estimator import MIN_LABELLED_PHOTOS_TO_TRAIN


def load_labels(export_path):
    """Doc truong labels tu file export, kiem tra dinh dang co ban."""
    with open(export_path, encoding="utf-8") as handle:
        data = json.load(handle)
    if not isinstance(data, dict):
        raise ValueError("export file must contain a JSON object")
    labels = data.get("labels", [])
    if not isinstance(labels, list):
        raise ValueError("export labels must be an array")
    exported_at = data.get("exportedAt")
    samples = []
    for i, label in enumerate(labels):
        if not isinstance(label, dict):
            raise ValueError(f"labels[{i}] must be an object")
        report_id = label.get("reportId")
        photo_id = label.get("photoId")
        water = label.get("reportedWaterLevelCm")
        if not isinstance(report_id, str) or not report_id.strip():
            raise ValueError(f"labels[{i}].reportId must be a non-empty string")
        if not isinstance(photo_id, str) or not photo_id.strip():
            raise ValueError(f"labels[{i}].photoId must be a non-empty string")
        if type(water) is not int or not 0 <= water <= 500:
            raise ValueError(
                f"labels[{i}].reportedWaterLevelCm must be an integer 0-500"
            )
        samples.append({
            "reportId": report_id,
            "photoId": photo_id,
            "reportedWaterLevelCm": water,
            "createdAt": label.get("createdAt"),
        })
    return exported_at, samples


def build_dataset(export_path, out_path):
    """Gom nhan thanh tap train, loc trung (reportId, photoId), ghi manifest JSON."""
    exported_at, raw_samples = load_labels(export_path)
    deduped = {}
    duplicate_count = 0
    for s in raw_samples:
        key = (s["reportId"], s["photoId"])
        if key in deduped:
            duplicate_count += 1
            prev_ts = deduped[key].get("createdAt") or ""
            cur_ts = s.get("createdAt") or ""
            if cur_ts >= prev_ts:
                deduped[key] = s
        else:
            deduped[key] = s
    samples = list(deduped.values())

    dist = {"nhe": 0, "vua": 0, "nang": 0}
    for s in samples:
        cm = s["reportedWaterLevelCm"]
        if cm < 15:
            dist["nhe"] += 1
        elif cm <= 30:
            dist["vua"] += 1
        else:
            dist["nang"] += 1
    total = len(samples)
    imbalance_warning = total > 0 and any(count == 0 or (count / total) < 0.10 for count in dist.values())

    ready = total >= MIN_LABELLED_PHOTOS_TO_TRAIN
    manifest = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "exportedAt": exported_at,
        "sampleCount": total,
        "duplicateCount": duplicate_count,
        "distribution": dist,
        "imbalanceWarning": imbalance_warning,
        "minSamplesToTrain": MIN_LABELLED_PHOTOS_TO_TRAIN,
        "readyToTrain": ready,
        "note": (
            "Du anh co nhan de train mo hinh uoc luong muc nuoc."
            if ready else
            f"Chua du anh co nhan de train: moi co {total} mau, "
            f"can toi thieu {MIN_LABELLED_PHOTOS_TO_TRAIN} mau. "
            "Hien tai chi co anh mau; can thu thap them anh kem muc nuoc "
            "do nguoi bao truoc khi train mo hinh that."
        ),
        "samples": samples,
    }
    with open(out_path, "w", encoding="utf-8") as handle:
        json.dump(manifest, handle, ensure_ascii=False, indent=2)
    return manifest


def main():
    parser = argparse.ArgumentParser(description="Build a labelled photo dataset from the backend export.")
    parser.add_argument("export", help="path to the backend export JSON file")
    parser.add_argument("--out", default=None, help="photo_dataset.json path (default: next to this file)")
    args = parser.parse_args()
    out_path = args.out or os.path.join(
        os.path.dirname(os.path.abspath(__file__)), "photo_dataset.json"
    )
    manifest = build_dataset(args.export, out_path)
    print(f"Anh co nhan: {manifest['sampleCount']}")
    print(f"Can toi thieu de train: {manifest['minSamplesToTrain']}")
    print(f"Du de train: {'co' if manifest['readyToTrain'] else 'chua'}")
    print(manifest["note"])
    print(f"Da ghi {out_path}")


if __name__ == "__main__":
    main()
