import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  fetchCloudPopDesigns,
  saveCloudPopDesign,
  deleteCloudPopDesign
} from '../utils/cloudQuoteService';

const SAVED_POPS_KEY = 'saved_pops_v1';

function formatNowShort() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
}

function serializePopImage(img, maxDim = 900) {
  if (!img || !img.naturalWidth || !img.naturalHeight) return null;
  try {
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    // 투명 배경 PNG 유지 시 크기가 작으면 PNG, 아니면 경량 JPEG 0.85
    const pngUrl = cv.toDataURL('image/png');
    if (pngUrl.length <= 280000) return pngUrl;
    const cvJpg = document.createElement('canvas');
    cvJpg.width = w;
    cvJpg.height = h;
    const ctxJpg = cvJpg.getContext('2d');
    ctxJpg.fillStyle = '#ffffff';
    ctxJpg.fillRect(0, 0, w, h);
    ctxJpg.drawImage(img, 0, 0, w, h);
    return cvJpg.toDataURL('image/jpeg', 0.85);
  } catch (_) {
    return null;
  }
}

const VERSION = 'v5.1 PC 파일판 (2026-12-27)';
const STORE = {
  name: '삼성스토어 진주',
  footerBrand: '삼성스토어 진주 / 갤러리아 진주',
  slogan: '우리 집에 맞는 가전, 상담부터 설치까지',
  footer: '자세한 구매 조건은 매장 담당자에게 문의해 주세요.'
};
const DEFAULT_MONTHLY = {
  month: '2027년 1월',
  headline: '새해 맞이 가전 혜택전',
  subcopy: '결혼 · 이사 · 입주 고객을 위한 특별 제안',
  period: '2027.01.01 ~ 01.31',
  benefits: '행사 혜택 1 (이달 내용 입력)\n행사 혜택 2 (이달 내용 입력)',
  notice: '혜택가는 결제 수단·구매 조건에 따라 달라질 수 있습니다. 재고 및 행사 사정에 따라 조기 종료될 수 있습니다.',
  gold: '#e3c27a'
};
const MF = {
  month: '행사 월',
  headline: '큰 제목',
  subcopy: '부제',
  period: '행사 기간',
  benefits: '혜택 (줄바꿈)',
  notice: '유의사항',
  gold: '포인트 색상'
};
const FONT_STACK = "'Noto Sans KR','Malgun Gothic',sans-serif";

const POP_THEME_PRESETS = [
  {
    id: 'navy',
    label: '삼성 네이비',
    top: '#0b1438',
    mid: '#14225a',
    bot: '#080d26',
    accent: '#e3c27a'
  },
  {
    id: 'crimson',
    label: '신년 레드골드',
    top: '#2e0712',
    mid: '#5b1024',
    bot: '#1c040b',
    accent: '#f3ce78'
  },
  {
    id: 'wedding',
    label: '웨딩 로즈',
    top: '#251022',
    mid: '#4a1f3d',
    bot: '#170916',
    accent: '#f2c6c2'
  },
  {
    id: 'summer',
    label: '아쿠아 블루',
    top: '#061c36',
    mid: '#0d3b66',
    bot: '#041224',
    accent: '#7dd3fc'
  }
];

const POP_BG_STYLE_DEFAULTS = {
  cinematic: { label: '시네마틱 비네팅 (추천)', blur: 3, dim: 35 },
  ambient: { label: '엠비언트 블러 (텍스트·잡티 제거)', blur: 18, dim: 40 },
  banner: { label: '상단 배너 페이드 (하단 그라데이션)', blur: 0, dim: 20 },
  raw: { label: '원본 이미지 + 균일 명암', blur: 0, dim: 35 }
};

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function rgbToHex(r, g, b) {
  const to = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

function hexToRgba(hex, alpha) {
  const clean = String(hex || '#0b1438').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((ch) => ch + ch).join('') : clean;
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return `rgba(11, 20, 56, ${alpha})`;
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb(h, s, l) {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const hue2rgb = (p, q, t) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255)
  ];
}

function extractThemePalette(img) {
  const fallback = {
    primaryDark: '#0b1438',
    midTone: '#14225a',
    accentColor: '#e3c27a',
    recommendedDim: 35
  };
  if (!img || !img.naturalWidth || !img.naturalHeight) return fallback;
  try {
    const size = 48;
    const cv = document.createElement('canvas');
    cv.width = size;
    cv.height = size;
    const ctx = cv.getContext('2d');
    ctx.drawImage(img, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size).data;

    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let sumLum = 0;
    let count = 0;
    const buckets = Array.from({ length: 12 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 128) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      sumR += r;
      sumG += g;
      sumB += b;
      sumLum += lum;
      count += 1;

      const [h, s, l] = rgbToHsl(r, g, b);
      if (s > 0.14 && l > 0.08 && l < 0.94) {
        const idx = Math.floor(h * 12) % 12;
        const w = s * (1 - Math.abs(l - 0.5));
        buckets[idx].w += w;
        buckets[idx].r += r * w;
        buckets[idx].g += g * w;
        buckets[idx].b += b * w;
      }
    }

    if (!count) return fallback;
    const avgLum = sumLum / count;
    const avgR = sumR / count;
    const avgG = sumG / count;
    const avgB = sumB / count;

    let bestBucket = null;
    for (const bk of buckets) {
      if (bk.w > 0 && (!bestBucket || bk.w > bestBucket.w)) bestBucket = bk;
    }

    const domR = bestBucket ? bestBucket.r / bestBucket.w : avgR;
    const domG = bestBucket ? bestBucket.g / bestBucket.w : avgG;
    const domB = bestBucket ? bestBucket.b / bestBucket.w : avgB;
    const [dh, ds] = rgbToHsl(domR, domG, domB);

    const [pr, pg, pb] = hslToRgb(dh, clamp(ds * 0.72, 0.18, 0.62), 0.11);
    const [mr, mg, mb] = hslToRgb(dh, clamp(ds * 0.78, 0.2, 0.68), 0.23);

    // 포인트 색상은 어두운 배경 위에서 잘 보이도록 채도와 명도를 보정
    let accentH = dh;
    let accentS = ds < 0.18 ? 0.58 : clamp(ds * 0.95, 0.45, 0.85);
    if (ds < 0.18) accentH = 0.11; // 무채색 배경은 고급 골드 계열로 보정
    const [ar, ag, ab] = hslToRgb(accentH, accentS, 0.72);

    const recommendedDim = clamp(Math.round((avgLum * 55 + 18) / 5) * 5, 25, 70);
    return {
      primaryDark: rgbToHex(pr, pg, pb),
      midTone: rgbToHex(mr, mg, mb),
      accentColor: rgbToHex(ar, ag, ab),
      recommendedDim
    };
  } catch (_) {
    return fallback;
  }
}

const createEmptyItem = () => ({
  model: '',
  name: '',
  was: '',
  price: '',
  label: '행사가',
  cond: '',
  qty: '1',
  sub: false,
  fee: '',
  months: ''
});

const num = (v) => Number(String(v ?? '').replace(/\D/g, '')) || 0;
const w_ = (v) => `${v.toLocaleString('ko-KR')}원`;
const modelKey = (s) => String(s ?? '').trim().toUpperCase();
const validModelKey = (k) => /^[A-Z0-9][A-Z0-9-]{3,29}$/.test(k);

const loadImg = (src) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

/* ---- IndexedDB (원본 jinjuPop v1 스토어 's' 100% 호환) ---- */
function openJinjuPopDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open('jinjuPop', 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains('s')) {
        req.result.createObjectStore('s');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbOp(dbPromise, mode, fn) {
  const d = await dbPromise;
  return new Promise((resolve, reject) => {
    const tx = d.transaction('s', mode);
    const req = fn(tx.objectStore('s'));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

/* ---- 그리기 (단위 mm, 297 x 420 A3) ---- */
function setFont(c, s, w) {
  c.font = `${w} ${s}px ${FONT_STACK}`;
}

function drawLine(c, t, x, y, s, w, max, color, align = 'center') {
  if (!t) return;
  setFont(c, s, w);
  const tw = c.measureText(t).width;
  if (tw > max) {
    s *= max / tw;
    setFont(c, s, w);
  }
  c.fillStyle = color;
  c.textAlign = align;
  c.fillText(t, x, y);
}

function wrapText(c, text, max) {
  const out = [];
  for (const p of String(text ?? '').split('\n')) {
    let cur = '';
    for (const word of p.split(' ')) {
      const n = cur ? `${cur} ${word}` : word;
      if (c.measureText(n).width <= max) {
        cur = n;
        continue;
      }
      if (cur) out.push(cur);
      cur = '';
      for (const ch of word) {
        if (c.measureText(cur + ch).width > max) {
          out.push(cur);
          cur = '';
        }
        cur += ch;
      }
    }
    out.push(cur);
  }
  return out;
}

function drawBlock(c, text, x, y, max, h, s, w, color) {
  let l;
  for (;;) {
    setFont(c, s, w);
    l = wrapText(c, text, max);
    if (l.length * s * 1.45 <= h || s < 1.5) break;
    s *= 0.94;
  }
  c.fillStyle = color;
  c.textAlign = 'left';
  l.forEach((t, i) => c.fillText(t, x, y + s + i * s * 1.45));
}

function drawBox(c, x, y, w, h, r) {
  c.beginPath();
  if (typeof c.roundRect === 'function') {
    c.roundRect(x, y, w, h, r);
    return;
  }
  const rr = Math.min(r, w / 2, h / 2);
  c.moveTo(x + rr, y);
  c.arcTo(x + w, y, x + w, y + h, rr);
  c.arcTo(x + w, y + h, x, y + h, rr);
  c.arcTo(x, y + h, x, y, rr);
  c.arcTo(x, y, x + w, y, rr);
  c.closePath();
}

function drawPicture(c, img, x, y, w, h) {
  if (!img) {
    drawLine(c, '제품 이미지', x + w / 2, y + h / 2, 6, 400, w, '#999');
    return;
  }
  const k = Math.min(w / img.naturalWidth, h / img.naturalHeight);
  const dw = img.naturalWidth * k;
  const dh = img.naturalHeight * k;
  c.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function drawCentered(c, text, x, y, w, s, wt, color, maxLines = 2) {
  if (!text) return;
  let l;
  for (;;) {
    setFont(c, s, wt);
    l = wrapText(c, text, w);
    if (l.length <= maxLines || s < 2) break;
    s *= 0.93;
  }
  c.fillStyle = color;
  c.textAlign = 'center';
  l.forEach((t, i) => c.fillText(t, x, y + i * s * 1.3));
}

function drawItemTexts(c, it, cx, y, w, k, isSubPkg = false) {
  const q = num(it.qty) || 1;
  const many = q > 1 ? ` × ${q}대` : '';
  drawLine(c, it.name + many, cx, y + 8 * k, 8 * k, 900, w, '#10162f');
  drawLine(c, it.model.toUpperCase(), cx, y + 14.5 * k, 4.6 * k, 400, w, '#6a7086');
  if (num(it.was)) {
    drawLine(c, `정상가 ${w_(num(it.was))}`, cx, y + 23 * k, 6.4 * k, 700, w, '#24306b');
  }
  if (it.sub && num(it.fee)) {
    drawLine(
      c,
      `월 ${w_(num(it.fee))}${num(it.months) ? ` · ${num(it.months)}개월` : ''}`,
      cx,
      y + (num(it.was) ? 31 : 23) * k,
      6.4 * k,
      900,
      w,
      '#c4161c'
    );
  } else if (it.sub && isSubPkg) {
    drawLine(
      c,
      '패키지 구독 포함',
      cx,
      y + (num(it.was) ? 31 : 23) * k,
      6.1 * k,
      900,
      w,
      '#c4161c'
    );
  }
}

function drawSubBadge(c, x, y) {
  c.fillStyle = '#c4161c';
  drawBox(c, x, y, 19, 8.5, 4.25);
  c.fill();
  drawLine(c, '구독', x + 9.5, y + 6.2, 5, 900, 16, '#fff');
}

function drawStrike(c, t, x, y, s, wt, max, color) {
  drawLine(c, t, x, y, s, wt, max, color);
  setFont(c, s, wt);
  const tw = Math.min(c.measureText(t).width, max);
  c.fillStyle = '#b3261e';
  c.fillRect(x - tw / 2, y - s * 0.36, tw, 0.8);
}

// 공식 Samsung 워드마크 SVG path (simple-icons/samsung, viewBox 0 0 24 24)
const SAMSUNG_WORDMARK_PATH =
  'M19.8166 10.2808l.0459 2.6934h-.023l-.7793-2.6934h-1.2837v3.3925h.8481l-.0458-2.785h.023l.8366 2.785h1.2264v-3.3925zm-16.149 0l-.6418 3.427h.9284l.4699-3.1175h.0229l.4585 3.1174h.9169l-.6304-3.4269zm5.1805 0l-.424 2.6132h-.023l-.424-2.6132H6.5788l-.0688 3.427h.8596l.023-3.0832h.0114l.573 3.0831h.8711l.5731-3.083h.023l.0228 3.083h.8596l-.0802-3.4269zm-7.2664 2.4527c.0343.0802.0229.1949.0114.2522-.0229.1146-.1031.2292-.3324.2292-.2177 0-.3438-.126-.3438-.3095v-.3323H0v.2636c0 .7679.6074.9971 1.2493.9971.6189 0 1.1346-.2178 1.2149-.7794.0458-.298.0114-.4928 0-.5616-.1605-.722-1.467-.9283-1.5588-1.3295-.0114-.0688-.0114-.1375 0-.1834.023-.1146.1032-.2292.3095-.2292.2063 0 .321.126.321.3095v.2063h.8595v-.2407c0-.745-.6762-.8596-1.1576-.8596-.6074 0-1.1117.2063-1.2034.7564-.023.149-.0344.2866.0114.4585.1376.7106 1.364.9169 1.5358 1.3524m11.152 0c.0343.0803.0228.1834.0114.2522-.023.1146-.1032.2292-.3324.2292-.2178 0-.3438-.126-.3438-.3095v-.3323h-.917v.2636c0 .7564.596.9857 1.2379.9857.6189 0 1.1232-.2063 1.2034-.7794.0459-.298.0115-.4814 0-.5616-.1375-.7106-1.4327-.9284-1.5243-1.318-.0115-.0688-.0115-.1376 0-.1835.0229-.1146.1031-.2292.3094-.2292.1948 0 .321.126.321.3095v.2063h.848v-.2407c0-.745-.6647-.8596-1.146-.8596-.6075 0-1.1004.1948-1.192.7564-.023.149-.023.2866.0114.4585.1376.7106 1.341.9054 1.513 1.3524m2.8882.4585c.2407 0 .3094-.1605.3323-.2522.0115-.0343.0115-.0917.0115-.126v-2.533h.871v2.4642c0 .0688 0 .1948-.0114.2292-.0573.6419-.5616.8482-1.192.8482-.6303 0-1.1346-.2063-1.192-.8482 0-.0344-.0114-.1604-.0114-.2292v-2.4642h.871v2.533c0 .0458 0 .0916.0115.126 0 .0917.0688.2522.3095.2522m7.1518-.0344c.2522 0 .3324-.1605.3553-.2522.0115-.0343.0115-.0917.0115-.126v-.4929h-.3553v-.5043H24v.917c0 .0687 0 .1145-.0115.2292-.0573.6303-.596.8481-1.2034.8481-.6075 0-1.1461-.2178-1.2034-.8481-.0115-.1147-.0115-.1605-.0115-.2293v-1.444c0-.0574.0115-.172.0115-.2293.0802-.6419.596-.8482 1.2034-.8482s1.1347.2063 1.2034.8482c.0115.1031.0115.2292.0115.2292v.1146h-.8596v-.1948s0-.0803-.0115-.1261c-.0114-.0802-.0802-.2521-.3438-.2521-.2521 0-.321.1604-.3438.2521-.0115.0458-.0115.1032-.0115.1605v1.5702c0 .0458 0 .0916.0115.126 0 .0917.0917.2522.3323.2522';

function drawSamsungLogo(c, x, topY, targetWidth = 52, color = '#ffffff', withShadow = false) {
  const scale = targetWidth / 24;
  c.save();
  if (withShadow) {
    c.shadowColor = 'rgba(0, 0, 0, 0.45)';
    c.shadowBlur = 1.5;
    c.shadowOffsetY = 0.35;
  }
  c.fillStyle = color;
  c.translate(x, topY - 10.17 * scale);
  c.scale(scale, scale);
  if (typeof Path2D !== 'undefined') {
    const path = new Path2D(SAMSUNG_WORDMARK_PATH);
    c.fill(path);
  } else {
    c.font = `900 3.4px 'Arial','Noto Sans KR',sans-serif`;
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    c.fillText('SAMSUNG', 0, 13.6);
  }
  c.restore();
}

function drawBenefitsCentered(c, text, x, y, maxW, boxH, startSize, wt, color, bulletColor) {
  const rawLines = String(text || '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  if (rawLines.length === 0) return;

  const formatted = rawLines.map((line) =>
    /^[•·\-★✓✔※▶▷①②③④⑤⑥⑦⑧⑨⑩]/.test(line) ? line : `• ${line}`
  );

  let s = startSize;
  let allLines = [];
  for (;;) {
    setFont(c, s, wt);
    allLines = [];
    for (const para of formatted) {
      const wrapped = wrapText(c, para, maxW);
      wrapped.forEach((wl, wi) => {
        allLines.push({ text: wl, isFirst: wi === 0 });
      });
    }
    const lineH = s * 1.48;
    if (allLines.length * lineH <= boxH || s <= 2.4) break;
    s *= 0.94;
  }

  const lineH = s * 1.48;
  const totalH = allLines.length * lineH;
  const startY = y + Math.max(0, (boxH - totalH) / 2) + s * 0.88;
  c.textAlign = 'left';
  setFont(c, s, wt);
  allLines.forEach((row, idx) => {
    const drawY = startY + idx * lineH;
    if (row.isFirst && row.text.startsWith('• ')) {
      c.fillStyle = bulletColor;
      c.fillText('•', x, drawY);
      c.fillStyle = color;
      c.fillText(row.text.slice(2), x + c.measureText('• ').width, drawY);
    } else {
      c.fillStyle = color;
      c.fillText(row.text, x, drawY);
    }
  });
}

function drawPanel(c, x, w, p, gold) {
  const y = 241;
  const h = 100;
  const cx = x + w / 2;
  const g = c.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, '#fffdf6');
  g.addColorStop(0.55, '#fff4d4');
  g.addColorStop(1, '#f1dba0');
  c.fillStyle = g;
  drawBox(c, x, y, w, h, 5);
  c.fill();
  c.strokeStyle = gold;
  c.lineWidth = 1.1;
  c.stroke();
  c.strokeStyle = 'rgba(255,255,255,0.6)';
  c.lineWidth = 0.45;
  drawBox(c, x + 1.2, y + 1.2, w - 2.4, h - 2.4, 4);
  c.stroke();

  const hasSubTop = Boolean(p.subTop);
  const hasCare = Boolean(p.care);
  const hasCash = Boolean(p.cash);

  if (p.top) {
    (p.struck ? drawStrike : drawLine)(
      c,
      p.top,
      cx,
      y + 10.5,
      hasSubTop ? 7.8 : 8.5,
      700,
      w - 14,
      '#4a5072'
    );
  }
  drawLine(
    c,
    p.label,
    cx,
    y + (hasSubTop ? 20.5 : 24),
    hasSubTop ? 8.2 : 8.8,
    900,
    w - 12,
    '#10162f'
  );
  if (hasSubTop) {
    c.fillStyle = 'rgba(196, 22, 28, 0.1)';
    drawBox(c, x + 8, y + 24.5, w - 16, 8.2, 4.1);
    c.fill();
    c.strokeStyle = 'rgba(196, 22, 28, 0.28)';
    c.lineWidth = 0.45;
    c.stroke();
    drawLine(c, p.subTop, cx, y + 30.6, w > 200 ? 6.2 : 5.0, 900, w - 22, '#b3261e');
  }

  if (p.price) {
    const n = p.price.toLocaleString('ko-KR');
    const pre = p.prefix || '';
    const priceY = hasSubTop ? y + 52.5 : y + 49;
    let sz = hasSubTop ? (w > 200 ? 25.5 : 21) : w > 200 ? 29.5 : 24.5;
    const measure = () => {
      setFont(c, sz, 900);
      const a = c.measureText(n).width;
      setFont(c, sz * 0.45, 900);
      return { a, b: pre ? c.measureText(pre).width + 2 : 0, u: c.measureText('원').width };
    };
    let v = measure();
    const need = v.a + v.b + v.u + 1.5;
    if (need > w - 14) {
      sz *= (w - 14) / need;
      v = measure();
    }
    let left = cx - (v.b + v.a + v.u + 1.5) / 2;
    c.textAlign = 'left';
    c.fillStyle = '#0b1438';
    if (pre) {
      setFont(c, sz * 0.45, 900);
      c.fillText(pre, left, priceY);
      left += v.b;
    }
    setFont(c, sz, 900);
    c.fillText(n, left, priceY);
    fontUnitDraw(c, sz, left + v.a + 1.5, priceY);
  }

  if (p.pill) {
    const pillY = y + 58;
    const pillH = 14.5;
    c.fillStyle = p.pillColor;
    drawBox(c, x + 7, pillY, w - 14, pillH, pillH / 2);
    c.fill();
    drawLine(
      c,
      p.pill,
      cx,
      pillY + pillH * 0.69,
      w > 200 ? 8.8 : 6.9,
      900,
      w - 22,
      '#fff'
    );
  }

  if (hasCare && hasCash) {
    drawLine(c, p.care, cx, y + 80.5, w > 200 ? 6.0 : 4.8, 900, w - 12, '#1428a0');
    drawLine(c, p.cash, cx, y + 87.8, w > 200 ? 6.3 : 5.0, 900, w - 12, '#c4161c');
  } else if (hasCare) {
    c.fillStyle = 'rgba(20, 40, 160, 0.08)';
    drawBox(c, x + 8, y + 76, w - 16, 11, 5.5);
    c.fill();
    c.strokeStyle = 'rgba(20, 40, 160, 0.24)';
    c.lineWidth = 0.45;
    c.stroke();
    drawLine(c, p.care, cx, y + 83.6, w > 200 ? 6.6 : 5.0, 900, w - 22, '#1428a0');
  } else if (hasCash) {
    drawLine(c, p.cash, cx, y + 83.5, w > 200 ? 7.0 : 5.5, 900, w - 12, '#c4161c');
  }

  drawCentered(c, p.cond, cx, y + 95.8, w - 10, w > 200 ? 4.3 : 3.9, 600, '#3c4263', 1);
}

function fontUnitDraw(c, sz, x, y) {
  setFont(c, sz * 0.45, 900);
  c.fillText('원', x, y);
}

function cashText(v, price) {
  const n = num(v);
  return n ? `+ 캐시백 ${w_(n)}${price > n ? `  (반영 시 ${w_(price - n)})` : ''}` : '';
}

function calcTotal(items, count, pkgPrice, subPkgFee = '', subPkgMonths = '', subCardDisc = '') {
  const list = items.slice(0, count);
  const q = (i) => num(i.qty) || 1;
  const gen = list.filter((i) => !i.sub);
  const subs = list.filter((i) => i.sub);

  const sum = gen.every((i) => num(i.was)) ? gen.reduce((a, i) => a + num(i.was) * q(i), 0) : 0;
  const pkg = gen.length ? num(pkgPrice) : 0;
  const save = sum && pkg && sum > pkg ? sum - pkg : 0;

  const subSum = subs.reduce((a, i) => a + num(i.was) * q(i), 0);
  const subAllWasEntered = subs.length > 0 && subs.every((i) => num(i.was) > 0);
  const pkgSubFeeNum = num(subPkgFee);
  const pkgSubMonthsNum = num(subPkgMonths);
  const distinctItemMonths = [...new Set(subs.map((i) => num(i.months)).filter((v) => v > 0))];
  const isSubPkgMode = subs.length > 0 && pkgSubFeeNum > 0;

  let month = 0;
  let all = 0;
  let effectiveMonths = 0;
  let mixedTerm = false;

  if (isSubPkgMode) {
    month = pkgSubFeeNum;
    effectiveMonths = pkgSubMonthsNum || (distinctItemMonths.length === 1 ? distinctItemMonths[0] : 0);
    all = effectiveMonths > 0 ? month * effectiveMonths : 0;
  } else if (subs.length > 0) {
    const ok = subs.every((i) => num(i.fee) && num(i.months));
    month = ok ? subs.reduce((a, i) => a + num(i.fee) * q(i), 0) : 0;
    all = ok ? subs.reduce((a, i) => a + num(i.fee) * num(i.months) * q(i), 0) : 0;
    mixedTerm = distinctItemMonths.length > 1;
    effectiveMonths = distinctItemMonths.length === 1 ? distinctItemMonths[0] : 0;
  }

  const cardMonthly = subs.length > 0 ? num(subCardDisc) : 0;
  const finalMonth = month > 0 ? Math.max(0, month - cardMonthly) : 0;
  const cardTotal = cardMonthly > 0 && effectiveMonths > 0 ? cardMonthly * effectiveMonths : 0;
  const finalAll = all > 0 ? Math.max(0, all - cardTotal) : 0;

  const displayMonth = cardMonthly > 0 && month > 0 ? finalMonth : month;
  const displayAll = cardTotal > 0 && all > 0 ? finalAll : all;
  const subSaveBase = subSum > 0 && all > 0 && subSum > all ? subSum - all : 0;
  const subSaveFinal = subSum > 0 && displayAll > 0 && subSum > displayAll ? subSum - displayAll : 0;
  const subPctFinal = subSaveFinal > 0 ? Math.floor((subSaveFinal / subSum) * 100) : 0;

  return {
    gen: gen.length,
    subs: subs.length,
    sum,
    pkg,
    save,
    pct: save ? Math.floor((save / sum) * 100) : 0,
    isSubPkgMode,
    subSum,
    subAllWasEntered,
    month,
    all,
    effectiveMonths,
    mixedTerm,
    cardMonthly,
    cardTotal,
    finalMonth,
    finalAll,
    displayMonth,
    displayAll,
    subSaveBase,
    subSaveFinal,
    subPctFinal
  };
}

function drawPopCanvas(cv, width, state, images, themeBgImg = null) {
  cv.width = width;
  cv.height = Math.round((width * 420) / 297);
  const c = cv.getContext('2d');
  c.scale(width / 297, width / 297);

  const {
    monthly,
    count,
    items,
    pkgName,
    pkgPrice,
    pkgCash,
    pkgCond,
    subPkgFee,
    subPkgMonths,
    subCardDisc,
    subIncludeCare,
    subCareText,
    subCash,
    subCond,
    themePreset = 'navy',
    themeBgStyle = 'cinematic',
    themeBgBlur = 3,
    themeBgDim = 35,
    themeBgFit = 'cover',
    themePalette = null
  } = state;
  const isSubPkg = num(subPkgFee) > 0;
  const presetObj = POP_THEME_PRESETS.find((p) => p.id === themePreset) || POP_THEME_PRESETS[0];
  const gold = monthly.gold || presetObj.accent || '#e3c27a';
  const baseDark = themePalette?.primaryDark || presetObj.top;
  const baseMid = themePalette?.midTone || presetObj.mid;
  const baseBot = themePalette?.primaryDark || presetObj.bot;

  const bg = c.createLinearGradient(0, 0, 0, 420);
  bg.addColorStop(0, themeBgImg ? baseDark : presetObj.top);
  bg.addColorStop(0.5, themeBgImg ? baseMid : presetObj.mid);
  bg.addColorStop(1, themeBgImg ? baseBot : presetObj.bot);
  c.fillStyle = bg;
  c.fillRect(0, 0, 297, 420);

  if (themeBgImg && themeBgImg.naturalWidth && themeBgImg.naturalHeight) {
    const iw = themeBgImg.naturalWidth;
    const ih = themeBgImg.naturalHeight;
    const blurVal = clamp(Number(themeBgBlur) || 0, 0, 24);
    const pxScale = width / 1188;
    const blurPx = blurVal * pxScale;
    const canFilter = typeof c.filter !== 'undefined';
    const dimAlpha = clamp((Number(themeBgDim) || 0) / 100, 0, 0.85);
    const bleedMm = blurVal > 0 ? Math.min(26, blurVal * 1.15) : 0;

    c.save();
    c.beginPath();
    c.rect(0, 0, 297, 420);
    c.clip();

    const drawStyledImg = (targetW, targetH, offsetY = 0) => {
      const baseK = themeBgFit === 'contain' ? Math.min(targetW / iw, targetH / ih) : Math.max(targetW / iw, targetH / ih);
      const dw = iw * baseK + bleedMm * 2;
      const dh = ih * baseK + bleedMm * 2;
      const dx = (297 - dw) / 2;
      const dy = offsetY + (targetH - dh) / 2;
      if (canFilter && blurPx > 0.1) c.filter = `blur(${blurPx.toFixed(2)}px)`;
      c.drawImage(themeBgImg, dx, dy, dw, dh);
      if (canFilter && blurPx > 0.1) c.filter = 'none';
    };

    if (themeBgStyle === 'ambient') {
      // 제안서·텍스트가 포함된 이미지도 고급 그라데이션 무드로 변환
      const ambBlur = Math.max(blurVal, 10) * pxScale;
      const ambBleed = Math.min(28, Math.max(blurVal, 10) * 1.2);
      const k = Math.max(297 / iw, 420 / ih);
      const dw = iw * k + ambBleed * 2;
      const dh = ih * k + ambBleed * 2;
      if (canFilter) c.filter = `blur(${ambBlur.toFixed(2)}px)`;
      c.globalAlpha = 0.72;
      c.drawImage(themeBgImg, (297 - dw) / 2, (420 - dh) / 2, dw, dh);
      c.globalAlpha = 1;
      if (canFilter) c.filter = 'none';

      // 컬러 메쉬 글로우
      const meshTop = c.createRadialGradient(55, 55, 10, 55, 55, 210);
      meshTop.addColorStop(0, hexToRgba(gold, 0.24));
      meshTop.addColorStop(0.55, hexToRgba(baseMid, 0.28));
      meshTop.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = meshTop;
      c.fillRect(0, 0, 297, 420);

      const meshBot = c.createRadialGradient(255, 360, 10, 255, 360, 220);
      meshBot.addColorStop(0, hexToRgba(baseMid, 0.48));
      meshBot.addColorStop(1, hexToRgba(baseDark, 0.72));
      c.fillStyle = meshBot;
      c.fillRect(0, 0, 297, 420);

      if (dimAlpha > 0) {
        c.fillStyle = hexToRgba(baseDark, dimAlpha * 0.85);
        c.fillRect(0, 0, 297, 420);
      }
    } else if (themeBgStyle === 'banner') {
      // 상단~중단 선명한 배너 + 하단 자연스러운 페이드아웃
      c.save();
      c.beginPath();
      c.rect(0, 0, 297, 255);
      c.clip();
      drawStyledImg(297, 255, 0);
      c.restore();

      const topWash = c.createLinearGradient(0, 0, 0, 92);
      topWash.addColorStop(0, hexToRgba(baseDark, 0.68));
      topWash.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = topWash;
      c.fillRect(0, 0, 297, 92);

      const fade = c.createLinearGradient(0, 165, 0, 258);
      fade.addColorStop(0, 'rgba(0,0,0,0)');
      fade.addColorStop(0.6, hexToRgba(baseDark, 0.72));
      fade.addColorStop(1, baseDark);
      c.fillStyle = fade;
      c.fillRect(0, 165, 297, 95);

      const lower = c.createLinearGradient(0, 255, 0, 420);
      lower.addColorStop(0, baseDark);
      lower.addColorStop(1, hexToRgba(baseDark, 0.98));
      c.fillStyle = lower;
      c.fillRect(0, 255, 297, 165);

      if (dimAlpha > 0) {
        c.fillStyle = hexToRgba(baseDark, dimAlpha * 0.65);
        c.fillRect(0, 0, 297, 255);
      }
    } else if (themeBgStyle === 'raw') {
      drawStyledImg(297, 420, 0);
      if (dimAlpha > 0) {
        c.fillStyle = hexToRgba(baseDark, dimAlpha);
        c.fillRect(0, 0, 297, 420);
      }
    } else {
      // cinematic (기본 추천): 소프트 블러 + 상·하단 3단 비네팅 + 상단 스포트라이트
      drawStyledImg(297, 420, 0);
      if (dimAlpha > 0) {
        c.fillStyle = hexToRgba(baseDark, dimAlpha * 0.68);
        c.fillRect(0, 0, 297, 420);
      }
      const vigTop = c.createLinearGradient(0, 0, 0, 96);
      vigTop.addColorStop(0, hexToRgba(baseDark, 0.88));
      vigTop.addColorStop(0.55, hexToRgba(baseDark, 0.42));
      vigTop.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = vigTop;
      c.fillRect(0, 0, 297, 96);

      const vigBot = c.createLinearGradient(0, 338, 0, 420);
      vigBot.addColorStop(0, 'rgba(0,0,0,0)');
      vigBot.addColorStop(0.45, hexToRgba(baseDark, 0.68));
      vigBot.addColorStop(1, hexToRgba(baseDark, 0.94));
      c.fillStyle = vigBot;
      c.fillRect(0, 338, 297, 82);

      const spot = c.createRadialGradient(148.5, 48, 8, 148.5, 48, 130);
      spot.addColorStop(0, hexToRgba(gold, 0.14));
      spot.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = spot;
      c.fillRect(0, 0, 297, 160);
    }

    c.restore();
  } else {
    // 기본 프리셋 배경에도 은은한 상단 스포트라이트 광택 부여
    const spot = c.createRadialGradient(148.5, 45, 10, 148.5, 45, 150);
    spot.addColorStop(0, hexToRgba(gold, 0.15));
    spot.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = spot;
    c.fillRect(0, 0, 297, 200);
  }

  c.textBaseline = 'alphabetic';
  c.strokeStyle = gold;
  c.lineWidth = 0.7;
  c.strokeRect(6, 6, 285, 408);
  c.lineWidth = 0.25;
  c.strokeRect(8, 8, 281, 404);

  drawSamsungLogo(c, 16, 14.2, 52, '#ffffff', Boolean(themeBgImg));
  drawLine(c, monthly.month, 281, 22, 8.2, 800, 95, gold, 'right');
  c.fillStyle = gold;
  c.fillRect(16, 27.5, 265, 0.35);

  drawLine(c, monthly.headline, 148.5, 54.5, 26.5, 900, 262, '#fff');
  drawLine(c, monthly.subcopy, 148.5, 69.5, 9, 400, 262, gold);

  const per = `행사기간  ${monthly.period}`;
  setFont(c, 6.8, 700);
  const pw = Math.min(c.measureText(per).width, 240) + 16;
  c.fillStyle = gold;
  drawBox(c, 148.5 - pw / 2, 75.5, pw, 12.5, 6.25);
  c.fill();
  drawLine(c, per, 148.5, 84.2, 6.8, 700, 240, '#0b1438');

  const n = count;
  const top = 93;
  const H = 144;
  const cols = n === 4 ? 2 : n;
  const rows = n === 4 ? 2 : 1;
  const G = 4;
  items.slice(0, n).forEach((it, i) => {
    const w = (265 - (cols - 1) * G) / cols;
    const h = (H - (rows - 1) * G) / rows;
    const x = 16 + (i % cols) * (w + G);
    const y = top + Math.floor(i / cols) * (h + G);
    c.fillStyle = '#fff';
    drawBox(c, x, y, w, h, 5);
    c.fill();
    c.strokeStyle = gold;
    c.lineWidth = 0.9;
    c.stroke();
    if (n === 4) {
      drawPicture(c, images[i], x + 4, y + 4, w * 0.38, h - 8);
      drawItemTexts(c, it, x + w * 0.69, y + h / 2 - (it.sub && num(it.was) ? 17 : 13), w * 0.56, 1, isSubPkg);
    } else {
      const k = n === 1 ? 1.3 : n === 2 ? 1.1 : 0.9;
      const th = (it.sub && num(it.was) ? 37 : 30) * k;
      drawPicture(c, images[i], x + 5, y + 5, w - 10, h - th - 8);
      drawItemTexts(c, it, x + w / 2, y + h - th, w - 8, k, isSubPkg);
    }
    if (it.sub) drawSubBadge(c, x + 3, y + 3);
  });

  const t = calcTotal(items, count, pkgPrice, subPkgFee, subPkgMonths, subCardDisc);
  const mix = t.gen && t.subs;
  const pwPanel = mix ? 130.5 : 265;
  if (t.gen) {
    drawPanel(
      c,
      16,
      pwPanel,
      {
        top: t.sum ? `정상가 합계  ${w_(t.sum)}` : '',
        struck: t.save > 0,
        label: mix ? '일반구매 패키지가' : `${pkgName || '우리 매장 준비 패키지'} 특별가`,
        price: t.pkg,
        pill: t.save ? `${mix ? '' : '정상가 대비 '}${w_(t.save)} 혜택${t.pct ? `  (${t.pct}% 할인)` : ''}` : '',
        pillColor: '#c4161c',
        cash: cashText(pkgCash, mix ? 0 : t.pkg),
        cond: pkgCond
      },
      gold
    );
  }
  if (t.subs) {
    const termTag = t.effectiveMonths ? ` (${t.effectiveMonths}개월)` : '';
    const subTopText =
      t.cardMonthly > 0 && t.month > 0
        ? `월 ${w_(t.month)} → 제휴카드 월 -${w_(t.cardMonthly)} 청구할인`
        : '';
    let subPillText = '';
    let subPillColor = '#1b2a6b';
    if (t.displayAll > 0 && t.subSaveFinal > 0) {
      subPillColor = '#c4161c';
      subPillText = mix
        ? `총 ${w_(t.displayAll)} (${t.subPctFinal}%↓ · -${Math.round(t.subSaveFinal / 10000).toLocaleString('ko-KR')}만)`
        : `총 ${w_(t.displayAll)} · 정상가 대비 ${w_(t.subSaveFinal)} 혜택 (${t.subPctFinal}%↓)`;
    } else if (t.displayAll > 0) {
      subPillText = `총 납입액 ${w_(t.displayAll)}`;
    }
    const careLine = subIncludeCare && String(subCareText || '').trim() ? `★ ${String(subCareText).trim()}` : '';
    const autoCond =
      t.cardMonthly > 0 && t.all > 0
        ? `카드할인 전 월 ${w_(t.month)} · 총 ${w_(t.all)}`
        : '';
    const mergedCond = [String(subCond || '').trim(), autoCond].filter(Boolean).join('  /  ');

    drawPanel(
      c,
      mix ? 150.5 : 16,
      pwPanel,
      {
        top: t.subSum > 0 ? `정상가 합계  ${w_(t.subSum)}` : t.mixedTerm ? '품목별 구독 기간이 다릅니다' : '',
        struck: t.subSum > 0 && t.subSaveFinal > 0,
        label: mix ? `구독 월 납부액${termTag}` : `${pkgName || '우리 매장 준비 패키지'} 구독${termTag}`,
        subTop: subTopText,
        price: t.displayMonth,
        prefix: '월',
        pill: subPillText,
        pillColor: subPillColor,
        care: careLine,
        cash: cashText(subCash, 0),
        cond: mergedCond
      },
      gold
    );
  }

  // 이달의 혜택 박스 (좌측 골드 라벨 탭 + 우측 세로 중앙 정렬 자동 불릿 리스트)
  c.fillStyle = '#ffffff14';
  drawBox(c, 16, 345, 265, 30, 4.5);
  c.fill();
  c.strokeStyle = gold;
  c.lineWidth = 0.5;
  c.stroke();

  c.save();
  c.fillStyle = gold;
  c.beginPath();
  c.moveTo(20.5, 345);
  c.lineTo(52, 345);
  c.lineTo(52, 375);
  c.lineTo(20.5, 375);
  c.arcTo(16, 375, 16, 370.5, 4.5);
  c.lineTo(16, 349.5);
  c.arcTo(16, 345, 20.5, 345, 4.5);
  c.closePath();
  c.fill();
  c.restore();

  drawLine(c, '이달의', 34, 358, 7.6, 900, 30, '#0b1438');
  drawLine(c, '혜택', 34, 367.5, 8.6, 900, 30, '#0b1438');
  drawBenefitsCentered(c, monthly.benefits, 58, 347.5, 217, 25, 7.0, 700, '#ffffff', gold);

  drawBlock(c, `${monthly.notice}\n${STORE.footer}`, 16, 378, 265, 14, 3.8, 400, '#c5cae0');
  c.fillStyle = gold;
  c.fillRect(16, 394, 265, 0.5);
  drawLine(c, STORE.footerBrand, 16, 407, 9.5, 900, 162, '#fff', 'left');
  drawLine(c, STORE.slogan, 281, 406.5, 5.4, 400, 98, gold, 'right');
}

async function loadNotoFonts(sampleText) {
  if (typeof document === 'undefined' || !document.fonts || !document.fonts.load) return;
  try {
    await Promise.all([400, 700, 900].map((w) => document.fonts.load(`${w} 20px 'Noto Sans KR'`, sampleText)));
  } catch (_) {}
}

export default function PopMakerModal({
  onClose,
  defaultStaffName = '',
  currentUser = null,
  isAdminUser = false
}) {
  const [count, setCount] = useState(1);
  const [items, setItems] = useState(() => [0, 1, 2, 3].map(createEmptyItem));
  const [itemMsgs, setItemMsgs] = useState(['', '', '', '']);
  const [pkgName, setPkgName] = useState('');
  const [pkgPrice, setPkgPrice] = useState('');
  const [pkgCash, setPkgCash] = useState('');
  const [pkgCond, setPkgCond] = useState('');
  const [subPkgFee, setSubPkgFee] = useState('');
  const [subPkgMonths, setSubPkgMonths] = useState('72');
  const [subCardDisc, setSubCardDisc] = useState('');
  const [subIncludeCare, setSubIncludeCare] = useState(true);
  const [subCareText, setSubCareText] = useState('약정기간 무상수리 · 전문 구독 케어서비스 포함');
  const [subCash, setSubCash] = useState('');
  const [subCond, setSubCond] = useState('');
  const [monthly, setMonthly] = useState(() => ({ ...DEFAULT_MONTHLY }));
  const [mmsg, setMmsg] = useState('');
  const [dlmsg, setDlmsg] = useState('');
  const [savingJpg, setSavingJpg] = useState(false);
  const [imgTick, setImgTick] = useState(0);

  // 스마트 POP 배경 테마 엔진 상태
  const themeBgRef = useRef(null);
  const themeBgDataUrlRef = useRef(null);
  const [themeBgTick, setThemeBgTick] = useState(0);
  const [themePreset, setThemePreset] = useState('navy');
  const [themeBgStyle, setThemeBgStyle] = useState('cinematic');
  const [themeBgBlur, setThemeBgBlur] = useState(3);
  const [themeBgDim, setThemeBgDim] = useState(35);
  const [themeBgFit, setThemeBgFit] = useState('cover');
  const [themePalette, setThemePalette] = useState(null);
  const [themeBgMsg, setThemeBgMsg] = useState('');

  // 통합 POP 보관함 (팀 공유 클라우드 우선 + 오프라인 백업)
  const [popTitle, setPopTitle] = useState('');
  const [activePopId, setActivePopId] = useState(null);
  const [localPops, setLocalPops] = useState([]);
  const [cloudPops, setCloudPops] = useState([]);
  const [cloudOnline, setCloudOnline] = useState(true);
  const [popSearch, setPopSearch] = useState('');
  const [libMsg, setLibMsg] = useState('');
  const [isSyncingLib, setIsSyncingLib] = useState(false);
  const [isSavingPop, setIsSavingPop] = useState(false);

  const creatorLabel =
    (isAdminUser ? '관리자' : '') ||
    (currentUser?.name ? String(currentUser.name).trim() : '') ||
    defaultStaffName ||
    '매니저';

  const canvasRef = useRef(null);
  const imagesRef = useRef([null, null, null, null]);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const recallTimersRef = useRef([null, null, null, null]);
  const monthlyAutoSaveTimerRef = useRef(null);
  const dirtyMonthlyRef = useRef(false);
  const armedJpgRef = useRef(false);
  const drawTickRef = useRef(0);
  const dbRef = useRef(null);

  const setItemMsg = useCallback((idx, text) => {
    setItemMsgs((prev) => {
      const next = [...prev];
      next[idx] = text;
      return next;
    });
  }, []);

  // ESC 키로 닫기 & 모달 오픈 중 배경 스크롤 방지
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && onClose) onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      recallTimersRef.current.forEach((t) => t && clearTimeout(t));
      if (monthlyAutoSaveTimerRef.current) clearTimeout(monthlyAutoSaveTimerRef.current);
    };
  }, [onClose]);

  const loadCloudPops = useCallback(async (silent = true) => {
    setIsSyncingLib(true);
    try {
      const res = await fetchCloudPopDesigns();
      if (res.success) {
        const list = res.data || [];
        setCloudPops(list);
        setCloudOnline(true);
        if (!silent) setLibMsg(`☁️ POP 보관함 동기화 완료 (${list.length}건)`);
      } else {
        setCloudOnline(false);
        if (!silent) setLibMsg(`오프라인 모드: 이 PC 백업 목록을 표시합니다. (${res.error || '네트워크 확인'})`);
      }
    } catch (_) {
      setCloudOnline(false);
      if (!silent) setLibMsg('오프라인 모드: 이 PC 백업 목록을 표시합니다.');
    } finally {
      setIsSyncingLib(false);
    }
  }, []);

  // IndexedDB 초기화 및 저장된 이달의 행사 + 로컬 백업/팀 공유 POP 보관함 불러오기
  useEffect(() => {
    let active = true;
    const dbPromise = openJinjuPopDb();
    dbRef.current = dbPromise;

    idbOp(dbPromise, 'readonly', (s) => s.get('settings/monthly'))
      .then((d) => {
        if (!active || !d || dirtyMonthlyRef.current) return;
        setMonthly((prev) => {
          const next = { ...prev };
          for (const k in MF) {
            if (typeof d[k] === 'string') next[k] = d[k];
          }
          return next;
        });
      })
      .catch(() => {
        if (active) setMmsg('저장된 이달 내용을 불러오지 못했습니다.');
      });

    idbOp(dbPromise, 'readonly', (s) => s.get(SAVED_POPS_KEY))
      .then((list) => {
        if (!active) return;
        if (Array.isArray(list)) setLocalPops(list);
      })
      .catch(() => {});

    idbOp(dbPromise, 'readonly', (s) => s.get('settings/themeBg'))
      .then(async (bgData) => {
        if (!active || !bgData) return;
        if (typeof bgData.preset === 'string') setThemePreset(bgData.preset);
        if (bgData.style && POP_BG_STYLE_DEFAULTS[bgData.style]) setThemeBgStyle(bgData.style);
        if (typeof bgData.blur === 'number') setThemeBgBlur(bgData.blur);
        if (typeof bgData.dim === 'number') setThemeBgDim(bgData.dim);
        if (bgData.fit === 'contain' || bgData.fit === 'cover') setThemeBgFit(bgData.fit);
        if (bgData.palette && typeof bgData.palette === 'object') setThemePalette(bgData.palette);
        if (bgData.dataUrl) {
          try {
            const img = await loadImg(bgData.dataUrl);
            if (!active) return;
            themeBgRef.current = img;
            themeBgDataUrlRef.current = bgData.dataUrl;
            if (!bgData.palette) {
              setThemePalette(extractThemePalette(img));
            }
            setThemeBgTick((t) => t + 1);
          } catch (_) {}
        }
      })
      .catch(() => {});

    loadCloudPops(true);

    return () => {
      active = false;
    };
  }, [loadCloudPops]);

  // 이달의 행사 500ms 디바운스 자동 저장
  useEffect(() => {
    if (!dirtyMonthlyRef.current || !dbRef.current) return;
    if (monthlyAutoSaveTimerRef.current) clearTimeout(monthlyAutoSaveTimerRef.current);
    monthlyAutoSaveTimerRef.current = setTimeout(async () => {
      try {
        await idbOp(dbRef.current, 'readwrite', (s) => s.put({ ...monthly }, 'settings/monthly'));
        dirtyMonthlyRef.current = false;
        setMmsg('자동 저장됨');
      } catch (_) {
        setMmsg('자동 저장 실패 (저장 공간 확인)');
      }
    }, 500);
    return () => {
      if (monthlyAutoSaveTimerRef.current) clearTimeout(monthlyAutoSaveTimerRef.current);
    };
  }, [monthly]);

  const currentState = {
    monthly,
    count,
    items,
    pkgName,
    pkgPrice,
    pkgCash,
    pkgCond,
    subPkgFee,
    subPkgMonths,
    subCardDisc,
    subIncludeCare,
    subCareText,
    subCash,
    subCond,
    themePreset,
    themeBgStyle,
    themeBgBlur,
    themeBgDim,
    themeBgFit,
    themePalette
  };

  // 실시간 미리보기 캔버스 렌더링 + 폰트 로드 후 선명 재렌더
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const myTick = ++drawTickRef.current;
    drawPopCanvas(cv, 1188, currentState, imagesRef.current, themeBgRef.current);

    const sampleText =
      JSON.stringify([
        monthly,
        STORE,
        items.map((i) => i.name),
        pkgName,
        pkgCond,
        subCond,
        subCareText
      ]) +
      '이달의혜택삼성스토어진주갤러리아패키지구독포함제휴카드청구할인무상수리전문케어서비스캐시백반영시월구독개월총납입액일반구매품목별기간이다릅니다납부원대행사기간제품이미지원정상가합계우리매장준비특별대비할인카드할인전';
    loadNotoFonts(sampleText).then(() => {
      if (myTick === drawTickRef.current && canvasRef.current) {
        drawPopCanvas(canvasRef.current, 1188, currentState, imagesRef.current, themeBgRef.current);
      }
    });
  }, [
    monthly,
    count,
    items,
    pkgName,
    pkgPrice,
    pkgCash,
    pkgCond,
    subPkgFee,
    subPkgMonths,
    subCardDisc,
    subIncludeCare,
    subCareText,
    subCash,
    subCond,
    themePreset,
    themeBgStyle,
    themeBgBlur,
    themeBgDim,
    themeBgFit,
    themePalette,
    themeBgTick,
    imgTick
  ]);

  const recallByModel = useCallback(
    async (idx, modelVal) => {
      const k = modelKey(modelVal);
      if (!dbRef.current || !validModelKey(k)) return;
      try {
        const d = await idbOp(dbRef.current, 'readonly', (s) => s.get(`models/${k}`));
        if (!d || itemsRef.current[idx]?.model !== modelVal) return;
        const dataUrl = await idbOp(dbRef.current, 'readonly', (s) => s.get(`asset/${d.assetId}`));
        if (!dataUrl || itemsRef.current[idx]?.model !== modelVal) return;
        const img = await loadImg(dataUrl);
        if (itemsRef.current[idx]?.model !== modelVal) return;
        imagesRef.current[idx] = img;
        if (!itemsRef.current[idx]?.name && d.name) {
          setItems((prev) => {
            const next = [...prev];
            if (!next[idx].name) {
              next[idx] = { ...next[idx], name: String(d.name) };
            }
            return next;
          });
        }
        setImgTick((t) => t + 1);
        setItemMsg(idx, '저장된 이미지를 자동으로 넣었습니다.');
      } catch (_) {
        setItemMsg(idx, '저장된 이미지를 불러오지 못했습니다.');
      }
    },
    [setItemMsg]
  );

  const handleItemChange = (idx, key, val) => {
    setItems((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], [key]: val };
      return next;
    });
    if (key === 'model') {
      imagesRef.current[idx] = null;
      setImgTick((t) => t + 1);
      setItemMsg(idx, '');
      if (recallTimersRef.current[idx]) clearTimeout(recallTimersRef.current[idx]);
      recallTimersRef.current[idx] = setTimeout(() => recallByModel(idx, val), 600);
    }
  };

  const handleUseFile = async (idx, file) => {
    if (!file || !file.type || !file.type.startsWith('image/')) {
      setItemMsg(idx, '이미지 파일이 아닙니다.');
      return;
    }
    const modelAtStart = itemsRef.current[idx]?.model || '';
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImg(url);
      if ((itemsRef.current[idx]?.model || '') !== modelAtStart) {
        URL.revokeObjectURL(url);
        return;
      }
      imagesRef.current[idx] = img;
      setImgTick((t) => t + 1);
      setItemMsg(idx, '이미지를 넣었습니다.');
    } catch (_) {
      URL.revokeObjectURL(url);
      setItemMsg(idx, '이미지를 열 수 없습니다.');
      return;
    }
    const k = modelKey(modelAtStart);
    if (dbRef.current && validModelKey(k)) {
      try {
        const dataUrl = await new Promise((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(r.result);
          r.onerror = reject;
          r.readAsDataURL(file);
        });
        const assetId = `img${Date.now()}${Math.random().toString(36).slice(2, 7)}`;
        await idbOp(dbRef.current, 'readwrite', (s) => s.put(dataUrl, `asset/${assetId}`));
        await idbOp(dbRef.current, 'readwrite', (s) =>
          s.put({ assetId, name: itemsRef.current[idx]?.name || '' }, `models/${k}`)
        );
        setItemMsg(idx, `이미지를 넣고 ${k} 로 저장했습니다. 다음부터 자동으로 들어갑니다.`);
      } catch (_) {
        setItemMsg(idx, '이미지는 넣었지만 저장하지 못했습니다.');
      }
    }
  };

  /* ---- POP 보관함 저장 · 불러오기 · 수정 · 삭제 + 스마트 배경 엔진 ---- */
  const resolveDefaultTitle = () => {
    const trimmed = popTitle.trim();
    if (trimmed) return trimmed;
    if (pkgName.trim()) return pkgName.trim();
    const firstNames = items
      .slice(0, count)
      .map((it) => (it.name || it.model || '').trim())
      .filter(Boolean);
    if (firstNames.length > 0) return firstNames.slice(0, 2).join(' + ') + (firstNames.length > 2 ? ` 외 ${firstNames.length - 2}종` : '');
    return `A3 POP (${formatNowShort()})`;
  };

  const persistThemeBg = async (overrides = {}) => {
    if (!dbRef.current) return;
    const dataUrl =
      overrides.dataUrl !== undefined
        ? overrides.dataUrl
        : themeBgDataUrlRef.current;
    const payload = {
      preset: overrides.preset !== undefined ? overrides.preset : themePreset,
      style: overrides.style !== undefined ? overrides.style : themeBgStyle,
      blur: overrides.blur !== undefined ? overrides.blur : themeBgBlur,
      dim: overrides.dim !== undefined ? overrides.dim : themeBgDim,
      fit: overrides.fit !== undefined ? overrides.fit : themeBgFit,
      palette: overrides.palette !== undefined ? overrides.palette : themePalette,
      dataUrl
    };
    try {
      await idbOp(dbRef.current, 'readwrite', (s) => s.put(payload, 'settings/themeBg'));
    } catch (_) {}
  };

  const handleSelectPreset = async (presetId) => {
    const presetObj = POP_THEME_PRESETS.find((p) => p.id === presetId);
    if (!presetObj) return;
    setThemePreset(presetId);
    setThemePalette(null);
    themeBgRef.current = null;
    themeBgDataUrlRef.current = null;
    setThemeBgTick((t) => t + 1);
    dirtyMonthlyRef.current = true;
    setMonthly((prev) => ({ ...prev, gold: presetObj.accent }));
    await persistThemeBg({
      preset: presetId,
      palette: null,
      dataUrl: null
    });
    setThemeBgMsg(`🎨 '${presetObj.label}' 테마를 적용했습니다.`);
  };

  const handleUseThemeBgFile = async (file) => {
    if (!file || !file.type || !file.type.startsWith('image/')) {
      setThemeBgMsg('이미지 파일이 아닙니다.');
      return;
    }
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImg(url);
      themeBgRef.current = img;
      const palette = extractThemePalette(img);
      const styleDef = POP_BG_STYLE_DEFAULTS[themeBgStyle] || POP_BG_STYLE_DEFAULTS.cinematic;
      const nextBlur = styleDef.blur;
      const nextDim = clamp(Math.round((palette.recommendedDim + styleDef.dim) / 2 / 5) * 5, 15, 75);
      setThemePalette(palette);
      setThemeBgBlur(nextBlur);
      setThemeBgDim(nextDim);
      dirtyMonthlyRef.current = true;
      setMonthly((prev) => ({ ...prev, gold: palette.accentColor }));
      setThemeBgTick((t) => t + 1);
      const savedUrl = serializePopImage(img, 1400);
      themeBgDataUrlRef.current = savedUrl;
      await persistThemeBg({
        palette,
        blur: nextBlur,
        dim: nextDim,
        dataUrl: savedUrl
      });
      setThemeBgMsg(`✅ 색상 팔레트 자동 추출 완료 (포인트 ${palette.accentColor} · 추천 명암 ${nextDim}%)`);
    } catch (_) {
      URL.revokeObjectURL(url);
      setThemeBgMsg('배경 이미지를 열 수 없습니다.');
    }
  };

  const handleApplyPaletteAccent = () => {
    if (!themePalette?.accentColor) return;
    dirtyMonthlyRef.current = true;
    setMonthly((prev) => ({ ...prev, gold: themePalette.accentColor }));
    setThemeBgMsg(`✨ 추출된 포인트 색상(${themePalette.accentColor})을 적용했습니다.`);
  };

  const handleClearThemeBg = async () => {
    const presetObj = POP_THEME_PRESETS.find((p) => p.id === themePreset) || POP_THEME_PRESETS[0];
    themeBgRef.current = null;
    themeBgDataUrlRef.current = null;
    setThemePalette(null);
    setThemeBgBlur(3);
    setThemeBgDim(35);
    setThemeBgStyle('cinematic');
    dirtyMonthlyRef.current = true;
    setMonthly((prev) => ({ ...prev, gold: presetObj.accent }));
    setThemeBgTick((t) => t + 1);
    setThemeBgMsg(`기본 '${presetObj.label}' 배경으로 초기화했습니다.`);
    await persistThemeBg({
      style: 'cinematic',
      blur: 3,
      dim: 35,
      palette: null,
      dataUrl: null
    });
  };

  const buildPopSnapshot = () => {
    const serializedImgs = [0, 1, 2, 3].map((i) => serializePopImage(imagesRef.current[i], 900));
    return {
      count,
      items: items.map((it) => ({ ...it })),
      imageDataUrls: serializedImgs,
      themeBgDataUrl: serializePopImage(themeBgRef.current, 1400),
      themePreset,
      themeBgStyle,
      themeBgBlur,
      themeBgDim,
      themeBgFit,
      themePalette,
      pkgName,
      pkgPrice,
      pkgCash,
      pkgCond,
      subPkgFee,
      subPkgMonths,
      subCardDisc,
      subIncludeCare,
      subCareText,
      subCash,
      subCond,
      monthly: { ...monthly },
      creatorName: creatorLabel
    };
  };

  const applyPopSnapshot = async (entry) => {
    const snap = entry?.data || entry;
    if (!snap || typeof snap !== 'object') return;
    setCount(Math.min(4, Math.max(1, Number(snap.count) || 1)));
    const restoredItems = [0, 1, 2, 3].map((i) => ({
      ...createEmptyItem(),
      ...(Array.isArray(snap.items) && snap.items[i] ? snap.items[i] : {})
    }));
    setItems(restoredItems);
    setPkgName(snap.pkgName || '');
    setPkgPrice(snap.pkgPrice || '');
    setPkgCash(snap.pkgCash || '');
    setPkgCond(snap.pkgCond || '');
    setSubPkgFee(snap.subPkgFee || '');
    setSubPkgMonths(snap.subPkgMonths !== undefined ? String(snap.subPkgMonths) : '72');
    setSubCardDisc(snap.subCardDisc || '');
    setSubIncludeCare(snap.subIncludeCare !== undefined ? Boolean(snap.subIncludeCare) : true);
    setSubCareText(
      typeof snap.subCareText === 'string'
        ? snap.subCareText
        : '약정기간 무상수리 · 전문 구독 케어서비스 포함'
    );
    setSubCash(snap.subCash || '');
    setSubCond(snap.subCond || '');
    if (snap.monthly && typeof snap.monthly === 'object') {
      dirtyMonthlyRef.current = true;
      setMonthly((prev) => ({ ...prev, ...snap.monthly }));
    }

    // 이미지 복원
    const urls = Array.isArray(snap.imageDataUrls) ? snap.imageDataUrls : [];
    const nextImgs = [null, null, null, null];
    await Promise.all(
      [0, 1, 2, 3].map(async (i) => {
        if (!urls[i]) return;
        try {
          nextImgs[i] = await loadImg(urls[i]);
        } catch (_) {}
      })
    );
    imagesRef.current = nextImgs;
    setImgTick((tick) => tick + 1);
    setItemMsgs(
      [0, 1, 2, 3].map((i) => (nextImgs[i] ? '저장된 이미지를 불러왔습니다.' : ''))
    );

    if (typeof snap.themePreset === 'string') setThemePreset(snap.themePreset);
    if (snap.themeBgStyle && POP_BG_STYLE_DEFAULTS[snap.themeBgStyle]) setThemeBgStyle(snap.themeBgStyle);
    if (typeof snap.themeBgBlur === 'number') setThemeBgBlur(snap.themeBgBlur);
    if (typeof snap.themeBgDim === 'number') setThemeBgDim(snap.themeBgDim);
    if (snap.themeBgFit === 'contain' || snap.themeBgFit === 'cover') setThemeBgFit(snap.themeBgFit);
    if (snap.themeBgDataUrl) {
      try {
        const bgImg = await loadImg(snap.themeBgDataUrl);
        themeBgRef.current = bgImg;
        themeBgDataUrlRef.current = snap.themeBgDataUrl;
        setThemePalette(snap.themePalette || extractThemePalette(bgImg));
        setThemeBgTick((tick) => tick + 1);
        setThemeBgMsg('저장된 배경 테마를 불러왔습니다.');
      } catch (_) {}
    } else {
      themeBgRef.current = null;
      themeBgDataUrlRef.current = null;
      setThemePalette(null);
      setThemeBgTick((tick) => tick + 1);
    }

    if (entry?.id) {
      setActivePopId(entry.id);
      setPopTitle(entry.title || '');
      setLibMsg(`📝 '${entry.title || 'POP'}' 불러오기 완료 — 수정 후 [수정 저장]을 누르세요.`);
    }
  };

  const handleResetPopForm = () => {
    setActivePopId(null);
    setPopTitle('');
    setCount(1);
    setItems([0, 1, 2, 3].map(createEmptyItem));
    setItemMsgs(['', '', '', '']);
    imagesRef.current = [null, null, null, null];
    setPkgName('');
    setPkgPrice('');
    setPkgCash('');
    setPkgCond('');
    setSubPkgFee('');
    setSubPkgMonths('72');
    setSubCardDisc('');
    setSubIncludeCare(true);
    setSubCareText('약정기간 무상수리 · 전문 구독 케어서비스 포함');
    setSubCash('');
    setSubCond('');
    setImgTick((tick) => tick + 1);
    setLibMsg('✨ 새 POP 작성 상태로 초기화했습니다.');
  };

  const persistLocalPops = async (nextList) => {
    setLocalPops(nextList);
    if (dbRef.current) {
      await idbOp(dbRef.current, 'readwrite', (s) => s.put(nextList, SAVED_POPS_KEY));
    }
  };

  const handleSaveCloudPop = async () => {
    setIsSavingPop(true);
    try {
      const title = resolveDefaultTitle();
      const nowStr = formatNowShort();
      const isOverwrite = Boolean(activePopId);
      const entry = {
        id: isOverwrite ? activePopId : `pop_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title,
        creatorName: creatorLabel,
        savedAt: nowStr,
        updatedAt: new Date().toISOString(),
        data: buildPopSnapshot()
      };
      // 오프라인/로컬 백업 선저장
      const nextLocal = [entry, ...localPops.filter((p) => p.id !== entry.id)].slice(0, 50);
      await persistLocalPops(nextLocal).catch(() => {});

      const res = await saveCloudPopDesign(entry);
      if (!res.success) {
        setCloudOnline(false);
        setPopTitle(title);
        setActivePopId(entry.id);
        setLibMsg(`⚠️ 클라우드 연결 실패 — 이 PC 백업에 ${isOverwrite ? '수정 저장' : '저장'}되었습니다.`);
        return;
      }
      setCloudOnline(true);
      setCloudPops((prev) => [entry, ...prev.filter((p) => p.id !== entry.id)].slice(0, 60));
      setPopTitle(title);
      setActivePopId(entry.id);
      setLibMsg(`☁️ '${title}' ${isOverwrite ? '수정 저장' : '저장'} 완료 (팀 전체 공유됨)`);
    } catch (_) {
      setLibMsg('⚠️ POP 저장 중 오류가 발생했습니다.');
    } finally {
      setIsSavingPop(false);
    }
  };

  const handleDeletePop = async (entry) => {
    if (!window.confirm(`'${entry.title}' POP를 삭제하시겠습니까?`)) return;
    const nextLocal = localPops.filter((p) => p.id !== entry.id);
    await persistLocalPops(nextLocal).catch(() => {});

    if (cloudOnline) {
      const res = await deleteCloudPopDesign(entry.id);
      if (res.success) {
        setCloudPops((prev) => prev.filter((p) => p.id !== entry.id));
        if (activePopId === entry.id) setActivePopId(null);
        setLibMsg(`🗑️ '${entry.title}' 삭제 완료`);
      } else {
        setLibMsg(`⚠️ 팀 공유 삭제 실패: ${res.error || '오류'}`);
      }
    } else {
      if (activePopId === entry.id) setActivePopId(null);
      setLibMsg(`🗑️ '${entry.title}' 이 PC 백업에서 삭제했습니다.`);
    }
  };

  const activeLibList = cloudOnline ? cloudPops : localPops;
  const filteredLibList = activeLibList.filter((entry) => {
    const q = popSearch.trim().toLowerCase();
    if (!q) return true;
    const models = (entry.data?.items || []).map((it) => `${it.model || ''} ${it.name || ''}`).join(' ').toLowerCase();
    return (
      String(entry.title || '').toLowerCase().includes(q) ||
      String(entry.creatorName || '').toLowerCase().includes(q) ||
      models.includes(q)
    );
  });

  const t = calcTotal(items, count, pkgPrice, subPkgFee, subPkgMonths, subCardDisc);
  const subSummaryMsg = (() => {
    if (!t.subs) return '';
    if (!t.month) return '구독 품목의 월 구독료·기간 또는 아래 [구독 패키지 월 납부액]을 입력해 주세요.';
    const parts = [];
    if (t.subSum > 0) parts.push(`정상가 합계 ${w_(t.subSum)}`);
    if (t.all > 0) {
      parts.push(`구독 총 납입액 ${w_(t.all)}${t.effectiveMonths ? ` (${t.effectiveMonths}개월)` : ''}`);
    } else {
      parts.push(`구독 월 ${w_(t.month)}`);
    }
    if (t.cardMonthly > 0) {
      parts.push(
        `제휴카드 적용 월 ${w_(t.displayMonth)}${t.displayAll > 0 ? ` · 총 ${w_(t.displayAll)}` : ''}`
      );
    }
    if (t.subSaveFinal > 0) {
      parts.push(`정상가 대비 ${w_(t.subSaveFinal)} 혜택 (${t.subPctFinal}%↓)`);
    } else if (t.subSaveBase > 0) {
      parts.push(`정상가 대비 ${w_(t.subSaveBase)} 절감`);
    }
    return parts.join(' · ');
  })();

  const sumText = [
    t.gen
      ? t.sum
        ? `일반 정상가 합계 ${w_(t.sum)}${
            t.save
              ? ` · 혜택 ${w_(t.save)}`
              : t.pkg
                ? ' · 패키지 금액이 합계보다 낮지 않아 혜택은 표시하지 않습니다.'
                : ''
          }`
        : '일반구매 품목의 정상가격을 모두 입력해 주세요.'
      : '',
    subSummaryMsg
  ]
    .filter(Boolean)
    .join(' / ');

  const handleSaveJpg = async () => {
    const activeItems = items.slice(0, count);
    const bad = activeItems.some((it, idx) => !it.model || !imagesRef.current[idx]);
    const short = (t.gen && !t.save) || (t.subs && !t.month);
    if ((bad || short) && !armedJpgRef.current) {
      armedJpgRef.current = true;
      setDlmsg('모델명·이미지·금액이 빠졌거나 패키지 혜택이 계산되지 않습니다. 그래도 저장하려면 한 번 더 누르세요.');
      return;
    }
    armedJpgRef.current = false;
    setSavingJpg(true);
    setDlmsg('사진을 만드는 중...');
    try {
      const sampleText =
        JSON.stringify([monthly, STORE, items.map((i) => i.name), pkgName, pkgCond, subCond, subCareText]) +
        '이달의혜택삼성스토어진주갤러리아패키지구독포함제휴카드청구할인무상수리전문케어서비스캐시백반영시월구독개월총납입액일반구매품목별기간이다릅니다납부원대행사기간제품이미지원정상가합계우리매장준비특별대비할인카드할인전';
      await loadNotoFonts(sampleText);
      const cv = document.createElement('canvas');
      drawPopCanvas(cv, 3508, currentState, imagesRef.current, themeBgRef.current);
      const blob = await new Promise((resolve, reject) =>
        cv.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/jpeg', 0.95)
      );
      const u = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = u;
      a.download = 'POP_A3.jpg';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 60000);
      setDlmsg('JPG를 저장했습니다. A3 용지에 맞춰 인쇄하세요.');
    } catch (_) {
      setDlmsg('저장하지 못했습니다. 다시 눌러주세요.');
    } finally {
      setSavingJpg(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div className="pop-maker-root no-print" role="dialog" aria-modal="true" aria-label="삼성스토어 진주 A3 POP 제작기">
      <div className="pop-maker-topbar">
        <div className="pop-maker-topbar-title">
          <span>🖼️ 삼성스토어 진주 A3 POP 제작기</span>
          <span className="pop-maker-topbar-badge">PC 오프라인 전용</span>
        </div>
        <button type="button" className="pop-maker-close-btn" onClick={onClose}>
          ✕ 닫기 (계산기로 돌아가기)
        </button>
      </div>

      <div className="pop-wrap">
        <aside className="pop-aside">
          <section className="pop-section">
            <h1>삼성스토어 진주 POP</h1>
            <div className="pop-msg">버전 {VERSION}</div>
            <button type="button" className="pop-btn" onClick={handleSaveJpg} disabled={savingJpg}>
              A3 JPG 사진 저장
            </button>
            <button
              type="button"
              className="pop-btn-ghost"
              style={{ width: '100%', marginTop: '6px' }}
              onClick={handleResetPopForm}
            >
              ✨ 새로 작성
            </button>
            <div className="pop-msg" role="status">{dlmsg}</div>
          </section>

          <section className="pop-section">
            <h2>☁️ POP 보관함 (팀 공유)</h2>
            <label htmlFor="pop-title">POP 제목 (미입력 시 자동 생성)</label>
            <input
              id="pop-title"
              placeholder="예: 신혼 냉장고+워시타워 세트"
              value={popTitle}
              onChange={(e) => setPopTitle(e.target.value)}
            />
            {activePopId && (
              <div className="pop-editing-banner">
                <span>📝 수정 중: {popTitle || '제목 없음'}</span>
                <button
                  type="button"
                  className="pop-btn-ghost"
                  style={{ padding: '2px 7px', fontSize: '11px' }}
                  onClick={() => setActivePopId(null)}
                >
                  새로 저장 전환
                </button>
              </div>
            )}
            <div className="pop-btn-row">
              <button
                type="button"
                className="pop-btn-amber"
                style={{ flex: '1 1 auto' }}
                onClick={handleSaveCloudPop}
                disabled={isSavingPop}
              >
                {activePopId ? '☁️ 수정 저장' : '☁️ POP 저장'}
              </button>
              <button
                type="button"
                className="pop-btn-ghost"
                style={{ padding: '6px 10px', fontSize: '12px', flex: '0 0 auto' }}
                disabled={isSyncingLib}
                onClick={() => loadCloudPops(false)}
                title="보관함 새로고침"
              >
                🔄
              </button>
            </div>

            <input
              type="text"
              placeholder="🔍 제목 · 모델명 · 작성자 검색..."
              value={popSearch}
              onChange={(e) => setPopSearch(e.target.value)}
              style={{ marginTop: '6px' }}
            />

            <div className="pop-msg" role="status" style={{ fontWeight: 700, color: '#1428a0' }}>
              {libMsg || (cloudOnline ? `총 ${cloudPops.length}건 저장됨` : `오프라인 백업 ${localPops.length}건 표시 중`)}
            </div>

            <div className="pop-saved-list">
              {filteredLibList.length === 0 ? (
                <div className="pop-msg" style={{ textAlign: 'center', padding: '10px 4px' }}>
                  저장된 POP가 없습니다.
                </div>
              ) : (
                filteredLibList.map((entry) => {
                  const isCurrent = activePopId === entry.id;
                  const itemCount = Number(entry.data?.count) || 1;
                  const hasSub = (entry.data?.items || []).slice(0, itemCount).some((it) => it.sub);
                  const hasGen = (entry.data?.items || []).slice(0, itemCount).some((it) => !it.sub);
                  const typeLabel = hasSub && hasGen ? '혼합' : hasSub ? '구독' : '일반';
                  return (
                    <div key={entry.id} className={`pop-saved-card ${isCurrent ? 'active' : ''}`}>
                      <div className="pop-saved-card-title">{entry.title}</div>
                      <div className="pop-saved-card-meta">
                        [{typeLabel} · {itemCount}개] {entry.creatorName ? `${entry.creatorName} · ` : ''}
                        {entry.savedAt || ''}
                      </div>
                      <div className="pop-saved-actions">
                        <button
                          type="button"
                          className="pop-btn-sub"
                          style={{ flex: '1 1 auto' }}
                          onClick={() => applyPopSnapshot(entry)}
                        >
                          ✏️ 불러와 수정
                        </button>
                        <button
                          type="button"
                          className="pop-btn-danger"
                          onClick={() => handleDeletePop(entry)}
                          title="삭제"
                        >
                          🗑️
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          <section className="pop-section">
            <h2>제품 (직원 입력)</h2>
            <label htmlFor="pop-count">진열 개수</label>
            <select
              id="pop-count"
              value={count}
              onChange={(e) => setCount(Number(e.target.value) || 1)}
            >
              <option value={1}>1개</option>
              <option value={2}>2개</option>
              <option value={3}>3개</option>
              <option value={4}>4개</option>
            </select>
          </section>

          <div>
            {items.slice(0, count).map((it, i) => (
              <fieldset className="pop-fieldset" key={i}>
                <legend>제품 {i + 1}</legend>
                <label htmlFor={`pop-model-${i}`}>모델명</label>
                <input
                  id={`pop-model-${i}`}
                  value={it.model}
                  placeholder="RF85DB91F1AP"
                  onChange={(e) => handleItemChange(i, 'model', e.target.value)}
                />
                <a
                  className="pop-link"
                  target="_blank"
                  rel="noopener noreferrer"
                  href={`https://www.bing.com/images/search?q=${encodeURIComponent(`site:samsung.com/sec ${it.model.trim()}`)}`}
                >
                  삼성 제품 이미지 찾기
                </a>
                <div
                  className="pop-drop"
                  tabIndex={0}
                  onPaste={(e) => {
                    e.preventDefault();
                    const file = Array.from(e.clipboardData?.files || [])[0];
                    handleUseFile(i, file);
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const file = e.dataTransfer?.files?.[0];
                    handleUseFile(i, file);
                  }}
                >
                  여기를 누르고 Ctrl+V (복사한 이미지 붙여넣기)
                </div>
                <input
                  type="file"
                  accept="image/*"
                  aria-label={`제품 ${i + 1} 이미지 파일 선택`}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleUseFile(i, file);
                    e.target.value = '';
                  }}
                  style={{ marginTop: '6px' }}
                />
                <div className="pop-msg">{itemMsgs[i]}</div>

                <label htmlFor={`pop-name-${i}`}>제품명</label>
                <input
                  id={`pop-name-${i}`}
                  value={it.name}
                  onChange={(e) => handleItemChange(i, 'name', e.target.value)}
                />

                <label htmlFor={`pop-qty-${i}`}>수량 (대)</label>
                <input
                  id={`pop-qty-${i}`}
                  inputMode="numeric"
                  value={it.qty}
                  onChange={(e) => handleItemChange(i, 'qty', e.target.value)}
                />

                <label htmlFor={`pop-sub-${i}`} className="pop-sub-check">
                  <input
                    id={`pop-sub-${i}`}
                    type="checkbox"
                    checked={it.sub}
                    onChange={(e) => handleItemChange(i, 'sub', e.target.checked)}
                  />
                  <span>구독으로 구매</span>
                </label>

                <label htmlFor={`pop-was-${i}`}>정상가격 (1대, 원)</label>
                <input
                  id={`pop-was-${i}`}
                  inputMode="numeric"
                  value={it.was}
                  onChange={(e) => handleItemChange(i, 'was', e.target.value)}
                />

                {it.sub && (
                  <>
                    <label htmlFor={`pop-fee-${i}`}>월 구독료 (1대, 원 · 세트 일괄 시 비워두세요)</label>
                    <input
                      id={`pop-fee-${i}`}
                      inputMode="numeric"
                      placeholder="세트 패키지 월 구독료로 일괄 입력 가능"
                      value={it.fee}
                      onChange={(e) => handleItemChange(i, 'fee', e.target.value)}
                    />
                    <label htmlFor={`pop-months-${i}`}>구독 기간 (개월 · 세트 일괄 시 비워두세요)</label>
                    <input
                      id={`pop-months-${i}`}
                      inputMode="numeric"
                      placeholder="예: 60 또는 72"
                      value={it.months}
                      onChange={(e) => handleItemChange(i, 'months', e.target.value)}
                    />
                  </>
                )}
              </fieldset>
            ))}
          </div>

          <section className="pop-section">
            <h2>패키지 금액</h2>
            <label htmlFor="pop-pkgName">패키지 이름 (선택)</label>
            <input
              id="pop-pkgName"
              placeholder="예: 신혼 가전 패키지"
              value={pkgName}
              onChange={(e) => setPkgName(e.target.value)}
            />
            <label htmlFor="pop-pkgPrice">일반구매 패키지 금액 (원)</label>
            <input
              id="pop-pkgPrice"
              inputMode="numeric"
              value={pkgPrice}
              onChange={(e) => setPkgPrice(e.target.value)}
            />
            <label htmlFor="pop-pkgCash">일반구매 캐시백 (원, 선택)</label>
            <input
              id="pop-pkgCash"
              inputMode="numeric"
              value={pkgCash}
              onChange={(e) => setPkgCash(e.target.value)}
            />
            <label htmlFor="pop-pkgCond">일반구매 적용 조건</label>
            <input
              id="pop-pkgCond"
              placeholder="예: 제휴카드 청구할인 적용 시"
              value={pkgCond}
              onChange={(e) => setPkgCond(e.target.value)}
            />
            <div style={{ marginTop: '12px', paddingTop: '10px', borderTop: '1px dashed #c9ccd6' }}>
              <div style={{ fontSize: '12px', fontWeight: 900, color: '#c4161c', marginBottom: '2px' }}>
                구독 패키지(세트) · 제휴카드 · 케어 혜택
              </div>
              <div className="pop-msg" style={{ marginTop: 0 }}>
                2~4개 제품을 한 번에 구독할 때 세트 총 월 구독료만 입력하세요. (비워두면 개별 구독료 합산)
              </div>
            </div>
            <label htmlFor="pop-subPkgFee">구독 패키지 월 납부액 (원, 세트 일괄 입력 시)</label>
            <input
              id="pop-subPkgFee"
              inputMode="numeric"
              placeholder="예: 140000 (미입력 시 개별 합산)"
              value={subPkgFee}
              onChange={(e) => setSubPkgFee(e.target.value)}
            />
            <label htmlFor="pop-subPkgMonths">구독 패키지 기간 (개월)</label>
            <input
              id="pop-subPkgMonths"
              inputMode="numeric"
              placeholder="예: 72"
              value={subPkgMonths}
              onChange={(e) => setSubPkgMonths(e.target.value)}
            />
            <label htmlFor="pop-subCardDisc">제휴카드 월 청구할인 (원, 선택)</label>
            <input
              id="pop-subCardDisc"
              inputMode="numeric"
              placeholder="예: 26000"
              value={subCardDisc}
              onChange={(e) => setSubCardDisc(e.target.value)}
            />
            <label htmlFor="pop-subIncludeCare" className="pop-care-check">
              <input
                id="pop-subIncludeCare"
                type="checkbox"
                checked={subIncludeCare}
                onChange={(e) => setSubIncludeCare(e.target.checked)}
              />
              <span>무상수리 · 구독케어 혜택 POP 표시</span>
            </label>
            {subIncludeCare && (
              <>
                <label htmlFor="pop-subCareText">무상수리 · 구독케어 문구</label>
                <input
                  id="pop-subCareText"
                  value={subCareText}
                  onChange={(e) => setSubCareText(e.target.value)}
                />
              </>
            )}
            <label htmlFor="pop-subCash">구독 캐시백 (원, 선택)</label>
            <input
              id="pop-subCash"
              inputMode="numeric"
              value={subCash}
              onChange={(e) => setSubCash(e.target.value)}
            />
            <label htmlFor="pop-subCond">구독 적용 조건</label>
            <input
              id="pop-subCond"
              placeholder="예: 제휴카드 이용 실적 충족 시"
              value={subCond}
              onChange={(e) => setSubCond(e.target.value)}
            />
            <div className="pop-msg" role="status" style={{ fontWeight: 700, color: '#1428a0' }}>{sumText}</div>
          </section>

          <section className="pop-section">
            <h2>🎨 POP 배경 테마</h2>
            <div className="pop-msg" style={{ marginTop: 0 }}>
              기본 테마를 고르거나 제안 이미지를 올리면 색상을 자동 추출해 POP 배경으로 재구성합니다.
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '6px',
                marginTop: '6px',
                marginBottom: '8px'
              }}
            >
              {POP_THEME_PRESETS.map((preset) => {
                const isActive = !themeBgRef.current && themePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '6px 8px',
                      borderRadius: '8px',
                      border: isActive ? `2px solid ${preset.accent}` : '1px solid #cbd5e1',
                      background: `linear-gradient(135deg, ${preset.top}, ${preset.mid})`,
                      color: '#fff',
                      fontSize: '11.5px',
                      fontWeight: 800,
                      cursor: 'pointer',
                      boxShadow: isActive ? `0 0 0 2px ${hexToRgba(preset.accent, 0.35)}` : 'none'
                    }}
                  >
                    <span
                      style={{
                        width: '10px',
                        height: '10px',
                        borderRadius: '999px',
                        background: preset.accent,
                        flex: '0 0 auto',
                        border: '1px solid rgba(255,255,255,0.6)'
                      }}
                    />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {preset.label}
                    </span>
                  </button>
                );
              })}
            </div>

            <div
              className="pop-drop"
              tabIndex={0}
              onPaste={(e) => {
                e.preventDefault();
                const file = Array.from(e.clipboardData?.files || [])[0];
                handleUseThemeBgFile(file);
              }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer?.files?.[0];
                handleUseThemeBgFile(file);
              }}
            >
              제안/배경 이미지 Ctrl+V 붙여넣기 또는 드래그
            </div>
            <input
              type="file"
              accept="image/*"
              aria-label="배경 테마 이미지 파일 선택"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleUseThemeBgFile(file);
                e.target.value = '';
              }}
              style={{ marginTop: '6px' }}
            />
            {themeBgRef.current && (
              <>
                {themePalette && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      marginTop: '8px',
                      padding: '6px 8px',
                      borderRadius: '8px',
                      background: '#f1f5f9',
                      border: '1px solid #e2e8f0',
                      flexWrap: 'wrap'
                    }}
                  >
                    {[
                      { label: '베이스', color: themePalette.primaryDark },
                      { label: '미드', color: themePalette.midTone },
                      { label: '포인트', color: themePalette.accentColor }
                    ].map((sw) => (
                      <div key={sw.label} style={{ display: 'flex', alignItems: 'center', gap: '3px', fontSize: '10.5px', fontWeight: 700, color: '#334155' }}>
                        <span
                          style={{
                            width: '12px',
                            height: '12px',
                            borderRadius: '4px',
                            background: sw.color,
                            border: '1px solid rgba(0,0,0,0.2)',
                            display: 'inline-block'
                          }}
                        />
                        <span>{sw.label}</span>
                      </div>
                    ))}
                    <button
                      type="button"
                      className="pop-btn-sub"
                      style={{ marginLeft: 'auto', padding: '3px 7px', fontSize: '10.5px' }}
                      onClick={handleApplyPaletteAccent}
                    >
                      포인트색 자동 적용
                    </button>
                  </div>
                )}
                <label htmlFor="pop-bg-style">배경 합성 스타일</label>
                <select
                  id="pop-bg-style"
                  value={themeBgStyle}
                  onChange={(e) => {
                    const nextStyle = POP_BG_STYLE_DEFAULTS[e.target.value] ? e.target.value : 'cinematic';
                    const def = POP_BG_STYLE_DEFAULTS[nextStyle];
                    const nextBlur = def.blur;
                    const nextDim = def.dim;
                    setThemeBgStyle(nextStyle);
                    setThemeBgBlur(nextBlur);
                    setThemeBgDim(nextDim);
                    persistThemeBg({ style: nextStyle, blur: nextBlur, dim: nextDim });
                  }}
                >
                  {Object.entries(POP_BG_STYLE_DEFAULTS).map(([key, info]) => (
                    <option key={key} value={key}>
                      {info.label}
                    </option>
                  ))}
                </select>
                <label htmlFor="pop-bg-blur">배경 흐림 (블러): {themeBgBlur}px</label>
                <input
                  id="pop-bg-blur"
                  type="range"
                  min={0}
                  max={24}
                  step={1}
                  value={themeBgBlur}
                  onChange={(e) => {
                    const nextBlur = Number(e.target.value);
                    setThemeBgBlur(nextBlur);
                    persistThemeBg({ blur: nextBlur });
                  }}
                  style={{ width: '100%', padding: 0, cursor: 'pointer' }}
                />
                <label htmlFor="pop-bg-dim">글자 가독성 명암: {themeBgDim}%</label>
                <input
                  id="pop-bg-dim"
                  type="range"
                  min={0}
                  max={85}
                  step={5}
                  value={themeBgDim}
                  onChange={(e) => {
                    const nextDim = Number(e.target.value);
                    setThemeBgDim(nextDim);
                    persistThemeBg({ dim: nextDim });
                  }}
                  style={{ width: '100%', padding: 0, cursor: 'pointer' }}
                />
                <label htmlFor="pop-bg-fit">배경 채우기 방식</label>
                <select
                  id="pop-bg-fit"
                  value={themeBgFit}
                  onChange={(e) => {
                    const nextFit = e.target.value === 'contain' ? 'contain' : 'cover';
                    setThemeBgFit(nextFit);
                    persistThemeBg({ fit: nextFit });
                  }}
                >
                  <option value="cover">A3 꽉 채우기 (중앙 크롭 · 추천)</option>
                  <option value="contain">이미지 전체 보이기 (비율 유지)</option>
                </select>
                <button
                  type="button"
                  className="pop-btn-danger"
                  style={{ width: '100%', marginTop: '8px' }}
                  onClick={handleClearThemeBg}
                >
                  🗑️ 기본 배경으로 초기화
                </button>
              </>
            )}
            <div className="pop-msg" role="status">{themeBgMsg}</div>
          </section>

          <section className="pop-section">
            <h2>이달의 행사 (자동 저장)</h2>
            {Object.keys(MF).map((k) => (
              <React.Fragment key={k}>
                <label htmlFor={`pop-m-${k}`}>{MF[k]}</label>
                {k === 'benefits' || k === 'notice' ? (
                  <textarea
                    id={`pop-m-${k}`}
                    value={monthly[k]}
                    onChange={(e) => {
                      dirtyMonthlyRef.current = true;
                      const val = e.target.value;
                      setMonthly((prev) => ({ ...prev, [k]: val }));
                    }}
                  />
                ) : (
                  <input
                    id={`pop-m-${k}`}
                    type={k === 'gold' ? 'color' : 'text'}
                    value={monthly[k]}
                    onChange={(e) => {
                      dirtyMonthlyRef.current = true;
                      const val = e.target.value;
                      setMonthly((prev) => ({ ...prev, [k]: val }));
                    }}
                  />
                )}
              </React.Fragment>
            ))}
            <div className="pop-msg" role="status" style={{ fontWeight: 700, color: '#0f766e' }}>
              {mmsg || '변경 시 자동 저장됩니다.'}
            </div>
          </section>
        </aside>

        <main className="pop-main">
          <canvas ref={canvasRef} className="pop-canvas" aria-label="A3 POP 미리보기" />
        </main>
      </div>
    </div>,
    document.body
  );
}
