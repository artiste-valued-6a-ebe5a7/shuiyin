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

  /** 刷新预览 */
  function refresh() {
    if (!sourceImage) return;
    window.WM.render(previewCanvas, sourceImage, collectOpts());
    previewCanvas.classList.add("show");
    emptyState.style.display = "none";
    btnExport.disabled = false;
    btnClear.disabled = false;
  }

  /** 载入图片文件 */
  function loadFile(file) {
    if (!file || !file.type.startsWith("image/")) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      sourceImage = img;
      URL.revokeObjectURL(url);
      refresh();
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  }

  /** 导出 JPEG */
  function exportImage() {
    if (!sourceImage) return;
    // 导出前再画一次，保证最新字段
    refresh();
    const a = document.createElement("a");
    a.download = `打卡记录_${($("timeInput").value || "now").replace(":", "")}.jpg`;
    a.href = previewCanvas.toDataURL("image/jpeg", 0.95);
    a.click();
  }

  /** 停止摄像头 */
  function stopCamera() {
    if (cameraStream) {
      cameraStream.getTracks().forEach((t) => t.stop());
      cameraStream = null;
    }
  }

  /** 现场拍摄一帧 */
  async function captureCamera() {
    try {
      stopCamera();
      cameraStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      cameraVideo.srcObject = cameraStream;
      await cameraVideo.play();
      // 稍等自动曝光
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
      console.error(err);
    }
  }

  // ---- 事件绑定 ----
  dropzone.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => {
    const f = fileInput.files && fileInput.files[0];
    if (f) loadFile(f);
  });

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
})();
