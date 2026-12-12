/**
 * 页面交互：选图、字段、预览、导出
 */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);

  const STORAGE_KEY = "wm-checkin-prefs"; // 记住地点等常用填写
  const fileInput = $("fileInput");
  const dropzone = $("dropzone");
  const previewCanvas = $("previewCanvas");
  const emptyState = $("emptyState");
  const previewTip = $("previewTip");
  const btnExport = $("btnExport");
  const btnClear = $("btnClear");
  const btnCamera = $("btnCamera");
  const btnNow = $("btnNow");
  const btnLocate = $("btnLocate");
  const cameraVideo = $("cameraVideo");
  const toastEl = $("toast");

  /** @type {HTMLImageElement|null} */
  let sourceImage = null;
  let cameraStream = null;
  let toastTimer = null;
  let locating = false; // 防止连点定位
  /** @type {string[]} */
  let locHistory = []; // 地点快捷历史，最多 5 条
  const LOC_HISTORY_MAX = 5;
  const locateLabel = btnLocate ? btnLocate.textContent : "定位";

  const WEEKDAYS = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];

  /** 空闲时导出按钮文案：支持系统分享则写「保存/分享」 */
  function idleExportLabel() {
    if (navigator.share && typeof navigator.canShare === "function") {
      return "保存 / 分享带水印图";
    }
    return "导出带水印图片";
  }

  /** 有图后压缩导入区；无图恢复 */
  function setHasImageUI(has) {
    if (dropzone) dropzone.classList.toggle("has-image", !!has);
    const title = $("dropTitle");
    const hint = $("dropHint");
    if (title) title.textContent = has ? "点击更换图片" : "点击选择图片";
    if (hint) {
      hint.textContent = has ? "" : "手机可从相册选择 · JPG / PNG / 照片";
    }
    if (btnPick) btnPick.classList.toggle("has-image-hide", !!has);
  }

  /** 轻提示：几秒后自动消失 */
  function showToast(msg, ms) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, ms || 2800);
  }

  /** 从本地恢复上次填写（日期时间仍用当前） */
  function loadPrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (e) {
      return null;
    }
  }

  /** 渲染地点历史 chip */
  function renderLocChips() {
    const box = $("locChips");
    if (!box) return;
    box.innerHTML = "";
    if (!locHistory.length) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    locHistory.forEach((text) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "loc-chip";
      btn.textContent = text;
      btn.title = text;
      btn.addEventListener("click", () => {
        $("locInput").value = text;
        rememberLocation(text);
        if (sourceImage) refresh();
        else savePrefs();
        showToast("已填入常用地点");
      });
      box.appendChild(btn);
    });
  }

  /** 把地点记入历史（去重、最新在前） */
  function rememberLocation(raw) {
    const text = String(raw || "").trim();
    if (!text || text.length < 2) return;
    // 纯经纬度不太适合当「常用地点」chip，跳过
    if (/^-?\d+(\.\d+)?,\s*-?\d+(\.\d+)?$/.test(text)) return;
    locHistory = [text].concat(locHistory.filter((x) => x !== text)).slice(0, LOC_HISTORY_MAX);
    renderLocChips();
  }

  /** 把可复用字段写入本地（含左右水印样式与地点历史） */
  function savePrefs() {
    const data = {
      title: $("titleInput").value,
      location: $("locInput").value,
      footer: $("footInput").value,
      brand: $("brandInput").value,
      showCard: $("showCard").checked,
      showDate: $("showDate").checked,
      showLoc: $("showLoc").checked,
      showFoot: $("showFoot").checked,
      showBrand: $("showBrand").checked,
      leftScale: Number($("leftScaleInput").value) || 100,
      leftOffsetX: Number($("leftOffsetXInput").value) || 0,
      leftOffsetY: Number($("leftOffsetYInput").value) || 0,
      leftBrightness: Number($("leftBrightInput").value) || 100,
      rightScale: Number($("rightScaleInput").value) || 100,
      rightOffsetX: Number($("rightOffsetXInput").value) || 0,
      rightOffsetY: Number($("rightOffsetYInput").value) || 0,
      rightBrightness: Number($("rightBrightInput").value) || 100,
      locHistory: locHistory.slice(),
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
      // 隐私模式等写失败时忽略
    }
  }

  /** 明暗旁显文案 */
  function brightLabel(pct) {
    const b = Number(pct) || 100;
    return b >= 90 ? "亮" : b <= 55 ? "暗" : `${b}%`;
  }

  /** 同步左右滑块旁的数值文案 */
  function syncStyleLabels() {
    const setPct = (valId, inputId) => {
      const el = $(valId);
      if (el) el.textContent = `${$(inputId).value}%`;
    };
    const setNum = (valId, inputId) => {
      const el = $(valId);
      if (el) el.textContent = String($(inputId).value);
    };
    setPct("leftScaleVal", "leftScaleInput");
    setNum("leftOffsetXVal", "leftOffsetXInput");
    setNum("leftOffsetYVal", "leftOffsetYInput");
    const lb = $("leftBrightVal");
    if (lb) lb.textContent = brightLabel($("leftBrightInput").value);
    setPct("rightScaleVal", "rightScaleInput");
    setNum("rightOffsetXVal", "rightOffsetXInput");
    setNum("rightOffsetYVal", "rightOffsetYInput");
    const rb = $("rightBrightVal");
    if (rb) rb.textContent = brightLabel($("rightBrightInput").value);
  }

  /** 样式滑块改动：刷新文案 + 预览 */
  function onStyleChange() {
    syncStyleLabels();
    if (sourceImage) refresh();
    else savePrefs();
  }

  /** 重置某一侧样式为默认 */
  function resetSideStyle(side) {
    if (side === "left") {
      $("leftScaleInput").value = "100";
      $("leftOffsetXInput").value = "0";
      $("leftOffsetYInput").value = "0";
      $("leftBrightInput").value = "100";
      showToast("已重置左侧水印");
    } else {
      $("rightScaleInput").value = "100";
      $("rightOffsetXInput").value = "0";
      $("rightOffsetYInput").value = "0";
      $("rightBrightInput").value = "100";
      showToast("已重置右侧角标");
    }
    syncStyleLabels();
    if (sourceImage) refresh();
    else savePrefs();
  }

  /** 平移微调：side=left|right，axis=x|y，步进 8 */
  function nudgeOffset(side, axis, delta) {
    const id =
      side === "left"
        ? axis === "x"
          ? "leftOffsetXInput"
          : "leftOffsetYInput"
        : axis === "x"
          ? "rightOffsetXInput"
          : "rightOffsetYInput";
    const el = $(id);
    const min = Number(el.min);
    const max = Number(el.max);
    let v = Number(el.value) + delta;
    if (v < min) v = min;
    if (v > max) v = max;
    el.value = String(v);
    onStyleChange();
  }

  /** 应用已存偏好；旧版整组样式迁移到左侧 */
  function applyPrefs() {
    const p = loadPrefs();
    if (!p) {
      $("locInput").value = "宿州市埇桥区·夹沟农场";
      locHistory = ["宿州市埇桥区·夹沟农场"];
      syncStyleLabels();
      renderLocChips();
      return;
    }
    if (typeof p.title === "string") $("titleInput").value = p.title;
    if (typeof p.location === "string") $("locInput").value = p.location;
    if (typeof p.footer === "string") $("footInput").value = p.footer;
    if (typeof p.brand === "string") $("brandInput").value = p.brand;
    if (typeof p.showCard === "boolean") $("showCard").checked = p.showCard;
    if (typeof p.showDate === "boolean") $("showDate").checked = p.showDate;
    if (typeof p.showLoc === "boolean") $("showLoc").checked = p.showLoc;
    if (typeof p.showFoot === "boolean") $("showFoot").checked = p.showFoot;
    if (typeof p.showBrand === "boolean") $("showBrand").checked = p.showBrand;
    if (Array.isArray(p.locHistory)) {
      locHistory = p.locHistory
        .filter((x) => typeof x === "string" && x.trim())
        .map((x) => x.trim())
        .slice(0, LOC_HISTORY_MAX);
    } else if (typeof p.location === "string" && p.location.trim()) {
      locHistory = [p.location.trim()];
    }

    // 新字段优先；否则把旧 scale/offset/brightness 迁到左侧
    const leftScale =
      typeof p.leftScale === "number"
        ? p.leftScale
        : typeof p.scale === "number"
          ? p.scale
          : 100;
    const leftOx =
      typeof p.leftOffsetX === "number"
        ? p.leftOffsetX
        : typeof p.offsetX === "number"
          ? p.offsetX
          : 0;
    const leftOy =
      typeof p.leftOffsetY === "number"
        ? p.leftOffsetY
        : typeof p.offsetY === "number"
          ? p.offsetY
          : 0;
    const leftBr =
      typeof p.leftBrightness === "number"
        ? p.leftBrightness
        : typeof p.brightness === "number"
          ? p.brightness
          : 100;
    $("leftScaleInput").value = String(leftScale);
    $("leftOffsetXInput").value = String(leftOx);
    $("leftOffsetYInput").value = String(leftOy);
    $("leftBrightInput").value = String(leftBr);

    $("rightScaleInput").value = String(
      typeof p.rightScale === "number" ? p.rightScale : 100
    );
    $("rightOffsetXInput").value = String(
      typeof p.rightOffsetX === "number" ? p.rightOffsetX : 0
    );
    $("rightOffsetYInput").value = String(
      typeof p.rightOffsetY === "number" ? p.rightOffsetY : 0
    );
    $("rightBrightInput").value = String(
      typeof p.rightBrightness === "number" ? p.rightBrightness : 100
    );
    syncStyleLabels();
    renderLocChips();
  }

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

  /** 识别运行环境，便于 iOS / 安卓差异化提示 */
  function detectEnv() {
    const ua = navigator.userAgent || "";
    const isIOS = /iPad|iPhone|iPod/i.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const isAndroid = /Android/i.test(ua);
    const isWeChat = /MicroMessenger/i.test(ua);
    const isSecure = window.isSecureContext === true ||
      location.protocol === "https:" ||
      location.hostname === "localhost" ||
      location.hostname === "127.0.0.1";
    return { isIOS, isAndroid, isWeChat, isSecure, ua };
  }

  /** 去重后用「·」拼地点，贴近现有水印文案风格 */
  function joinLocParts(parts) {
    const out = [];
    for (let i = 0; i < parts.length; i++) {
      const t = String(parts[i] || "").trim();
      if (!t) continue;
      if (out.some((x) => x === t || x.includes(t) || t.includes(x))) continue;
      out.push(t);
    }
    return out.join("·");
  }

  /** 带超时的 fetch，避免手机弱网一直转圈（旧版 iOS 无 AbortSignal.timeout） */
  function fetchWithTimeout(url, opts, ms) {
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = setTimeout(() => {
      if (ctrl) ctrl.abort();
    }, ms || 8000);
    const init = Object.assign({}, opts || {});
    if (ctrl) init.signal = ctrl.signal;
    return fetch(url, init).finally(() => clearTimeout(timer));
  }

  /** BigDataCloud 反查（浏览器可直接调，无需 key） */
  async function reverseBigData(lat, lon) {
    const url =
      "https://api.bigdatacloud.net/data/reverse-geocode-client" +
      `?latitude=${lat}&longitude=${lon}&localityLanguage=zh`;
    const res = await fetchWithTimeout(url, {}, 8000);
    if (!res.ok) throw new Error("bigdata http");
    const data = await res.json();
    const admin = (data.localityInfo && data.localityInfo.administrative) || [];
    // 行政层级从粗到细取若干名
    const byOrder = admin
      .slice()
      .sort((a, b) => (a.adminLevel || 0) - (b.adminLevel || 0))
      .map((a) => a.name)
      .filter(Boolean);
    const text = joinLocParts([
      data.principalSubdivision,
      data.city,
      data.locality,
      ...byOrder.slice(-3),
    ]);
    return text || "";
  }

  /** Nominatim 反查兜底（中文优先；手机端少用自定义头，兼容性更好） */
  async function reverseNominatim(lat, lon) {
    const url =
      "https://nominatim.openstreetmap.org/reverse" +
      `?format=jsonv2&lat=${lat}&lon=${lon}&zoom=16&addressdetails=1&accept-language=zh-CN`;
    const res = await fetchWithTimeout(url, {}, 8000);
    if (!res.ok) throw new Error("nominatim http");
    const data = await res.json();
    const a = data.address || {};
    return joinLocParts([
      a.state,
      a.city || a.town || a.county,
      a.suburb || a.district || a.village || a.hamlet,
      a.road || a.neighbourhood,
    ]);
  }

  /** 经纬度 → 可读地址；失败则返回空串由调用方填坐标 */
  async function reverseGeocode(lat, lon) {
    try {
      const t = await reverseBigData(lat, lon);
      if (t) return t;
    } catch (e) {
      // 换下一源
    }
    try {
      const t = await reverseNominatim(lat, lon);
      if (t) return t;
    } catch (e) {
      // 交给坐标兜底
    }
    return "";
  }

  /**
   * iOS / 安卓双路取点：基站/Wi‑Fi 快路径 + GPS 精路径，谁先成功用谁
   * （单路 enableHighAccuracy:true 在室内常超时）
   */
  function getGeoPosition() {
    return new Promise((resolve, reject) => {
      let settled = false;
      let fails = 0;
      /** @type {GeolocationPositionError|null} */
      let lastErr = null;

      function ok(pos) {
        if (settled) return;
        settled = true;
        resolve(pos);
      }
      function fail(err) {
        lastErr = err || lastErr;
        fails += 1;
        if (!settled && fails >= 2) {
          settled = true;
          reject(lastErr || new Error("geo fail"));
        }
      }

      // 快：网络定位，允许缓存，安卓/iOS 室内更易成功
      navigator.geolocation.getCurrentPosition(ok, fail, {
        enableHighAccuracy: false,
        timeout: 12000,
        maximumAge: 180000,
      });
      // 精：GPS；超时放宽，适配开定位慢的机型
      navigator.geolocation.getCurrentPosition(ok, fail, {
        enableHighAccuracy: true,
        timeout: 25000,
        maximumAge: 0,
      });
    });
  }

  /** 按系统给出权限/环境失败说明 */
  function geoFailMessage(err, env) {
    if (env.isWeChat) {
      return "微信里定位常不可用，请用系统浏览器（Safari / Chrome）打开";
    }
    if (!env.isSecure) {
      return "定位需要 https 或本地服务打开，请勿直接用文件点开";
    }
    const code = err && err.code;
    if (code === 1) {
      if (env.isIOS) {
        return "未开位置权限：设置 → Safari（或当前浏览器）→ 位置 → 允许";
      }
      if (env.isAndroid) {
        return "未开位置权限：设置 → 应用 → 浏览器 → 权限 → 位置 → 允许";
      }
      return "请允许位置权限后再点定位";
    }
    if (code === 3) {
      return "定位超时：请到室外或打开手机「定位/GPS」后重试";
    }
    if (code === 2) {
      return "暂时拿不到位置：请打开系统定位后再试";
    }
    return "定位失败，请手动填写地点";
  }

  /** 把定位结果写入输入框并刷新预览 */
  function applyLocatedAddress(lat, lon, addr) {
    if (addr) {
      $("locInput").value = addr;
      rememberLocation(addr);
      showToast("已填入当前位置");
    } else {
      $("locInput").value = `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
      showToast("已填入经纬度，可再改成具体地名");
    }
    if (sourceImage) refresh();
    else savePrefs();
  }

  /** 一键定位：环境检查 → 双路 GPS → 反查地址（适配 iOS / 安卓） */
  async function locateCurrent() {
    if (!btnLocate || locating) return;
    const env = detectEnv();

    if (env.isWeChat) {
      showToast(geoFailMessage(null, env), 4500);
      return;
    }
    if (!navigator.geolocation) {
      showToast(
        env.isIOS || env.isAndroid
          ? "当前浏览器不支持定位，请换 Safari / Chrome"
          : "当前浏览器不支持定位"
      );
      return;
    }
    if (!env.isSecure) {
      showToast(geoFailMessage(null, env), 4500);
      return;
    }

    locating = true;
    btnLocate.disabled = true;
    btnLocate.textContent = "定位中";
    showToast(
      env.isIOS || env.isAndroid ? "正在定位，请允许位置权限…" : "正在获取当前位置…",
      20000
    );

    try {
      const pos = await getGeoPosition();
      const lat = pos.coords.latitude;
      const lon = pos.coords.longitude;
      showToast("已拿到坐标，正在解析地址…", 10000);
      let addr = "";
      try {
        addr = await reverseGeocode(lat, lon);
      } catch (e) {
        addr = "";
      }
      applyLocatedAddress(lat, lon, addr);
    } catch (err) {
      showToast(geoFailMessage(err, env), 4500);
    }

    locating = false;
    btnLocate.disabled = false;
    btnLocate.textContent = locateLabel;
  }

  /** 收集水印参数（左右样式各自独立） */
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
      leftScale: (Number($("leftScaleInput").value) || 100) / 100,
      leftOffsetX: Number($("leftOffsetXInput").value) || 0,
      leftOffsetY: Number($("leftOffsetYInput").value) || 0,
      leftBrightness: (Number($("leftBrightInput").value) || 100) / 100,
      rightScale: (Number($("rightScaleInput").value) || 100) / 100,
      rightOffsetX: Number($("rightOffsetXInput").value) || 0,
      rightOffsetY: Number($("rightOffsetYInput").value) || 0,
      rightBrightness: (Number($("rightBrightInput").value) || 100) / 100,
    };
  }

  /** 刷新预览：先立刻绘制，字体就绪后再静默重绘（避免 iOS 卡死） */
  function refresh() {
    if (!sourceImage) return;
    window.WM.render(previewCanvas, sourceImage, collectOpts());
    previewCanvas.classList.add("show");
    emptyState.style.display = "none";
    if (previewTip) previewTip.hidden = false;
    btnExport.disabled = false;
    btnExport.textContent = idleExportLabel();
    btnClear.disabled = false;
    setHasImageUI(true);
    savePrefs(); // 改字段后顺带记住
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

  /**
   * 轻量读 JPEG EXIF 拍摄时间（扫前 256KB ASCII）
   * 优先 DateTimeOriginal，其次 DateTimeDigitized / DateTime
   */
  async function tryReadPhotoDate(file) {
    if (!file || !file.size) return null;
    try {
      const slice = file.slice(0, Math.min(file.size, 256 * 1024));
      const buf = await slice.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let ascii = "";
      for (let i = 0; i < bytes.length; i++) {
        const c = bytes[i];
        ascii += c >= 32 && c < 127 ? String.fromCharCode(c) : " ";
      }
      const keys = ["DateTimeOriginal", "DateTimeDigitized", "DateTime"];
      for (let k = 0; k < keys.length; k++) {
        const idx = ascii.indexOf(keys[k]);
        if (idx < 0) continue;
        const chunk = ascii.slice(idx, idx + 64);
        const m = chunk.match(/(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
        if (!m) continue;
        const d = new Date(
          Number(m[1]),
          Number(m[2]) - 1,
          Number(m[3]),
          Number(m[4]),
          Number(m[5]),
          Number(m[6])
        );
        if (!isNaN(d.getTime())) return d;
      }
    } catch (e) {
      // 无 EXIF 或非 JPEG
    }
    return null;
  }

  /** 载入成功后：相册尽量用 EXIF；现场拍摄用当前时间 */
  async function afterImageLoaded(file, opts) {
    opts = opts || {};
    refresh();
    if (opts.preferNow) {
      fillNow();
      if (sourceImage) {
        window.WM.render(previewCanvas, sourceImage, collectOpts());
      }
      showToast("拍摄完成，可改时间地点后导出");
      return;
    }
    const shot = await tryReadPhotoDate(file);
    if (shot) {
      fillNow(shot);
      if (sourceImage) {
        window.WM.render(previewCanvas, sourceImage, collectOpts());
      }
      savePrefs();
      showToast("已使用照片拍摄时间，可改地点后导出");
    } else {
      showToast("已载入，可改时间地点后导出");
    }
  }

  /** 载入图片文件（createImageBitmap 优先；opts.preferNow=现场拍摄） */
  async function loadFile(file, opts) {
    opts = opts || {};
    if (!looksLikeImage(file)) {
      showToast("请选择图片文件（相册里的照片即可）");
      return;
    }
    showToast("正在载入图片…", 5000);
    const maxSide = 4096;
    try {
      if (typeof createImageBitmap === "function") {
        const bmp = await createImageBitmap(file);
        const img = await bitmapToImage(bmp, maxSide);
        bmp.close && bmp.close();
        sourceImage = img;
        await afterImageLoaded(file, opts);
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
        await afterImageLoaded(file, opts);
      } catch (err) {
        URL.revokeObjectURL(url);
        showToast("图片无法处理，请换一张再试");
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      showToast("图片无法读取。若是 HEIC，请先转为 JPG");
    };
    img.src = url;
  }

  /** 导出结束：恢复按钮状态 */
  function resetExportBtn() {
    btnExport.disabled = !sourceImage;
    btnExport.textContent = idleExportLabel();
  }

  /** 导出 JPEG（手机端优先用分享/新开页，避免 download 无效） */
  async function exportImage() {
    if (!sourceImage) return;
    btnExport.disabled = true;
    btnExport.textContent = "正在生成…";
    showToast("正在生成带水印图片…", 6000);

    // 导出前尽量等字体（带超时），再画一帧
    if (window.WM && window.WM.ensureFonts) {
      await Promise.race([
        window.WM.ensureFonts(),
        new Promise((r) => setTimeout(r, 2500)),
      ]);
    }
    window.WM.render(previewCanvas, sourceImage, collectOpts());
    savePrefs();
    const name = `打卡记录_${($("timeInput").value || "now").replace(":", "")}.jpg`;
    const dataUrl = previewCanvas.toDataURL("image/jpeg", 0.95);
    const hasShare = !!(navigator.share && navigator.canShare);

    if (hasShare) {
      previewCanvas.toBlob(async (blob) => {
        if (!blob) {
          openDataUrl(dataUrl);
          resetExportBtn();
          return;
        }
        const file = new File([blob], name, { type: "image/jpeg" });
        try {
          if (navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file], title: name });
            showToast("已打开系统分享，可选存相册或发给好友");
            resetExportBtn();
            return;
          }
        } catch (err) {
          // 用户取消：给可操作提示，不硬弹新页
          if (err && err.name === "AbortError") {
            showToast("已取消分享。可长按预览图保存到相册");
            resetExportBtn();
            return;
          }
        }
        openDataUrl(dataUrl);
        resetExportBtn();
      }, "image/jpeg", 0.95);
      return;
    }

    const a = document.createElement("a");
    a.download = name;
    a.href = dataUrl;
    a.click();
    showToast("已开始下载，请到「下载」或相册查看");
    resetExportBtn();
  }

  /** 手机无法下载时新开预览，可长按保存 */
  function openDataUrl(dataUrl) {
    const w = window.open("");
    if (w) {
      w.document.write(
        `<!doctype html><title>长按图片保存</title><p style="font-family:sans-serif;text-align:center">长按图片 → 存储到相册</p><img src="${dataUrl}" style="max-width:100%">`
      );
      showToast("已打开预览页，请长按图片存到相册");
    } else {
      showToast("弹窗被拦：请直接长按本页预览图保存");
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
        fillNow();
        refresh();
        showToast("拍摄完成，可改时间地点后导出");
      };
      img.src = c.toDataURL("image/jpeg", 0.95);
    } catch (err) {
      showToast("无法开摄像头，请用「选择图片」或允许权限");
    }
  }

  const btnPick = $("btnPick");
  btnPick.addEventListener("click", (e) => {
    e.preventDefault();
    fileInput.value = "";
    fileInput.click();
  });
  function onPickedFile(inputEl, opts) {
    const f = inputEl.files && inputEl.files[0];
    if (f) {
      loadFile(f, opts);
      inputEl.value = "";
    }
  }
  fileInput.addEventListener("change", () => onPickedFile(fileInput));
  const cameraInput = $("cameraInput");
  if (cameraInput) {
    // 现场拍摄：用当前时间，不读 EXIF
    cameraInput.addEventListener("change", () =>
      onPickedFile(cameraInput, { preferNow: true })
    );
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
    showToast("已设为当前时间");
  });
  if (btnLocate) {
    btnLocate.addEventListener("click", locateCurrent);
  }
  btnExport.addEventListener("click", exportImage);
  btnCamera.addEventListener("click", captureCamera);
  btnClear.addEventListener("click", () => {
    sourceImage = null;
    previewCanvas.classList.remove("show");
    emptyState.style.display = "";
    if (previewTip) previewTip.hidden = true;
    btnExport.disabled = true;
    btnExport.textContent = idleExportLabel();
    btnClear.disabled = true;
    fileInput.value = "";
    setHasImageUI(false);
    stopCamera();
    showToast("已清除图片");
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
  // 地点失焦/确认后再记入历史，避免输入过程中产生碎片
  $("locInput").addEventListener("change", () => {
    rememberLocation($("locInput").value);
    savePrefs();
  });

  // 左右水印样式滑块
  [
    "leftScaleInput",
    "leftOffsetXInput",
    "leftOffsetYInput",
    "leftBrightInput",
    "rightScaleInput",
    "rightOffsetXInput",
    "rightOffsetYInput",
    "rightBrightInput",
  ].forEach((id) => {
    const el = $(id);
    if (!el) return;
    el.addEventListener("input", onStyleChange);
    el.addEventListener("change", onStyleChange);
  });
  const btnResetLeft = $("btnResetLeftStyle");
  const btnResetRight = $("btnResetRightStyle");
  if (btnResetLeft) btnResetLeft.addEventListener("click", () => resetSideStyle("left"));
  if (btnResetRight) btnResetRight.addEventListener("click", () => resetSideStyle("right"));
  // 微调：上移减小 offsetY，下移增大
  const nudgeMap = [
    ["btnLeftOffsetXMinus", "left", "x", -8],
    ["btnLeftOffsetXPlus", "left", "x", 8],
    ["btnLeftOffsetYMinus", "left", "y", -8],
    ["btnLeftOffsetYPlus", "left", "y", 8],
    ["btnRightOffsetXMinus", "right", "x", -8],
    ["btnRightOffsetXPlus", "right", "x", 8],
    ["btnRightOffsetYMinus", "right", "y", -8],
    ["btnRightOffsetYPlus", "right", "y", 8],
  ];
  nudgeMap.forEach((row) => {
    const el = $(row[0]);
    if (el) {
      el.addEventListener("click", () => nudgeOffset(row[1], row[2], row[3]));
    }
  });

  // 启动：恢复偏好 → 填当前时间 → 导出文案 → 定位提示 → 预加载字体
  applyPrefs();
  fillNow();
  btnExport.textContent = idleExportLabel();
  setHasImageUI(false);
  (function updateLocateHint() {
    const hint = $("locateHint");
    if (!hint) return;
    const env = detectEnv();
    if (env.isWeChat) {
      hint.textContent = "检测到微信：请点右上角···用 Safari / 浏览器打开后再定位";
    } else if (!env.isSecure) {
      hint.textContent = "当前不是 https：手机定位不可用，请用浏览器通过本地服务或链接打开";
    } else if (env.isIOS) {
      hint.textContent = "iPhone：首次会询问位置权限，请选「允许」；拒绝后可在 设置→Safari→位置 打开";
    } else if (env.isAndroid) {
      hint.textContent = "安卓：请允许浏览器的位置权限，并打开系统「定位」开关";
    }
  })();
  if (window.WM && window.WM.ensureFonts) {
    window.WM.ensureFonts();
  }
})();
