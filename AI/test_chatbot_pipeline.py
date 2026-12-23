"""Tests for Vietnamese chatbot normalization, NB model, and chat-log analyzer."""

import json
import os
import unittest

from analyze_chat_log import analyze_log
from train_chatbot import normalize, predict_nb

HERE = os.path.dirname(os.path.abspath(__file__))
MODEL_PATH = os.path.join(HERE, "..", "frontend", "src", "lib", "chatbot-model.json")


class ChatbotPipelineTests(unittest.TestCase):
    def test_vietnamese_abbreviations_normalized(self):
        self.assertEqual(
            normalize("Q6 có ngập ko, nc sâu bn?"),
            "quan 6 co ngap khong nuoc sau bao nhieu",
        )
        self.assertEqual(normalize("Q12 đi đc ko?"), "quan 12 di duoc khong")
        self.assertEqual(normalize("lụt ở SG"), "ngap o sai gon")

    def test_nb_model_recognizes_new_intents(self):
        with open(MODEL_PATH, encoding="utf-8") as handle:
            model = json.load(handle)
        for q, expected in [
            ("Bao lâu thì nước rút?", "drain_estimate"),
            ("Xác nhận tại chỗ là gì?", "how_onsite"),
            ("Chỉ đường tránh ngập tới chợ Bình Tây", "flood_route_to"),
        ]:
            pred, conf, _ = predict_nb(model, q)
            self.assertEqual(pred, expected, f"Expected {expected} for {q}, got {pred} ({conf:.2f})")

    def test_analyze_chat_log_summary(self):
        sample = [
            {"q": "Q6 ngập ko?", "intent": "flood_area", "source": "local", "time": "2026-12-01T00:00:00Z"},
            {"q": "abc xyz", "intent": "fallback", "source": "llm", "time": "2026-12-01T00:01:00Z"},
        ]
        res = analyze_log(sample)
        self.assertEqual(res["totalMessages"], 2)
        self.assertEqual(res["fallbackCount"], 1)
        self.assertEqual(res["fallbackRate"], 0.5)
        self.assertEqual(res["sourceDistribution"]["llm"], 1)


if __name__ == "__main__":
    unittest.main()
