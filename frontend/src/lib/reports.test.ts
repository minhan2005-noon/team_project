import { afterEach, expect, it, vi } from "vitest";
import { reportRequest } from "./reports";
afterEach(() => vi.unstubAllGlobals());
it("explains expired sessions", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", {status:401})));
  await expect(reportRequest()).rejects.toThrow("Phiên đăng nhập đã hết hạn");
});
it("preserves validation feedback", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({error:"Mức nước không hợp lệ"}), {status:400})));
  await expect(reportRequest("", "POST", {})).rejects.toThrow("Mức nước không hợp lệ");
});
it("accepts an empty delete response", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, {status:204})));
  await expect(reportRequest("/id", "DELETE")).resolves.toBeUndefined();
});
it("handles HTML errors from an upstream service", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<h1>Unavailable</h1>", {status:503})));
  await expect(reportRequest()).rejects.toThrow("Yêu cầu chưa thành công");
});
