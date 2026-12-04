import { describe, expect, it } from "vitest";
import {
  COMPRESS_MAX_EDGE_PX,
  COMPRESS_THRESHOLD_BYTES,
  MAX_PHOTO_BYTES,
  compressImageFile,
  imageExceedsLimit,
  isCompressiblePhotoType,
  resizeDimensions,
  shouldCompressImage,
} from "./image";

function fakeFile(type: string, size: number, name = "anh.jpg"): File {
  return new File([new Uint8Array(size)], name, { type });
}

describe("isCompressiblePhotoType", () => {
  it.each([
    ["image/jpeg", true],
    ["image/png", true],
    ["image/webp", true],
    ["image/gif", false],
    ["image/heic", false],
    ["", false],
  ])("%s -> %s", (type, expected) => {
    expect(isCompressiblePhotoType(type)).toBe(expected);
  });
});

describe("shouldCompressImage", () => {
  it("ảnh JPEG 5 MB thì nén", () => {
    expect(shouldCompressImage(fakeFile("image/jpeg", 5 * 1024 * 1024))).toBe(true);
  });
  it("ảnh PNG 3 MB thì nén", () => {
    expect(shouldCompressImage(fakeFile("image/png", 3 * 1024 * 1024))).toBe(true);
  });
  it("ảnh JPEG 1 MB thì giữ nguyên", () => {
    expect(shouldCompressImage(fakeFile("image/jpeg", 1024 * 1024))).toBe(false);
  });
  it("ảnh đúng ngưỡng ~1,5 MB thì giữ nguyên", () => {
    expect(shouldCompressImage(fakeFile("image/jpeg", COMPRESS_THRESHOLD_BYTES))).toBe(false);
  });
  it("ảnh GIF 5 MB không nén được thì không nén", () => {
    expect(shouldCompressImage(fakeFile("image/gif", 5 * 1024 * 1024))).toBe(false);
  });
});

describe("resizeDimensions", () => {
  it("ảnh ngang 4000x3000 -> 1920x1440", () => {
    expect(resizeDimensions(4000, 3000)).toEqual({ width: 1920, height: 1440 });
  });
  it("ảnh dọc 3000x4000 -> 1440x1920", () => {
    expect(resizeDimensions(3000, 4000)).toEqual({ width: 1440, height: 1920 });
  });
  it("ảnh vuông 3000x3000 -> 1920x1920", () => {
    expect(resizeDimensions(3000, 3000)).toEqual({ width: 1920, height: 1920 });
  });
  it("ảnh nhỏ 800x600 giữ nguyên, không phóng to", () => {
    expect(resizeDimensions(800, 600)).toEqual({ width: 800, height: 600 });
  });
  it("ảnh đúng 1920 ở cạnh dài giữ nguyên", () => {
    expect(resizeDimensions(1920, 1080)).toEqual({ width: 1920, height: 1080 });
  });
  it("giới hạn tùy chọn vẫn giữ tỉ lệ", () => {
    expect(resizeDimensions(1000, 500, 500)).toEqual({ width: 500, height: 250 });
  });
  it("cạnh dài tối đa luôn bằng maxEdge", () => {
    const r = resizeDimensions(4032, 3024);
    expect(Math.max(r.width, r.height)).toBe(COMPRESS_MAX_EDGE_PX);
  });
});

describe("imageExceedsLimit", () => {
  it("đúng 2 MB thì không vượt", () => {
    expect(imageExceedsLimit(MAX_PHOTO_BYTES)).toBe(false);
  });
  it("hơn 2 MB một byte thì vượt", () => {
    expect(imageExceedsLimit(MAX_PHOTO_BYTES + 1)).toBe(true);
  });
  it("5 MB thì vượt", () => {
    expect(imageExceedsLimit(5 * 1024 * 1024)).toBe(true);
  });
});

describe("compressImageFile", () => {
  it("ảnh nhỏ thì trả nguyên file gốc, không nén", async () => {
    const file = fakeFile("image/jpeg", 1024 * 1024);
    await expect(compressImageFile(file)).resolves.toBe(file);
  });
  it("không có canvas (môi trường test) thì báo lỗi rõ bằng tiếng Việt", async () => {
    // Môi trường test dùng node, không có document/canvas nên hàm nén thật
    // không chạy được ở đây — chỉ kiểm chứng nó báo lỗi rõ ràng, phần nén
    // thật kiểm chứng bằng tay trên trình duyệt sau khi merge.
    const file = fakeFile("image/jpeg", 5 * 1024 * 1024);
    await expect(compressImageFile(file)).rejects.toThrow("không nén được ảnh");
  });
});
