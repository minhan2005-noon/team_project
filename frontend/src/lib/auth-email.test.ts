import { describe, expect, it } from "vitest";
import { normalizeEmailInput } from "./auth-email";

/* Email gõ trên điện thoại rất hay dính khoảng trắng đầu/cuối (bàn phím
   tự thêm dấu cách sau khi chọn gợi ý) — server Better Auth không tự cắt
   trắng nên trả 400 INVALID_EMAIL cho những email đó. Chuẩn hoá ở client
   trước khi gửi là cách sửa (xem trang Quên mật khẩu). */
describe("normalizeEmailInput", () => {
  it("cắt khoảng trắng đầu/cuối", () => {
    expect(normalizeEmailInput("  member@test.local ")).toBe("member@test.local");
    expect(normalizeEmailInput("\tadmin@test.local\n")).toBe("admin@test.local");
  });

  it("viết thường toàn bộ email", () => {
    expect(normalizeEmailInput("Member@TEST.Local")).toBe("member@test.local");
  });

  it("giữ nguyên email đã sạch", () => {
    expect(normalizeEmailInput("member@test.local")).toBe("member@test.local");
  });

  it("chuỗi rỗng vẫn là rỗng", () => {
    expect(normalizeEmailInput("")).toBe("");
    expect(normalizeEmailInput("   ")).toBe("");
  });
});
