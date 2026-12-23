"""Analyze chat-log.json exported from ChatbotPanel.tsx (localStorage).

Computes intent distribution, source (local/llm) breakdown, fallback rate,
and optional Naive Bayes disagreement checks to guide chatbot retraining.

Usage:
    python3 analyze_chat_log.py chat-log.json [--model ../frontend/src/lib/chatbot-model.json]
"""

import argparse
import json
from collections import Counter

from train_chatbot import predict_nb


def analyze_log(entries, model=None):
    if not isinstance(entries, list):
        raise ValueError("chat log must be a JSON array")
    total = len(entries)
    intent_counts = Counter()
    source_counts = Counter()
    fallback_questions = []
    disagreements = []

    for item in entries:
        if not isinstance(item, dict):
            continue
        q = str(item.get("q") or "").strip()
        intent = str(item.get("intent") or "unknown")
        source = str(item.get("source") or "local")
        intent_counts[intent] += 1
        source_counts[source] += 1
        if intent in ("fallback", "out_of_scope", "unknown") and q:
            fallback_questions.append({"q": q, "intent": intent, "source": source})
        if model and q:
            pred, conf, _ = predict_nb(model, q)
            if pred != intent and conf >= 0.7:
                disagreements.append({
                    "q": q,
                    "loggedIntent": intent,
                    "nbIntent": pred,
                    "nbConfidence": round(conf, 4),
                })

    fb_count = len(fallback_questions)
    return {
        "totalMessages": total,
        "sourceDistribution": dict(source_counts),
        "intentDistribution": dict(intent_counts.most_common()),
        "fallbackCount": fb_count,
        "fallbackRate": round(fb_count / total, 4) if total else 0.0,
        "fallbackSamples": fallback_questions[:20],
        "nbDisagreements": disagreements[:20],
    }


def main():
    parser = argparse.ArgumentParser(description="Analyze exported flood-map chat-log.json.")
    parser.add_argument("log", help="path to chat-log.json")
    parser.add_argument("--model", default=None, help="optional path to chatbot-model.json")
    args = parser.parse_args()

    with open(args.log, encoding="utf-8") as handle:
        entries = json.load(handle)
    model = None
    if args.model:
        with open(args.model, encoding="utf-8") as handle:
            model = json.load(handle)
    summary = analyze_log(entries, model=model)
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
