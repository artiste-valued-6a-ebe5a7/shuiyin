# -*- coding: utf-8 -*-
"""对照细节图像素级复刻「今日水印」打卡水印，烧到目标图。"""

from __future__ import annotations

import math
from datetime import datetime
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

DETAIL_LEFT = Path(
    r"C:\Users\zhanggeyang\.cursor\projects\c-Users-zhanggeyang-Desktop\assets"
    r"\image-5a944bb6-f948-4ec8-b8ab-26707ff3adbd.jpg"
)
SRC = Path(
    r"C:\Users\zhanggeyang\.cursor\projects\c-Users-zhanggeyang-Desktop\assets"
    r"\1bc14237bacf058d59082c1ef3e56a95-437be3f8-ac24-4f6e-90df-2db45e532316.jpg"
)
OUT = Path(r"C:\Users\zhanggeyang\Desktop\水印文件\店面_打卡水印.jpg")
OUT2 = Path(r"C:\Users\zhanggeyang\Desktop\水印文件\店铺_打卡记录水印.jpg")
ASSET_DIR = Path(r"C:\Users\zhanggeyang\Desktop\水印文件")
FONT_DIR = Path(r"C:\Windows\Fonts")
SCALE = 3  # 超采样
WEEKDAYS = ("星期一", "星期二", "星期三", "星期四", "星期五", "星期六", "星期日")


def load_font(name: str, px: float) -> ImageFont.FreeTypeFont:
    """按超采样像素加载字体。"""
    return ImageFont.truetype(str(FONT_DIR / name), size=max(1, int(round(px))))


def measure(draw: ImageDraw.ImageDraw, text: str, f: ImageFont.ImageFont) -> tuple[int, int]:
    """文字墨迹宽高。"""
    b = draw.textbbox((0, 0), text, font=f)
    return b[2] - b[0], b[3] - b[1]


def hard_stroke(
    draw: ImageDraw.ImageDraw,
    xy: tuple[float, float],
    text: str,
    f: ImageFont.ImageFont,
    fill: tuple[int, int, int, int],
    stroke: tuple[int, int, int, int],
    width: int,
) -> None:
    """硬描边（无模糊）。"""
    x, y = xy
    w2 = width * width
    for dx in range(-width, width + 1):
        for dy in range(-width, width + 1):
            if dx * dx + dy * dy > w2 or (dx == 0 and dy == 0):
                continue
            draw.text((x + dx, y + dy), text, font=f, fill=stroke)
    draw.text((x, y), text, font=f, fill=fill)


def extract_logo() -> Image.Image:
    """从细节图抠圆形品牌标。"""
    im = Image.open(DETAIL_LEFT).convert("RGB")
    # 细节图实测圆标大致区域
    crop = im.crop((48, 12, 230, 195))
    arr = __import__("numpy").array(crop)
    h, w = arr.shape[:2]
    cy, cx = h / 2.0, w / 2.0 - 4
    yy, xx = __import__("numpy").ogrid[:h, :w]
    rad = min(h, w) * 0.485
    dist = __import__("numpy").sqrt((yy - cy) ** 2 + (xx - cx) ** 2)
    # 圆内保留；边缘羽化
    alpha = __import__("numpy").clip((rad + 1.5 - dist) * 180, 0, 255).astype("uint8")
    out = Image.fromarray(arr).convert("RGBA")
    out.putalpha(Image.fromarray(alpha))
    # 裁到内容
    bb = out.getbbox()
    return out.crop(bb) if bb else out


def extract_brand_text() -> Image.Image:
    """从细节图抠绿色品牌字（含白描边）。"""
    import numpy as np

    im = Image.open(DETAIL_LEFT).convert("RGB")
    tc = im.crop((200, 18, 470, 190))
    t = np.array(tc)
    tr, tg, tb = t[:, :, 0].astype(int), t[:, :, 1].astype(int), t[:, :, 2].astype(int)
    bg = t[:, -25:, :].mean((0, 1))
    diff = np.linalg.norm(t.astype(float) - bg, axis=2)
    green = (tg > tr + 8) & (tg > 75)
    # 扩一圈包住白描边
    core = Image.fromarray((green.astype("uint8") * 255)).filter(ImageFilter.MaxFilter(13))
    near = np.array(core) > 0
    keep = near & (diff > 18)
    alpha = np.clip((diff - 12) * 12, 0, 255).astype("uint8")
    alpha = np.where(keep, alpha, 0)
    out = Image.fromarray(t).convert("RGBA")
    out.putalpha(Image.fromarray(alpha))
    bb = out.getbbox()
    return out.crop(bb) if bb else out


def make_guilloche_card(
    card_w: int,
    card_h: int,
    radius: int,
    scale: int,
) -> Image.Image:
    """纹章纹浅底卡（对照细节：浅蓝/浅红波浪细线）。"""
    card = Image.new("RGBA", (card_w, card_h), (0, 0, 0, 0))
    d = ImageDraw.Draw(card)
    # 白底
    d.rounded_rectangle((0, 0, card_w - 1, card_h - 1), radius=radius, fill=(255, 255, 255, 255))
    # 波浪细纹（clip 圆角内）
    mask = Image.new("L", (card_w, card_h), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, card_w - 1, card_h - 1), radius=radius, fill=255)
    waves = Image.new("RGBA", (card_w, card_h), (0, 0, 0, 0))
    wd = ImageDraw.Draw(waves)
    n = 5
    amp = card_h * 0.14
    for i in range(n):
        base_y = card_h * (i + 1) / (n + 1)
        # 蓝 / 粉交替细线
        color = (126, 179, 232, 100) if i % 2 == 0 else (232, 160, 170, 80)
        pts: list[tuple[float, float]] = []
        x = 0.0
        seg = max(6.0, card_w / 28.0)
        phase = i * 0.7
        while x <= card_w + seg:
            y = base_y + math.sin(x / seg * math.pi + phase) * amp
            pts.append((x, y))
            x += seg / 2
        if len(pts) >= 2:
            wd.line(pts, fill=color, width=max(1, scale))
    # 波浪裁进圆角后再叠，不能整卡替换白底
    waves_clipped = Image.new("RGBA", (card_w, card_h), (0, 0, 0, 0))
    waves_clipped.paste(waves, mask=mask)
    card = Image.alpha_composite(card, waves_clipped)
    # 灰细边
    d = ImageDraw.Draw(card)
    d.rounded_rectangle(
        (0, 0, card_w - 1, card_h - 1),
        radius=radius,
        outline=(138, 144, 155, 140),
        width=max(1, scale),
    )
    return card


def make_time_row(
    size_w: float,
    badge: str,
    time_text: str,
    f_badge: ImageFont.ImageFont,
    f_time: ImageFont.ImageFont,
    scale: int,
) -> Image.Image:
    """黄「打卡」+ 蓝黑渐变时间，铺在纹章卡上。"""
    probe = Image.new("RGBA", (8, 8))
    pd = ImageDraw.Draw(probe)
    bw, bh = measure(pd, badge, f_badge)
    tw, th = measure(pd, time_text, f_time)
    pad_l = int(size_w * 0.012)
    pad_r = int(size_w * 0.018)
    pad_v = int(size_w * 0.012)
    gap = int(size_w * 0.016)
    bpad_x = int(size_w * 0.014)
    bpad_y = int(size_w * 0.007)
    badge_w = bw + bpad_x * 2
    badge_h = max(bh + bpad_y * 2, int(size_w * 0.046))
    card_h = max(badge_h, th) + pad_v * 2
    card_w = pad_l + badge_w + gap + tw + pad_r
    radius = int(size_w * 0.010)
    card = make_guilloche_card(card_w, card_h, radius, scale)
    d = ImageDraw.Draw(card)
    cy = card_h / 2
    # 黄徽标
    bx0 = pad_l
    by0 = cy - badge_h / 2
    d.rounded_rectangle(
        (bx0, by0, bx0 + badge_w, by0 + badge_h),
        radius=int(size_w * 0.008),
        fill=(255, 210, 0, 255),
    )
    d.text(
        (bx0 + bpad_x, by0 + (badge_h - bh) / 2 - scale * 0.3),
        badge,
        font=f_badge,
        fill=(32, 35, 40, 255),
    )
    # 时间：白外晕 + 上蓝下黑渐变芯
    tx = bx0 + badge_w + gap
    ty = cy - th / 2
    # 白外晕（硬偏移）
    for r in range(scale * 2, 0, -1):
        a = int(90 * (1 - r / (scale * 2 + 1)))
        for dx in range(-r, r + 1):
            for dy in range(-r, r + 1):
                if dx * dx + dy * dy > r * r or (dx == 0 and dy == 0):
                    continue
                d.text((tx + dx, ty + dy), time_text, font=f_time, fill=(255, 255, 255, a))
    # 渐变芯：逐行蒙版
    mask = Image.new("L", (card_w, card_h), 0)
    ImageDraw.Draw(mask).text((tx, ty), time_text, font=f_time, fill=255)
    grad = Image.new("RGBA", (card_w, card_h), (0, 0, 0, 0))
    gd = ImageDraw.Draw(grad)
    y0, y1 = int(ty), int(ty + th)
    for y in range(max(0, y0), min(card_h, y1 + 1)):
        t = (y - y0) / max(1, th)
        # 上 #2E7BE8 → 下 #14161C
        r = int(46 + (20 - 46) * t)
        g = int(123 + (22 - 123) * t)
        b = int(232 + (28 - 232) * t)
        gd.line([(0, y), (card_w, y)], fill=(r, g, b, 255))
    # 只保留字形
    gr, gg, gb, _ = grad.split()
    grad = Image.merge("RGBA", (gr, gg, gb, mask))
    card = Image.alpha_composite(card, grad)
    return card


def make_shield(size: int) -> Image.Image:
    """白盾蓝勾。"""
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    w = h = size
    d.polygon(
        [
            (w * 0.50, h * 0.05),
            (w * 0.90, h * 0.20),
            (w * 0.84, h * 0.58),
            (w * 0.50, h * 0.95),
            (w * 0.16, h * 0.58),
            (w * 0.10, h * 0.20),
        ],
        fill=(255, 255, 255, 240),
    )
    d.line(
        [(w * 0.28, h * 0.48), (w * 0.45, h * 0.64), (w * 0.72, h * 0.32)],
        fill=(40, 125, 225, 255),
        width=max(2, size // 7),
        joint="curve",
    )
    return img


def extract_jin_mark() -> Image.Image:
    """从原版细节图抠「今」字内黄标小块。"""
    import numpy as np

    br = Image.open(
        Path(
            r"C:\Users\zhanggeyang\.cursor\projects\c-Users-zhanggeyang-Desktop\assets"
            r"\image-b4d8243d-f55a-4830-a570-874d3f638611.png"
        )
    ).convert("RGB")
    # 原版黄标大致坐标
    patch = br.crop((390, 368, 425, 395)).convert("RGBA")
    pa = np.array(patch)
    r, g, b = pa[:, :, 0].astype(int), pa[:, :, 1].astype(int), pa[:, :, 2].astype(int)
    keep = (r > 160) & (g > 90) & (b < 140) & (r > g + 20)
    pa[:, :, 3] = np.where(keep, 255, 0).astype("uint8")
    mark = Image.fromarray(pa)
    bb = mark.getbbox()
    return mark.crop(bb) if bb else mark


def _jin_cavity_centroid(font: ImageFont.FreeTypeFont, stroke_w: int) -> tuple[float, float, int, int]:
    """算「今」字上半封闭空腔的中心（相对字形绘制原点）。"""
    import numpy as np
    from collections import deque

    pad = stroke_w + 8
    # 足够画布
    canvas = Image.new("L", (260, 260), 0)
    d = ImageDraw.Draw(canvas)
    ox, oy = 40, 30
    for dx in range(-stroke_w, stroke_w + 1):
        for dy in range(-stroke_w, stroke_w + 1):
            if dx * dx + dy * dy <= stroke_w * stroke_w:
                d.text((ox + dx, oy + dy), "今", font=font, fill=255)
    d.text((ox, oy), "今", font=font, fill=255)
    arr = np.array(canvas)
    h, w = arr.shape
    vis = np.zeros_like(arr, dtype=bool)
    q = deque([(0, 0), (0, h - 1), (w - 1, 0), (w - 1, h - 1)])
    while q:
        x, y = q.popleft()
        if x < 0 or y < 0 or x >= w or y >= h or vis[y, x] or arr[y, x] > 40:
            continue
        vis[y, x] = True
        q.extend([(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)])
    holes = (arr <= 40) & (~vis)
    iy, ix = np.where(arr > 40)
    if len(ix) == 0:
        return 0.5, 0.25, 12, 10
    top, bot = int(iy.min()), int(iy.max())
    upper = holes.copy()
    upper[top + int((bot - top) * 0.48) :, :] = False
    ys, xs = np.where(upper)
    if len(xs) == 0:
        return 0.5, 0.25, 12, 10
    cx = float(xs.mean() - ox)
    cy = float(ys.mean() - oy)
    mw = max(6, int((xs.max() - xs.min()) * 0.7))
    mh = max(5, int((ys.max() - ys.min()) * 0.7))
    return cx, cy, mw, mh


def draw_brand_corner(
    overlay: Image.Image,
    right: float,
    bottom: float,
    canvas_w: float,
    scale: int,
) -> None:
    """右下角：清晰手绘 + 原版「今」内黄标嵌空腔。"""
    draw = ImageDraw.Draw(overlay)
    target_w = canvas_w * 0.1484
    f1 = load_font("msyhbd.ttc", target_w / 4.05)
    tw, th = measure(draw, "今日水印", f1)
    gap1 = (target_w - tw) / 3 if tw < target_w else 0

    # 防伪
    code = "防伪 W3R4KKA3RX2KB3"
    f_code = load_font("msyh.ttc", canvas_w * 0.0145)
    cw, ch = measure(draw, code, f_code)
    code_y = bottom - ch
    hard_stroke(draw, (right - cw, code_y), code, f_code, (255, 255, 255, 230), (0, 0, 0, 140), max(1, scale))

    # 相机 + 真实可验（浅底深字，对照原版）
    f2 = load_font("msyhbd.ttc", canvas_w * 0.022)
    pill_text = "真实可验"
    f_pill = load_font("msyhbd.ttc", canvas_w * 0.0215)
    cam = "相机"
    cam_w, cam_h = measure(draw, cam, f2)
    pw, ph = measure(draw, pill_text, f_pill)
    pill_h = cam_h * 1.25
    pill_pad = pill_h * 0.167
    pill_w = pw + pill_pad * 2
    gap2 = canvas_w * 0.0068
    pill_bottom = code_y - canvas_w * 0.0099
    pill_top = pill_bottom - pill_h
    pill_rect = (right - pill_w, pill_top, right, pill_bottom)
    # 轻阴影
    draw.rounded_rectangle(
        (pill_rect[0] + scale, pill_rect[1] + scale, pill_rect[2] + scale, pill_rect[3] + scale),
        radius=pill_h * 0.12,
        fill=(0, 0, 0, 70),
    )
    draw.rounded_rectangle(pill_rect, radius=pill_h * 0.12, fill=(220, 230, 245, 215))
    draw.text(
        (right - pill_w + pill_pad, pill_top + (pill_h - ph) / 2 - scale * 0.3),
        pill_text,
        font=f_pill,
        fill=(72, 75, 79, 255),
    )
    cam_x = right - pill_w - gap2 - cam_w
    cam_y = pill_top + (pill_h - cam_h) / 2
    hard_stroke(draw, (cam_x, cam_y), cam, f2, (255, 255, 255, 255), (0, 0, 0, 150), max(2, scale))

    # 今日水印
    l1_l2_gap = canvas_w * 0.0115
    l1_bottom = pill_top + (pill_h - cam_h) / 2 - l1_l2_gap
    l1_top = l1_bottom - th
    chars = list("今日水印")
    total = sum(measure(draw, c, f1)[0] for c in chars) + gap1 * 3
    x = right - total
    jin_xy = (0.0, 0.0)
    stroke_w = max(2, scale)
    for i, ch in enumerate(chars):
        cw_i, _ = measure(draw, ch, f1)
        hard_stroke(draw, (x, l1_top), ch, f1, (255, 255, 255, 255), (0, 0, 0, 160), stroke_w)
        if i == 0:
            jin_xy = (x, l1_top)
        x += cw_i + gap1

    # 把原版黄标嵌进「今」上半空腔（不再盖在笔画尖上）
    cx, cy, mw, mh = _jin_cavity_centroid(f1, stroke_w)
    mark = extract_jin_mark().resize((max(4, mw), max(3, mh)), Image.Resampling.LANCZOS)
    mx = int(jin_xy[0] + cx - mark.size[0] / 2)
    my = int(jin_xy[1] + cy - mark.size[1] / 2)
    overlay.alpha_composite(mark, (mx, my))


def add_watermark(
    src_path: Path,
    out_path: Path,
    *,
    when: datetime | None = None,
    location: str = "宿州市 ·三里赵东北463米",
    remark: str = "康拓森在新疆",
) -> Path:
    """主流程：叠打卡水印；时间默认取当前。"""
    when = when or datetime.now()
    time_text = when.strftime("%H:%M")
    date_text = f"{when.strftime('%Y.%m.%d')} {WEEKDAYS[when.weekday()]}"

    base = Image.open(src_path).convert("RGBA")
    W, H = base.size
    # 横图按宽缩放；逻辑尺寸相对 1280 宽样图
    s = W / 1280.0
    ow, oh = W * SCALE, H * SCALE
    overlay = Image.new("RGBA", (ow, oh), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    def S(v: float) -> float:
        return v * s * SCALE

    def F(name: str, logical: float) -> ImageFont.FreeTypeFont:
        return load_font(name, logical * s * SCALE)

    left = S(36)
    right = ow - S(36)
    bottom = oh - S(36)

    # ---- 右下角标 ----
    draw_brand_corner(overlay, right, bottom, float(ow), SCALE)
    draw = ImageDraw.Draw(overlay)

    # ---- 左下自底向上 ----
    y = bottom
    f_footer = F("msyh.ttc", 17)
    f_remark = F("msyh.ttc", 22)
    f_line = F("msyhbd.ttc", 23)
    f_badge = F("msyhbd.ttc", 21)
    f_time = F("arialbd.ttf", 54)

    footer = "今日水印相机已验证 | 时间地点真实"
    _, fh = measure(draw, footer, f_footer)
    y -= fh
    shield = make_shield(int(S(20)))
    overlay.alpha_composite(shield, (int(left), int(y + (fh - shield.size[1]) / 2)))
    hard_stroke(
        draw,
        (left + shield.size[0] + S(7), y),
        footer,
        f_footer,
        (255, 255, 255, 225),
        (0, 0, 0, 130),
        max(1, SCALE),
    )
    y -= S(12)

    # 备注灰底条
    rw, rh = measure(draw, remark, f_remark)
    rpad_x, rpad_y = S(14), S(8)
    remark_w, remark_h = rw + rpad_x * 2, rh + rpad_y * 2
    y -= remark_h
    draw.rounded_rectangle(
        (left, y, left + remark_w, y + remark_h),
        radius=S(7),
        fill=(45, 45, 45, 120),
    )
    draw.text((left + rpad_x, y + rpad_y - S(1)), remark, font=f_remark, fill=(255, 255, 255, 250))
    y -= S(12)

    # 地址组：地点 + 日期
    lines = [location, date_text]
    gap = S(8)
    heights = [measure(draw, t, f_line)[1] for t in lines]
    block_h = sum(heights) + gap * (len(lines) - 1)
    block_top = y - block_h
    bar_w = max(3 * SCALE, int(S(4.5)))
    draw.rectangle((left, block_top + S(1), left + bar_w, y - S(1)), fill=(255, 205, 0, 255))
    tx = left + bar_w + S(12)
    cy = block_top
    for t, th in zip(lines, heights):
        hard_stroke(draw, (tx, cy), t, f_line, (255, 255, 255, 255), (0, 0, 0, 155), max(2, SCALE))
        cy += th + gap
    y = block_top - S(14)

    # 打卡时间卡
    header = make_time_row(S(1280), "打卡", time_text, f_badge, f_time, SCALE)
    y -= header.size[1]
    overlay.alpha_composite(header, (int(left), int(y)))
    y -= S(14)

    # 品牌：真实 logo + 抠出的绿字
    logo = extract_logo()
    brand_txt = extract_brand_text()
    logo_side = int(S(58))
    logo = logo.resize((logo_side, logo_side), Image.Resampling.LANCZOS)
    # 绿字按 logo 高度比例缩放
    bt_h = int(logo_side * 0.95)
    bt_w = int(brand_txt.size[0] * (bt_h / brand_txt.size[1]))
    brand_txt = brand_txt.resize((bt_w, bt_h), Image.Resampling.LANCZOS)
    block_h = max(logo_side, bt_h)
    top = y - block_h
    overlay.alpha_composite(logo, (int(left), int(top + (block_h - logo_side) / 2)))
    overlay.alpha_composite(
        brand_txt,
        (int(left + logo_side + S(6)), int(top + (block_h - bt_h) / 2)),
    )

    # 缩回并合成
    overlay = overlay.resize((W, H), Image.Resampling.LANCZOS)
    result = Image.alpha_composite(base, overlay).convert("RGB")
    result.save(out_path, quality=98, subsampling=0, optimize=True)
    return out_path


if __name__ == "__main__":
    # 预生成左侧品牌资产
    extract_logo().save(ASSET_DIR / "assets_logo.png")
    extract_brand_text().save(ASSET_DIR / "assets_brandtext.png")
    when = datetime.now()
    for out in (OUT, OUT2):
        path = add_watermark(SRC, out, when=when, location="宿州市 ·三里赵东北463米")
        print(path, Image.open(path).size)
