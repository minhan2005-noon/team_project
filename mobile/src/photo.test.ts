import { describe, expect, it } from "vitest";
import {
  JPEG_QUALITY,
  MAX_EDGE_PX,
  MAX_PHOTO_BYTES,
  SKIP_COMPRESSION_BYTES,
  computeResizeDimensions,
  estimateBytesFromBase64,
  needsCompression,
} from "./photo";

describe("ước lượng dung lượng ảnh", () => {
  it("base64 dài 4 ký tự ~ 3 byte", () => {
    expect(estimateBytesFromBase64(4)).toBe(3);
    expect(estimateBytesFromBase64(2 * 1024 * 1024 * 4)).toBe(2 * 1024 * 1024 * 3);
  });
});

describe("tính kích thước thu nhỏ", () => {
  it("ảnh ngang 4032x3024 thu về cạnh dài 1920", () => {
    expect(computeResizeDimensions(4032, 3024)).toEqual({ width: 1920, height: 1440 });
  });

  it("ảnh dọc 3024x4032 thu về cạnh dài 1920", () => {
    expect(computeResizeDimensions(3024, 4032)).toEqual({ width: 1440, height: 1920 });
  });

  it("ảnh vuông 3000x3000 thu về 1920x1920", () => {
    expect(computeResizeDimensions(3000, 3000)).toEqual({ width: 1920, height: 1920 });
  });

  it("ảnh đã nhỏ hơn 1920 thì giữ nguyên", () => {
    expect(computeResizeDimensions(1200, 900)).toEqual({ width: 1200, height: 900 });
    expect(computeResizeDimensions(1920, 1080)).toEqual({ width: 1920, height: 1080 });
  });

  it("tôn trọng maxEdge truyền vào", () => {
    expect(computeResizeDimensions(4000, 2000, 1000)).toEqual({ width: 1000, height: 500 });
  });
});

describe("quyết định có nén ảnh hay không", () => {
  it("ảnh nhỏ (dưới 1,5 MiB, cạnh ngắn) thì giữ nguyên", () => {
    expect(needsCompression({ width: 1200, height: 900, bytes: 800 * 1024 })).toBe(false);
  });

  it("ảnh trên 1,5 MiB thì nén dù kích thước vừa", () => {
    expect(needsCompression({ width: 1200, height: 900, bytes: SKIP_COMPRESSION_BYTES + 1 })).toBe(true);
  });

  it("ảnh cạnh dài hơn 1920px thì nén dù dung lượng nhỏ", () => {
    expect(needsCompression({ width: 4032, height: 3024, bytes: 500 * 1024 })).toBe(true);
  });

  it("ảnh điện thoại 12MP 3MB thì nén", () => {
    expect(needsCompression({ width: 4032, height: 3024, bytes: 3 * 1024 * 1024 })).toBe(true);
  });
});

describe("hằng số nén", () => {
  it("giới hạn 2 MiB, cạnh tối đa 1920px, chất lượng JPEG 0.8", () => {
    expect(MAX_PHOTO_BYTES).toBe(2 * 1024 * 1024);
    expect(MAX_EDGE_PX).toBe(1920);
    expect(JPEG_QUALITY).toBe(0.8);
  });
});
