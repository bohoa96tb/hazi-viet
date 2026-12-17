#!/usr/bin/env python3
"""Generate and validate data/hanviet-dict.json for Hazi-Viet (HSK 1-3 100% coverage)."""
from __future__ import annotations

import json
import re
from pathlib import Path

REPO = Path(r"C:\Projects\HaziViet")
DATA = REPO / "data"
COURSE_PATH = DATA / "vocabulary" / "hanzii-course.json"
HA_PATH = DATA / "hanzi-analysis.json"
OUT_PATH = DATA / "hanviet-dict.json"

CJK_RE = re.compile(r"[\u4e00-\u9fff]")

# Standardize polyphonic defaults & Vietnamese tone placement from hanzi-analysis.json
BASE_FIXES: dict[str, str] = {
    "行": "HÀNH",
    "乐": "LẠC",
    "长": "TRƯỜNG",
    "吗": "MA",
    "和": "HÒA",
    "喂": "ÚY",
    "化": "HÓA",
    "坐": "TỌA",
    "火": "HỎA",
    "始": "THỦY",
    "水": "THỦY",
    "谁": "THÙY",
    "睡": "THỤY",
    "喜": "HỶ",
    "姐": "TỶ",
    "比": "TỶ",
    "啤": "TY",
}

# 211 HSK 1-2 characters + 272 HSK 3 characters not present in hanzi-analysis.json
EXTRA_CHAR_MAP: dict[str, str] = {
    # --- HSK 1-2 (211 chars) ---
    "交": "GIAO", "亿": "ỨC", "份": "PHẬN", "例": "LỆ", "倒": "ĐẢO",
    "假": "GIẢ", "停": "ĐÌNH", "克": "KHẮC", "入": "NHẬP", "全": "TOÀN",
    "养": "DƯỠNG", "凉": "LƯƠNG", "划": "HOẠCH", "利": "LỢI", "占": "CHIẾM",
    "卡": "TẠP", "印": "ẤN", "原": "NGUYÊN", "取": "THỦ", "受": "THỤ",
    "合": "HỢP", "吹": "XUY", "味": "VỊ", "咱": "TÁN", "喊": "HẢM",
    "嘴": "CHỦY", "堂": "ĐƯỜNG", "墙": "TƯỜNG", "处": "XỨ", "夜": "DẠ",
    "够": "CẤU", "套": "SÁO", "封": "PHONG", "广": "QUẢNG", "度": "ĐỘ",
    "座": "TỌA", "庭": "ĐÌNH", "弄": "LỘNG", "往": "VÃNG", "必": "TẤT",
    "忘": "VONG", "忽": "HỐT", "态": "THÁI", "怕": "PHẠ", "急": "CẤP",
    "惯": "QUÁN", "感": "CẢM", "愿": "NGUYỆN", "成": "THÀNH", "或": "HOẶC",
    "才": "TÀI", "护": "HỘ", "拉": "LẠP", "拿": "NÃ", "挺": "ĐĨNH",
    "换": "HOÁN", "掉": "ĐIỆU", "排": "BÀI", "接": "TIẾP", "推": "THÔI",
    "提": "ĐỀ", "收": "THU", "改": "CẢI", "放": "PHÓNG", "故": "CỐ",
    "数": "SỐ", "文": "VĂN", "方": "PHƯƠNG", "春": "XUÂN", "晨": "THẦN",
    "普": "PHỔ", "更": "CANH", "末": "MẠT", "条": "ĐIỀU", "板": "BẢN",
    "查": "TRA", "树": "THỤ", "检": "KIỂM", "楚": "SỞ", "楼": "LÂU",
    "段": "ĐOẠN", "毛": "MAO", "永": "VĨNH", "求": "CẦU", "河": "HÀ",
    "油": "DU", "法": "PHÁP", "活": "HOẠT", "流": "LƯU", "海": "HẢI",
    "清": "THANH", "温": "ÔN", "渴": "KHÁT", "湖": "HỒ", "满": "MÃN",
    "澡": "TẢO", "灯": "ĐĂNG", "然": "NHIÊN", "照": "CHIẾU", "熟": "THỤC",
    "爬": "BÀ", "爷": "GIA", "片": "PHIẾN", "物": "VẬT", "特": "ĐẶC",
    "理": "LÝ", "瓶": "BÌNH", "用": "DỤNG", "由": "DO", "画": "HỌA",
    "留": "LƯU", "疼": "ĐÔNG", "目": "MỤC", "直": "TRỰC", "相": "TƯƠNG",
    "省": "TỈNH", "短": "ĐOẢN", "确": "XÁC", "碗": "OẢN", "碰": "BÀNH",
    "示": "THỊ", "礼": "LỄ", "秋": "THU", "科": "KHOA", "称": "XƯNG",
    "空": "KHÔNG", "笔": "BÚT", "等": "ĐẲNG", "筷": "KHOÁI", "算": "TOÁN",
    "篇": "THIÊN", "级": "CẤP", "练": "LUYỆN", "组": "TỔ", "结": "KẾT",
    "绩": "TÍCH", "绿": "LỤC", "网": "VÕNG", "者": "GIẢ", "而": "NHI",
    "育": "DỤC", "背": "BỐI", "脏": "TẠNG", "脚": "CƯỚC", "脸": "KIỂM",
    "腿": "THOÁI", "舒": "THƯ", "般": "BAN", "节": "TIẾT", "花": "HOA",
    "英": "ANH", "草": "THẢO", "蓝": "LAM", "虽": "TUY", "街": "NHAI",
    "装": "TRANG", "观": "QUAN", "角": "GIÁC", "言": "NGÔN", "计": "KẾ",
    "讨": "THẢO", "记": "KÝ", "讲": "GIẢNG", "许": "HỨA", "论": "LUẬN",
    "词": "TỪ", "该": "CAI", "超": "SIÊU", "越": "VIỆT", "跟": "CÂN",
    "轻": "KHINH", "辆": "LƯỢNG", "过": "QUÁ", "适": "THÍCH", "选": "TUYỂN",
    "通": "THÔNG", "遍": "BIẾN", "部": "BỘ", "酒": "TỬU", "重": "TRỌNG",
    "量": "LƯỢNG", "铁": "THIẾT", "银": "NGÂN", "闻": "VĂN", "队": "ĐỘI",
    "阳": "DƯƠNG", "际": "TẾ", "随": "TÙY", "难": "NAN", "青": "THANH",
    "静": "TĨNH", "非": "PHI", "靠": "KHÁO", "面": "DIỆN", "鞋": "HÀI",
    "音": "ÂM", "页": "DIỆP", "顺": "THUẬN", "须": "TU", "顾": "CỐ",
    "风": "PHONG", "飞": "PHI", "食": "THỰC", "餐": "XAN", "饱": "BÃO",
    "饺": "GIẢO", "饿": "NGẠ", "马": "MÃ", "骑": "KỴ", "鸟": "ĐIỂU",
    "黄": "HOÀNG",
    # --- HSK 3 ONLY (272 chars) ---
    "专": "CHUYÊN", "丰": "PHONG", "丽": "LỆ", "义": "NGHĨA", "乡": "HƯƠNG",
    "乱": "LOẠN", "争": "TRANH", "互": "HỖ", "产": "SẢN", "亲": "THÂN",
    "仅": "CẬN", "仍": "NHƯNG", "付": "PHÓ", "代": "ĐẠI", "价": "GIÁ",
    "任": "NHIỆM", "众": "CHÚNG", "优": "ƯU", "伟": "VĨ", "传": "TRUYỀN",
    "伤": "THƯƠNG", "似": "TỰ", "何": "HÀ", "保": "BẢO", "修": "TU",
    "值": "TRỊ", "充": "SUNG", "光": "QUANG", "具": "CỤ", "内": "NỘI",
    "农": "NÔNG", "况": "HUỐNG", "刀": "ĐAO", "切": "THIẾT", "创": "SÁNG",
    "初": "SƠ", "判": "PHÁN", "制": "CHẾ", "剧": "KỊCH", "功": "CÔNG",
    "势": "THẾ", "区": "KHU", "升": "THĂNG", "华": "HOA", "卫": "VỆ",
    "危": "NGUY", "厂": "XƯỞNG", "压": "ÁP", "及": "CẬP", "反": "PHẢN",
    "古": "CỔ", "另": "LÁNH", "台": "ĐÀI", "各": "CÁC", "否": "PHỦ",
    "吵": "SẢO", "命": "MỆNH", "品": "PHẨM", "哈": "CÁP", "善": "THIỆN",
    "器": "KHÍ", "团": "ĐOÀN", "困": "KHỐN", "围": "VI", "土": "THỔ",
    "坚": "KIÊN", "基": "CƠ", "增": "TĂNG", "失": "THẤT", "姑": "CÔ",
    "娘": "NƯƠNG", "媒": "MÔI", "存": "TỒN", "宣": "TUYÊN", "富": "PHÚ",
    "察": "SÁT", "导": "ĐẠO", "将": "TƯƠNG", "尽": "TẬN", "屋": "ỐC",
    "展": "TRIỂN", "属": "THUỘC", "巧": "XẢO", "币": "TỆ", "布": "BỐ",
    "并": "TỊNH", "幸": "HẠNH", "庆": "KHÁNH", "底": "ĐỂ", "建": "KIẾN",
    "式": "THỨC", "强": "CƯỜNG", "录": "LỤC", "形": "HÌNH", "彩": "THẢI",
    "待": "ĐÃI", "志": "CHÍ", "念": "NIỆM", "性": "TÍNH", "怪": "QUÁI",
    "总": "TỔNG", "恐": "KHỦNG", "戏": "HÍ", "批": "PHÊ", "技": "KỸ",
    "把": "BẢ", "抓": "TRẢO", "拍": "PHÁCH", "持": "TRÌ", "挂": "QUẢI",
    "指": "CHỈ", "按": "ÁN", "据": "CỨ", "握": "ÁC", "搬": "BAN",
    "播": "BÁ", "支": "CHI", "效": "HIỆU", "救": "CỨU", "敢": "CẢM",
    "散": "TÁN", "整": "CHỈNH", "断": "ĐOẠN", "族": "TỘC", "旧": "CỰU",
    "易": "DỊ", "显": "HIỂN", "景": "CẢNH", "暖": "NOÃN", "曾": "TẰNG",
    "朝": "TRIỀU", "木": "MỘC", "术": "THUẬT", "杂": "TẠP", "李": "LÝ",
    "材": "TÀI", "村": "THÔN", "束": "THÚC", "极": "CỰC", "架": "GIÁ",
    "某": "MỖ", "标": "TIÊU", "根": "CĂN", "格": "CÁCH", "桥": "KIỀU",
    "概": "KHÁI", "止": "CHỈ", "此": "THỬ", "武": "VŨ", "死": "TỬ",
    "母": "MẪU", "民": "DÂN", "汁": "TRẤP", "汤": "THANG", "沙": "SA",
    "注": "CHÚ", "派": "PHÁI", "济": "TẾ", "浪": "LÃNG", "消": "TIÊU",
    "深": "THÂM", "演": "DIỄN", "烈": "LIỆT", "烟": "YÊN", "烦": "PHIỀN",
    "父": "PHỤ", "牌": "BÀI", "状": "TRẠNG", "猪": "TRƯ", "环": "HOÀN",
    "甜": "ĐIỀM", "界": "GIỚI", "痛": "THỐNG", "皮": "BÌ", "石": "THẠCH",
    "破": "PHÁ", "础": "SỞ", "社": "XÃ", "祝": "CHÚC", "神": "THẦN",
    "福": "PHÚC", "种": "CHỦNG", "积": "TÍCH", "程": "TRÌNH", "突": "ĐỘT",
    "立": "LẬP", "章": "CHƯƠNG", "简": "GIẢN", "管": "QUẢN", "箱": "TƯƠNG",
    "类": "LOẠI", "精": "TINH", "糖": "ĐƯỜNG", "紧": "KHẨN", "约": "ƯỚC",
    "纪": "KỶ", "线": "TUYẾN", "终": "CHUNG", "绝": "TUYỆT", "继": "KẾ",
    "续": "TỤC", "缺": "KHUYẾT", "美": "MỸ", "群": "QUẦN", "职": "CHỨC",
    "联": "LIÊN", "胖": "BÀN", "胜": "THẮNG", "至": "CHÍ", "艺": "NGHỆ",
    "苦": "KHỔ", "范": "PHẠM", "营": "DOANH", "落": "LẠC", "蕉": "TIÊU",
    "血": "HUYẾT", "补": "BỔ", "衫": "SAM", "衬": "SẤN", "被": "BỊ",
    "裙": "QUẦN", "裤": "KHỐ", "规": "QUY", "解": "GIẢI", "警": "CẢNH",
    "订": "ĐÍNH", "训": "HUẤN", "议": "NGHỊ", "设": "THIẾT", "访": "PHỎNG",
    "证": "CHỨNG", "评": "BÌNH", "误": "NGỘ", "调": "ĐIỀU", "谈": "ĐÀM",
    "象": "TƯỢNG", "负": "PHỤ", "责": "TRÁCH", "费": "PHÍ", "资": "TƯ",
    "赛": "TÁI", "赢": "DOANH", "赶": "CẢN", "足": "TÚC", "转": "CHUYỂN",
    "较": "GIÁO", "输": "THU", "达": "ĐẠT", "连": "LIÊN", "迷": "MÊ",
    "追": "TRUY", "退": "THOÁI", "速": "TỐC", "造": "TẠO", "邮": "BƯU",
    "配": "PHỐI", "采": "THẢI", "金": "KIM", "防": "PHÒNG", "除": "TRỪ",
    "险": "HIỂM", "集": "TẬP", "需": "NHU", "顿": "ĐỐN", "预": "DỰ",
    "领": "LĨNH", "首": "THỦ", "香": "HƯƠNG", "验": "NGHIỆM", "麻": "MA",
    "齐": "TỀ", "龙": "LONG",
}

# Explicit compound overrides for polyphonic characters & canonical HV phrases
WORD_OVERRIDES: dict[str, str] = {
    # 便 (TIỆN / BIỆN)
    "便宜": "TIỆN NGHI",
    "方便": "PHƯƠNG TIỆN",
    "方便面": "PHƯƠNG TIỆN DIỆN",
    "随便": "TÙY TIỆN",
    # 重 (TRỌNG / TRÙNG)
    "重要": "TRỌNG YẾU",
    "重大": "TRỌNG ĐẠI",
    "重点": "TRỌNG ĐIỂM",
    "重视": "TRỌNG THỊ",
    "重复": "TRÙNG PHỤC",
    "重新": "TRÙNG TÂN",
    # 乐 (NHẠC / LẠC)
    "音乐": "ÂM NHẠC",
    "音乐会": "ÂM NHẠC HỘI",
    "乐队": "NHẠC ĐỘI",
    "快乐": "KHOÁI LẠC",
    "欢乐": "HOAN LẠC",
    "乐观": "LẠC QUAN",
    "可乐": "KHẢ LẠC",
    # 行 (HÀNH / HÀNG)
    "银行": "NGÂN HÀNG",
    "银行卡": "NGÂN HÀNG TẠP",
    "自行车": "TỰ HÀNH XA",
    "旅行": "LỮ HÀNH",
    "旅行社": "LỮ HÀNH XÃ",
    "举行": "CỬ HÀNH",
    "实行": "THỰC HÀNH",
    "流行": "LƯU HÀNH",
    "行为": "HÀNH VI",
    "行人": "HÀNH NHÂN",
    "行动": "HÀNH ĐỘNG",
    "行李": "HÀNH LÝ",
    "进行": "TIẾN HÀNH",
    "飞行": "PHI HÀNH",
    "不行": "BẤT HÀNH",
    # 长 (TRƯỜNG / TRƯỞNG)
    "长城": "TRƯỜNG THÀNH",
    "长期": "TRƯỜNG KỲ",
    "长处": "TRƯỜNG XỨ",
    "所长": "SỞ TRƯỜNG",
    "校长": "HIỆU TRƯỞNG",
    "家长": "GIA TRƯỞNG",
    "市长": "THỊ TRƯỞNG",
    "班长": "BAN TRƯỞNG",
    "组长": "TỔ TRƯỞNG",
    "部长": "BỘ TRƯỞNG",
    "队长": "ĐỘI TRƯỞNG",
    "院长": "VIỆN TRƯỞNG",
    "长大": "TRƯỞNG ĐẠI",
    "成长": "THÀNH TRƯỞNG",
    "增长": "TĂNG TRƯỞNG",
    "生长": "SINH TRƯỞNG",
    # 觉 (GIÁC)
    "睡觉": "THỤY GIÁC",
    "觉得": "GIÁC ĐẮC",
    "感觉": "CẢM GIÁC",
    "自觉": "TỰ GIÁC",
    # 好 (HẢO / HIẾU)
    "爱好": "ÁI HIẾU",
    "好奇": "HIẾU KỲ",
    # 少 (THIỂU / THIẾU)
    "少年": "THIẾU NIÊN",
    "青少年": "THANH THIẾU NIÊN",
    "多少": "ĐA THIỂU",
    "不少": "BẤT THIỂU",
    "少数": "THIỂU SỐ",
    "缺少": "KHUYẾT THIỂU",
    "至少": "CHÍ THIỂU",
    # 干 (CAN / CÀN / CÁN)
    "干杯": "CAN BÔI",
    "干净": "CÀN TỊNH",
    "干什么": "CÁN THẬP MA",
    "干活儿": "CÁN HOẠT NHI",
    "干吗": "CÁN MA",
    # 处 (XỨ / XỬ)
    "处理": "XỬ LÝ",
    "到处": "ĐÁO XỨ",
    "好处": "HẢO XỨ",
    "坏处": "HOẠI XỨ",
    "短处": "ĐOẢN XỨ",
    # 相 (TƯƠNG / TƯỚNG)
    "照相": "CHIẾU TƯỚNG",
    "相机": "TƯỚNG CƠ",
    # 调 (ĐIỀU / ĐIỆU)
    "强调": "CƯỜNG ĐIỆU",
    "调查": "ĐIỀU TRA",
    "调整": "ĐIỀU CHỈNH",
    "空调": "KHÔNG ĐIỀU",
    # 假 (GIẢ / GIÁ)
    "假期": "GIÁ KỲ",
    "请假": "THỈNH GIÁ",
    "放假": "PHÓNG GIÁ",
    "休假": "HƯU GIÁ",
    # 应 (ỨNG / ƯNG)
    "应该": "ƯNG CAI",
    "应当": "ƯNG ĐƯƠNG",
    "答应": "ĐÁP ỨNG",
    # 为 (VI / VỊ)
    "因为": "NHÂN VỊ",
    "为了": "VỊ LIỄU",
    "为什么": "VỊ THẬP MA",
    "以为": "DĨ VI",
    "认为": "NHẬN VI",
    "成为": "THÀNH VI",
    "变为": "BIẾN VI",
    "称为": "XƯNG VI",
    # 划 (HOẠCH / HOA)
    "划船": "HOA THUYỀN",
    "计划": "KẾ HOẠCH",
    # 兴 (HƯNG / HỨNG)
    "高兴": "CAO HỨNG",
    # 夫 (PHU)
    "大夫": "ĐẠI PHU",
    "功夫": "CÔNG PHU",
    "工夫": "CÔNG PHU",
    # 都 (ĐÔ) & 分 (PHÂN / PHẬN)
    "首都": "THỦ ĐÔ",
    "部分": "BỘ PHẬN",
    "大部分": "ĐẠI BỘ PHẬN",
    "一部分": "NHẤT BỘ PHẬN",
    # 传 / 教 / 参 / 脏 / 朝 / 散 / 没
    "传说": "TRUYỀN THUYẾT",
    "教学": "GIÁO HỌC",
    "教练": "GIÁO LUYỆN",
    "教室": "GIÁO THẤT",
    "教师": "GIÁO SƯ",
    "教材": "GIÁO TÀI",
    "教育": "GIÁO DỤC",
    "请教": "THỈNH GIÁO",
    "散步": "TẢN BỘ",
    "朝": "TRIỀU",
    "参加": "THAM GIA",
    "没关系": "MỘT QUAN HỆ",
    "咖啡": "CA PHÊ",
    "啤酒": "TY TỬU",
    "沙发": "SA PHÁT",
    "吉他": "CÁT THA",
    "什么": "THẬP MA",
    "怎么": "CHẨM MA",
    "怎么样": "CHẨM MA DẠNG",
    "时候": "THỜI HẬU",
}

# Curated Sino-Vietnamese "false friends" (bẫy Hán–Việt) with crisp 1-line warnings
FALSE_FRIENDS: dict[str, str] = {
    "便宜": "Khác nghĩa 'tiện nghi' trong tiếng Việt — nghĩa thật là 'rẻ'.",
    "东西": "Không phải phương hướng đông–tây — nghĩa thật là 'đồ vật, thứ'.",
    "告诉": "Không phải 'tố cáo' — nghĩa thật là 'nói cho biết, bảo'.",
    "漂亮": "Khác nghĩa Hán–Việt mặt chữ — nghĩa thật là 'xinh đẹp, đẹp'.",
    "客气": "Chỉ sự 'khách sáo, giữ kẽ' chứ không phải 'khí khách'.",
    "不客气": "Không phải 'bất lịch sự' — nghĩa thật là 'không có gì' (đáp lời cảm ơn).",
    "不好意思": "Không phải 'ý xấu' — nghĩa thật là 'ngại quá, xin lỗi nhẹ'.",
    "马上": "Không phải 'trên ngựa' — nghĩa thật là 'ngay lập tức, sắp ngay đây'.",
    "老婆": "Không phải 'bà lão' — trong khẩu ngữ nghĩa là 'vợ'.",
    "小心": "Không phải 'hẹp hòi, nhỏ nhen' — nghĩa thật là 'cẩn thận'.",
    "意思": "Chỉ 'ý nghĩa, ý định' của lời nói hoặc sự việc (không chỉ 'tư tưởng').",
    "地方": "Nghĩa rộng hơn 'địa phương' (tỉnh/vùng) — thường chỉ 'nơi, chỗ' nói chung.",
    "方便": "Không phải 'xe cộ' — nghĩa thật là 'thuận tiện, tiện lợi'.",
    "故事": "Không phải 'sự cố' — nghĩa thật là 'câu chuyện'.",
    "作业": "Không phải 'tác nghiệp báo chí' — trong trường học nghĩa là 'bài tập về nhà'.",
    "高兴": "Không mang sắc thái bốc đồng — nghĩa phổ biến nhất là 'vui, vui mừng'.",
    "开心": "Không phải 'mở mang đầu óc' — nghĩa thông dụng là 'vui vẻ'.",
    "放心": "Không phải 'buông thả' — nghĩa thật là 'yên tâm, an tâm'.",
    "生气": "Không phải 'sức sống' — nghĩa thật là 'tức giận, giận dữ'.",
    "先生": "Không chỉ thầy đồ xưa — dùng gọi lịch sự 'ông, ngài' hoặc 'chồng'.",
    "太太": "Nghĩa thật là 'bà, phu nhân, vợ' (phụ nữ đã kết hôn).",
    "大夫": "Không phải quan đại phu xưa — tiếng Trung hiện đại nghĩa là 'bác sĩ'.",
    "老板": "Nghĩa thật là 'ông chủ, sếp, chủ tiệm'.",
    "大家": "Không phải 'người giàu có' — nghĩa thật là 'mọi người'.",
    "明白": "Không chỉ 'công khai minh bạch' — nghĩa thông dụng là 'hiểu, hiểu rõ'.",
    "认真": "Nghĩa thật là 'nghiêm túc, chăm chú, làm cẩn thận'.",
    "随便": "Khi mời khách mang nghĩa 'cứ tự nhiên, sao cũng được' (không chỉ nghĩa chê).",
    "实在": "Thường mang nghĩa 'thật thà' hoặc 'thực sự, quả thật'.",
    "一般": "Nghĩa thật là 'nói chung, bình thường'.",
    "非常": "Dùng rất phổ biến với nghĩa 'rất, vô cùng' (không chỉ 'khác thường').",
    "原来": "Nghĩa là 'vốn dĩ, ban đầu' hoặc 'hóa ra là…'.",
    "打算": "Nghĩa thật là 'dự định, lên kế hoạch làm gì'.",
    "舒服": "Không phải 'thuyết phục' — nghĩa thật là 'dễ chịu, thoải mái'.",
    "难过": "Nghĩa phổ biến nhất là 'buồn, đau lòng' (không chỉ 'khó qua').",
    "难受": "Nghĩa thật là 'khó chịu (trong người hoặc trong lòng)'.",
    "难看": "Nghĩa thật là 'xấu xí, khó coi'.",
    "难听": "Nghĩa thật là 'khó nghe, chói tai'.",
    "水平": "Không phải 'mặt nước' — nghĩa thật là 'trình độ, mức độ'.",
    "毛病": "Nghĩa thật là 'tật xấu, khuyết điểm, lỗi hỏng'.",
    "经理": "Nghĩa thật là 'giám đốc, quản lý'.",
    "司机": "Nghĩa thật là 'tài xế, người lái xe'.",
    "新闻": "Nghĩa thật là 'tin tức, thời sự'.",
    "消息": "Không phải 'biến mất' — nghĩa thật là 'tin tức, thông tin'.",
    "空调": "Nghĩa thật là 'máy điều hòa không khí'.",
    "手机": "Nghĩa thật là 'điện thoại di động'.",
    "小时": "Không phải 'thời thơ ấu' — nghĩa thật là 'giờ, tiếng đồng hồ'.",
    "面条儿": "Nghĩa thật là 'mì sợi'.",
    "面包": "Nghĩa thật là 'bánh mì'.",
    "火车": "Nghĩa thật là 'tàu hỏa'.",
    "觉得": "Nghĩa thật là 'cảm thấy, cho rằng'.",
    "知道": "Nghĩa thật là 'biết'.",
    "对不起": "Nghĩa thật là 'xin lỗi'.",
    "没关系": "Nghĩa thật là 'không sao đâu' (đáp lời xin lỗi).",
    "问题": "Ngoài 'vấn đề', trong lớp học rất hay dùng với nghĩa 'câu hỏi'.",
    "工夫": "Thường chỉ 'thời gian rảnh, công sức' (phân biệt với 功夫 võ thuật/kỹ năng).",
    "笑话": "Nghĩa là 'truyện cười' hoặc động từ 'chế giễu, cười nhạo'.",
}


def main() -> int:
    course = json.loads(COURSE_PATH.read_text(encoding="utf-8"))
    ha = json.loads(HA_PATH.read_text(encoding="utf-8"))

    char_map: dict[str, str] = {}
    for ch, prof in ha.get("profiles", {}).items():
        sv = str(prof.get("sinoViet") or "").strip().upper()
        if sv:
            char_map[ch] = sv
    char_map.update(BASE_FIXES)
    char_map.update(EXTRA_CHAR_MAP)

    # Sort keys deterministically
    payload = {
        "schemaVersion": 1,
        "description": "Từ điển âm Hán–Việt (charMap + wordOverrides đa âm + falseFriends bẫy Hán–Việt) phục vụ tra cứu cho HSK 1–3.",
        "charMap": dict(sorted(char_map.items())),
        "wordOverrides": dict(sorted(WORD_OVERRIDES.items())),
        "falseFriends": dict(sorted(FALSE_FRIENDS.items())),
    }
    OUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Validate 100% coverage across HSK 1, 2, 3
    by_lvl = {1: [0, 0], 2: [0, 0], 3: [0, 0]}
    missing_chars: set[str] = set()
    undefined_words: list[str] = []
    for w in course["words"]:
        lv = int(w["level"])
        by_lvl[lv][1] += 1
        h = w["hanzi"].strip()
        if h in payload["wordOverrides"]:
            hv = payload["wordOverrides"][h]
        else:
            parts = []
            ok = True
            for ch in CJK_RE.findall(h):
                r = payload["charMap"].get(ch)
                if not r:
                    missing_chars.add(ch)
                    ok = False
                else:
                    parts.append(r)
            hv = " ".join(parts) if ok and parts else ""
        if not hv or "undefined" in hv.lower():
            undefined_words.append(h)
        else:
            by_lvl[lv][0] += 1

    print(f"Wrote {OUT_PATH.relative_to(REPO)} ({OUT_PATH.stat().st_size} bytes)")
    print(f"  charMap      : {len(payload['charMap'])} chars")
    print(f"  wordOverrides: {len(payload['wordOverrides'])} words")
    print(f"  falseFriends : {len(payload['falseFriends'])} words")
    for lv in (1, 2, 3):
        hit, tot = by_lvl[lv]
        print(f"  HSK {lv} coverage: {hit}/{tot} ({100.0 * hit / tot:.2f}%)")
    tot_hit = sum(v[0] for v in by_lvl.values())
    tot_all = sum(v[1] for v in by_lvl.values())
    print(f"  TOTAL HSK 1-3: {tot_hit}/{tot_all} ({100.0 * tot_hit / tot_all:.2f}%)")
    if missing_chars or undefined_words:
        print("MISSING CHARS:", sorted(missing_chars))
        print("UNDEFINED WORDS:", undefined_words[:20])
        return 1

    # Spot-check key examples
    print("\nSpot-check:")
    for sample in ["学生", "电影", "重要", "银行", "音乐", "快乐", "自行车", "长城", "校长", "睡觉", "觉得", "爱好", "便宜", "东西", "告诉", "漂亮", "不客气", "不好意思", "马上", "小心", "地方", "方便"]:
        hv = payload["wordOverrides"].get(sample) or " ".join(payload["charMap"][c] for c in CJK_RE.findall(sample))
        ff = payload["falseFriends"].get(sample, "")
        print(f"  {sample:6s} -> HV: {hv:18s}" + (f" | ⚠️ {ff}" if ff else ""))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
