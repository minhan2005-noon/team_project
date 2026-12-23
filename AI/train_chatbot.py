"""Generate 100k+ chatbot training examples and train a Naive Bayes intent
classifier for the flood-map chatbot (frontend/src/lib/chatbot.ts).

Why train instead of hand-written keyword rules?
- Keyword rules only recognise the exact phrases someone wrote down. A
  classifier trained on 100k+ generated questions learns which WORDS point
  at which intent, so new phrasings ("cho mình hỏi đường từ A sang B có
  ngập không ạ") are understood even though nobody typed that exact
  sentence before.
- The data is SYNTHETIC: template questions with slots (place, time,
  from/to) filled from real place names in the app. It teaches phrasing,
  not facts — every answer still comes from live map data, never from
  the training set. When real chat logs accumulate, retrain on them.

Model: multinomial Naive Bayes over normalised unigrams + bigrams
(normalisation mirrors chatbot.ts normalizeText exactly: lower-case,
strip diacritics, d->d, synonyms lut->ngap). Laplace smoothing alpha=0.1.
Exported to chatbot-model.json as sparse per-intent log-probs so the
browser bundle stays small; the classifier falls back to the keyword
rules when its confidence is low.

Usage: python3 train_chatbot.py [--per-intent N] [--out chatbot-model.json]
"""

import argparse
import json
import math
import os
import random
import re
import unicodedata
from collections import Counter, defaultdict

# ---------------------------------------------------------------------------
# Normalisation — must match chatbot.ts normalizeText exactly.
# ---------------------------------------------------------------------------

SYNONYMS = {
    "lut": "ngap",
    "lutloi": "ngap",
    "ko": "khong",
    "k": "khong",
    "khg": "khong",
    "kg": "khong",
    "dc": "duoc",
    "dk": "duoc",
    "nc": "nuoc",
    "bn": "bao nhieu",
    "dg": "duong",
    "tphcm": "tp hcm",
    "sg": "sai gon",
}


def normalize(text):
    base = text.lower()
    base = unicodedata.normalize("NFD", base)
    base = "".join(c for c in base if unicodedata.category(c) != "Mn")
    base = base.replace("đ", "d")
    base = re.sub(r"[^a-z0-9\s]", " ", base)
    base = re.sub(r"\bq\s*([1-9]|1[0-2])\b", r"quan \1", base)
    base = re.sub(r"\s+", " ", base).strip()
    return " ".join(SYNONYMS.get(w, w) for w in base.split(" ") if w)


def features(norm_text):
    tokens = norm_text.split(" ") if norm_text else []
    feats = list(tokens)
    feats += [tokens[i] + " " + tokens[i + 1] for i in range(len(tokens) - 1)]
    return feats


# ---------------------------------------------------------------------------
# Slots.
# ---------------------------------------------------------------------------

PLACES = [
    "chợ Bình Tây", "cầu Rồng", "ngã tư Sở", "chợ Bến Thành", "hồ Gươm",
    "cầu Sài Gòn", "bến xe Miền Đông", "sân bay Tân Sơn Nhất",
    "công viên Lê Văn Tám", "đại học Bách Khoa", "quận 1", "quận 3",
    "quận 5", "quận 6", "quận 10", "quận 11", "quận Tân Bình",
    "quận Bình Thạnh", "quận Gò Vấp", "thành phố Thủ Đức", "quận Ba Đình",
    "quận Hoàn Kiếm", "quận Đống Đa", "quận Cầu Giấy", "quận Hải Châu",
    "quận Sơn Trà", "quận Ngũ Hành Sơn", "phố Nguyễn Huệ", "đường Hậu Giang",
    "đường Minh Phụng", "đường Nguyễn Trãi", "đường Lê Lợi",
    "đường Trần Hưng Đạo", "bến Bạch Đằng", "chợ An Đông", "chợ Tân Định",
    "cầu Thủ Thiêm", "hầm Thủ Thiêm", "quận 4", "quận 7", "quận 8",
    "quận 12", "quận Bình Tân", "quận Phú Nhuận", "huyện Bình Chánh",
    "quận Long Biên", "quận Thanh Xuân", "quận Hoàng Mai",
    "quận Liên Chiểu", "quận Cẩm Lệ", "phố cổ Hội An",
]

TIMES = [
    "hôm nay", "sáng nay", "chiều nay", "tối nay", "tối qua", "hôm qua",
    "sáng hôm qua", "mới đây", "vừa rồi", "lúc nãy", "tuần này",
    "24 giờ qua", "ngày hôm nay", "chiều hôm qua",
]

PREFIXES = [
    "", "", "", "cho mình hỏi ", "bạn ơi ", "ê ", "ad ơi ", "bot ơi ",
    "cho hỏi ", "mình hỏi tí ", "này ", "cho mình hỏi tí ",
    "mình muốn hỏi là ", "không biết là ", "cho mình hỏi là ",
    "bạn cho mình hỏi ", "hỏi tí ", "hỏi nhanh ", "cho hỏi là ",
    "bạn ơi cho mình hỏi ",
]

SUFFIXES = [
    "", "", "", "?", " không?", " vậy?", " thế?", " nhé", " được không?",
    " không", " ạ", " nhỉ?", " giúp mình với", " nha", " nha bạn", " với",
    " đi", " giùm mình", " nha ad", " được không ạ", " thế nào", " ra sao",
    " không nhỉ", " không ta", " vậy ta", " hả", " hả bạn", " không bạn",
    " nhé bạn",
]

# ---------------------------------------------------------------------------
# Templates per intent. Slots: {place} {from} {to} {time}.
# ---------------------------------------------------------------------------

TEMPLATES = {
    "greeting": [
        "chào", "xin chào", "hello", "hi", "hey", "chào bạn", "chào bot",
        "xin chào bot", "chào ad", "chào buổi sáng", "chào buổi chiều",
        "chào buổi tối", "có ai không", "bot ơi", "alo", "hi bot",
        "hello bot", "chào bạn nhé", "xin chào bạn", "chào cả nhà",
        "chào mọi người", "yo", "hế lô", "chào buổi trưa",
    ],
    "help": [
        "bạn giúp được gì", "bot làm được gì", "hướng dẫn sử dụng",
        "hướng dẫn mình với", "chức năng của app", "app có chức năng gì",
        "hỗ trợ mình với", "bạn có thể làm gì", "giúp mình với",
        "hướng dẫn dùng app", "cách dùng app", "app này dùng thế nào",
        "cho mình xem hướng dẫn", "mình mới dùng app lần đầu",
        "bot biết làm những gì", "hướng dẫn", "chỉ mình cách dùng",
        "app này có gì hay", "làm sao dùng app này",
    ],
    "flood_count": [
        "có bao nhiêu điểm ngập", "tổng số điểm ngập là bao nhiêu",
        "mấy điểm ngập rồi", "hiện có bao nhiêu điểm ngập",
        "đang có bao nhiêu chỗ ngập", "số điểm ngập hiện tại",
        "có bao nhiêu điểm ngập nặng", "bao nhiêu điểm ngập vừa",
        "đếm điểm ngập giúp mình", "có nhiều điểm ngập không",
        "tổng cộng bao nhiêu điểm ngập", "hiện tại có mấy điểm ngập",
        "số lượng điểm ngập", "có bao nhiêu chỗ ngập",
        "{time} có bao nhiêu điểm ngập",
        "{time} có bao nhiêu chỗ ngập",
        "{time} tổng số điểm ngập là bao nhiêu",
        "{time} có nhiều điểm ngập không",
        "đếm xem có bao nhiêu điểm ngập",
        "cho mình biết số điểm ngập",
        "số điểm ngập nặng là bao nhiêu",
        "có bao nhiêu điểm ngập nhẹ",
    ],
    "flood_worst": [
        "chỗ nào ngập nặng nhất", "điểm ngập sâu nhất ở đâu",
        "chỗ nào ngập sâu nhất", "mức nước cao nhất ở đâu",
        "đâu là điểm ngập nặng nhất", "chỗ ngập nguy hiểm nhất ở đâu",
        "điểm nào ngập tệ nhất", "nơi nào ngập sâu nhất",
        "chỗ nào ngập cao nhất", "điểm ngập nặng nhất hiện nay",
        "chỗ ngập sâu nhất hiện tại", "đâu ngập nặng nhất",
        "điểm ngập nặng nhất là chỗ nào",
        "chỗ nào nước ngập sâu nhất",
        "điểm ngập sâu nhất hiện tại là đâu",
        "chỗ ngập nào sâu nhất",
        "khu vực nào ngập sâu nhất",
        "đâu là chỗ ngập sâu nhất",
        "chỗ nào ngập nặng nhất vậy",
        "chỗ nào đang bị ngập nặng nhất",
        "chỗ nào đang ngập nặng nhất",
        "đang bị ngập nặng nhất ở đâu",
        "đâu đang ngập nặng nhất",
        "chỗ nào đang ngập sâu nhất",
        "điểm nào đang ngập nặng nhất",
    ],
    "flood_latest": [
        "{time} có điểm ngập mới nào", "điểm ngập mới nhất {time}",
        "vừa có điểm ngập mới nào không", "{time} có ngập ở đâu mới",
        "điểm ngập mới {time}", "mới có báo cáo ngập nào",
        "có điểm ngập nào mới báo không", "điểm ngập nào vừa được báo",
        "{time} có chỗ nào ngập mới không", "cập nhật điểm ngập mới nhất",
        "điểm ngập mới nhất là gì", "{time} có báo cáo ngập mới không",
        "mới nhất có chỗ nào ngập", "báo cáo ngập mới nhất {time}",
    ],
    "flood_list": [
        "liệt kê các điểm ngập", "danh sách điểm ngập", "chỗ nào đang ngập",
        "ở đâu đang ngập", "những chỗ ngập hiện tại",
        "kể tên các điểm ngập", "cho mình xem danh sách ngập",
        "các điểm ngập đang hoạt động", "điểm ngập nào đang có",
        "cho xem danh sách ngập", "các chỗ ngập hiện nay",
        "những điểm ngập đang có trên bản đồ",
        "{time} chỗ nào đang ngập",
        "{time} liệt kê các điểm ngập",
        "cho mình xem các điểm ngập",
        "kể ra các điểm ngập đi",
        "điểm ngập hiện tại gồm những chỗ nào",
        "xem tất cả điểm ngập",
        "hiện những chỗ nào đang ngập",
        "liệt kê giúp mình các điểm ngập",
    ],
    "flood_route": [
        "đi từ {from} đến {to} có ngập không",
        "đường từ {from} đến {to} có ngập không",
        "từ {from} đến {to} đi đường nào tránh ngập",
        "đi từ {from} sang {to} có ngập không",
        "lộ trình từ {from} tới {to}",
        "đường đi từ {from} đến {to}",
        "chỉ đường từ {from} đến {to} tránh ngập",
        "từ {from} đến {to} đi sao để tránh ngập",
        "đi {from} đến {to} có bị ngập không",
        "quãng đường {from} đến {to} ngập không",
        "từ {from} tới {to} có ngập không",
        "đi từ {from} qua {to} có ngập không",
    ],
    "flood_near": [
        "gần {place} có ngập không", "quanh {place} có ngập không",
        "gần đây có điểm ngập nào không", "gần tôi có ngập không",
        "xung quanh {place} có ngập không", "gần chỗ tôi có ngập không",
        "gần {place} ngập không", "quanh đây có ngập không",
        "gần {place} có chỗ nào ngập", "xung quanh đây có ngập không",
        "gần chỗ {place} có ngập không",
        "mưa to có ngập không",
        "khu tôi ở có ngập không",
        "khu tôi có ngập không",
        "chỗ tôi ở có ngập không",
        "quanh khu tôi ở có ngập không",
        "chiều nay mưa to có ngập không",
        "mưa lớn thế này có ngập không",
        "mưa to vậy có ngập không",
    ],
    "flood_safety": [
        "đi qua chỗ ngập có an toàn không",
        "xe chết máy giữa chỗ ngập thì làm sao",
        "nước ngập sâu có nên đi qua không",
        "đi qua đường ngập có nguy hiểm không",
        "lội nước ngập có sao không", "xe máy qua chỗ ngập sâu thì sao",
        "ngập sâu thì có nên đi tiếp không",
        "đi qua vũng nước ngập có sao không",
        "xe chết máy vì ngập nước phải làm gì",
        "qua chỗ ngập cần chú ý gì",
        "nước ngập tới bánh xe có đi được không",
        "đi qua chỗ ngập sâu có chết máy không",
        "đi qua chỗ ngập có bị điện giật không",
        "nước ngập sâu bao nhiêu thì không nên đi",
        "qua đường ngập cần lưu ý gì",
        "xe máy chết máy khi qua chỗ ngập thì xử lý sao",
        "đi qua chỗ ngập có an toàn cho xe không",
        "ngập nước có làm hỏng xe không",
        "trẻ em đi qua chỗ ngập có nguy hiểm không",
        "đi bộ qua chỗ ngập có sao không",
    ],
    "my_reports": [
        "báo cáo của tôi thế nào", "trạng thái báo cáo của tôi",
        "báo cáo tôi gửi đâu rồi", "báo cáo của mình ra sao",
        "tôi đã gửi bao nhiêu báo cáo", "xem báo cáo của tôi",
        "báo cáo của tôi có được duyệt không",
        "điểm ngập tôi báo thế nào rồi",
        "báo cáo của tôi có ai xác minh chưa",
        "kiểm tra báo cáo của tôi", "báo cáo tôi gửi có bị ẩn không",
        "xem lại báo cáo của mình",
        "báo cáo của tôi đâu rồi",
        "điểm ngập của tôi có ai phản đối không",
        "báo cáo tôi gửi được bao nhiêu phiếu",
        "tôi báo ngập chỗ nào rồi",
        "xem trạng thái báo cáo mình gửi",
        "báo cáo của tôi có hiển thị trên bản đồ không",
        "mấy điểm tôi báo giờ sao rồi",
        "điểm tôi báo giờ sao rồi",
        "mấy báo cáo tôi gửi giờ sao rồi",
        "báo cáo của tôi giờ thế nào rồi",
        "những điểm tôi báo ra sao rồi",
    ],
    "how_report": [
        "làm sao để báo điểm ngập", "cách báo ngập",
        "báo ngập như thế nào", "muốn báo điểm ngập thì làm sao",
        "gửi báo cáo ngập ở đâu", "thêm điểm ngập mới thế nào",
        "báo cáo ngập ở đâu", "cách gửi báo cáo ngập",
        "làm sao báo cáo chỗ ngập", "đăng báo cáo ngập như thế nào",
        "báo điểm ngập thì bấm đâu", "gửi điểm ngập mới ra sao",
        "muốn báo ngập thì bắt đầu từ đâu",
        "báo cáo điểm ngập cần nhập những gì",
        "báo ngập có cần chụp ảnh không",
        "thêm một điểm ngập mới vào bản đồ thế nào",
        "gửi báo cáo ngập có cần đăng nhập không",
        "báo ngập thì nhập mực nước ở đâu",
    ],
    "how_verify": [
        "làm sao xác minh báo cáo", "xác minh đúng sai thế nào",
        "cách xác thực điểm ngập", "kiểm chứng báo cáo ngập ra sao",
        "bấm xác minh ở đâu", "xác minh báo cáo của người khác thế nào",
        "làm sao biết báo cáo có đúng không", "cơ chế xác minh là gì",
        "đánh giá báo cáo đúng sai thế nào",
        "xác minh báo cáo ngập bằng cách nào",
        "muốn xác nhận một điểm ngập thì làm sao",
        "bấm đúng sai cho báo cáo ở đâu",
        "xác minh giúp báo cáo thì bấm gì",
        "làm sao để xác minh điểm ngập",
        "có thể đổi phiếu xác minh không",
        "xác minh sai thì có sửa được không",
    ],
    "how_app": [
        "app này để làm gì", "ứng dụng này có gì", "giới thiệu về app",
        "app này hoạt động thế nào", "app bản đồ ngập là gì",
        "ứng dụng này dùng để làm gì", "cho mình biết về app",
        "app có tính năng gì", "giới thiệu app đi",
        "app này là app gì vậy",
        "app này giúp gì cho người đi đường",
        "bản đồ ngập này hoạt động ra sao",
        "app này có những gì",
        "tính năng chính của app là gì",
        "app bản đồ ngập dùng để làm gì",
    ],
    "shop": [
        "mua áo mưa ở đâu", "có bán áo mưa không", "điểm lấy đồ ở đâu",
        "mua ô ở đâu", "ủng đi mưa mua ở đâu", "đồ đi mưa bán ở đâu",
        "giữ hàng thế nào", "lấy đồ ở điểm nào",
        "mua túi chống nước ở đâu", "có bán đồ đi mưa không",
        "áo mưa mua chỗ nào", "mua đồ đi mưa ở đâu",
        "điểm lấy hàng ở đâu", "giữ áo mưa thế nào",
        "mua áo mưa giá bao nhiêu",
        "có áo mưa không vậy",
        "mua ủng đi mưa chỗ nào",
        "đặt giữ áo mưa thế nào",
        "lấy áo mưa ở chợ Bình Tây được không",
        "đồ đi mưa có những gì",
    ],
    "thanks": [
        "cảm ơn", "cảm ơn bạn", "thanks", "thank you", "cảm ơn nhé",
        "ok rồi", "được rồi", "cảm ơn bot", "thanks bot", "cảm ơn nhiều",
        "ok cảm ơn", "tốt lắm cảm ơn", "cảm ơn ad", "thanks bạn",
        "cảm ơn nhiều nhé", "ok thanks",
    ],
    "flood_hotspot": [
        "vùng nào ngập nhiều nhất", "cụm ngập ở đâu",
        "khu vực nào ngập tập trung nhất", "chỗ nào ngập nhiều điểm nhất",
        "vùng ngập nặng nhất ở đâu", "điểm ngập tập trung ở đâu",
        "khu nào ngập nhiều nhất", "có cụm ngập nào không",
        "chỗ nào nhiều điểm ngập nhất", "vùng nào đang ngập diện rộng",
        "khu vực ngập nhiều nhất là đâu", "điểm ngập nào tập trung nhiều",
        "chỗ nào ngập thành cụm",
        "{time} vùng nào ngập nhiều nhất",
        "{time} có cụm ngập nào không",
        "cụm ngập lớn nhất ở đâu",
        "khu vực nào có nhiều điểm ngập nhất",
        "điểm ngập tập trung nhiều nhất ở đâu",
        "chỗ nào ngập thành vùng lớn",
    ],
    "flood_area": [
        "{place} ngập chỗ nào", "{place} có ngập không",
        "ở {place} chỗ nào ngập", "{place} ngập ở đâu",
        "{place} đang ngập chỗ nào", "tình hình ngập ở {place}",
        "{place} có điểm ngập nào", "ngập ở {place} thế nào",
        "danh sách ngập ở {place}", "chỗ ngập tại {place}",
        "ở {place} ngập ra sao", "khu vực {place} ngập những chỗ nào",
        "{place} ngập không",
        "khu vực {place} có ngập không",
        "khu vực {place} ngập không",
        "{place} ngập không vậy",
        "{place} ngập không thế",
        "mưa to {place} có ngập không",
        "{place}",
        "{place} ?",
    ],
    "route_compare": [
        "đi bộ hay đi xe từ {from} đến {to}",
        "từ {from} đến {to} đi bộ hay đi xe nhanh hơn",
        "đi bộ với đi xe cái nào ít ngập hơn",
        "từ {from} đến {to} nên đi bộ hay đi xe",
        "so sánh đi bộ và đi xe từ {from} đến {to}",
        "đi bộ hay lái xe từ {from} đến {to} tốt hơn",
        "từ {from} sang {to} đi bộ có ngập không hay đi xe",
        "đi bộ từ {from} đến {to} mất bao lâu so với đi xe",
        "đi bộ hay đi xe từ {from} tới {to} tránh ngập hơn",
        "từ {from} đến {to} đi bộ có qua chỗ ngập không",
    ],
    "eatery_near": [
        "quán ăn gần {place}", "gần {place} có quán ăn nào",
        "quanh {place} có quán nào ngon", "gần đây có quán ăn không",
        "quán cafe gần {place}", "ăn gì gần {place}",
        "quán ăn quanh {place}", "gần chỗ ngập có quán ăn nào",
        "tìm quán ăn gần {place}", "gần {place} ăn ở đâu",
        "quanh {place} có quán cafe nào",
        "gần {place} có chỗ ăn không",
        "quán phở gần {place}",
        "quán cơm gần {place}",
        "quán bún gần {place}",
        "gần đây có quán phở không",
        "gần đây có quán cơm không",
        "gần {place} có quán phở nào",
        "quán trà sữa gần {place}",
        "quán ăn vặt gần {place}",
        "gần đây có quán ăn vặt không",
        "quán cháo gần {place}",
        "quán ốc gần {place}",
        "tiệm bánh gần {place}",
        "gần đây ăn gì ngon",
        "gần {place} ăn gì ngon",
    ],
    "flood_water": [
        "mực nước ở {place} bao nhiêu", "{place} ngập sâu bao nhiêu cm",
        "nước ở {place} sâu bao nhiêu", "mức nước tại {place}",
        "{place} ngập bao nhiêu cm rồi", "nước ngập ở {place} cao bao nhiêu",
        "độ sâu nước ở {place}", "{place} nước sâu không",
        "chỗ {place} ngập sâu mấy cm", "mực nước chỗ {place} là bao nhiêu",
        "nước ở {place} ngập tới đâu",
    ],
    "flood_forecast": [
        "mai {place} có ngập không",
        "ngày mai có ngập không",
        "ngày mai {place} có ngập không",
        "mai đi {place} có ngập không",
        "tuần sau có ngập không",
        "ngày mai đường {place} có ngập không",
        "mai có ngập không",
        "ngày mai có ngập không vậy",
        "mai đi làm qua {place} có ngập không",
        "tối mai {place} có ngập không",
    ],
    "out_of_scope": [
        "hôm nay trời mưa không",
        "thời tiết hôm nay thế nào",
        "chiều nay mưa to không",
        "tối nay có mưa không",
        "hôm nay có mưa không",
        "trời có mưa không",
        "mấy giờ rồi",
        "bây giờ mấy giờ",
        "giá xăng hôm nay bao nhiêu",
        "giá vàng hôm nay bao nhiêu",
        "kẹt xe không",
        "đường có kẹt xe không",
        "ai làm ra app này",
        "ai tạo ra app này",
        "tại sao {place} hay ngập",
        "vì sao chỗ này hay ngập",
        "do đâu mà ngập hoài vậy",
    ],
    "flood_route_to": [
        "chỉ đường tránh ngập tới {place}",
        "chỉ đường tới {place}",
        "chỉ đường đến {place}",
        "đường tránh ngập tới {place}",
        "đi tới {place}",
        "đến {place} đi đường nào tránh ngập",
        "dẫn đường tới {place}",
    ],
    "drain_estimate": [
        "bao lâu thì nước rút",
        "mấy tiếng nữa hết ngập",
        "khi nào {place} đi được",
        "nước ở {place} chừng nào rút",
        "bao lâu nữa {place} hết ngập",
        "dự báo nước rút ở {place}",
        "mấy giờ nước rút",
        "chừng nào hết ngập vậy",
    ],
    "how_onsite": [
        "xác nhận tại chỗ là gì",
        "làm sao xác nhận tại chỗ bằng gps",
        "báo nhanh 1 chạm ở đâu",
        "cách báo ngập bằng giọng nói",
        "xác nhận tại chỗ có cần đăng nhập không",
        "nút báo nhanh dùng thế nào",
        "giữ để nói báo ngập là sao",
    ],
}

# Extra verbatim examples: the suggestion chips users actually tap.
SUGGESTION_EXAMPLES = {
    "flood_worst": ["Chỗ nào ngập nặng nhất?"],
    "flood_latest": ["Hôm nay có điểm ngập mới nào?"],
    "flood_route": ["Đi từ chợ Bình Tây đến cầu Rồng có ngập không?"],
    "flood_near": ["Gần chợ Bình Tây có ngập không?"],
    "flood_safety": ["Đi qua chỗ ngập có an toàn không?"],
    "how_report": ["Cách báo ngập"],
    "how_verify": ["Cách xác minh báo cáo"],
    "my_reports": ["Báo cáo của tôi thế nào?", "Mấy điểm tôi báo giờ sao rồi?"],
    "flood_hotspot": ["Vùng nào ngập nhiều nhất?"],
    "flood_area": ["Quận 6 ngập chỗ nào?", "Chợ Bến Thành ngập không?", "Khu vực cầu Rồng có ngập không?", "Quận 6 ?", "Quận 6"],
    "route_compare": ["Đi từ chợ Bình Tây đến cầu Rồng đi bộ hay đi xe?"],
    "eatery_near": ["Quán ăn gần chợ Bình Tây?"],
    "flood_water": ["Mực nước ở chợ Bình Tây bao nhiêu?"],
    "flood_forecast": ["Mai có ngập không?"],
    "out_of_scope": ["Hôm nay trời mưa không?", "Mấy giờ rồi?", "Kẹt xe không?"],
    "flood_route_to": ["Chỉ đường tránh ngập tới chợ Bình Tây"],
    "drain_estimate": ["Bao lâu thì nước rút?", "Khi nào chợ Bình Tây đi được?"],
    "how_onsite": ["Xác nhận tại chỗ là gì?", "Báo nhanh 1 chạm ở đâu?"],
}

# Per-intent training targets (slot-heavy intents get more).
TARGETS = {
    "greeting": 2500, "help": 4000, "flood_count": 6000, "flood_worst": 6000,
    "flood_latest": 7000, "flood_list": 6000, "flood_route": 8000,
    "flood_near": 8000, "flood_safety": 6000, "my_reports": 6000,
    "how_report": 6000, "how_verify": 6000, "how_app": 4000, "shop": 6000,
    "thanks": 2500, "flood_hotspot": 6000, "flood_area": 8000,
    "route_compare": 7000, "eatery_near": 7000, "flood_water": 7000,
    "flood_forecast": 4000, "out_of_scope": 5000,
    "flood_route_to": 4000, "drain_estimate": 4000, "how_onsite": 3000,
}


# ---------------------------------------------------------------------------
# Generation.
# ---------------------------------------------------------------------------

def _slots(rng, template):
    values = {}
    if "{place}" in template:
        values["place"] = rng.choice(PLACES)
    if "{from}" in template or "{to}" in template:
        frm, to = rng.sample(PLACES, 2)
        values["from"] = frm
        values["to"] = to
    if "{time}" in template:
        values["time"] = rng.choice(TIMES)
    return values


def generate(intent, target, rng):
    """Sample (template, slots, affixes) until target unique examples."""
    seen = set()
    templates = TEMPLATES[intent]
    attempts = 0
    max_attempts = target * 30
    while len(seen) < target and attempts < max_attempts:
        attempts += 1
        template = rng.choice(templates)
        text = template.format(**_slots(rng, template))
        text = rng.choice(PREFIXES) + text + rng.choice(SUFFIXES)
        text = re.sub(r"\s+", " ", text).strip()
        if text:
            seen.add(text)
    for extra in SUGGESTION_EXAMPLES.get(intent, []):
        seen.add(extra)
    return sorted(seen)


def build_dataset(seed, targets):
    rng = random.Random(seed)
    data = []
    per_intent = {}
    for intent, target in targets.items():
        examples = generate(intent, target, rng)
        per_intent[intent] = len(examples)
        data.extend((text, intent) for text in examples)
    rng.shuffle(data)
    return data, per_intent


# ---------------------------------------------------------------------------
# Multinomial Naive Bayes (sparse log-probs).
# ---------------------------------------------------------------------------

def train_nb(train, alpha=0.1, min_df=3):
    doc_count = Counter()
    feat_count = defaultdict(Counter)  # intent -> Counter(feature)
    feat_total = Counter()  # intent -> total feature occurrences
    df = Counter()
    for text, intent in train:
        feats = set(features(normalize(text)))
        doc_count[intent] += 1
        for f in feats:
            df[f] += 1
        for f in features(normalize(text)):
            feat_count[intent][f] += 1
            feat_total[intent] += 1
    vocab = {f for f, c in df.items() if c >= min_df}
    total_docs = sum(doc_count.values())
    intents = sorted(doc_count)
    model = {
        "version": "chatbot-nb-v1",
        "intents": intents,
        "priors": {},
        "default_logprob": {},
        "features": {},
        "vocab_size": len(vocab),
    }
    vocab_size = len(vocab)
    for intent in intents:
        total = feat_total[intent]
        model["priors"][intent] = round(math.log(doc_count[intent] / total_docs), 4)
        model["default_logprob"][intent] = round(math.log(alpha / (total + alpha * vocab_size)), 4)
        sparse = {}
        for f, c in feat_count[intent].items():
            if f not in vocab:
                continue
            sparse[f] = round(math.log((c + alpha) / (total + alpha * vocab_size)), 3)
        model["features"][intent] = sparse
    return model


def predict_nb(model, text):
    feats = features(normalize(text))
    best, best_score = None, float("-inf")
    scores = {}
    for intent in model["intents"]:
        score = model["priors"][intent]
        table = model["features"][intent]
        default = model["default_logprob"][intent]
        for f in feats:
            score += table.get(f, default)
        scores[intent] = score
        if score > best_score:
            best, best_score = intent, score
    # Softmax confidence over intents.
    top = max(scores.values())
    denom = sum(math.exp(s - top) for s in scores.values())
    confidence = math.exp(best_score - top) / denom if denom else 0.0
    return best, confidence, scores


def evaluate(model, test):
    correct = 0
    per_intent = defaultdict(lambda: [0, 0])
    for text, intent in test:
        pred, _conf, _scores = predict_nb(model, text)
        per_intent[intent][1] += 1
        if pred == intent:
            correct += 1
            per_intent[intent][0] += 1
    accuracy = correct / len(test) if test else 0.0
    worst = sorted(
        ((c / t, intent) for intent, (c, t) in per_intent.items()),
        reverse=False,
    )[:3]
    return accuracy, {intent: round(c / t, 3) for intent, (c, t) in sorted(per_intent.items())}, worst


def main():
    parser = argparse.ArgumentParser(description="Train the chatbot intent classifier.")
    parser.add_argument("--per-intent-scale", type=float, default=1.0)
    parser.add_argument("--test-size", type=int, default=5000)
    parser.add_argument("--out", default=None)
    parser.add_argument("--test-out", default=None)
    args = parser.parse_args()

    targets = {k: max(100, int(v * args.per_intent_scale)) for k, v in TARGETS.items()}
    train, per_intent = build_dataset(42, targets)
    print(f"Train examples: {len(train)}")
    for intent in sorted(per_intent):
        print(f"  {intent}: {per_intent[intent]}")
    assert len(train) >= 100000, f"only {len(train)} examples, need 100k+"

    test, _test_counts = build_dataset(999, {k: 250 for k in TARGETS})
    test = test[: args.test_size]
    model = train_nb(train)
    accuracy, per_intent_acc, worst = evaluate(model, test)
    print(f"Vocab size: {model['vocab_size']}")
    print(f"Held-out accuracy ({len(test)} examples, seed 999): {accuracy:.4f}")
    print("Per-intent accuracy:", json.dumps(per_intent_acc, ensure_ascii=False))
    print("Worst intents:", worst)

    model["examples"] = len(train)
    model["heldout_accuracy"] = round(accuracy, 4)
    model["per_intent_accuracy"] = per_intent_acc
    model["notes"] = (
        "Synthetic template questions with real place names; answers still "
        "come from live map data, never from this set. Retrain on real chat "
        "logs when they accumulate."
    )
    out_path = args.out or os.path.join(
        os.path.dirname(os.path.abspath(__file__)), "chatbot-model.json"
    )
    with open(out_path, "w", encoding="utf-8") as handle:
        json.dump(model, handle, ensure_ascii=False, separators=(",", ":"))
    print(f"Wrote {out_path} ({os.path.getsize(out_path) / 1024:.0f} KiB)")

    if args.test_out:
        with open(args.test_out, "w", encoding="utf-8") as handle:
            json.dump(
                [{"text": t, "intent": i} for t, i in test],
                handle, ensure_ascii=False,
            )
        print(f"Wrote {args.test_out} ({len(test)} held-out examples)")


if __name__ == "__main__":
    main()
