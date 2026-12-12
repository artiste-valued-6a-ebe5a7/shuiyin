/**
 * 打卡记录水印绘制：对照模板对齐字号、行距、间距与高仿字体
 */
(function (global) {
  "use strict";

  const BLUE = "#30acdd";
  const TIME_COLOR = "#1c283a";

  // 高仿字族（FontFace 成功后优先；失败回退系统字体）
  const FONT_TIME = '"WM Bahnschrift","Bahnschrift","Arial Black",Arial,sans-serif';
  const FONT_CJK =
    '"WM CJK Semi","PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif';

  let fontsPromise = null;
  let fontsReady = false;

  /** 解析 fonts/ 相对页面的 URL（单文件 zip 同级 fonts/ 亦可） */
  function fontUrl(file) {
    try {
      return new URL("fonts/" + file, document.baseURI).href;
    } catch (e) {
      return "fonts/" + file;
    }
  }

  /** 注册并加载高仿字体；单字体超时跳过，避免 iOS 长时间卡住 */
  function ensureFonts() {
    if (fontsReady) return Promise.resolve(true);
    if (fontsPromise) return fontsPromise;
    fontsPromise = (async () => {
      if (typeof FontFace === "undefined" || !document.fonts) {
        fontsReady = true;
        return false;
      }
      const specs = [
        { family: "WM Bahnschrift", file: "bahnschrift_semi.ttf", weight: "600" },
        { family: "WM CJK Semi", file: "noto_sc_semibold.ttf", weight: "600" },
      ];
      for (const spec of specs) {
        try {
          const face = new FontFace(spec.family, `url(${fontUrl(spec.file)})`, {
            weight: spec.weight,
            style: "normal",
          });
          const loaded = await Promise.race([
            face.load().then(() => "ok"),
            new Promise((r) => setTimeout(() => r("timeout"), 3000)),
          ]);
          if (loaded === "ok") {
            document.fonts.add(face);
          }
        } catch (e) {
          // 无字体文件或加载失败时静默回退
        }
      }
      try {
        await document.fonts.ready;
      } catch (e) {
        /* ignore */
      }
      fontsReady = true;
      return true;
    })();
    return fontsPromise;
  }

  /** 圆角矩形路径 */
  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  /** 白字硬描边，保证浅底可读 */
  function strokeText(ctx, text, x, y, fill, stroke, width) {
    ctx.lineJoin = "round";
    ctx.miterLimit = 2;
    if (width > 0) {
      ctx.lineWidth = width;
      ctx.strokeStyle = stroke;
      ctx.strokeText(text, x, y);
    }
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
  }

  /** 限制数值到区间 */
  function clamp(n, lo, hi) {
    return Math.min(hi, Math.max(lo, n));
  }

  /** 按明暗系数缩放 rgba 的 alpha（仅文字层用） */
  function rgbaBright(r, g, b, a, bright) {
    return `rgba(${r},${g},${b},${clamp(a * bright, 0, 1)})`;
  }

  /** 画「证」圆形图标：外大圈 + 内小圈双环 + 白字；bright 控制可见度 */
  function drawZheng(ctx, cx, cy, size, bright) {
    const b = bright == null ? 1 : bright;
    const rOuter = size / 2;
    const rInner = rOuter * 0.78;
    const stroke = Math.max(1.0, size * 0.065);
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.4)";
    ctx.shadowBlur = size * 0.1;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = size * 0.03;
    ctx.strokeStyle = rgbaBright(255, 255, 255, 0.95, b);
    ctx.lineWidth = stroke;
    ctx.beginPath();
    ctx.arc(cx, cy, rOuter - stroke / 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, rInner, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = size * 0.08;
    ctx.fillStyle = rgbaBright(255, 255, 255, 0.95, b);
    ctx.font = `600 ${Math.round(size * 0.48)}px ${FONT_CJK}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("证", cx, cy + size * 0.02);
    ctx.restore();
  }

  /** 画打卡记录卡片（蓝条/时间区按模板比例） */
  function drawCard(ctx, left, top, logicalW, title, timeText) {
    const padX = logicalW * 0.032;
    const titlePadY = logicalW * 0.015;
    const timePadY = logicalW * 0.013;
    const radius = logicalW * 0.012;
    const titleFont = Math.round(logicalW * 0.025);
    const timeFont = Math.round(logicalW * 0.055);

    ctx.save();
    ctx.font = `600 ${titleFont}px ${FONT_CJK}`;
    const tw = ctx.measureText(title).width;
    const th = logicalW * 0.036;
    ctx.font = `600 ${timeFont}px ${FONT_TIME}`;
    const timeW = ctx.measureText(timeText).width;
    const timeH = logicalW * 0.059;

    const cardW = Math.max(tw, timeW) + padX * 2;
    const titleH = th + titlePadY * 2;
    const timeAreaH = timeH + timePadY * 2;
    const cardH = titleH + timeAreaH;

    ctx.shadowColor = "rgba(0,0,0,0.18)";
    ctx.shadowBlur = logicalW * 0.008;
    ctx.shadowOffsetY = logicalW * 0.003;
    roundRect(ctx, left, top, cardW, cardH, radius);
    ctx.fillStyle = "#fff";
    ctx.fill();
    ctx.shadowColor = "transparent";

    ctx.save();
    roundRect(ctx, left, top, cardW, cardH, radius);
    ctx.clip();
    ctx.fillStyle = BLUE;
    ctx.fillRect(left, top, cardW, titleH + 2);
    ctx.fillStyle = "#fff";
    ctx.fillRect(left, top + titleH, cardW, timeAreaH + radius);
    ctx.restore();

    ctx.fillStyle = "#fff";
    ctx.font = `600 ${titleFont}px ${FONT_CJK}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(title, left + cardW / 2, top + titleH / 2);

    ctx.fillStyle = TIME_COLOR;
    ctx.font = `600 ${timeFont}px ${FONT_TIME}`;
    ctx.fillText(timeText, left + cardW / 2, top + titleH + timeAreaH / 2);
    ctx.restore();

    return cardH;
  }

  /** 预估卡片高度（与 drawCard 参数一致） */
  function measureCardH(logicalW) {
    const titlePadY = logicalW * 0.015;
    const timePadY = logicalW * 0.013;
    const th = logicalW * 0.036;
    const timeH = logicalW * 0.059;
    return th + titlePadY * 2 + timeH + timePadY * 2;
  }

  /**
   * 在 canvas 上绘制原图 + 水印
   * 左侧（卡片/日期/地点/脚注）与右侧角标各自 scale / offset / brightness
   * @param {HTMLCanvasElement} canvas
   * @param {CanvasImageSource} image
   * @param {object} opts
   */
  function render(canvas, image, opts) {
    opts = opts || {};
    const W = image.naturalWidth || image.width;
    const H = image.naturalHeight || image.height;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(image, 0, 0, W, H);

    // 兼容旧版整组字段：缺 left* 时回退到 scale / offset* / brightness
    const legacyScale = Number(opts.scale) || 1;
    const legacyBright = Number(opts.brightness) || 1;
    const legacyOx = Number(opts.offsetX) || 0;
    const legacyOy = Number(opts.offsetY) || 0;

    const leftScale = clamp(Number(opts.leftScale) || legacyScale, 0.7, 1.5);
    const leftBright = clamp(Number(opts.leftBrightness) || legacyBright, 0.45, 1);
    const leftOffX = clamp(
      opts.leftOffsetX != null ? Number(opts.leftOffsetX) : legacyOx,
      -120,
      120
    );
    const leftOffY = clamp(
      opts.leftOffsetY != null ? Number(opts.leftOffsetY) : legacyOy,
      -120,
      120
    );

    const rightScale = clamp(Number(opts.rightScale) || 1, 0.7, 1.5);
    const rightBright = clamp(Number(opts.rightBrightness) || 1, 0.45, 1);
    const rightOffX = clamp(Number(opts.rightOffsetX) || 0, -120, 120);
    const rightOffY = clamp(Number(opts.rightOffsetY) || 0, -120, 120);

    const s = W / 1024;
    // 左侧锚点与字号
    const left = 75 * s + leftOffX * s;
    const bottom = H - 75 * s + leftOffY * s;
    const logicalW = 1024 * s * leftScale;
    const gapCardToDate = 24 * s * leftScale;
    const gapDateLoc = 12 * s * leftScale;
    const gapLocToFoot = 18 * s * leftScale;
    const footFont = 18 * s * leftScale;
    const dateFont = 30 * s * leftScale;

    // 右侧角标独立锚点（不跟左侧脚注 Y）
    const right = W - 65 * s + rightOffX * s;
    const brandFont = 24 * s * rightScale;
    const brandBaseY = H - 75 * s + rightOffY * s;

    const title = opts.title || "打卡记录";
    const timeText = opts.timeText || "12:00";
    const cardH = measureCardH(logicalW);

    let y = bottom;

    if (opts.showFoot !== false && opts.footer) {
      const fontPx = Math.round(footFont);
      ctx.font = `500 ${fontPx}px ${FONT_CJK}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      const metrics = ctx.measureText(opts.footer);
      const textH =
        (metrics.actualBoundingBoxAscent || fontPx * 0.8) +
        (metrics.actualBoundingBoxDescent || fontPx * 0.2);
      const icon = Math.max(textH * 1.1, 18 * s * leftScale);
      const rowH = Math.max(icon, textH);
      y -= rowH;
      const footMidY = y + rowH / 2;
      drawZheng(ctx, left + icon / 2, footMidY, icon, leftBright);
      strokeText(
        ctx,
        opts.footer,
        left + icon + 8 * s * leftScale,
        footMidY,
        rgbaBright(255, 255, 255, 0.82, leftBright),
        rgbaBright(0, 0, 0, 0.45, leftBright),
        Math.max(1, 1.4 * s * leftScale)
      );
      y -= gapLocToFoot;
    }

    // 右侧角标：相对自身底边基准，略下移半个字高
    if (opts.showBrand !== false && opts.brand) {
      ctx.font = `500 ${Math.round(brandFont)}px ${FONT_CJK}`;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      const brandY = Math.min(H - brandFont * 0.6, brandBaseY + brandFont * 0.35);
      strokeText(
        ctx,
        opts.brand,
        right,
        brandY,
        rgbaBright(255, 255, 255, 0.72, rightBright),
        rgbaBright(0, 0, 0, 0.35, rightBright),
        Math.max(1, 1.5 * s * rightScale)
      );
    }

    const lines = [];
    if (opts.showLoc !== false && opts.location) lines.push(opts.location);
    if (opts.showDate !== false && opts.dateText) lines.push(opts.dateText);
    ctx.font = `600 ${Math.round(dateFont)}px ${FONT_CJK}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    const lineH = dateFont * 1.15;
    for (let i = 0; i < lines.length; i++) {
      y -= lineH;
      strokeText(
        ctx,
        lines[i],
        left,
        y,
        rgbaBright(255, 255, 255, 0.9, leftBright),
        rgbaBright(0, 0, 0, 0.5, leftBright),
        Math.max(2, 2.0 * s * leftScale)
      );
      if (i < lines.length - 1) {
        y -= gapDateLoc;
      }
    }

    // 卡片保持不透明，只随左侧 scale / 偏移
    if (opts.showCard !== false) {
      y -= gapCardToDate + cardH;
      drawCard(ctx, left, y, logicalW, title, timeText);
    }
  }

  global.WM = { render, ensureFonts };
})(window);
