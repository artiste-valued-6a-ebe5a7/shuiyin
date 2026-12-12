# -*- coding: utf-8 -*-
"""「水印相机 · 打卡记录」样式：对照模板对齐字号、行距、上下间距与左对齐。"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

SRC = Path(
    r"C:\Users\zhanggeyang\.cursor\projects\c-Users-zhanggeyang-Desktop\assets"
    r"\image-820fc8a4-962a-4e04-9ba6-4deec4ae84aa.jpg"
)
OUT = Path(r"C:\Users\zhanggeyang\Desktop\水印文件\成品\夹沟农场_打卡记录水印.jpg")
# 与网页同一套高仿字体；缺文件时回退系统字体
FONT_DIR = Path(__file__).resolve().parent / "web-watermark" / "fonts"
SYS_FONT_DIR = Path(r"C:\Windows\Fonts")
SCALE = 3

# 对照细节取样色
BLUE = (48, 172, 221, 255)  # 打卡记录顶栏
TIME_COLOR = (28, 40, 58, 255)  # 大号时间深蓝黑
WHITE = (255, 255, 255, 255)


def load_font(name: str, px: float) -> ImageFont.FreeTypeFont:
    """按超采样像素加载字体（优先 web-watermark/fonts）。"""
    size = max(1, int(round(px)))
    primary = FONT_DIR / name
    if primary.is_file():
        return ImageFont.truetype(str(primary), size=size)
    return ImageFont.truetype(str(SYS_FONT_DIR / name), size=size)


def measure(draw: ImageDraw.ImageDraw, text: str, f: ImageFont.ImageFont) -> tuple[int, int]:
    """文字宽高。"""
    b = draw.textbbox((0, 0), text, font=f)
    return b[2] - b[0], b[3] - b[1]


def hard_stroke(
    draw: ImageDraw.ImageDraw,
    xy: tuple[float, float],
    text: str,
    f: ImageFont.ImageFont,
    fill: tuple[int, int, int, int],
    stroke: tuple[int, int, int, int] = (0, 0, 0, 130),
    width: int = 2,
) -> None:
    """硬描边，保证浅底可读。"""
    x, y = xy
    w2 = width * width
    for dx in range(-width, width + 1):
        for dy in range(-width, width + 1):
            if dx * dx + dy * dy > w2 or (dx == 0 and dy == 0):
                continue
            draw.text((x + dx, y + dy), text, font=f, fill=stroke)
    draw.text((x, y), text, font=f, fill=fill)


def make_record_card(
    title: str,
    time_text: str,
    f_title: ImageFont.FreeTypeFont,
    f_time: ImageFont.FreeTypeFont,
    scale: int,
    logical_w: float,
) -> Image.Image:
    """蓝顶「打卡记录」+ 白底大号时间卡片（蓝条略扁、时间占比略大）。"""
    probe = Image.new("RGBA", (8, 8))
    pd = ImageDraw.Draw(probe)
    tw, th = measure(pd, title, f_title)
    time_w, time_h = measure(pd, time_text, f_time)

    pad_x = int(logical_w * 0.032)
    title_pad_y = int(logical_w * 0.015)
    time_pad_y = int(logical_w * 0.013)
    inner_w = max(tw, time_w)
    card_w = inner_w + pad_x * 2
    title_h = th + title_pad_y * 2
    time_area_h = time_h + time_pad_y * 2
    card_h = title_h + time_area_h
    radius = int(logical_w * 0.012)

    card = Image.new("RGBA", (card_w, card_h), (0, 0, 0, 0))
    d = ImageDraw.Draw(card)
    d.rounded_rectangle((0, 0, card_w - 1, card_h - 1), radius=radius, fill=WHITE)
    d.rounded_rectangle((0, 0, card_w - 1, title_h + radius), radius=radius, fill=BLUE)
    d.rectangle((0, title_h - 2, card_w - 1, title_h + radius + 2), fill=BLUE)
    d.rounded_rectangle((0, title_h, card_w - 1, card_h - 1), radius=radius, fill=WHITE)
    d.rectangle((0, title_h, card_w - 1, title_h + radius), fill=WHITE)

    d.text(
        ((card_w - tw) / 2, (title_h - th) / 2 - scale * 0.2),
        title,
        font=f_title,
        fill=WHITE,
    )
    d.text(
        ((card_w - time_w) / 2, title_h + (time_area_h - time_h) / 2 - scale * 0.3),
        time_text,
        font=f_time,
        fill=TIME_COLOR,
    )

    shadow = Image.new("RGBA", (card_w + scale * 4, card_h + scale * 4), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.rounded_rectangle(
        (scale * 2, scale * 2, card_w + scale * 2 - 1, card_h + scale * 2 - 1),
        radius=radius,
        fill=(0, 0, 0, 50),
    )
    out = Image.new("RGBA", shadow.size, (0, 0, 0, 0))
    out.alpha_composite(shadow)
    out.alpha_composite(card, (scale, scale))
    return out


def make_zheng_icon(size: int) -> Image.Image:
    """圆形「证」标：外大圈 + 内小圈双环（约 1:0.78）+ 白字。"""
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    stroke = max(1, int(size * 0.065))
    # 外圈
    d.ellipse(
        (stroke // 2, stroke // 2, size - 1 - stroke // 2, size - 1 - stroke // 2),
        outline=(255, 255, 255, 242),
        width=stroke,
    )
    # 内圈：半径约外圈 0.78
    inset = int(size * (1 - 0.78) / 2)
    d.ellipse(
        (inset, inset, size - 1 - inset, size - 1 - inset),
        outline=(255, 255, 255, 242),
        width=stroke,
    )
    f = load_font("noto_sc_semibold.ttf", size * 0.48)
    ch = "证"
    tmp = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
    tw, th = measure(tmp, ch, f)
    d.text(
        ((size - tw) / 2, (size - th) / 2 - size * 0.02),
        ch,
        font=f,
        fill=(255, 255, 255, 242),
    )
    return img


def add_watermark(src: Path, out: Path) -> Path:
    """主流程：间距/字号与 web watermark.js 对齐。"""
    base = Image.open(src).convert("RGBA")
    W, H = base.size
    s = W / 1024.0
    ow, oh = W * SCALE, H * SCALE
    overlay = Image.new("RGBA", (ow, oh), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    def S(v: float) -> float:
        return v * s * SCALE

    def F(name: str, logical: float) -> ImageFont.FreeTypeFont:
        return load_font(name, logical * s * SCALE)

    # 页边 / 间距 / 字号常量（对照红框模板，与 JS 一致）
    left = S(75)
    right = ow - S(65)
    bottom = oh - S(75)  # 整体下移约红框高的 1/4
    gap_card_to_date = S(24)  # 卡到日期间距减半
    gap_date_loc = S(12)
    gap_loc_to_foot = S(18)

    # 时间 Bahnschrift；中文 Noto SC Semibold（与 watermark.js 角色一致）
    f_title = F("noto_sc_semibold.ttf", 25)
    f_time = F("bahnschrift_semi.ttf", 55)
    f_line = F("noto_sc_semibold.ttf", 30)
    f_foot = F("noto_sc_semibold.ttf", 18)
    f_brand = F("noto_sc_semibold.ttf", 24)

    y = bottom
    foot_mid_y = bottom  # 右下角标与证行同高

    foot = "水印相机已确保时间不可篡改"
    _, fh = measure(draw, foot, f_foot)
    icon_size = max(int(fh * 1.1), int(S(18)))
    icon = make_zheng_icon(icon_size)
    row_h = max(fh, icon.size[1])
    y -= row_h
    foot_mid_y = y + row_h / 2
    # 证圈左缘对齐 left
    overlay.alpha_composite(icon, (int(left), int(foot_mid_y - icon.size[1] / 2)))
    hard_stroke(
        draw,
        (left + icon.size[0] + S(8), foot_mid_y - fh / 2),
        foot,
        f_foot,
        (255, 255, 255, 209),
        (0, 0, 0, 115),
        max(1, SCALE),
    )
    y -= gap_loc_to_foot

    # 右下角标：相对证行下移 2/3 + 再 1/2 个身位
    brand = "水印相机"
    bw, bh = measure(draw, brand, f_brand)
    brand_mid_y = min(oh - bh * 0.6, foot_mid_y + bh * (2 / 3 + 1 / 2))
    hard_stroke(
        draw,
        (right - bw, brand_mid_y - bh / 2),
        brand,
        f_brand,
        (255, 255, 255, 184),
        (0, 0, 0, 90),
        max(1, SCALE),
    )

    loc = "宿州市埇桥区·夹沟农场"
    date = "2026-12-10 星期四"
    lines = (loc, date)
    line_h = S(22) * 1.15
    for i, text in enumerate(lines):
        y -= line_h
        hard_stroke(
            draw,
            (left, y),
            text,
            f_line,
            (255, 255, 255, 230),
            (0, 0, 0, 128),
            max(2, SCALE),
        )
        if i < len(lines) - 1:
            y -= gap_date_loc

    y -= gap_card_to_date
    card = make_record_card("打卡记录", "16:05", f_title, f_time, SCALE, S(1024))
    y -= card.size[1]
    overlay.alpha_composite(card, (int(left), int(y)))

    overlay = overlay.resize((W, H), Image.Resampling.LANCZOS)
    result = Image.alpha_composite(base, overlay).convert("RGB")
    result.save(out, quality=98, subsampling=0, optimize=True)
    return out


if __name__ == "__main__":
    path = add_watermark(SRC, OUT)
    print(path)
    print(Image.open(path).size)
