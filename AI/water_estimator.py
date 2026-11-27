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

MIN_LABELLED_PHOTOS_TO_TRAIN = 200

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
