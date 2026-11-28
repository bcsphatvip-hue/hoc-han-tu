#!/usr/bin/env python3
"""Tạo dữ liệu cấu tạo chữ và bộ thủ cho app.
Nguồn cấu tạo: Make Me a Hanzi dictionary.txt (LGPL v3+, https://github.com/skishore/makemeahanzi).
Tên 214 bộ thủ Khang Hy bằng tiếng Việt: soạn theo cách gọi thông dụng.
Cách chạy: python3 tools/build-chars.py <đường dẫn dictionary.txt>
"""
import json, sys, os

KANGXI = """一 Nhất số một|丨 Cổn nét sổ|丶 Chủ dấu chấm|丿 Phiệt nét phẩy|乙 Ất can Ất|亅 Quyết nét móc|二 Nhị số hai|亠 Đầu (không có nghĩa riêng)|人 Nhân người|儿 Nhi trẻ con|入 Nhập vào|八 Bát số tám|冂 Quynh vùng biên xa|冖 Mịch trùm khăn|冫 Băng nước đá|几 Kỷ ghế dựa|凵 Khảm há miệng|刀 Đao con dao|力 Lực sức mạnh|勹 Bao bao bọc|匕 Chủy cái thìa|匚 Phương cái tủ|匸 Hệ che đậy|十 Thập số mười|卜 Bốc xem bói|卩 Tiết đốt tre|厂 Hán sườn núi|厶 Khư riêng tư|又 Hựu lại nữa|口 Khẩu cái miệng|囗 Vi vây quanh|土 Thổ đất|士 Sĩ học trò|夂 Truy đến sau|夊 Tuy đi chậm|夕 Tịch buổi tối|大 Đại to lớn|女 Nữ phụ nữ|子 Tử con|宀 Miên mái nhà|寸 Thốn tấc|小 Tiểu nhỏ|尢 Uông yếu đuối|尸 Thi thây người|屮 Triệt mầm non|山 Sơn núi|巛 Xuyên sông|工 Công người thợ|己 Kỷ bản thân|巾 Cân cái khăn|干 Can can dự|幺 Yêu nhỏ nhắn|广 Nghiễm mái nhà|廴 Dẫn bước dài|廾 Củng chắp tay|弋 Dặc bắn|弓 Cung cây cung|彐 Kệ đầu con nhím|彡 Sam lông tóc dài|彳 Xích bước chân trái|心 Tâm tim, lòng|戈 Qua cây giáo|戶 Hộ cửa một cánh|手 Thủ tay|支 Chi cành nhánh|攴 Phộc đánh khẽ|文 Văn văn vẻ|斗 Đẩu cái đấu|斤 Cân cái rìu|方 Phương vuông, hướng|无 Vô không|日 Nhật mặt trời, ngày|曰 Viết nói rằng|月 Nguyệt mặt trăng|木 Mộc cây|欠 Khiếm thiếu|止 Chỉ dừng lại|歹 Đãi xấu xa|殳 Thù binh khí dài|毋 Vô chớ, đừng|比 Tỷ so sánh|毛 Mao lông|氏 Thị họ|气 Khí hơi|水 Thủy nước|火 Hỏa lửa|爪 Trảo móng vuốt|父 Phụ cha|爻 Hào hào (Kinh Dịch)|爿 Tường mảnh gỗ|片 Phiến tấm, mảnh|牙 Nha răng|牛 Ngưu trâu bò|犬 Khuyển con chó|玄 Huyền màu đen huyền|玉 Ngọc đá quý|瓜 Qua quả dưa|瓦 Ngõa ngói|甘 Cam ngọt|生 Sinh sinh sống|用 Dụng dùng|田 Điền ruộng|疋 Sơ đơn vị đo vải|疒 Nạch bệnh tật|癶 Bát gạt ngược|白 Bạch màu trắng|皮 Bì da|皿 Mãnh bát đĩa|目 Mục mắt|矛 Mâu cây mâu|矢 Thỉ mũi tên|石 Thạch đá|示 Thị thần đất, chỉ bảo|禸 Nhựu vết chân thú|禾 Hòa cây lúa|穴 Huyệt hang lỗ|立 Lập đứng|竹 Trúc tre|米 Mễ gạo|糸 Mịch sợi tơ|缶 Phẫu đồ sành|网 Võng cái lưới|羊 Dương con dê|羽 Vũ lông vũ|老 Lão già|而 Nhi mà, và|耒 Lỗi cái cày|耳 Nhĩ tai|聿 Duật cây bút|肉 Nhục thịt|臣 Thần bề tôi|自 Tự tự mình|至 Chí đến|臼 Cữu cái cối|舌 Thiệt cái lưỡi|舛 Suyễn trái ngược|舟 Chu thuyền|艮 Cấn dừng lại|色 Sắc màu sắc|艸 Thảo cỏ|虍 Hô vằn hổ|虫 Trùng sâu bọ|血 Huyết máu|行 Hành đi|衣 Y áo|襾 Á che đậy|見 Kiến thấy|角 Giác sừng|言 Ngôn lời nói|谷 Cốc khe núi|豆 Đậu hạt đậu|豕 Thỉ con lợn|豸 Trãi loài thú|貝 Bối vỏ sò, của quý|赤 Xích màu đỏ|走 Tẩu chạy|足 Túc chân|身 Thân thân thể|車 Xa xe|辛 Tân cay|辰 Thần sao Thìn|辵 Sước bước đi|邑 Ấp vùng đất|酉 Dậu rượu|釆 Biện phân biệt|里 Lý dặm, làng|金 Kim kim loại|長 Trường dài|門 Môn cửa|阜 Phụ gò đất|隶 Đãi kịp, theo|隹 Chuy chim đuôi ngắn|雨 Vũ mưa|青 Thanh màu xanh|非 Phi không phải|面 Diện mặt|革 Cách da thú|韋 Vi da thuộc|韭 Cửu rau hẹ|音 Âm âm thanh|頁 Hiệt đầu|風 Phong gió|飛 Phi bay|食 Thực ăn|首 Thủ đầu|香 Hương mùi thơm|馬 Mã ngựa|骨 Cốt xương|高 Cao cao|髟 Bưu tóc dài|鬥 Đấu đánh nhau|鬯 Sưởng rượu nếp|鬲 Cách cái đỉnh|鬼 Quỷ ma quỷ|魚 Ngư cá|鳥 Điểu chim|鹵 Lỗ đất mặn|鹿 Lộc con hươu|麥 Mạch lúa mạch|麻 Ma cây gai|黃 Hoàng màu vàng|黍 Thử lúa nếp|黑 Hắc màu đen|黹 Chỉ may vá|黽 Mãnh con ếch|鼎 Đỉnh cái đỉnh|鼓 Cổ cái trống|鼠 Thử con chuột|鼻 Tỵ cái mũi|齊 Tề ngang bằng|齒 Xỉ răng|龍 Long con rồng|龜 Quy con rùa|龠 Dược ống sáo""".split('|')

# Dạng biến thể / giản thể của bộ → số bộ (1–214)
VARIANTS = {
    '亻': 9, '𠆢': 9, '刂': 18, '⺈': 18, '氵': 85, '氺': 85, '忄': 61, '⺗': 61, '扌': 64, '艹': 140, '⺿': 140,
    '辶': 162, '⻌': 162, '⻍': 162, '讠': 149, '訁': 149, '纟': 120, '糹': 120, '钅': 167, '釒': 167, '饣': 184, '飠': 184,
    '礻': 113, '衤': 145, '犭': 94, '罒': 122, '罓': 122, '⺲': 122, '灬': 86, '⺮': 118, '爫': 87, '牜': 93, '⺧': 93,
    '攵': 66, '王': 96, '𤣩': 96, '贝': 154, '见': 147, '车': 159, '门': 169, '马': 187, '鸟': 196, '鱼': 195, '页': 181,
    '风': 182, '齿': 211, '龙': 212, '龟': 213, '麦': 199, '黾': 205, '长': 168, '镸': 168, '韦': 178, '飞': 183,
    '户': 63, '戸': 63, '兀': 43, '尣': 43, '⺌': 42, '⺍': 42, '歺': 78, '母': 80, '旡': 71, '卤': 197, '黄': 201,
    '齐': 210, '丬': 90, '耂': 125, '覀': 146, '西': 146, '⻊': 157, '乚': 5, '乛': 5, '㔾': 26, '彑': 58, '⺕': 58,
    '⺪': 103, '丷': 12, '⺆': 13, '⺀': 15, '冃': 13, '⺝': 74, '⺼': 130, '⺶': 123, '⺷': 123, '⺻': 129, '⺺': 129,
    '⻏': 163, '⻖': 170, '⺁': 27, '⺄': 5, '⺊': 25, '⺅': 9, '⺉': 18, '⺋': 26, '⺎': 43, '⺐': 43, '⺑': 43,
    '⺖': 61, '⺘': 64, '⺙': 66, '⺡': 85, '⺣': 86, '⺨': 94, '⺩': 96, '⺭': 113, '⺱': 122, '⻂': 145, '⻎': 162,
    '⻗': 173, '⻘': 174, '⻟': 184, '⻠': 184, '⻢': 187, '⻣': 188, '⻤': 194, '⻥': 195, '⻦': 196, '⻨': 199,
    '⻩': 201, '⻬': 210, '⻮': 211, '⻰': 212, '⻳': 213, '⻔': 169, '⻚': 181, '⻛': 182, '⻜': 183, '⻝': 184,
    '⻅': 147, '⻋': 159, '⻓': 168, '⻙': 178, '⻑': 168, '⻒': 168, '⻆': 148, '⻈': 149, '⻉': 154, '⻐': 167,
    '⻪': 205, '⻧': 197, '⻭': 211, '⻱': 212, '月': 74,
}

def main(src, outdir):
    rad = {}
    for i, line in enumerate(KANGXI, 1):
        ch, name, meaning = line.split(' ', 2)
        rad[ch] = (i, ch, name, meaning)
    for form, n in VARIANTS.items():
        if form not in rad:
            k = KANGXI[n - 1].split(' ', 2)
            rad[form] = (n, k[0], k[1], k[2])
    assert len(KANGXI) == 214
    with open(os.path.join(outdir, 'bothu.txt'), 'w', encoding='utf-8') as o:
        for form, (n, k, name, meaning) in rad.items():
            o.write(f"{form}\t{n}\t{k}\t{name}\t{meaning}\n")
    n = 0
    with open(src, encoding='utf-8') as f, open(os.path.join(outdir, 'chars.txt'), 'w', encoding='utf-8') as o:
        for line in f:
            j = json.loads(line)
            ch = j['character']
            dec = j.get('decomposition', '') or ''
            if dec in ('？', ch): dec = ''
            et = j.get('etymology') or {}
            typ = {'pictophonetic': 'h', 'ideographic': 'y', 'pictographic': 't'}.get(et.get('type', ''), '')
            o.write('\t'.join([ch, j.get('radical', '') or '', dec, typ, et.get('semantic', '') or '', et.get('phonetic', '') or '']) + '\n')
            n += 1
    print('chars', n, 'radical forms', len(rad))

if __name__ == '__main__':
    main(sys.argv[1], os.path.join(os.path.dirname(__file__), '..', 'data'))
