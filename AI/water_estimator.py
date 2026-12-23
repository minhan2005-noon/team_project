"""Khung uoc luong muc nuoc tu anh (CHUA phai AI uoc luong).

Trang thai hien tai (27/11/2026): chua co anh nao co nhan muc nuoc
that, nen KHONG co mo hinh uoc luong nao duoc train. File nay chi la
khung cho san, de sau nay gan mo hinh that vao ma khong phai doi
interface:

- estimate_water_level(): hien tai chi tra lai muc nuoc do nguoi dung
  nhap (method "user_reported"), do tin cay LUON la "LOW". Day khong
  phai ket qua cua AI, va code ghi ro nhu vay de khong ai doc nham
  thanh so do AI do duoc.
- estimate_from_photo(): chua lam duoc, raise NotImplementedError.
  Chi goi ham nay khi da co mo hinh that (can toi thieu 200 anh co
  nhan, xem build_photo_dataset.py).

Endpoint POST /estimate-water trong server.py dung co nay de fail-closed:
khi chua co mo hinh that thi tra 503, khong tra so bia.
"""

import hashlib
import statistics
import struct

MIN_LABELLED_PHOTOS_TO_TRAIN = 200
MAX_PHOTO_BYTES = 2 * 1024 * 1024
MIN_PHOTO_DIMENSION = 240

ESTIMATOR_AVAILABLE = False
METHOD_USER_REPORTED = "user_reported"


def estimate_water_level(reported_cm=None, photo_available=False):
    """Tra ve muc nuoc hien co, kem phuong phap va do tin cay.

    Hien tai method luon la "user_reported": lay muc nguoi dung nhap,
    khong phan tich anh. confidence luon "LOW" vi muc do nguoi bao
    chua duoc kiem chung bang anh hay cam bien.
    """
    water = None
    if type(reported_cm) is int and 0 <= reported_cm <= 500:
        water = reported_cm
    return {
        "method": METHOD_USER_REPORTED,
        "waterLevelCm": water,
        "confidence": "LOW",
        "note": (
            "Chua co mo hinh AI uoc luong muc nuoc tu anh; "
            "day la muc do nguoi dung nhap, do tin cay thap."
            if water is not None else
            "Chua co mo hinh AI uoc luong muc nuoc tu anh va "
            "khong co muc do nguoi dung nhap."
        ),
        "photoAvailable": bool(photo_available),
    }


def estimate_from_photo(photo_bytes):
    """Uoc luong muc nuoc tu anh. Chua co mo hinh that nen chua dung duoc."""
    raise NotImplementedError(
        "Chua co mo hinh uoc luong muc nuoc tu anh: thieu anh co nhan "
        "de train (can toi thieu 200 anh, hien co 0-3 anh mau). "
        "Dung estimate_water_level() voi muc nguoi dung nhap thay the."
    )


def _jpeg_dimensions(data):
    i = 2
    n = len(data)
    while i + 9 < n:
        if data[i] != 0xFF:
            i += 1
            continue
        marker = data[i + 1]
        if marker in (0xC0, 0xC1, 0xC2):
            h, w = struct.unpack(">HH", data[i + 5 : i + 9])
            return w, h
        if marker in (0xD8, 0xD9, 0x01) or 0xD0 <= marker <= 0xD7:
            i += 2
            continue
        if i + 4 > n:
            break
        seg_len = struct.unpack(">H", data[i + 2 : i + 4])[0]
        if seg_len < 2:
            break
        i += 2 + seg_len
    return None, None


def _webp_dimensions(data):
    if len(data) < 30:
        return None, None
    chunk = data[12:16]
    if chunk == b"VP8X":
        w = 1 + int.from_bytes(data[24:27], "little")
        h = 1 + int.from_bytes(data[27:30], "little")
        return w, h
    if chunk == b"VP8L":
        b0, b1, b2, b3 = data[21:25]
        w = 1 + (((b1 & 0x3F) << 8) | b0)
        h = 1 + (((b3 & 0x0F) << 10) | (b2 << 2) | ((b1 & 0xC0) >> 6))
        return w, h
    if chunk == b"VP8 " and data[23:26] == b"\x9d\x01\x2a":
        w = struct.unpack("<H", data[26:28])[0] & 0x3FFF
        h = struct.unpack("<H", data[28:30])[0] & 0x3FFF
        return w, h
    return None, None


def inspect_photo_bytes(photo_bytes):
    """Kiem tra dinh dang, kich thuoc, do phan giai va SHA-256 cua anh (khong dung Pillow)."""
    if not isinstance(photo_bytes, (bytes, bytearray)) or len(photo_bytes) == 0:
        return {
            "valid": False,
            "format": None,
            "width": None,
            "height": None,
            "sizeBytes": 0,
            "sha256": None,
            "issues": ["UNSUPPORTED_FORMAT"],
        }
    data = bytes(photo_bytes)
    size_bytes = len(data)
    sha256 = hashlib.sha256(data).hexdigest()
    issues = []
    if size_bytes > MAX_PHOTO_BYTES:
        issues.append("TOO_LARGE")

    fmt = None
    width = height = None
    if data[:8] == b"\x89PNG\r\n\x1a\n" and len(data) >= 24 and data[12:16] == b"IHDR":
        fmt = "png"
        width, height = struct.unpack(">II", data[16:24])
    elif data[:3] == b"\xff\xd8\xff":
        fmt = "jpeg"
        width, height = _jpeg_dimensions(data)
    elif data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        fmt = "webp"
        width, height = _webp_dimensions(data)
    else:
        issues.append("UNSUPPORTED_FORMAT")

    if width is not None and height is not None:
        if width < MIN_PHOTO_DIMENSION or height < MIN_PHOTO_DIMENSION:
            issues.append("LOW_RESOLUTION")

    return {
        "valid": len(issues) == 0,
        "format": fmt,
        "width": width,
        "height": height,
        "sizeBytes": size_bytes,
        "sha256": sha256,
        "issues": issues,
    }


def assess_reported_water_level(reported_cm=None, nearby_levels=None):
    """Danh gia muc nuoc nguoi bao so voi trung vi lan can (van giu method=user_reported)."""
    base = estimate_water_level(reported_cm=reported_cm, photo_available=False)
    valid_nearby = [v for v in (nearby_levels or []) if type(v) is int and 0 <= v <= 500]
    median_cm = statistics.median(valid_nearby) if valid_nearby else None
    water = base["waterLevelCm"]
    dev = round(abs(water - median_cm), 1) if (water is not None and median_cm is not None) else None
    outlier = dev is not None and dev > 25.0
    return {
        **base,
        "nearbyMedianCm": median_cm,
        "deviationCm": dev,
        "outlier": outlier,
    }
