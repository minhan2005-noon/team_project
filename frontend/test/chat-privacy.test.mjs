import assert from "node:assert/strict";
import test from "node:test";
import {
  buildGeminiRequest, geminiPrompt, MAX_CHAT_QUESTION_CHARS, parseGeminiRequest,
} from "../src/lib/chatPrivacy.ts";

const question = "Vì sao đường dễ ngập?";
const valid = buildGeminiRequest(question, "flood_forecast", 17, 4);

test("Gemini request and prompt contain only the question, known intent and coarse report bands", () => {
  assert.deepEqual(valid, {
    consent: true, question, intent: "flood_forecast", visibleReports: "6–20", severeReports: "1–5",
  });
  assert.deepEqual(parseGeminiRequest({ ...valid, question: ` ${question} ` }), valid);
  assert.equal(geminiPrompt(valid), [
    "Câu hỏi của người dùng: Vì sao đường dễ ngập?",
    "Ý định bot đoán: flood_forecast",
    "Khoảng số điểm ngập đang hiển thị: 6–20.",
    "Khoảng số điểm ngập nặng đang hiển thị: 1–5.",
  ].join("\n"));
});

test("chat input rejects missing consent, arbitrary context and unrecognized values", () => {
  for (const rejected of [
    null,
    { ...valid, consent: false },
    { question, intent: valid.intent, visibleReports: valid.visibleReports, severeReports: valid.severeReports },
    { ...valid, context: "Thông tin từng báo cáo" },
    { ...valid, authorId: "another-field" },
    { ...valid, intent: "unknown" },
    { ...valid, question: "a".repeat(MAX_CHAT_QUESTION_CHARS + 1) },
    { ...valid, visibleReports: "17" },
    { ...valid, severeReports: "trên 50" },
  ]) {
    assert.equal(parseGeminiRequest(rejected), null);
  }
});

test("the count bands include the empty map and cover higher counts without exact values", () => {
  assert.equal(buildGeminiRequest(question, valid.intent, 0, 0).visibleReports, "0");
  assert.equal(buildGeminiRequest(question, valid.intent, 50, 10).visibleReports, "21–50");
  assert.equal(buildGeminiRequest(question, valid.intent, 51, 0).visibleReports, "trên 50");
});
