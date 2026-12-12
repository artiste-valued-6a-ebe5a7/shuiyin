# -*- coding: utf-8 -*-
"""把网页内联成单个 HTML，并打 zip（含 fonts/），方便微信发送。"""

from pathlib import Path
import zipfile

root = Path(__file__).resolve().parent
html = (root / "index.html").read_text(encoding="utf-8")
css = (root / "css" / "style.css").read_text(encoding="utf-8")
wm = (root / "js" / "watermark.js").read_text(encoding="utf-8")
app = (root / "js" / "app.js").read_text(encoding="utf-8")

# 内联样式与脚本
html = html.replace(
    '<link rel="stylesheet" href="css/style.css" />',
    "<style>\n" + css + "\n</style>",
)
html = html.replace(
    '<script src="js/watermark.js"></script>\n  <script src="js/app.js"></script>',
    "<script>\n" + wm + "\n</script>\n<script>\n" + app + "\n</script>",
)

# 顶部加使用说明（发给别人时看得见）
tip = """
  <div style="margin:0;padding:10px 14px;background:#fff3cd;color:#664d03;font:13px/1.5 sans-serif;border-bottom:1px solid #ffe69c;">
    请用 <b>Chrome / Edge / Safari</b> 打开本文件。不要用微信里直接点开（会没样式）。
    可先保存到手机「文件」，再选浏览器打开。高仿字体在同目录 <b>fonts/</b>（解压 zip 后保留）。
  </div>
"""
html = html.replace("<body>", "<body>" + tip, 1)

out_dir = root.parent / "成品"
out_html = out_dir / "打卡记录水印_单文件版.html"
out_html.write_text(html, encoding="utf-8")

# zip：HTML + fonts/（与 HTML 同级，FontFace 相对路径 fonts/xxx 可加载）
out_zip = out_dir / "打卡记录水印_发给别人.zip"
font_dir = root / "fonts"
font_files = [
    "bahnschrift_semi.ttf",
    "noto_sc_semibold.ttf",
]
with zipfile.ZipFile(out_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
    zf.write(out_html, arcname="打卡记录水印.html")
    for name in font_files:
        src = font_dir / name
        if src.is_file():
            zf.write(src, arcname=f"fonts/{name}")

print(out_html)
print(out_zip)
print("html_bytes", out_html.stat().st_size, "zip_bytes", out_zip.stat().st_size)
