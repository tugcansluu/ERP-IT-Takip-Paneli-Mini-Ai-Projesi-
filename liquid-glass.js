(function(){
  'use strict';
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const root = document.documentElement;
  const defsRoot = document.getElementById('lg-defs-root');
  const shell = document.getElementById('tabsShell');
  const tabsEl = document.getElementById('tabs');
  const pill = document.getElementById('lgTabPill');
  const dock = document.getElementById('camAyar');
  const dockToggle = document.getElementById('lgDockToggle');
  const refrRange = document.getElementById('lgRefrRange');
  const dispRange = document.getElementById('lgDispRange');
  const opRange = document.getElementById('lgOpacityRange');
  const bgSelect = document.getElementById('lgBgSelect');
  const pillFilter = document.getElementById('lg-f-pill');
  const pillDr = pillFilter ? pillFilter.querySelector('.lg-dr') : null;
  const pillDg = pillFilter ? pillFilter.querySelector('.lg-dg') : null;
  const pillDb = pillFilter ? pillFilter.querySelector('.lg-db') : null;

  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  const fxEnabled = () => root.dataset.fx !== 'off' && !(reducedMotion && reducedMotion.matches);

  /* ===== 1. Chromium SVG backdrop-filter Desteği ===== */
  const ua = navigator.userAgent || '';
  const isChromium =
    /(Chrome|Chromium|Edg|OPR|Brave)\//i.test(ua) &&
    !/Firefox|FxiOS/i.test(ua) &&
    window.CSS &&
    CSS.supports &&
    CSS.supports('backdrop-filter', 'url(#lg-f-pill)');
  if (isChromium) root.classList.add('lg-svg-refract');

  /* ===== 2. Snell Yasası Squircle / Rounded-Rect Normal-Map Üreticileri ===== */
  function setHref(el, url) {
    if (!el) return;
    el.setAttribute('href', url);
    try { el.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', url); } catch (e) {}
  }

  function buildPillSnellMap(W, H, bezelX, bezelY, ior, innerZoom) {
    const w = Math.max(12, Math.round(W));
    const h = Math.max(12, Math.round(H));
    const r = h * 0.5;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(w, h);
    const d = img.data;

    const cx = w * 0.5;
    const cy = h * 0.5;
    const hx = Math.max(0.5, cx - r);
    const hy = Math.max(0.5, cy - r);

    const rawM = new Float32Array(w * h);
    const rawNx = new Float32Array(w * h);
    const rawNy = new Float32Array(w * h);
    const rawMask = new Uint8Array(w * h);
    let maxRef = 1e-4;

    for (let y = 0; y < h; y++) {
      const dy = y - cy;
      const qy = Math.abs(dy) - hy;
      const oy = qy > 0 ? qy : 0;
      const sy = dy >= 0 ? 1 : -1;

      for (let x = 0; x < w; x++) {
        const dx = x - cx;
        const qx = Math.abs(dx) - hx;
        const ox = qx > 0 ? qx : 0;
        const sx = dx >= 0 ? 1 : -1;

        const outside = Math.hypot(ox, oy);
        const inside = Math.min(Math.max(qx, qy), 0);
        const sdf = outside + inside - r;
        const idx = y * w + x;
        if (sdf > 0.5) continue;
        rawMask[idx] = 1;

        let nx = 0, ny = 0;
        if (qx > 0 && qy > 0) {
          const inv = 1 / (outside + 1e-6);
          nx = ox * inv * sx;
          ny = oy * inv * sy;
        } else if (qx > qy) {
          nx = sx;
        } else {
          ny = sy;
        }

        const distIn = Math.max(0, -sdf);
        const bz = Math.max(4, bezelY + Math.abs(nx) * (bezelX - bezelY));
        const u = Math.min(1, distIn / bz);
        const om = 1 - u;
        const om3 = om * om * om;
        const om4 = om3 * om;
        const denom = Math.pow(Math.max(0.018, 1 - om4), 0.75);
        const dhdu = om3 / denom;
        const thetaI = Math.atan(dhdu * 1.48);
        const thetaT = Math.asin(Math.max(-1, Math.min(1, Math.sin(thetaI) / ior)));
        const ref = Math.tan(thetaI - thetaT);

        if (ref > maxRef) maxRef = ref;
        rawM[idx] = ref;
        rawNx[idx] = nx;
        rawNy[idx] = ny;
      }
    }

    const invMax = 1 / maxRef;
    for (let y = 0; y < h; y++) {
      const ry = (y - cy) / Math.max(1, cy);
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const p = idx * 4;
        if (!rawMask[idx]) {
          d[p] = 128; d[p + 1] = 128; d[p + 2] = 128; d[p + 3] = 255;
          continue;
        }
        const rn = Math.min(1, rawM[idx] * invMax);
        let dispX = -rawNx[idx] * rn;
        let dispY = -rawNy[idx] * rn;
        if (innerZoom > 0) {
          const rx = (x - cx) / Math.max(1, cx);
          dispX = dispX * (1 - innerZoom) - rx * innerZoom;
          dispY = dispY * (1 - innerZoom) - ry * innerZoom;
        }
        d[p]     = Math.max(0, Math.min(255, Math.round(128 + dispX * 127)));
        d[p + 1] = Math.max(0, Math.min(255, Math.round(128 + dispY * 127)));
        d[p + 2] = 128;
        d[p + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return { url: c.toDataURL('image/png'), w, h };
  }

  /* Zarif iOS 27 Rounded-Rect Kenar Kırılma Haritası (İç kısım düz, yalnızca dış 14-18px optik bükülür) */
  function buildSurfaceBezelMap(W, H, radiusPx, kind) {
    const maxSide = 400;
    const sc = Math.min(1, maxSide / Math.max(16, W, H));
    const w = Math.max(16, Math.round(W * sc));
    const h = Math.max(16, Math.round(H * sc));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(w, h);
    const d = img.data;

    if (kind === 'header' || kind === 'footer') {
      const bzMain = Math.max(4, Math.min(16 * sc, h * 0.36));
      const bzSub = bzMain * 0.55;
      for (let y = 0; y < h; y++) {
        const distTop = y;
        const distBot = h - 1 - y;
        let dispY = 0;
        if (kind === 'header') {
          if (distBot < bzMain) {
            const om = 1 - distBot / bzMain;
            dispY = -Math.pow(om, 2.2) * 0.88;
          } else if (distTop < bzSub) {
            const om = 1 - distTop / bzSub;
            dispY = Math.pow(om, 2.2) * 0.38;
          }
        } else {
          if (distTop < bzMain) {
            const om = 1 - distTop / bzMain;
            dispY = Math.pow(om, 2.2) * 0.88;
          } else if (distBot < bzSub) {
            const om = 1 - distBot / bzSub;
            dispY = -Math.pow(om, 2.2) * 0.38;
          }
        }
        const g = Math.max(0, Math.min(255, Math.round(128 + dispY * 127)));
        for (let x = 0; x < w; x++) {
          const p = (y * w + x) * 4;
          d[p] = 128; d[p + 1] = g; d[p + 2] = 128; d[p + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return c.toDataURL('image/png');
    }

    if (kind === 'drawer') {
      const bzL = Math.max(5, Math.min(18 * sc, w * 0.14));
      const bzV = Math.max(4, Math.min(14 * sc, h * 0.08));
      for (let y = 0; y < h; y++) {
        const dTop = y;
        const dBot = h - 1 - y;
        let baseY = 0;
        if (dTop < bzV) baseY = Math.pow(1 - dTop / bzV, 2.2) * 0.52;
        else if (dBot < bzV) baseY = -Math.pow(1 - dBot / bzV, 2.2) * 0.52;
        const g = Math.max(0, Math.min(255, Math.round(128 + baseY * 127)));
        for (let x = 0; x < w; x++) {
          let dispX = 0;
          if (x < bzL) dispX = Math.pow(1 - x / bzL, 2.1) * 0.90;
          const p = (y * w + x) * 4;
          d[p] = Math.max(0, Math.min(255, Math.round(128 + dispX * 127)));
          d[p + 1] = g;
          d[p + 2] = 128;
          d[p + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return c.toDataURL('image/png');
    }

    const r = Math.max(2, Math.min(radiusPx * sc, w * 0.5, h * 0.5));
    const bzPx = kind === 'dock' ? Math.min(14, Math.min(W, H) * 0.34) : Math.min(18, Math.min(W, H) * 0.24);
    const bz = Math.max(3, bzPx * sc);
    const ior = 1.50;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const hx = Math.max(0.5, cx - r);
    const hy = Math.max(0.5, cy - r);

    const rawM = new Float32Array(w * h);
    const rawNx = new Float32Array(w * h);
    const rawNy = new Float32Array(w * h);
    let maxRef = 1e-4;

    for (let y = 0; y < h; y++) {
      const dy = y - cy;
      const qy = Math.abs(dy) - hy;
      const oy = qy > 0 ? qy : 0;
      const sy = dy >= 0 ? 1 : -1;

      for (let x = 0; x < w; x++) {
        const dx = x - cx;
        const qx = Math.abs(dx) - hx;
        const ox = qx > 0 ? qx : 0;
        const sx = dx >= 0 ? 1 : -1;

        const outside = Math.hypot(ox, oy);
        const inside = Math.min(Math.max(qx, qy), 0);
        const sdf = outside + inside - r;
        if (sdf > 0.5) continue;

        const distIn = Math.max(0, -sdf);
        if (distIn >= bz) continue;

        let nx = 0, ny = 0;
        if (qx > 0 && qy > 0) {
          const inv = 1 / (outside + 1e-6);
          nx = ox * inv * sx;
          ny = oy * inv * sy;
        } else if (qx > qy) {
          nx = sx;
        } else {
          ny = sy;
        }

        const u = distIn / bz;
        const om = 1 - u;
        const om3 = om * om * om;
        const om4 = om3 * om;
        const denom = Math.pow(Math.max(0.018, 1 - om4), 0.75);
        const dhdu = om3 / denom;
        const thetaI = Math.atan(dhdu * 1.42);
        const thetaT = Math.asin(Math.max(-1, Math.min(1, Math.sin(thetaI) / ior)));
        const ref = Math.tan(thetaI - thetaT);

        const idx = y * w + x;
        if (ref > maxRef) maxRef = ref;
        rawM[idx] = ref;
        rawNx[idx] = nx;
        rawNy[idx] = ny;
      }
    }

    const invMax = 1 / maxRef;
    for (let idx = 0, n = w * h; idx < n; idx++) {
      const p = idx * 4;
      const m = rawM[idx];
      if (m <= 0) {
        d[p] = 128; d[p + 1] = 128; d[p + 2] = 128; d[p + 3] = 255;
        continue;
      }
      const rn = Math.min(1, m * invMax);
      const dispX = -rawNx[idx] * rn;
      const dispY = -rawNy[idx] * rn;
      d[p]     = Math.max(0, Math.min(255, Math.round(128 + dispX * 127)));
      d[p + 1] = Math.max(0, Math.min(255, Math.round(128 + dispY * 127)));
      d[p + 2] = 128;
      d[p + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return c.toDataURL('image/png');
  }

  /* ===== 3. Dinamik Cam Yüzey Filtre Havuzu (Chromium Tüm Yüzeyler) ===== */
  const surfaceCache = new Map();
  let filterSeq = 0;

  function makeSvgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const k in attrs) el.setAttribute(k, String(attrs[k]));
    return el;
  }

  /* Sabit kartlarda ince, abartısız optik bükülme; aşırı gökkuşağı ayrışması yok */
  function getSurfaceScaleValues(kind) {
    const refrMult = (kind === 'dock') ? 0.64 : (kind === 'header' || kind === 'footer') ? 0.44 : 0.52;
    const dispMult = (kind === 'dock') ? 0.42 : 0.28;
    const r = Math.round(state.refraction * refrMult);
    const d = Math.round(state.dispersion * dispMult);
    return { r: r + d, g: r, b: Math.max(0, r - d) };
  }

  function getOrCreateSurfaceFilter(kind, W, H, radiusPx) {
    const qW = Math.max(16, Math.ceil(W / 2) * 2);
    const qH = Math.max(16, Math.ceil(H / 2) * 2);
    const qR = Math.round(Math.min(radiusPx, Math.min(qW, qH) * 0.5) / 2) * 2;
    const key = `${kind}_${qW}x${qH}_r${qR}`;
    const existing = surfaceCache.get(key);
    if (existing) {
      existing.lastUsed = performance.now();
      return existing.id;
    }

    const id = 'lg-sf-' + (++filterSeq);
    const url = buildSurfaceBezelMap(qW, qH, qR, kind);
    const blurStd = kind === 'dock' ? 2.2 : (kind === 'drawer' ? 5.0 : (kind === 'header' || kind === 'footer' ? 3.8 : 3.4));
    const sc = getSurfaceScaleValues(kind);

    const f = makeSvgEl('filter', {
      id,
      filterUnits: 'userSpaceOnUse',
      primitiveUnits: 'userSpaceOnUse',
      x: 0,
      y: 0,
      width: qW,
      height: qH,
      'color-interpolation-filters': 'sRGB',
      'data-lg-kind': kind
    });
    const feImg = makeSvgEl('feImage', {
      x: 0, y: 0, width: qW, height: qH,
      preserveAspectRatio: 'none',
      result: 'disp'
    });
    setHref(feImg, url);
    f.appendChild(feImg);

    let src = 'SourceGraphic';
    if (blurStd > 0) {
      f.appendChild(makeSvgEl('feGaussianBlur', {
        in: 'SourceGraphic',
        stdDeviation: blurStd,
        edgeMode: 'duplicate',
        result: 'soft'
      }));
      src = 'soft';
    }

    const dR = makeSvgEl('feDisplacementMap', { class: 'lg-dr', in: src, in2: 'disp', scale: sc.r, xChannelSelector: 'R', yChannelSelector: 'G', result: 'dR' });
    const cR = makeSvgEl('feColorMatrix', { in: 'dR', type: 'matrix', values: '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0', result: 'cR' });
    const dG = makeSvgEl('feDisplacementMap', { class: 'lg-dg', in: src, in2: 'disp', scale: sc.g, xChannelSelector: 'R', yChannelSelector: 'G', result: 'dG' });
    const cG = makeSvgEl('feColorMatrix', { in: 'dG', type: 'matrix', values: '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0', result: 'cG' });
    const dB = makeSvgEl('feDisplacementMap', { class: 'lg-db', in: src, in2: 'disp', scale: sc.b, xChannelSelector: 'R', yChannelSelector: 'G', result: 'dB' });
    const cB = makeSvgEl('feColorMatrix', { in: 'dB', type: 'matrix', values: '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0', result: 'cB' });
    const b1 = makeSvgEl('feBlend', { in: 'cR', in2: 'cG', mode: 'screen', result: 'rg' });
    const b2 = makeSvgEl('feBlend', { in: 'rg', in2: 'cB', mode: 'screen' });

    f.append(dR, cR, dG, cG, dB, cB, b1, b2);
    defsRoot.appendChild(f);

    const rec = { id, kind, el: f, dR, dG, dB, lastUsed: performance.now() };
    surfaceCache.set(key, rec);
    return id;
  }

  function pruneSurfaceCache(usedIds) {
    if (surfaceCache.size <= 28) return;
    for (const [k, rec] of surfaceCache.entries()) {
      if (!usedIds.has(rec.id)) {
        rec.el.remove();
        surfaceCache.delete(k);
        if (surfaceCache.size <= 20) break;
      }
    }
  }

  let mapW = 0, mapH = 0;
  function ensurePillMap(w, h) {
    if (!isChromium || !pillFilter) return;
    const rw = Math.max(24, Math.round(w));
    const rh = Math.max(24, Math.round(h));
    if (Math.abs(rw - mapW) <= 2 && Math.abs(rh - mapH) <= 2) return;
    mapW = rw;
    mapH = rh;
    const bezelX = Math.min(28, rw * 0.24);
    const bezelY = Math.min(13, rh * 0.34);
    const res = buildPillSnellMap(rw, rh, bezelX, bezelY, 1.54, 0.055);
    const m = document.getElementById('lg-map-pill');
    pillFilter.setAttribute('width', String(res.w));
    pillFilter.setAttribute('height', String(res.h));
    if (m) {
      m.setAttribute('width', String(res.w));
      m.setAttribute('height', String(res.h));
      setHref(m, res.url);
    }
  }

  let surfRaf = 0;
  function scheduleGlassSurfaces() {
    if (!isChromium || !defsRoot) return;
    if (surfRaf) return;
    surfRaf = requestAnimationFrame(() => {
      surfRaf = 0;
      refreshAllGlassSurfaces();
    });
  }

  function refreshAllGlassSurfaces() {
    if (!isChromium || !defsRoot) return;
    const targets = [];
    const hdr = document.querySelector('header');
    if (hdr) targets.push([hdr, 'header']);
    const ftr = document.querySelector('footer');
    if (ftr) targets.push([ftr, 'footer']);
    if (dock) targets.push([dock, 'dock']);
    document.querySelectorAll('.card').forEach(el => {
      if (el.closest('#modal') && !el.closest('#modal.open')) return;
      targets.push([el, 'card']);
    });
    document.querySelectorAll('.drawer.open').forEach(el => targets.push([el, 'drawer']));
    document.querySelectorAll('#toasts .toast').forEach(el => targets.push([el, 'toast']));

    const usedIds = new Set();
    for (const [el, kind] of targets) {
      const r = el.getBoundingClientRect();
      if (r.width < 16 || r.height < 16) continue;
      const cs = getComputedStyle(el);
      const rad = parseFloat(cs.borderTopLeftRadius) || 0;
      const fid = getOrCreateSurfaceFilter(kind, r.width, r.height, rad);
      usedIds.add(fid);
      if (el.dataset.lgFid !== fid) {
        const sat = kind === 'header' || kind === 'footer' ? '150%' : (kind === 'drawer' ? '165%' : '155%');
        const val = `url(#${fid}) saturate(${sat})`;
        el.style.setProperty('-webkit-backdrop-filter', val, 'important');
        el.style.setProperty('backdrop-filter', val, 'important');
        el.dataset.lgFid = fid;
      }
    }
    pruneSurfaceCache(usedIds);
  }

  /* ===== 4. Durum, Ayarlar & Kalıcılık ===== */
  const K_STATE = 'lg_v6_tabs_state';
  const BG_PRESETS = {
    tema:    ['Panel tonları', null,      null,      null],
    gece:    ['Sakin mavi',    '#38BDF8', '#6366F1', '#0EA5E9'],
    okyanus: ['Okyanus',       '#14B8A6', '#0284C7', '#6366F1'],
    aurora:  ['Aurora',        '#14B8A6', '#8B5CF6', '#F43F5E'],
    sicak:   ['Sıcak ton',     '#F59E0B', '#D97706', '#C27849'],
    duz:     ['Düz sade',      null,      null,      null]
  };
  for (const k in BG_PRESETS) bgSelect.add(new Option(BG_PRESETS[k][0], k));

  const state = {
    refraction: 30,
    dispersion: 8,
    opacity: 34,
    bg: 'tema'
  };
  try {
    const saved = JSON.parse(localStorage.getItem(K_STATE) || 'null');
    if (saved && typeof saved === 'object') {
      if (Number.isFinite(saved.refraction)) state.refraction = Math.max(10, Math.min(58, saved.refraction));
      if (Number.isFinite(saved.dispersion)) state.dispersion = Math.max(0, Math.min(16, saved.dispersion));
      if (Number.isFinite(saved.opacity)) state.opacity = Math.max(12, Math.min(88, saved.opacity));
      if (BG_PRESETS[saved.bg]) state.bg = saved.bg;
    }
  } catch (e) {}

  const saveState = () => {
    try { localStorage.setItem(K_STATE, JSON.stringify(state)); } catch (e) {}
  };

  function applyAllOpticalScales() {
    const rimA = Math.max(0.55, Math.min(1, 0.58 + (state.refraction / 58) * 0.42));
    root.style.setProperty('--lg-rim-a', rimA.toFixed(2));

    if (!isChromium) return;
    if (pillDr && pillDg && pillDb) {
      const r = Math.round(state.refraction);
      const d = Math.round(state.dispersion);
      pillDr.setAttribute('scale', String(r + d));
      pillDg.setAttribute('scale', String(r));
      pillDb.setAttribute('scale', String(Math.max(0, r - d)));
    }
    for (const rec of surfaceCache.values()) {
      const sc = getSurfaceScaleValues(rec.kind);
      rec.dR.setAttribute('scale', String(sc.r));
      rec.dG.setAttribute('scale', String(sc.g));
      rec.dB.setAttribute('scale', String(sc.b));
    }
  }

  function applyBg() {
    const p = BG_PRESETS[state.bg] || BG_PRESETS.tema;
    for (let i = 1; i <= 3; i++) {
      if (p[i]) root.style.setProperty('--b' + i, p[i]);
      else root.style.removeProperty('--b' + i);
    }
    root.classList.toggle('lg-solid-bg', state.bg === 'duz');
    bgSelect.value = state.bg;
  }
  function applyOpacity() {
    root.style.setProperty('--g', state.opacity + '%');
    opRange.value = String(state.opacity);
  }

  refrRange.value = String(state.refraction);
  dispRange.value = String(state.dispersion);
  applyBg();
  applyOpacity();
  applyAllOpticalScales();

  dockToggle.addEventListener('click', () => {
    dock.classList.toggle('collapsed');
    scheduleGlassSurfaces();
  });
  refrRange.addEventListener('input', () => {
    state.refraction = +refrRange.value;
    applyAllOpticalScales();
    saveState();
  });
  dispRange.addEventListener('input', () => {
    state.dispersion = +dispRange.value;
    applyAllOpticalScales();
    saveState();
  });
  opRange.addEventListener('input', () => {
    state.opacity = +opRange.value;
    applyOpacity();
    saveState();
  });
  bgSelect.addEventListener('change', () => {
    state.bg = bgSelect.value;
    applyBg();
    saveState();
  });

  /* ===== 5. Pürüzsüz, Sarsıntısız Baloncuk Geçiş Motoru ===== */
  let curL = 0, curW = 160, curH = 40;
  let initialized = false;
  let shrinkMapTimer = 0;

  let isScrubbing = false;
  let activePointerId = null;
  let downX = 0;
  let grabOffset = 0;
  let scrubL = 0;
  let suppressNextClick = false;
  let hotTab = null;

  function getShellPadding() {
    const cs = getComputedStyle(shell);
    return {
      l: parseFloat(cs.paddingLeft) || 4,
      t: parseFloat(cs.paddingTop) || 4
    };
  }

  function getTabRect(tabEl) {
    const pad = getShellPadding();
    const left = pad.l + tabEl.offsetLeft - tabsEl.scrollLeft;
    const width = tabEl.offsetWidth;
    const height = tabEl.offsetHeight;
    return { left, right: left + width, width, height, top: pad.t + tabEl.offsetTop };
  }

  function applyPillGeometry(left, width, height, instant) {
    pill.classList.toggle('is-instant', !!instant);
    pill.style.width = width.toFixed(1) + 'px';
    pill.style.height = height.toFixed(1) + 'px';
    pill.style.transform = `translate3d(${left.toFixed(1)}px, 0, 0)`;
    if (instant) {
      pill.offsetWidth;
      pill.classList.remove('is-instant');
    }
  }

  function syncPill(animate) {
    if (!shell || !tabsEl || !pill) return;
    const active = tabsEl.querySelector('.tab.on');
    if (!active) return;
    const tr = getTabRect(active);
    if (tr.width < 10 || tr.height < 10) return;

    const pad = getShellPadding();
    pill.style.top = (tr.top || pad.t) + 'px';

    if (
      initialized &&
      !isScrubbing &&
      Math.abs(tr.left - curL) < 0.5 &&
      Math.abs(tr.width - curW) < 0.5 &&
      Math.abs(tr.height - curH) < 0.5
    ) {
      return;
    }

    const useInstant = !initialized || !animate || !fxEnabled();
    clearTimeout(shrinkMapTimer);

    if (useInstant || tr.width >= mapW || Math.abs(tr.height - mapH) > 2) {
      ensurePillMap(tr.width, tr.height);
    } else {
      shrinkMapTimer = setTimeout(() => ensurePillMap(curW, curH), 320);
    }

    curL = tr.left;
    curW = tr.width;
    curH = tr.height;
    initialized = true;
    pill.classList.add('is-visible');
    applyPillGeometry(curL, curW, curH, useInstant);
  }

  /* ===== 6. render() & applyDesign() Sarmalayıcıları ===== */
  if (typeof window.render === 'function') {
    const _origRender = window.render;
    window.render = function () {
      const out = _origRender.apply(this, arguments);
      syncPill(true);
      scheduleGlassSurfaces();
      return out;
    };
  }
  if (typeof window.applyDesign === 'function') {
    const _origApplyDesign = window.applyDesign;
    window.applyDesign = function () {
      const out = _origApplyDesign.apply(this, arguments);
      scheduleGlassSurfaces();
      return out;
    };
  }

  /* ===== 7. Doğrudan Sürükleyerek Sekme Değiştirme ===== */
  function clearHotTab() {
    if (hotTab) {
      hotTab.classList.remove('lg-scrub-hot');
      hotTab = null;
    }
  }
  function findNearestTab(centerX) {
    const list = Array.from(tabsEl.querySelectorAll('.tab'));
    let best = null, bestDist = Infinity;
    for (const el of list) {
      const r = getTabRect(el);
      const dist = Math.abs((r.left + r.right) * 0.5 - centerX);
      if (dist < bestDist) {
        bestDist = dist;
        best = el;
      }
    }
    return best;
  }

  shell.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !tabsEl.querySelector('.tab')) return;
    activePointerId = e.pointerId;
    downX = e.clientX;
    isScrubbing = false;
    suppressNextClick = false;

    const sRect = shell.getBoundingClientRect();
    const localX = e.clientX - sRect.left;
    if (localX >= curL && localX <= curL + curW) {
      grabOffset = localX - curL;
    } else {
      grabOffset = curW * 0.5;
    }
  });

  shell.addEventListener('pointermove', (e) => {
    if (activePointerId !== e.pointerId) return;
    const dx = e.clientX - downX;
    if (!isScrubbing) {
      if (Math.abs(dx) < 6) return;
      isScrubbing = true;
      suppressNextClick = true;
      shell.classList.add('is-scrubbing');
      pill.classList.add('is-instant');
      try { shell.setPointerCapture(e.pointerId); } catch (err) {}
    }

    const sRect = shell.getBoundingClientRect();
    const pad = getShellPadding();
    const maxL = Math.max(pad.l, shell.clientWidth - pad.l - curW);
    const rawL = (e.clientX - sRect.left) - grabOffset;
    scrubL = Math.max(pad.l, Math.min(maxL, rawL));

    pill.style.transform = `translate3d(${scrubL.toFixed(1)}px, 0, 0)`;

    const nearest = findNearestTab(scrubL + curW * 0.5);
    if (nearest !== hotTab) {
      clearHotTab();
      if (nearest) {
        nearest.classList.add('lg-scrub-hot');
        hotTab = nearest;
      }
    }
  });

  function endScrub(e) {
    if (activePointerId !== e.pointerId) return;
    activePointerId = null;
    if (!isScrubbing) return;
    isScrubbing = false;
    shell.classList.remove('is-scrubbing');
    curL = scrubL;
    pill.offsetWidth;
    pill.classList.remove('is-instant');
    const chosen = hotTab || findNearestTab(scrubL + curW * 0.5);
    clearHotTab();
    if (chosen) {
      suppressNextClick = false;
      chosen.click();
    } else {
      syncPill(true);
    }
  }
  shell.addEventListener('pointerup', endScrub);
  shell.addEventListener('pointercancel', endScrub);

  shell.addEventListener('click', (e) => {
    if (suppressNextClick) {
      suppressNextClick = false;
      e.stopPropagation();
      e.preventDefault();
    }
  }, true);

  tabsEl.addEventListener('scroll', () => {
    if (!isScrubbing) syncPill(false);
  }, { passive: true });

  /* ===== 8. Başlat, Dinamik Gözlemciler & Yeniden Boyutlandırma ===== */
  requestAnimationFrame(() => {
    syncPill(false);
    refreshAllGlassSurfaces();
  });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      syncPill(false);
      scheduleGlassSurfaces();
    });
  }

  let rTimer = 0;
  function handleResize() {
    clearTimeout(rTimer);
    rTimer = setTimeout(() => {
      syncPill(false);
      scheduleGlassSurfaces();
    }, 80);
  }
  addEventListener('resize', handleResize, { passive: true });

  if (window.ResizeObserver) {
    const ro = new ResizeObserver(() => {
      if (!isScrubbing) syncPill(false);
      scheduleGlassSurfaces();
    });
    ro.observe(shell);
    const mainEl = document.querySelector('main');
    if (mainEl) ro.observe(mainEl);
    const hdrEl = document.querySelector('header');
    if (hdrEl) ro.observe(hdrEl);
    if (dock) ro.observe(dock);
  }

  if (window.MutationObserver && isChromium) {
    const mo = new MutationObserver(() => scheduleGlassSurfaces());
    ['dt', 'ai', 'dsg', 'modal'].forEach(id => {
      const el = document.getElementById(id);
      if (el) mo.observe(el, { attributes: true, attributeFilter: ['class'] });
    });
    const toastsEl = document.getElementById('toasts');
    if (toastsEl) mo.observe(toastsEl, { childList: true });
  }
})();
