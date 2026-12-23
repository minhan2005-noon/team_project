"""Test cho retrain.py, water_estimator.py, build_photo_dataset.py va
endpoint POST /estimate-water trong server.py.

Chay tu thu muc AI/: python3 -B -m unittest test_retrain -v
"""

import hashlib
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.request
import urllib.error

HERE = os.path.dirname(os.path.abspath(__file__))

from build_photo_dataset import build_dataset
from evaluate_model import run_evaluation
from retrain import (
    binary_metrics,
    build_real_dataset,
    expected_calibration_error,
    roc_auc,
    stratified_split,
)
from water_estimator import (
    ESTIMATOR_AVAILABLE,
    assess_reported_water_level,
    estimate_from_photo,
    estimate_water_level,
    inspect_photo_bytes,
)

EXPORTED_AT = "2026-11-27T10:00:00Z"


def _make_export(n_reports, votes_per_report):
    """Tao export gia lap: n_reports bao cao, moi bao cao co votes.
    votes_per_report: ham (i) -> (so DUNG, so SAI)."""
    reports = []
    votes = []
    for i in range(n_reports):
        rid = f"r-{i}"
        reports.append({
            "id": rid,
            "latitude": 10.7475 + (i % 10) * 0.01,
            "longitude": 106.6413 + (i // 10) * 0.01,
            "waterLevelCm": 20 + (i % 5) * 10,
            "createdAt": "2026-11-27T08:00:00Z",
            "hidden": False,
        })
        n_dung, n_sai = votes_per_report(i)
        for k in range(n_dung):
            votes.append({"reportId": rid, "userId": f"u-dung-{k}",
                          "verdict": "DUNG", "createdAt": "2026-11-27T09:00:00Z"})
        for k in range(n_sai):
            votes.append({"reportId": rid, "userId": f"u-sai-{k}",
                          "verdict": "SAI", "createdAt": "2026-11-27T09:00:00Z"})
    return {"exportedAt": EXPORTED_AT, "reports": reports, "votes": votes, "labels": []}


def _write_tmp(data):
    handle = tempfile.NamedTemporaryFile(
        "w", suffix=".json", delete=False, encoding="utf-8"
    )
    json.dump(data, handle, ensure_ascii=False)
    handle.close()
    return handle.name


class RetrainTests(unittest.TestCase):
    def test_empty_export_keeps_model(self):
        """0 phieu that -> 0 mau, quyet dinh GIU, khong doi model.json."""
        export = {"exportedAt": EXPORTED_AT, "reports": [], "votes": [], "labels": []}
        path = _write_tmp(export)
        try:
            rows, stats, _when = build_real_dataset(path)
            self.assertEqual(rows, [])
            self.assertEqual(stats["labelled_samples"], 0)
        finally:
            os.unlink(path)

    def test_sample_export_has_zero_real_samples(self):
        """File export mau (3 bao cao mau, 0 phieu) -> 0 mau that."""
        sample = os.path.join(HERE, "export_sample_empty.json")
        rows, stats, _when = build_real_dataset(sample)
        self.assertEqual(stats["labelled_samples"], 0)
        self.assertEqual(stats["reports_total"], 3)
        self.assertEqual(stats["votes_total"], 0)

    def test_synthetic_export_trains_and_replaces(self):
        """Fixture tong hop 120 mau co nhan -> train duoc va THAY model."""
        from retrain import train_on_rows
        export = _make_export(120, lambda i: (3, 0) if i % 2 == 0 else (0, 4))
        path = _write_tmp(export)
        try:
            rows, stats, _when = build_real_dataset(path)
            self.assertEqual(stats["labelled_samples"], 120)
            model, metrics, n_train, n_valid = train_on_rows(rows, seed=123)
            self.assertEqual(model["version"], "v3-real")
            self.assertEqual(model["samples"], 120)
            self.assertEqual(n_train + n_valid, 120)
            self.assertIsInstance(metrics["credibility_accuracy"], float)
            self.assertIsInstance(metrics["hidden_accuracy"], float)
        finally:
            os.unlink(path)

    def test_retrain_cli_empty_keeps_model_file(self):
        """Chay that CLI tren export 0 phieu: model.json khong doi 1 byte."""
        model_path = os.path.join(HERE, "model.json")
        with open(model_path, "rb") as handle:
            before = hashlib.sha256(handle.read()).hexdigest()
        with tempfile.TemporaryDirectory() as tmp:
            report_path = os.path.join(tmp, "retrain_report.json")
            sample = os.path.join(HERE, "export_sample_empty.json")
            proc = subprocess.run(
                [sys.executable, os.path.join(HERE, "retrain.py"), sample,
                 "--model", model_path, "--report", report_path],
                capture_output=True, text=True, cwd=HERE,
            )
            self.assertEqual(proc.returncode, 0, proc.stderr)
            with open(model_path, "rb") as handle:
                after = hashlib.sha256(handle.read()).hexdigest()
            self.assertEqual(before, after)
            with open(report_path, encoding="utf-8") as handle:
                report = json.load(handle)
            self.assertEqual(report["realSamples"], 0)
            self.assertEqual(report["decision"], "KEEP")
            self.assertTrue(report["modelKept"])
            self.assertIsNone(report["heldOutAccuracy"])

    def test_latest_vote_wins_and_ties_skipped(self):
        """Cung nguoi doi phieu -> chi phieu moi nhat tinh; hoa thi bo."""
        export = {
            "exportedAt": EXPORTED_AT,
            "reports": [
                {"id": "a", "latitude": 10.7475, "longitude": 106.6413,
                 "waterLevelCm": 30, "createdAt": "2026-11-27T08:00:00Z",
                 "hidden": False},
                {"id": "b", "latitude": 10.7575, "longitude": 106.6513,
                 "waterLevelCm": 30, "createdAt": "2026-11-27T08:00:00Z",
                 "hidden": False},
            ],
            "votes": [
                {"reportId": "a", "userId": "u1", "verdict": "SAI",
                 "createdAt": "2026-11-27T08:30:00Z"},
                {"reportId": "a", "userId": "u1", "verdict": "DUNG",
                 "createdAt": "2026-11-27T09:00:00Z"},
                {"reportId": "b", "userId": "u1", "verdict": "DUNG",
                 "createdAt": "2026-11-27T09:00:00Z"},
                {"reportId": "b", "userId": "u2", "verdict": "SAI",
                 "createdAt": "2026-11-27T09:00:00Z"},
            ],
            "labels": [],
        }
        path = _write_tmp(export)
        try:
            rows, stats, _when = build_real_dataset(path)
            # a: chi tinh DUNG moi nhat -> co nhan; b: hoa 1-1 -> bo qua.
            self.assertEqual(stats["labelled_samples"], 1)
            self.assertEqual(stats["skipped_ties"], 1)
            self.assertEqual(rows[0][1], 1)
        finally:
            os.unlink(path)

    def test_invalid_verdict_rejected(self):
        export = {
            "exportedAt": EXPORTED_AT,
            "reports": [{"id": "a", "latitude": 10.7475, "longitude": 106.6413,
                         "waterLevelCm": 30, "createdAt": "2026-11-27T08:00:00Z",
                         "hidden": False}],
            "votes": [{"reportId": "a", "userId": "u1", "verdict": "DUNG_ROI",
                       "createdAt": "2026-11-27T09:00:00Z"}],
            "labels": [],
        }
        path = _write_tmp(export)
        try:
            with self.assertRaises(ValueError):
                build_real_dataset(path)
        finally:
            os.unlink(path)

    def test_stratified_split_and_metrics_on_imbalanced_data(self):
        rows = [([float(i), 0.0], 1, 0) for i in range(92)] + [([float(i), 1.0], 0, 1) for i in range(8)]
        tr, va = stratified_split(rows, train_ratio=0.8, seed=42)
        self.assertEqual(len(tr) + len(va), 100)
        self.assertGreater(sum(rows[i][2] for i in va), 0)
        self.assertGreater(sum(rows[i][2] for i in tr), 0)

        m = binary_metrics([0.9, 0.2, 0.8, 0.1], [1, 0, 1, 0], 0.5)
        self.assertEqual(m["accuracy"], 1.0)
        self.assertEqual(m["f1"], 1.0)
        self.assertEqual(roc_auc([0.9, 0.2, 0.8, 0.1], [1, 0, 1, 0]), 1.0)
        self.assertLessEqual(expected_calibration_error([0.9, 0.1], [1, 0]), 0.15)

    def test_retrain_gate_rejects_degenerate_all_zero_hidden_predictor(self):
        """Even if hidden_accuracy >= 0.70 (majority class), F1/recall=0 must KEEP old model."""
        export = _make_export(105, lambda i: (3, 0) if i < 95 else (0, 4))
        path = _write_tmp(export)
        model_path = os.path.join(HERE, "model.json")
        with open(model_path, "rb") as handle:
            before = hashlib.sha256(handle.read()).hexdigest()
        try:
            with tempfile.TemporaryDirectory() as tmp:
                report_path = os.path.join(tmp, "retrain_report.json")
                # Force train_on_rows to return a degenerate 0-recall hidden head
                import retrain as retrain_mod
                orig_train = retrain_mod.train_on_rows
                def fake_train(_rows, seed=123):
                    return (
                        {"version": "bad"},
                        {
                            "credibility_accuracy": 0.90,
                            "credibility_f1": 0.92,
                            "hidden_accuracy": 0.90,
                            "hidden_precision": 0.0,
                            "hidden_recall": 0.0,
                            "hidden_f1": 0.0,
                            "hidden_threshold": 0.9,
                        },
                        84,
                        21,
                    )
                retrain_mod.train_on_rows = fake_train
                try:
                    sys_argv_bak = sys.argv
                    sys.argv = ["retrain.py", path, "--model", model_path, "--report", report_path]
                    retrain_mod.main()
                    sys.argv = sys_argv_bak
                finally:
                    retrain_mod.train_on_rows = orig_train
                with open(report_path, encoding="utf-8") as handle:
                    rep = json.load(handle)
                self.assertEqual(rep["decision"], "KEEP")
                self.assertTrue(rep["modelKept"])
                with open(model_path, "rb") as handle:
                    after = hashlib.sha256(handle.read()).hexdigest()
                self.assertEqual(before, after)
        finally:
            os.unlink(path)

    def test_evaluate_model_smoke(self):
        rep = run_evaluation(samples=160, valid_samples=40, folds=3)
        self.assertEqual(rep["modelVersion"], "v3")
        self.assertIn("heldOut", rep)
        self.assertIn("crossValidation", rep)
        self.assertIn("ablation", rep)
        self.assertEqual(len(rep["ablation"]["groups"]), 6)


class EstimatorTests(unittest.TestCase):
    def test_estimator_is_user_reported_low_confidence(self):
        self.assertFalse(ESTIMATOR_AVAILABLE)
        result = estimate_water_level(reported_cm=35)
        self.assertEqual(result["method"], "user_reported")
        self.assertEqual(result["waterLevelCm"], 35)
        self.assertEqual(result["confidence"], "LOW")

    def test_estimator_invalid_reported_level(self):
        result = estimate_water_level(reported_cm=999)
        self.assertIsNone(result["waterLevelCm"])
        self.assertEqual(result["method"], "user_reported")

    def test_estimate_from_photo_not_implemented(self):
        with self.assertRaises(NotImplementedError):
            estimate_from_photo(b"fake-bytes")

    def test_inspect_photo_bytes_png_and_low_res_and_invalid(self):
        import struct
        png_ok = b"\x89PNG\r\n\x1a\n" + struct.pack(">I", 13) + b"IHDR" + struct.pack(">II", 640, 480) + b"\x08\x02\x00\x00\x00"
        res_ok = inspect_photo_bytes(png_ok)
        self.assertTrue(res_ok["valid"])
        self.assertEqual(res_ok["format"], "png")
        self.assertEqual((res_ok["width"], res_ok["height"]), (640, 480))

        png_small = b"\x89PNG\r\n\x1a\n" + struct.pack(">I", 13) + b"IHDR" + struct.pack(">II", 120, 120) + b"\x08\x02\x00\x00\x00"
        res_small = inspect_photo_bytes(png_small)
        self.assertFalse(res_small["valid"])
        self.assertIn("LOW_RESOLUTION", res_small["issues"])

        res_bad = inspect_photo_bytes(b"not-an-image")
        self.assertFalse(res_bad["valid"])
        self.assertIn("UNSUPPORTED_FORMAT", res_bad["issues"])

    def test_assess_reported_water_level_outlier(self):
        consistent = assess_reported_water_level(35, [30, 35, 40])
        self.assertFalse(consistent["outlier"])
        self.assertEqual(consistent["method"], "user_reported")
        outlier = assess_reported_water_level(95, [30, 35, 40])
        self.assertTrue(outlier["outlier"])
        self.assertEqual(outlier["deviationCm"], 60)


class PhotoDatasetTests(unittest.TestCase):
    def test_sample_export_has_three_labels_not_enough(self):
        """Export mau co 3 nhan anh mau -> dem = 3, chua du train."""
        sample = os.path.join(HERE, "export_sample_empty.json")
        with tempfile.TemporaryDirectory() as tmp:
            out_path = os.path.join(tmp, "photo_dataset.json")
            manifest = build_dataset(sample, out_path)
            self.assertEqual(manifest["sampleCount"], 3)
            self.assertFalse(manifest["readyToTrain"])
            self.assertEqual(manifest["minSamplesToTrain"], 200)
            with open(out_path, encoding="utf-8") as handle:
                saved = json.load(handle)
            self.assertEqual(saved["sampleCount"], 3)

    def test_empty_labels(self):
        export = {"exportedAt": EXPORTED_AT, "reports": [], "votes": [], "labels": []}
        path = _write_tmp(export)
        try:
            with tempfile.TemporaryDirectory() as tmp:
                manifest = build_dataset(path, os.path.join(tmp, "ds.json"))
                self.assertEqual(manifest["sampleCount"], 0)
                self.assertFalse(manifest["readyToTrain"])
        finally:
            os.unlink(path)

    def test_dedup_and_distribution(self):
        export = {
            "exportedAt": EXPORTED_AT,
            "reports": [],
            "votes": [],
            "labels": [
                {"reportId": "r1", "photoId": "p1", "reportedWaterLevelCm": 10, "createdAt": "2026-11-27T08:00:00Z"},
                {"reportId": "r1", "photoId": "p1", "reportedWaterLevelCm": 25, "createdAt": "2026-11-27T09:00:00Z"},
                {"reportId": "r2", "photoId": "p2", "reportedWaterLevelCm": 45, "createdAt": "2026-11-27T09:00:00Z"},
            ],
        }
        path = _write_tmp(export)
        try:
            with tempfile.TemporaryDirectory() as tmp:
                manifest = build_dataset(path, os.path.join(tmp, "ds.json"))
                self.assertEqual(manifest["sampleCount"], 2)
                self.assertEqual(manifest["duplicateCount"], 1)
                self.assertEqual(manifest["distribution"], {"nhe": 0, "vua": 1, "nang": 1})
                self.assertTrue(manifest["imbalanceWarning"])
        finally:
            os.unlink(path)


def _free_port():
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
    sock.close()
    return port


class ServerEstimateWaterTests(unittest.TestCase):
    def test_estimate_water_returns_503(self):
        """POST /estimate-water fail-closed: 503, khong tra so bia."""
        port = _free_port()
        env = dict(os.environ, INTERNAL_API_SECRET="test-secret", PORT=str(port))
        proc = subprocess.Popen(
            [sys.executable, os.path.join(HERE, "server.py")],
            cwd=HERE, env=env,
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
        )
        try:
            deadline = time.time() + 10
            while time.time() < deadline:
                try:
                    req = urllib.request.Request(
                        f"http://127.0.0.1:{port}/health", method="GET"
                    )
                    with urllib.request.urlopen(req, timeout=2) as resp:
                        self.assertEqual(resp.status, 200)
                        break
                except Exception:
                    time.sleep(0.2)
            else:
                self.fail("server did not start")
            body = json.dumps({"reportedWaterLevelCm": 40}).encode("utf-8")
            req = urllib.request.Request(
                f"http://127.0.0.1:{port}/estimate-water",
                data=body, method="POST",
                headers={"Content-Type": "application/json",
                         "X-Internal-Auth": "test-secret"},
            )
            try:
                with urllib.request.urlopen(req, timeout=5) as resp:
                    self.fail(f"expected 503, got {resp.status}")
            except urllib.error.HTTPError as error:
                self.assertEqual(error.code, 503)
                payload = json.loads(error.read().decode("utf-8"))
                self.assertIn("chua co mo hinh uoc luong", payload["error"])
                self.assertEqual(payload["method"], "user_reported")
                self.assertEqual(payload["waterLevelCm"], 40)
        finally:
            proc.terminate()
            proc.wait(timeout=10)


if __name__ == "__main__":
    unittest.main()
