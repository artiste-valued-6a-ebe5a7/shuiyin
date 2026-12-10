/**
 * 打卡记录水印绘制：蓝顶卡片 + 日期地点 + 证标脚注 + 右下角标
 */
(function (global) {
  "use strict";

  const BLUE = "#30acdd";
  const TIME_COLOR = "#1c283a";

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

  /** 画「证」圆形图标 */
  function drawZheng(ctx, cx, cy, size) {
    const r = size / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.78, 0, Math.PI * 2);
    ctx.strokeStyle = BLUE;
    ctx.lineWidth = Math.max(1.5, size * 0.08);
    ctx.stroke();
    ctx.fillStyle = BLUE;
    ctx.font = `bold ${Math.round(size * 0.52)}px "Microsoft YaHei","PingFang SC",sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("证", cx, cy + size * 0.02);
    ctx.restore();
  }

  /** 画打卡记录卡片 */
  function drawCard(ctx, left, top, logicalW, title, timeText) {
    const padX = logicalW * 0.028;
    const titlePadY = logicalW * 0.012;
    const timePadY = logicalW * 0.016;
    const radius = logicalW * 0.012;

    ctx.save();
    ctx.font = `bold ${Math.round(logicalW * 0.022)}px "Microsoft YaHei","PingFang SC",sans-serif`;
    const tw = ctx.measureText(title).width;
    const th = logicalW * 0.028;
    ctx.font = `bold ${Math.round(logicalW * 0.062)}px Arial, Helvetica, sans-serif`;
    const timeW = ctx.measureText(timeText).width;
    const timeH = logicalW * 0.072;

    const cardW = Math.max(tw, timeW) + padX * 2;
    const titleH = th + titlePadY * 2;
    const timeAreaH = timeH + timePadY * 2;
    const cardH = titleH + timeAreaH;

    // 轻阴影
    ctx.shadowColor = "rgba(0,0,0,0.18)";
    ctx.shadowBlur = logicalW * 0.008;
    ctx.shadowOffsetY = logicalW * 0.003;
    roundRect(ctx, left, top, cardW, cardH, radius);
    ctx.fillStyle = "#fff";
    ctx.fill();
    ctx.shadowColor = "transparent";

    // 蓝顶 + 白下半（裁剪保证圆角）
    ctx.save();
    roundRect(ctx, left, top, cardW, cardH, radius);
    ctx.clip();
    ctx.fillStyle = BLUE;
    ctx.fillRect(left, top, cardW, titleH + 2);
    ctx.fillStyle = "#fff";
    ctx.fillRect(left, top + titleH, cardW, timeAreaH + radius);
    ctx.restore();

    ctx.fillStyle = "#fff";
    ctx.font = `bold ${Math.round(logicalW * 0.022)}px "Microsoft YaHei","PingFang SC",sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(title, left + cardW / 2, top + titleH / 2);

    ctx.fillStyle = TIME_COLOR;
    ctx.font = `bold ${Math.round(logicalW * 0.062)}px Arial, Helvetica, sans-serif`;
    ctx.fillText(timeText, left + cardW / 2, top + titleH + timeAreaH / 2);
    ctx.restore();

    return cardH;
  }

  /**
   * 在 canvas 上绘制原图 + 水印
   * @param {HTMLCanvasElement} canvas
   * @param {CanvasImageSource} image
   * @param {object} opts
   */
  function render(canvas, image, opts) {
    const W = image.naturalWidth || image.width;
    const H = image.naturalHeight || image.height;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(image, 0, 0, W, H);

    const s = W / 1024;
    const left = 28 * s;
    const right = W - 28 * s;
    const bottom = H - 32 * s;
    const logicalW = 1024 * s;
    const title = opts.title || "打卡记录";
    const timeText = opts.timeText || "12:00";

    // 预测量卡片高度
    ctx.font = `bold ${Math.round(logicalW * 0.022)}px "Microsoft YaHei","PingFang SC",sans-serif`;
    const tw = ctx.measureText(title).width;
    const th = logicalW * 0.028;
    ctx.font = `bold ${Math.round(logicalW * 0.062)}px Arial, Helvetica, sans-serif`;
    const timeW = ctx.measureText(timeText).width;
    const timeH = logicalW * 0.072;
    const padX = logicalW * 0.028;
    const titlePadY = logicalW * 0.012;
    const timePadY = logicalW * 0.016;
    const cardH = th + titlePadY * 2 + timeH + timePadY * 2;
    void tw;
    void timeW;
    void padX;

    let y = bottom;

    // 右下角标
    if (opts.showBrand !== false && opts.brand) {
      ctx.font = `${Math.round(28 * s)}px "Microsoft YaHei","PingFang SC",sans-serif`;
      ctx.textAlign = "right";
      ctx.textBaseline = "alphabetic";
      strokeText(ctx, opts.brand, right, bottom, "rgba(255,255,255,0.78)", "rgba(0,0,0,0.35)", Math.max(1, 2 * s));
    }

    // 证 + 脚注
    if (opts.showFoot !== false && opts.footer) {
      ctx.font = `${Math.round(16 * s)}px "Microsoft YaHei","PingFang SC",sans-serif`;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      const fh = 16 * s * 1.25;
      const icon = Math.max(fh * 1.1, 20 * s);
      y -= Math.max(fh, icon);
      drawZheng(ctx, left + icon / 2, y + Math.max(fh, icon) / 2, icon);
      strokeText(
        ctx,
        opts.footer,
        left + icon + 6 * s,
        y + (Math.max(fh, icon) - fh) / 2,
        "rgba(255,255,255,0.84)",
        "rgba(0,0,0,0.45)",
        Math.max(1, 1.5 * s)
      );
      y -= 12 * s;
    }

    // 地点 / 日期（自下而上）
    const lines = [];
    if (opts.showLoc !== false && opts.location) lines.push(opts.location);
    if (opts.showDate !== false && opts.dateText) lines.push(opts.dateText);
    ctx.font = `bold ${Math.round(22 * s)}px "Microsoft YaHei","PingFang SC",sans-serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    const lineH = 22 * s * 1.25;
    for (const text of lines) {
      y -= lineH;
      strokeText(ctx, text, left, y, "rgba(255,255,255,0.98)", "rgba(0,0,0,0.55)", Math.max(2, 2.2 * s));
      y -= 8 * s;
    }

    // 打卡卡片
    if (opts.showCard !== false) {
      y -= 6 * s + cardH;
      drawCard(ctx, left, y, logicalW, title, timeText);
    }
  }

  global.WM = { render };
})(window);
