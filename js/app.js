/**
 * 页面交互：选图、字段、预览、导出
 */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);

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

  /** 刷新预览：先立刻绘制，字体就绪后再静默重绘（避免 iOS 卡死） */
  function refresh() {
    if (!sourceImage) return;
    window.WM.render(previewCanvas, sourceImage, collectOpts());
    previewCanvas.classList.add("show");
    emptyState.style.display = "none";
    btnExport.disabled = false;
    btnClear.disabled = false;
    if (window.WM && window.WM.ensureFonts) {
      window.WM.ensureFonts().then(() => {
        if (!sourceImage) return;
        window.WM.render(previewCanvas, sourceImage, collectOpts());
      });
    }
  }

  /** 判断是否像图片（手机相册常空 MIME / 无扩展名） */
  function looksLikeImage(file) {
    if (!file || !file.size) return false;
    if (file.type && file.type.startsWith("image/")) return true;
    if (/\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name || "")) return true;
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
    if (!looksLikeImage(file)) {
      alert("请选择图片文件（相册里的照片即可）");
      return;
    }
    const maxSide = 4096;
    try {
      if (typeof createImageBitmap === "function") {
        const bmp = await createImageBitmap(file);
        const img = await bitmapToImage(bmp, maxSide);
        bmp.close && bmp.close();
        sourceImage = img;
        refresh();
        return;
      }
    } catch (err) {
      // 回退 objectURL
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = async () => {
      try {
        const scaled = await bitmapToImage(img, maxSide);
        URL.revokeObjectURL(url);
        sourceImage = scaled;
        refresh();
      } catch (err) {
        URL.revokeObjectURL(url);
        alert("图片无法处理，请换一张再试。");
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      alert("图片无法读取。若是 HEIC，请先用系统相册转为 JPG 再试。");
    };
    img.src = url;
  }

  /** 导出 JPEG（手机端优先用分享/新开页，避免 download 无效） */
  async function exportImage() {
    if (!sourceImage) return;
    // 导出前尽量等字体（带超时），再画一帧
    if (window.WM && window.WM.ensureFonts) {
      await Promise.race([
        window.WM.ensureFonts(),
        new Promise((r) => setTimeout(r, 2500)),
      ]);
    }
    window.WM.render(previewCanvas, sourceImage, collectOpts());
    const name = `打卡记录_${($("timeInput").value || "now").replace(":", "")}.jpg`;
    const dataUrl = previewCanvas.toDataURL("image/jpeg", 0.95);
    const hasShare = !!(navigator.share && navigator.canShare);
    if (hasShare) {
      previewCanvas.toBlob(async (blob) => {
        if (!blob) {
          openDataUrl(dataUrl);
          return;
        }
        const file = new File([blob], name, { type: "image/jpeg" });
        try {
          if (navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file], title: name });
            return;
          }
        } catch (err) {
          // 用户取消或分享失败 → 长按保存
        }
        openDataUrl(dataUrl);
      }, "image/jpeg", 0.95);
      return;
    }
    const a = document.createElement("a");
    a.download = name;
    a.href = dataUrl;
    a.click();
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
      alert("无法打开摄像头：请使用 https 或 localhost，并允许相机权限。\n也可改用「选择图片」。");
    }
  }

  const btnPick = $("btnPick");
  btnPick.addEventListener("click", (e) => {
    e.preventDefault();
    fileInput.value = "";
    fileInput.click();
  });
  function onPickedFile(inputEl) {
    const f = inputEl.files && inputEl.files[0];
    if (f) {
      loadFile(f);
      inputEl.value = "";
    }
  }
  fileInput.addEventListener("change", () => onPickedFile(fileInput));
  const cameraInput = $("cameraInput");
  if (cameraInput) {
    cameraInput.addEventListener("change", () => onPickedFile(cameraInput));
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

  fillNow();
  $("locInput").value = "宿州市埇桥区·夹沟农场";

  // 启动预加载字体（不阻塞界面）
  if (window.WM && window.WM.ensureFonts) {
    window.WM.ensureFonts();
  }
})();
