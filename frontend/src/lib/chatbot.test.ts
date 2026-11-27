import { afterEach, expect, it, vi } from "vitest";
import { answerChat, type ChatContext } from "./chatbot";
import type { StoredReport } from "./reports";

const report: StoredReport = {
  id: "test-report",
  address: "Địa chỉ kiểm thử không được gửi",
  description: "Nội dung báo cáo kiểm thử",
  latitude: 10.75,
  longitude: 106.65,
  waterLevelCm: 40,
  createdAt: "2026-11-26T00:00:00Z",
  authorName: "Tên tác giả kiểm thử",
  confirmCount: 8,
  disputeCount: 2,
  isOwner: false,
  myVerdict: null,
  hidden: false,
  duplicatePhoto: false,
  trustScore: 2,
  canResolve: false,
  canReopen: false,
};
const map: ChatContext = { reports: [report], visibleReports: [report] };
const question = "Vì sao đường thường ngập?";

afterEach(() => vi.unstubAllGlobals());

it("answers a Gemini-eligible question locally unless this send is explicitly approved", async () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);

  expect((await answerChat(question, map)).text).toBeTruthy();
  expect(request).not.toHaveBeenCalled();
});

it("sends the approved question and aggregate bands to the app endpoint", async () => {
  const request = vi.fn<typeof fetch>(async () => Response.json({ ok: true, text: "Phản hồi kiểm thử." }));
  vi.stubGlobal("fetch", request);

  const result = await answerChat(question, map, {}, { allowGemini: true });

  expect(result.text).toBe("Phản hồi kiểm thử.");
  expect(request).toHaveBeenCalledTimes(1);
  const [[url, options]] = request.mock.calls;
  expect(url).toBe("/api/chat");
  expect(JSON.parse(String(options?.body))).toEqual({
    consent: true,
    question,
    intent: result.memory?.lastIntent,
    visibleReports: "1–5",
    severeReports: "1–5",
  });
});

it("drops an approved send when the previous account's chat request is cancelled", async () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  const signal = AbortSignal.abort();

  expect((await answerChat(question, map, {}, { allowGemini: true, signal })).text).toBeTruthy();
  expect(request).not.toHaveBeenCalled();
});
