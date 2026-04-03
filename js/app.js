// 이 파일은 Logic Agent가 생성합니다.
// 의존성: js/data.js (PRESET_RATIOS 전역 배열)

// ── 상태 관리 ──────────────────────────────────────────────
let activeRatios = [];
// 각 항목: { id, label, w, h, color, custom: bool, description }

// 캔버스에 그려진 직사각형의 실제 좌표를 저장 (hover 판별용)
let drawnRects = [];

// 비교 기준 모드: "width" 또는 "height"
let fitMode = "width";

// 메인 비율 ID (null이면 일반 비교 모드, 설정되면 크롭 모드)
let mainRatioId = null;

// 그리드 설정: "none", "3", "4"
let gridMode = "none";

// ── 색상 자동 배정 ─────────────────────────────────────────
const COLOR_PALETTE = [
  "#4C72B0", "#DD8452", "#55A868", "#C44E52",
  "#8172B3", "#937860", "#DA8BC3", "#8C8C8C",
  "#CCB974", "#64B5CD"
];

function assignColor(index) {
  return COLOR_PALETTE[index % COLOR_PALETTE.length];
}

// ── 수학 유틸 ──────────────────────────────────────────────
function gcd(a, b) {
  while (b) {
    var t = b;
    b = a % b;
    a = t;
  }
  return a;
}

// ── 커스텀 ratio 파싱 ──────────────────────────────────────
function parseRatioInput(input) {
  if (!input || typeof input !== "string") return null;
  var trimmed = input.trim();

  // "W:H", "W/H", "W H" 형식 허용
  var parts = trimmed.split(/[:\/ ]+/);
  if (parts.length !== 2) return null;

  var w = parseInt(parts[0], 10);
  var h = parseInt(parts[1], 10);

  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;

  // GCD로 기약분수 정규화
  var d = gcd(w, h);
  return { w: w / d, h: h / d };
}

// ── 상태 조작 ──────────────────────────────────────────────
function addRatio(id, label, w, h, custom, description) {
  // 이미 활성 상태이면 무시
  if (activeRatios.some(function(r) { return r.id === id; })) return;

  var color = assignColor(activeRatios.length);
  activeRatios.push({
    id: id,
    label: label,
    w: w,
    h: h,
    color: color,
    custom: !!custom,
    description: description || ""
  });
  refreshAll();
}

function removeRatio(id) {
  if (mainRatioId === id) mainRatioId = null;
  activeRatios = activeRatios.filter(function(r) { return r.id !== id; });
  // 색상 재배정 (순서 기반)
  activeRatios.forEach(function(r, i) {
    r.color = assignColor(i);
  });
  refreshAll();
}

function setMainRatio(id) {
  mainRatioId = (mainRatioId === id) ? null : id;
  refreshAll();
}

function togglePreset(preset) {
  var existing = activeRatios.find(function(r) { return r.id === preset.id; });
  if (existing) {
    removeRatio(preset.id);
  } else {
    addRatio(preset.id, preset.label, preset.w, preset.h, false, preset.description);
  }
}

// ── 캔버스 렌더링 ──────────────────────────────────────────
var CANVAS_PADDING_RATIO = 0.95;
var LABEL_FONT_SIZE = 13;
var LABEL_PADDING = 8;

function renderCanvas(canvasEl, ratios) {
  var ctx = canvasEl.getContext("2d");
  var cw = canvasEl.width;
  var ch = canvasEl.height;

  ctx.clearRect(0, 0, cw, ch);
  drawnRects = [];

  if (ratios.length === 0) return;

  var maxW = cw * CANVAS_PADDING_RATIO;
  var maxH = ch * CANVAS_PADDING_RATIO;
  var centerX = cw / 2;
  var centerY = ch / 2;

  // ── 크롭 모드: 메인 비율이 설정된 경우 ──
  var mainRatio = mainRatioId ? ratios.find(function(r) { return r.id === mainRatioId; }) : null;

  if (mainRatio) {
    renderCropMode(ctx, ratios, mainRatio, maxW, maxH, centerX, centerY);
    return;
  }

  // ── 일반 비교 모드 ──
  // 면적이 큰 것을 먼저 그려서 작은 것이 위에 오도록 정렬
  var sorted;
  if (fitMode === "height") {
    sorted = ratios.slice().sort(function(a, b) {
      return (b.w / b.h) - (a.w / a.h);
    });
  } else {
    sorted = ratios.slice().sort(function(a, b) {
      return (b.h / b.w) - (a.h / a.w);
    });
  }

  var refW, refH;
  if (fitMode === "height") {
    var widths = ratios.map(function(r) { return maxH * (r.w / r.h); });
    var widest = Math.max.apply(null, widths);
    var scale = widest > maxW ? maxW / widest : 1;
    refH = maxH * scale;
  } else {
    var heights = ratios.map(function(r) { return maxW * (r.h / r.w); });
    var tallest = Math.max.apply(null, heights);
    var scale = tallest > maxH ? maxH / tallest : 1;
    refW = maxW * scale;
  }

  sorted.forEach(function(r, i) {
    var rw, rh;
    if (fitMode === "height") {
      rh = refH;
      rw = refH * (r.w / r.h);
    } else {
      rw = refW;
      rh = refW * (r.h / r.w);
    }
    drawRatioRect(ctx, r, centerX - rw / 2, centerY - rh / 2, rw, rh, false);
  });
}

function renderCropMode(ctx, ratios, mainRatio, maxW, maxH, centerX, centerY) {
  // 메인 비율을 캔버스 영역에 맞춰 최대한 크게 그림
  var mainAspect = mainRatio.w / mainRatio.h;
  var mw, mh;
  if (maxW / maxH > mainAspect) {
    mh = maxH;
    mw = maxH * mainAspect;
  } else {
    mw = maxW;
    mh = maxW / mainAspect;
  }
  var mx = centerX - mw / 2;
  var my = centerY - mh / 2;

  // 메인 비율 배경 (밝은 회색으로 센서 전체 영역 표현)
  ctx.fillStyle = "#f0f0f0";
  ctx.fillRect(mx, my, mw, mh);
  ctx.strokeStyle = mainRatio.color;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(mx, my, mw, mh);

  // 그리드 그리기
  if (gridMode !== "none") {
    var gridN = parseInt(gridMode, 10);
    ctx.strokeStyle = "rgba(0,0,0,0.35)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    for (var gi = 1; gi < gridN; gi++) {
      // 세로선
      var gx = mx + (mw / gridN) * gi;
      ctx.beginPath();
      ctx.moveTo(gx, my);
      ctx.lineTo(gx, my + mh);
      ctx.stroke();
      // 가로선
      var gy = my + (mh / gridN) * gi;
      ctx.beginPath();
      ctx.moveTo(mx, gy);
      ctx.lineTo(mx + mw, gy);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  // 메인 라벨 (좌상단)
  ctx.fillStyle = mainRatio.color;
  ctx.font = "bold " + LABEL_FONT_SIZE + "px Inter, system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(mainRatio.label + " (main)", mx + LABEL_PADDING, my + LABEL_PADDING);

  drawnRects.push({ x: mx, y: my, w: mw, h: mh, ratio: mainRatio });

  // 나머지 비율을 메인 사각형 안에 크롭으로 표시
  // 면적 큰 순으로 정렬 (뒤에서부터 그리기)
  var others = ratios.filter(function(r) { return r.id !== mainRatio.id; });
  others.sort(function(a, b) {
    // 크롭 면적 비율이 큰 것을 먼저 그림
    var areaA = cropDimensions(a, mw, mh);
    var areaB = cropDimensions(b, mw, mh);
    return (areaB.w * areaB.h) - (areaA.w * areaA.h);
  });

  others.forEach(function(r) {
    var crop = cropDimensions(r, mw, mh);
    var cx = centerX - crop.w / 2;
    var cy = centerY - crop.h / 2;
    drawRatioRect(ctx, r, cx, cy, crop.w, crop.h, false);
  });
}

// 주어진 비율(r)이 컨테이너(containerW x containerH) 안에서 차지할 크롭 크기
function cropDimensions(r, containerW, containerH) {
  var cropAspect = r.w / r.h;
  var containerAspect = containerW / containerH;
  var cw, ch;
  if (cropAspect > containerAspect) {
    // 크롭이 더 넓음 → 폭에 맞추고 높이가 줄어듦
    cw = containerW;
    ch = containerW / cropAspect;
  } else {
    // 크롭이 더 좁음 → 높이에 맞추고 폭이 줄어듦
    ch = containerH;
    cw = containerH * cropAspect;
  }
  return { w: cw, h: ch };
}

function drawRatioRect(ctx, r, x, y, rw, rh, isMain) {
  drawnRects.push({ x: x, y: y, w: rw, h: rh, ratio: r });

  // 반투명 채우기
  ctx.fillStyle = r.color + "40";
  ctx.fillRect(x, y, rw, rh);

  // 테두리
  ctx.strokeStyle = r.color;
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, rw, rh);

  // 우상단 라벨
  ctx.fillStyle = r.color;
  ctx.font = "bold " + LABEL_FONT_SIZE + "px Inter, system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.textBaseline = "top";
  ctx.fillText(r.label, x + rw - LABEL_PADDING, y + LABEL_PADDING);
}

// ── Hover 툴팁 ─────────────────────────────────────────────
var TOOLTIP_OFFSET = 12;

function setupTooltip(canvasEl, tooltipEl) {
  canvasEl.addEventListener("mousemove", function(e) {
    var rect = canvasEl.getBoundingClientRect();
    // CSS 표시 크기와 실제 캔버스 픽셀 비율
    var scaleX = canvasEl.width / rect.width;
    var scaleY = canvasEl.height / rect.height;
    var mx = (e.clientX - rect.left) * scaleX;
    var my = (e.clientY - rect.top) * scaleY;

    // z-order 역순 (나중에 그린 것 = 위에 표시)으로 탐색
    var hit = null;
    for (var i = drawnRects.length - 1; i >= 0; i--) {
      var dr = drawnRects[i];
      if (mx >= dr.x && mx <= dr.x + dr.w && my >= dr.y && my <= dr.y + dr.h) {
        hit = dr.ratio;
        break;
      }
    }

    if (hit) {
      tooltipEl.classList.remove("hidden");
      tooltipEl.textContent = hit.label + (hit.description ? " — " + hit.description : "");

      // 위치 계산: 커서 우하단 +offset, 화면 밖이면 반전
      var tx = e.clientX + TOOLTIP_OFFSET;
      var ty = e.clientY + TOOLTIP_OFFSET;
      var tw = tooltipEl.offsetWidth;
      var th = tooltipEl.offsetHeight;

      if (tx + tw > window.innerWidth) {
        tx = e.clientX - TOOLTIP_OFFSET - tw;
      }
      if (ty + th > window.innerHeight) {
        ty = e.clientY - TOOLTIP_OFFSET - th;
      }

      tooltipEl.style.left = tx + "px";
      tooltipEl.style.top = ty + "px";
    } else {
      tooltipEl.classList.add("hidden");
    }
  });

  canvasEl.addEventListener("mouseleave", function() {
    tooltipEl.classList.add("hidden");
  });
}

// ── 캔버스 클릭: 크롭 모드에서 비메인 비율 세로/가로 전환 ──
function setupCanvasClick(canvasEl) {
  canvasEl.addEventListener("click", function(e) {
    if (!mainRatioId) return;

    var rect = canvasEl.getBoundingClientRect();
    var scaleX = canvasEl.width / rect.width;
    var scaleY = canvasEl.height / rect.height;
    var mx = (e.clientX - rect.left) * scaleX;
    var my = (e.clientY - rect.top) * scaleY;

    var hit = null;
    for (var i = drawnRects.length - 1; i >= 0; i--) {
      var dr = drawnRects[i];
      if (mx >= dr.x && mx <= dr.x + dr.w && my >= dr.y && my <= dr.y + dr.h) {
        hit = dr.ratio;
        break;
      }
    }

    if (hit && hit.id !== mainRatioId) {
      // w, h 스왑 → 세로/가로 전환
      var temp = hit.w;
      hit.w = hit.h;
      hit.h = temp;
      hit.label = hit.w + ":" + hit.h;
      refreshAll();
    }
  });

  canvasEl.style.cursor = "pointer";
}

// ── URL 직렬화 / 파싱 ─────────────────────────────────────
function serializeToURL(ratios) {
  var tokens = ratios.map(function(r) {
    return r.custom ? "custom_" + r.w + "_" + r.h : r.id;
  });
  return "?r=" + tokens.join(",");
}

function parseFromURL() {
  var params = new URLSearchParams(window.location.search);
  var rParam = params.get("r");
  if (!rParam) return;

  var tokens = rParam.split(",");
  tokens.forEach(function(token) {
    token = token.trim();
    if (!token) return;

    // 커스텀 ratio: custom_{w}_{h}
    var customMatch = token.match(/^custom_(\d+)_(\d+)$/);
    if (customMatch) {
      var w = parseInt(customMatch[1], 10);
      var h = parseInt(customMatch[2], 10);
      if (w > 0 && h > 0) {
        addRatio(
          "custom_" + w + "_" + h,
          w + ":" + h,
          w, h, true, "Custom"
        );
      }
      return;
    }

    // 프리셋 lookup
    var preset = PRESET_RATIOS.find(function(p) { return p.id === token; });
    if (preset) {
      addRatio(preset.id, preset.label, preset.w, preset.h, false, preset.description);
    }
  });
}

// ── UI 동기화 ──────────────────────────────────────────────
function refreshAll() {
  var canvasEl = document.getElementById("ratio-canvas");
  renderCanvas(canvasEl, activeRatios);
  renderActiveList();
  updatePresetButtons();
  // 크롭 모드에서는 fit mode 토글 비활성화
  var fitToggle = document.getElementById("fitmode-toggle");
  if (fitToggle) {
    var btns = fitToggle.querySelectorAll(".toggle-btn");
    btns.forEach(function(b) { b.disabled = !!mainRatioId; });
    fitToggle.style.opacity = mainRatioId ? "0.4" : "1";
  }
  // 그리드 섹션: 메인이 있을 때만 활성화
  var gridSection = document.getElementById("grid-section");
  if (gridSection) {
    if (mainRatioId) {
      gridSection.classList.remove("disabled-section");
    } else {
      gridSection.classList.add("disabled-section");
      // 메인 해제 시 그리드도 끔
      gridMode = "none";
      var activeGridBtn = document.querySelector('#grid-toggle .toggle-btn.active');
      var offBtn = document.querySelector('#grid-toggle .toggle-btn[data-grid="none"]');
      if (activeGridBtn) activeGridBtn.classList.remove("active");
      if (offBtn) offBtn.classList.add("active");
    }
  }
}

function renderActiveList() {
  var listEl = document.getElementById("active-list");
  listEl.innerHTML = "";

  activeRatios.forEach(function(r) {
    var li = document.createElement("li");
    if (r.id === mainRatioId) li.classList.add("main-ratio");

    var swatch = document.createElement("span");
    swatch.className = "color-swatch";
    swatch.style.backgroundColor = r.color;

    var label = document.createElement("span");
    label.className = "ratio-label";
    label.textContent = r.label;

    var mainBtn = document.createElement("button");
    mainBtn.className = "main-btn" + (r.id === mainRatioId ? " active" : "");
    mainBtn.textContent = r.id === mainRatioId ? "Main" : "Set Main";
    mainBtn.setAttribute("aria-label", r.label + " 메인 설정");
    mainBtn.addEventListener("click", function() {
      setMainRatio(r.id);
    });

    var removeBtn = document.createElement("button");
    removeBtn.className = "remove-btn";
    removeBtn.textContent = "\u00D7";
    removeBtn.setAttribute("aria-label", r.label + " 제거");
    removeBtn.addEventListener("click", function() {
      removeRatio(r.id);
    });

    li.appendChild(swatch);
    li.appendChild(label);
    li.appendChild(mainBtn);
    li.appendChild(removeBtn);
    listEl.appendChild(li);
  });
}

function updatePresetButtons() {
  PRESET_RATIOS.forEach(function(preset) {
    var btn = document.querySelector('[data-ratio-id="' + preset.id + '"]');
    if (!btn) return;

    var isActive = activeRatios.some(function(r) { return r.id === preset.id; });
    if (isActive) {
      var match = activeRatios.find(function(r) { return r.id === preset.id; });
      btn.classList.add("active");
      btn.style.setProperty("--btn-color", match.color);
    } else {
      btn.classList.remove("active");
      btn.style.removeProperty("--btn-color");
    }
  });
}

// ── 프리셋 버튼 생성 ──────────────────────────────────────
function createPresetButtons() {
  var container = document.getElementById("preset-buttons");
  PRESET_RATIOS.forEach(function(preset) {
    var btn = document.createElement("button");
    btn.className = "preset-btn";
    btn.textContent = preset.label;
    btn.setAttribute("data-ratio-id", preset.id);
    btn.addEventListener("click", function() {
      togglePreset(preset);
    });
    container.appendChild(btn);
  });
}

// ── 이벤트 리스너 설정 ─────────────────────────────────────
function setupEventListeners() {
  var canvasEl = document.getElementById("ratio-canvas");
  var tooltipEl = document.getElementById("tooltip");
  var customInput = document.getElementById("custom-input");
  var addCustomBtn = document.getElementById("add-custom-btn");
  var shareBtn = document.getElementById("share-btn");

  // Fit mode 토글
  var fitModeToggle = document.getElementById("fitmode-toggle");
  fitModeToggle.addEventListener("click", function(e) {
    var btn = e.target.closest(".toggle-btn");
    if (!btn || btn.classList.contains("active")) return;
    fitModeToggle.querySelector(".toggle-btn.active").classList.remove("active");
    btn.classList.add("active");
    fitMode = btn.getAttribute("data-mode");
    refreshAll();
  });

  // Grid 토글
  var gridToggle = document.getElementById("grid-toggle");
  gridToggle.addEventListener("click", function(e) {
    var btn = e.target.closest(".toggle-btn");
    if (!btn || btn.classList.contains("active") || !mainRatioId) return;
    gridToggle.querySelector(".toggle-btn.active").classList.remove("active");
    btn.classList.add("active");
    gridMode = btn.getAttribute("data-grid");
    refreshAll();
  });

  // 캔버스 클릭 (크롭 모드에서 세로 전환)
  setupCanvasClick(canvasEl);

  // 툴팁
  setupTooltip(canvasEl, tooltipEl);

  // 커스텀 ratio 추가
  function handleAddCustom() {
    var parsed = parseRatioInput(customInput.value);
    if (!parsed) return;

    var id = "custom_" + parsed.w + "_" + parsed.h;
    var label = parsed.w + ":" + parsed.h;
    addRatio(id, label, parsed.w, parsed.h, true, "Custom");
    customInput.value = "";
  }

  addCustomBtn.addEventListener("click", handleAddCustom);
  customInput.addEventListener("keydown", function(e) {
    if (e.key === "Enter") handleAddCustom();
  });

  // URL 공유
  shareBtn.addEventListener("click", function() {
    var url = window.location.origin + window.location.pathname + serializeToURL(activeRatios);
    navigator.clipboard.writeText(url).then(function() {
      var originalText = shareBtn.textContent;
      shareBtn.textContent = "Copied!";
      setTimeout(function() {
        shareBtn.textContent = originalText;
      }, 1500);
    });
  });

  // 캔버스 리사이즈
  var resizeObserver = new ResizeObserver(function(entries) {
    for (var i = 0; i < entries.length; i++) {
      var entry = entries[i];
      var cr = entry.contentRect;
      var dpr = window.devicePixelRatio || 1;
      canvasEl.width = cr.width * dpr;
      canvasEl.height = cr.height * dpr;
      canvasEl.style.width = cr.width + "px";
      canvasEl.style.height = cr.height + "px";
      canvasEl.getContext("2d").scale(dpr, dpr);
      // dpr 적용 후 논리 크기 기준으로 다시 렌더
      canvasEl.width = cr.width;
      canvasEl.height = cr.height;
      renderCanvas(canvasEl, activeRatios);
    }
  });

  resizeObserver.observe(canvasEl.parentElement);
}

// ── 초기화 ─────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", function() {
  createPresetButtons();
  parseFromURL();
  var canvasEl = document.getElementById("ratio-canvas");
  renderCanvas(canvasEl, activeRatios);
  setupEventListeners();
});
