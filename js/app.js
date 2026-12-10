/**
 * 页面交互：选图、字段、预览、导出
 */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);

  // #region agent log
  /** 调试上报：本机 + 局域网 IP（手机同 WiFi 打开本地服务时可到达） */
  function dbg(hypothesisId, location, message, data) {
    const payload = JSON.stringify({
      sessionId: "690e7a",
      runId: "ios-compat",
      hypothesisId,
      location,
      message,
      data: data || {},
      timestamp: Date.now(),
    });
    const headers = {
      "Content-Type": "application/json",
      "X-Debug-Session-Id": "690e7a",
    };
    const hosts = ["127.0.0.1", "192.168.11.122", "192.168.3.8"];
    if (location.hostname && hosts.indexOf(location.hostname) < 0) {
      hosts.push(location.hostname);
    }
    hosts.forEach((host) => {
      fetch(
        "http://" + host + ":7650/ingest/2364d6ee-f344-4c52-ae75-a7bbb7129567",
        { method: "POST", headers, body: payload }
      ).catch(() => {});
    });
  }
  // #endregion

  const fileInput = $("fileInput");
  const dropzone = $("dropzone");
  const previewCanvas = $("previewCanvas");
  const emptyState = $("emptyState");
  const btnExport = $("btnExport");
  const btnClear = $("btnClear");
  const btnCamera = $("btnCamera");
  const btnNow = $("btnNow");
  const cameraVideo = $("cameraVideo");

  /** @type {HTMLImageElement|null} */
  let sourceImage = null;
  let cameraStream = null;

  const WEEKDAYS = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];

  /** 把 Date 填到表单 */
  function fillNow(d = new Date()) {
    const pad = (n) => String(n).padStart(2, "0");
    $("dateInput").value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    $("timeInput").value = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  /** 日期展示文案：2026-12-10 星期四 */
  function formatDateText(dateStr) {
    if (!dateStr) return "";
    const [y, m, day] = dateStr.split("-").map(Number);
    const d = new Date(y, m - 1, day);
    return `${dateStr} ${WEEKDAYS[d.getDay()]}`;
  }

  /** 收集水印参数 */
  function collectOpts() {
    const timeRaw = $("timeInput").value || "12:00";
    return {
      title: $("titleInput").value.trim() || "打卡记录",
      timeText: timeRaw,
      dateText: formatDateText($("dateInput").value),
      location: $("locInput").value.trim(),
      footer: $("footInput").value.trim(),
      brand: $("brandInput").value.trim(),
      showCard: $("showCard").checked,
      showDate: $("showDate").checked,
      showLoc: $("showLoc").checked,
      showFoot: $("showFoot").checked,
      showBrand: $("showBrand").checked,
    };
  }

  /** 刷新预览：先立刻绘制（系统字体），字体就绪后再静默重绘（避免 iOS 卡死） */
  async function refresh() {
    if (!sourceImage) return;
    // #region agent log
    const t0 = Date.now();
    dbg("A", "app.js:refresh", "refresh enter", {
      hasEnsure: !!(window.WM && window.WM.ensureFonts),
      iw: sourceImage.naturalWidth || sourceImage.width,
    });
    // #endregion
    try {
      // 先画一帧，不阻塞选图预览（iOS 上 FontFace 可达数十秒）
      window.WM.render(previewCanvas, sourceImage, collectOpts());
      previewCanvas.classList.add("show");
      emptyState.style.display = "none";
      btnExport.disabled = false;
      btnClear.disabled = false;
      // #region agent log
      dbg("D", "app.js:refresh", "preview render ok", {
        ms: Date.now() - t0,
        cw: previewCanvas.width,
        ch: previewCanvas.height,
        iw: sourceImage.naturalWidth || sourceImage.width,
        ih: sourceImage.naturalHeight || sourceImage.height,
        phase: "immediate",
      });
      // #endregion
      if (window.WM && window.WM.ensureFonts) {
        // #region agent log
        dbg("A", "app.js:refresh", "ensureFonts background start", {});
        // #endregion
        window.WM.ensureFonts().then(() => {
          if (!sourceImage) return;
          window.WM.render(previewCanvas, sourceImage, collectOpts());
          // #region agent log
          dbg("A", "app.js:refresh", "ensureFonts background redraw", {
            ms: Date.now() - t0,
          });
          // #endregion
        });
      }
    } catch (err) {
      // #region agent log
      dbg("D", "app.js:refresh", "preview render threw", {
        ms: Date.now() - t0,
        err: String(err && err.message ? err.message : err),
      });
      // #endregion
      throw err;
    }
  }

  /** 判断是否像图片（手机相册常空 MIME / 无扩展名） */
  function looksLikeImage(file) {
    if (!file || !file.size) return false;
    if (file.type && file.type.startsWith("image/")) return true;
    if (/\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name || "")) return true;
    // 安卓 content 名可能无扩展名：有体积就尝试解码
    if (!file.type) return true;
    return false;
  }

  /** 把大图缩到手机 Canvas 安全尺寸，返回 HTMLImageElement */
  function bitmapToImage(source, maxSide) {
    return new Promise((resolve, reject) => {
      const w0 = source.naturalWidth || source.width;
      const h0 = source.naturalHeight || source.height;
      if (!w0 || !h0) {
        reject(new Error("empty size"));
        return;
      }
      let w = w0;
      let h = h0;
      const m = Math.max(w, h);
      if (m > maxSide) {
        const s = maxSide / m;
        w = Math.round(w * s);
        h = Math.round(h * s);
      }
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const ctx = c.getContext("2d");
      ctx.drawImage(source, 0, 0, w, h);
      const out = new Image();
      out.onload = () => resolve(out);
      out.onerror = () => reject(new Error("encode fail"));
      out.src = c.toDataURL("image/jpeg", 0.92);
    });
  }

  /** 载入图片文件（createImageBitmap 优先，兼容空 MIME） */
  async function loadFile(file) {
    const like = looksLikeImage(file);
    // #region agent log
    dbg("B", "app.js:loadFile", "loadFile enter", {
      name: file && file.name,
      type: file && file.type,
      size: file && file.size,
      like,
    });
    // #endregion
    if (!like) {
      alert("请选择图片文件（相册里的照片即可）");
      return;
    }
    const maxSide = 4096;
    try {
      if (typeof createImageBitmap === "function") {
        const bmp = await createImageBitmap(file);
        const img = await bitmapToImage(bmp, maxSide);
        bmp.close && bmp.close();
        // #region agent log
        dbg("C", "app.js:loadFile", "bitmap path ok", {
          w: img.naturalWidth,
          h: img.naturalHeight,
        });
        // #endregion
        sourceImage = img;
        refresh();
        return;
      }
    } catch (err) {
      // #region agent log
      dbg("C", "app.js:loadFile", "bitmap path fail → objectURL", {
        err: String(err && err.message ? err.message : err),
      });
      // #endregion
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = async () => {
      try {
        const scaled = await bitmapToImage(img, maxSide);
        URL.revokeObjectURL(url);
        // #region agent log
        dbg("C", "app.js:loadFile", "image onload", {
          w: scaled.naturalWidth,
          h: scaled.naturalHeight,
        });
        // #endregion
        sourceImage = scaled;
        refresh();
      } catch (err) {
        URL.revokeObjectURL(url);
        // #region agent log
        dbg("C", "app.js:loadFile", "scale fail", {
          err: String(err && err.message ? err.message : err),
        });
        // #endregion
        alert("图片无法处理，请换一张再试。");
      }
    };
    img.onerror = () => {
      // #region agent log
      dbg("C", "app.js:loadFile", "image onerror", {
        name: file && file.name,
        type: file && file.type,
      });
      // #endregion
      URL.revokeObjectURL(url);
      alert("图片无法读取。若是 HEIC，请先用系统相册转为 JPG 再试。");
    };
    img.src = url;
  }

  /** 导出 JPEG（手机端优先用分享/新开页，避免 download 无效） */
  async function exportImage() {
    if (!sourceImage) return;
    // 导出前尽量等字体（带超时），再画一帧
    // #region agent log
    const tExp = Date.now();
    dbg("E", "app.js:exportImage", "export fonts wait start", {});
    // #endregion
    if (window.WM && window.WM.ensureFonts) {
      await Promise.race([
        window.WM.ensureFonts(),
        new Promise((r) => setTimeout(r, 2500)),
      ]);
    }
    window.WM.render(previewCanvas, sourceImage, collectOpts());
    // #region agent log
    dbg("E", "app.js:exportImage", "export fonts wait done", {
      ms: Date.now() - tExp,
    });
    // #endregion
    const name = `打卡记录_${($("timeInput").value || "now").replace(":", "")}.jpg`;
    const dataUrl = previewCanvas.toDataURL("image/jpeg", 0.95);
    const hasShare = !!(navigator.share && navigator.canShare);
    // #region agent log
    dbg("E", "app.js:exportImage", "export start", {
      hasShare,
      dataUrlLen: dataUrl ? dataUrl.length : 0,
      ua: navigator.userAgent.slice(0, 120),
    });
    // #endregion
    // 能分享就走系统分享（iOS/Android 更稳）
    if (hasShare) {
      previewCanvas.toBlob(async (blob) => {
        if (!blob) {
          // #region agent log
          dbg("E", "app.js:exportImage", "toBlob null → openDataUrl", {});
          // #endregion
          openDataUrl(dataUrl);
          return;
        }
        const file = new File([blob], name, { type: "image/jpeg" });
        try {
          if (navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file], title: name });
            // #region agent log
            dbg("E", "app.js:exportImage", "share ok", { size: blob.size });
            // #endregion
            return;
          }
        } catch (err) {
          // #region agent log
          dbg("E", "app.js:exportImage", "share failed/cancel", {
            err: String(err && err.message ? err.message : err),
          });
          // #endregion
        }
        openDataUrl(dataUrl);
      }, "image/jpeg", 0.95);
      return;
    }
    const a = document.createElement("a");
    a.download = name;
    a.href = dataUrl;
    a.click();
    // #region agent log
    dbg("E", "app.js:exportImage", "anchor download clicked", { name });
    // #endregion
  }

  /** 手机无法下载时新开预览，可长按保存 */
  function openDataUrl(dataUrl) {
    const w = window.open("");
    if (w) {
      w.document.write(
        `<!doctype html><title>长按图片保存</title><p style="font-family:sans-serif;text-align:center">长按图片 → 存储到相册</p><img src="${dataUrl}" style="max-width:100%">`
      );
    } else {
      alert("请允许弹窗，或长按下方预览图保存到相册。");
    }
  }

  /** 停止摄像头 */
  function stopCamera() {
    if (cameraStream) {
      cameraStream.getTracks().forEach((t) => t.stop());
      cameraStream = null;
    }
  }

  /** 现场拍摄：优先系统相机 file+capture，失败再试 getUserMedia */
  function captureCamera() {
    const cameraInput = $("cameraInput");
    // #region agent log
    dbg("A", "app.js:captureCamera", "open system camera input", {
      hasCameraInput: !!cameraInput,
    });
    // #endregion
    if (cameraInput) {
      cameraInput.value = "";
      cameraInput.click();
      return;
    }
    captureCameraStream();
  }

  /** getUserMedia 兜底（桌面或少数浏览器） */
  async function captureCameraStream() {
    try {
      stopCamera();
      cameraStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      cameraVideo.srcObject = cameraStream;
      await cameraVideo.play();
      await new Promise((r) => setTimeout(r, 400));
      const w = cameraVideo.videoWidth;
      const h = cameraVideo.videoHeight;
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      c.getContext("2d").drawImage(cameraVideo, 0, 0);
      stopCamera();
      const img = new Image();
      img.onload = () => {
        sourceImage = img;
        refresh();
      };
      img.src = c.toDataURL("image/jpeg", 0.95);
    } catch (err) {
      // #region agent log
      dbg("A", "app.js:captureCameraStream", "getUserMedia fail", {
        err: String(err && err.message ? err.message : err),
      });
      // #endregion
      alert("无法打开摄像头：请使用 https 或 localhost，并允许相机权限。\n也可改用「选择图片」。");
    }
  }

  // ---- 事件绑定 ----
  // 不再对 hidden input 程序化 click（iOS 常无反应）；由覆盖层原生 file 触发
  const btnPick = $("btnPick");
  // #region agent log
  dbg("A", "app.js:bind", "dom ready check", {
    hasFileInput: !!fileInput,
    hasDropzone: !!dropzone,
    hasBtnPick: !!btnPick,
    accept: fileInput && fileInput.getAttribute("accept"),
    inputClass: fileInput && fileInput.className,
    ua: navigator.userAgent.slice(0, 140),
    touch: "ontouchstart" in window,
    w: window.innerWidth,
    h: window.innerHeight,
  });
  // #endregion
  btnPick.addEventListener("click", (e) => {
    e.preventDefault();
    // #region agent log
    dbg("A", "app.js:btnPick", "btnPick click → fileInput.click", {});
    // #endregion
    fileInput.value = "";
    fileInput.click();
  });
  fileInput.addEventListener("click", () => {
    // #region agent log
    dbg("A", "app.js:fileInput", "fileInput click/tap", {});
    // #endregion
  });
  function onPickedFile(inputEl, tag) {
    const f = inputEl.files && inputEl.files[0];
    // #region agent log
    dbg("C", "app.js:change", tag + " change", {
      hasFile: !!f,
      name: f && f.name,
      type: f && f.type,
      size: f && f.size,
      count: inputEl.files ? inputEl.files.length : 0,
      isiOS: /iPhone|iPad|iPod/i.test(navigator.userAgent || ""),
    });
    // #endregion
    if (f) {
      loadFile(f);
      inputEl.value = "";
    }
  }
  fileInput.addEventListener("change", () => onPickedFile(fileInput, "fileInput"));
  const cameraInput = $("cameraInput");
  if (cameraInput) {
    cameraInput.addEventListener("change", () => onPickedFile(cameraInput, "cameraInput"));
  }

  ["dragenter", "dragover"].forEach((ev) => {
    dropzone.addEventListener(ev, (e) => {
      e.preventDefault();
      dropzone.classList.add("dragover");
    });
  });
  ["dragleave", "drop"].forEach((ev) => {
    dropzone.addEventListener(ev, (e) => {
      e.preventDefault();
      dropzone.classList.remove("dragover");
    });
  });
  dropzone.addEventListener("drop", (e) => {
    const f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) loadFile(f);
  });

  btnNow.addEventListener("click", () => {
    fillNow();
    refresh();
  });
  btnExport.addEventListener("click", exportImage);
  btnCamera.addEventListener("click", captureCamera);
  btnClear.addEventListener("click", () => {
    sourceImage = null;
    previewCanvas.classList.remove("show");
    emptyState.style.display = "";
    btnExport.disabled = true;
    btnClear.disabled = true;
    fileInput.value = "";
    stopCamera();
  });

  // 字段变更即时刷新
  [
    "titleInput",
    "timeInput",
    "dateInput",
    "locInput",
    "footInput",
    "brandInput",
    "showCard",
    "showDate",
    "showLoc",
    "showFoot",
    "showBrand",
  ].forEach((id) => {
    $(id).addEventListener("input", refresh);
    $(id).addEventListener("change", refresh);
  });

  // 默认填当前时间，地点给个示例可改
  fillNow();
  $("locInput").value = "宿州市埇桥区·夹沟农场";

  // 启动即预加载高仿字体，减少首张预览闪回退字形
  if (window.WM && window.WM.ensureFonts) {
    window.WM.ensureFonts();
  }
})();
