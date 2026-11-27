"""Internal HTTP interface for flood report scoring and spatial hotspot insights."""

import hmac
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from scoring import (
    analyze_insights,
    model_available,
    score_reports,
    score_reports_ml,
)
from water_estimator import ESTIMATOR_AVAILABLE


MAX_BODY_BYTES = 512 * 1024
INTERNAL_SECRET = os.environ.get("INTERNAL_API_SECRET", "")


class ScoringHandler(BaseHTTPRequestHandler):
    timeout = 10

    def log_message(self, format, *args):
        # Structured minimal logging without leaking request bodies.
        print(f"[AI] {self.address_string()} - {format % args}", flush=True)

    def send_json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def is_authorized(self):
        # Fail closed: without a configured secret, scoring endpoints refuse
        # every request instead of serving unauthenticated. /health stays public
        # so orchestration can still see the service is up (and that auth is off).
        if not INTERNAL_SECRET:
            return False
        provided = self.headers.get("X-Internal-Auth", "")
        return hmac.compare_digest(provided.encode("utf-8"), INTERNAL_SECRET.encode("utf-8"))

    def do_GET(self):
        if self.path == "/health":
            self.send_json(200, {
                "status": "ok",
                "authProtected": bool(INTERNAL_SECRET),
                "scoring": "ml" if model_available() else "rules",
            })
        else:
            self.send_json(404, {"error": "unknown endpoint"})

    def do_POST(self):
        if self.path not in ("/score", "/insights", "/estimate-water"):
            self.send_json(404, {"error": "unknown endpoint"})
            return
        if not self.is_authorized():
            self.send_json(401, {"error": "unauthorized internal service call"})
            return
        if self.headers.get_content_type() != "application/json":
            self.send_json(415, {"error": "expected application/json"})
            return
        try:
            length = int(self.headers.get("Content-Length", ""))
            if length < 0:
                raise ValueError()
        except ValueError:
            self.send_json(400, {"error": "invalid Content-Length"})
            return
        if length > MAX_BODY_BYTES:
            self.send_json(413, {"error": "request exceeds 512 KiB"})
            return

        try:
            payload = json.loads(self.rfile.read(length))
        except (ValueError, RecursionError):
            self.send_json(400, {"error": "invalid JSON"})
            return
        if self.path == "/estimate-water":
            # Fail-closed: chua co mo hinh uoc luong that (xem
            # water_estimator.py) nen khong tra so bia. Chi tra lai muc
            # nguoi dung nhap (neu co) kem bao loi ro rang.
            reported = payload.get("reportedWaterLevelCm") if isinstance(payload, dict) else None
            if type(reported) is not int or not 0 <= reported <= 500:
                reported = None
            if not ESTIMATOR_AVAILABLE:
                self.send_json(503, {
                    "error": "chua co mo hinh uoc luong, dung muc nguoi bao",
                    "method": "user_reported",
                    "waterLevelCm": reported,
                    "confidence": "LOW",
                })
                return
            self.send_json(200, {
                "method": "user_reported",
                "waterLevelCm": reported,
                "confidence": "LOW",
            })
            return
        try:
            if self.path == "/score":
                # v3: trained model when model.json loads, v2 rules otherwise.
                scorer = score_reports_ml if model_available() else score_reports
                result = scorer(payload)
            else:
                result = analyze_insights(payload)
        except ValueError as error:
            self.send_json(422, {"error": str(error)})
            return
        except RuntimeError:
            # Model vanished mid-flight; fall back to the v2 rules.
            try:
                result = score_reports(payload)
            except ValueError as value_error:
                self.send_json(422, {"error": str(value_error)})
                return
        self.send_json(200, result)


if __name__ == "__main__":
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "8000"))
    if not INTERNAL_SECRET:
        print("[AI] WARNING: INTERNAL_API_SECRET is empty; /score and /insights will reject every request (fail-closed).", flush=True)
    print(f"[AI] Scoring engine: {'ml (trained model)' if model_available() else 'rules (v2, no model.json)'}", flush=True)
    with ThreadingHTTPServer((host, port), ScoringHandler) as server:
        print(f"Scoring service listening on {host}:{server.server_port}", flush=True)
        server.serve_forever()
