import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  fetchCloudPopDesigns,
  saveCloudPopDesign,
  deleteCloudPopDesign
} from '../utils/cloudQuoteService';
import { verifyAdminSlotPassword } from '../utils/masterAdminAuth';

const SAVED_POPS_KEY = 'saved_pops_v1';
const DRAFT_POP_KEY = 'draft_pop_v1';
const PENDING_POP_DELETES_KEY = 'pending_pop_deletes_v1';
const MAX_POP_ITEMS = 5;
const ITEM_INDICES = [0, 1, 2, 3, 4];
const POP_ADMIN_AUTH_SALT = 'JCC_SCHEDULE_ADMIN_SALT_2026::';
const POP_ADMIN_AUTH_HASH = '05cd4fcb34e265ff90d11e63994b970aeb14545147dede907664515306d7fe5a';

const POP_SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
];

function computePopSha256Sync(str) {
  const bytes = new TextEncoder().encode(String(str));
  const bitLen = bytes.length * 8;
  const padLen = (bytes.length + 9 + 63) & ~63;
  const buf = new Uint8Array(padLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(padLen - 4, bitLen >>> 0, false);
  view.setUint32(padLen - 8, Math.floor(bitLen / 4294967296) >>> 0, false);

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let i = 0; i < padLen; i += 64) {
    for (let t = 0; t < 16; t++) w[t] = view.getUint32(i + t * 4, false);
    for (let t = 16; t < 64; t++) {
      const s0 = ((w[t - 15] >>> 7) | (w[t - 15] << 25)) ^ ((w[t - 15] >>> 18) | (w[t - 15] << 14)) ^ (w[t - 15] >>> 3);
      const s1 = ((w[t - 2] >>> 17) | (w[t - 2] << 15)) ^ ((w[t - 2] >>> 19) | (w[t - 2] << 13)) ^ (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let t = 0; t < 64; t++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + POP_SHA256_K[t] + w[t]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((v) => v.toString(16).padStart(8, '0')).join('');
}

function verifyPopAdminPasswordSync(inputPw) {
  const normalized = String(inputPw ?? '')
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .trim();
  return computePopSha256Sync(`${POP_ADMIN_AUTH_SALT}${normalized}`) === POP_ADMIN_AUTH_HASH;
}

function formatMoneyInput(raw) {
  const digits = String(raw ?? '').replace(/\D/g, '');
  return digits ? Number(digits).toLocaleString('ko-KR') : '';
}

function handleFormattedMoneyChange(e, onValue) {
  const el = e.target;
  const raw = String(el.value ?? '');
  const caret = typeof el.selectionStart === 'number' ? el.selectionStart : raw.length;
  const digitsBefore = raw.slice(0, caret).replace(/\D/g, '').length;
  const formatted = formatMoneyInput(raw);
  onValue(formatted);
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => {
      if (!el || document.activeElement !== el) return;
      let nextCaret = 0;
      let seen = 0;
      while (nextCaret < formatted.length && seen < digitsBefore) {
        if (/\d/.test(formatted[nextCaret])) seen += 1;
        nextCaret += 1;
      }
      try {
        el.setSelectionRange(nextCaret, nextCaret);
      } catch (_) {}
    });
  }
}

function buildPopJpgFilename(popTitle, pkgName, items, count) {
  const cleanPart = (s, maxLen = 28) =>
    String(s ?? '')
      .replace(/[\\/:*?"<>|]/g, '')
      .replace(/\s+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, maxLen);

  const activeItems = Array.isArray(items) ? items.slice(0, Math.min(MAX_POP_ITEMS, Math.max(1, Number(count) || 1))) : [];
  const rawTitle = popTitle || pkgName || activeItems[0]?.name || '삼성스토어진주POP';
  const titlePart = cleanPart(rawTitle, 28);
  const models = activeItems
    .map((it) => String(it?.model || '').toUpperCase().replace(/[^A-Z0-9-]/g, ''))
    .filter(Boolean);
  let modelPart = '';
  if (models.length > 0) {
    const joinedModels =
      models.length > 2 ? `${models.slice(0, 2).join('+')}외${models.length - 2}` : models.join('+');
    if (!titlePart.toUpperCase().includes(models[0])) {
      modelPart = cleanPart(joinedModels, 32);
    }
  }
  const d = new Date();
  const datePart = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const full = [titlePart, modelPart, datePart].filter(Boolean).join('_');
  return `${full || 'POP_A3'}.jpg`;
}

function computePriceAnomalies(items, count, t, bs, subPkgMonths) {
  const warnings = [];
  if (bs.isMix && bs.combinedTotalPct >= 75) {
    warnings.push(`통합 할인율이 ${bs.combinedTotalPct}%로 비정상적으로 높습니다. 정상가·금액·캐시백 단위를 확인하세요.`);
  }
  if (!bs.isMix && t.gen > 0 && bs.genTotalPct >= 75) {
    warnings.push(`일반구매 할인율이 ${bs.genTotalPct}%로 비정상적으로 높습니다. 정상가 또는 패키지 금액을 확인하세요.`);
  }
  if (!bs.isMix && t.subs > 0 && bs.subTotalPct >= 75) {
    warnings.push(`구독 총 할인율이 ${bs.subTotalPct}%로 비정상적으로 높습니다. 정상가·월 구독료·제휴카드 할인을 확인하세요.`);
  }
  if (t.gen > 0 && !t.subs && t.sum > 0 && t.pkg > t.sum) {
    warnings.push(`패키지 금액(${w_(t.pkg)})이 정상가 합계(${w_(t.sum)})보다 큽니다.`);
  }
  if (t.gen > 0 && t.pkg > 0 && bs.genCashNum >= t.pkg) {
    warnings.push(`일반 캐시백(${w_(bs.genCashNum)})이 결제금액(${w_(t.pkg)}) 이상입니다.`);
  }
  if (t.subs > 0 && t.displayAll > 0 && bs.subCashNum >= t.displayAll) {
    warnings.push(`구독 캐시백(${w_(bs.subCashNum)})이 구독 총 납입액(${w_(t.displayAll)}) 이상입니다.`);
  }
  if (t.subs > 0 && t.month > 0 && t.cardMonthly >= t.month) {
    warnings.push(`제휴카드 월 청구할인(${w_(t.cardMonthly)})이 월 구독료(${w_(t.month)}) 이상입니다.`);
  }
  const active = Array.isArray(items) ? items.slice(0, count) : [];
  active.forEach((it, idx) => {
    if (!it?.sub) return;
    const was = num(it.was);
    const fee = num(it.fee);
    const months = num(it.months);
    if (fee > 0 && was > 0 && fee >= was) {
      warnings.push(`제품 ${idx + 1}: 월 구독료(${w_(fee)})가 정상가(${w_(was)}) 이상입니다.`);
    } else if (fee > 0 && months > 0 && was > 0 && fee * months > was * 2) {
      warnings.push(`제품 ${idx + 1}: 구독 총 납입액(${w_(fee * months)})이 정상가(${w_(was)})의 2배를 초과합니다.`);
    }
    if (months > 0 && (months < 12 || months > 120)) {
      warnings.push(`제품 ${idx + 1}: 구독 기간(${months}개월)이 일반 범위(12~120개월)를 벗어났습니다.`);
    }
  });
  const pkgM = num(subPkgMonths);
  if (t.subs > 0 && pkgM > 0 && (pkgM < 12 || pkgM > 120)) {
    warnings.push(`구독 패키지 기간(${pkgM}개월)이 일반 범위(12~120개월)를 벗어났습니다.`);
  }
  return warnings;
}

function snapshotHasMeaningfulWork(snap, title = '') {
  if (String(title || '').trim()) return true;
  if (!snap || typeof snap !== 'object') return false;
  const activeCount = Math.min(MAX_POP_ITEMS, Math.max(1, Number(snap.count) || 1));
  const list = Array.isArray(snap.items) ? snap.items.slice(0, activeCount) : [];
  if (
    list.some(
      (it) =>
        it &&
        (String(it.model || '').trim() ||
          String(it.name || '').trim() ||
          String(it.was || '').trim() ||
          String(it.fee || '').trim() ||
          Boolean(it.sub))
    )
  ) {
    return true;
  }
  const urls = Array.isArray(snap.imageDataUrls) ? snap.imageDataUrls.slice(0, activeCount) : [];
  if (urls.some(Boolean)) return true;
  return [
    snap.pkgName,
    snap.pkgPrice,
    snap.pkgCash,
    snap.pkgCond,
    snap.subPkgFee,
    snap.subCardDisc,
    snap.subCardTarget,
    snap.subCash,
    snap.subCond
  ].some((v) => String(v || '').trim());
}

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

const VERSION = 'v5.18 AI 스튜디오 (2026-12-28)';
const STORE = {
  name: '삼성스토어 진주',
  footerBrand: '삼성스토어 진주 / 갤러리아 진주',
  slogan: '우리 집에 맞는 가전, 상담부터 설치까지',
  footer: '자세한 구매 조건은 매장 담당자에게 문의해 주세요.'
};
const LEGACY_DEFAULT_NOTICE =
  '혜택가는 결제 수단·구매 조건에 따라 달라질 수 있습니다. 재고 및 행사 사정에 따라 조기 종료될 수 있습니다.';
const DEFAULT_LEGAL_NOTICE = [
  '• 최종 혜택가·월 이용료는 제휴카드·전월 실적·캐시백 조건 충족 기준이며, 결제 수단·조건에 따라 달라질 수 있습니다.',
  '• 캐시백·상품권·포인트는 사후 지급 또는 청구할인 방식일 수 있으며, 취소·반품·조건 미충족 시 환수될 수 있습니다.',
  '• 제휴카드 청구할인은 전월 목표실적(제외 항목 별도) 충족 시 적용되며, 미달 시 기본 요금이 청구됩니다(카드사 약관 기준).',
  '• AI 구독은 약정기간 기준이며 중도 해지 시 위약금·할인 반환금이 발생할 수 있고, 케어·무상수리 범위는 품목별 상이합니다.',
  '• 정상가는 공식 출고가 기준이며, 당사·백화점·카드사 사정 및 재고 소진 시 사전 예고 없이 변경·조기 종료될 수 있습니다.',
  '• 제품 이미지는 연출 컷이며 표기 오류 시 매장 전산 및 최종 계약서가 우선합니다. 상세 조건은 담당자에게 문의해 주세요.'
].join('\n');
const DEFAULT_MONTHLY = {
  month: '2027년 1월',
  promoLogo: '',
  headline: '새해 맞이 가전 혜택전',
  subcopy: '결혼 · 이사 · 입주 고객을 위한 특별 제안',
  period: '2027.01.01 ~ 01.31',
  benefits: '',
  notice: DEFAULT_LEGAL_NOTICE,
  slogan: STORE.slogan,
  gold: '#e3c27a'
};
const MF = {
  month: '행사 월',
  promoLogo: '행사 로고 · 배지 (자동 추출)',
  headline: '큰 제목',
  subcopy: '부제',
  period: '행사 기간',
  notice: '유의사항 (법적 고지)',
  slogan: '우측 하단 멘트',
  gold: '포인트 색상'
};
const FONT_STACK = "'Noto Sans KR','Malgun Gothic',sans-serif";

const POP_DESIGN_THEMES = [
  {
    id: 'ssf_7th',
    label: '🍀 삼세페 7주년',
    desc: '1~2월 공식 · 블루→라임',
    top: '#ffffff',
    mid: '#f4faf6',
    bot: '#e8f5ec',
    accent: '#3e75a2',
    accentMid: '#66ad7b',
    accentEnd: '#b3d467',
    isLight: true
  },
  {
    id: 'classic',
    label: '클래식 네이비',
    desc: '삼성스토어 프리미엄',
    top: '#0b1438',
    mid: '#14225a',
    bot: '#080d26',
    accent: '#e3c27a',
    isLight: false
  },
  {
    id: 'luxury',
    label: '갤러리아 럭셔리',
    desc: '아이보리 백화점 DM',
    top: '#faf7f2',
    mid: '#f4ede2',
    bot: '#ece2d2',
    accent: '#b89352',
    isLight: true
  },
  {
    id: 'tech',
    label: 'AI 구독 다크테크',
    desc: '네온 글래스 · 구독형',
    top: '#050a18',
    mid: '#0b1936',
    bot: '#040814',
    accent: '#38bdf8',
    isLight: false
  },
  {
    id: 'sale',
    label: '초특가 세일 전단',
    desc: '레드/골드 할인 임팩트',
    top: '#8f0a17',
    mid: '#c4161c',
    bot: '#5c060e',
    accent: '#fde047',
    isLight: false
  },
  {
    id: 'wedding_editorial',
    label: '웨딩 로즈골드',
    desc: '혼수·입주 에디토리얼',
    top: '#261124',
    mid: '#481f42',
    bot: '#190a18',
    accent: '#f2c6c2',
    isLight: false
  },
  {
    id: 'minimal',
    label: '모던 미니멀',
    desc: '퓨어 화이트 스튜디오',
    top: '#f8fafc',
    mid: '#eef2f7',
    bot: '#e2e8f0',
    accent: '#1428a0',
    isLight: true
  }
];

const POP_LAYOUT_MODES = [
  { id: 'grid', label: '균등 카드', desc: '기본 격자 분할' },
  { id: 'hero', label: '히어로 강조', desc: '1번 주력 대형' },
  { id: 'collage', label: '포커스 콜라주', desc: '중앙 메인·주변 떠있는 카드' },
  { id: 'showroom', label: '쇼룸 진열', desc: '누끼 · 균등 스포트라이트' },
  { id: 'showroom_vip', label: 'VIP 쇼룸 스테이지', desc: '히어로 대형 · 계단식 축소' },
  { id: 'list', label: '가로 리스트', desc: '카탈로그 줄맞춤' }
];

const POP_LAYOUT_RECOMMENDATIONS = {
  1: {
    best: 'showroom_vip',
    picks: ['showroom_vip', 'showroom', 'collage'],
    reason: '단품 1개는 3D 단상·스포트라이트 구도로 백화점 쇼케이스처럼 압도적으로 돋보입니다.'
  },
  2: {
    best: 'hero',
    picks: ['hero', 'showroom_vip', 'grid'],
    reason: '2개 세트는 주력 1대 대형 강조(히어로) 또는 계단식 VIP 무대가 가장 시원하게 보입니다.'
  },
  3: {
    best: 'collage',
    picks: ['collage', 'showroom_vip', 'grid'],
    reason: '3종 패키지는 중앙 메인 + 좌우 대칭 콜라주 구도의 시각적 균형감이 가장 뛰어납니다.'
  },
  4: {
    best: 'grid',
    picks: ['grid', 'collage', 'list'],
    reason: '4종 풀패키지는 2×2 격자(좌 사진·우 스펙)로 4품목 모두 크고 깔끔하게 비교됩니다.'
  },
  5: {
    best: 'collage',
    picks: ['collage', 'hero', 'showroom_vip'],
    reason: '5종 대형 패키지는 좌2·중앙1·우2 대칭 콜라주 또는 1+2×2 히어로 구도가 빈칸 없이 고급스럽습니다.'
  }
};

const POP_LAYOUT_DESC_5 = {
  grid: '2+3 피라미드 분할',
  hero: '좌 1대형 · 우 2×2',
  collage: '좌2 · 중앙1 · 우2 대칭',
  showroom: '2단 스포트라이트',
  showroom_vip: '좌 대형 단상 · 우 2×2',
  list: '5줄 카탈로그'
};

const POP_SHAPE_LABELS = {
  tall: '세로',
  square: '표준',
  wide: '가로',
  ultrawide: '초가로'
};

function getLayoutSlotBoxes(layoutMode, count, items) {
  const n = Math.min(MAX_POP_ITEMS, Math.max(1, Number(count) || 1));
  const W = 265;
  const H = 144;
  const G = 4;
  const list = Array.isArray(items) ? items : [];
  const hasSub = (idx) => Boolean(list[idx]?.sub);

  if (layoutMode === 'collage' && n >= 2) {
    if (n === 2) {
      return [
        { w: 140, h: 90, isHero: true },
        { w: 99, h: 122 - 33 - (hasSub(1) ? 12.5 : 5) - 3, isHero: false }
      ];
    }
    if (n === 3) {
      return [
        { w: 105, h: 92, isHero: true },
        { w: 63, h: 122 - 31 - (hasSub(1) ? 12 : 5) - 3, isHero: false },
        { w: 63, h: 122 - 31 - (hasSub(2) ? 12 : 5) - 3, isHero: false }
      ];
    }
    if (n === 5) {
      const sideW = 77;
      const centerW = 103;
      const sH = (H - G) / 2;
      return [
        { w: centerW - 10, h: H - 36 - 16, isHero: true },
        ...[1, 2, 3, 4].map((idx) => ({
          w: sideW - 7,
          h: sH - 26 - (hasSub(idx) ? 10.5 : 3.5) - 2.5,
          isHero: false
        }))
      ];
    }
    return [
      { w: 116, h: 92, isHero: true },
      { w: 135 * 0.44 - 4, h: 60, isHero: false },
      { w: 58.5, h: 72 - 27 - (hasSub(2) ? 11 : 3.5) - 2.5, isHero: false },
      { w: 58.5, h: 72 - 27 - (hasSub(3) ? 11 : 3.5) - 2.5, isHero: false }
    ];
  }

  if (layoutMode === 'showroom') {
    if (n === 5) {
      return [0, 1, 2, 3, 4].map((idx) => {
        const isTop = idx < 2;
        const slotW = isTop ? W / 2 : W / 3;
        const badgePad = hasSub(idx) ? 7.5 : 0;
        return {
          w: Math.min(slotW - 10, isTop ? 96 : 68),
          h: 38 - badgePad,
          isHero: false
        };
      });
    }
    const slotW = W / n;
    const pad = n === 1 ? 36 : n === 2 ? 12 : 5;
    const imgAreaH = H - 46 - 10;
    const imgAreaW = slotW - pad * 2;
    const maxPicW = n === 1 ? 156 : n === 2 ? 108 : n === 3 ? 78 : 58;
    return Array.from({ length: n }, (_, idx) => ({
      w: Math.min(imgAreaW, maxPicW),
      h: imgAreaH - 4 - (hasSub(idx) ? 10 : 0),
      isHero: false
    }));
  }

  if (layoutMode === 'list') {
    const rowH = (H - (n - 1) * G) / n;
    const imgBoxW = n === 5 ? Math.min(54, rowH * 1.45) : Math.min(n === 1 ? 105 : 68, rowH * 1.15);
    const imgBoxH = rowH - (n === 5 ? 5 : 8);
    return Array.from({ length: n }, () => ({ w: imgBoxW, h: imgBoxH, isHero: false }));
  }

  if (layoutMode === 'showroom_vip' || layoutMode === 'zigzag') {
    if (n === 5) {
      return [
        { w: 92, h: 87, isHero: true },
        { w: 72, h: 48 - (hasSub(1) ? 8.5 : 3) - 1, isHero: false },
        { w: 72, h: 48 - (hasSub(2) ? 8.5 : 3) - 1, isHero: false },
        { w: 72, h: 45 - (hasSub(3) ? 8.5 : 3) - 1, isHero: false },
        { w: 72, h: 45 - (hasSub(4) ? 8.5 : 3) - 1, isHero: false }
      ];
    }
    const vipWeightsMap = { 1: [1.0], 2: [0.62, 0.38], 3: [0.47, 0.30, 0.23], 4: [0.36, 0.24, 0.21, 0.19] };
    const vipHScalesMap = { 1: [1.0], 2: [1.0, 0.70], 3: [1.0, 0.72, 0.53], 4: [1.0, 0.74, 0.56, 0.43] };
    const maxPicH = H - 45 - 16;
    const wts = vipWeightsMap[n];
    const hsc = vipHScalesMap[n];
    return wts.map((wt, i) => ({
      w: Math.max(28, W * wt - (i === 0 ? 12 : 8)),
      h: Math.max(30, maxPicH * hsc[i]),
      isHero: i === 0
    }));
  }

  if (layoutMode === 'hero' && n >= 2) {
    if (n === 5) {
      const heroW = 118;
      const cw = (W - heroW - G - G) / 2;
      const ch = (H - G) / 2;
      return [
        { w: heroW - 10, h: H - 38 - 16, isHero: true },
        ...[1, 2, 3, 4].map((idx) => ({
          w: cw - 7,
          h: ch - 26.5 - (hasSub(idx) ? 10.5 : 3.5) - 2.5,
          isHero: false
        }))
      ];
    }
    const heroW = n === 2 ? 162 : 148;
    const subW = W - heroW - G;
    const subCount = n - 1;
    const subH = (H - (subCount - 1) * G) / subCount;
    return [
      { w: heroW - 12, h: H - 38 - 16, isHero: true },
      ...Array.from({ length: subCount }, (_, k) =>
        subCount === 1
          ? { w: subW - 10, h: subH - 35 - (hasSub(k + 1) ? 12.5 : 5) - 3, isHero: false }
          : { w: subW * 0.42 - 4, h: subH - 8, isHero: false }
      )
    ];
  }

  // grid (default)
  if (n === 5) {
    const topH = 72;
    const botH = H - topH - G;
    const topW = (W - G) / 2;
    const botW = (W - G * 2) / 3;
    return [
      { w: topW * 0.4, h: topH - 8, isHero: false },
      { w: topW * 0.4, h: topH - 8, isHero: false },
      ...[2, 3, 4].map((idx) => ({
        w: botW - 8,
        h: botH - 26.5 - (hasSub(idx) ? 10.5 : 3.5) - 2.5,
        isHero: false
      }))
    ];
  }
  const cols = n === 4 ? 2 : n;
  const rows = n === 4 ? 2 : 1;
  const w = (W - (cols - 1) * G) / cols;
  const h = (H - (rows - 1) * G) / rows;
  if (n === 4) {
    return [0, 1, 2, 3].map(() => ({ w: w * 0.38, h: h - 8, isHero: false }));
  }
  const tH = n === 1 ? 40 : n === 2 ? 36 : 33;
  return Array.from({ length: n }, (_, idx) => {
    const isMainBadge = (layoutMode === 'hero' || layoutMode === 'collage') && idx === 0;
    const topPad = isMainBadge || hasSub(idx) ? 12.5 : 5;
    return { w: w - 10, h: h - tH - topPad - 3, isHero: idx === 0 };
  });
}

function getImageAspectProfiles(images, count, autoCutout = true) {
  const n = Math.min(MAX_POP_ITEMS, Math.max(1, Number(count) || 1));
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const img = images && images[i];
    if (!img || !img.naturalWidth || !img.naturalHeight) {
      out.push(null);
      continue;
    }
    const srcObj = autoCutout && typeof getCutoutImage === 'function' ? getCutoutImage(img) : { canvas: img };
    const src = (srcObj && srcObj.canvas) || img;
    const sw = src.naturalWidth || src.width || img.naturalWidth;
    const sh = src.naturalHeight || src.height || img.naturalHeight;
    if (!sw || !sh) {
      out.push(null);
      continue;
    }
    const aspect = sw / sh;
    let kind = 'square';
    if (aspect >= 2.2) kind = 'ultrawide';
    else if (aspect >= 1.28) kind = 'wide';
    else if (aspect <= 0.78) kind = 'tall';
    out.push({ aspect, kind });
  }
  return out;
}

function computePriceHierarchyScaleFactors(layoutMode, items, images, count, autoCutout = true) {
  const n = Math.min(MAX_POP_ITEMS, Math.max(1, Number(count) || 1));
  const scales = Array(n).fill(1);
  if (n < 2 || layoutMode === 'list') return scales;

  const slots = getLayoutSlotBoxes(layoutMode, n, items);
  const profiles = getImageAspectProfiles(images, n, autoCutout);
  const prices = (Array.isArray(items) ? items : []).slice(0, n).map((it) => num(it?.was));

  let topIdx = -1;
  let topPrice = 0;
  for (let i = 0; i < n; i += 1) {
    if (prices[i] > topPrice && profiles[i]?.aspect > 0) {
      topPrice = prices[i];
      topIdx = i;
    }
  }
  if (topIdx < 0 || topPrice <= 0) return scales;

  const naturalFit = (i) => {
    const sl = slots[i];
    const asp = profiles[i]?.aspect || 1;
    const k = Math.min(sl.w / asp, sl.h);
    return { dw: asp * k, dh: k, area: asp * k * k };
  };

  const mainFit = naturalFit(topIdx);
  const effectiveMainH = Math.max(mainFit.dh, slots[topIdx].h * 0.45);

  for (let i = 0; i < n; i += 1) {
    if (i === topIdx || !profiles[i]?.aspect || prices[i] <= 0 || prices[i] >= topPrice * 0.98) continue;
    const ratio = prices[i] / topPrice;
    const fit = naturalFit(i);

    let maxAreaRatio;
    if (ratio <= 0.25) maxAreaRatio = 0.72;
    else if (ratio < 0.75) maxAreaRatio = 0.72 + ((ratio - 0.25) / 0.50) * 0.22;
    else maxAreaRatio = 0.96;

    let scale = 1;
    const maxArea = mainFit.area * maxAreaRatio;
    if (fit.area > maxArea) {
      scale = Math.min(scale, Math.sqrt(maxArea / fit.area));
    }
    if (ratio < 0.75) {
      const maxHeightRatio = ratio <= 0.25 ? 1.30 : 1.30 + ((ratio - 0.25) / 0.50) * 0.25;
      const maxH = effectiveMainH * maxHeightRatio;
      if (fit.dh > maxH) {
        scale = Math.min(scale, maxH / fit.dh);
      }
    }
    scales[i] = clamp(scale, 0.52, 1.0);
  }
  return scales;
}

function evaluateLayoutVisualFit(layoutMode, items, count, profiles) {
  const slots = getLayoutSlotBoxes(layoutMode, count, items);
  let fillSum = 0;
  let totalArea = 0;
  let minHeight = Infinity;
  let heroArea = 0;
  let subAreaSum = 0;
  let subCount = 0;

  for (let i = 0; i < slots.length; i += 1) {
    const sl = slots[i];
    const aspect = profiles[i]?.aspect || 1.0;
    const k = Math.min(sl.w / aspect, sl.h);
    const dw = aspect * k;
    const dh = k;
    const area = dw * dh;
    const slotArea = Math.max(1, sl.w * sl.h);
    fillSum += (area / slotArea) * 100;
    totalArea += area;
    if (dh < minHeight) minHeight = dh;
    if (i === 0) heroArea = area;
    else {
      subAreaSum += area;
      subCount += 1;
    }
  }

  const avgFill = slots.length ? fillSum / slots.length : 0;
  const avgSubArea = subCount ? subAreaSum / subCount : heroArea || 1;
  const heroRatio = subCount ? heroArea / Math.max(1, avgSubArea) : 1;
  return {
    layoutMode,
    avgFill,
    totalArea,
    minHeight: minHeight === Infinity ? 0 : minHeight,
    heroRatio
  };
}

function analyzePopComposition(items, count, prefMode = 'auto', images = null, autoCutout = true, currentLayoutMode = '') {
  const n = Math.min(MAX_POP_ITEMS, Math.max(1, Number(count) || 1));
  const profiles = getImageAspectProfiles(images, n, autoCutout);
  const loadedProfiles = profiles.filter(Boolean);
  const loadedCount = loadedProfiles.length;
  const hasImageSignal = loadedCount > 0;
  const kindCounts = { tall: 0, square: 0, wide: 0, ultrawide: 0 };
  loadedProfiles.forEach((p) => {
    kindCounts[p.kind] += 1;
  });
  const shapeSummary = hasImageSignal
    ? ['tall', 'wide', 'ultrawide', 'square']
        .filter((k) => kindCounts[k] > 0)
        .map((k) => `${POP_SHAPE_LABELS[k]}${kindCounts[k]}`)
        .join('·')
    : '';

  if (n === 1) {
    if (hasImageSignal && profiles[0]) {
      const k = profiles[0].kind;
      const singleMap = {
        tall: {
          picks: ['list', 'showroom', 'grid'],
          reason: '세로형 제품(냉장고·워시타워 등)은 가로 리스트의 세로 대형 슬롯(높이 136mm)에서 여백 없이 훨씬 크게 보입니다.'
        },
        wide: {
          picks: ['showroom', 'grid', 'showroom_vip'],
          reason: '가로형 제품(TV·모니터 등)은 쇼룸 진열 슬롯 비율에 딱 맞아 충진율이 가장 높고 시원하게 보입니다.'
        },
        ultrawide: {
          picks: ['showroom_vip', 'collage', 'grid'],
          reason: '초가로형 제품(사운드바)은 VIP 쇼룸의 253mm 와이드 무대에서 가로 폭을 최대로 살려줍니다.'
        },
        square: {
          picks: ['showroom_vip', 'showroom', 'collage'],
          reason: '단품 1개는 3D 단상·스포트라이트 구도로 백화점 쇼케이스처럼 압도적으로 돋보입니다.'
        }
      };
      const picked = singleMap[k] || singleMap.square;
      return {
        effectiveType: 'single',
        detectedType: 'single',
        hasPriceSignal: false,
        hasImageSignal: true,
        shapeSummary,
        orderSuggestion: null,
        badgeText: '단품 쇼케이스',
        best: picked.picks[0],
        picks: picked.picks,
        reason: picked.reason,
        promoteCandidate: null
      };
    }
    return {
      effectiveType: 'single',
      detectedType: 'single',
      hasPriceSignal: false,
      hasImageSignal: false,
      shapeSummary: '',
      orderSuggestion: null,
      badgeText: '단품 쇼케이스',
      best: 'showroom_vip',
      picks: ['showroom_vip', 'showroom', 'collage'],
      reason: '단품 1개는 3D 단상·스포트라이트 구도로 백화점 쇼케이스처럼 압도적으로 돋보입니다.',
      promoteCandidate: null
    };
  }

  const active = (Array.isArray(items) ? items : []).slice(0, n);
  const priced = active
    .map((it, idx) => ({
      idx,
      was: num(it?.was),
      name: String(it?.name || it?.model || `제품 ${idx + 1}`).trim()
    }))
    .filter((p) => p.was > 0);

  let hasPriceSignal = false;
  let detectedType = n === 4 ? 'equal' : 'hero';
  let topItem = null;
  let topRatio = 0;
  let topShare = 0;

  if (priced.length >= 2) {
    hasPriceSignal = true;
    topItem = priced.reduce((best, cur) => (cur.was > best.was ? cur : best), priced[0]);
    const totalWas = priced.reduce((acc, cur) => acc + cur.was, 0);
    const othersAvg = (totalWas - topItem.was) / (priced.length - 1);
    topRatio = othersAvg > 0 ? topItem.was / othersAvg : 0;
    topShare = totalWas > 0 ? topItem.was / totalWas : 0;
    const shareThreshold = n === 2 ? 0.65 : n === 3 ? 0.50 : 0.45;
    detectedType = topRatio >= 1.8 || topShare >= shareThreshold ? 'hero' : 'equal';
  }

  const effectiveType = prefMode === 'equal' || prefMode === 'hero' ? prefMode : detectedType;
  const subCount = active.filter((it) => Boolean(it?.sub)).length;

  // 5개 균등(2+3) 슬롯 순서 최적화 제안 (상단 2칸=세로형, 하단 3칸=가로형)
  let orderSuggestion = null;
  if (hasImageSignal && loadedCount >= 2 && n === 5 && currentLayoutMode === 'grid') {
    const curFit = evaluateLayoutVisualFit('grid', active, 5, profiles);
    const sortedIndices = [0, 1, 2, 3, 4].sort((a, b) => {
      const aspA = profiles[a]?.aspect ?? 1.0;
      const aspB = profiles[b]?.aspect ?? 1.0;
      if (Math.abs(aspA - aspB) > 0.05) return aspA - aspB;
      return a - b;
    });
    const reorderedItems = sortedIndices.map((idx) => active[idx]);
    const reorderedProfiles = sortedIndices.map((idx) => profiles[idx]);
    const newFit = evaluateLayoutVisualFit('grid', reorderedItems, 5, reorderedProfiles);
    if (curFit.totalArea > 0 && newFit.totalArea >= curFit.totalArea * 1.18) {
      orderSuggestion = {
        order: sortedIndices,
        gainPct: Math.round(((newFit.totalArea - curFit.totalArea) / curFit.totalArea) * 100)
      };
    }
  }

  const scorePoolByImage = (pool, isHeroFamily) => {
    const metrics = pool.map((lm) => evaluateLayoutVisualFit(lm, active, n, profiles));
    const maxArea = Math.max(...metrics.map((m) => m.totalArea), 1);
    return metrics
      .map((m) => {
        const areaNorm = (m.totalArea / maxArea) * 100;
        const minHScore = Math.min(100, (m.minHeight / 18) * 100);
        let score = m.avgFill * 0.45 + areaNorm * 0.35 + minHScore * 0.20;
        let inverted = false;
        if (isHeroFamily) {
          if (m.heroRatio < 0.95) {
            score -= Math.min(32, 10 + (1.0 - m.heroRatio) * 45);
            inverted = true;
          } else if (m.heroRatio >= 1.15) {
            score += Math.min(8, (m.heroRatio - 1.0) * 4);
          }
        }
        return { ...m, score, inverted };
      })
      .sort((a, b) => b.score - a.score);
  };

  if (effectiveType === 'equal') {
    const lockListFirst = (n === 4 && subCount >= 3) || (n === 5 && subCount >= 2);
    const equalPicksMap = {
      2: ['showroom', 'grid', 'list'],
      3: ['grid', 'showroom', 'list'],
      4: subCount >= 3 ? ['list', 'grid', 'showroom'] : ['grid', 'list', 'showroom'],
      5: subCount >= 2 ? ['list', 'grid', 'showroom'] : ['grid', 'list', 'showroom']
    };
    let picks = equalPicksMap[n] || ['grid', 'showroom', 'list'];
    let shapeNote = '';

    if (hasImageSignal) {
      const ranked = scorePoolByImage(['grid', 'showroom', 'list'], false);
      if (lockListFirst) {
        picks = ['list', ...ranked.filter((r) => r.layoutMode !== 'list').map((r) => r.layoutMode)];
        shapeNote = '구독 비교가 우선이라 가로 리스트를 유지했고, 다음 추천은 사진 비율 기준으로 정렬했습니다.';
      } else {
        picks = ranked.map((r) => r.layoutMode);
        const top = ranked[0];
        const topLabel = POP_LAYOUT_MODES.find((m) => m.id === top.layoutMode)?.label || top.layoutMode;
        if (kindCounts.tall >= Math.ceil(loadedCount / 2) && top.layoutMode === 'showroom') {
          shapeNote = `사진 비율(${shapeSummary}) 기준 '${topLabel}'이 세로 가전을 가장 크게 채웁니다(충진 ${Math.round(top.avgFill)}%).`;
        } else if (kindCounts.ultrawide > 0) {
          shapeNote = `사진 비율(${shapeSummary}) 기준 초가로형 시인성까지 고려해 '${topLabel}' 구도를 추천합니다(충진 ${Math.round(top.avgFill)}%).`;
        } else {
          shapeNote = `사진 비율(${shapeSummary}) 실측 결과 '${topLabel}'의 충진율(${Math.round(top.avgFill)}%)·크기 균형이 가장 우수합니다.`;
        }
      }
    }

    const best = picks[0];
    const equalReasonMap = {
      2: '2개 동급 모델은 스포트라이트 쇼룸 진열로 두 제품을 시원하게 나란히 보여주는 구도가 가장 돋보입니다.',
      3: '3개 동급 모델은 3열 균등 카드로 모든 제품을 동일한 비중으로 깔끔하게 배치하는 구도를 추천합니다.',
      4:
        subCount >= 3
          ? '구독 품목이 많아 4줄 가로 리스트로 정상가·월 구독료·약정기간을 한눈에 비교하기 가장 좋습니다.'
          : '4개 동급 모델은 2×2 균등 격자(좌 사진·우 스펙)로 4품목 모두 크고 깔끔하게 비교됩니다.',
      5:
        subCount >= 2
          ? '구독이 포함된 5개 동급 세트는 5줄 가로 리스트 카탈로그로 전 품목 조건을 비교하기 가장 깔끔합니다.'
          : '5개 동급 모델은 상단 2대형 + 하단 3컴팩트(2+3) 균등 피라미드 구도가 가장 시원하게 채워집니다.'
    };
    const baseReason = hasPriceSignal
      ? `가격 비중이 고르게 분포되어(최고가 ${Math.round(topShare * 100)}%) ${equalReasonMap[n] || '균등 계열을 추천합니다.'}`
      : equalReasonMap[n] || `${n}개 메인 모델을 동등한 비중으로 보여주는 균등 계열을 추천합니다.`;

    return {
      effectiveType: 'equal',
      detectedType,
      hasPriceSignal,
      hasImageSignal,
      shapeSummary,
      orderSuggestion,
      badgeText: '동급 메인 구성',
      best,
      picks,
      reason: shapeNote || baseReason,
      promoteCandidate: null
    };
  }

  const promoteCandidate =
    hasPriceSignal && topItem && topItem.idx > 0
      ? { idx: topItem.idx, name: topItem.name, was: topItem.was }
      : null;

  const heroPicksMap = {
    2: ['hero', 'showroom_vip', 'collage'],
    3: ['collage', 'showroom_vip', 'hero'],
    4: ['hero', 'collage', 'showroom_vip'],
    5: ['collage', 'hero', 'showroom_vip']
  };
  let heroPicks = heroPicksMap[n] || ['hero', 'showroom_vip', 'collage'];
  let heroShapeNote = '';

  if (hasImageSignal) {
    const ranked = scorePoolByImage(['hero', 'collage', 'showroom_vip'], true);
    heroPicks = ranked.map((r) => r.layoutMode);
    const top = ranked[0];
    const topLabel = POP_LAYOUT_MODES.find((m) => m.id === top.layoutMode)?.label || top.layoutMode;
    const avoidedInversion = ranked.some((r) => r.inverted && r.layoutMode !== top.layoutMode);
    const josaEul = (word) => {
      const ch = String(word || '').slice(-1);
      const code = ch.charCodeAt(0);
      if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 === 0 ? '를' : '을';
      return '을(를)';
    };
    if (avoidedInversion) {
      heroShapeNote = `사진 비율(${shapeSummary}) 기준 히어로가 보조보다 작아지지 않도록 '${topLabel}'${josaEul(topLabel)} 1순위로 추천합니다(충진 ${Math.round(top.avgFill)}%).`;
    } else if (kindCounts.ultrawide > 0) {
      heroShapeNote = `사진 비율(${shapeSummary}) 기준 초가로형(사운드바) 시인성과 히어로 균형이 가장 좋은 '${topLabel}'${josaEul(topLabel)} 추천합니다(충진 ${Math.round(top.avgFill)}%).`;
    } else {
      heroShapeNote = `사진 비율(${shapeSummary}) 실측 결과 '${topLabel}'의 충진율(${Math.round(top.avgFill)}%)·히어로 존재감이 가장 뛰어납니다.`;
    }
  }

  const heroBest = heroPicks[0];
  const heroHint =
    n === 3
      ? '중앙 대형 + 좌우 대칭(1+1+1) 포커스 콜라주가 가장 돋보입니다.'
      : n === 5
        ? '좌2·중앙1·우2 완벽 대칭 포커스 콜라주가 빈칸 없이 가장 고급스럽습니다.'
        : '1번을 크게 띄우고 하위 패키지를 받쳐주는 히어로 강조 구도가 최적입니다.';

  return {
    effectiveType: 'hero',
    detectedType,
    hasPriceSignal,
    hasImageSignal,
    shapeSummary,
    orderSuggestion,
    badgeText: '히어로 + 하위 패키지',
    best: heroBest,
    picks: heroPicks,
    reason:
      heroShapeNote ||
      (hasPriceSignal
        ? `최고가 제품(${topItem.name}) 비중이 ${Math.round(topShare * 100)}%(${topRatio.toFixed(1)}배)로 압도적이라 ${heroHint}`
        : `주력 히어로 1대 + 하위 패키지 구성으로 ${heroHint}`),
    promoteCandidate
  };
}

const POP_HEADLINE_STYLES = [
  { id: 'bold', label: '볼드 임팩트' },
  { id: 'gradient', label: '컬러 그라데이션' },
  { id: 'serif', label: '럭셔리 명조' },
  { id: 'glow', label: '네온 글로우' },
  { id: 'ribbon', label: '배너 리본' }
];

const POP_BADGE_STICKERS = [
  { id: 'auto', label: '자동 (할인율/특가)' },
  { id: 'best', label: '★ BEST 추천' },
  { id: 'dept', label: '◆ 백화점 단독' },
  { id: 'sub', label: 'AI 구독 클럽' },
  { id: 'hot', label: '한정 특가' },
  { id: 'none', label: '표시 안 함' }
];

const POP_STUDIO_TEMPLATES = [
  {
    id: 'ssf_7th_jan',
    label: '🍀 삼세페 7주년 (1~2월)',
    desc: '블루→라임 · 공식 1~2월 행사',
    designTheme: 'ssf_7th',
    layoutMode: 'showroom_vip',
    headlineStyle: 'gradient',
    badgeSticker: 'auto',
    autoCutout: true,
    clearCustomBg: true,
    monthlyPreset: {
      month: '2027년 1~2월 삼세페',
      period: '2027.01.01 ~ 02.15',
      promoLogo: '삼성전자 세일 페스타 7주년',
      headline: '행운도 혜택도 흘러넘7',
      subcopy: '삼성전자 세일 페스타 7주년 · 다품목 최대 700만 · AI 구독 트리플 7',
      benefits:
        '다품목 최대 700만 상당 멤버십 포인트 혜택\n삼성 AI 구독 트리플 7 (7개월 반값 · 최대 7%+7%)\n삼세페 7주년 기념 특별 런칭 혜택'
    }
  },
  {
    id: 'samsung_official',
    label: '삼성 공식 프리미엄',
    desc: '네이비 · 히어로 강조',
    designTheme: 'classic',
    layoutMode: 'hero',
    headlineStyle: 'bold',
    badgeSticker: 'best',
    autoCutout: true
  },
  {
    id: 'galleria_vip',
    label: '갤러리아 VIP DM',
    desc: '아이보리 · 쇼룸 진열',
    designTheme: 'luxury',
    layoutMode: 'showroom',
    headlineStyle: 'serif',
    badgeSticker: 'dept',
    autoCutout: true
  },
  {
    id: 'ai_sub_club',
    label: 'AI 구독 클럽',
    desc: '다크테크 · 포커스 콜라주',
    designTheme: 'tech',
    layoutMode: 'collage',
    headlineStyle: 'glow',
    badgeSticker: 'sub',
    autoCutout: true
  },
  {
    id: 'flash_sale',
    label: '주말 초특가 전단',
    desc: '레드/골드 · 할인 배지',
    designTheme: 'sale',
    layoutMode: 'grid',
    headlineStyle: 'ribbon',
    badgeSticker: 'auto',
    autoCutout: true
  },
  {
    id: 'wedding_lookbook',
    label: '웨딩·혼수 에디토리얼',
    desc: '로즈골드 · VIP 쇼룸 스테이지',
    designTheme: 'wedding_editorial',
    layoutMode: 'showroom_vip',
    headlineStyle: 'serif',
    badgeSticker: 'best',
    autoCutout: true
  },
  {
    id: 'modern_catalog',
    label: '모던 카탈로그',
    desc: '미니멀 화이트 · 가로 리스트',
    designTheme: 'minimal',
    layoutMode: 'list',
    headlineStyle: 'bold',
    badgeSticker: 'none',
    autoCutout: true
  }
];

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
  },
  {
    id: 'emerald',
    label: '에메랄드 VIP',
    top: '#05241c',
    mid: '#0c4a3a',
    bot: '#031712',
    accent: '#e5cf94'
  },
  {
    id: 'purple',
    label: '미드나잇 퍼플',
    top: '#180d33',
    mid: '#311a66',
    bot: '#0f0821',
    accent: '#c4b5fd'
  }
];

const POP_BG_STYLE_DEFAULTS = {
  vector_theme: { label: '✨ 추출 컬러 테마 자동제작 (텍스트 제거·추천)', blur: 0, dim: 0 },
  cinematic: { label: '시네마틱 비네팅 (추천)', blur: 3, dim: 35 },
  ambient: { label: '엠비언트 블러 (텍스트·잡티 제거)', blur: 18, dim: 40 },
  duotone: { label: '듀오톤 컬러 그레이딩 (브랜드 통일)', blur: 2, dim: 25 },
  banner: { label: '상단 배너 페이드 (하단 그라데이션)', blur: 0, dim: 20 },
  raw: { label: '원본 이미지 + 균일 명암', blur: 0, dim: 35 }
};

const POP_AI_BG_CHIPS = [
  '웨딩·혼수 럭셔리',
  '명절 레드골드',
  '갤러리아 VIP 골드',
  'AI 네온 다크테크',
  '봄·입주 화이트 파스텔'
];

const POP_AI_COPY_TONES = [
  { id: 'premium', label: '프리미엄 백화점' },
  { id: 'impact', label: '초특가 임팩트' },
  { id: 'subscription', label: 'AI 구독 강조' },
  { id: 'wedding', label: '웨딩·신혼·입주' }
];

const POP_AI_SESSION_KEY = 'pop_ai_paid_pw_v1';

const POP_AI_ROOM_STYLES = [
  { id: 'living', label: '모던 럭셔리 거실' },
  { id: 'kitchen', label: '프리미엄 키친' },
  { id: 'dressroom', label: '호텔 드레스룸' },
  { id: 'showroom', label: '갤러리아 VIP 쇼룸' },
  { id: 'minimal_room', label: '화이트 미니멀 신혼방' }
];

function resolvePopAiEndpoint() {
  if (typeof window === 'undefined') return 'https://jcc-band.vercel.app/api/pop-ai';
  return window.location.hostname === 'jcc-band.vercel.app'
    ? '/api/pop-ai'
    : 'https://jcc-band.vercel.app/api/pop-ai';
}

async function callPopAi(payload) {
  const endpoint = resolvePopAiEndpoint();
  let res;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  } catch (_) {
    const err = new Error('AI 서버에 연결할 수 없습니다. 인터넷 연결 상태를 확인해 주세요.');
    err.code = 'NETWORK_ERROR';
    throw err;
  }
  let data = null;
  try {
    data = await res.json();
  } catch (_) {}
  if (!res.ok || !data?.success) {
    const err = new Error(data?.error || `AI 요청 실패 (HTTP ${res.status})`);
    err.code = data?.code || 'API_ERROR';
    throw err;
  }
  return data;
}

function hexToRgbTuple(hex) {
  const clean = String(hex || '#0b1438').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((ch) => ch + ch).join('') : clean;
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return [11, 20, 56];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function trimTransparentCanvas(srcCanvas, imgData, w, h, padRatio = 0.015) {
  const d = imgData.data;
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  let remaining = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (d[(y * w + x) * 4 + 3] > 24) {
        remaining += 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (remaining < 100 || maxX <= minX || maxY <= minY) return srcCanvas;
  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  if (bw >= w - 4 && bh >= h - 4) return srcCanvas;
  const pad = Math.max(2, Math.round(Math.max(bw, bh) * padRatio));
  const sx = Math.max(0, minX - pad);
  const sy = Math.max(0, minY - pad);
  const sw = Math.min(w - sx, bw + pad * 2);
  const sh = Math.min(h - sy, bh + pad * 2);
  const outCv = document.createElement('canvas');
  outCv.width = sw;
  outCv.height = sh;
  const outCtx = outCv.getContext('2d');
  outCtx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
  return outCv;
}

// 클라이언트 사이드 스마트 흰색 배경 자동 제거 + 투명 여백 자동 제거 (WeakMap 캐시로 60fps 유지)
const CUTOUT_CACHE = new WeakMap();

function getCutoutImage(img) {
  if (!img || !img.naturalWidth || !img.naturalHeight) return { canvas: null, isCutout: false };
  if (CUTOUT_CACHE.has(img)) return CUTOUT_CACHE.get(img);

  const fallback = { canvas: img, isCutout: false };
  try {
    const maxDim = 680;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;

    const sx = w >= 4 ? 1 : 0;
    const sy = h >= 4 ? 1 : 0;
    const ex = w >= 4 ? w - 2 : w - 1;
    const ey = h >= 4 ? h - 2 : h - 1;
    const corners = [
      (sy * w + sx) * 4,
      (sy * w + ex) * 4,
      (ey * w + sx) * 4,
      (ey * w + ex) * 4
    ];

    // 이미 투명 배경(PNG 누끼컷)이면 원본 그대로 사용
    let transparentCorners = 0;
    const lightNeutralCorners = [];
    for (const idx of corners) {
      const r = d[idx];
      const g = d[idx + 1];
      const b = d[idx + 2];
      const a = d[idx + 3];
      if (a < 220) {
        transparentCorners += 1;
        continue;
      }
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      if (lum > 200 && sat < 24) {
        lightNeutralCorners.push([r, g, b]);
      }
    }
    if (transparentCorners >= 2) {
      const trimmed = trimTransparentCanvas(cv, imgData, w, h, 0.015);
      const res = { canvas: trimmed, isCutout: true };
      CUTOUT_CACHE.set(img, res);
      return res;
    }

    // 코너 3곳 이상이 균일한 밝은 무채색(순백 #FFFFFF 또는 삼성 #F4F4F4/#F7F7F7)일 때만 실행
    if (lightNeutralCorners.length < 3) {
      CUTOUT_CACHE.set(img, fallback);
      return fallback;
    }
    let maxCornerDiff = 0;
    for (let i = 0; i < lightNeutralCorners.length; i += 1) {
      for (let j = i + 1; j < lightNeutralCorners.length; j += 1) {
        const diff = Math.max(
          Math.abs(lightNeutralCorners[i][0] - lightNeutralCorners[j][0]),
          Math.abs(lightNeutralCorners[i][1] - lightNeutralCorners[j][1]),
          Math.abs(lightNeutralCorners[i][2] - lightNeutralCorners[j][2])
        );
        if (diff > maxCornerDiff) maxCornerDiff = diff;
      }
    }
    if (maxCornerDiff > 26) {
      CUTOUT_CACHE.set(img, fallback);
      return fallback;
    }

    const bgR = lightNeutralCorners.reduce((s, c) => s + c[0], 0) / lightNeutralCorners.length;
    const bgG = lightNeutralCorners.reduce((s, c) => s + c[1], 0) / lightNeutralCorners.length;
    const bgB = lightNeutralCorners.reduce((s, c) => s + c[2], 0) / lightNeutralCorners.length;

    // 테두리 BFS 적응형 플러드필 (샘플링된 배경색과 가까운 연결 영역만 제거)
    const total = w * h;
    const visited = new Uint8Array(total);
    const removed = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    const isBackdropPixel = (pIdx) => {
      const o = pIdx * 4;
      const a = d[o + 3];
      if (a < 40) return true;
      const dr = Math.abs(d[o] - bgR);
      const dg = Math.abs(d[o + 1] - bgG);
      const db = Math.abs(d[o + 2] - bgB);
      return dr <= 20 && dg <= 20 && db <= 20 && dr + dg + db <= 44;
    };

    const enqueue = (pIdx) => {
      if (visited[pIdx]) return;
      visited[pIdx] = 1;
      if (isBackdropPixel(pIdx)) {
        queue[tail++] = pIdx;
      }
    };

    for (let x = 0; x < w; x += 1) {
      enqueue(x);
      enqueue((h - 1) * w + x);
    }
    for (let y = 0; y < h; y += 1) {
      enqueue(y * w);
      enqueue(y * w + (w - 1));
    }

    while (head < tail) {
      const p = queue[head++];
      removed[p] = 1;
      d[p * 4 + 3] = 0;
      const x = p % w;
      const y = (p - x) / w;
      if (x > 0) enqueue(p - 1);
      if (x < w - 1) enqueue(p + 1);
      if (y > 0) enqueue(p - w);
      if (y < h - 1) enqueue(p + w);
    }

    // 경계 픽셀 1-pass 소프트 페더링 (흰/연회색 잔여 테두리 완화)
    for (let y = 1; y < h - 1; y += 1) {
      for (let x = 1; x < w - 1; x += 1) {
        const p = y * w + x;
        if (removed[p]) continue;
        const nRemoved =
          removed[p - 1] + removed[p + 1] + removed[p - w] + removed[p + w];
        if (nRemoved > 0) {
          const o = p * 4;
          const totalDiff =
            Math.abs(d[o] - bgR) + Math.abs(d[o + 1] - bgG) + Math.abs(d[o + 2] - bgB);
          if (totalDiff <= 76) {
            d[o + 3] = Math.round(d[o + 3] * (nRemoved >= 2 ? 0.35 : 0.65));
          }
        }
      }
    }

    // 남은 유효 픽셀 수와 제품 바운딩 박스 계산 (사운드바 등 얇은 제품 지원)
    let remainingCount = 0;
    let minX = w;
    let minY = h;
    let maxX = 0;
    let maxY = 0;
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        if (d[(y * w + x) * 4 + 3] > 32) {
          remainingCount += 1;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    const removedRatio = tail / total;
    if (removedRatio < 0.015 || remainingCount < 150 || maxX <= minX || maxY <= minY) {
      CUTOUT_CACHE.set(img, fallback);
      return fallback;
    }

    ctx.putImageData(imgData, 0, 0);

    // 빈 투명 여백을 자동으로 잘라내(Auto-Trim) 사운드바 같은 슬림 제품도 크게 표시
    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    const pad = Math.max(2, Math.round(Math.max(bw, bh) * 0.015));
    const sxTrim = Math.max(0, minX - pad);
    const syTrim = Math.max(0, minY - pad);
    const swTrim = Math.min(w - sxTrim, bw + pad * 2);
    const shTrim = Math.min(h - syTrim, bh + pad * 2);

    const outCv = document.createElement('canvas');
    outCv.width = swTrim;
    outCv.height = shTrim;
    const outCtx = outCv.getContext('2d');
    outCtx.drawImage(cv, sxTrim, syTrim, swTrim, shTrim, 0, 0, swTrim, shTrim);

    const res = { canvas: outCv, isCutout: true };
    CUTOUT_CACHE.set(img, res);
    return res;
  } catch (_) {
    CUTOUT_CACHE.set(img, fallback);
    return fallback;
  }
}

// 듀오톤 컬러 그레이딩 캐시 (제안서/배경 이미지를 브랜드 톤으로 통일)
const DUOTONE_CACHE = new Map();

function getDuotoneCanvas(img, darkHex, midHex, lightHex) {
  if (!img || !img.naturalWidth || !img.naturalHeight) return img;
  const key = `${img.src?.slice(0, 64) || ''}_${img.naturalWidth}x${img.naturalHeight}_${darkHex}_${midHex}_${lightHex}`;
  if (DUOTONE_CACHE.has(key)) return DUOTONE_CACHE.get(key);
  try {
    const w = 360;
    const h = Math.max(1, Math.round((img.naturalHeight / img.naturalWidth) * w));
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = Math.min(640, h);
    const ctx = cv.getContext('2d');
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    const imgData = ctx.getImageData(0, 0, cv.width, cv.height);
    const d = imgData.data;
    const [r0, g0, b0] = hexToRgbTuple(darkHex);
    const [r1, g1, b1] = hexToRgbTuple(midHex);
    const [r2, g2, b2] = hexToRgbTuple(lightHex);

    for (let i = 0; i < d.length; i += 4) {
      const lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
      if (lum < 0.5) {
        const t = lum * 2;
        d[i] = Math.round(r0 + (r1 - r0) * t);
        d[i + 1] = Math.round(g0 + (g1 - g0) * t);
        d[i + 2] = Math.round(b0 + (b1 - b0) * t);
      } else {
        const t = (lum - 0.5) * 2;
        d[i] = Math.round(r1 + (r2 - r1) * t);
        d[i + 1] = Math.round(g1 + (g2 - g1) * t);
        d[i + 2] = Math.round(b1 + (b2 - b1) * t);
      }
    }
    ctx.putImageData(imgData, 0, 0);
    if (DUOTONE_CACHE.size > 16) DUOTONE_CACHE.clear();
    DUOTONE_CACHE.set(key, cv);
    return cv;
  } catch (_) {
    return img;
  }
}

function LayoutWireframeIcon({ mode, active }) {
  const stroke = active ? '#1428a0' : '#64748b';
  const fill = active ? '#c7d2fe' : '#e2e8f0';
  const hero = active ? '#1428a0' : '#94a3b8';
  return (
    <svg width="26" height="20" viewBox="0 0 26 20" fill="none" style={{ flex: '0 0 auto' }}>
      <rect x="0.5" y="0.5" width="25" height="19" rx="2.5" stroke={stroke} strokeWidth="1" fill="#fff" />
      {mode === 'grid' && (
        <>
          <rect x="2.5" y="2.5" width="9.5" height="6.5" rx="1" fill={fill} />
          <rect x="14" y="2.5" width="9.5" height="6.5" rx="1" fill={fill} />
          <rect x="2.5" y="11" width="9.5" height="6.5" rx="1" fill={fill} />
          <rect x="14" y="11" width="9.5" height="6.5" rx="1" fill={fill} />
        </>
      )}
      {mode === 'hero' && (
        <>
          <rect x="2.5" y="2.5" width="12.5" height="15" rx="1.2" fill={hero} />
          <rect x="17" y="2.5" width="6.5" height="6.5" rx="1" fill={fill} />
          <rect x="17" y="11" width="6.5" height="6.5" rx="1" fill={fill} />
        </>
      )}
      {mode === 'collage' && (
        <>
          <rect x="2" y="5" width="6" height="10" rx="1" fill={fill} />
          <rect x="18" y="5" width="6" height="10" rx="1" fill={fill} />
          <rect x="7" y="2" width="12" height="16" rx="1.5" fill={hero} stroke="#fff" strokeWidth="1" />
        </>
      )}
      {mode === 'showroom' && (
        <>
          <line x1="2.5" y1="13" x2="23.5" y2="13" stroke={stroke} strokeWidth="0.9" strokeDasharray="1.5 1" />
          <rect x="4" y="4" width="5" height="8" rx="1" fill={fill} />
          <rect x="10.5" y="2.5" width="5" height="9.5" rx="1" fill={hero} />
          <rect x="17" y="4" width="5" height="8" rx="1" fill={fill} />
          <rect x="3" y="14.5" width="20" height="2.8" rx="1" fill={fill} />
        </>
      )}
      {mode === 'list' && (
        <>
          <rect x="2.5" y="2.8" width="21" height="4" rx="0.8" fill={fill} />
          <rect x="3.5" y="3.6" width="4" height="2.4" rx="0.4" fill={hero} />
          <rect x="2.5" y="8" width="21" height="4" rx="0.8" fill={fill} />
          <rect x="3.5" y="8.8" width="4" height="2.4" rx="0.4" fill={hero} />
          <rect x="2.5" y="13.2" width="21" height="4" rx="0.8" fill={fill} />
          <rect x="3.5" y="14" width="4" height="2.4" rx="0.4" fill={hero} />
        </>
      )}
      {mode === 'showroom_vip' && (
        <>
          <line x1="2" y1="13.2" x2="24" y2="13.2" stroke={stroke} strokeWidth="0.8" strokeOpacity="0.65" />
          <ellipse cx="7.6" cy="13.1" rx="4.4" ry="1.2" fill={stroke} fillOpacity="0.35" />
          <rect x="3.5" y="2.2" width="8.2" height="10.8" rx="1.2" fill={hero} />
          <rect x="13.2" y="5.1" width="5.2" height="7.6" rx="1" fill={fill} stroke={stroke} strokeWidth="0.4" />
          <rect x="19.6" y="7.5" width="3.7" height="4.8" rx="0.9" fill={fill} stroke={stroke} strokeWidth="0.35" />
          <rect x="2.8" y="14.7" width="9.6" height="2.8" rx="0.7" fill={hero} fillOpacity="0.85" />
          <rect x="13.2" y="14.7" width="5.2" height="2.8" rx="0.7" fill={fill} />
          <rect x="19.4" y="14.7" width="4.1" height="2.8" rx="0.7" fill={fill} />
        </>
      )}
    </svg>
  );
}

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
    lightTop: '#ffffff',
    lightMid: '#f4faf6',
    lightBot: '#e8f5ec',
    accentColor: '#e3c27a',
    gradientColors: ['#3e75a2', '#66ad7b', '#b3d467'],
    isLightBg: false,
    recommendedDim: 35
  };
  if (!img || !img.naturalWidth || !img.naturalHeight) return fallback;
  try {
    const size = 64;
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
    let whiteCount = 0;
    let count = 0;
    const buckets = Array.from({ length: 12 }, (_, idx) => ({ idx, w: 0, r: 0, g: 0, b: 0 }));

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
      if (lum > 0.85 && s < 0.16) whiteCount += 1;
      if (s > 0.14 && l > 0.08 && l < 0.92) {
        const idx = Math.floor(h * 12) % 12;
        const w = Math.pow(s, 1.15) * (1 - Math.abs(l - 0.52));
        buckets[idx].w += w;
        buckets[idx].r += r * w;
        buckets[idx].g += g * w;
        buckets[idx].b += b * w;
      }
    }

    if (!count) return fallback;
    const avgLum = sumLum / count;
    const whiteRatio = whiteCount / count;
    const isLightBg = avgLum > 0.72 || whiteRatio > 0.42;
    const avgR = sumR / count;
    const avgG = sumG / count;
    const avgB = sumB / count;

    const sorted = buckets.filter((bk) => bk.w > 0).sort((a, b) => b.w - a.w);
    const bestBucket = sorted[0] || null;

    // 서로 다른 대표 색상 2~3개 추출 (그라데이션 캠페인 포스터 색감 보존)
    const circDist = (i, j) => {
      const d = Math.abs(i - j);
      return Math.min(d, 12 - d);
    };
    const picked = [];
    if (bestBucket) {
      const topW = bestBucket.w;
      for (const bk of sorted) {
        if (picked.length >= 3) break;
        if (bk.w < topW * 0.10 && picked.length >= 1) continue;
        if (picked.every((p) => circDist(p.idx, bk.idx) >= 2)) {
          picked.push(bk);
        }
      }
      if (picked.length < 2) {
        for (const bk of sorted) {
          if (picked.length >= 2) break;
          if (bk.w >= topW * 0.14 && picked.every((p) => p.idx !== bk.idx)) {
            picked.push(bk);
          }
        }
      }
    }

    const domR = bestBucket ? bestBucket.r / bestBucket.w : avgR;
    const domG = bestBucket ? bestBucket.g / bestBucket.w : avgG;
    const domB = bestBucket ? bestBucket.b / bestBucket.w : avgB;
    const [dh, ds] = rgbToHsl(domR, domG, domB);

    let gradStops = picked.map((bk) => {
      const [h, s, l] = rgbToHsl(bk.r / bk.w, bk.g / bk.w, bk.b / bk.w);
      return { h, s: clamp(s * 0.96, 0.35, 0.85), l: clamp(l, 0.34, 0.70) };
    });
    if (gradStops.length >= 2) {
      // 파랑→초록→라임 등 자연스러운 좌→우 그라데이션 흐름 정렬
      const maxSpan = Math.max(...gradStops.map((g) => g.h)) - Math.min(...gradStops.map((g) => g.h));
      if (maxSpan <= 0.65) {
        gradStops.sort((a, b) => b.h - a.h);
      }
    } else if (gradStops.length === 1) {
      const g0 = gradStops[0];
      gradStops = [
        g0,
        { h: (g0.h + 0.08) % 1, s: clamp(g0.s, 0.36, 0.82), l: clamp(g0.l + 0.12, 0.42, 0.74) }
      ];
    } else {
      gradStops = [
        { h: 0.11, s: 0.56, l: 0.48 },
        { h: 0.13, s: 0.62, l: 0.66 }
      ];
    }
    const gradientColors = gradStops.map((g) => {
      const [gr, gg, gb] = hslToRgb(g.h, g.s, g.l);
      return rgbToHex(gr, gg, gb);
    });

    const [pr, pg, pb] = hslToRgb(dh, clamp(ds * 0.72, 0.18, 0.62), 0.11);
    const [mr, mg, mb] = hslToRgb(dh, clamp(ds * 0.78, 0.2, 0.68), 0.23);

    const lastGradHue = gradStops[gradStops.length - 1].h;
    const [lmr, lmg, lmb] = hslToRgb(dh, clamp(ds * 0.36, 0.10, 0.30), 0.965);
    const [lbr, lbg, lbb] = hslToRgb(lastGradHue, clamp(ds * 0.40, 0.12, 0.34), 0.925);

    // 라이트 배경은 진하고 또렷한 포인트색, 다크 배경은 밝은 포인트색으로 보정
    let accentH = dh;
    let accentS = ds < 0.18 ? 0.58 : clamp(ds * 0.95, 0.42, 0.85);
    if (ds < 0.18) accentH = 0.11;
    const [ar, ag, ab] = hslToRgb(accentH, accentS, isLightBg ? 0.42 : 0.72);

    const recommendedDim = isLightBg
      ? 15
      : clamp(Math.round((avgLum * 55 + 18) / 5) * 5, 25, 70);
    return {
      primaryDark: rgbToHex(pr, pg, pb),
      midTone: rgbToHex(mr, mg, mb),
      lightTop: '#ffffff',
      lightMid: rgbToHex(lmr, lmg, lmb),
      lightBot: rgbToHex(lbr, lbg, lbb),
      accentColor: rgbToHex(ar, ag, ab),
      gradientColors,
      isLightBg,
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
  months: '',
  imgScale: 100,
  imgOffsetY: 0
});

const num = (v) => Number(String(v ?? '').replace(/\D/g, '')) || 0;
const w_ = (v) => `${v.toLocaleString('ko-KR')}원`;
const modelKey = (s) => String(s ?? '').trim().toUpperCase();
const validModelKey = (k) => /^[A-Z0-9][A-Z0-9-]{3,29}$/.test(k);

// 한글 2벌식 자판 → 영문 대문자 키 매핑 (모델명 입력 시 한/영 미전환 상태 자동 보정)
const HANGUL_CHO_TO_ENG = [
  'R', 'R', 'S', 'E', 'E', 'F', 'A', 'Q', 'Q', 'T',
  'T', 'D', 'W', 'W', 'C', 'Z', 'X', 'V', 'G'
];
const HANGUL_JUNG_TO_ENG = [
  'K', 'O', 'I', 'O', 'J', 'P', 'U', 'P', 'H', 'HK',
  'HO', 'HL', 'Y', 'N', 'NJ', 'NP', 'NL', 'B', 'M', 'ML', 'L'
];
const HANGUL_JONG_TO_ENG = [
  '', 'R', 'R', 'RT', 'S', 'SW', 'SG', 'E', 'F', 'FR',
  'FA', 'FQ', 'FT', 'FX', 'FV', 'FG', 'A', 'Q', 'QT', 'T',
  'T', 'D', 'W', 'C', 'Z', 'X', 'V', 'G'
];
const HANGUL_COMPAT_JAMO_TO_ENG = {
  ㄱ: 'R', ㄲ: 'R', ㄳ: 'RT', ㄴ: 'S', ㄵ: 'SW', ㄶ: 'SG',
  ㄷ: 'E', ㄸ: 'E', ㄹ: 'F', ㄺ: 'FR', ㄻ: 'FA', ㄼ: 'FQ',
  ㄽ: 'FT', ㄾ: 'FX', ㄿ: 'FV', ㅀ: 'FG', ㅁ: 'A', ㅂ: 'Q',
  ㅃ: 'Q', ㅄ: 'QT', ㅅ: 'T', ㅆ: 'T', ㅇ: 'D', ㅈ: 'W',
  ㅉ: 'W', ㅊ: 'C', ㅋ: 'Z', ㅌ: 'X', ㅍ: 'V', ㅎ: 'G',
  ㅏ: 'K', ㅐ: 'O', ㅑ: 'I', ㅒ: 'O', ㅓ: 'J', ㅔ: 'P',
  ㅕ: 'U', ㅖ: 'P', ㅗ: 'H', ㅘ: 'HK', ㅙ: 'HO', ㅚ: 'HL',
  ㅛ: 'Y', ㅜ: 'N', ㅝ: 'NJ', ㅞ: 'NP', ㅟ: 'NL', ㅠ: 'B',
  ㅡ: 'M', ㅢ: 'ML', ㅣ: 'L'
};

function convertHangulToEngKeys(raw) {
  const s = String(raw ?? '');
  let out = '';
  let convertedHangul = false;
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    const code = ch.charCodeAt(0);
    if (code >= 0xac00 && code <= 0xd7a3) {
      const offset = code - 0xac00;
      const cho = Math.floor(offset / 588);
      const jung = Math.floor((offset % 588) / 28);
      const jong = offset % 28;
      out += HANGUL_CHO_TO_ENG[cho] + HANGUL_JUNG_TO_ENG[jung] + HANGUL_JONG_TO_ENG[jong];
      convertedHangul = true;
    } else if (HANGUL_COMPAT_JAMO_TO_ENG[ch]) {
      out += HANGUL_COMPAT_JAMO_TO_ENG[ch];
      convertedHangul = true;
    } else {
      out += ch;
    }
  }
  return { text: out, convertedHangul };
}

function sanitizeModelCodeWithMeta(raw, { convertHangul = false } = {}) {
  const src = String(raw ?? '');
  let working = src;
  let convertedHangul = false;
  if (convertHangul) {
    const res = convertHangulToEngKeys(src);
    working = res.text;
    convertedHangul = res.convertedHangul;
  }
  const upper = working.toUpperCase();
  const clean = upper.replace(/[^A-Z0-9-]/g, '');
  const strippedSpecial = clean.length !== upper.length;
  return { clean, convertedHangul, strippedSpecial };
}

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

function drawPicture(c, img, x, y, w, h, autoCutout = false, withCutoutShadow = false, alignBottom = false, imgTune = null) {
  if (!img) {
    drawLine(c, '제품 이미지', x + w / 2, y + h / 2, 6, 400, w, '#999');
    return false;
  }
  const srcObj = autoCutout ? getCutoutImage(img) : { canvas: img, isCutout: false };
  const src = srcObj.canvas || img;
  const sw = src.naturalWidth || src.width || img.naturalWidth;
  const sh = src.naturalHeight || src.height || img.naturalHeight;
  const scalePct = clamp(Number(imgTune?.scalePct) || 100, 75, 135);
  const offsetY = clamp(Number(imgTune?.offsetY) || 0, -15, 15);
  const autoFactor = clamp(Number(imgTune?.autoFactor) || 1, 0.5, 1);
  const k = Math.min(w / sw, h / sh) * autoFactor * (scalePct / 100);
  const dw = sw * k;
  const dh = sh * k;
  const drawX = x + (w - dw) / 2;
  const drawY = (alignBottom ? y + (h - dh) : y + (h - dh) / 2) + offsetY * 0.6;
  const needsClip = scalePct > 100 || offsetY !== 0;

  if (needsClip) {
    c.save();
    c.beginPath();
    c.rect(x - 1, y - 1, w + 2, h + 2);
    c.clip();
  }
  if (autoCutout && srcObj.isCutout && withCutoutShadow) {
    c.save();
    c.shadowColor = 'rgba(0, 0, 0, 0.34)';
    c.shadowBlur = 5.5;
    c.shadowOffsetY = 2.2;
    c.drawImage(src, drawX, drawY, dw, dh);
    c.restore();
  } else {
    c.drawImage(src, drawX, drawY, dw, dh);
  }
  if (needsClip) {
    c.restore();
  }
  return srcObj.isCutout;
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

function drawBadgePill(c, label, x, y, w = 19, h = 8.2, bg = '#c4161c', fg = '#fff') {
  c.fillStyle = bg;
  drawBox(c, x, y, w, h, h / 2);
  c.fill();
  drawLine(c, label, x + w / 2, y + h * 0.72, Math.min(4.8, h * 0.58), 900, w - 3, fg);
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

function drawNoPhotoBadge(c, x = 240, y = 10.8, w = 43, h = 13.5) {
  c.save();
  // 고대비 흰색 둥근 배지 + 레드 테두리 (다크/라이트 6종 테마 모두 선명)
  c.shadowColor = 'rgba(0, 0, 0, 0.22)';
  c.shadowBlur = 2.6;
  c.shadowOffsetY = 0.7;
  c.fillStyle = 'rgba(255, 255, 255, 0.96)';
  drawBox(c, x, y, w, h, h / 2);
  c.fill();
  c.shadowColor = 'transparent';
  c.shadowBlur = 0;
  c.shadowOffsetY = 0;
  c.strokeStyle = '#dc2626';
  c.lineWidth = 0.75;
  drawBox(c, x, y, w, h, h / 2);
  c.stroke();

  // 좌측 벡터 카메라 실루엣
  const icx = x + 7.2;
  const icy = y + h / 2;
  const ir = 4.6;
  c.fillStyle = '#1e293b';
  drawBox(c, icx - 2.9, icy - 1.65, 5.8, 3.85, 0.65);
  c.fill();
  drawBox(c, icx - 1.25, icy - 2.65, 2.5, 1.35, 0.35);
  c.fill();
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.arc(icx, icy + 0.25, 1.25, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#1e293b';
  c.beginPath();
  c.arc(icx, icy + 0.25, 0.7, 0, Math.PI * 2);
  c.fill();

  // 레드 금지 원 + 대각선 슬래시
  c.strokeStyle = '#dc2626';
  c.lineWidth = 0.95;
  c.beginPath();
  c.arc(icx, icy, ir, 0, Math.PI * 2);
  c.stroke();
  c.beginPath();
  c.moveTo(icx - ir * 0.69, icy - ir * 0.69);
  c.lineTo(icx + ir * 0.69, icy + ir * 0.69);
  c.stroke();

  // 우측 텍스트: 촬영금지 / NO PHOTO
  drawLine(c, '촬영금지', x + 13.8, y + 6.4, 5.5, 900, w - 16, '#b91c1c', 'left');
  drawLine(c, 'NO PHOTO', x + 13.8, y + 10.6, 3.15, 800, w - 16, '#334155', 'left');
  c.restore();
}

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

function makeThemeGradient(c, x0, y0, x1, y1, colors) {
  const list =
    Array.isArray(colors) && colors.length >= 2
      ? colors
      : ['#3e75a2', '#66ad7b', '#b3d467'];
  const g = c.createLinearGradient(x0, y0, x1, y1);
  if (list.length === 2) {
    g.addColorStop(0, list[0]);
    g.addColorStop(1, list[1]);
  } else {
    g.addColorStop(0, list[0]);
    g.addColorStop(0.5, list[1]);
    g.addColorStop(1, list[2]);
  }
  return g;
}

function drawLuckySparkle(c, cx, cy, r, fillStyle) {
  c.save();
  c.translate(cx, cy);
  c.fillStyle = fillStyle;
  c.beginPath();
  c.moveTo(0, -r);
  c.quadraticCurveTo(0, 0, r, 0);
  c.quadraticCurveTo(0, 0, 0, r);
  c.quadraticCurveTo(0, 0, -r, 0);
  c.quadraticCurveTo(0, 0, 0, -r);
  c.closePath();
  c.fill();
  c.restore();
}

function drawSsf7CloverBadge(
  c,
  cx,
  cy,
  size,
  colors = ['#3e75a2', '#66ad7b', '#b3d467'],
  opts = {}
) {
  const { showLabel = true, angleDeg = 0, style = 'solid' } = opts;
  const L = size * 0.49;
  const isOutline = style === 'outline';
  const isEmbossed = style === 'duo' || style === 'soft';

  const traceHeartPetal = () => {
    c.beginPath();
    c.moveTo(0, -0.02 * L);
    c.bezierCurveTo(-0.35 * L, -0.17 * L, -0.56 * L, -0.64 * L, -0.25 * L, -0.94 * L);
    c.bezierCurveTo(-0.12 * L, -1.06 * L, -0.02 * L, -0.95 * L, 0, -0.81 * L);
    c.bezierCurveTo(0.02 * L, -0.95 * L, 0.12 * L, -1.06 * L, 0.25 * L, -0.94 * L);
    c.bezierCurveTo(0.56 * L, -0.64 * L, 0.35 * L, -0.17 * L, 0, -0.02 * L);
    c.closePath();
  };

  const traceSevenLeaf = () => {
    c.beginPath();
    c.moveTo(-0.82 * L, 0.06 * L);
    c.lineTo(-0.10 * L, 0.06 * L);
    c.quadraticCurveTo(0.05 * L, 0.06 * L, -0.02 * L, 0.24 * L);
    c.lineTo(-0.33 * L, 0.89 * L);
    c.quadraticCurveTo(-0.42 * L, 1.03 * L, -0.57 * L, 0.96 * L);
    c.quadraticCurveTo(-0.70 * L, 0.90 * L, -0.62 * L, 0.72 * L);
    c.lineTo(-0.39 * L, 0.34 * L);
    c.lineTo(-0.80 * L, 0.34 * L);
    c.quadraticCurveTo(-0.94 * L, 0.34 * L, -0.94 * L, 0.20 * L);
    c.quadraticCurveTo(-0.94 * L, 0.06 * L, -0.82 * L, 0.06 * L);
    c.closePath();
  };

  c.save();
  c.translate(cx, cy);
  if (angleDeg) c.rotate((angleDeg * Math.PI) / 180);
  const grad = makeThemeGradient(c, -size * 0.5, -size * 0.5, size * 0.5, size * 0.5, colors);
  const strokeW = Math.max(0.5, size * 0.032);
  const petalAngles = [-Math.PI / 4, Math.PI / 4, (Math.PI * 3) / 4];

  if (isOutline) {
    c.strokeStyle = grad;
    c.lineWidth = strokeW;
    c.lineJoin = 'round';
    c.lineCap = 'round';
    petalAngles.forEach((ang) => {
      c.save();
      c.rotate(ang);
      traceHeartPetal();
      c.save();
      c.globalAlpha *= 0.18;
      c.fillStyle = grad;
      c.fill();
      c.restore();
      c.stroke();
      c.restore();
    });
    traceSevenLeaf();
    c.save();
    c.globalAlpha *= 0.18;
    c.fillStyle = grad;
    c.fill();
    c.restore();
    c.stroke();
  } else {
    c.fillStyle = grad;
    petalAngles.forEach((ang) => {
      c.save();
      c.rotate(ang);
      traceHeartPetal();
      c.fill();
      if (isEmbossed) {
        // 잎 내부 은은한 엠보싱 하이라이트 + 미세한 중앙 잎맥
        c.save();
        c.clip();
        const hi = c.createRadialGradient(-0.14 * L, -0.58 * L, 0.02 * L, 0, -0.5 * L, 0.72 * L);
        hi.addColorStop(0, 'rgba(255,255,255,0.48)');
        hi.addColorStop(0.55, 'rgba(255,255,255,0.08)');
        hi.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = hi;
        c.fillRect(-L, -L * 1.2, L * 2, L * 1.3);
        c.strokeStyle = 'rgba(255,255,255,0.45)';
        c.lineWidth = Math.max(0.32, size * 0.018);
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(0, -0.10 * L);
        c.quadraticCurveTo(0.02 * L, -0.45 * L, 0, -0.68 * L);
        c.stroke();
        c.restore();
      }
      c.restore();
    });

    // 중앙 연결부 (4잎이 매끄럽게 어우러지도록)
    c.beginPath();
    c.arc(0, 0, 0.19 * L, 0, Math.PI * 2);
    c.fill();

    // 좌하단 '7'자 모양 잎
    traceSevenLeaf();
    c.fill();
    if (isEmbossed) {
      c.save();
      c.clip();
      const sHi = c.createLinearGradient(-0.88 * L, 0.06 * L, -0.20 * L, 0.96 * L);
      sHi.addColorStop(0, 'rgba(255,255,255,0.40)');
      sHi.addColorStop(0.5, 'rgba(255,255,255,0.06)');
      sHi.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = sHi;
      c.fillRect(-L, 0, L * 1.2, L * 1.1);
      c.restore();
    }

    // 외곽 흰빛 라인으로 겹친 느낌 정리 (duo)
    if (style === 'duo') {
      c.strokeStyle = 'rgba(255,255,255,0.34)';
      c.lineWidth = Math.max(0.28, size * 0.014);
      c.beginPath();
      c.arc(0, 0, 0.08 * L, 0, Math.PI * 2);
      c.stroke();
    }
  }

  // 우하단 잎 위 '주년' 미세 텍스트
  if (showLabel && size >= 8) {
    const fontSz = Math.max(2.1, size * 0.175);
    c.fillStyle = '#ffffff';
    c.font = `900 ${fontSz}px ${FONT_STACK}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('주년', size * 0.20, size * 0.20);
  }
  c.restore();
}

function drawProductCardShell(c, x, y, w, h, themeId, gold, isHero = false, autoCutout = false) {
  c.save();
  if (autoCutout) {
    // 자동 누끼 ON: 모든 테마에서 투명 제품컷이 확 살아나는 스튜디오 글래스/틴트 카드
    const radius = themeId === 'luxury' ? (isHero ? 5 : 4) : 5;
    const cg = c.createLinearGradient(x, y, x + w, y + h);
    let borderCol = gold;
    let borderW = isHero ? 1.2 : 0.85;
    let spotColor = 'rgba(255,255,255,0.16)';

    if (themeId === 'ssf_7th') {
      cg.addColorStop(0, '#ffffff');
      cg.addColorStop(1, '#eef8f2');
      borderCol = makeThemeGradient(c, x, y, x + w, y + h, ['#3e75a2', '#66ad7b', '#b3d467']);
      borderW = isHero ? 1.15 : 0.78;
      spotColor = 'rgba(255,255,255,0.85)';
      c.shadowColor = 'rgba(46, 98, 128, 0.10)';
      c.shadowBlur = 4;
      c.shadowOffsetY = 1.4;
    } else if (themeId === 'luxury') {
      cg.addColorStop(0, '#faf4e8');
      cg.addColorStop(1, '#ede0c8');
      borderCol = isHero ? gold : '#cbb07c';
      borderW = isHero ? 1.0 : 0.65;
      spotColor = 'rgba(255,255,255,0.68)';
      c.shadowColor = 'rgba(23, 26, 38, 0.1)';
      c.shadowBlur = 4;
      c.shadowOffsetY = 1.4;
    } else if (themeId === 'minimal') {
      cg.addColorStop(0, '#f8fafc');
      cg.addColorStop(1, '#e6edf6');
      borderCol = isHero ? '#1428a0' : '#94a3b8';
      borderW = isHero ? 1.05 : 0.6;
      spotColor = 'rgba(255,255,255,0.75)';
      c.shadowColor = 'rgba(15, 23, 42, 0.08)';
      c.shadowBlur = 4;
      c.shadowOffsetY = 1.2;
    } else if (themeId === 'wedding_editorial') {
      cg.addColorStop(0, 'rgba(54, 22, 48, 0.84)');
      cg.addColorStop(1, 'rgba(84, 34, 72, 0.74)');
      borderCol = isHero ? '#f2c6c2' : 'rgba(242, 198, 194, 0.72)';
      borderW = isHero ? 1.15 : 0.8;
      spotColor = 'rgba(253, 232, 230, 0.22)';
    } else if (themeId === 'tech') {
      cg.addColorStop(0, 'rgba(9, 22, 54, 0.84)');
      cg.addColorStop(1, 'rgba(17, 42, 92, 0.74)');
      borderCol = isHero ? '#38bdf8' : 'rgba(56, 189, 248, 0.7)';
      borderW = isHero ? 1.15 : 0.85;
      spotColor = 'rgba(56, 189, 248, 0.22)';
    } else if (themeId === 'sale') {
      cg.addColorStop(0, 'rgba(96, 10, 18, 0.86)');
      cg.addColorStop(1, 'rgba(148, 16, 26, 0.76)');
      borderCol = isHero ? '#fde047' : 'rgba(253, 224, 71, 0.8)';
      borderW = isHero ? 1.35 : 0.95;
      spotColor = 'rgba(253, 224, 71, 0.2)';
    } else {
      cg.addColorStop(0, 'rgba(12, 24, 66, 0.82)');
      cg.addColorStop(1, 'rgba(24, 42, 102, 0.72)');
      borderCol = gold;
      borderW = isHero ? 1.2 : 0.85;
      spotColor = 'rgba(227, 194, 122, 0.2)';
    }

    c.fillStyle = cg;
    drawBox(c, x, y, w, h, radius);
    c.fill();
    c.shadowColor = 'transparent';

    // 카드 상단 제품 구역 스포트라이트 광택
    c.save();
    drawBox(c, x, y, w, h, radius);
    c.clip();
    const sg = c.createRadialGradient(x + w / 2, y + h * 0.36, 4, x + w / 2, y + h * 0.36, Math.max(w, h) * 0.62);
    sg.addColorStop(0, spotColor);
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = sg;
    c.fillRect(x, y, w, h);
    c.restore();

    c.strokeStyle = borderCol;
    c.lineWidth = borderW;
    drawBox(c, x, y, w, h, radius);
    c.stroke();
    c.restore();
    return;
  }

  if (themeId === 'ssf_7th') {
    c.shadowColor = 'rgba(46, 98, 128, 0.10)';
    c.shadowBlur = 4;
    c.shadowOffsetY = 1.4;
    c.fillStyle = '#ffffff';
    drawBox(c, x, y, w, h, 5);
    c.fill();
    c.shadowColor = 'transparent';
    c.strokeStyle = makeThemeGradient(c, x, y, x + w, y + h, ['#3e75a2', '#66ad7b', '#b3d467']);
    c.lineWidth = isHero ? 1.15 : 0.78;
    c.stroke();
  } else if (themeId === 'luxury') {
    c.shadowColor = 'rgba(23, 26, 38, 0.08)';
    c.shadowBlur = 4;
    c.shadowOffsetY = 1.4;
    c.fillStyle = '#ffffff';
    drawBox(c, x, y, w, h, isHero ? 5 : 4);
    c.fill();
    c.shadowColor = 'transparent';
    c.strokeStyle = isHero ? gold : '#dfd3be';
    c.lineWidth = isHero ? 0.95 : 0.6;
    c.stroke();
  } else if (themeId === 'minimal') {
    c.shadowColor = 'rgba(15, 23, 42, 0.06)';
    c.shadowBlur = 4;
    c.shadowOffsetY = 1.2;
    c.fillStyle = '#ffffff';
    drawBox(c, x, y, w, h, 4.5);
    c.fill();
    c.shadowColor = 'transparent';
    c.strokeStyle = isHero ? '#1428a0' : '#cbd5e1';
    c.lineWidth = isHero ? 1.0 : 0.55;
    c.stroke();
  } else if (themeId === 'wedding_editorial') {
    c.shadowColor = 'rgba(25, 10, 24, 0.25)';
    c.shadowBlur = 4;
    c.shadowOffsetY = 1.4;
    c.fillStyle = '#fff9f8';
    drawBox(c, x, y, w, h, 5);
    c.fill();
    c.shadowColor = 'transparent';
    c.strokeStyle = isHero ? '#f2c6c2' : 'rgba(242, 198, 194, 0.8)';
    c.lineWidth = isHero ? 1.15 : 0.8;
    c.stroke();
  } else if (themeId === 'tech') {
    const cg = c.createLinearGradient(x, y, x + w, y + h);
    cg.addColorStop(0, '#f8fbff');
    cg.addColorStop(1, '#eaf2ff');
    c.fillStyle = cg;
    drawBox(c, x, y, w, h, 5);
    c.fill();
    c.strokeStyle = isHero ? '#38bdf8' : 'rgba(56, 189, 248, 0.75)';
    c.lineWidth = isHero ? 1.15 : 0.85;
    c.stroke();
  } else if (themeId === 'sale') {
    c.shadowColor = 'rgba(0, 0, 0, 0.25)';
    c.shadowBlur = 3;
    c.shadowOffsetY = 1.2;
    c.fillStyle = '#ffffff';
    drawBox(c, x, y, w, h, 4.5);
    c.fill();
    c.shadowColor = 'transparent';
    c.strokeStyle = isHero ? '#facc15' : '#dc2626';
    c.lineWidth = isHero ? 1.35 : 0.95;
    c.stroke();
  } else {
    c.fillStyle = '#fff';
    drawBox(c, x, y, w, h, 5);
    c.fill();
    c.strokeStyle = gold;
    c.lineWidth = isHero ? 1.2 : 0.9;
    c.stroke();
  }
  c.restore();
}

function drawItemTextsFit(c, it, cx, boxY, boxH, w, maxK = 1.0, isSubPkg = false, align = 'center', darkBg = false, themeId = 'classic') {
  const q = num(it.qty) || 1;
  const many = q > 1 ? ` × ${q}대` : '';
  const nameColor = darkBg ? '#ffffff' : '#10162f';
  const modelColor = darkBg ? '#cbd5e1' : '#6a7086';
  const wasColor = darkBg ? '#e2e8f0' : '#24306b';
  const subColor = darkBg
    ? themeId === 'sale'
      ? '#fde047'
      : themeId === 'tech'
        ? '#38bdf8'
        : themeId === 'wedding_editorial'
          ? '#f9a8d4'
          : '#f6d88b'
    : '#c4161c';

  const lines = [];
  if (it.name || many) {
    lines.push({ text: `${it.name || ''}${many}`, size: 7.8, wt: 900, color: nameColor, hUnit: 9.8 });
  }
  if (it.model) {
    lines.push({ text: String(it.model).toUpperCase(), size: 4.5, wt: 500, color: modelColor, hUnit: 6.5 });
  }
  if (num(it.was)) {
    lines.push({ text: `정상가 ${w_(num(it.was))}`, size: 6.2, wt: 700, color: wasColor, hUnit: 8.2 });
  }
  if (it.sub && num(it.fee)) {
    lines.push({
      text: `월 ${w_(num(it.fee))}${num(it.months) ? ` · ${num(it.months)}개월` : ''}`,
      size: 6.2,
      wt: 900,
      color: subColor,
      hUnit: 8.2
    });
  } else if (it.sub && isSubPkg) {
    lines.push({
      text: '패키지 구독 포함',
      size: 5.9,
      wt: 900,
      color: subColor,
      hUnit: 8.0
    });
  }
  if (!lines.length || boxH <= 2) return;

  const totalUnits = lines.reduce((acc, ln) => acc + ln.hUnit, 0);
  const k = Math.min(maxK, Math.max(0.42, (boxH - 1.5) / totalUnits));
  const totalH = totalUnits * k;
  let curY = boxY + Math.max(0, (boxH - totalH) / 2);

  lines.forEach((ln) => {
    const lineH = ln.hUnit * k;
    const baseOffset = lineH * 0.78;
    drawLine(c, ln.text, cx, curY + baseOffset, ln.size * k, ln.wt, w, ln.color, align);
    curY += lineH;
  });
}

function drawProductZone(c, items, images, count, layoutMode, themeId, gold, isSubPkg, autoCutout = true) {
  const n = Math.min(MAX_POP_ITEMS, Math.max(1, count));
  const autoScaleFactors = computePriceHierarchyScaleFactors(layoutMode, items, images, n, autoCutout);
  const tuneOf = (it, idx) => ({
    scalePct: it?.imgScale,
    offsetY: it?.imgOffsetY,
    autoFactor: autoScaleFactors[idx] ?? 1
  });
  const X = 16;
  const W = 265;
  const top = 93;
  const H = 144;
  const G = 4;
  const isLightTheme = themeId === 'luxury' || themeId === 'minimal' || themeId === 'ssf_7th';
  const darkCard = autoCutout && !isLightTheme;
  const heroBg =
    themeId === 'sale'
      ? '#dc2626'
      : themeId === 'tech'
        ? '#0284c7'
        : themeId === 'minimal'
          ? '#1428a0'
          : themeId === 'ssf_7th'
            ? '#2f6b8a'
            : themeId === 'wedding_editorial'
              ? '#6b2756'
              : themeId === 'luxury'
                ? '#191c28'
                : '#0b1438';
  const heroFg = themeId === 'sale' ? '#fde047' : themeId === 'wedding_editorial' ? '#fde8e6' : '#ffffff';
  const subBadgeBg =
    themeId === 'tech'
      ? '#0284c7'
      : themeId === 'minimal'
        ? '#1428a0'
        : themeId === 'ssf_7th'
          ? '#2d7a64'
          : '#c4161c';

  if (layoutMode === 'collage' && n >= 2) {
    // 비중첩(Zero-Overlap) 입체 콜라주: 4mm 간격으로 모든 사진·글자 100% 보호
    if (n === 2) {
      // 좌측 메인 대형 (16..168, h=144)
      const mW = 152;
      const it0 = items[0];
      c.save();
      c.shadowColor = isLightTheme ? 'rgba(15,23,42,0.22)' : 'rgba(0,0,0,0.42)';
      c.shadowBlur = 7.5;
      c.shadowOffsetY = 2.8;
      drawProductCardShell(c, X, top, mW, H, themeId, gold, true, autoCutout);
      c.restore();
      c.save();
      c.fillStyle = gold;
      c.fillRect(X + 3, top, mW - 6, 1.5);
      c.restore();
      drawBadgePill(c, '★ FOCUS', X + 4, top + 3.5, 29, 7.6, heroBg, heroFg);
      if (it0.sub) drawBadgePill(c, '구독', X + mW - 21, top + 3.5, 17, 7.6, subBadgeBg, '#fff');
      const mTextH = 38;
      drawPicture(c, images[0], X + 6, top + 12.5, mW - 12, H - mTextH - 16, autoCutout, autoCutout, false, tuneOf(it0, 0));
      drawItemTextsFit(c, it0, X + mW / 2, top + H - mTextH - 2, mTextH, mW - 12, 1.08, isSubPkg, 'center', darkCard, themeId);

      // 우측 스태거드 서브 카드 (172..281, h=122)
      const sX = X + mW + G;
      const sW = W - mW - G;
      const sY = top + 11;
      const sH = 122;
      const it1 = items[1];
      c.save();
      c.shadowColor = isLightTheme ? 'rgba(15,23,42,0.12)' : 'rgba(0,0,0,0.22)';
      c.shadowBlur = 4;
      c.shadowOffsetY = 1.5;
      drawProductCardShell(c, sX, sY, sW, sH, themeId, gold, false, autoCutout);
      c.restore();
      const sTopPad = it1.sub ? 12.5 : 5;
      if (it1.sub) drawBadgePill(c, '구독', sX + 4, sY + 3.5, 17, 7.2, subBadgeBg, '#fff');
      const sTextH = 33;
      drawPicture(c, images[1], sX + 5, sY + sTopPad, sW - 10, sH - sTextH - sTopPad - 3, autoCutout, autoCutout, false, tuneOf(it1, 1));
      drawItemTextsFit(c, it1, sX + sW / 2, sY + sH - sTextH - 2, sTextH, sW - 10, 0.9, isSubPkg, 'center', darkCard, themeId);
      return;
    }

    if (n === 3) {
      // 좌측(71) · 중앙 메인(115, 풀하이트) · 우측(71) — 겹침 0%
      const sideW = 71;
      const centerW = W - sideW * 2 - G * 2; // 115
      const centerX = X + sideW + G;
      const sY = top + 11;
      const sH = 122;

      [
        { idx: 1, x: X },
        { idx: 2, x: centerX + centerW + G }
      ].forEach(({ idx, x }) => {
        const it = items[idx];
        c.save();
        c.shadowColor = isLightTheme ? 'rgba(15,23,42,0.1)' : 'rgba(0,0,0,0.2)';
        c.shadowBlur = 4;
        c.shadowOffsetY = 1.5;
        drawProductCardShell(c, x, sY, sideW, sH, themeId, gold, false, autoCutout);
        c.restore();
        const sTopPad = it.sub ? 12 : 5;
        if (it.sub) drawBadgePill(c, '구독', x + 3.5, sY + 3.5, 16, 6.8, subBadgeBg, '#fff');
        const sTextH = 31;
        drawPicture(c, images[idx], x + 4, sY + sTopPad, sideW - 8, sH - sTextH - sTopPad - 3, autoCutout, autoCutout, false, tuneOf(it, idx));
        drawItemTextsFit(c, it, x + sideW / 2, sY + sH - sTextH - 2, sTextH, sideW - 7, 0.74, isSubPkg, 'center', darkCard, themeId);
      });

      const it0 = items[0];
      c.save();
      c.shadowColor = isLightTheme ? 'rgba(15,23,42,0.22)' : 'rgba(0,0,0,0.42)';
      c.shadowBlur = 7.5;
      c.shadowOffsetY = 2.8;
      drawProductCardShell(c, centerX, top, centerW, H, themeId, gold, true, autoCutout);
      c.restore();
      c.save();
      c.fillStyle = gold;
      c.fillRect(centerX + 3, top, centerW - 6, 1.5);
      c.restore();
      drawBadgePill(c, '★ FOCUS', centerX + 4, top + 3.5, 28, 7.6, heroBg, heroFg);
      if (it0.sub) drawBadgePill(c, '구독', centerX + centerW - 20, top + 3.5, 16, 7.6, subBadgeBg, '#fff');
      const mTextH = 36;
      drawPicture(c, images[0], centerX + 5, top + 12.5, centerW - 10, H - mTextH - 16, autoCutout, autoCutout, false, tuneOf(it0, 0));
      drawItemTextsFit(c, it0, centerX + centerW / 2, top + H - mTextH - 2, mTextH, centerW - 10, 0.96, isSubPkg, 'center', darkCard, themeId);
      return;
    }

    if (n === 5) {
      // 5개 포커스 콜라주: 좌 2스택(77) + 중앙 대형(103) + 우 2스택(77) — 완벽 대칭 265mm
      const sideW = 77;
      const centerW = 103;
      const centerX = X + sideW + G; // 97
      const rightX = centerX + centerW + G; // 204
      const sH = (H - G) / 2; // 70
      const sideDefs = [
        { idx: 1, x: X, y: top },
        { idx: 2, x: X, y: top + sH + G },
        { idx: 3, x: rightX, y: top },
        { idx: 4, x: rightX, y: top + sH + G }
      ];
      sideDefs.forEach(({ idx, x, y }) => {
        const it = items[idx];
        drawProductCardShell(c, x, y, sideW, sH, themeId, gold, false, autoCutout);
        const sTopPad = it.sub ? 10.5 : 3.5;
        if (it.sub) drawBadgePill(c, '구독', x + 3, y + 2.8, 14.5, 6.0, subBadgeBg, '#fff');
        const sTextH = 26;
        drawPicture(c, images[idx], x + 3.5, y + sTopPad, sideW - 7, sH - sTextH - sTopPad - 2.5, autoCutout, autoCutout, false, tuneOf(it, idx));
        drawItemTextsFit(c, it, x + sideW / 2, y + sH - sTextH - 1.5, sTextH, sideW - 6, 0.60, isSubPkg, 'center', darkCard, themeId);
      });

      const it0 = items[0];
      c.save();
      c.shadowColor = isLightTheme ? 'rgba(15,23,42,0.22)' : 'rgba(0,0,0,0.42)';
      c.shadowBlur = 7.5;
      c.shadowOffsetY = 2.8;
      drawProductCardShell(c, centerX, top, centerW, H, themeId, gold, true, autoCutout);
      c.restore();
      c.save();
      c.fillStyle = gold;
      c.fillRect(centerX + 3, top, centerW - 6, 1.5);
      c.restore();
      drawBadgePill(c, '★ FOCUS', centerX + 4, top + 3.5, 28, 7.4, heroBg, heroFg);
      if (it0.sub) drawBadgePill(c, '구독', centerX + centerW - 20, top + 3.5, 16, 7.4, subBadgeBg, '#fff');
      const mTextH = 36;
      drawPicture(c, images[0], centerX + 5, top + 12.5, centerW - 10, H - mTextH - 16, autoCutout, autoCutout, false, tuneOf(it0, 0));
      drawItemTextsFit(c, it0, centerX + centerW / 2, top + H - mTextH - 2, mTextH, centerW - 10, 0.90, isSubPkg, 'center', darkCard, themeId);
      return;
    }

    // 4개: 좌측 메인(126×144) + 우측 모자이크(135): 2번 상단 가로형(68) + 3·4번 하단 2열(72)
    const mW = 126;
    const it0 = items[0];
    c.save();
    c.shadowColor = isLightTheme ? 'rgba(15,23,42,0.22)' : 'rgba(0,0,0,0.42)';
    c.shadowBlur = 7.5;
    c.shadowOffsetY = 2.8;
    drawProductCardShell(c, X, top, mW, H, themeId, gold, true, autoCutout);
    c.restore();
    c.save();
    c.fillStyle = gold;
    c.fillRect(X + 3, top, mW - 6, 1.5);
    c.restore();
    drawBadgePill(c, '★ FOCUS', X + 4, top + 3.5, 28, 7.6, heroBg, heroFg);
    if (it0.sub) drawBadgePill(c, '구독', X + mW - 20, top + 3.5, 16, 7.6, subBadgeBg, '#fff');
    const mTextH = 36;
    drawPicture(c, images[0], X + 5, top + 12.5, mW - 10, H - mTextH - 16, autoCutout, autoCutout, false, tuneOf(it0, 0));
    drawItemTextsFit(c, it0, X + mW / 2, top + H - mTextH - 2, mTextH, mW - 10, 0.96, isSubPkg, 'center', darkCard, themeId);

    const rX = X + mW + G; // 146
    const rW = W - mW - G; // 135
    // 2번 상단 가로형 카드
    const topH = 68;
    const it1 = items[1];
    drawProductCardShell(c, rX, top, rW, topH, themeId, gold, false, autoCutout);
    const picW1 = rW * 0.44;
    drawPicture(c, images[1], rX + 4, top + 4, picW1 - 4, topH - 8, autoCutout, autoCutout, false, tuneOf(it1, 1));
    const tx1X = rX + picW1 + 2;
    const tx1W = rW - picW1 - 6;
    if (it1.sub) {
      drawBadgePill(c, '구독', tx1X + tx1W / 2 - 8, top + 4.5, 16, 6.6, subBadgeBg, '#fff');
      drawItemTextsFit(c, it1, tx1X + tx1W / 2, top + 13, topH - 16, tx1W, 0.72, isSubPkg, 'center', darkCard, themeId);
    } else {
      drawItemTextsFit(c, it1, tx1X + tx1W / 2, top + 6, topH - 12, tx1W, 0.78, isSubPkg, 'center', darkCard, themeId);
    }

    // 3·4번 하단 2열 카드
    const botY = top + topH + G;
    const botH = H - topH - G; // 72
    const bW = (rW - G) / 2; // 65.5
    [2, 3].forEach((idx, col) => {
      const bx = rX + col * (bW + G);
      const it = items[idx];
      drawProductCardShell(c, bx, botY, bW, botH, themeId, gold, false, autoCutout);
      const bTopPad = it.sub ? 11 : 3.5;
      if (it.sub) drawBadgePill(c, '구독', bx + 3, botY + 3, 14.5, 6.2, subBadgeBg, '#fff');
      const bTextH = 27;
      drawPicture(c, images[idx], bx + 3.5, botY + bTopPad, bW - 7, botH - bTextH - bTopPad - 2.5, autoCutout, autoCutout, false, tuneOf(it, idx));
      drawItemTextsFit(c, it, bx + bW / 2, botY + botH - bTextH - 1.5, bTextH, bW - 6, 0.62, isSubPkg, 'center', darkCard, themeId);
    });
    return;
  }

  if (layoutMode === 'showroom') {
    const isDarkStage = !isLightTheme;

    if (n === 5) {
      // 5개 쇼룸 진열: 2단 스포트라이트 진열대 (상단 2개 + 하단 3개)
      const tiers = [
        { rowY: top, idxs: [0, 1], slotW: W / 2, maxK: 0.68 },
        { rowY: top + 73, idxs: [2, 3, 4], slotW: W / 3, maxK: 0.60 }
      ];
      tiers.forEach(({ rowY, idxs, slotW, maxK }) => {
        const tierH = 71;
        const floorY = rowY + 45;
        c.save();
        const glow = c.createRadialGradient(X + W / 2, rowY + tierH * 0.4, 8, X + W / 2, rowY + tierH * 0.4, W * 0.54);
        glow.addColorStop(0, isDarkStage ? hexToRgba(gold, 0.2) : 'rgba(255, 255, 255, 0.8)');
        glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        c.fillStyle = glow;
        drawBox(c, X, rowY, W, tierH, 5);
        c.fill();
        const flGrad = c.createLinearGradient(X, floorY - 3, X, rowY + tierH);
        flGrad.addColorStop(0, isDarkStage ? 'rgba(255,255,255,0.03)' : 'rgba(23,26,38,0.02)');
        flGrad.addColorStop(1, isDarkStage ? 'rgba(255,255,255,0.12)' : 'rgba(184,147,82,0.14)');
        c.fillStyle = flGrad;
        drawBox(c, X, floorY - 3, W, rowY + tierH - (floorY - 3), 4);
        c.fill();
        c.strokeStyle = hexToRgba(gold, isDarkStage ? 0.42 : 0.6);
        c.lineWidth = 0.45;
        c.beginPath();
        c.moveTo(X + 8, floorY - 2);
        c.lineTo(X + W - 8, floorY - 2);
        c.stroke();
        c.restore();

        idxs.forEach((itemIdx, col) => {
          const it = items[itemIdx];
          const sx = X + col * slotW;
          const cx = sx + slotW / 2;
          const picW = Math.min(slotW - 10, idxs.length === 2 ? 96 : 68);
          const badgePad = it.sub ? 7.5 : 0;
          const picH = 38 - badgePad;
          const frameX = cx - picW / 2;
          const frameY = rowY + 3 + badgePad;
          c.save();
          const shadow = c.createRadialGradient(cx, floorY - 2, 2, cx, floorY - 2, picW * 0.42);
          shadow.addColorStop(0, isDarkStage ? 'rgba(0,0,0,0.48)' : 'rgba(23,26,38,0.22)');
          shadow.addColorStop(1, 'rgba(0,0,0,0)');
          c.fillStyle = shadow;
          c.beginPath();
          c.ellipse(cx, floorY - 2, Math.max(10, picW * 0.4), 3.6, 0, 0, Math.PI * 2);
          c.fill();
          if (it.sub) drawBadgePill(c, '구독', cx - 7, rowY + 1.5, 14, 5.6, subBadgeBg, '#fff');
          const img = images[itemIdx];
          if (img) {
            const cutInfo = autoCutout ? getCutoutImage(img) : { canvas: img, isCutout: false };
            if (cutInfo.isCutout) {
              c.shadowColor = isDarkStage ? 'rgba(0,0,0,0.45)' : 'rgba(23,26,38,0.18)';
              c.shadowBlur = 5;
              c.shadowOffsetY = 2;
              drawPicture(c, img, frameX, frameY, picW, picH, true, false, true, tuneOf(it, itemIdx));
              c.shadowColor = 'transparent';
            } else {
              c.fillStyle = 'rgba(255,255,255,0.94)';
              drawBox(c, frameX, frameY, picW, picH, 4);
              c.fill();
              drawPicture(c, img, frameX + 2, frameY + 2, picW - 4, picH - 4, false, false, false, tuneOf(it, itemIdx));
            }
          } else {
            c.strokeStyle = hexToRgba(gold, 0.48);
            c.lineWidth = 0.45;
            c.setLineDash([2, 2]);
            drawBox(c, frameX, frameY, picW, picH, 4);
            c.stroke();
            c.setLineDash([]);
            drawLine(c, '제품 이미지', cx, frameY + picH / 2 + 1.5, 4.4, 500, picW - 4, isDarkStage ? '#cbd5e1' : '#64748b');
          }
          c.restore();

          const pillX = sx + 2.5;
          const pillW = slotW - 5;
          const pillY = floorY + 2;
          const pillH = 23;
          c.save();
          c.fillStyle = isDarkStage ? 'rgba(10, 18, 42, 0.74)' : 'rgba(255, 255, 255, 0.92)';
          drawBox(c, pillX, pillY, pillW, pillH, 3.5);
          c.fill();
          c.strokeStyle = hexToRgba(gold, isDarkStage ? 0.52 : 0.68);
          c.lineWidth = 0.45;
          c.stroke();
          c.restore();
          drawItemTextsFit(c, it, cx, pillY + 1.5, pillH - 3, pillW - 4, maxK, isSubPkg, 'center', isDarkStage, themeId);
        });
      });
      return;
    }

    const stageY = top + H - 46;

    c.save();
    const glow = c.createRadialGradient(X + W / 2, top + H * 0.44, 12, X + W / 2, top + H * 0.44, W * 0.56);
    glow.addColorStop(0, isDarkStage ? hexToRgba(gold, 0.24) : 'rgba(255, 255, 255, 0.82)');
    glow.addColorStop(0.55, isDarkStage ? 'rgba(255, 255, 255, 0.08)' : 'rgba(184, 147, 82, 0.14)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    c.fillStyle = glow;
    drawBox(c, X, top, W, H, 6);
    c.fill();

    const floorGrad = c.createLinearGradient(X, stageY - 6, X, top + H);
    floorGrad.addColorStop(0, isDarkStage ? 'rgba(255,255,255,0.03)' : 'rgba(23,26,38,0.02)');
    floorGrad.addColorStop(1, isDarkStage ? 'rgba(255,255,255,0.12)' : 'rgba(184,147,82,0.16)');
    c.fillStyle = floorGrad;
    drawBox(c, X, stageY - 6, W, top + H - (stageY - 6), 5);
    c.fill();
    c.strokeStyle = hexToRgba(gold, isDarkStage ? 0.45 : 0.65);
    c.lineWidth = 0.45;
    c.beginPath();
    c.moveTo(X + 14, stageY - 6);
    c.lineTo(X + W - 14, stageY - 6);
    c.stroke();
    c.restore();

    const slotW = W / n;
    items.slice(0, n).forEach((it, i) => {
      const sx = X + i * slotW;
      const cx = sx + slotW / 2;
      const pad = n === 1 ? 36 : n === 2 ? 12 : 5;
      const imgAreaH = stageY - top - 10;
      const imgAreaW = slotW - pad * 2;

      c.save();
      // 각 슬롯 상단 스포트라이트 빔
      const slotBeam = c.createLinearGradient(cx, top, cx, stageY - 4);
      slotBeam.addColorStop(0, isDarkStage ? hexToRgba(gold, 0.24) : 'rgba(255,255,255,0.78)');
      slotBeam.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = slotBeam;
      c.beginPath();
      c.moveTo(cx - Math.min(12, slotW * 0.14), top);
      c.lineTo(cx + Math.min(12, slotW * 0.14), top);
      c.lineTo(cx + Math.min(44, slotW * 0.45), stageY - 4);
      c.lineTo(cx - Math.min(44, slotW * 0.45), stageY - 4);
      c.closePath();
      c.fill();

      const shadow = c.createRadialGradient(cx, stageY - 5, 2, cx, stageY - 5, imgAreaW * 0.42);
      shadow.addColorStop(0, isDarkStage ? 'rgba(0,0,0,0.52)' : 'rgba(23,26,38,0.24)');
      shadow.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = shadow;
      c.beginPath();
      c.ellipse(cx, stageY - 5, Math.max(12, imgAreaW * 0.42), 5.5, 0, 0, Math.PI * 2);
      c.fill();

      const img = images[i];
      const picW = Math.min(imgAreaW, n === 1 ? 156 : n === 2 ? 108 : n === 3 ? 78 : 58);
      const badgePad = it.sub ? 10 : 0;
      const picH = imgAreaH - 4 - badgePad;
      const frameX = cx - picW / 2;
      const frameY = top + 4 + badgePad;
      if (it.sub) {
        drawBadgePill(c, '구독', cx - 8, top + 2, 16, 6.8, subBadgeBg, '#fff');
      }
      if (img) {
        const cutInfo = autoCutout ? getCutoutImage(img) : { canvas: img, isCutout: false };
        if (cutInfo.isCutout) {
          c.shadowColor = isDarkStage ? 'rgba(0,0,0,0.48)' : 'rgba(23,26,38,0.18)';
          c.shadowBlur = 7;
          c.shadowOffsetY = 3;
          drawPicture(c, img, frameX, frameY, picW, picH, true, false, true, tuneOf(it, i));
          c.shadowColor = 'transparent';
        } else {
          c.fillStyle = 'rgba(255,255,255,0.94)';
          c.shadowColor = isDarkStage ? 'rgba(0,0,0,0.36)' : 'rgba(23,26,38,0.12)';
          c.shadowBlur = 5;
          c.shadowOffsetY = 2;
          drawBox(c, frameX, frameY, picW, picH, 5);
          c.fill();
          c.shadowColor = 'transparent';
          drawPicture(c, img, frameX + 2.5, frameY + 2.5, picW - 5, picH - 5, false, false, false, tuneOf(it, i));
        }
      } else {
        c.strokeStyle = hexToRgba(gold, 0.48);
        c.lineWidth = 0.5;
        c.setLineDash([2.5, 2.5]);
        drawBox(c, frameX, frameY, picW, picH, 5);
        c.stroke();
        c.setLineDash([]);
        drawLine(c, '제품 이미지', cx, frameY + picH / 2 + 2, 5.2, 500, picW - 6, isDarkStage ? '#cbd5e1' : '#64748b');
      }
      c.restore();

      const pillX = sx + 3;
      const pillW = slotW - 6;
      const pillY = stageY + 2;
      const pillH = 40;
      c.save();
      c.fillStyle = isDarkStage ? 'rgba(10, 18, 42, 0.78)' : 'rgba(255, 255, 255, 0.94)';
      drawBox(c, pillX, pillY, pillW, pillH, 4);
      c.fill();
      c.strokeStyle = hexToRgba(gold, isDarkStage ? 0.58 : 0.75);
      c.lineWidth = 0.55;
      c.stroke();
      c.fillStyle = gold;
      c.fillRect(pillX + 2.5, pillY, pillW - 5, 1.15);
      c.restore();

      const maxK = n === 1 ? 1.05 : n === 2 ? 0.96 : n === 3 ? 0.85 : 0.72;
      drawItemTextsFit(c, it, cx, pillY + 2.5, pillH - 5, pillW - 6, maxK, isSubPkg, 'center', isDarkStage, themeId);
    });
    return;
  }

  if (layoutMode === 'list') {
    const rowH = (H - (n - 1) * G) / n;
    const listNameColor = darkCard ? '#ffffff' : '#10162f';
    const listModelColor = darkCard ? '#cbd5e1' : '#64748b';
    const listPriceColor = darkCard ? '#f1f5f9' : '#1e293b';
    const listSubColor = darkCard
      ? themeId === 'sale'
        ? '#fde047'
        : themeId === 'tech'
          ? '#38bdf8'
          : themeId === 'wedding_editorial'
            ? '#f9a8d4'
            : '#f6d88b'
      : subBadgeBg;
    items.slice(0, n).forEach((it, i) => {
      const y = top + i * (rowH + G);
      drawProductCardShell(c, X, y, W, rowH, themeId, gold, i === 0, autoCutout);

      const imgBoxW = n === 5 ? Math.min(54, rowH * 1.45) : Math.min(n === 1 ? 105 : 68, rowH * 1.15);
      drawPicture(c, images[i], X + 6, y + (n === 5 ? 2.5 : 4), imgBoxW, rowH - (n === 5 ? 5 : 8), autoCutout, autoCutout, false, tuneOf(it, i));

      const idxColor = themeId === 'sale' ? '#dc2626' : themeId === 'tech' ? '#0284c7' : themeId === 'minimal' ? '#1428a0' : '#0b1438';
      const badgeY = y + (n === 5 ? 2.2 : n === 4 ? 3.5 : 6);
      const badgeH = n === 5 ? 5.2 : n === 4 ? 6.2 : 7.0;
      drawBadgePill(c, `0${i + 1}`, X + imgBoxW + 11, badgeY, 13.5, badgeH, idxColor, '#fff');
      if (it.sub) {
        drawBadgePill(c, '구독', X + imgBoxW + 26.5, badgeY, 15.5, badgeH, subBadgeBg, '#fff');
      }

      const infoX = X + imgBoxW + 11;
      const rightColW = 82;
      const infoMaxW = W - imgBoxW - rightColW - 22;
      const q = num(it.qty) || 1;
      const many = q > 1 ? ` × ${q}대` : '';

      // 배지 아래 안전 영역에 제품명·모델명 수직 중앙 배치
      const textTop = badgeY + badgeH + (n === 5 ? 1.2 : 2);
      const textH = rowH - (textTop - y) - (n === 5 ? 1.8 : 3);
      const nameSize = n === 5 ? 5.8 : n === 4 ? 6.8 : n === 3 ? 8.0 : 9.6;
      const modelSize = n === 5 ? 3.8 : n === 4 ? 4.2 : 4.9;
      if (it.model) {
        const blockH = nameSize + modelSize + (n === 5 ? 1.5 : 2.5);
        const startY = textTop + Math.max(0, (textH - blockH) / 2);
        drawLine(c, `${it.name || ''}${many}`, infoX, startY + nameSize * 0.85, nameSize, 900, infoMaxW, listNameColor, 'left');
        drawLine(c, String(it.model).toUpperCase(), infoX, startY + nameSize + modelSize * 0.95 + (n === 5 ? 0.9 : 1.5), modelSize, 500, infoMaxW, listModelColor, 'left');
      } else {
        drawLine(c, `${it.name || ''}${many}`, infoX, textTop + textH / 2 + nameSize * 0.35, nameSize, 900, infoMaxW, listNameColor, 'left');
      }

      // 우측 정렬 가격/구독 정보 (세로 구분선 + 구독 하이라이트 필)
      const rx = X + W - 9;
      const cy = y + rowH / 2;
      const divX = X + W - rightColW - 13;
      c.save();
      c.strokeStyle = darkCard ? hexToRgba(gold, 0.34) : 'rgba(148, 163, 184, 0.42)';
      c.lineWidth = 0.45;
      c.beginPath();
      c.moveTo(divX, y + 3.5);
      c.lineTo(divX, y + rowH - 3.5);
      c.stroke();
      c.restore();

      const drawSubPillLine = (labelText, py, fontSz) => {
        setFont(c, fontSz, 900);
        const tw = Math.min(rightColW - 4, c.measureText(labelText).width);
        const pillH = fontSz + 2.6;
        const pillW = tw + 6;
        const px = rx - pillW + 2;
        const pTop = py - fontSz * 0.88 - 1.1;
        c.save();
        c.fillStyle = darkCard
          ? themeId === 'sale'
            ? 'rgba(253, 224, 71, 0.16)'
            : themeId === 'tech'
              ? 'rgba(56, 189, 248, 0.16)'
              : 'rgba(227, 194, 122, 0.18)'
          : 'rgba(196, 22, 28, 0.09)';
        drawBox(c, px, pTop, pillW, pillH, pillH / 2);
        c.fill();
        c.restore();
        drawLine(c, labelText, rx - 1, py, fontSz, 900, rightColW - 4, listSubColor, 'right');
      };

      const hasSubInfo = it.sub && (num(it.fee) || isSubPkg);
      if (num(it.was) && hasSubInfo) {
        drawLine(c, `정상가 ${w_(num(it.was))}`, rx, cy - (n === 5 ? 1.8 : 2.1), n === 5 ? 5.2 : n === 4 ? 6.0 : 7.2, 800, rightColW, listPriceColor, 'right');
        const subLine = num(it.fee)
          ? `월 ${w_(num(it.fee))}${num(it.months) ? `/${num(it.months)}M` : ''}`
          : '패키지 구독 포함';
        drawSubPillLine(subLine, cy + (n === 5 ? 6.0 : n === 4 ? 7.4 : 8.4), n === 5 ? 5.0 : n === 4 ? 5.8 : 7.0);
      } else if (num(it.was)) {
        drawLine(c, `정상가 ${w_(num(it.was))}`, rx, cy + (n === 5 ? 2.2 : 2.8), n === 5 ? 5.6 : n === 4 ? 6.4 : 7.6, 800, rightColW, listPriceColor, 'right');
      } else if (hasSubInfo) {
        const subLine = num(it.fee)
          ? `월 ${w_(num(it.fee))}${num(it.months) ? `/${num(it.months)}M` : ''}`
          : '패키지 구독 포함';
        drawSubPillLine(subLine, cy + (n === 5 ? 2.2 : 2.8), n === 5 ? 5.4 : n === 4 ? 6.2 : 7.2);
      }
    });
    return;
  }

  if (layoutMode === 'showroom_vip' || layoutMode === 'zigzag') {
    const isDarkStage = !isLightTheme;

    if (n === 5) {
      // 5개 VIP 쇼룸 스테이지: 좌측 대형 히어로 단상 + 우측 2×2 계단식 진열대 (히어로 높이 역전 완벽 방지)
      const heroCx = X + 51; // 67
      const heroFloorY = top + 98; // 191
      const rightX = X + 105; // 121
      const colW = 80;

      c.save();
      drawBox(c, X, top, W, H, 6);
      c.clip();
      const backGrad = c.createLinearGradient(X, top, X, top + H);
      if (isDarkStage) {
        backGrad.addColorStop(0, 'rgba(6, 11, 28, 0.65)');
        backGrad.addColorStop(0.55, 'rgba(15, 24, 52, 0.34)');
        backGrad.addColorStop(1, 'rgba(8, 14, 34, 0.52)');
      } else if (themeId === 'luxury') {
        backGrad.addColorStop(0, 'rgba(235, 224, 200, 0.52)');
        backGrad.addColorStop(0.6, 'rgba(255, 252, 244, 0.68)');
        backGrad.addColorStop(1, 'rgba(203, 176, 124, 0.2)');
      } else if (themeId === 'ssf_7th') {
        backGrad.addColorStop(0, 'rgba(62, 117, 162, 0.11)');
        backGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.86)');
        backGrad.addColorStop(1, 'rgba(102, 173, 123, 0.14)');
      } else {
        backGrad.addColorStop(0, 'rgba(226, 232, 240, 0.52)');
        backGrad.addColorStop(0.6, 'rgba(255, 255, 255, 0.8)');
        backGrad.addColorStop(1, 'rgba(20, 40, 160, 0.1)');
      }
      c.fillStyle = backGrad;
      c.fillRect(X, top, W, H);

      // 좌측 히어로 스포트라이트 원뿔 빔
      const beamGrad = c.createLinearGradient(heroCx, top, heroCx, heroFloorY);
      beamGrad.addColorStop(0, isDarkStage ? hexToRgba(gold, 0.34) : 'rgba(255,255,255,0.9)');
      beamGrad.addColorStop(0.55, isDarkStage ? 'rgba(255,248,220,0.12)' : 'rgba(255,255,255,0.35)');
      beamGrad.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = beamGrad;
      c.beginPath();
      c.moveTo(heroCx - 15, top);
      c.lineTo(heroCx + 15, top);
      c.lineTo(heroCx + 48, heroFloorY);
      c.lineTo(heroCx - 48, heroFloorY);
      c.closePath();
      c.fill();

      // 좌측 히어로 3D 원형 페데스탈
      const pRx = 42;
      const pRy = 4.6;
      const pDepth = 2.4;
      const pSide = c.createLinearGradient(heroCx - pRx, heroFloorY, heroCx + pRx, heroFloorY);
      pSide.addColorStop(0, isDarkStage ? 'rgba(15, 23, 42, 0.9)' : 'rgba(148, 130, 96, 0.52)');
      pSide.addColorStop(0.5, isDarkStage ? hexToRgba(gold, 0.55) : 'rgba(255, 250, 236, 0.95)');
      pSide.addColorStop(1, isDarkStage ? 'rgba(15, 23, 42, 0.9)' : 'rgba(148, 130, 96, 0.52)');
      c.fillStyle = pSide;
      c.beginPath();
      c.ellipse(heroCx, heroFloorY + pDepth, pRx, pRy, 0, 0, Math.PI);
      c.lineTo(heroCx - pRx, heroFloorY);
      c.ellipse(heroCx, heroFloorY, pRx, pRy, 0, Math.PI, 0, true);
      c.closePath();
      c.fill();

      c.fillStyle = isDarkStage ? hexToRgba(gold, 0.30) : 'rgba(255,252,240,0.96)';
      c.beginPath();
      c.ellipse(heroCx, heroFloorY, pRx, pRy, 0, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = hexToRgba(gold, 0.85);
      c.lineWidth = 0.55;
      c.stroke();

      // 좌·우 구분선 + 우측 2단 진열 수평선
      c.strokeStyle = hexToRgba(gold, isDarkStage ? 0.28 : 0.42);
      c.lineWidth = 0.45;
      c.beginPath();
      c.moveTo(X + 103.5, top + 6);
      c.lineTo(X + 103.5, top + H - 6);
      c.stroke();

      [top + 48, top + 119].forEach((ly) => {
        c.strokeStyle = hexToRgba(gold, isDarkStage ? 0.38 : 0.55);
        c.lineWidth = 0.45;
        c.beginPath();
        c.moveTo(X + 107, ly);
        c.lineTo(X + W - 6, ly);
        c.stroke();
      });
      c.restore();

      c.save();
      c.strokeStyle = hexToRgba(gold, isDarkStage ? 0.35 : 0.48);
      c.lineWidth = 0.5;
      drawBox(c, X, top, W, H, 6);
      c.stroke();
      c.restore();

      const vip5Slots = [
        { idx: 0, x: X, w: 102, rowY: top, floorY: heroFloorY, pillY: top + 102, pillH: 40, maxK: 0.86, isHero: true },
        { idx: 1, x: rightX, w: colW, rowY: top, floorY: top + 48, pillY: top + 50, pillH: 21, maxK: 0.58, isHero: false },
        { idx: 2, x: rightX + colW, w: colW, rowY: top, floorY: top + 48, pillY: top + 50, pillH: 21, maxK: 0.58, isHero: false },
        { idx: 3, x: rightX, w: colW, rowY: top + 74, floorY: top + 119, pillY: top + 121, pillH: 21, maxK: 0.58, isHero: false },
        { idx: 4, x: rightX + colW, w: colW, rowY: top + 74, floorY: top + 119, pillY: top + 121, pillH: 21, maxK: 0.58, isHero: false }
      ];

      vip5Slots.forEach((slot) => {
        const it = items[slot.idx];
        const cx = slot.x + slot.w / 2;
        const picW = slot.isHero ? 92 : 72;
        const topSpace = slot.isHero ? 11 : it.sub ? 8.5 : 3;
        const picH = slot.isHero ? 87 : Math.max(22, slot.floorY - (slot.rowY + topSpace) - 1);
        const frameX = cx - picW / 2;
        const frameY = slot.rowY + topSpace;

        // 컨택트 섀도우
        c.save();
        const sh = c.createRadialGradient(cx, slot.floorY, 1.5, cx, slot.floorY, picW * 0.36);
        sh.addColorStop(0, isDarkStage ? 'rgba(0,0,0,0.48)' : 'rgba(23,26,38,0.22)');
        sh.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = sh;
        c.beginPath();
        c.ellipse(cx, slot.floorY, Math.max(10, picW * 0.35), slot.isHero ? 3.5 : 2.3, 0, 0, Math.PI * 2);
        c.fill();
        c.restore();

        if (slot.isHero) {
          drawBadgePill(c, '★ HERO', slot.x + 4, slot.rowY + 3, 24, 6.2, heroBg, heroFg);
          if (it.sub) drawBadgePill(c, '구독', slot.x + 30, slot.rowY + 3, 14.5, 6.2, subBadgeBg, '#fff');
        } else if (it.sub) {
          drawBadgePill(c, '구독', cx - 7, slot.rowY + 1.8, 14, 5.4, subBadgeBg, '#fff');
        }

        const img = images[slot.idx];
        if (img) {
          const cutInfo = autoCutout ? getCutoutImage(img) : { canvas: img, isCutout: false };
          if (cutInfo.isCutout) {
            c.save();
            c.shadowColor = isDarkStage ? 'rgba(0,0,0,0.46)' : 'rgba(23,26,38,0.18)';
            c.shadowBlur = slot.isHero ? 7.5 : 4.5;
            c.shadowOffsetY = slot.isHero ? 2.5 : 2;
            drawPicture(c, img, frameX, frameY, picW, picH, true, false, true, tuneOf(it, slot.idx));
            c.restore();
          } else {
            c.save();
            c.fillStyle = 'rgba(255,255,255,0.95)';
            drawBox(c, frameX, frameY, picW, picH, 4);
            c.fill();
            drawPicture(c, img, frameX + 2, frameY + 2, picW - 4, picH - 4, false, false, false, tuneOf(it, slot.idx));
            c.restore();
          }
        } else {
          c.save();
          c.strokeStyle = hexToRgba(gold, slot.isHero ? 0.6 : 0.4);
          c.lineWidth = 0.45;
          c.setLineDash([2, 2]);
          drawBox(c, frameX, frameY, picW, picH, 4);
          c.stroke();
          c.setLineDash([]);
          drawLine(c, slot.isHero ? '히어로 이미지' : '제품 이미지', cx, frameY + picH / 2 + 1.5, slot.isHero ? 5.0 : 4.2, 500, picW - 4, isDarkStage ? '#cbd5e1' : '#64748b');
          c.restore();
        }

        const pillX = slot.x + (slot.isHero ? 2.5 : 2);
        const pillW = slot.w - (slot.isHero ? 5 : 4);
        c.save();
        c.fillStyle = isDarkStage
          ? slot.isHero ? 'rgba(10, 18, 42, 0.86)' : 'rgba(10, 18, 42, 0.7)'
          : slot.isHero ? 'rgba(255, 255, 255, 0.96)' : 'rgba(255, 255, 255, 0.88)';
        drawBox(c, pillX, slot.pillY, pillW, slot.pillH, 3.5);
        c.fill();
        c.strokeStyle = hexToRgba(gold, slot.isHero ? 0.88 : 0.5);
        c.lineWidth = slot.isHero ? 0.8 : 0.45;
        c.stroke();
        if (slot.isHero) {
          c.fillStyle = gold;
          c.fillRect(pillX + 1.5, slot.pillY, pillW - 3, 1.3);
        }
        c.restore();

        drawItemTextsFit(c, it, cx, slot.pillY + (slot.isHero ? 2.5 : 1.2), slot.pillH - (slot.isHero ? 4.5 : 2.4), pillW - 4, slot.maxK, isSubPkg, 'center', isDarkStage, themeId);
      });
      return;
    }

    const stageY = top + H - 45;

    const vipWeightsMap = {
      1: [1.0],
      2: [0.62, 0.38],
      3: [0.47, 0.30, 0.23],
      4: [0.36, 0.24, 0.21, 0.19]
    };
    const vipHScalesMap = {
      1: [1.0],
      2: [1.0, 0.70],
      3: [1.0, 0.72, 0.53],
      4: [1.0, 0.74, 0.56, 0.43]
    };
    const vipFloorOffsetsMap = {
      1: [0],
      2: [0, -4.0],
      3: [0, -3.5, -7.0],
      4: [0, -3.0, -5.8, -8.2]
    };
    const weights = vipWeightsMap[n];
    const hScales = vipHScalesMap[n];
    const floorOffsets = vipFloorOffsetsMap[n];

    let cursorX = X;
    const slots = weights.map((wt, i) => {
      const slotW = W * wt;
      const sx = cursorX;
      cursorX += slotW;
      return {
        x: sx,
        w: slotW,
        cx: sx + slotW / 2,
        hScale: hScales[i],
        floorY: stageY - 5.5 + floorOffsets[i]
      };
    });
    const heroCx = slots[0].cx;

    // 1) 럭셔리 부티크 갤러리 백드롭 + 히어로 스포트라이트 + 원근 플로어 + 3D 페데스탈
    c.save();
    drawBox(c, X, top, W, H, 6);
    c.clip();

    const backGrad = c.createLinearGradient(X, top, X, stageY);
    if (isDarkStage) {
      backGrad.addColorStop(0, 'rgba(6, 11, 28, 0.62)');
      backGrad.addColorStop(0.58, 'rgba(15, 24, 52, 0.34)');
      backGrad.addColorStop(1, 'rgba(255, 255, 255, 0.05)');
    } else if (themeId === 'luxury') {
      backGrad.addColorStop(0, 'rgba(235, 224, 200, 0.52)');
      backGrad.addColorStop(0.6, 'rgba(255, 252, 244, 0.68)');
      backGrad.addColorStop(1, 'rgba(203, 176, 124, 0.16)');
    } else if (themeId === 'ssf_7th') {
      backGrad.addColorStop(0, 'rgba(62, 117, 162, 0.11)');
      backGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.86)');
      backGrad.addColorStop(1, 'rgba(102, 173, 123, 0.13)');
    } else {
      backGrad.addColorStop(0, 'rgba(226, 232, 240, 0.52)');
      backGrad.addColorStop(0.6, 'rgba(255, 255, 255, 0.78)');
      backGrad.addColorStop(1, 'rgba(20, 40, 160, 0.08)');
    }
    c.fillStyle = backGrad;
    c.fillRect(X, top, W, H);

    // 천장 갤러리 레일 + 히어로 스포트 조명 도트
    c.strokeStyle = hexToRgba(gold, isDarkStage ? 0.34 : 0.48);
    c.lineWidth = 0.4;
    c.beginPath();
    c.moveTo(X + 12, top + 2.2);
    c.lineTo(X + W - 12, top + 2.2);
    c.stroke();

    const railGlow = c.createRadialGradient(heroCx, top + 2.2, 0.5, heroCx, top + 2.2, 11);
    railGlow.addColorStop(0, isDarkStage ? 'rgba(255, 250, 220, 0.95)' : hexToRgba(gold, 0.9));
    railGlow.addColorStop(1, 'rgba(255, 250, 220, 0)');
    c.fillStyle = railGlow;
    c.beginPath();
    c.arc(heroCx, top + 2.2, 11, 0, Math.PI * 2);
    c.fill();

    // 히어로 스포트라이트 원뿔 빔 (천장 -> 무대 바닥)
    const beamTopHalf = Math.min(20, slots[0].w * 0.16);
    const beamBotHalf = Math.min(slots[0].w * 0.62, 86);
    const beamGrad = c.createLinearGradient(heroCx, top, heroCx, stageY);
    if (isDarkStage) {
      beamGrad.addColorStop(0, hexToRgba(gold, 0.30));
      beamGrad.addColorStop(0.45, 'rgba(255, 248, 220, 0.14)');
      beamGrad.addColorStop(1, 'rgba(255, 255, 255, 0.02)');
    } else {
      beamGrad.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
      beamGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.35)');
      beamGrad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
    }
    c.fillStyle = beamGrad;
    c.beginPath();
    c.moveTo(heroCx - beamTopHalf, top + 2.2);
    c.lineTo(heroCx + beamTopHalf, top + 2.2);
    c.lineTo(heroCx + beamBotHalf, stageY - 1);
    c.lineTo(heroCx - beamBotHalf, stageY - 1);
    c.closePath();
    c.fill();

    // 히어로 배후 소프트 아우라 글로우
    const heroHalo = c.createRadialGradient(heroCx, top + (stageY - top) * 0.48, 8, heroCx, top + (stageY - top) * 0.48, Math.max(48, slots[0].w * 0.56));
    heroHalo.addColorStop(0, isDarkStage ? hexToRgba(gold, 0.28) : 'rgba(255, 255, 255, 0.88)');
    heroHalo.addColorStop(0.6, isDarkStage ? 'rgba(255, 255, 255, 0.06)' : hexToRgba(gold, 0.12));
    heroHalo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    c.fillStyle = heroHalo;
    c.fillRect(X, top, W, stageY - top + 6);

    // 원근 스테이지 플로어
    const floorGrad = c.createLinearGradient(X, stageY - 9, X, top + H);
    if (isDarkStage) {
      floorGrad.addColorStop(0, 'rgba(255, 255, 255, 0.05)');
      floorGrad.addColorStop(0.24, hexToRgba(gold, 0.11));
      floorGrad.addColorStop(1, 'rgba(8, 14, 34, 0.52)');
    } else {
      floorGrad.addColorStop(0, 'rgba(23, 26, 38, 0.03)');
      floorGrad.addColorStop(0.24, hexToRgba(gold, 0.18));
      floorGrad.addColorStop(1, 'rgba(23, 26, 38, 0.07)');
    }
    c.fillStyle = floorGrad;
    c.fillRect(X, stageY - 9, W, top + H - (stageY - 9));

    // 메탈릭 수평선 (히어로 뒤쪽에서 가장 선명하게 빛나는 베벨 라인)
    const horizonGrad = c.createLinearGradient(X, stageY - 8.5, X + W, stageY - 8.5);
    const hPeak = Math.min(0.95, Math.max(0.05, (heroCx - X) / W));
    horizonGrad.addColorStop(0, 'rgba(255,255,255,0)');
    horizonGrad.addColorStop(hPeak, hexToRgba(gold, isDarkStage ? 0.78 : 0.85));
    horizonGrad.addColorStop(1, 'rgba(255,255,255,0)');
    c.strokeStyle = horizonGrad;
    c.lineWidth = 0.65;
    c.beginPath();
    c.moveTo(X + 6, stageY - 8.5);
    c.lineTo(X + W - 6, stageY - 8.5);
    c.stroke();

    // 히어로 #1 3D 쇼케이스 원형 페데스탈 (플린스)
    const plinthRx = Math.min(slots[0].w * 0.44, 62);
    const plinthRy = 6.8;
    const plinthCy = stageY - 4.5;
    const plinthDepth = 3.2;

    const plinthSideGrad = c.createLinearGradient(heroCx - plinthRx, plinthCy, heroCx + plinthRx, plinthCy);
    plinthSideGrad.addColorStop(0, isDarkStage ? 'rgba(15, 23, 42, 0.92)' : 'rgba(148, 130, 96, 0.55)');
    plinthSideGrad.addColorStop(0.5, isDarkStage ? hexToRgba(gold, 0.55) : 'rgba(255, 250, 236, 0.95)');
    plinthSideGrad.addColorStop(1, isDarkStage ? 'rgba(15, 23, 42, 0.92)' : 'rgba(148, 130, 96, 0.55)');
    c.fillStyle = plinthSideGrad;
    c.beginPath();
    c.ellipse(heroCx, plinthCy + plinthDepth, plinthRx, plinthRy, 0, 0, Math.PI);
    c.lineTo(heroCx - plinthRx, plinthCy);
    c.ellipse(heroCx, plinthCy, plinthRx, plinthRy, 0, Math.PI, 0, true);
    c.closePath();
    c.fill();

    const plinthTopGrad = c.createRadialGradient(heroCx, plinthCy - 1.5, 4, heroCx, plinthCy, plinthRx);
    if (isDarkStage) {
      plinthTopGrad.addColorStop(0, hexToRgba(gold, 0.34));
      plinthTopGrad.addColorStop(0.65, 'rgba(255, 255, 255, 0.14)');
      plinthTopGrad.addColorStop(1, 'rgba(10, 18, 42, 0.65)');
    } else {
      plinthTopGrad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
      plinthTopGrad.addColorStop(0.7, 'rgba(244, 236, 220, 0.92)');
      plinthTopGrad.addColorStop(1, hexToRgba(gold, 0.32));
    }
    c.fillStyle = plinthTopGrad;
    c.beginPath();
    c.ellipse(heroCx, plinthCy, plinthRx, plinthRy, 0, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = hexToRgba(gold, isDarkStage ? 0.78 : 0.92);
    c.lineWidth = 0.6;
    c.stroke();

    c.restore();

    // 외곽 갤러리 프레임 라인
    c.save();
    c.strokeStyle = hexToRgba(gold, isDarkStage ? 0.35 : 0.48);
    c.lineWidth = 0.5;
    drawBox(c, X, top, W, H, 6);
    c.stroke();
    c.restore();

    // 2) 계단식 제품 배치 (히어로 대형 -> 보조제품 점점 축소) + 바닥 밀착 정렬
    const maxPicH = stageY - top - 16;
    items.slice(0, n).forEach((it, i) => {
      const slot = slots[i];
      const isHero = i === 0;
      const picH = Math.max(30, maxPicH * slot.hScale);
      const picW = Math.max(28, slot.w - (isHero ? 12 : 8));
      const itemFloorY = slot.floorY;
      const frameY = Math.max(top + 11.5, itemFloorY - picH);
      const frameX = slot.cx - picW / 2;

      // 컨택트 섀도우 (히어로 진하고 넓게, 보조제품 갈수록 옅고 작게)
      c.save();
      const shadowRx = Math.max(10, picW * (isHero ? 0.38 : 0.36));
      const shadowRy = isHero ? 4.2 : Math.max(2.1, 3.6 - i * 0.5);
      const shadowAlpha = isDarkStage
        ? Math.max(0.24, 0.56 - i * 0.1)
        : Math.max(0.11, 0.28 - i * 0.05);
      const shGrad = c.createRadialGradient(slot.cx, itemFloorY + 0.5, 1.5, slot.cx, itemFloorY + 0.5, shadowRx);
      shGrad.addColorStop(0, isDarkStage ? `rgba(0,0,0,${shadowAlpha})` : `rgba(23,26,38,${shadowAlpha})`);
      shGrad.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = shGrad;
      c.beginPath();
      c.ellipse(slot.cx, itemFloorY + 0.5, shadowRx, shadowRy, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();

      // 배지 (히어로: ★ HERO + 구독, 보조: 구독 전용)
      if (isHero) {
        drawBadgePill(c, '★ HERO', slot.x + 5, top + 3.5, 26, 6.6, heroBg, heroFg);
        if (it.sub) {
          drawBadgePill(c, '구독', slot.x + 33, top + 3.5, 15, 6.6, subBadgeBg, '#fff');
        }
      } else if (it.sub) {
        drawBadgePill(c, '구독', slot.cx - 7.25, Math.max(top + 3.5, frameY - 7.8), 14.5, 6.0, subBadgeBg, '#fff');
      }

      // 제품 이미지 (누끼 시 바닥 정렬로 페데스탈/플로어 위에 자연스럽게 안착)
      const img = images[i];
      if (img) {
        const cutInfo = autoCutout ? getCutoutImage(img) : { canvas: img, isCutout: false };
        if (cutInfo.isCutout) {
          c.save();
          c.shadowColor = isDarkStage ? 'rgba(0,0,0,0.48)' : 'rgba(23,26,38,0.20)';
          c.shadowBlur = isHero ? 8 : 5;
          c.shadowOffsetY = isHero ? 3 : 2;
          drawPicture(c, img, frameX, frameY, picW, picH, true, false, true, tuneOf(it, i));
          c.restore();
        } else {
          c.save();
          c.fillStyle = 'rgba(255,255,255,0.95)';
          c.shadowColor = isDarkStage ? 'rgba(0,0,0,0.36)' : 'rgba(23,26,38,0.14)';
          c.shadowBlur = isHero ? 6 : 4;
          c.shadowOffsetY = 2;
          drawBox(c, frameX, frameY, picW, picH, 4.5);
          c.fill();
          c.shadowColor = 'transparent';
          c.strokeStyle = hexToRgba(gold, isHero ? 0.65 : 0.38);
          c.lineWidth = isHero ? 0.6 : 0.4;
          c.stroke();
          drawPicture(c, img, frameX + 2.2, frameY + 2.2, picW - 4.4, picH - 4.4, false, false, false, tuneOf(it, i));
          c.restore();
        }
      } else {
        c.save();
        c.strokeStyle = hexToRgba(gold, isHero ? 0.6 : 0.4);
        c.lineWidth = 0.5;
        c.setLineDash([2.5, 2.5]);
        drawBox(c, frameX, frameY, picW, picH, 4.5);
        c.stroke();
        c.setLineDash([]);
        drawLine(c, isHero ? '히어로 이미지' : '제품 이미지', slot.cx, frameY + picH / 2 + 1.8, isHero ? 5.6 : 4.6, 500, picW - 6, isDarkStage ? '#cbd5e1' : '#64748b');
        c.restore();
      }

      // 3) 하단 뮤지엄 명판 (Plaque) — 히어로는 골드 상단 바 + 굵은 테두리
      const pillX = slot.x + (isHero ? 3.5 : 2.5);
      const pillW = slot.w - (isHero ? 7 : 5);
      const pillY = stageY + 3;
      const pillH = 39.5;
      c.save();
      c.fillStyle = isDarkStage
        ? isHero
          ? 'rgba(10, 18, 42, 0.86)'
          : 'rgba(10, 18, 42, 0.68)'
        : isHero
          ? 'rgba(255, 255, 255, 0.96)'
          : 'rgba(255, 255, 255, 0.86)';
      drawBox(c, pillX, pillY, pillW, pillH, 4);
      c.fill();
      c.strokeStyle = hexToRgba(gold, isHero ? (isDarkStage ? 0.82 : 0.92) : (isDarkStage ? 0.42 : 0.55));
      c.lineWidth = isHero ? 0.85 : 0.45;
      c.stroke();
      if (isHero) {
        c.fillStyle = gold;
        c.fillRect(pillX + 1.8, pillY, pillW - 3.6, 1.4);
      }
      c.restore();

      const maxK =
        i === 0
          ? n === 1
            ? 1.12
            : n === 2
              ? 1.05
              : n === 3
                ? 0.96
                : 0.86
          : i === 1
            ? n === 2
              ? 0.90
              : n === 3
                ? 0.82
                : 0.74
            : i === 2
              ? n === 3
                ? 0.74
                : 0.68
              : 0.64;
      drawItemTextsFit(
        c,
        it,
        slot.cx,
        pillY + (isHero ? 3.5 : 2.5),
        pillH - 5.5,
        pillW - 5,
        maxK,
        isSubPkg,
        'center',
        isDarkStage,
        themeId
      );
    });
    return;
  }

  if (layoutMode === 'hero' && n >= 2) {
    if (n === 5) {
      // 5개 히어로 강조: 좌측 1번 풀높이(118×144) + 우측 2×2 격자(4칸)
      const heroW = 118;
      const h0 = items[0];
      drawProductCardShell(c, X, top, heroW, H, themeId, gold, true, autoCutout);
      drawBadgePill(c, '★ MAIN 추천', X + 4, top + 3.5, 34, 7.4, heroBg, heroFg);
      if (h0.sub) drawBadgePill(c, '구독', X + heroW - 21, top + 3.5, 17, 7.4, subBadgeBg, '#fff');
      const h0TextH = 38;
      drawPicture(c, images[0], X + 5, top + 12.5, heroW - 10, H - h0TextH - 16, autoCutout, autoCutout, false, tuneOf(h0, 0));
      drawItemTextsFit(c, h0, X + heroW / 2, top + H - h0TextH - 2, h0TextH, heroW - 10, 1.0, isSubPkg, 'center', darkCard, themeId);

      const subX = X + heroW + G; // 138
      const subW = W - heroW - G; // 143
      const cw = (subW - G) / 2; // 69.5
      const ch = (H - G) / 2; // 70
      [1, 2, 3, 4].forEach((idx, k) => {
        const col = k % 2;
        const row = Math.floor(k / 2);
        const cx = subX + col * (cw + G);
        const cy = top + row * (ch + G);
        const it = items[idx];
        drawProductCardShell(c, cx, cy, cw, ch, themeId, gold, false, autoCutout);
        const topPad = it.sub ? 10.5 : 3.5;
        if (it.sub) drawBadgePill(c, '구독', cx + 3, cy + 2.8, 14.5, 5.8, subBadgeBg, '#fff');
        const tH = 26.5;
        drawPicture(c, images[idx], cx + 3.5, cy + topPad, cw - 7, ch - tH - topPad - 2.5, autoCutout, autoCutout, false, tuneOf(it, idx));
        drawItemTextsFit(c, it, cx + cw / 2, cy + ch - tH - 1.5, tH, cw - 6, 0.58, isSubPkg, 'center', darkCard, themeId);
      });
      return;
    }

    const heroW = n === 2 ? 162 : 148;
    const subX = X + heroW + G;
    const subW = W - heroW - G;
    const subCount = n - 1;
    const subH = (H - (subCount - 1) * G) / subCount;

    const h0 = items[0];
    drawProductCardShell(c, X, top, heroW, H, themeId, gold, true, autoCutout);
    drawBadgePill(c, '★ MAIN 추천', X + 4, top + 3.5, 34, 7.6, heroBg, heroFg);
    if (h0.sub) drawBadgePill(c, '구독', X + heroW - 21, top + 3.5, 17, 7.6, subBadgeBg, '#fff');
    const h0TextH = 38;
    drawPicture(c, images[0], X + 6, top + 12.5, heroW - 12, H - h0TextH - 16, autoCutout, autoCutout, false, tuneOf(h0, 0));
    drawItemTextsFit(c, h0, X + heroW / 2, top + H - h0TextH - 2, h0TextH, heroW - 12, 1.08, isSubPkg, 'center', darkCard, themeId);

    items.slice(1, n).forEach((it, idx) => {
      const i = idx + 1;
      const sy = top + idx * (subH + G);
      drawProductCardShell(c, subX, sy, subW, subH, themeId, gold, false, autoCutout);
      if (subCount === 1) {
        const topPad = it.sub ? 12.5 : 5;
        if (it.sub) drawBadgePill(c, '구독', subX + 4, sy + 3.5, 17, 7.2, subBadgeBg, '#fff');
        const tH = 35;
        drawPicture(c, images[i], subX + 5, sy + topPad, subW - 10, subH - tH - topPad - 3, autoCutout, autoCutout, false, tuneOf(it, i));
        drawItemTextsFit(c, it, subX + subW / 2, sy + subH - tH - 2, tH, subW - 10, 0.94, isSubPkg, 'center', darkCard, themeId);
      } else {
        const picW = subW * 0.42;
        drawPicture(c, images[i], subX + 4, sy + 4, picW - 4, subH - 8, autoCutout, autoCutout, false, tuneOf(it, i));
        const txtX = subX + picW + 2;
        const txtW = subW - picW - 6;
        const maxK = subCount === 2 ? 0.8 : 0.66;
        if (it.sub) {
          const bH = subCount === 2 ? 6.8 : 5.8;
          drawBadgePill(c, '구독', txtX + txtW / 2 - 7.5, sy + 3.5, 15, bH, subBadgeBg, '#fff');
          const tTop = sy + 3.5 + bH + 1.5;
          drawItemTextsFit(c, it, txtX + txtW / 2, tTop, subH - (tTop - sy) - 2.5, txtW, maxK, isSubPkg, 'center', darkCard, themeId);
        } else {
          drawItemTextsFit(c, it, txtX + txtW / 2, sy + 3, subH - 6, txtW, maxK, isSubPkg, 'center', darkCard, themeId);
        }
      }
    });
    return;
  }

  // 기본 균등 카드 (grid) — 5개는 상단 2대형 + 하단 3컴팩트 피라미드
  if (n === 5) {
    const topH = 72;
    const botH = H - topH - G; // 68
    const topW = (W - G) / 2; // 130.5
    [0, 1].forEach((idx) => {
      const x = X + idx * (topW + G);
      const y = top;
      const it = items[idx];
      drawProductCardShell(c, x, y, topW, topH, themeId, gold, idx === 0, autoCutout);
      drawPicture(c, images[idx], x + 4, y + 4, topW * 0.4, topH - 8, autoCutout, autoCutout, false, tuneOf(it, idx));
      const txtX = x + topW * 0.43;
      const txtW = topW * 0.54;
      if (it.sub) {
        drawBadgePill(c, '구독', txtX + txtW / 2 - 8, y + 4, 16, 6.4, subBadgeBg, '#fff');
        drawItemTextsFit(c, it, txtX + txtW / 2, y + 12, topH - 14.5, txtW, 0.82, isSubPkg, 'center', darkCard, themeId);
      } else {
        drawItemTextsFit(c, it, txtX + txtW / 2, y + 4, topH - 8, txtW, 0.88, isSubPkg, 'center', darkCard, themeId);
      }
    });

    const botY = top + topH + G;
    const botW = (W - G * 2) / 3; // 85.67
    [2, 3, 4].forEach((idx, col) => {
      const x = X + col * (botW + G);
      const it = items[idx];
      drawProductCardShell(c, x, botY, botW, botH, themeId, gold, false, autoCutout);
      const topPad = it.sub ? 10.5 : 3.5;
      if (it.sub) drawBadgePill(c, '구독', x + 3, botY + 2.8, 14.5, 5.8, subBadgeBg, '#fff');
      const tH = 26.5;
      drawPicture(c, images[idx], x + 4, botY + topPad, botW - 8, botH - tH - topPad - 2.5, autoCutout, autoCutout, false, tuneOf(it, idx));
      drawItemTextsFit(c, it, x + botW / 2, botY + botH - tH - 1.5, tH, botW - 6, 0.64, isSubPkg, 'center', darkCard, themeId);
    });
    return;
  }

  const cols = n === 4 ? 2 : n;
  const rows = n === 4 ? 2 : 1;
  items.slice(0, n).forEach((it, i) => {
    const w = (W - (cols - 1) * G) / cols;
    const h = (H - (rows - 1) * G) / rows;
    const x = X + (i % cols) * (w + G);
    const y = top + Math.floor(i / cols) * (h + G);
    const isMainBadge = (layoutMode === 'hero' || layoutMode === 'collage') && i === 0;
    if (layoutMode === 'collage' && n === 1) {
      c.save();
      c.shadowColor =
        themeId === 'luxury' || themeId === 'minimal' || themeId === 'ssf_7th'
          ? 'rgba(15,23,42,0.18)'
          : 'rgba(0,0,0,0.34)';
      c.shadowBlur = 7;
      c.shadowOffsetY = 2.5;
      drawProductCardShell(c, x, y, w, h, themeId, gold, true, autoCutout);
      c.restore();
    } else {
      drawProductCardShell(c, x, y, w, h, themeId, gold, isMainBadge, autoCutout);
    }

    if (n === 4) {
      drawPicture(c, images[i], x + 4, y + 4, w * 0.38, h - 8, autoCutout, autoCutout, false, tuneOf(it, i));
      const txtX = x + w * 0.41;
      const txtW = w * 0.56;
      if (it.sub) {
        drawBadgePill(c, '구독', txtX + txtW / 2 - 8, y + 4, 16, 6.6, subBadgeBg, '#fff');
        drawItemTextsFit(c, it, txtX + txtW / 2, y + 12.5, h - 15, txtW, 0.86, isSubPkg, 'center', darkCard, themeId);
      } else {
        drawItemTextsFit(c, it, txtX + txtW / 2, y + 4, h - 8, txtW, 0.92, isSubPkg, 'center', darkCard, themeId);
      }
    } else {
      const hasTopBadge = isMainBadge || it.sub;
      const topPad = hasTopBadge ? 12.5 : 5;
      if (isMainBadge) {
        drawBadgePill(c, layoutMode === 'collage' ? '★ FOCUS' : '★ MAIN 추천', x + 4, y + 3.5, layoutMode === 'collage' ? 29 : 34, 7.6, heroBg, heroFg);
      }
      if (it.sub) {
        drawBadgePill(c, '구독', isMainBadge ? x + w - 21 : x + 4, y + 3.5, 17, 7.6, subBadgeBg, '#fff');
      }
      const tH = n === 1 ? 40 : n === 2 ? 36 : 33;
      const maxK = n === 1 ? 1.18 : n === 2 ? 1.0 : 0.82;
      drawPicture(c, images[i], x + 5, y + topPad, w - 10, h - tH - topPad - 3, autoCutout, autoCutout, false, tuneOf(it, i));
      drawItemTextsFit(c, it, x + w / 2, y + h - tH - 2, tH, w - 10, maxK, isSubPkg, 'center', darkCard, themeId);
    }
  });
}

function drawPanel(c, x, w, p, gold, themeId = 'classic') {
  const y = 241;
  const h = 100;
  const cx = x + w / 2;

  const isLuxury = themeId === 'luxury';
  const isMinimal = themeId === 'minimal';
  const isSsf7 = themeId === 'ssf_7th';
  const isWedding = themeId === 'wedding_editorial';
  const isTech = themeId === 'tech';
  const isSale = themeId === 'sale';

  const g = c.createLinearGradient(x, y, x + w, y + h);
  if (isSsf7) {
    g.addColorStop(0, '#0d253d');
    g.addColorStop(0.55, '#163e57');
    g.addColorStop(1, '#1b4d5a');
  } else if (isLuxury) {
    g.addColorStop(0, '#191c28');
    g.addColorStop(0.55, '#222738');
    g.addColorStop(1, '#141722');
  } else if (isMinimal) {
    g.addColorStop(0, '#0f172a');
    g.addColorStop(0.55, '#1e293b');
    g.addColorStop(1, '#0b1220');
  } else if (isWedding) {
    g.addColorStop(0, '#fff9f8');
    g.addColorStop(0.55, '#fbe8e6');
    g.addColorStop(1, '#f2d0cc');
  } else if (isTech) {
    g.addColorStop(0, '#0c1a3a');
    g.addColorStop(0.55, '#132854');
    g.addColorStop(1, '#09142e');
  } else if (isSale) {
    g.addColorStop(0, '#fffbeb');
    g.addColorStop(0.55, '#fef08a');
    g.addColorStop(1, '#facc15');
  } else {
    g.addColorStop(0, '#fffdf6');
    g.addColorStop(0.55, '#fff4d4');
    g.addColorStop(1, '#f1dba0');
  }

  c.fillStyle = g;
  drawBox(c, x, y, w, h, 5);
  c.fill();
  c.strokeStyle = isSsf7
    ? makeThemeGradient(c, x, y, x + w, y + h, ['#3e75a2', '#66ad7b', '#b3d467'])
    : isSale
      ? '#b91c1c'
      : isTech
        ? '#38bdf8'
        : isMinimal
          ? '#1428a0'
          : isWedding
            ? '#e8b3ad'
            : isLuxury
              ? '#cbb07c'
              : gold;
  c.lineWidth = isSale ? 1.5 : isSsf7 ? 1.25 : 1.1;
  c.stroke();
  c.strokeStyle = isSsf7
    ? 'rgba(179,212,103,0.34)'
    : isLuxury || isMinimal
      ? 'rgba(203,176,124,0.32)'
      : isTech
        ? 'rgba(56,189,248,0.28)'
        : 'rgba(255,255,255,0.6)';
  c.lineWidth = 0.45;
  drawBox(c, x + 1.2, y + 1.2, w - 2.4, h - 2.4, 4);
  c.stroke();

  const isDarkPanel = isLuxury || isTech || isMinimal || isSsf7;
  const topColor = isSsf7 ? '#a7e3b7' : isLuxury ? '#cbb07c' : isMinimal ? '#93c5fd' : isWedding ? '#7a3d5a' : isTech ? '#94a3b8' : isSale ? '#7f1d1d' : '#4a5072';
  const labelColor = isSsf7 ? '#d9f99d' : isLuxury ? '#f0d9a8' : isMinimal ? '#e0e7ff' : isWedding ? '#4a1f3d' : isTech ? '#93c5fd' : isSale ? '#b91c1c' : '#10162f';
  const priceColor = isDarkPanel ? '#ffffff' : isWedding ? '#261124' : isSale ? '#111827' : '#0b1438';
  const kickerColor = isSsf7 ? '#d1fae5' : isDarkPanel ? '#cbd5e1' : isWedding ? '#6b2756' : isSale ? '#991b1b' : '#475569';
  const dividerColor = isSsf7 ? 'rgba(179,212,103,0.35)' : isLuxury ? 'rgba(203,176,124,0.34)' : isMinimal ? 'rgba(147,197,253,0.3)' : isTech ? 'rgba(56,189,248,0.32)' : isSale ? 'rgba(185,28,28,0.28)' : 'rgba(16,22,47,0.16)';
  const statCardBg = isSsf7 ? 'rgba(255,255,255,0.08)' : isDarkPanel ? 'rgba(255,255,255,0.07)' : isSale ? 'rgba(255,255,255,0.62)' : isWedding ? 'rgba(107,39,86,0.06)' : 'rgba(16,22,47,0.05)';
  const statCardBorder = isSsf7 ? 'rgba(179,212,103,0.42)' : isLuxury ? 'rgba(203,176,124,0.42)' : isMinimal ? 'rgba(96,165,250,0.42)' : isTech ? 'rgba(56,189,248,0.4)' : isSale ? 'rgba(185,28,28,0.34)' : isWedding ? 'rgba(107,39,86,0.24)' : 'rgba(16,22,47,0.16)';
  const subTopTextColor = isSsf7 ? '#bef264' : isLuxury ? '#f6e4bc' : isMinimal ? '#bfdbfe' : isTech ? '#7dd3fc' : '#b3261e';
  const statMainColor = isDarkPanel ? '#f8fafc' : isSale ? '#7f1d1d' : isWedding ? '#4a1f3d' : '#10162f';
  const statSubColor = isSsf7 ? '#e2f5ea' : isDarkPanel ? '#cbd5e1' : isSale ? '#92400e' : '#334155';
  const careColor = isSsf7 ? '#bef264' : isLuxury ? '#f0d9a8' : isMinimal ? '#bfdbfe' : isWedding ? '#6b2756' : isTech ? '#7dd3fc' : isSale ? '#991b1b' : '#1428a0';
  const careBg = isSsf7 ? 'rgba(102,173,123,0.16)' : isLuxury ? 'rgba(203,176,124,0.13)' : isMinimal ? 'rgba(59,130,246,0.16)' : isWedding ? 'rgba(107,39,86,0.09)' : isTech ? 'rgba(56,189,248,0.13)' : isSale ? 'rgba(185,28,28,0.1)' : 'rgba(20, 40, 160, 0.08)';
  const careBorder = isSsf7 ? 'rgba(179,212,103,0.42)' : isLuxury ? 'rgba(203,176,124,0.36)' : isMinimal ? 'rgba(96,165,250,0.38)' : isWedding ? 'rgba(107,39,86,0.26)' : isTech ? 'rgba(56,189,248,0.34)' : isSale ? 'rgba(185,28,28,0.28)' : 'rgba(20, 40, 160, 0.22)';
  const cashColor = isSsf7 ? '#fda4af' : isLuxury ? '#fca5a5' : isMinimal ? '#fda4af' : isTech ? '#f472b6' : '#c4161c';
  const condColor = isSsf7 ? '#cbd5e1' : isDarkPanel ? '#cbd5e1' : isWedding ? '#5b304c' : isSale ? '#451a03' : '#3c4263';
  const pillFill = isSsf7 && p.pillColor === '#1b2a6b' ? '#15803d' : isTech && p.pillColor === '#1b2a6b' ? '#0284c7' : isLuxury && p.pillColor === '#1b2a6b' ? '#b89352' : (p.pillColor || '#c4161c');

  const drawHeroPrice = (targetCx, targetY, maxW, baseSz) => {
    if (!p.price) return;
    const n = p.price.toLocaleString('ko-KR');
    const pre = p.prefix || '';
    let sz = baseSz;
    const measure = () => {
      setFont(c, sz, 900);
      const a = c.measureText(n).width;
      setFont(c, sz * 0.44, 900);
      return { a, b: pre ? c.measureText(pre).width + 2 : 0, u: c.measureText('원').width };
    };
    let v = measure();
    const need = v.a + v.b + v.u + 1.5;
    if (need > maxW) {
      sz *= maxW / need;
      v = measure();
    }
    let left = targetCx - (v.b + v.a + v.u + 1.5) / 2;
    c.textAlign = 'left';
    c.fillStyle = priceColor;
    if (pre) {
      setFont(c, sz * 0.44, 900);
      c.fillText(pre, left, targetY);
      left += v.b;
    }
    setFont(c, sz, 900);
    c.fillText(n, left, targetY);
    fontUnitDraw(c, sz, left + v.a + 1.5, targetY);
  };

  const titleText = p.headerTitle || p.label || '';
  const hasCare = Boolean(p.care);
  const hasCash = Boolean(p.cash);

  // ── 1) 와이드 단일 패널 (265 × 100mm): 2단 요약 보드 ──
  if (w > 200) {
    // 상단 헤더 바 (좌: 패키지명 / 우: 정상가 합계 취소선)
    drawLine(c, titleText, x + 11, y + 12.2, 8.2, 900, p.top ? w - 122 : w - 22, labelColor, 'left');
    if (p.top) {
      const topMax = 96;
      drawLine(c, p.top, x + w - 11, y + 12.2, 7.2, 700, topMax, topColor, 'right');
      if (p.struck) {
        setFont(c, 7.2, 700);
        const tw = Math.min(c.measureText(p.top).width, topMax);
        c.fillStyle = isDarkPanel ? '#f87171' : '#b3261e';
        c.fillRect(x + w - 11 - tw, y + 9.6, tw, 0.75);
      }
    }
    c.fillStyle = dividerColor;
    c.fillRect(x + 9, y + 17.5, w - 18, 0.45);

    // 중앙 메인 혜택가(좌) + 혜택 요약 박스(우)
    const hasStats = Boolean(p.badgeMain || p.statLine1 || p.statLine2);
    if (hasStats) {
      const heroCx = x + 85;
      drawLine(c, p.kicker || '', heroCx, y + 26.8, 5.8, 800, 144, kickerColor);
      drawHeroPrice(heroCx, y + (p.cardLine ? 53.5 : 56.0), 144, p.cardLine ? 23.0 : 25.5);
      if (p.cardLine) {
        drawLine(c, p.cardLine, heroCx, y + 65.8, 5.1, 800, 146, subTopTextColor);
      }

      // 우측 혜택 요약 카드
      const scX = x + 165;
      const scY = y + 22.5;
      const scW = w - 175; // 90mm
      const scH = 46;
      const scCx = scX + scW / 2;
      c.fillStyle = statCardBg;
      drawBox(c, scX, scY, scW, scH, 4.5);
      c.fill();
      c.strokeStyle = statCardBorder;
      c.lineWidth = 0.55;
      c.stroke();

      if (p.badgeMain) {
        c.fillStyle = pillFill;
        drawBox(c, scX + 7, scY + 5, scW - 14, 13.5, 6.75);
        c.fill();
        drawLine(c, p.badgeMain, scCx, scY + 14.3, 7.6, 900, scW - 20, '#ffffff');
      }
      if (p.statLine1 && p.statLine2) {
        drawLine(c, p.statLine1, scCx, scY + 29.5, 5.8, 900, scW - 10, statMainColor);
        drawLine(c, p.statLine2, scCx, scY + 39.2, 5.5, 700, scW - 10, statSubColor);
      } else if (p.statLine1) {
        drawLine(c, p.statLine1, scCx, scY + (p.badgeMain ? 34.5 : 26), 6.2, 900, scW - 10, statMainColor);
      } else if (p.statLine2) {
        drawLine(c, p.statLine2, scCx, scY + (p.badgeMain ? 34.5 : 26), 5.8, 800, scW - 10, statSubColor);
      }
    } else {
      drawLine(c, p.kicker || '', cx, y + 26.8, 6.0, 800, w - 24, kickerColor);
      drawHeroPrice(cx, y + (p.cardLine ? 53.8 : 56.5), w - 26, p.cardLine ? 24.5 : 27.0);
      if (p.cardLine) {
        drawLine(c, p.cardLine, cx, y + 66.0, 5.4, 800, w - 24, subTopTextColor);
      }
    }

    // 하단 케어/캐시백 통합 바 (1줄 깔끔 정렬)
    const stripParts = [p.care, p.cash].filter(Boolean);
    if (stripParts.length > 0) {
      c.fillStyle = careBg;
      drawBox(c, x + 9, y + 72.5, w - 18, 11.8, 5.9);
      c.fill();
      c.strokeStyle = careBorder;
      c.lineWidth = 0.45;
      c.stroke();
      const joined = stripParts.join('   |   ');
      drawLine(c, joined, cx, y + 80.7, stripParts.length > 1 ? 5.6 : 6.2, 900, w - 26, hasCare ? careColor : cashColor);
    }

    drawCentered(c, p.cond, cx, y + 94.5, w - 18, 4.3, 600, condColor, 1);
    return;
  }

  // ── 2) 혼합 구매 2분할 좁은 패널 (130.5 × 100mm) ──
  drawLine(c, titleText, cx, y + 11.2, 7.2, 900, w - 12, labelColor);
  c.fillStyle = dividerColor;
  c.fillRect(x + 8, y + 15.5, w - 16, 0.45);

  if (p.top) {
    (p.struck ? drawStrike : drawLine)(c, p.top, cx, y + 23.8, 6.2, 700, w - 12, topColor);
  }
  if (p.kicker) {
    drawLine(c, p.kicker, cx, y + (p.top ? 30.8 : 26), 5.0, 700, w - 12, kickerColor);
  }
  drawHeroPrice(cx, y + (p.cardLine ? 46.5 : 49), w - 14, 21.5);
  if (p.cardLine) {
    drawLine(c, p.cardLine, cx, y + 53.5, 4.6, 800, w - 10, subTopTextColor);
  }

  if (p.pillCompact || p.badgeMain) {
    const pillY = y + 57;
    const pillH = 12.2;
    c.fillStyle = pillFill;
    drawBox(c, x + 7, pillY, w - 14, pillH, pillH / 2);
    c.fill();
    drawLine(c, p.pillCompact || p.badgeMain, cx, pillY + pillH * 0.69, 6.3, 900, w - 20, '#fff');
  }

  const extraLine = p.statLine2 || (hasCash ? p.cash : '');
  if (hasCare && extraLine) {
    drawLine(c, extraLine, cx, y + 77, 4.9, 800, w - 12, statSubColor);
    drawLine(c, p.care, cx, y + 85.2, 4.5, 900, w - 12, careColor);
  } else if (hasCare) {
    c.fillStyle = careBg;
    drawBox(c, x + 7, y + 74, w - 14, 10.5, 5.25);
    c.fill();
    c.strokeStyle = careBorder;
    c.lineWidth = 0.45;
    c.stroke();
    drawLine(c, p.care, cx, y + 81.1, 4.7, 900, w - 18, careColor);
  } else if (extraLine) {
    drawLine(c, extraLine, cx, y + 80.5, 5.2, 800, w - 12, hasCash && !p.statLine2 ? cashColor : statSubColor);
  }

  drawCentered(c, p.cond, cx, y + 94.8, w - 10, 3.8, 600, condColor, 1);
}

function drawMixedPanel(c, x, w, p, gold, themeId = 'classic') {
  const y = 241;
  const h = 100;
  const cx = x + w / 2;

  const isLuxury = themeId === 'luxury';
  const isMinimal = themeId === 'minimal';
  const isSsf7 = themeId === 'ssf_7th';
  const isWedding = themeId === 'wedding_editorial';
  const isTech = themeId === 'tech';
  const isSale = themeId === 'sale';

  const g = c.createLinearGradient(x, y, x + w, y + h);
  if (isSsf7) {
    g.addColorStop(0, '#0d253d');
    g.addColorStop(0.55, '#163e57');
    g.addColorStop(1, '#1b4d5a');
  } else if (isLuxury) {
    g.addColorStop(0, '#191c28');
    g.addColorStop(0.55, '#222738');
    g.addColorStop(1, '#141722');
  } else if (isMinimal) {
    g.addColorStop(0, '#0f172a');
    g.addColorStop(0.55, '#1e293b');
    g.addColorStop(1, '#0b1220');
  } else if (isWedding) {
    g.addColorStop(0, '#fff9f8');
    g.addColorStop(0.55, '#fbe8e6');
    g.addColorStop(1, '#f2d0cc');
  } else if (isTech) {
    g.addColorStop(0, '#0c1a3a');
    g.addColorStop(0.55, '#132854');
    g.addColorStop(1, '#09142e');
  } else if (isSale) {
    g.addColorStop(0, '#fffbeb');
    g.addColorStop(0.55, '#fef08a');
    g.addColorStop(1, '#facc15');
  } else {
    g.addColorStop(0, '#fffdf6');
    g.addColorStop(0.55, '#fff4d4');
    g.addColorStop(1, '#f1dba0');
  }

  c.fillStyle = g;
  drawBox(c, x, y, w, h, 5);
  c.fill();
  c.strokeStyle = isSsf7
    ? makeThemeGradient(c, x, y, x + w, y + h, ['#3e75a2', '#66ad7b', '#b3d467'])
    : isSale
      ? '#b91c1c'
      : isTech
        ? '#38bdf8'
        : isMinimal
          ? '#1428a0'
          : isWedding
            ? '#e8b3ad'
            : isLuxury
              ? '#cbb07c'
              : gold;
  c.lineWidth = isSale ? 1.5 : isSsf7 ? 1.25 : 1.1;
  c.stroke();
  c.strokeStyle = isSsf7
    ? 'rgba(179,212,103,0.34)'
    : isLuxury || isMinimal
      ? 'rgba(203,176,124,0.32)'
      : isTech
        ? 'rgba(56,189,248,0.28)'
        : 'rgba(255,255,255,0.6)';
  c.lineWidth = 0.45;
  drawBox(c, x + 1.2, y + 1.2, w - 2.4, h - 2.4, 4);
  c.stroke();

  const isDarkPanel = isLuxury || isTech || isMinimal || isSsf7;
  const topColor = isSsf7 ? '#a7e3b7' : isLuxury ? '#cbb07c' : isMinimal ? '#93c5fd' : isWedding ? '#7a3d5a' : isTech ? '#94a3b8' : isSale ? '#7f1d1d' : '#4a5072';
  const labelColor = isSsf7 ? '#d9f99d' : isLuxury ? '#f0d9a8' : isMinimal ? '#e0e7ff' : isWedding ? '#4a1f3d' : isTech ? '#93c5fd' : isSale ? '#b91c1c' : '#10162f';
  const priceColor = isDarkPanel ? '#ffffff' : isWedding ? '#261124' : isSale ? '#111827' : '#0b1438';
  const dividerColor = isSsf7 ? 'rgba(179,212,103,0.35)' : isLuxury ? 'rgba(203,176,124,0.34)' : isMinimal ? 'rgba(147,197,253,0.3)' : isTech ? 'rgba(56,189,248,0.32)' : isSale ? 'rgba(185,28,28,0.28)' : 'rgba(16,22,47,0.16)';
  const statCardBg = isSsf7 ? 'rgba(255,255,255,0.08)' : isDarkPanel ? 'rgba(255,255,255,0.07)' : isSale ? 'rgba(255,255,255,0.62)' : isWedding ? 'rgba(107,39,86,0.06)' : 'rgba(16,22,47,0.05)';
  const statCardBorder = isSsf7 ? 'rgba(179,212,103,0.42)' : isLuxury ? 'rgba(203,176,124,0.42)' : isMinimal ? 'rgba(96,165,250,0.42)' : isTech ? 'rgba(56,189,248,0.4)' : isSale ? 'rgba(185,28,28,0.34)' : isWedding ? 'rgba(107,39,86,0.24)' : 'rgba(16,22,47,0.16)';
  const subTopTextColor = isSsf7 ? '#bef264' : isLuxury ? '#f6e4bc' : isMinimal ? '#bfdbfe' : isTech ? '#7dd3fc' : '#b3261e';
  const statSubColor = isSsf7 ? '#e2f5ea' : isDarkPanel ? '#cbd5e1' : isSale ? '#92400e' : '#334155';
  const careColor = isSsf7 ? '#bef264' : isLuxury ? '#f0d9a8' : isMinimal ? '#bfdbfe' : isWedding ? '#6b2756' : isTech ? '#7dd3fc' : isSale ? '#991b1b' : '#1428a0';
  const careBg = isSsf7 ? 'rgba(102,173,123,0.16)' : isLuxury ? 'rgba(203,176,124,0.13)' : isMinimal ? 'rgba(59,130,246,0.16)' : isWedding ? 'rgba(107,39,86,0.09)' : isTech ? 'rgba(56,189,248,0.13)' : isSale ? 'rgba(185,28,28,0.1)' : 'rgba(20, 40, 160, 0.08)';
  const careBorder = isSsf7 ? 'rgba(179,212,103,0.42)' : isLuxury ? 'rgba(203,176,124,0.36)' : isMinimal ? 'rgba(96,165,250,0.38)' : isWedding ? 'rgba(107,39,86,0.26)' : isTech ? 'rgba(56,189,248,0.34)' : isSale ? 'rgba(185,28,28,0.28)' : 'rgba(20, 40, 160, 0.22)';
  const cashColor = isSsf7 ? '#fda4af' : isLuxury ? '#fca5a5' : isMinimal ? '#fda4af' : isTech ? '#f472b6' : '#c4161c';
  const condColor = isSsf7 ? '#cbd5e1' : isDarkPanel ? '#cbd5e1' : isWedding ? '#5b304c' : isSale ? '#451a03' : '#3c4263';
  const pillFill = isSsf7 && p.benefitPillColor === '#1b2a6b' ? '#15803d' : isTech && p.benefitPillColor === '#1b2a6b' ? '#0284c7' : isLuxury && p.benefitPillColor === '#1b2a6b' ? '#b89352' : (p.benefitPillColor || '#c4161c');

  const heroBg = isDarkPanel
    ? 'rgba(255,255,255,0.10)'
    : isSale
      ? 'rgba(255,255,255,0.82)'
      : isWedding
        ? 'rgba(255,255,255,0.75)'
        : 'rgba(255,255,255,0.72)';
  const heroBorder = isSsf7
    ? '#84cc16'
    : isLuxury
      ? '#e3c27a'
      : isMinimal
        ? '#60a5fa'
        : isTech
          ? '#38bdf8'
          : isSale
            ? '#b91c1c'
            : isWedding
              ? '#9d174d'
              : '#c4161c';
  const heroBadgeBg = isSsf7 ? '#65a30d' : isLuxury ? '#e3c27a' : isMinimal ? '#2563eb' : isTech ? '#38bdf8' : '#c4161c';
  const heroBadgeFg = isSsf7 || isLuxury || isTech ? '#0b1438' : '#ffffff';

  // Zone 1 — 상단 통합 헤더 (좌: 패키지명 / 우: 두 제품 정상가 합계)
  drawLine(c, p.headerTitle || '', x + 11, y + 12.2, 8.0, 900, p.top ? w - 134 : w - 22, labelColor, 'left');
  if (p.top) {
    const topMax = 104;
    drawLine(c, p.top, x + w - 11, y + 12.2, 7.6, 800, topMax, topColor, 'right');
    if (p.struck) {
      setFont(c, 7.6, 800);
      const tw = Math.min(c.measureText(p.top).width, topMax);
      c.fillStyle = isDarkPanel ? '#f87171' : '#b3261e';
      c.fillRect(x + w - 11 - tw, y + 9.5, tw, 0.75);
    }
  }
  c.fillStyle = dividerColor;
  c.fillRect(x + 9, y + 17.5, w - 18, 0.45);

  // Zone 2 — 중앙 2컬럼 본문 (좌: 총 혜택 + 월 이용료(목표실적) / 우: 캐시백 반영 최종 혜택가 HERO)
  const lx = x + 9;
  const lw = 120;
  const lcx = lx + lw / 2;

  // 좌측 상단 서브카드: 총 혜택 정리
  c.fillStyle = statCardBg;
  drawBox(c, lx, y + 21, lw, 24.5, 4);
  c.fill();
  c.strokeStyle = statCardBorder;
  c.lineWidth = 0.55;
  c.stroke();

  c.fillStyle = pillFill;
  drawBox(c, lx + 5, y + 25, lw - 10, 10.5, 5.25);
  c.fill();
  drawLine(c, p.benefitPill || '', lcx, y + 32.5, 6.8, 900, lw - 16, '#ffffff');
  if (p.benefitBreakdown) {
    drawLine(c, p.benefitBreakdown, lcx, y + 42.3, 4.8, 700, lw - 8, statSubColor);
  }

  // 좌측 하단 서브카드: 월 이용료 (목표실적)
  c.fillStyle = careBg;
  drawBox(c, lx, y + 48, lw, 24, 4);
  c.fill();
  c.strokeStyle = careBorder;
  c.lineWidth = 0.55;
  c.stroke();

  drawLine(c, p.monthlyMain || '', lcx, y + 58.5, 6.9, 900, lw - 8, labelColor);
  if (p.monthlySub) {
    drawLine(c, p.monthlySub, lcx, y + 67.8, 4.6, 700, lw - 8, p.hasCard ? subTopTextColor : statSubColor);
  }

  // 우측 HERO 카드: 캐시백 반영 최종 혜택가
  const rx = x + 133;
  const rw = w - 142;
  const rcx = rx + rw / 2;
  c.fillStyle = heroBg;
  drawBox(c, rx, y + 21, rw, 51, 4.5);
  c.fill();
  c.strokeStyle = heroBorder;
  c.lineWidth = 0.95;
  c.stroke();

  c.fillStyle = heroBadgeBg;
  drawBox(c, rx + 12, y + 23.5, rw - 24, 8.6, 4.3);
  c.fill();
  drawLine(c, p.heroKicker || '통합 최종 혜택가', rcx, y + 29.6, 5.4, 900, rw - 30, heroBadgeFg);

  if (p.heroPrice > 0) {
    const n = p.heroPrice.toLocaleString('ko-KR');
    let sz = 20.0;
    const maxW = rw - 8;
    const measure = () => {
      setFont(c, sz, 900);
      const a = c.measureText(n).width;
      setFont(c, sz * 0.44, 900);
      return { a, u: c.measureText('원').width };
    };
    let v = measure();
    const need = v.a + v.u + 1.5;
    if (need > maxW) {
      sz *= maxW / need;
      v = measure();
    }
    const left = rcx - (v.a + v.u + 1.5) / 2;
    c.textAlign = 'left';
    c.fillStyle = priceColor;
    setFont(c, sz, 900);
    c.fillText(n, left, y + 51.8);
    fontUnitDraw(c, sz, left + v.a + 1.5, y + 51.8);
  } else {
    drawLine(c, '금액 입력 필요', rcx, y + 50.5, 9.0, 800, rw - 10, statSubColor);
  }

  if (p.heroSub1) {
    drawLine(c, p.heroSub1, rcx, y + 61.6, 4.6, 800, rw - 8, cashColor);
  }
  if (p.heroSub2) {
    drawLine(c, p.heroSub2, rcx, y + 68.4, 4.2, 600, rw - 8, statSubColor);
  }

  // Zone 3 — 하단 케어/캐시백 바 + 적용 조건
  const stripParts = [p.care, p.cashStrip].filter(Boolean);
  if (stripParts.length > 0) {
    c.fillStyle = careBg;
    drawBox(c, x + 9, y + 75, w - 18, 11.2, 5.6);
    c.fill();
    c.strokeStyle = careBorder;
    c.lineWidth = 0.45;
    c.stroke();
    drawLine(
      c,
      stripParts.join('   |   '),
      cx,
      y + 82.7,
      5.5,
      900,
      w - 26,
      p.care ? careColor : cashColor
    );
  }
  drawCentered(c, p.cond, cx, y + 94.5, w - 18, 4.3, 600, condColor, 1);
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

  const genRawSum = gen.reduce((a, i) => a + num(i.was) * q(i), 0);
  const genAllWasEntered = gen.length > 0 && gen.every((i) => num(i.was) > 0);
  const sum = gen.every((i) => num(i.was)) ? genRawSum : 0;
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
    genRawSum,
    genAllWasEntered,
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

function extractTargetSpendLabel(subCardTarget, subCond, cardMonthly) {
  const direct = String(subCardTarget || '').trim();
  if (direct) return direct;
  const cond = String(subCond || '').trim();
  if (cond) {
    const m = cond.match(/월\s*[0-9,]+\s*만\s*원(?:\s*(?:이상|실적|사용\s*시|충족\s*시))?/);
    if (m) return m[0].replace(/\s+/g, ' ').trim();
    if (cond.length <= 16) return cond;
  }
  return cardMonthly > 0 ? '제휴카드 실적 시' : '';
}

function calcBenefitSummary(t, { pkgCash = '', subCash = '', mixPriceMode = 'separate' } = {}) {
  const genCashNum = t.gen ? num(pkgCash) : 0;
  const subCashNum = t.subs ? num(subCash) : 0;
  const totalCash = genCashNum + subCashNum;
  const isMix = Boolean(t.gen && t.subs);

  // 일반구매 단일
  const genFinal = t.pkg > 0 ? Math.max(0, t.pkg - genCashNum) : 0;
  const genTotalSave = t.sum > 0 && genFinal > 0 && t.sum > genFinal ? t.sum - genFinal : t.save;
  const genTotalPct = t.sum > 0 && genTotalSave > 0 ? Math.floor((genTotalSave / t.sum) * 100) : 0;

  // 구독 단일
  const subFinalAll = t.displayAll > 0 ? Math.max(0, t.displayAll - subCashNum) : 0;
  const subTotalSave =
    t.subSum > 0 && subFinalAll > 0 && t.subSum > subFinalAll ? t.subSum - subFinalAll : t.subSaveFinal;
  const subTotalPct = t.subSum > 0 && subTotalSave > 0 ? Math.floor((subTotalSave / t.subSum) * 100) : 0;

  // 혼합구매 (일반 + 구독 통합)
  const combinedMsrp = (t.genRawSum || t.sum) + t.subSum;
  const allMsrpEntered = Boolean(t.genAllWasEntered && t.subAllWasEntered);
  const combinedBeforeCash =
    mixPriceMode === 'combined'
      ? t.pkg
      : t.pkg > 0 || t.displayAll > 0
        ? t.pkg + t.displayAll
        : 0;
  const combinedFinal = combinedBeforeCash > 0 ? Math.max(0, combinedBeforeCash - totalCash) : 0;
  const combinedDirectSave =
    allMsrpEntered && combinedMsrp > 0 && combinedBeforeCash > 0 && combinedMsrp > combinedBeforeCash
      ? combinedMsrp - combinedBeforeCash
      : 0;
  const combinedTotalSave =
    allMsrpEntered && combinedMsrp > 0 && combinedFinal > 0 && combinedMsrp > combinedFinal
      ? combinedMsrp - combinedFinal
      : 0;
  const combinedTotalPct =
    combinedMsrp > 0 && combinedTotalSave > 0 ? Math.floor((combinedTotalSave / combinedMsrp) * 100) : 0;

  return {
    isMix,
    genCashNum,
    subCashNum,
    totalCash,
    genFinal,
    genTotalSave,
    genTotalPct,
    subFinalAll,
    subTotalSave,
    subTotalPct,
    combinedMsrp,
    allMsrpEntered,
    combinedBeforeCash,
    combinedFinal,
    combinedDirectSave,
    combinedTotalSave,
    combinedTotalPct
  };
}

function cutoutInnerHolesOnTransparent(d, origD, dw, dh) {
  const total = dw * dh;
  const visited = new Uint8Array(total);
  for (let p = 0; p < total; p += 1) {
    if (origD[p * 4 + 3] < 40) visited[p] = 1;
  }

  const lumAt = (idx) => 0.299 * origD[idx] + 0.587 * origD[idx + 1] + 0.114 * origD[idx + 2];
  const satAt = (idx) => {
    const r = origD[idx];
    const g = origD[idx + 1];
    const b = origD[idx + 2];
    return Math.max(r, g, b) - Math.min(r, g, b);
  };

  const holeChecked = new Uint8Array(total);
  const hQueue = new Int32Array(total);
  const minHolePixels = Math.max(20, Math.round(total * 0.00035));
  const maxHolePixels = total * 0.25;
  let removedHoles = 0;

  for (let y = 0; y < dh; y += 1) {
    for (let x = 0; x < dw; x += 1) {
      const p = y * dw + x;
      if (visited[p] || holeChecked[p]) continue;
      const pIdx = p * 4;
      if (lumAt(pIdx) < 222 || satAt(pIdx) > 28) continue;

      let hHead = 0;
      let hTail = 0;
      holeChecked[p] = 1;
      hQueue[hTail++] = p;
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let touchesTransparent = false;
      let perim = 0;
      let brightCoreCount = 0;

      while (hHead < hTail) {
        const cp = hQueue[hHead++];
        const cx = cp % dw;
        const cy = (cp - cx) / dw;
        const cIdx = cp * 4;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        if (lumAt(cIdx) >= 232 && satAt(cIdx) <= 24) brightCoreCount += 1;

        let isEdge = false;
        const nbs = [
          cx > 0 ? cp - 1 : -1,
          cx < dw - 1 ? cp + 1 : -1,
          cy > 0 ? cp - dw : -1,
          cy < dh - 1 ? cp + dw : -1
        ];
        for (let k = 0; k < 4; k += 1) {
          const np = nbs[k];
          if (np < 0 || origD[np * 4 + 3] < 40) {
            touchesTransparent = true;
            isEdge = true;
            continue;
          }
          const nIdx = np * 4;
          if (lumAt(nIdx) >= 216 && satAt(nIdx) <= 32) {
            if (!holeChecked[np]) {
              holeChecked[np] = 1;
              hQueue[hTail++] = np;
            }
          } else {
            isEdge = true;
          }
        }
        if (isEdge) perim += 1;
      }

      if (touchesTransparent) continue;
      if (hTail < minHolePixels || hTail > maxHolePixels) continue;
      if (brightCoreCount < Math.max(6, Math.round(hTail * 0.35))) continue;

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      const solidity = hTail / Math.max(1, bw * bh);
      const interior = hTail - perim;

      // ㅁ/ㅇ/ㅍ 등 닫힌 글자 속 구멍만 제거하고, 클로버 속 '주'·'년' 같은 얇고 가지가 많은 흰 글씨는 보호
      if (solidity < 0.60) continue;
      if (interior < 3 && !(solidity >= 0.85 && Math.min(bw, bh) >= 2)) continue;

      removedHoles += 1;
      for (let i = 0; i < hTail; i += 1) {
        const cp = hQueue[i];
        visited[cp] = 1;
        d[cp * 4 + 3] = 0;
      }

      // 1px 8방향 안티앨리어싱 페더링
      for (let i = 0; i < hTail; i += 1) {
        const cp = hQueue[i];
        const cx = cp % dw;
        const cy = (cp - cx) / dw;
        for (let dy = -1; dy <= 1; dy += 1) {
          const ny = cy + dy;
          if (ny < 0 || ny >= dh) continue;
          for (let dx = -1; dx <= 1; dx += 1) {
            if (dx === 0 && dy === 0) continue;
            const nx = cx + dx;
            if (nx < 0 || nx >= dw) continue;
            const np = ny * dw + nx;
            if (visited[np] || d[np * 4 + 3] <= 0) continue;
            const nIdx = np * 4;
            const nLum = lumAt(nIdx);
            const nSat = satAt(nIdx);
            if (nLum >= 185 && nSat <= 46) {
              const f = Math.min(1, Math.max(0, (245 - nLum) / 60));
              d[nIdx + 3] = Math.min(d[nIdx + 3], Math.round(origD[nIdx + 3] * f));
            }
          }
        }
      }
    }
  }

  if (removedHoles === 0) {
    return { applied: false, opaqueCount: 0, minX: 0, minY: 0, maxX: 0, maxY: 0, holesRemoved: 0 };
  }

  let opaqueCount = 0;
  let minX = dw;
  let minY = dh;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < dh; y += 1) {
    for (let x = 0; x < dw; x += 1) {
      if (d[(y * dw + x) * 4 + 3] > 30) {
        opaqueCount += 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return { applied: true, opaqueCount, minX, minY, maxX, maxY, holesRemoved: removedHoles };
}

function cutoutLogoImageData(d, dw, dh) {
  const origD = new Uint8ClampedArray(d);
  const distRgb = (r1, g1, b1, r2, g2, b2) => {
    const dr = r1 - r2;
    const dg = g1 - g2;
    const db = b1 - b2;
    return Math.sqrt(dr * dr + dg * dg + db * db);
  };

  // 4면 테두리 샘플링으로 배경색 중앙값(median RGB) 추출
  const samples = [];
  const stepX = Math.max(1, Math.floor(dw / 16));
  const stepY = Math.max(1, Math.floor(dh / 12));
  for (let x = 0; x < dw; x += stepX) {
    samples.push((0 * dw + x) * 4);
    samples.push(((dh - 1) * dw + x) * 4);
  }
  for (let y = 0; y < dh; y += stepY) {
    samples.push((y * dw + 0) * 4);
    samples.push((y * dw + (dw - 1)) * 4);
  }
  const rs = [];
  const gs = [];
  const bs = [];
  let transparentEdge = 0;
  for (const idx of samples) {
    if (origD[idx + 3] < 200) {
      transparentEdge += 1;
      continue;
    }
    rs.push(origD[idx]);
    gs.push(origD[idx + 1]);
    bs.push(origD[idx + 2]);
  }
  if (transparentEdge > samples.length * 0.4) {
    // 이미 외곽이 투명한 기존 로고 PNG: 내부에 남은 ㅇ·ㅁ·ㅍ 흰 구멍만 정밀 보정
    return cutoutInnerHolesOnTransparent(d, origD, dw, dh);
  }
  if (rs.length < 4) {
    return { applied: false, opaqueCount: 0, minX: 0, minY: 0, maxX: 0, maxY: 0 };
  }
  rs.sort((a, b) => a - b);
  gs.sort((a, b) => a - b);
  bs.sort((a, b) => a - b);
  const mid = Math.floor(rs.length / 2);
  const bgR = rs[mid];
  const bgG = gs[mid];
  const bgB = bs[mid];

  let uniformCount = 0;
  for (let i = 0; i < rs.length; i += 1) {
    if (distRgb(rs[i], gs[i], bs[i], bgR, bgG, bgB) <= 52) uniformCount += 1;
  }
  if (uniformCount / rs.length < 0.6) {
    return { applied: false, opaqueCount: 0, minX: 0, minY: 0, maxX: 0, maxY: 0 };
  }

  // Pass 1: 4면 BFS 플러드필로 외곽 연결 배경 제거 (+ 완만한 그라디언트 추적 및 안티앨리어싱 페더링)
  const visited = new Uint8Array(dw * dh);
  const queue = new Int32Array(dw * dh);
  let head = 0;
  let tail = 0;

  const seedOuter = (x, y) => {
    const p = y * dw + x;
    if (visited[p]) return;
    const idx = p * 4;
    const a = origD[idx + 3];
    const dist = distRgb(origD[idx], origD[idx + 1], origD[idx + 2], bgR, bgG, bgB);
    if (dist <= 56 || a < 40) {
      visited[p] = 1;
      if (dist <= 40 || a < 40) {
        d[idx + 3] = 0;
      } else if (dist <= 64) {
        d[idx + 3] = Math.round(a * ((dist - 40) / 24));
      }
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < dw; x += 1) {
    seedOuter(x, 0);
    seedOuter(x, dh - 1);
  }
  for (let y = 0; y < dh; y += 1) {
    seedOuter(0, y);
    seedOuter(dw - 1, y);
  }

  while (head < tail) {
    const p = queue[head++];
    const x = p % dw;
    const y = (p - x) / dw;
    const pIdx = p * 4;
    const pR = origD[pIdx];
    const pG = origD[pIdx + 1];
    const pB = origD[pIdx + 2];

    const expandOuter = (nx, ny) => {
      const np = ny * dw + nx;
      if (visited[np]) return;
      const nIdx = np * 4;
      const a = origD[nIdx + 3];
      const r = origD[nIdx];
      const g = origD[nIdx + 1];
      const b = origD[nIdx + 2];
      const distMed = distRgb(r, g, b, bgR, bgG, bgB);
      const distParent = distRgb(r, g, b, pR, pG, pB);
      const isSolidBg = distMed <= 48 || a < 40;
      const isGradBg = distMed <= 68 && distParent <= 18;
      if (isSolidBg || isGradBg) {
        visited[np] = 1;
        if (distMed <= 40 || a < 40 || (isGradBg && distParent <= 12)) {
          d[nIdx + 3] = 0;
        } else if (distMed <= 64) {
          d[nIdx + 3] = Math.round(a * ((distMed - 40) / 24));
        }
        queue[tail++] = np;
      } else if (distMed <= 64) {
        const faded = Math.round(a * ((distMed - 40) / 24));
        if (faded < d[nIdx + 3]) d[nIdx + 3] = faded;
      }
    };

    if (x > 0) expandOuter(x - 1, y);
    if (x < dw - 1) expandOuter(x + 1, y);
    if (y > 0) expandOuter(x, y - 1);
    if (y < dh - 1) expandOuter(x, y + 1);
  }

  // Pass 1 외곽 배경 픽셀 기반 행·열 로컬 배경색 참조표 (그라디언트 배경 내 ㅇ/ㅁ 속 구멍 정확 검출)
  const rowSumR = new Float64Array(dh);
  const rowSumG = new Float64Array(dh);
  const rowSumB = new Float64Array(dh);
  const rowCnt = new Int32Array(dh);
  const colSumR = new Float64Array(dw);
  const colSumG = new Float64Array(dw);
  const colSumB = new Float64Array(dw);
  const colCnt = new Int32Array(dw);

  for (let y = 0; y < dh; y += 1) {
    for (let x = 0; x < dw; x += 1) {
      const p = y * dw + x;
      if (visited[p] === 1 && d[p * 4 + 3] === 0 && origD[p * 4 + 3] >= 40) {
        const idx = p * 4;
        rowSumR[y] += origD[idx];
        rowSumG[y] += origD[idx + 1];
        rowSumB[y] += origD[idx + 2];
        rowCnt[y] += 1;
        colSumR[x] += origD[idx];
        colSumG[x] += origD[idx + 1];
        colSumB[x] += origD[idx + 2];
        colCnt[x] += 1;
      }
    }
  }

  const rowBgR = new Float32Array(dh);
  const rowBgG = new Float32Array(dh);
  const rowBgB = new Float32Array(dh);
  const hasRowBg = new Uint8Array(dh);
  for (let y = 0; y < dh; y += 1) {
    if (rowCnt[y] >= 2) {
      hasRowBg[y] = 1;
      rowBgR[y] = rowSumR[y] / rowCnt[y];
      rowBgG[y] = rowSumG[y] / rowCnt[y];
      rowBgB[y] = rowSumB[y] / rowCnt[y];
    }
  }

  const colBgR = new Float32Array(dw);
  const colBgG = new Float32Array(dw);
  const colBgB = new Float32Array(dw);
  const hasColBg = new Uint8Array(dw);
  for (let x = 0; x < dw; x += 1) {
    if (colCnt[x] >= 2) {
      hasColBg[x] = 1;
      colBgR[x] = colSumR[x] / colCnt[x];
      colBgG[x] = colSumG[x] / colCnt[x];
      colBgB[x] = colSumB[x] / colCnt[x];
    }
  }

  const holeDistAt = (x, y, idx) => {
    const r = origD[idx];
    const g = origD[idx + 1];
    const b = origD[idx + 2];
    const dMed = distRgb(r, g, b, bgR, bgG, bgB);
    const dRow = hasRowBg[y] ? distRgb(r, g, b, rowBgR[y], rowBgG[y], rowBgB[y]) : dMed;
    const dCol = hasColBg[x] ? distRgb(r, g, b, colBgR[x], colBgG[x], colBgB[x]) : dMed;
    return Math.min(dMed, dRow, dCol);
  };

  // Pass 2: 닫힌 내부 구멍(ㅇ, ㅁ, ㅂ, ㅎ, ㅍ, O, 0, A, B, D, P, R, 8 등) 배경 제거 + 1px 8방향 페더링
  const bgLum = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
  const bgSat = Math.max(bgR, bgG, bgB) - Math.min(bgR, bgG, bgB);
  const isWhiteBackdrop = bgLum >= 225 && bgSat <= 28;
  const holeChecked = new Uint8Array(dw * dh);
  const maxHolePixels = dw * dh * 0.35;
  const hQueue = new Int32Array(dw * dh);

  for (let y = 0; y < dh; y += 1) {
    for (let x = 0; x < dw; x += 1) {
      const p = y * dw + x;
      if (visited[p] || holeChecked[p] || origD[p * 4 + 3] < 40) continue;
      const startDist = holeDistAt(x, y, p * 4);
      if (startDist > 50) continue;

      let hHead = 0;
      let hTail = 0;
      holeChecked[p] = 1;
      hQueue[hTail++] = p;
      let minDist = startDist;
      let sumDist = startDist;
      let hMinX = x;
      let hMaxX = x;
      let hMinY = y;
      let hMaxY = y;

      while (hHead < hTail) {
        const cp = hQueue[hHead++];
        const cx = cp % dw;
        const cy = (cp - cx) / dw;
        if (cx < hMinX) hMinX = cx;
        if (cx > hMaxX) hMaxX = cx;
        if (cy < hMinY) hMinY = cy;
        if (cy > hMaxY) hMaxY = cy;
        const checkNeighbor = (nx, ny) => {
          const np = ny * dw + nx;
          if (visited[np] || holeChecked[np] || origD[np * 4 + 3] < 40) return;
          const nd = holeDistAt(nx, ny, np * 4);
          if (nd <= 54) {
            holeChecked[np] = 1;
            hQueue[hTail++] = np;
            if (nd < minDist) minDist = nd;
            sumDist += nd;
          }
        };
        if (cx > 0) checkNeighbor(cx - 1, cy);
        if (cx < dw - 1) checkNeighbor(cx + 1, cy);
        if (cy > 0) checkNeighbor(cx, cy - 1);
        if (cy < dh - 1) checkNeighbor(cx, cy + 1);
      }

      if (hTail <= maxHolePixels && minDist <= 42 && sumDist / hTail <= 48) {
        // 흰색 배경일 때 엠블럼 내부의 작은 흰색 글씨('주'·'년' 등 가지가 많고 solidity 낮은 형태)는 보호
        if (isWhiteBackdrop && hTail < dw * dh * 0.0018) {
          const hSolidity = hTail / Math.max(1, (hMaxX - hMinX + 1) * (hMaxY - hMinY + 1));
          if (hSolidity < 0.58) continue;
        }
        for (let i = 0; i < hTail; i += 1) {
          const cp = hQueue[i];
          visited[cp] = 1;
          d[cp * 4 + 3] = 0;
        }
        // 구멍 경계 1px 8방향 안티앨리어싱 페더링
        for (let i = 0; i < hTail; i += 1) {
          const cp = hQueue[i];
          const cx = cp % dw;
          const cy = (cp - cx) / dw;
          for (let dy = -1; dy <= 1; dy += 1) {
            const ny = cy + dy;
            if (ny < 0 || ny >= dh) continue;
            for (let dx = -1; dx <= 1; dx += 1) {
              if (dx === 0 && dy === 0) continue;
              const nx = cx + dx;
              if (nx < 0 || nx >= dw) continue;
              const np = ny * dw + nx;
              if (visited[np] || d[np * 4 + 3] <= 0) continue;
              const nd = holeDistAt(nx, ny, np * 4);
              if (nd <= 76) {
                const f = Math.min(1, Math.max(0, (nd - 34) / 42));
                d[np * 4 + 3] = Math.min(d[np * 4 + 3], Math.round(origD[np * 4 + 3] * f));
              }
            }
          }
        }
      }
    }
  }

  let opaqueCount = 0;
  let minX = dw;
  let minY = dh;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < dh; y += 1) {
    for (let x = 0; x < dw; x += 1) {
      const idx = (y * dw + x) * 4;
      if (d[idx + 3] > 30) {
        opaqueCount += 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  return { applied: true, opaqueCount, minX, minY, maxX, maxY };
}

function extractLogoFromImageWithStatus(img, logoBox, applyCutout = true) {
  const empty = { dataUrl: null, applied: false, holesRemoved: 0 };
  if (!img || !img.naturalWidth || !img.naturalHeight) return empty;
  if (!Array.isArray(logoBox) || logoBox.length !== 4) return empty;
  const [ymin, xmin, ymax, xmax] = logoBox.map((n) => Number(n));
  if (![ymin, xmin, ymax, xmax].every((n) => Number.isFinite(n))) return empty;
  if (ymax - ymin < 15 || xmax - xmin < 15) return empty;

  try {
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    const isFullFrame = ymin <= 0 && xmin <= 0 && ymax >= 1000 && xmax >= 1000;
    const padX = isFullFrame ? 0 : Math.max(2, Math.round(iw * 0.012));
    const padY = isFullFrame ? 0 : Math.max(2, Math.round(ih * 0.012));
    const sx = Math.max(0, Math.floor((xmin / 1000) * iw) - padX);
    const sy = Math.max(0, Math.floor((ymin / 1000) * ih) - padY);
    const ex = Math.min(iw, Math.ceil((xmax / 1000) * iw) + padX);
    const ey = Math.min(ih, Math.ceil((ymax / 1000) * ih) + padY);
    const sw = ex - sx;
    const sh = ey - sy;
    if (sw < 16 || sh < 12) return empty;

    const scale = Math.min(1, 900 / sw, 500 / sh);
    const dw = Math.max(1, Math.round(sw * scale));
    const dh = Math.max(1, Math.round(sh * scale));

    const origCv = document.createElement('canvas');
    origCv.width = dw;
    origCv.height = dh;
    const origCtx = origCv.getContext('2d');
    origCtx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);

    if (!applyCutout) {
      return { dataUrl: origCv.toDataURL('image/png'), applied: false, holesRemoved: 0 };
    }

    const workCv = document.createElement('canvas');
    workCv.width = dw;
    workCv.height = dh;
    const ctx = workCv.getContext('2d');
    ctx.drawImage(origCv, 0, 0);
    const imgData = ctx.getImageData(0, 0, dw, dh);

    const res = cutoutLogoImageData(imgData.data, dw, dh);
    // 안전장치: 미적용 또는 로고가 지워져 남은 픽셀이 4% 미만이면 원본 크롭 반환
    if (!res.applied || res.opaqueCount < dw * dh * 0.04 || res.maxX <= res.minX || res.maxY <= res.minY) {
      return { dataUrl: origCv.toDataURL('image/png'), applied: false, holesRemoved: 0 };
    }

    ctx.putImageData(imgData, 0, 0);
    const pad = 2;
    const tx = Math.max(0, res.minX - pad);
    const ty = Math.max(0, res.minY - pad);
    const tw = Math.min(dw - tx, res.maxX - res.minX + 1 + pad * 2);
    const th = Math.min(dh - ty, res.maxY - res.minY + 1 + pad * 2);
    const trimCv = document.createElement('canvas');
    trimCv.width = tw;
    trimCv.height = th;
    trimCv.getContext('2d').drawImage(workCv, tx, ty, tw, th, 0, 0, tw, th);
    return {
      dataUrl: trimCv.toDataURL('image/png'),
      applied: true,
      holesRemoved: res.holesRemoved || 0
    };
  } catch (_) {
    return empty;
  }
}

function extractLogoDataUrlFromPoster(img, logoBox, applyCutout = true) {
  return extractLogoFromImageWithStatus(img, logoBox, applyCutout).dataUrl;
}

function drawPopCanvas(cv, width, state, images, themeBgImg = null, promoLogoImg = null, outMeta = null) {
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
    subCardTarget = '',
    mixPriceMode = 'separate',
    subIncludeCare,
    subCareText,
    subCash,
    subCond,
    designTheme = 'classic',
    layoutMode = 'grid',
    headlineStyle = 'bold',
    badgeSticker = 'auto',
    showNoPhoto = true,
    autoCutout = true,
    themePreset = '',
    useBgPaletteTint = false,
    themeBgStyle = 'cinematic',
    themeBgBlur = 3,
    themeBgDim = 35,
    themeBgFit = 'cover',
    themePalette = null,
    promoLogoMode = 'graphic_header',
    promoLogoCutout = true,
    promoLogoScale = 100,
    promoLogoOffsetX = 0,
    promoLogoOffsetY = 0
  } = state;
  const isSubPkg = num(subPkgFee) > 0;
  const dTheme = POP_DESIGN_THEMES.find((dt) => dt.id === designTheme) || POP_DESIGN_THEMES[0];
  const activePresetObj = themePreset ? POP_THEME_PRESETS.find((p) => p.id === themePreset) : null;
  const isLuxury = designTheme === 'luxury';
  const isMinimal = designTheme === 'minimal';
  const isSsf7 = designTheme === 'ssf_7th';
  const isWedding = designTheme === 'wedding_editorial';
  const usePalette = Boolean(themeBgImg && useBgPaletteTint && themePalette);
  const isVectorExtractedBg = Boolean(themeBgImg && themeBgStyle === 'vector_theme' && themePalette);
  const isLightTheme =
    ((isLuxury || isMinimal || isSsf7) && !activePresetObj) ||
    (isVectorExtractedBg && Boolean(themePalette.isLightBg));
  const isTech = designTheme === 'tech';
  const isSale = designTheme === 'sale';
  const effectiveThemeForCards =
    activePresetObj && (isLuxury || isMinimal || isSsf7)
      ? 'classic'
      : isVectorExtractedBg && themePalette.isLightBg && !isSsf7 && !isLuxury && !isMinimal
        ? 'ssf_7th'
        : designTheme;
  const gold = monthly.gold || activePresetObj?.accent || dTheme.accent || '#e3c27a';
  const fallbackTop = activePresetObj ? activePresetObj.top : dTheme.top;
  const fallbackMid = activePresetObj ? activePresetObj.mid : dTheme.mid;
  const fallbackBot = activePresetObj ? activePresetObj.bot : dTheme.bot;
  const activeGradColors =
    usePalette && Array.isArray(themePalette.gradientColors) && themePalette.gradientColors.length >= 2
      ? themePalette.gradientColors
      : isSsf7
        ? ['#3e75a2', '#66ad7b', '#b3d467']
        : [gold, gold];
  const hasMultiGrad =
    activeGradColors.length >= 2 &&
    (isSsf7 || (usePalette && Array.isArray(themePalette.gradientColors) && themePalette.gradientColors.length >= 2));
  const useLightPaletteBg = usePalette && Boolean(themePalette.isLightBg) && (isVectorExtractedBg || isLightTheme);
  const baseDark = useLightPaletteBg
    ? themePalette.lightTop || '#ffffff'
    : usePalette
      ? themePalette.primaryDark
      : fallbackTop;
  const baseMid = useLightPaletteBg
    ? themePalette.lightMid || '#f4faf6'
    : usePalette
      ? themePalette.midTone
      : fallbackMid;
  const baseBot = useLightPaletteBg
    ? themePalette.lightBot || '#e8f5ec'
    : usePalette
      ? themePalette.primaryDark
      : fallbackBot;
  const washBase = isLightTheme
    ? isSsf7
      ? '#f4faf6'
      : isMinimal
        ? '#f8fafc'
        : '#faf7f2'
    : baseDark;

  const bg = c.createLinearGradient(0, 0, 0, 420);
  bg.addColorStop(0, baseDark);
  bg.addColorStop(0.5, baseMid);
  bg.addColorStop(1, baseBot);
  c.fillStyle = bg;
  c.fillRect(0, 0, 297, 420);

  if (themeBgImg && themeBgImg.naturalWidth && themeBgImg.naturalHeight && themeBgStyle !== 'vector_theme') {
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

    const drawStyledImg = (targetW, targetH, offsetY = 0, srcOverride = null) => {
      const src = srcOverride || themeBgImg;
      const sw = src.naturalWidth || src.width || iw;
      const sh = src.naturalHeight || src.height || ih;
      const baseK = themeBgFit === 'contain' ? Math.min(targetW / sw, targetH / sh) : Math.max(targetW / sw, targetH / sh);
      const dw = sw * baseK + bleedMm * 2;
      const dh = sh * baseK + bleedMm * 2;
      const dx = (297 - dw) / 2;
      const dy = offsetY + (targetH - dh) / 2;
      if (canFilter && blurPx > 0.1) c.filter = `blur(${blurPx.toFixed(2)}px)`;
      c.drawImage(src, dx, dy, dw, dh);
      if (canFilter && blurPx > 0.1) c.filter = 'none';
    };

    if (themeBgStyle === 'duotone') {
      const duoSrc = getDuotoneCanvas(
        themeBgImg,
        isLightTheme ? '#dbe4f0' : baseDark,
        isLightTheme ? '#f1f5f9' : baseMid,
        gold
      );
      drawStyledImg(297, 420, 0, duoSrc);
      if (dimAlpha > 0) {
        c.fillStyle = hexToRgba(washBase, isLightTheme ? Math.max(0.4, dimAlpha) : dimAlpha * 0.72);
        c.fillRect(0, 0, 297, 420);
      }
    } else if (themeBgStyle === 'ambient') {
      const ambBlur = blurVal * pxScale;
      const ambBleed = blurVal > 0 ? Math.min(28, blurVal * 1.2) : 0;
      const k = themeBgFit === 'contain' ? Math.min(297 / iw, 420 / ih) : Math.max(297 / iw, 420 / ih);
      const dw = iw * k + ambBleed * 2;
      const dh = ih * k + ambBleed * 2;
      if (canFilter && ambBlur > 0.1) c.filter = `blur(${ambBlur.toFixed(2)}px)`;
      c.globalAlpha = isLightTheme ? 0.48 : 0.78;
      c.drawImage(themeBgImg, (297 - dw) / 2, (420 - dh) / 2, dw, dh);
      c.globalAlpha = 1;
      if (canFilter && ambBlur > 0.1) c.filter = 'none';

      const meshTop = c.createRadialGradient(55, 55, 10, 55, 55, 210);
      meshTop.addColorStop(0, hexToRgba(gold, isLightTheme ? 0.18 : 0.24));
      meshTop.addColorStop(0.55, hexToRgba(isLightTheme ? '#efe4d0' : baseMid, 0.28));
      meshTop.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = meshTop;
      c.fillRect(0, 0, 297, 420);

      const meshBot = c.createRadialGradient(255, 360, 10, 255, 360, 220);
      meshBot.addColorStop(0, hexToRgba(isLightTheme ? '#f4ede2' : baseMid, 0.48));
      meshBot.addColorStop(1, hexToRgba(washBase, 0.72));
      c.fillStyle = meshBot;
      c.fillRect(0, 0, 297, 420);

      if (dimAlpha > 0) {
        c.fillStyle = hexToRgba(washBase, isLightTheme ? Math.max(0.45, dimAlpha) : dimAlpha * 0.85);
        c.fillRect(0, 0, 297, 420);
      }
    } else if (themeBgStyle === 'banner') {
      c.save();
      c.beginPath();
      c.rect(0, 0, 297, 255);
      c.clip();
      drawStyledImg(297, 255, 0);
      c.restore();

      const topWash = c.createLinearGradient(0, 0, 0, 92);
      topWash.addColorStop(0, hexToRgba(washBase, isLightTheme ? 0.82 : 0.68));
      topWash.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = topWash;
      c.fillRect(0, 0, 297, 92);

      const fade = c.createLinearGradient(0, 165, 0, 258);
      fade.addColorStop(0, 'rgba(0,0,0,0)');
      fade.addColorStop(0.6, hexToRgba(washBase, 0.72));
      fade.addColorStop(1, washBase);
      c.fillStyle = fade;
      c.fillRect(0, 165, 297, 95);

      const lower = c.createLinearGradient(0, 255, 0, 420);
      lower.addColorStop(0, washBase);
      lower.addColorStop(1, hexToRgba(washBase, 0.98));
      c.fillStyle = lower;
      c.fillRect(0, 255, 297, 165);

      if (dimAlpha > 0) {
        c.fillStyle = hexToRgba(washBase, dimAlpha * (isLightTheme ? 0.72 : 0.65));
        c.fillRect(0, 0, 297, 255);
      }
    } else if (themeBgStyle === 'raw') {
      drawStyledImg(297, 420, 0);
      if (dimAlpha > 0) {
        c.fillStyle = hexToRgba(washBase, isLightTheme ? Math.max(0.42, dimAlpha) : dimAlpha);
        c.fillRect(0, 0, 297, 420);
      }
    } else {
      drawStyledImg(297, 420, 0);
      if (dimAlpha > 0) {
        c.fillStyle = hexToRgba(washBase, isLightTheme ? Math.max(0.48, dimAlpha * 0.8) : dimAlpha * 0.68);
        c.fillRect(0, 0, 297, 420);
      }
      const vigScale = clamp(dimAlpha / 0.35, 0, 1.15);
      const vigTop = c.createLinearGradient(0, 0, 0, 96);
      vigTop.addColorStop(0, hexToRgba(washBase, 0.88 * vigScale));
      vigTop.addColorStop(0.55, hexToRgba(washBase, 0.42 * vigScale));
      vigTop.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = vigTop;
      c.fillRect(0, 0, 297, 96);

      const vigBot = c.createLinearGradient(0, 338, 0, 420);
      vigBot.addColorStop(0, 'rgba(0,0,0,0)');
      vigBot.addColorStop(0.45, hexToRgba(washBase, 0.68 * vigScale));
      vigBot.addColorStop(1, hexToRgba(washBase, 0.94 * vigScale));
      c.fillStyle = vigBot;
      c.fillRect(0, 338, 297, 82);

      const spot = c.createRadialGradient(148.5, 48, 8, 148.5, 48, 130);
      spot.addColorStop(0, hexToRgba(gold, 0.14));
      spot.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = spot;
      c.fillRect(0, 0, 297, 160);
    }

    c.restore();
  } else if (isSsf7 || isVectorExtractedBg) {
    // 삼세페 7주년 공식 벡터 배경 또는 추출 컬러 자동제작 배경 (텍스트 겹침 0%, 유료 AI 0원)
    c.save();
    const gStart = activeGradColors[0] || '#3e75a2';
    const gMid = activeGradColors[Math.floor(activeGradColors.length / 2)] || '#66ad7b';
    const gEnd = activeGradColors[activeGradColors.length - 1] || '#b3d467';

    // 상단·하단 은은한 컬러 워시
    const wTop = c.createRadialGradient(34, 42, 8, 34, 42, 165);
    wTop.addColorStop(0, hexToRgba(gStart, isLightTheme ? 0.14 : 0.28));
    wTop.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = wTop;
    c.fillRect(0, 0, 297, 210);

    const wBot = c.createRadialGradient(266, 368, 10, 266, 368, 175);
    wBot.addColorStop(0, hexToRgba(gEnd, isLightTheme ? 0.18 : 0.24));
    wBot.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = wBot;
    c.fillRect(0, 200, 297, 220);

    // 우상단·좌상단 사선 '7' 리본 그래픽 악센트
    const ribGrad = makeThemeGradient(c, 0, 0, 297, 88, activeGradColors);
    c.fillStyle = ribGrad;
    c.globalAlpha = isLightTheme ? 0.16 : 0.24;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(118, 0);
    c.lineTo(92, 12);
    c.lineTo(0, 12);
    c.closePath();
    c.fill();
    c.beginPath();
    c.moveTo(220, 0);
    c.lineTo(297, 0);
    c.lineTo(297, 82);
    c.lineTo(266, 82);
    c.lineTo(282, 16);
    c.closePath();
    c.fill();

    // 좌하단 미니멀 대각선 리본 포인트
    c.globalAlpha = isLightTheme ? 0.12 : 0.2;
    c.fillStyle = makeThemeGradient(c, 0, 355, 160, 420, [gStart, gMid, gEnd]);
    c.beginPath();
    c.moveTo(0, 384);
    c.lineTo(68, 384);
    c.lineTo(44, 420);
    c.lineTo(0, 420);
    c.closePath();
    c.fill();

    c.globalAlpha = 1;
    // 삼세페 7주년 전용 에디토리얼 네잎클로버 워터마크 컴포지션 (프레임 안쪽 클립, 텍스트·스티커 비간섭)
    if (isSsf7) {
      c.save();
      c.beginPath();
      c.rect(8.5, 8.5, 280, 403);
      c.clip();

      // 1) 상단 좌측 여백: 메인 하트 클로버 엠보싱 워터마크
      c.save();
      c.globalAlpha = 0.20;
      drawSsf7CloverBadge(c, 34, 56, 42, activeGradColors, {
        showLabel: true,
        angleDeg: -10,
        style: 'duo'
      });
      c.restore();

      // 2) 행사기간 바 좌측: 미니 라인 아트 클로버
      c.save();
      c.globalAlpha = 0.36;
      drawSsf7CloverBadge(c, 62, 80, 15, activeGradColors, {
        showLabel: false,
        angleDeg: 16,
        style: 'outline'
      });
      c.restore();

      // 3) 행사기간 바 우측 (코너 스티커 하단 여백): 소프트 클로버
      c.save();
      c.globalAlpha = 0.26;
      drawSsf7CloverBadge(c, 240, 80, 18, activeGradColors, {
        showLabel: false,
        angleDeg: -14,
        style: 'soft'
      });
      c.restore();

      // 4) 섬세한 행운 스파클 3점
      const sparkGrad = makeThemeGradient(c, 16, 36, 240, 82, activeGradColors);
      c.save();
      c.globalAlpha = 0.45;
      drawLuckySparkle(c, 19, 39, 2.3, sparkGrad);
      drawLuckySparkle(c, 57, 42, 1.8, sparkGrad);
      drawLuckySparkle(c, 230, 74, 2.1, sparkGrad);
      c.restore();

      // 5) 우하단 에디토리얼 블룸 워터마크 (법적고지·푸터 가독성 유지)
      c.save();
      c.globalAlpha = 0.13;
      drawSsf7CloverBadge(c, 264, 376, 64, activeGradColors, {
        showLabel: false,
        angleDeg: 12,
        style: 'duo'
      });
      c.restore();

      c.restore();
    }
    c.restore();
  } else {
    if (isTech) {
      c.save();
      c.strokeStyle = 'rgba(56, 189, 248, 0.08)';
      c.lineWidth = 0.25;
      for (let gx = 16; gx < 290; gx += 16) {
        c.beginPath();
        c.moveTo(gx, 0);
        c.lineTo(gx, 420);
        c.stroke();
      }
      for (let gy = 16; gy < 420; gy += 16) {
        c.beginPath();
        c.moveTo(0, gy);
        c.lineTo(297, gy);
        c.stroke();
      }
      const nGlow1 = c.createRadialGradient(45, 50, 10, 45, 50, 140);
      nGlow1.addColorStop(0, 'rgba(56, 189, 248, 0.28)');
      nGlow1.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = nGlow1;
      c.fillRect(0, 0, 297, 220);

      const nGlow2 = c.createRadialGradient(255, 290, 12, 255, 290, 160);
      nGlow2.addColorStop(0, 'rgba(99, 102, 241, 0.25)');
      nGlow2.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = nGlow2;
      c.fillRect(0, 120, 297, 300);
      c.restore();
    } else if (isSale) {
      c.save();
      const sGlow = c.createRadialGradient(148.5, 52, 8, 148.5, 52, 160);
      sGlow.addColorStop(0, 'rgba(253, 224, 71, 0.34)');
      sGlow.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = sGlow;
      c.fillRect(0, 0, 297, 210);
      c.fillStyle = '#450a0a';
      c.fillRect(0, 0, 297, 28);
      c.restore();
    } else if (isWedding) {
      c.save();
      const wGlow1 = c.createRadialGradient(148.5, 48, 10, 148.5, 48, 165);
      wGlow1.addColorStop(0, 'rgba(242, 198, 194, 0.28)');
      wGlow1.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = wGlow1;
      c.fillRect(0, 0, 297, 210);
      const wGlow2 = c.createRadialGradient(240, 340, 10, 240, 340, 170);
      wGlow2.addColorStop(0, 'rgba(180, 90, 140, 0.22)');
      wGlow2.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = wGlow2;
      c.fillRect(0, 160, 297, 260);
      c.restore();
    } else if (isLightTheme) {
      c.save();
      const lGlow = c.createRadialGradient(148.5, 38, 12, 148.5, 38, 165);
      lGlow.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
      lGlow.addColorStop(1, 'rgba(255, 255, 255, 0)');
      c.fillStyle = lGlow;
      c.fillRect(0, 0, 297, 170);
      c.restore();
    } else {
      const spot = c.createRadialGradient(148.5, 45, 10, 148.5, 45, 150);
      spot.addColorStop(0, hexToRgba(gold, 0.15));
      spot.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = spot;
      c.fillRect(0, 0, 297, 200);
    }
  }

  c.textBaseline = 'alphabetic';
  const frameStroke = hasMultiGrad
    ? makeThemeGradient(c, 6, 6, 291, 414, activeGradColors)
    : isSale
      ? '#fde047'
      : gold;
  c.strokeStyle = frameStroke;
  c.lineWidth = isSale ? 1.4 : isSsf7 || hasMultiGrad ? 1.15 : isLightTheme ? 0.65 : 0.7;
  c.strokeRect(6, 6, 285, 408);
  c.lineWidth = 0.28;
  c.strokeRect(8.2, 8.2, 280.6, 403.6);

  const headerLogoColor = isSsf7 || isMinimal ? '#0f172a' : isLuxury ? '#171a26' : '#ffffff';
  const headlineColor = isSsf7 ? '#0f2942' : isMinimal ? '#0f172a' : isLuxury ? '#171a26' : '#ffffff';
  const subcopyColor = isSsf7
    ? '#2c6684'
    : isMinimal
      ? '#1428a0'
      : isLuxury
        ? '#8d6c32'
        : isSale
          ? '#fef08a'
          : gold;
  const periodBg = hasMultiGrad
    ? null
    : isMinimal
      ? '#1428a0'
      : isLuxury
        ? '#191c28'
        : isSale
          ? '#fde047'
          : gold;
  const periodFg = hasMultiGrad
    ? '#ffffff'
    : isMinimal
      ? '#ffffff'
      : isLuxury
        ? '#f0d9a8'
        : isSale
          ? '#991b1b'
          : '#0b1438';

  drawSamsungLogo(c, 16, 14.2, 52, headerLogoColor, Boolean(themeBgImg) && !isLightTheme);
  if (outMeta) outMeta.logoRect = null;
  const logoScaleFactor = clamp((Number(promoLogoScale) || 100) / 100, 0.5, 3.0);
  const logoOx = clamp(Number(promoLogoOffsetX) || 0, -130, 130);
  const logoOy = clamp(Number(promoLogoOffsetY) || 0, -120, 360);
  const hasGraphicPromoLogo = Boolean(promoLogoImg && promoLogoImg.naturalWidth && promoLogoImg.naturalHeight);
  const rawPromoLogo = String(monthly.promoLogo || '').trim();
  const isGraphicMode =
    promoLogoMode === 'graphic_header' ||
    promoLogoMode === 'graphic_headline' ||
    promoLogoMode === 'graphic_right' ||
    promoLogoMode === 'graphic_footer';
  const drawGraphicLogo = isGraphicMode && hasGraphicPromoLogo;
  const drawGraphicHeadlineLogo = promoLogoMode === 'graphic_headline' && hasGraphicPromoLogo;
  const hideMonthForRightLogo =
    promoLogoMode === 'graphic_right' &&
    hasGraphicPromoLogo &&
    Math.abs(logoOx) < 30 &&
    Math.abs(logoOy) < 20;
  const hideSloganForFooterLogo =
    promoLogoMode === 'graphic_footer' &&
    hasGraphicPromoLogo &&
    Math.abs(logoOx) < 35 &&
    Math.abs(logoOy) < 20;

  if (!hideMonthForRightLogo) {
    drawLine(
      c,
      monthly.month,
      showNoPhoto ? 235 : 281,
      22,
      showNoPhoto ? 7.6 : 8.2,
      800,
      showNoPhoto ? 54 : 95,
      isLightTheme ? (isMinimal ? '#1428a0' : '#8d6c32') : gold,
      'right'
    );
  }
  if (showNoPhoto) {
    drawNoPhotoBadge(c, 240, 10.8, 43, 13.5);
  }
  c.fillStyle = hasMultiGrad
    ? makeThemeGradient(c, 16, 27.5, 281, 27.5, activeGradColors)
    : isSale
      ? '#fde047'
      : gold;
  c.fillRect(16, 27.5, 265, isSale || hasMultiGrad ? 0.7 : 0.35);

  const t = calcTotal(items, count, pkgPrice, subPkgFee, subPkgMonths, subCardDisc);
  const bs = calcBenefitSummary(t, { pkgCash, subCash, mixPriceMode });
  const targetLabel = extractTargetSpendLabel(subCardTarget, subCond, t.cardMonthly);
  const maxPct = bs.isMix
    ? bs.combinedTotalPct
    : Math.max(bs.genTotalPct || 0, bs.subTotalPct || 0);
  // 코너 스티커 배지 여부를 먼저 계산해 제목·리본·부제가 배지에 가려지지 않도록 안전 영역 확보
  const effectiveSticker = badgeSticker === 'auto' ? 'auto' : badgeSticker;
  const hasSticker = Boolean(effectiveSticker && effectiveSticker !== 'none');
  const headerCx = hasSticker ? 136 : 148.5;
  const headerMaxW = hasSticker ? 222 : 262;

  // 헤드라인 영역: 그래픽 로고가 '제목 대체' 모드일 때는 텍스트 큰 제목을 숨기고 그래픽 로고를 배치
  c.save();
  if (!drawGraphicHeadlineLogo) {
    if (headlineStyle === 'ribbon') {
      const rbBg = isSale ? '#fde047' : isLightTheme ? '#0f172a' : gold;
      const rbFg = isSale ? '#991b1b' : isLightTheme ? '#ffffff' : '#0b1438';
      const rbX = hasSticker ? 16 : 22;
      const rbW = hasSticker ? 232 : 253;
      const rbCx = rbX + rbW / 2;
      c.fillStyle = rbBg;
      drawBox(c, rbX, 34, rbW, 25, 4);
      c.fill();
      drawLine(c, monthly.headline, rbCx, 53.5, 22.5, 900, rbW - 14, rbFg);
    } else if (headlineStyle === 'serif') {
      const hl = monthly.headline || '';
      let s = 25.0;
      c.font = `900 ${s}px Georgia,'Batang','Noto Serif KR',serif`;
      const tw = c.measureText(hl).width;
      if (tw > headerMaxW) {
        s *= headerMaxW / tw;
        c.font = `900 ${s}px Georgia,'Batang','Noto Serif KR',serif`;
      }
      c.fillStyle = headlineColor;
      c.textAlign = 'center';
      c.fillText(hl, headerCx, 53.5);
    } else if (headlineStyle === 'gradient') {
      const hl = monthly.headline || '';
      let s = 26.0;
      setFont(c, s, 900);
      let tw = c.measureText(hl).width;
      if (tw > headerMaxW && tw > 0) {
        s *= headerMaxW / tw;
        setFont(c, s, 900);
        tw = c.measureText(hl).width;
      }
      const gradColorsForHl = hasMultiGrad
        ? activeGradColors
        : isLightTheme
          ? [gold, '#1428a0']
          : [gold, '#ffffff', gold];
      c.fillStyle = makeThemeGradient(c, headerCx - tw / 2, 34, headerCx + tw / 2, 56, gradColorsForHl);
      c.textAlign = 'center';
      c.fillText(hl, headerCx, 53.5);
    } else if (headlineStyle === 'glow') {
      c.shadowColor = isLightTheme ? hexToRgba(gold, 0.35) : gold;
      c.shadowBlur = 10;
      drawLine(c, monthly.headline, headerCx, 53.5, 26.0, 900, headerMaxW, headlineColor);
      c.shadowColor = 'transparent';
      c.shadowBlur = 0;
    } else {
      drawLine(c, monthly.headline, headerCx, 53.5, 26.0, 900, headerMaxW, headlineColor);
    }
  }
  c.restore();

  // 그래픽 로고 / 텍스트 배지 공용 오프셋 배치 (드래그 + X/Y 슬라이더 연동)
  const renderPromoOverlay = () => {
    if (drawGraphicLogo) {
      let baseCx = showNoPhoto ? 128 : 147;
      let baseCy = 17.5;
      let maxW = clamp((showNoPhoto ? 104 : 138) * logoScaleFactor, 48, 265);
      let maxH = clamp(22 * logoScaleFactor, 10, 95);
      if (promoLogoMode === 'graphic_headline') {
        baseCx = headerCx;
        baseCy = 46.5;
        maxW = clamp(headerMaxW * logoScaleFactor, 80, 270);
        maxH = clamp(38 * logoScaleFactor, 18, 110);
      } else if (promoLogoMode === 'graphic_right') {
        baseCx = showNoPhoto ? 204 : 246;
        baseCy = 17.5;
        maxW = clamp(92 * logoScaleFactor, 40, 220);
        maxH = clamp(24 * logoScaleFactor, 10, 90);
      } else if (promoLogoMode === 'graphic_footer') {
        baseCx = 244;
        baseCy = 403.5;
        maxW = clamp(98 * logoScaleFactor, 44, 220);
        maxH = clamp(22 * logoScaleFactor, 10, 85);
      }
      const lw = promoLogoImg.naturalWidth;
      const lh = promoLogoImg.naturalHeight;
      const k = Math.min(maxW / lw, maxH / lh);
      const dw = lw * k;
      const dh = lh * k;
      const dx = clamp(baseCx - dw / 2 + logoOx, 10, 287 - dw);
      const dy = clamp(baseCy - dh / 2 + logoOy, 8, 412 - dh);
      c.save();
      if (!promoLogoCutout) {
        c.fillStyle = isLightTheme ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.96)';
        drawBox(c, dx - 3, dy - 1.5, dw + 6, dh + 3, promoLogoMode === 'graphic_headline' ? 4 : 2.5);
        c.fill();
      } else {
        c.shadowColor = isLightTheme ? 'rgba(15,23,42,0.16)' : 'rgba(0,0,0,0.45)';
        c.shadowBlur = promoLogoMode === 'graphic_headline' ? 5 : 3;
        c.shadowOffsetY = promoLogoMode === 'graphic_headline' ? 1.2 : 0.8;
      }
      c.drawImage(promoLogoImg, dx, dy, dw, dh);
      c.restore();
      if (outMeta) outMeta.logoRect = { x: dx, y: dy, w: dw, h: dh };
    } else if (promoLogoMode !== 'none' && rawPromoLogo) {
      const logoLabel = /^[★◆●▶✨]/.test(rawPromoLogo) ? rawPromoLogo : `★ ${rawPromoLogo}`;
      const badgeFont = clamp(7.8 * logoScaleFactor, 5.5, 18);
      const headerTextCx = showNoPhoto ? 128 : 147;
      const maxLogoTextW = clamp((showNoPhoto ? 92 : 148) * logoScaleFactor, 54, 255);
      setFont(c, badgeFont, 900);
      const measuredW = Math.min(maxLogoTextW, c.measureText(logoLabel).width);
      const pillH = clamp(14.5 * logoScaleFactor, 10, 32);
      const pillW = clamp(measuredW + pillH * 1.15, 56, showNoPhoto && logoScaleFactor <= 1.05 ? 108 : 268);
      const pillX = clamp(headerTextCx - pillW / 2 + logoOx, 10, 287 - pillW);
      const pillY = clamp(10.5 + logoOy, 8, 412 - pillH);
      c.save();
      if (isSale) {
        c.fillStyle = '#fde047';
        drawBox(c, pillX, pillY, pillW, pillH, pillH / 2);
        c.fill();
        drawLine(c, logoLabel, pillX + pillW / 2, pillY + pillH * 0.69, badgeFont, 900, pillW - 10, '#991b1b');
      } else if (isSsf7 || (hasMultiGrad && isLightTheme)) {
        const extraClover = isSsf7 ? pillH * 0.95 : 0;
        const pW = clamp(pillW + extraClover, 64, 272);
        const pX = clamp(headerTextCx - pW / 2 + logoOx, 10, 287 - pW);
        c.fillStyle = makeThemeGradient(c, pX, pillY, pX + pW, pillY + pillH, activeGradColors);
        drawBox(c, pX, pillY, pW, pillH, pillH / 2);
        c.fill();
        if (isSsf7) {
          c.save();
          c.fillStyle = '#ffffff';
          c.beginPath();
          c.arc(pX + pillH * 0.56, pillY + pillH * 0.5, pillH * 0.42, 0, Math.PI * 2);
          c.fill();
          drawSsf7CloverBadge(c, pX + pillH * 0.56, pillY + pillH * 0.5, pillH * 0.72, activeGradColors);
          c.restore();
          drawLine(c, rawPromoLogo, pX + extraClover + (pW - extraClover) / 2, pillY + pillH * 0.69, badgeFont, 900, pW - extraClover - 10, '#ffffff');
        } else {
          drawLine(c, logoLabel, pX + pW / 2, pillY + pillH * 0.69, badgeFont, 900, pW - 10, '#ffffff');
        }
        if (outMeta) outMeta.logoRect = { x: pX, y: pillY, w: pW, h: pillH };
        return;
      } else if (isLightTheme) {
        c.fillStyle = isMinimal ? '#1428a0' : '#191c28';
        drawBox(c, pillX, pillY, pillW, pillH, pillH / 2);
        c.fill();
        c.strokeStyle = isMinimal ? '#93c5fd' : '#cbb07c';
        c.lineWidth = 0.45;
        c.stroke();
        drawLine(c, logoLabel, pillX + pillW / 2, pillY + pillH * 0.69, badgeFont, 900, pillW - 10, isMinimal ? '#ffffff' : '#f0d9a8');
      } else {
        c.fillStyle = hexToRgba(gold, 0.18);
        drawBox(c, pillX, pillY, pillW, pillH, pillH / 2);
        c.fill();
        c.strokeStyle = hexToRgba(gold, 0.85);
        c.lineWidth = 0.5;
        c.stroke();
        drawLine(c, logoLabel, pillX + pillW / 2, pillY + pillH * 0.69, badgeFont, 900, pillW - 10, '#ffffff');
      }
      c.restore();
      if (outMeta) outMeta.logoRect = { x: pillX, y: pillY, w: pillW, h: pillH };
    }
  };

  drawLine(c, monthly.subcopy, headerCx, 69.5, 9, isLightTheme ? 600 : 400, headerMaxW, subcopyColor);

  const per = `행사기간  ${monthly.period}`;
  setFont(c, 6.8, 700);
  const pw = Math.min(c.measureText(per).width, 240) + 16;
  c.fillStyle = hasMultiGrad
    ? makeThemeGradient(c, 148.5 - pw / 2, 75.5, 148.5 + pw / 2, 88, activeGradColors)
    : periodBg;
  drawBox(c, 148.5 - pw / 2, 75.5, pw, 12.5, 6.25);
  c.fill();
  drawLine(c, per, 148.5, 84.2, 6.8, 700, 240, periodFg);

  if (hasSticker) {
    let sTop = '기간';
    let sBot = '특가';
    let sBg = '#fde047';
    let sBorder = '#b91c1c';
    let sFg = '#b91c1c';
    let sUseGrad = false;
    if (effectiveSticker === 'auto') {
      if (isSsf7 || (hasMultiGrad && isLightTheme)) {
        sTop = maxPct > 0 ? '최대' : isSsf7 ? '7주년' : '특별';
        sBot = maxPct > 0 ? `${maxPct}%↓` : '특가';
        sUseGrad = true;
        sBorder = '#ffffff';
        sFg = '#ffffff';
      } else {
        sTop = maxPct > 0 ? '최대' : isSale ? '기간' : '특별';
        sBot = maxPct > 0 ? `${maxPct}%↓` : isSale ? '특가' : '혜택';
      }
    } else if (effectiveSticker === 'best') {
      sTop = '★ BEST';
      sBot = '추천';
      sBg = isLightTheme ? '#0f172a' : gold;
      sBorder = isLightTheme ? gold : '#0b1438';
      sFg = isLightTheme ? '#f0d9a8' : '#0b1438';
    } else if (effectiveSticker === 'dept') {
      sTop = '백화점';
      sBot = '단독';
      sBg = '#191c28';
      sBorder = '#cbb07c';
      sFg = '#f0d9a8';
    } else if (effectiveSticker === 'sub') {
      sTop = 'AI 구독';
      sBot = '클럽';
      sBg = '#0284c7';
      sBorder = '#e0f2fe';
      sFg = '#ffffff';
    } else if (effectiveSticker === 'hot') {
      sTop = '한정';
      sBot = '특가';
      sBg = '#fde047';
      sBorder = '#b91c1c';
      sFg = '#b91c1c';
    }
    const bx = 268;
    const by = 50;
    c.save();
    c.fillStyle = sUseGrad
      ? makeThemeGradient(c, bx - 15, by - 15, bx + 15, by + 15, activeGradColors)
      : sBg;
    c.beginPath();
    const spikes = 14;
    for (let s = 0; s < spikes * 2; s += 1) {
      const rr = s % 2 === 0 ? 15 : 11.5;
      const ang = (Math.PI * s) / spikes - Math.PI / 2;
      const px = bx + Math.cos(ang) * rr;
      const py = by + Math.sin(ang) * rr;
      if (s === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    }
    c.closePath();
    c.fill();
    c.strokeStyle = sBorder;
    c.lineWidth = 0.85;
    c.stroke();
    drawLine(c, sTop, bx, by - 2.6, 4.3, 900, 19, sFg);
    drawLine(c, sBot, bx, by + 5.6, 7.1, 900, 20, sFg);
    c.restore();
  }

  drawProductZone(c, items, images, count, layoutMode, effectiveThemeForCards, gold, isSubPkg, autoCutout);

  if (bs.isMix) {
    const hasCard = t.cardMonthly > 0 && t.month > 0;
    const careLine = subIncludeCare && String(subCareText || '').trim() ? `★ ${String(subCareText).trim()}` : '';
    const benefitBreakdown =
      bs.combinedDirectSave > 0 && bs.totalCash > 0
        ? `할인 -${w_(bs.combinedDirectSave)}  +  캐시백 -${w_(bs.totalCash)}`
        : bs.totalCash > 0
          ? `캐시백 -${w_(bs.totalCash)} 반영 기준`
          : bs.combinedDirectSave > 0
            ? `정상가 대비 -${w_(bs.combinedDirectSave)} 절감`
            : t.genRawSum > 0 && t.subSum > 0
              ? `일반 ${w_(t.genRawSum)} + 구독 ${w_(t.subSum)}`
              : '';
    const monthlySub = hasCard
      ? `기본 ${w_(t.month)} → 카드 -${w_(t.cardMonthly)}${t.displayAll > 0 ? ` · ${t.effectiveMonths ? `${t.effectiveMonths}개월 ` : ''}총 ${w_(t.displayAll)}` : ''}`
      : t.displayAll > 0
        ? `${t.effectiveMonths ? `${t.effectiveMonths}개월 ` : ''}구독 총 납입액 ${w_(t.displayAll)}`
        : '';
    const heroSub1 =
      bs.totalCash > 0 && bs.combinedBeforeCash > 0
        ? `캐시백 전 ${w_(bs.combinedBeforeCash)}  →  캐시백 -${w_(bs.totalCash)}`
        : mixPriceMode === 'separate' && t.pkg > 0 && t.displayAll > 0
          ? `일반 ${w_(t.pkg)} + 구독 총 ${w_(t.displayAll)}`
          : '';
    const heroSub2 =
      bs.totalCash > 0 && mixPriceMode === 'separate' && t.pkg > 0 && t.displayAll > 0
        ? `일반 실부담 ${w_(Math.max(0, t.pkg - bs.genCashNum))} + 구독 총 ${w_(Math.max(0, t.displayAll - bs.subCashNum))}`
        : mixPriceMode === 'combined' && t.displayMonth > 0
          ? `구독 ${t.effectiveMonths ? `${t.effectiveMonths}개월 ` : ''}월 ${w_(t.displayMonth)} 포함 기준`
          : '';

    drawMixedPanel(
      c,
      16,
      265,
      {
        headerTitle: `${pkgName || '일반 + AI 구독 통합 패키지'}${t.effectiveMonths ? ` (${t.effectiveMonths}개월)` : ''}`,
        top: bs.combinedMsrp > 0 ? `정상가 합계 ${w_(bs.combinedMsrp)}` : '',
        struck: bs.combinedTotalSave > 0,
        benefitPill:
          bs.combinedTotalSave > 0
            ? `총 혜택 -${w_(bs.combinedTotalSave)}${bs.combinedTotalPct ? ` (${bs.combinedTotalPct}%↓)` : ''}`
            : bs.totalCash > 0
              ? `캐시백 혜택 -${w_(bs.totalCash)}`
              : '일반 + AI 구독 통합 구성',
        benefitPillColor: bs.combinedTotalSave > 0 || bs.totalCash > 0 ? '#c4161c' : '#1b2a6b',
        benefitBreakdown,
        monthlyMain:
          t.displayMonth > 0
            ? `월 이용료 ${w_(t.displayMonth)}${targetLabel ? ` (${targetLabel})` : ''}`
            : '구독 월 이용료 미입력',
        hasCard,
        monthlySub,
        heroKicker: bs.totalCash > 0 ? '★ 캐시백 반영 최종 혜택가' : '통합 최종 혜택가',
        heroPrice: bs.combinedFinal,
        heroSub1,
        heroSub2,
        care: careLine,
        cashStrip: bs.totalCash > 0 ? `캐시백 ${w_(bs.totalCash)} 포함` : '',
        cond: [String(pkgCond || '').trim(), String(subCond || '').trim()].filter(Boolean).join('  |  ')
      },
      gold,
      effectiveThemeForCards
    );
  } else if (t.gen) {
    const useCashHero = bs.genCashNum > 0 && t.pkg > bs.genCashNum;
    drawPanel(
      c,
      16,
      265,
      useCashHero
        ? {
            headerTitle: `${pkgName || '우리 매장 준비 패키지'}`,
            top: t.sum ? `정상가 합계 ${w_(t.sum)}` : '',
            struck: bs.genTotalSave > 0,
            kicker: '★ 캐시백 반영 최종 혜택가',
            price: bs.genFinal,
            cardLine: `캐시백 전 ${w_(t.pkg)} · 캐시백 -${w_(bs.genCashNum)}`,
            badgeMain: bs.genTotalSave ? (bs.genTotalPct ? `총 ${bs.genTotalPct}% 혜택` : '총 패키지 혜택') : '캐시백 혜택',
            statLine1: bs.genTotalSave ? `정상가 대비 -${w_(bs.genTotalSave)}` : `캐시백 -${w_(bs.genCashNum)}`,
            statLine2: t.save ? `할인 -${w_(t.save)} + 캐시백 -${w_(bs.genCashNum)}` : `캐시백 ${w_(bs.genCashNum)} 반영`,
            pillColor: '#c4161c',
            cash: `+ 캐시백 ${w_(bs.genCashNum)} 반영 완료`,
            cond: pkgCond
          }
        : {
            headerTitle: `${pkgName || '우리 매장 준비 패키지'}`,
            top: t.sum ? `정상가 합계 ${w_(t.sum)}` : '',
            struck: t.save > 0,
            kicker: '패키지 최종 혜택가',
            price: t.pkg,
            badgeMain: t.save ? (t.pct ? `${t.pct}% 할인 혜택` : '패키지 특별 혜택') : '',
            statLine1: t.save ? `정상가 대비 -${w_(t.save)}` : '',
            statLine2: '',
            pillCompact: t.save ? `${Math.round(t.save / 10000).toLocaleString('ko-KR')}만원 혜택${t.pct ? ` (${t.pct}%↓)` : ''}` : '',
            pillColor: '#c4161c',
            cash: '',
            cond: pkgCond
          },
      gold,
      effectiveThemeForCards
    );
  } else if (t.subs) {
    const termTag = t.effectiveMonths ? ` (${t.effectiveMonths}개월)` : '';
    const hasCard = t.cardMonthly > 0 && t.month > 0;
    const cardLine = hasCard ? `기본 월 ${w_(t.month)} · 제휴카드 -${w_(t.cardMonthly)} 청구할인` : '';
    const careLine = subIncludeCare && String(subCareText || '').trim() ? `★ ${String(subCareText).trim()}` : '';
    const hasSubCash = bs.subCashNum > 0;
    const effectiveSave = hasSubCash ? bs.subTotalSave : t.subSaveFinal;
    const effectivePct = hasSubCash ? bs.subTotalPct : t.subPctFinal;

    drawPanel(
      c,
      16,
      265,
      {
        headerTitle: `${pkgName || '우리 매장 준비 패키지'} 구독${termTag}`,
        top: t.subSum > 0 ? `정상가 합계 ${w_(t.subSum)}` : t.mixedTerm ? '품목별 기간 상이' : '',
        struck: t.subSum > 0 && effectiveSave > 0,
        kicker: hasCard
          ? `제휴카드 적용 월 이용료${targetLabel ? ` (${targetLabel})` : ''}`
          : `구독 월 이용료${targetLabel ? ` (${targetLabel})` : ''}`,
        price: t.displayMonth,
        prefix: '월',
        cardLine,
        badgeMain:
          t.displayAll > 0 && effectiveSave > 0
            ? `${hasSubCash ? '총 ' : ''}${effectivePct}% 혜택`
            : t.displayAll > 0
              ? '총 납입 안내'
              : '',
        statLine1:
          t.displayAll > 0 && effectiveSave > 0
            ? `정상가 대비 -${w_(effectiveSave)}`
            : t.displayAll > 0
              ? `총 납입액 ${w_(t.displayAll)}`
              : '',
        statLine2:
          hasSubCash && bs.subFinalAll > 0
            ? `캐시백 반영 총 ${w_(bs.subFinalAll)}`
            : t.displayAll > 0 && t.subSaveFinal > 0
              ? `총 납입액 ${w_(t.displayAll)}`
              : '',
        pillCompact:
          t.displayAll > 0 && effectiveSave > 0
            ? `-${Math.round(effectiveSave / 10000).toLocaleString('ko-KR')}만 (${effectivePct}%↓)`
            : t.displayAll > 0
              ? `총 ${w_(t.displayAll)}`
              : '',
        pillColor: t.displayAll > 0 && effectiveSave > 0 ? '#c4161c' : '#1b2a6b',
        care: careLine,
        cash: hasSubCash ? `+ 캐시백 ${w_(bs.subCashNum)} 반영` : '',
        cond: String(subCond || '').trim()
      },
      gold,
      effectiveThemeForCards
    );
  }

  const legalBoxBg = isSsf7
    ? 'rgba(62, 117, 162, 0.055)'
    : isLightTheme
      ? 'rgba(15, 23, 42, 0.04)'
      : isSale
        ? 'rgba(69, 10, 10, 0.48)'
        : isTech
          ? 'rgba(12, 26, 58, 0.62)'
          : 'rgba(255, 255, 255, 0.06)';
  const legalBoxBorder = isSsf7
    ? 'rgba(62, 117, 162, 0.24)'
    : isLightTheme
      ? 'rgba(15, 23, 42, 0.16)'
      : hexToRgba(isSale ? '#fde047' : gold, 0.42);
  const legalTitleFg = isSsf7 ? '#2c5e8a' : isMinimal ? '#1428a0' : isLuxury ? '#8d6c32' : isSale ? '#fde047' : gold;
  const legalSubFg = isLightTheme ? '#64748b' : '#94a3b8';
  const legalBodyFg = isLightTheme ? '#334155' : '#cbd5e1';

  c.fillStyle = legalBoxBg;
  drawBox(c, 16, 346, 265, 44, 4);
  c.fill();
  c.strokeStyle = legalBoxBorder;
  c.lineWidth = 0.45;
  c.stroke();

  drawLine(c, '※ 구매 및 혜택 유의사항 (법적 고지)', 22, 353.3, 4.4, 900, 160, legalTitleFg, 'left');
  drawLine(c, '매장 전산 및 최종 계약서 기준', 275, 353.3, 3.6, 600, 95, legalSubFg, 'right');
  c.fillStyle = legalBoxBorder;
  c.fillRect(21, 355.6, 255, 0.25);

  const legalNoticeText = String(monthly.notice || '').trim() || DEFAULT_LEGAL_NOTICE;
  drawBlock(c, legalNoticeText, 22, 357.2, 253, 31.2, 3.45, 400, legalBodyFg);
  c.fillStyle = hasMultiGrad
    ? makeThemeGradient(c, 16, 394, 281, 394, activeGradColors)
    : isSale
      ? '#fde047'
      : gold;
  c.fillRect(16, 394, 265, hasMultiGrad ? 0.75 : 0.5);
  drawLine(c, STORE.footerBrand, 16, 407, 9.5, 900, 155, isLightTheme ? '#0f172a' : '#fff', 'left');
  const footerSlogan = String(monthly.slogan !== undefined ? monthly.slogan : STORE.slogan).trim();
  if (footerSlogan && !hideSloganForFooterLogo) {
    drawLine(
      c,
      footerSlogan,
      281,
      406.5,
      5.4,
      500,
      105,
      isSsf7 ? '#2f6f62' : isMinimal ? '#1428a0' : isLuxury ? '#8d6c32' : isSale ? '#fde047' : gold,
      'right'
    );
  }
  // 최상단 레이어에 행사 로고 렌더링 (드래그 이동 시 제품/패널 뒤로 숨지 않음)
  renderPromoOverlay();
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
  const [items, setItems] = useState(() => ITEM_INDICES.map(createEmptyItem));
  const [itemMsgs, setItemMsgs] = useState(() => ITEM_INDICES.map(() => ''));
  const [modelDrafts, setModelDrafts] = useState(() => ITEM_INDICES.map(() => null));
  const [modelHints, setModelHints] = useState(() => ITEM_INDICES.map(() => ''));
  const [collapsedItems, setCollapsedItems] = useState(() => ITEM_INDICES.map(() => false));
  const [recStylePref, setRecStylePref] = useState('auto');
  const [pkgName, setPkgName] = useState('');
  const [pkgPrice, setPkgPrice] = useState('');
  const [pkgCash, setPkgCash] = useState('');
  const [pkgCond, setPkgCond] = useState('');
  const [subPkgFee, setSubPkgFee] = useState('');
  const [subPkgMonths, setSubPkgMonths] = useState('72');
  const [subCardDisc, setSubCardDisc] = useState('');
  const [subCardTarget, setSubCardTarget] = useState('');
  const [mixPriceMode, setMixPriceMode] = useState('separate');
  const [subIncludeCare, setSubIncludeCare] = useState(true);
  const [subCareText, setSubCareText] = useState('약정기간 무상수리 · 전문 구독 케어서비스 포함');
  const [subCash, setSubCash] = useState('');
  const [subCond, setSubCond] = useState('');
  const [monthly, setMonthly] = useState(() => ({ ...DEFAULT_MONTHLY }));
  const [mmsg, setMmsg] = useState('');
  const [dlmsg, setDlmsg] = useState('');
  const [savingJpg, setSavingJpg] = useState(false);
  const [imgTick, setImgTick] = useState(0);

  // 통합 POP 디자인 스튜디오 상태 (6테마 × 6배치 × 누끼 × 배경·컬러)
  const themeBgRef = useRef(null);
  const themeBgDataUrlRef = useRef(null);
  const bgFileInputRef = useRef(null);
  const promoLogoImgRef = useRef(null);
  const promoLogoDataUrlRef = useRef(null);
  const promoLogoRawDataUrlRef = useRef(null);
  const promoLogoBoxRef = useRef(null);
  const promoLogoFileInputRef = useRef(null);
  const [themeBgTick, setThemeBgTick] = useState(0);
  const [promoLogoTick, setPromoLogoTick] = useState(0);
  const [autoExtractPromo, setAutoExtractPromo] = useState(true);
  const [isExtractingPromo, setIsExtractingPromo] = useState(false);
  const [promoExtractInfo, setPromoExtractInfo] = useState(null);
  const [promoLogoMode, setPromoLogoMode] = useState('graphic_header'); // 'graphic_header' | 'graphic_headline' | 'graphic_right' | 'graphic_footer' | 'text_badge' | 'none'
  const [promoLogoCutout, setPromoLogoCutout] = useState(true);
  const [promoLogoScale, setPromoLogoScale] = useState(100);
  const [promoLogoOffsetX, setPromoLogoOffsetX] = useState(0);
  const [promoLogoOffsetY, setPromoLogoOffsetY] = useState(0);
  const logoDrawRectRef = useRef(null);
  const logoDragRef = useRef(null);
  const [isHoveringLogo, setIsHoveringLogo] = useState(false);
  const [isDraggingLogo, setIsDraggingLogo] = useState(false);
  const [studioTab, setStudioTab] = useState('template'); // 'template' | 'ai' | 'layout' | 'bg'
  const [aiBgPrompt, setAiBgPrompt] = useState('갤러리아 웨딩 럭셔리 골드');
  const [aiCopyTone, setAiCopyTone] = useState('premium');
  const [aiShowroomIdx, setAiShowroomIdx] = useState(0);
  const [aiRoomStyle, setAiRoomStyle] = useState('living');
  const [aiBusy, setAiBusy] = useState(''); // '' | 'bg' | 'copy' | 'showroom' | 'auth'
  const [aiMsg, setAiMsg] = useState('');
  const [aiErr, setAiErr] = useState('');
  const [aiPaidPassword, setAiPaidPassword] = useState(() => {
    try {
      return sessionStorage.getItem(POP_AI_SESSION_KEY) || '';
    } catch (_) {
      return '';
    }
  });
  const [aiUnlocked, setAiUnlocked] = useState(() => {
    try {
      return Boolean(sessionStorage.getItem(POP_AI_SESSION_KEY));
    } catch (_) {
      return false;
    }
  });
  const [aiPwInput, setAiPwInput] = useState('');
  const [showAiPw, setShowAiPw] = useState(false);
  const aiPwInputRef = useRef(null);
  const [designTheme, setDesignTheme] = useState('classic');
  const [layoutMode, setLayoutMode] = useState('grid');
  const [headlineStyle, setHeadlineStyle] = useState('bold');
  const [badgeSticker, setBadgeSticker] = useState('auto');
  const [showNoPhoto, setShowNoPhoto] = useState(true);
  const [autoCutout, setAutoCutout] = useState(true);
  const [themePreset, setThemePreset] = useState('');
  const [useBgPaletteTint, setUseBgPaletteTint] = useState(false);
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
  const [popTypeFilter, setPopTypeFilter] = useState('all'); // 'all' | '일반' | '구독' | '혼합'
  const [libModalOpen, setLibModalOpen] = useState(false);
  const libModalOpenRef = useRef(false);
  libModalOpenRef.current = libModalOpen;
  const [previewZoom, setPreviewZoom] = useState(1); // 1 = 기본 보기 (화면 맞춤), 1.25 ~ 3.0 = 확대
  const [zoomModalOpen, setZoomModalOpen] = useState(false);
  const zoomModalOpenRef = useRef(false);
  zoomModalOpenRef.current = zoomModalOpen;
  const [modalZoom, setModalZoom] = useState('fit'); // 'fit' | 0.5 ~ 4.0
  const [loupeEnabled, setLoupeEnabled] = useState(true);
  const [loupeState, setLoupeState] = useState(null); // { left, top } | null
  const [isPanningZoom, setIsPanningZoom] = useState(false);
  const zoomStageRef = useRef(null);
  const zoomCanvasRef = useRef(null);
  const loupeCanvasRef = useRef(null);
  const zoomPanRef = useRef(null);
  const zoomDrawTickRef = useRef(0);
  const [libMsg, setLibMsg] = useState('');
  const [isSyncingLib, setIsSyncingLib] = useState(false);
  const [isSavingPop, setIsSavingPop] = useState(false);

  const creatorLabel =
    (isAdminUser ? '관리자' : '') ||
    (currentUser?.name ? String(currentUser.name).trim() : '') ||
    defaultStaffName ||
    '매니저';

  const asideRef = useRef(null);
  const canvasRef = useRef(null);
  const imagesRef = useRef([null, null, null, null, null]);
  const origImagesRef = useRef([null, null, null, null, null]);
  const imageSourceRef = useRef(ITEM_INDICES.map(() => null)); // 'manual' | 'recalled' | null
  const composingModelRef = useRef(ITEM_INDICES.map(() => false));
  const modelHintTimersRef = useRef(ITEM_INDICES.map(() => null));
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const recallTimersRef = useRef([null, null, null, null, null]);
  const monthlyAutoSaveTimerRef = useRef(null);
  const dirtyMonthlyRef = useRef(false);
  const [hasUnsavedWork, setHasUnsavedWork] = useState(false);
  const [draftMsg, setDraftMsg] = useState('');
  const [activePopCreator, setActivePopCreator] = useState('');
  const [deleteAuthModal, setDeleteAuthModal] = useState(null);
  const [showFreeAiGuide, setShowFreeAiGuide] = useState(false);
  const [showCloseConfirm, setShowCloseConfirm] = useState(false);
  const [historyMeta, setHistoryMeta] = useState({ canUndo: false, canRedo: false });
  const pendingDeletesRef = useRef([]);
  const deleteAuthModalRef = useRef(null);
  deleteAuthModalRef.current = deleteAuthModal;
  const showFreeAiGuideRef = useRef(false);
  showFreeAiGuideRef.current = showFreeAiGuide;
  const showCloseConfirmRef = useRef(false);
  showCloseConfirmRef.current = showCloseConfirm;
  const historyStackRef = useRef([]);
  const historyIdxRef = useRef(-1);
  const isRestoringHistoryRef = useRef(false);
  const historyTimerRef = useRef(null);
  const undoRef = useRef(null);
  const redoRef = useRef(null);
  const hasUnsavedWorkRef = useRef(false);
  const draftHydratedRef = useRef(false);
  const skipNextDraftMarkRef = useRef(false);
  const draftSaveTimerRef = useRef(null);
  const saveDraftNowRef = useRef(null);
  const clearStoredDraftRef = useRef(null);
  const applyDraftSnapshotRef = useRef(null);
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

  const requestClosePop = useCallback(() => {
    if (hasUnsavedWorkRef.current) {
      setShowCloseConfirm(true);
      return;
    }
    if (onClose) onClose();
  }, [onClose]);

  const handleSaveDraftAndClose = useCallback(async () => {
    setShowCloseConfirm(false);
    if (saveDraftNowRef.current) {
      await saveDraftNowRef.current().catch(() => {});
    }
    if (onClose) onClose();
  }, [onClose]);

  const handleDiscardAndClose = useCallback(async () => {
    setShowCloseConfirm(false);
    if (clearStoredDraftRef.current) {
      await clearStoredDraftRef.current().catch(() => {});
    } else {
      if (draftSaveTimerRef.current) {
        clearTimeout(draftSaveTimerRef.current);
        draftSaveTimerRef.current = null;
      }
      hasUnsavedWorkRef.current = false;
      setHasUnsavedWork(false);
      if (dbRef.current) {
        await idbOp(dbRef.current, 'readwrite', (s) => s.delete(DRAFT_POP_KEY)).catch(() => {});
      }
    }
    if (onClose) onClose();
  }, [onClose]);

  // ESC 키로 닫기, Ctrl+Z/Y 되돌리기/다시하기, 이탈 확인 & 모달 오픈 중 배경 스크롤 방지
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (showCloseConfirmRef.current) {
          setShowCloseConfirm(false);
          return;
        }
        if (showFreeAiGuideRef.current) {
          setShowFreeAiGuide(false);
          return;
        }
        if (deleteAuthModalRef.current) {
          setDeleteAuthModal(null);
          return;
        }
        if (zoomModalOpenRef.current) {
          setZoomModalOpen(false);
          setLoupeState(null);
          return;
        }
        if (libModalOpenRef.current) {
          setLibModalOpen(false);
          return;
        }
        requestClosePop();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const key = String(e.key || '').toLowerCase();
        if (key === 'z' || key === 'y') {
          const tgt = e.target;
          const tag = tgt?.tagName ? String(tgt.tagName).toUpperCase() : '';
          const type = tgt?.type ? String(tgt.type).toLowerCase() : '';
          const isTextEditing =
            tag === 'TEXTAREA' ||
            (tag === 'INPUT' &&
              !['checkbox', 'radio', 'button', 'submit', 'color', 'range', 'file'].includes(type));
          if (isTextEditing) return;
          if (key === 'z' && !e.shiftKey) {
            e.preventDefault();
            if (undoRef.current) undoRef.current();
          } else {
            e.preventDefault();
            if (redoRef.current) redoRef.current();
          }
        }
      }
    };
    const onBeforeUnload = (e) => {
      if (!hasUnsavedWorkRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('beforeunload', onBeforeUnload);
      recallTimersRef.current.forEach((t) => t && clearTimeout(t));
      modelHintTimersRef.current.forEach((t) => t && clearTimeout(t));
      if (monthlyAutoSaveTimerRef.current) clearTimeout(monthlyAutoSaveTimerRef.current);
      if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current);
      if (historyTimerRef.current) clearTimeout(historyTimerRef.current);
    };
  }, [requestClosePop]);

  // 좌측 메뉴 부드러운 감속 휠 스크롤 (노트북 마우스 휠 급점프 방지)
  useEffect(() => {
    const asideEl = asideRef.current;
    if (!asideEl) return;
    let targetTop = asideEl.scrollTop;
    let rafId = 0;

    const stepAnim = () => {
      const cur = asideEl.scrollTop;
      const diff = targetTop - cur;
      if (Math.abs(diff) < 0.6) {
        asideEl.scrollTop = targetTop;
        rafId = 0;
        return;
      }
      asideEl.scrollTop = cur + diff * 0.22;
      rafId = requestAnimationFrame(stepAnim);
    };

    const onWheel = (e) => {
      if (e.ctrlKey) return;
      // 중첩 스크롤 영역(textarea, 저장목록 등)에 남은 스크롤이 있으면 기본 동작 유지
      let node = e.target;
      while (node && node !== asideEl) {
        if (node.tagName === 'TEXTAREA' || node.classList?.contains('pop-saved-list')) {
          const canScroll = node.scrollHeight > node.clientHeight + 1;
          if (
            canScroll &&
            ((e.deltaY < 0 && node.scrollTop > 0) ||
              (e.deltaY > 0 && node.scrollTop + node.clientHeight < node.scrollHeight - 1))
          ) {
            return;
          }
        }
        node = node.parentElement;
      }

      const maxScroll = Math.max(0, asideEl.scrollHeight - asideEl.clientHeight);
      if (maxScroll <= 0) return;

      e.preventDefault();
      let raw = e.deltaY;
      if (e.deltaMode === 1) raw = e.deltaY * 18;
      else if (e.deltaMode === 2) raw = e.deltaY * asideEl.clientHeight * 0.5;

      const step = Math.abs(raw) >= 48 ? clamp(raw * 0.42, -56, 56) : raw * 0.65;
      const base = rafId ? targetTop : asideEl.scrollTop;
      targetTop = clamp(base + step, 0, maxScroll);
      if (!rafId) {
        rafId = requestAnimationFrame(stepAnim);
      }
    };

    const onScroll = () => {
      if (!rafId) {
        targetTop = asideEl.scrollTop;
      }
    };

    asideEl.addEventListener('wheel', onWheel, { passive: false });
    asideEl.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      asideEl.removeEventListener('wheel', onWheel);
      asideEl.removeEventListener('scroll', onScroll);
    };
  }, []);

  const isPopOwnedByCurrentUser = useCallback(
    (ownerName) => {
      if (isAdminUser) return true;
      const owner = String(ownerName || '').trim();
      const me = String(creatorLabel || '').trim();
      return Boolean(owner && me && owner === me);
    },
    [isAdminUser, creatorLabel]
  );

  const canOverwriteActivePop = !activePopId || isPopOwnedByCurrentUser(activePopCreator);

  const persistPendingDeletes = useCallback(async (ids) => {
    const uniq = Array.from(new Set((Array.isArray(ids) ? ids : []).filter(Boolean)));
    pendingDeletesRef.current = uniq;
    if (dbRef.current) {
      await idbOp(dbRef.current, 'readwrite', (s) => s.put(uniq, PENDING_POP_DELETES_KEY)).catch(() => {});
    }
    return uniq;
  }, []);

  const loadCloudPops = useCallback(async (silent = true) => {
    setIsSyncingLib(true);
    try {
      let pending = [...pendingDeletesRef.current];
      if (dbRef.current) {
        const stored = await idbOp(dbRef.current, 'readonly', (s) => s.get(PENDING_POP_DELETES_KEY)).catch(() => null);
        if (Array.isArray(stored)) {
          pending = Array.from(new Set([...pending, ...stored].filter(Boolean)));
          pendingDeletesRef.current = pending;
        }
      }

      let flushedCount = 0;
      const remainingPending = [];
      for (const delId of pending) {
        const delRes = await deleteCloudPopDesign(delId).catch(() => ({ success: false }));
        if (delRes && delRes.success) {
          flushedCount += 1;
        } else {
          remainingPending.push(delId);
        }
      }
      if (pending.length > 0) {
        await persistPendingDeletes(remainingPending);
      }

      const res = await fetchCloudPopDesigns();
      if (res.success) {
        const pendingSet = new Set(remainingPending);
        const list = (res.data || []).filter((p) => !pendingSet.has(p.id));
        setCloudPops(list);
        setCloudOnline(true);
        if (flushedCount > 0) {
          setLibMsg(`☁️ 오프라인 예약 삭제 ${flushedCount}건 반영 · 보관함 동기화 완료 (${list.length}건)`);
        } else if (!silent) {
          setLibMsg(`☁️ POP 보관함 동기화 완료 (${list.length}건)`);
        }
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
  }, [persistPendingDeletes]);

  // IndexedDB 초기화 및 저장된 이달의 행사 + 로컬 백업/팀 공유 POP 보관함 + 임시저장 복원
  useEffect(() => {
    let active = true;
    let hydrateTimer = null;
    const dbPromise = openJinjuPopDb();
    dbRef.current = dbPromise;

    (async () => {
      try {
        const [monthlyRes, popsRes, bgRes, pendingDelRes] = await Promise.allSettled([
          idbOp(dbPromise, 'readonly', (s) => s.get('settings/monthly')),
          idbOp(dbPromise, 'readonly', (s) => s.get(SAVED_POPS_KEY)),
          idbOp(dbPromise, 'readonly', (s) => s.get('settings/themeBg')),
          idbOp(dbPromise, 'readonly', (s) => s.get(PENDING_POP_DELETES_KEY))
        ]);

        if (!active) return;

        const loadedPendingDeletes =
          pendingDelRes.status === 'fulfilled' && Array.isArray(pendingDelRes.value)
            ? pendingDelRes.value.filter(Boolean)
            : [];
        pendingDeletesRef.current = loadedPendingDeletes;
        const pendingSet = new Set(loadedPendingDeletes);

        if (monthlyRes.status === 'fulfilled') {
          const d = monthlyRes.value;
          if (d && !dirtyMonthlyRef.current) {
            setMonthly((prev) => {
              const next = { ...prev };
              for (const k in MF) {
                if (typeof d[k] === 'string') {
                  if (k === 'notice') {
                    const trimmed = d[k].trim();
                    next[k] = !trimmed || trimmed === LEGACY_DEFAULT_NOTICE ? DEFAULT_LEGAL_NOTICE : d[k];
                  } else {
                    next[k] = d[k];
                  }
                }
              }
              return next;
            });
          }
        } else {
          setMmsg('저장된 이달 내용을 불러오지 못했습니다.');
        }

        if (popsRes.status === 'fulfilled' && Array.isArray(popsRes.value)) {
          setLocalPops(popsRes.value.filter((p) => !pendingSet.has(p.id)));
        }

        if (bgRes.status === 'fulfilled' && bgRes.value) {
          const bgData = bgRes.value;
          if (POP_DESIGN_THEMES.some((dt) => dt.id === bgData.designTheme)) setDesignTheme(bgData.designTheme);
          const migratedBgLayout = bgData.layoutMode === 'zigzag' ? 'showroom_vip' : bgData.layoutMode;
          if (POP_LAYOUT_MODES.some((lm) => lm.id === migratedBgLayout)) setLayoutMode(migratedBgLayout);
          if (POP_HEADLINE_STYLES.some((hs) => hs.id === bgData.headlineStyle)) setHeadlineStyle(bgData.headlineStyle);
          if (POP_BADGE_STICKERS.some((bs) => bs.id === bgData.badgeSticker)) setBadgeSticker(bgData.badgeSticker);
          if (typeof bgData.showNoPhoto === 'boolean') setShowNoPhoto(bgData.showNoPhoto);
          if (typeof bgData.autoCutout === 'boolean') setAutoCutout(bgData.autoCutout);
          if (typeof bgData.preset === 'string') setThemePreset(bgData.preset);
          if (typeof bgData.useBgPaletteTint === 'boolean') setUseBgPaletteTint(bgData.useBgPaletteTint);
          if (['graphic_header', 'graphic_headline', 'graphic_right', 'graphic_footer', 'text_badge', 'none'].includes(bgData.promoLogoMode)) {
            setPromoLogoMode(bgData.promoLogoMode);
          }
          if (typeof bgData.promoLogoCutout === 'boolean') setPromoLogoCutout(bgData.promoLogoCutout);
          if (typeof bgData.promoLogoScale === 'number') setPromoLogoScale(bgData.promoLogoScale);
          if (typeof bgData.promoLogoOffsetX === 'number') setPromoLogoOffsetX(bgData.promoLogoOffsetX);
          if (typeof bgData.promoLogoOffsetY === 'number') setPromoLogoOffsetY(bgData.promoLogoOffsetY);
          if (Array.isArray(bgData.promoLogoBox) && bgData.promoLogoBox.length === 4) {
            promoLogoBoxRef.current = bgData.promoLogoBox;
          }
          if (bgData.promoLogoDataUrl) {
            try {
              const logoImg = await loadImg(bgData.promoLogoDataUrl);
              if (!active) return;
              let finalLogoImg = logoImg;
              let finalLogoUrl = bgData.promoLogoDataUrl;
              if (bgData.promoLogoCutout !== false) {
                const repaired = extractLogoFromImageWithStatus(logoImg, [0, 0, 1000, 1000], true);
                if (repaired.applied && repaired.dataUrl) {
                  try {
                    const repairedImg = await loadImg(repaired.dataUrl);
                    if (!active) return;
                    promoLogoRawDataUrlRef.current = bgData.promoLogoDataUrl;
                    finalLogoImg = repairedImg;
                    finalLogoUrl = repaired.dataUrl;
                    idbOp(dbRef.current, 'readwrite', (s) =>
                      s.put({ ...bgData, promoLogoDataUrl: repaired.dataUrl }, 'settings/themeBg')
                    ).catch(() => {});
                  } catch (_) {}
                }
              }
              promoLogoImgRef.current = finalLogoImg;
              promoLogoDataUrlRef.current = finalLogoUrl;
              setPromoLogoTick((t) => t + 1);
            } catch (_) {}
          }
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
        }

        const draft = await idbOp(dbPromise, 'readonly', (s) => s.get(DRAFT_POP_KEY)).catch(() => null);
        if (active && draft?.data && snapshotHasMeaningfulWork(draft.data, draft.title)) {
          if (applyDraftSnapshotRef.current) {
            await applyDraftSnapshotRef.current(draft);
          }
        }
      } finally {
        hydrateTimer = setTimeout(() => {
          if (active) draftHydratedRef.current = true;
        }, 80);
      }
    })();

    loadCloudPops(true);

    const handleOnline = () => {
      loadCloudPops(true);
    };
    window.addEventListener('online', handleOnline);

    return () => {
      active = false;
      if (hydrateTimer) clearTimeout(hydrateTimer);
      window.removeEventListener('online', handleOnline);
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
    subCardTarget,
    mixPriceMode,
    subIncludeCare,
    subCareText,
    subCash,
    subCond,
    designTheme,
    layoutMode,
    headlineStyle,
    badgeSticker,
    showNoPhoto,
    autoCutout,
    themePreset,
    useBgPaletteTint,
    themeBgStyle,
    themeBgBlur,
    themeBgDim,
    themeBgFit,
    themePalette,
    promoLogoMode,
    promoLogoCutout,
    promoLogoScale,
    promoLogoOffsetX,
    promoLogoOffsetY
  };

  // 실시간 미리보기 캔버스 렌더링 + 폰트 로드 후 선명 재렌더
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const renderW = previewZoom > 1 ? 2376 : 1188;
    const myTick = ++drawTickRef.current;
    const meta = { logoRect: null };
    drawPopCanvas(cv, renderW, currentState, imagesRef.current, themeBgRef.current, promoLogoImgRef.current, meta);
    logoDrawRectRef.current = meta.logoRect;

    const sampleText =
      JSON.stringify([
        monthly,
        STORE,
        items.map((i) => i.name),
        pkgName,
        pkgCond,
        subCond,
        subCardTarget,
        subCareText
      ]) +
      '촬영금지이달의혜택삼성스토어진주갤러리아패키지구독포함제휴카드청구할인무상수리전문케어서비스캐시백반영시월구독개월총납입액일반구매품목별기간이다릅니다납부원대행사기간제품이미지원정상가합계우리매장준비특별대비할인카드할인전이용료실적통합실부담총유의사항법적고지매장전산최종계약서기준';
    loadNotoFonts(sampleText).then(() => {
      if (myTick === drawTickRef.current && canvasRef.current) {
        const meta2 = { logoRect: null };
        drawPopCanvas(canvasRef.current, renderW, currentState, imagesRef.current, themeBgRef.current, promoLogoImgRef.current, meta2);
        logoDrawRectRef.current = meta2.logoRect;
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
    subCardTarget,
    mixPriceMode,
    subIncludeCare,
    subCareText,
    subCash,
    subCond,
    designTheme,
    layoutMode,
    headlineStyle,
    badgeSticker,
    showNoPhoto,
    autoCutout,
    themePreset,
    useBgPaletteTint,
    themeBgStyle,
    themeBgBlur,
    themeBgDim,
    themeBgFit,
    themePalette,
    promoLogoMode,
    promoLogoCutout,
    promoLogoScale,
    promoLogoOffsetX,
    promoLogoOffsetY,
    promoLogoTick,
    themeBgTick,
    imgTick,
    previewZoom
  ]);

  // 고화질 돋보기 팝업 캔버스 렌더링 (2376px 초선명 A3)
  useEffect(() => {
    if (!zoomModalOpen) return;
    const cv = zoomCanvasRef.current;
    if (!cv) return;
    const myTick = ++zoomDrawTickRef.current;
    drawPopCanvas(cv, 2376, currentState, imagesRef.current, themeBgRef.current, promoLogoImgRef.current);

    const sampleText =
      JSON.stringify([
        monthly,
        STORE,
        items.map((i) => i.name),
        pkgName,
        pkgCond,
        subCond,
        subCardTarget,
        subCareText
      ]) +
      '촬영금지이달의혜택삼성스토어진주갤러리아패키지구독포함제휴카드청구할인무상수리전문케어서비스캐시백반영시월구독개월총납입액일반구매품목별기간이다릅니다납부원대행사기간제품이미지원정상가합계우리매장준비특별대비할인카드할인전이용료실적통합실부담총유의사항법적고지매장전산최종계약서기준';
    loadNotoFonts(sampleText).then(() => {
      if (myTick === zoomDrawTickRef.current && zoomCanvasRef.current) {
        drawPopCanvas(zoomCanvasRef.current, 2376, currentState, imagesRef.current, themeBgRef.current, promoLogoImgRef.current);
      }
    });
  }, [
    zoomModalOpen,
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
    subCardTarget,
    mixPriceMode,
    subIncludeCare,
    subCareText,
    subCash,
    subCond,
    designTheme,
    layoutMode,
    headlineStyle,
    badgeSticker,
    showNoPhoto,
    autoCutout,
    themePreset,
    useBgPaletteTint,
    themeBgStyle,
    themeBgBlur,
    themeBgDim,
    themeBgFit,
    themePalette,
    promoLogoMode,
    promoLogoCutout,
    promoLogoScale,
    promoLogoOffsetX,
    promoLogoOffsetY,
    promoLogoTick,
    themeBgTick,
    imgTick
  ]);

  const openZoomModal = () => {
    setModalZoom('fit');
    setLoupeEnabled(true);
    setLoupeState(null);
    setIsPanningZoom(false);
    zoomPanRef.current = null;
    setZoomModalOpen(true);
  };

  const handleZoomCanvasMouseMove = (e) => {
    if (zoomPanRef.current && zoomStageRef.current) {
      zoomStageRef.current.scrollLeft = zoomPanRef.current.scrollLeft - (e.clientX - zoomPanRef.current.startX);
      zoomStageRef.current.scrollTop = zoomPanRef.current.scrollTop - (e.clientY - zoomPanRef.current.startY);
      return;
    }
    if (!loupeEnabled || !zoomCanvasRef.current || !loupeCanvasRef.current) {
      if (loupeState) setLoupeState(null);
      return;
    }
    const srcCv = zoomCanvasRef.current;
    const rect = srcCv.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) {
      if (loupeState) setLoupeState(null);
      return;
    }

    const loupeSize = 224;
    const zoomFactor = 2.8;
    const srcScaleX = srcCv.width / rect.width;
    const srcScaleY = srcCv.height / rect.height;
    const srcX = (e.clientX - rect.left) * srcScaleX;
    const srcY = (e.clientY - rect.top) * srcScaleY;
    const sampleW = (loupeSize / zoomFactor) * srcScaleX;
    const sampleH = (loupeSize / zoomFactor) * srcScaleY;

    const lCtx = loupeCanvasRef.current.getContext('2d');
    if (lCtx) {
      lCtx.save();
      lCtx.fillStyle = '#0b1438';
      lCtx.fillRect(0, 0, loupeSize, loupeSize);

      const reqSx = srcX - sampleW / 2;
      const reqSy = srcY - sampleH / 2;
      const sx = Math.max(0, reqSx);
      const sy = Math.max(0, reqSy);
      const ex = Math.min(srcCv.width, reqSx + sampleW);
      const ey = Math.min(srcCv.height, reqSy + sampleH);
      const sw = ex - sx;
      const sh = ey - sy;
      if (sw > 0 && sh > 0) {
        const dx = ((sx - reqSx) / sampleW) * loupeSize;
        const dy = ((sy - reqSy) / sampleH) * loupeSize;
        const dw = (sw / sampleW) * loupeSize;
        const dh = (sh / sampleH) * loupeSize;
        lCtx.drawImage(srcCv, sx, sy, sw, sh, dx, dy, dw, dh);
      }

      // 미세 십자 가이드
      const mid = loupeSize / 2;
      lCtx.strokeStyle = 'rgba(227, 194, 122, 0.7)';
      lCtx.lineWidth = 1;
      lCtx.beginPath();
      lCtx.moveTo(mid - 10, mid);
      lCtx.lineTo(mid + 10, mid);
      lCtx.moveTo(mid, mid - 10);
      lCtx.lineTo(mid, mid + 10);
      lCtx.stroke();

      // 하단 배율 태그
      lCtx.fillStyle = 'rgba(11, 20, 56, 0.86)';
      drawBox(lCtx, mid - 24, loupeSize - 24, 48, 17, 8.5);
      lCtx.fill();
      lCtx.fillStyle = '#f0d9a8';
      lCtx.font = `900 10.5px ${FONT_STACK}`;
      lCtx.textAlign = 'center';
      lCtx.textBaseline = 'middle';
      lCtx.fillText(`${zoomFactor.toFixed(1)}×`, mid, loupeSize - 15.5);
      lCtx.restore();
    }

    const half = loupeSize / 2;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
    const left = clamp(e.clientX - half, 8, Math.max(8, vw - loupeSize - 8));
    const top = clamp(e.clientY - half, 8, Math.max(8, vh - loupeSize - 8));
    setLoupeState({ left, top });
  };

  const handleZoomStageMouseDown = (e) => {
    if (e.button !== 0 || modalZoom === 'fit' || !zoomStageRef.current) return;
    e.preventDefault();
    zoomPanRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: zoomStageRef.current.scrollLeft,
      scrollTop: zoomStageRef.current.scrollTop
    };
    setIsPanningZoom(true);
    setLoupeState(null);
  };

  const handleZoomStageMouseUp = () => {
    if (!zoomPanRef.current) return;
    zoomPanRef.current = null;
    setIsPanningZoom(false);
  };

  const handleZoomStageWheel = (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    const cur = modalZoom === 'fit' ? 1 : Number(modalZoom);
    const step = e.deltaY < 0 ? 0.25 : -0.25;
    setModalZoom(clamp(+(cur + step).toFixed(2), 0.5, 4.0));
  };

  const recallByModel = useCallback(
    async (idx, modelVal) => {
      const k = modelKey(modelVal);
      if (!dbRef.current || !validModelKey(k)) return;
      if (imageSourceRef.current[idx] === 'manual' && imagesRef.current[idx]) return;
      try {
        const d = await idbOp(dbRef.current, 'readonly', (s) => s.get(`models/${k}`));
        if (!d || itemsRef.current[idx]?.model !== modelVal) return;
        if (imageSourceRef.current[idx] === 'manual' && imagesRef.current[idx]) return;
        const dataUrl = await idbOp(dbRef.current, 'readonly', (s) => s.get(`asset/${d.assetId}`));
        if (!dataUrl || itemsRef.current[idx]?.model !== modelVal) return;
        if (imageSourceRef.current[idx] === 'manual' && imagesRef.current[idx]) return;
        const img = await loadImg(dataUrl);
        if (itemsRef.current[idx]?.model !== modelVal) return;
        if (imageSourceRef.current[idx] === 'manual' && imagesRef.current[idx]) return;
        imagesRef.current[idx] = img;
        origImagesRef.current[idx] = null;
        imageSourceRef.current[idx] = 'recalled';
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

  const flashModelHint = useCallback((idx, text, ms = 3200) => {
    setModelHints((prev) => {
      if (prev[idx] === text) return prev;
      const next = [...prev];
      next[idx] = text;
      return next;
    });
    if (modelHintTimersRef.current[idx]) clearTimeout(modelHintTimersRef.current[idx]);
    modelHintTimersRef.current[idx] = setTimeout(() => {
      setModelHints((prev) => {
        if (!prev[idx]) return prev;
        const next = [...prev];
        next[idx] = '';
        return next;
      });
    }, ms);
  }, []);

  const sanitizeModelCode = (raw, opts) => sanitizeModelCodeWithMeta(raw, opts).clean;

  const handleItemChange = (idx, key, val) => {
    const nextVal = key === 'model' ? sanitizeModelCode(val) : val;
    if (key === 'model') {
      const prevModel = itemsRef.current[idx]?.model ?? '';
      if (nextVal === prevModel) return;
    }
    setItems((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], [key]: nextVal };
      return next;
    });
    if (key === 'model') {
      if (imageSourceRef.current[idx] === 'recalled') {
        imagesRef.current[idx] = null;
        origImagesRef.current[idx] = null;
        imageSourceRef.current[idx] = null;
        setImgTick((t) => t + 1);
        setItemMsg(idx, '');
      }
      if (recallTimersRef.current[idx]) clearTimeout(recallTimersRef.current[idx]);
      recallTimersRef.current[idx] = setTimeout(() => recallByModel(idx, nextVal), 600);
    }
  };

  const commitModelInput = (idx, raw, el, { convertHangul = true } = {}) => {
    const rawStr = String(raw ?? '');
    const rawCaret = typeof el?.selectionStart === 'number' ? el.selectionStart : rawStr.length;
    const { clean, convertedHangul, strippedSpecial } = sanitizeModelCodeWithMeta(rawStr, { convertHangul });
    const nextCaret = sanitizeModelCodeWithMeta(rawStr.slice(0, rawCaret), { convertHangul }).clean.length;
    setModelDrafts((prev) => (prev[idx] === null ? prev : prev.map((v, k) => (k === idx ? null : v))));
    handleItemChange(idx, 'model', clean);
    if (el && (rawCaret < rawStr.length || convertedHangul || strippedSpecial)) {
      requestAnimationFrame(() => {
        try {
          if (document.activeElement === el) el.setSelectionRange(nextCaret, nextCaret);
        } catch (_) {}
      });
    }
    if (convertedHangul) {
      flashModelHint(idx, '🔤 한글 자판 입력을 영문 모델명으로 자동 변환했습니다.');
    } else if (strippedSpecial) {
      flashModelHint(idx, 'ℹ️ 모델명은 영문 대문자·숫자·하이픈(-)만 입력됩니다.');
    }
  };

  const handleSwapItems = (idxA, idxB) => {
    if (idxA === idxB || idxA < 0 || idxB < 0 || idxA >= count || idxB >= count) return;
    [idxA, idxB].forEach((k) => {
      if (recallTimersRef.current[k]) {
        clearTimeout(recallTimersRef.current[k]);
        recallTimersRef.current[k] = null;
      }
    });
    setItems((prev) => {
      const next = [...prev];
      const tmp = next[idxA];
      next[idxA] = next[idxB];
      next[idxB] = tmp;
      return next;
    });
    setItemMsgs((prev) => {
      const next = [...prev];
      const tmp = next[idxA];
      next[idxA] = next[idxB];
      next[idxB] = tmp;
      return next;
    });
    setCollapsedItems((prev) => {
      const next = [...prev];
      const tmp = next[idxA];
      next[idxA] = next[idxB];
      next[idxB] = tmp;
      return next;
    });
    const tmpImg = imagesRef.current[idxA];
    imagesRef.current[idxA] = imagesRef.current[idxB];
    imagesRef.current[idxB] = tmpImg;
    const tmpOrig = origImagesRef.current[idxA];
    origImagesRef.current[idxA] = origImagesRef.current[idxB];
    origImagesRef.current[idxB] = tmpOrig;
    const tmpSrc = imageSourceRef.current[idxA];
    imageSourceRef.current[idxA] = imageSourceRef.current[idxB];
    imageSourceRef.current[idxB] = tmpSrc;
    setModelDrafts(ITEM_INDICES.map(() => null));
    setImgTick((t) => t + 1);
  };

  const handleReorderItems = (newOrder) => {
    if (!Array.isArray(newOrder) || newOrder.length !== count) return;
    const isSame = newOrder.every((origIdx, pos) => origIdx === pos);
    if (isSame) return;
    const isValidPerm = new Set(newOrder).size === count && newOrder.every((idx) => idx >= 0 && idx < count);
    if (!isValidPerm) return;
    for (let k = 0; k < count; k += 1) {
      if (recallTimersRef.current[k]) {
        clearTimeout(recallTimersRef.current[k]);
        recallTimersRef.current[k] = null;
      }
    }
    const permute = (arr) => {
      const next = [...arr];
      newOrder.forEach((origIdx, pos) => {
        next[pos] = arr[origIdx];
      });
      return next;
    };
    setItems((prev) => permute(prev));
    setItemMsgs((prev) => permute(prev));
    setCollapsedItems((prev) => permute(prev));
    imagesRef.current = permute(imagesRef.current);
    origImagesRef.current = permute(origImagesRef.current);
    imageSourceRef.current = permute(imageSourceRef.current);
    setModelDrafts(ITEM_INDICES.map(() => null));
    setImgTick((t) => t + 1);
    setThemeBgMsg('🔀 사진 비율(세로·가로)에 맞춰 슬롯 순서를 정렬했습니다.');
  };

  const handlePromoteItemToMain = (idx) => {
    if (idx > 0) handleSwapItems(idx, 0);
  };

  const handleMoveItem = (idx, dir) => {
    handleSwapItems(idx, idx + dir);
  };

  const toggleItemCollapsed = (idx) => {
    setCollapsedItems((prev) => {
      const next = [...prev];
      next[idx] = !next[idx];
      return next;
    });
  };

  const allActiveCollapsed = collapsedItems.slice(0, count).every(Boolean);
  const handleToggleAllCollapsed = () => {
    const nextVal = !allActiveCollapsed;
    setCollapsedItems((prev) => {
      const next = [...prev];
      for (let i = 0; i < count; i += 1) next[i] = nextVal;
      return next;
    });
  };

  const countLayoutRec = analyzePopComposition(
    items,
    count,
    recStylePref,
    imagesRef.current,
    autoCutout,
    layoutMode
  );
  const handleSelectLayoutMode = (nextMode) => {
    setLayoutMode(nextMode);
    persistThemeBg({ layoutMode: nextMode });
    const lm = POP_LAYOUT_MODES.find((m) => m.id === nextMode);
    if (lm) {
      setThemeBgMsg(`📐 ${count}개 구성에 '${lm.label}' 배치를 적용했습니다.`);
    }
  };

  const recPickIdx = countLayoutRec.picks.indexOf(layoutMode);
  const nextRecIdx = recPickIdx === -1 ? 0 : (recPickIdx + 1) % countLayoutRec.picks.length;
  const recCycleLabel =
    recPickIdx === -1
      ? `✨ 추천 적용 (1/${countLayoutRec.picks.length})`
      : nextRecIdx === 0
        ? `✨ 1순위 다시 보기 (1/${countLayoutRec.picks.length})`
        : `✨ 다음 추천 보기 (${nextRecIdx + 1}/${countLayoutRec.picks.length})`;

  const handleCycleRecommendedLayout = () => {
    const picks = countLayoutRec.picks;
    const cur = picks.indexOf(layoutMode);
    const next = cur === -1 ? 0 : (cur + 1) % picks.length;
    const nextMode = picks[next];
    setLayoutMode(nextMode);
    persistThemeBg({ layoutMode: nextMode });
    const lm = POP_LAYOUT_MODES.find((m) => m.id === nextMode);
    if (lm) {
      setThemeBgMsg(`✨ ${count}개 추천 (${next + 1}/${picks.length}): '${lm.label}' 배치를 적용했습니다.`);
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
      origImagesRef.current[idx] = null;
      imageSourceRef.current[idx] = 'manual';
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
      designTheme: overrides.designTheme !== undefined ? overrides.designTheme : designTheme,
      layoutMode: overrides.layoutMode !== undefined ? overrides.layoutMode : layoutMode,
      headlineStyle: overrides.headlineStyle !== undefined ? overrides.headlineStyle : headlineStyle,
      badgeSticker: overrides.badgeSticker !== undefined ? overrides.badgeSticker : badgeSticker,
      showNoPhoto: overrides.showNoPhoto !== undefined ? overrides.showNoPhoto : showNoPhoto,
      autoCutout: overrides.autoCutout !== undefined ? overrides.autoCutout : autoCutout,
      preset: overrides.preset !== undefined ? overrides.preset : themePreset,
      useBgPaletteTint: overrides.useBgPaletteTint !== undefined ? overrides.useBgPaletteTint : useBgPaletteTint,
      style: overrides.style !== undefined ? overrides.style : themeBgStyle,
      blur: overrides.blur !== undefined ? overrides.blur : themeBgBlur,
      dim: overrides.dim !== undefined ? overrides.dim : themeBgDim,
      fit: overrides.fit !== undefined ? overrides.fit : themeBgFit,
      palette: overrides.palette !== undefined ? overrides.palette : themePalette,
      promoLogoDataUrl: overrides.promoLogoDataUrl !== undefined ? overrides.promoLogoDataUrl : promoLogoDataUrlRef.current,
      promoLogoBox: overrides.promoLogoBox !== undefined ? overrides.promoLogoBox : promoLogoBoxRef.current,
      promoLogoMode: overrides.promoLogoMode !== undefined ? overrides.promoLogoMode : promoLogoMode,
      promoLogoCutout: overrides.promoLogoCutout !== undefined ? overrides.promoLogoCutout : promoLogoCutout,
      promoLogoScale: overrides.promoLogoScale !== undefined ? overrides.promoLogoScale : promoLogoScale,
      promoLogoOffsetX: overrides.promoLogoOffsetX !== undefined ? overrides.promoLogoOffsetX : promoLogoOffsetX,
      promoLogoOffsetY: overrides.promoLogoOffsetY !== undefined ? overrides.promoLogoOffsetY : promoLogoOffsetY,
      dataUrl
    };
    try {
      await idbOp(dbRef.current, 'readwrite', (s) => s.put(payload, 'settings/themeBg'));
    } catch (_) {}
  };

  const handleApplyStudioTemplate = async (tpl) => {
    const dt = POP_DESIGN_THEMES.find((d) => d.id === tpl.designTheme) || POP_DESIGN_THEMES[0];
    setDesignTheme(tpl.designTheme);
    setLayoutMode(tpl.layoutMode);
    setHeadlineStyle(tpl.headlineStyle);
    setBadgeSticker(tpl.badgeSticker);
    setAutoCutout(tpl.autoCutout);
    setThemePreset('');
    setUseBgPaletteTint(false);
    const bgOverrides = {
      designTheme: tpl.designTheme,
      layoutMode: tpl.layoutMode,
      headlineStyle: tpl.headlineStyle,
      badgeSticker: tpl.badgeSticker,
      autoCutout: tpl.autoCutout,
      preset: '',
      useBgPaletteTint: false
    };
    if (tpl.clearCustomBg) {
      themeBgRef.current = null;
      themeBgDataUrlRef.current = null;
      setThemePalette(null);
      setPromoExtractInfo(null);
      setThemeBgTick((t) => t + 1);
      bgOverrides.dataUrl = null;
      bgOverrides.palette = null;
    }
    dirtyMonthlyRef.current = true;
    setMonthly((prev) => ({
      ...prev,
      ...(tpl.monthlyPreset || {}),
      gold: dt.accent
    }));
    await persistThemeBg(bgOverrides);
    setThemeBgMsg(
      tpl.monthlyPreset
        ? `⚡ '${tpl.label}' 공식 테마와 1~2월 행사 문구를 적용했습니다.`
        : `⚡ '${tpl.label}' 템플릿을 적용했습니다.`
    );
  };

  const handleAutoRecommendDesign = async () => {
    const calc = calcTotal(items, count, pkgPrice, subPkgFee, subPkgMonths, subCardDisc);
    let pickedId = 'samsung_official';
    if (calc.subs > 0 && calc.gen === 0) {
      pickedId = count >= 3 ? 'ai_sub_club' : 'galleria_vip';
    } else if (calc.pct >= 18 || calc.subPctFinal >= 22) {
      pickedId = 'flash_sale';
    } else if (count >= 5) {
      pickedId = 'wedding_lookbook';
    } else if (count === 4) {
      pickedId = 'modern_catalog';
    } else if (count === 3) {
      pickedId = 'wedding_lookbook';
    } else if (count === 2) {
      pickedId = 'galleria_vip';
    }
    const tpl = POP_STUDIO_TEMPLATES.find((x) => x.id === pickedId) || POP_STUDIO_TEMPLATES[0];
    await handleApplyStudioTemplate({ ...tpl, layoutMode: countLayoutRec.best });
    const lm = POP_LAYOUT_MODES.find((m) => m.id === countLayoutRec.best);
    setThemeBgMsg(
      `✨ ${countLayoutRec.badgeText}(${count}개)에 맞춘 '${tpl.label}' + '${lm ? lm.label : countLayoutRec.best}' 배치를 적용했습니다.`
    );
  };

  const handleSelectPreset = async (presetId) => {
    const presetObj = POP_THEME_PRESETS.find((p) => p.id === presetId);
    if (!presetObj) return;
    setThemePreset(presetId);
    setUseBgPaletteTint(false);
    setThemePalette(null);
    setPromoExtractInfo(null);
    themeBgRef.current = null;
    themeBgDataUrlRef.current = null;
    setThemeBgTick((t) => t + 1);
    dirtyMonthlyRef.current = true;
    setMonthly((prev) => ({ ...prev, gold: presetObj.accent }));
    await persistThemeBg({
      preset: presetId,
      useBgPaletteTint: false,
      palette: null,
      dataUrl: null
    });
    setThemeBgMsg(`🎨 '${presetObj.label}' 배경 컬러를 적용했습니다.`);
  };

  const handleRepairPromoLogoHoles = async () => {
    if (!promoLogoImgRef.current) {
      setThemeBgMsg('보정할 행사 로고 이미지가 없습니다.');
      return;
    }
    const baseImg = themeBgRef.current && promoLogoBoxRef.current ? themeBgRef.current : promoLogoImgRef.current;
    const baseBox = themeBgRef.current && promoLogoBoxRef.current ? promoLogoBoxRef.current : [0, 0, 1000, 1000];
    if (!promoLogoRawDataUrlRef.current && promoLogoDataUrlRef.current) {
      promoLogoRawDataUrlRef.current = promoLogoDataUrlRef.current;
    }
    const repaired = extractLogoFromImageWithStatus(baseImg, baseBox, true);
    if (repaired.applied && repaired.dataUrl) {
      try {
        const img = await loadImg(repaired.dataUrl);
        promoLogoImgRef.current = img;
        promoLogoDataUrlRef.current = repaired.dataUrl;
        setPromoLogoCutout(true);
        setPromoLogoTick((t) => t + 1);
        await persistThemeBg({ promoLogoCutout: true, promoLogoDataUrl: repaired.dataUrl });
        setThemeBgMsg(
          repaired.holesRemoved > 0
            ? `✨ 기존 로고 속 흰 구멍 ${repaired.holesRemoved}곳(ㅇ·ㅁ·ㅍ 등)을 깔끔하게 보정했습니다.`
            : '✨ 로고 배경 투명 누끼(외곽 + ㅇ·ㅁ 내부 구멍)를 보정했습니다.'
        );
        return;
      } catch (_) {}
    }
    setThemeBgMsg('✅ 이미 깔끔하게 누끼 보정된 로고입니다 (추가로 지울 ㅇ·ㅁ 구멍 없음).');
  };

  const handleTogglePromoLogoCutout = async (nextCutout) => {
    setPromoLogoCutout(nextCutout);
    if (themeBgRef.current && promoLogoBoxRef.current) {
      const res = extractLogoFromImageWithStatus(themeBgRef.current, promoLogoBoxRef.current, nextCutout);
      if (res.dataUrl) {
        try {
          const img = await loadImg(res.dataUrl);
          promoLogoImgRef.current = img;
          promoLogoDataUrlRef.current = res.dataUrl;
          setPromoLogoTick((t) => t + 1);
          await persistThemeBg({ promoLogoCutout: nextCutout, promoLogoDataUrl: res.dataUrl });
          setThemeBgMsg(
            nextCutout
              ? '✅ 로고 투명 누끼(외곽 + ㅇ·ㅁ 내부 구멍)를 적용했습니다.'
              : '원본 배경 로고로 전환했습니다.'
          );
          return;
        } catch (_) {}
      }
    }

    // 원본 포스터가 없는 기존 저장/업로드 로고 파일에도 즉시 누끼 보정·복원 동작
    if (nextCutout && promoLogoImgRef.current) {
      if (!promoLogoRawDataUrlRef.current && promoLogoDataUrlRef.current) {
        promoLogoRawDataUrlRef.current = promoLogoDataUrlRef.current;
      }
      const repaired = extractLogoFromImageWithStatus(promoLogoImgRef.current, [0, 0, 1000, 1000], true);
      if (repaired.applied && repaired.dataUrl) {
        try {
          const img = await loadImg(repaired.dataUrl);
          promoLogoImgRef.current = img;
          promoLogoDataUrlRef.current = repaired.dataUrl;
          setPromoLogoTick((t) => t + 1);
          await persistThemeBg({ promoLogoCutout: true, promoLogoDataUrl: repaired.dataUrl });
          setThemeBgMsg('✨ 기존 로고의 누끼 및 내부 구멍(ㅇ·ㅁ 등)을 보정했습니다.');
          return;
        } catch (_) {}
      }
      await persistThemeBg({ promoLogoCutout: true });
      setThemeBgMsg('✅ 로고 투명 누끼가 적용되어 있습니다.');
      return;
    }

    if (!nextCutout && promoLogoRawDataUrlRef.current) {
      try {
        const rawImg = await loadImg(promoLogoRawDataUrlRef.current);
        promoLogoImgRef.current = rawImg;
        promoLogoDataUrlRef.current = promoLogoRawDataUrlRef.current;
        setPromoLogoTick((t) => t + 1);
        await persistThemeBg({ promoLogoCutout: false, promoLogoDataUrl: promoLogoRawDataUrlRef.current });
        setThemeBgMsg('원본 배경 로고로 전환했습니다.');
        return;
      } catch (_) {}
    }

    await persistThemeBg({ promoLogoCutout: nextCutout });
  };

  const handleUploadPromoLogoFile = async (file) => {
    if (!file || !file.type || !file.type.startsWith('image/')) {
      setThemeBgMsg('로고 이미지 파일이 아닙니다.');
      return;
    }
    const url = URL.createObjectURL(file);
    try {
      const rawImg = await loadImg(url);
      const rawUrl = serializePopImage(rawImg, 900);
      promoLogoRawDataUrlRef.current = rawUrl;
      let finalUrl = rawUrl;
      if (promoLogoCutout) {
        const cutRes = extractLogoFromImageWithStatus(rawImg, [0, 0, 1000, 1000], true);
        if (cutRes.applied && cutRes.dataUrl) finalUrl = cutRes.dataUrl;
      }
      const finalImg = await loadImg(finalUrl);
      promoLogoImgRef.current = finalImg;
      promoLogoDataUrlRef.current = finalUrl;
      promoLogoBoxRef.current = null;
      setPromoLogoMode('graphic_header');
      setPromoLogoTick((t) => t + 1);
      await persistThemeBg({
        promoLogoDataUrl: finalUrl,
        promoLogoBox: null,
        promoLogoMode: 'graphic_header'
      });
      setThemeBgMsg('✅ 행사 그래픽 로고 이미지를 적용했습니다.');
    } catch (_) {
      URL.revokeObjectURL(url);
      setThemeBgMsg('로고 이미지를 열 수 없습니다.');
    }
  };

  const handleDeletePromoLogo = async () => {
    promoLogoImgRef.current = null;
    promoLogoDataUrlRef.current = null;
    promoLogoRawDataUrlRef.current = null;
    promoLogoBoxRef.current = null;
    setPromoLogoMode('none');
    setPromoLogoTick((t) => t + 1);
    dirtyMonthlyRef.current = true;
    setMonthly((prev) => ({ ...prev, promoLogo: '' }));
    await persistThemeBg({
      promoLogoDataUrl: null,
      promoLogoBox: null,
      promoLogoMode: 'none'
    });
    setThemeBgMsg('행사 로고를 삭제했습니다.');
  };

  const handleExtractPromoFromBg = async (targetImg = themeBgRef.current, bgPalette = themePalette) => {
    if (!targetImg) {
      setThemeBgMsg('먼저 회사 프로모션·배경 이미지를 첨부해 주세요.');
      return;
    }
    const imageDataUrl = serializePopImage(targetImg, 1024);
    if (!imageDataUrl) {
      setThemeBgMsg('첨부 이미지를 분석용 데이터로 읽지 못했습니다.');
      return;
    }
    setIsExtractingPromo(true);
    setThemeBgMsg('🔍 프로모션 이미지에서 글꼴·컬러(그라데이션)·로고·문구를 자동 추출하는 중...');
    try {
      const res = await callPopAi({
        action: 'extract_promo',
        imageDataUrl,
        currentMonth: monthly.month
      });

      const basePalette = bgPalette || themePalette || extractThemePalette(targetImg);
      const validAiColors = Array.isArray(res.paletteColors)
        ? res.paletteColors.filter((col) => /^#[0-9a-fA-F]{6}$/.test(String(col || '')))
        : [];
      const mergedIsLight =
        res.bgTone === 'light'
          ? true
          : res.bgTone === 'dark'
            ? false
            : Boolean(basePalette?.isLightBg);
      const mergedGradColors =
        validAiColors.length >= 2
          ? validAiColors.slice(0, 3)
          : Array.isArray(basePalette?.gradientColors) && basePalette.gradientColors.length >= 2
            ? basePalette.gradientColors
            : ['#3e75a2', '#66ad7b', '#b3d467'];
      const mergedPalette = {
        ...basePalette,
        isLightBg: mergedIsLight,
        gradientColors: mergedGradColors,
        accentColor: validAiColors[0] || basePalette?.accentColor || '#3e75a2'
      };

      const promoTextJoined = `${res.promoLogo || ''} ${res.headline || ''} ${res.subcopy || ''}`;
      const isSsfPoster = /삼세페|세일\s*페스타|세일페스타|흘러넘7|트리플\s*7|7주년/.test(promoTextJoined);
      let appliedTheme =
        POP_DESIGN_THEMES.some((dt) => dt.id === res.recommendedTheme)
          ? res.recommendedTheme
          : 'classic';
      if (isSsfPoster && mergedIsLight) {
        appliedTheme = 'ssf_7th';
      } else if (mergedIsLight && (appliedTheme === 'classic' || appliedTheme === 'tech')) {
        appliedTheme = mergedGradColors.length >= 2 ? 'ssf_7th' : 'minimal';
      }

      const validHlStyles = POP_HEADLINE_STYLES.map((hs) => hs.id);
      let appliedHeadlineStyle = validHlStyles.includes(res.recommendedHeadlineStyle)
        ? res.recommendedHeadlineStyle
        : '';
      if (!appliedHeadlineStyle) {
        if (appliedTheme === 'ssf_7th' || (mergedIsLight && mergedGradColors.length >= 2)) {
          appliedHeadlineStyle = 'gradient';
        } else if (appliedTheme === 'luxury' || appliedTheme === 'wedding_editorial') {
          appliedHeadlineStyle = 'serif';
        } else if (appliedTheme === 'tech') {
          appliedHeadlineStyle = 'glow';
        } else if (appliedTheme === 'sale') {
          appliedHeadlineStyle = 'ribbon';
        } else {
          appliedHeadlineStyle = 'bold';
        }
      }

      const validBadges = POP_BADGE_STICKERS.map((bs) => bs.id);
      const appliedBadge = validBadges.includes(res.recommendedBadgeSticker)
        ? res.recommendedBadgeSticker
        : badgeSticker;

      dirtyMonthlyRef.current = true;
      setMonthly((prev) => ({
        ...prev,
        promoLogo: res.promoLogo !== undefined && res.promoLogo !== '' ? res.promoLogo : prev.promoLogo,
        headline: res.headline || prev.headline,
        subcopy: res.subcopy || prev.subcopy,
        month: res.month || prev.month,
        period: res.period || prev.period,
        benefits: Array.isArray(res.benefits) && res.benefits.length ? res.benefits.join('\n') : prev.benefits,
        notice: res.notice || prev.notice,
        gold: mergedPalette.accentColor
      }));

      let extractedLogoUrl = promoLogoDataUrlRef.current;
      let extractedLogoBox = promoLogoBoxRef.current;
      let nextLogoMode = promoLogoMode;
      if (Array.isArray(res.logoBox) && res.logoBox.length === 4) {
        const useCutout = res.logoBgType !== 'complex' ? promoLogoCutout : false;
        const croppedUrl = extractLogoDataUrlFromPoster(targetImg, res.logoBox, useCutout);
        if (croppedUrl) {
          try {
            const logoImg = await loadImg(croppedUrl);
            promoLogoImgRef.current = logoImg;
            promoLogoDataUrlRef.current = croppedUrl;
            promoLogoBoxRef.current = res.logoBox;
            extractedLogoUrl = croppedUrl;
            extractedLogoBox = res.logoBox;
            nextLogoMode = 'graphic_header';
            setPromoLogoCutout(useCutout);
            setPromoLogoMode('graphic_header');
            setPromoLogoTick((t) => t + 1);
          } catch (_) {}
        }
      }

      // 텍스트가 많은 행사 포스터는 깨끗한 추출 컬러 벡터 배경으로 자동 전환 (흐린 글자 겹침 방지)
      const nextBgStyle = res.hasHeavyText ? 'vector_theme' : mergedIsLight ? 'vector_theme' : themeBgStyle;
      const nextBlur = nextBgStyle === 'vector_theme' ? 0 : themeBgBlur;
      const nextDim = nextBgStyle === 'vector_theme' ? 0 : themeBgDim;

      setDesignTheme(appliedTheme);
      setThemePreset('');
      setHeadlineStyle(appliedHeadlineStyle);
      setBadgeSticker(appliedBadge);
      setThemePalette(mergedPalette);
      setUseBgPaletteTint(true);
      setThemeBgStyle(nextBgStyle);
      setThemeBgBlur(nextBlur);
      setThemeBgDim(nextDim);

      await persistThemeBg({
        designTheme: appliedTheme,
        preset: '',
        headlineStyle: appliedHeadlineStyle,
        badgeSticker: appliedBadge,
        useBgPaletteTint: true,
        palette: mergedPalette,
        style: nextBgStyle,
        blur: nextBlur,
        dim: nextDim,
        promoLogoDataUrl: extractedLogoUrl,
        promoLogoBox: extractedLogoBox,
        promoLogoMode: nextLogoMode
      });

      setPromoExtractInfo({
        promoLogo: res.promoLogo || '',
        hasGraphicLogo: Boolean(promoLogoImgRef.current),
        recommendedTheme: appliedTheme,
        headlineStyle: appliedHeadlineStyle,
        isLightBg: mergedIsLight,
        gradientColors: mergedGradColors,
        hasHeavyText: Boolean(res.hasHeavyText),
        usedVectorTheme: nextBgStyle === 'vector_theme'
      });
      setThemeBgMsg(
        '✨ 행사 이미지 분석 완료! 글꼴 · 컬러(그라데이션) · 문구 · 로고를 자동 반영했습니다 (무료)'
      );
    } catch (err) {
      setThemeBgMsg(
        `추출 컬러·배경은 즉시 반영됐지만 문구 AI 분석에 실패했습니다: ${err?.message || '다시 시도해 주세요.'}`
      );
    } finally {
      setIsExtractingPromo(false);
    }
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
      const nextStyle = palette.isLightBg ? 'vector_theme' : themeBgStyle;
      const styleDef = POP_BG_STYLE_DEFAULTS[nextStyle] || POP_BG_STYLE_DEFAULTS.cinematic;
      const nextBlur = nextStyle === 'vector_theme' ? 0 : styleDef.blur;
      const nextDim =
        nextStyle === 'vector_theme'
          ? 0
          : clamp(Math.round((palette.recommendedDim + styleDef.dim) / 2 / 5) * 5, 15, 75);
      setThemeBgStyle(nextStyle);
      setThemePalette(palette);
      setUseBgPaletteTint(true);
      setThemeBgBlur(nextBlur);
      setThemeBgDim(nextDim);
      if (palette.isLightBg) {
        setHeadlineStyle('gradient');
      }
      dirtyMonthlyRef.current = true;
      setMonthly((prev) => ({ ...prev, gold: palette.accentColor }));
      setThemeBgTick((t) => t + 1);
      const savedUrl = serializePopImage(img, 1400);
      themeBgDataUrlRef.current = savedUrl;
      await persistThemeBg({
        style: nextStyle,
        useBgPaletteTint: true,
        palette,
        blur: nextBlur,
        dim: nextDim,
        dataUrl: savedUrl,
        ...(palette.isLightBg ? { headlineStyle: 'gradient' } : {})
      });
      if (autoExtractPromo) {
        await handleExtractPromoFromBg(img, palette);
      } else {
        setPromoExtractInfo({
          promoLogo: monthly.promoLogo || '',
          hasGraphicLogo: Boolean(promoLogoImgRef.current),
          recommendedTheme: designTheme,
          headlineStyle: palette.isLightBg ? 'gradient' : headlineStyle,
          isLightBg: Boolean(palette.isLightBg),
          gradientColors: palette.gradientColors || [],
          hasHeavyText: false,
          usedVectorTheme: nextStyle === 'vector_theme'
        });
        setThemeBgMsg(
          `✅ ${palette.isLightBg ? '밝은 톤' : '어두운 톤'} 그라데이션 컬러(${(palette.gradientColors || []).join(' → ')})를 자동 반영했습니다.`
        );
      }
    } catch (_) {
      URL.revokeObjectURL(url);
      setThemeBgMsg('배경 이미지를 열 수 없습니다.');
    }
  };

  const handleApplyPaletteAccent = () => {
    if (!themePalette?.accentColor) return;
    setUseBgPaletteTint(true);
    dirtyMonthlyRef.current = true;
    setMonthly((prev) => ({ ...prev, gold: themePalette.accentColor }));
    persistThemeBg({ useBgPaletteTint: true });
    setThemeBgMsg(`✨ 추출된 포인트 색상(${themePalette.accentColor})을 적용했습니다.`);
  };

  const handleClearThemeBg = async () => {
    const dt = POP_DESIGN_THEMES.find((d) => d.id === designTheme) || POP_DESIGN_THEMES[0];
    const activePreset = themePreset ? POP_THEME_PRESETS.find((p) => p.id === themePreset) : null;
    const nextAccent = activePreset ? activePreset.accent : dt.accent;
    themeBgRef.current = null;
    themeBgDataUrlRef.current = null;
    setThemePalette(null);
    setUseBgPaletteTint(false);
    setPromoExtractInfo(null);
    setThemeBgBlur(3);
    setThemeBgDim(35);
    setThemeBgStyle('cinematic');
    dirtyMonthlyRef.current = true;
    setMonthly((prev) => ({ ...prev, gold: nextAccent }));
    setThemeBgTick((t) => t + 1);
    setThemeBgMsg(`배경 이미지를 제거했습니다. (${activePreset ? activePreset.label : dt.label})`);
    await persistThemeBg({
      useBgPaletteTint: false,
      style: 'cinematic',
      blur: 3,
      dim: 35,
      palette: null,
      dataUrl: null
    });
  };

  const buildPopSnapshot = () => {
    const imgMaxDim = count >= 5 ? 760 : 900;
    const serializedImgs = ITEM_INDICES.map((i) => serializePopImage(imagesRef.current[i], imgMaxDim));
    return {
      count,
      items: items.map((it) => ({ ...it })),
      imageDataUrls: serializedImgs,
      themeBgDataUrl: serializePopImage(themeBgRef.current, 1400),
      promoLogoDataUrl: promoLogoDataUrlRef.current || null,
      promoLogoMode,
      promoLogoCutout,
      promoLogoScale,
      promoLogoOffsetX,
      promoLogoOffsetY,
      designTheme,
      layoutMode,
      headlineStyle,
      badgeSticker,
      showNoPhoto,
      autoCutout,
      themePreset,
      useBgPaletteTint,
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
      subCardTarget,
      mixPriceMode,
      subIncludeCare,
      subCareText,
      subCash,
      subCond,
      monthly: { ...monthly },
      creatorName: creatorLabel
    };
  };

  const hasCurrentMeaningfulWork = () =>
    snapshotHasMeaningfulWork(
      {
        count,
        items,
        imageDataUrls: imagesRef.current,
        pkgName,
        pkgPrice,
        pkgCash,
        pkgCond,
        subPkgFee,
        subCardDisc,
        subCardTarget,
        subCash,
        subCond
      },
      popTitle
    );

  const clearStoredDraft = async () => {
    if (draftSaveTimerRef.current) {
      clearTimeout(draftSaveTimerRef.current);
      draftSaveTimerRef.current = null;
    }
    hasUnsavedWorkRef.current = false;
    setHasUnsavedWork(false);
    setDraftMsg('');
    if (dbRef.current) {
      await idbOp(dbRef.current, 'readwrite', (s) => s.delete(DRAFT_POP_KEY)).catch(() => {});
    }
  };
  clearStoredDraftRef.current = clearStoredDraft;

  const saveDraftNow = async () => {
    if (draftSaveTimerRef.current) {
      clearTimeout(draftSaveTimerRef.current);
      draftSaveTimerRef.current = null;
    }
    if (!dbRef.current) return;
    if (!hasCurrentMeaningfulWork()) {
      await idbOp(dbRef.current, 'readwrite', (s) => s.delete(DRAFT_POP_KEY)).catch(() => {});
      return;
    }
    await idbOp(dbRef.current, 'readwrite', (s) =>
      s.put(
        {
          savedAt: formatNowShort(),
          activePopId,
          activePopCreator,
          title: popTitle,
          data: buildPopSnapshot()
        },
        DRAFT_POP_KEY
      )
    );
  };
  saveDraftNowRef.current = saveDraftNow;

  const captureHistoryEntry = () => ({
    count,
    items: items.map((it) => ({ ...it })),
    popTitle,
    pkgName,
    pkgPrice,
    pkgCash,
    pkgCond,
    subPkgFee,
    subPkgMonths,
    subCardDisc,
    subCardTarget,
    mixPriceMode,
    subIncludeCare,
    subCareText,
    subCash,
    subCond,
    designTheme,
    layoutMode,
    headlineStyle,
    badgeSticker,
    showNoPhoto,
    autoCutout,
    themePreset,
    useBgPaletteTint,
    promoLogoMode,
    promoLogoCutout,
    promoLogoScale,
    promoLogoOffsetX,
    promoLogoOffsetY,
    themeBgStyle,
    themeBgBlur,
    themeBgDim,
    themeBgFit,
    monthly: { ...monthly }
  });

  const restoreHistoryEntry = (snap) => {
    if (!snap) return;
    isRestoringHistoryRef.current = true;
    skipNextDraftMarkRef.current = false;
    setCount(snap.count);
    setItems(snap.items.map((it) => ({ ...it })));
    setModelDrafts(ITEM_INDICES.map(() => null));
    setPopTitle(snap.popTitle);
    setPkgName(snap.pkgName);
    setPkgPrice(snap.pkgPrice);
    setPkgCash(snap.pkgCash);
    setPkgCond(snap.pkgCond);
    setSubPkgFee(snap.subPkgFee);
    setSubPkgMonths(snap.subPkgMonths);
    setSubCardDisc(snap.subCardDisc);
    setSubCardTarget(snap.subCardTarget);
    setMixPriceMode(snap.mixPriceMode);
    setSubIncludeCare(snap.subIncludeCare);
    setSubCareText(snap.subCareText);
    setSubCash(snap.subCash);
    setSubCond(snap.subCond);
    setDesignTheme(snap.designTheme);
    setLayoutMode(snap.layoutMode);
    setHeadlineStyle(snap.headlineStyle);
    setBadgeSticker(snap.badgeSticker);
    setShowNoPhoto(snap.showNoPhoto);
    setAutoCutout(snap.autoCutout);
    setThemePreset(snap.themePreset);
    setUseBgPaletteTint(snap.useBgPaletteTint);
    setPromoLogoMode(snap.promoLogoMode);
    setPromoLogoCutout(snap.promoLogoCutout);
    setPromoLogoScale(snap.promoLogoScale);
    setPromoLogoOffsetX(snap.promoLogoOffsetX);
    setPromoLogoOffsetY(snap.promoLogoOffsetY);
    setThemeBgStyle(snap.themeBgStyle);
    setThemeBgBlur(snap.themeBgBlur);
    setThemeBgDim(snap.themeBgDim);
    setThemeBgFit(snap.themeBgFit);
    dirtyMonthlyRef.current = true;
    setMonthly({ ...snap.monthly });
    setTimeout(() => {
      isRestoringHistoryRef.current = false;
    }, 60);
  };

  const handleUndo = () => {
    if (historyIdxRef.current <= 0) return;
    historyIdxRef.current -= 1;
    const entry = historyStackRef.current[historyIdxRef.current];
    restoreHistoryEntry(entry);
    setHistoryMeta({
      canUndo: historyIdxRef.current > 0,
      canRedo: historyIdxRef.current < historyStackRef.current.length - 1
    });
    setDraftMsg('↩️ 이전 상태로 되돌렸습니다.');
  };

  const handleRedo = () => {
    if (historyIdxRef.current >= historyStackRef.current.length - 1) return;
    historyIdxRef.current += 1;
    const entry = historyStackRef.current[historyIdxRef.current];
    restoreHistoryEntry(entry);
    setHistoryMeta({
      canUndo: historyIdxRef.current > 0,
      canRedo: historyIdxRef.current < historyStackRef.current.length - 1
    });
    setDraftMsg('↪️ 되돌린 작업을 다시 적용했습니다.');
  };
  undoRef.current = handleUndo;
  redoRef.current = handleRedo;

  // 되돌리기/다시하기 (최대 30단계) 히스토리 기록
  useEffect(() => {
    if (!draftHydratedRef.current || isRestoringHistoryRef.current) return;
    if (historyTimerRef.current) clearTimeout(historyTimerRef.current);
    historyTimerRef.current = setTimeout(() => {
      if (isRestoringHistoryRef.current) return;
      const snap = captureHistoryEntry();
      const json = JSON.stringify(snap);
      const cur = historyStackRef.current[historyIdxRef.current];
      if (cur && JSON.stringify(cur) === json) return;
      const base = historyStackRef.current.slice(0, historyIdxRef.current + 1);
      base.push(snap);
      if (base.length > 30) base.shift();
      historyStackRef.current = base;
      historyIdxRef.current = base.length - 1;
      setHistoryMeta({
        canUndo: historyIdxRef.current > 0,
        canRedo: false
      });
    }, 350);
    return () => {
      if (historyTimerRef.current) clearTimeout(historyTimerRef.current);
    };
  }, [
    count,
    items,
    popTitle,
    pkgName,
    pkgPrice,
    pkgCash,
    pkgCond,
    subPkgFee,
    subPkgMonths,
    subCardDisc,
    subCardTarget,
    mixPriceMode,
    subIncludeCare,
    subCareText,
    subCash,
    subCond,
    designTheme,
    layoutMode,
    headlineStyle,
    badgeSticker,
    showNoPhoto,
    autoCutout,
    themePreset,
    useBgPaletteTint,
    promoLogoMode,
    promoLogoCutout,
    promoLogoScale,
    promoLogoOffsetX,
    promoLogoOffsetY,
    themeBgStyle,
    themeBgBlur,
    themeBgDim,
    themeBgFit,
    monthly
  ]);

  // 작성 중인 POP 작업 내용 700ms 디바운스 자동 임시저장
  useEffect(() => {
    if (!draftHydratedRef.current || !dbRef.current) return;
    if (skipNextDraftMarkRef.current) {
      skipNextDraftMarkRef.current = false;
      return;
    }
    const meaningful = hasCurrentMeaningfulWork();
    hasUnsavedWorkRef.current = meaningful;
    setHasUnsavedWork(meaningful);
    if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current);
    draftSaveTimerRef.current = setTimeout(async () => {
      try {
        await saveDraftNow();
        setDraftMsg(meaningful ? '💾 작업 내용 자동 임시저장됨' : '');
      } catch (_) {
        // ignore quota errors
      }
    }, 700);
    return () => {
      if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current);
    };
  }, [
    count,
    items,
    imgTick,
    popTitle,
    activePopId,
    pkgName,
    pkgPrice,
    pkgCash,
    pkgCond,
    subPkgFee,
    subPkgMonths,
    subCardDisc,
    subCardTarget,
    mixPriceMode,
    subIncludeCare,
    subCareText,
    subCash,
    subCond,
    designTheme,
    layoutMode,
    headlineStyle,
    badgeSticker,
    showNoPhoto,
    autoCutout,
    themePreset,
    useBgPaletteTint,
    promoLogoMode,
    promoLogoCutout,
    promoLogoScale,
    promoLogoOffsetX,
    promoLogoOffsetY,
    promoLogoTick,
    themeBgStyle,
    themeBgBlur,
    themeBgDim,
    themeBgFit,
    themeBgTick,
    monthly
  ]);

  const applyPopSnapshot = async (entry, options = {}) => {
    const { isDraftRestore = false, savedAt = '', asDuplicate = false } = options;
    const snap = entry?.data || entry;
    if (!snap || typeof snap !== 'object') return;
    if (!isDraftRestore && hasUnsavedWorkRef.current) {
      const ok = window.confirm(
        asDuplicate
          ? '현재 작성 중인 내용을 대체하고 선택한 POP를 복제할까요?'
          : '현재 작성 중인 내용을 덮어쓰고 선택한 POP를 불러올까요?'
      );
      if (!ok) return;
    }
    skipNextDraftMarkRef.current = true;
    setCount(Math.min(MAX_POP_ITEMS, Math.max(1, Number(snap.count) || 1)));
    const restoredItems = ITEM_INDICES.map((i) => {
      const src = Array.isArray(snap.items) && snap.items[i] ? snap.items[i] : {};
      return {
        ...createEmptyItem(),
        ...src,
        model: sanitizeModelCode(src.model || ''),
        was: formatMoneyInput(src.was),
        fee: formatMoneyInput(src.fee),
        imgScale: clamp(Number(src.imgScale) || 100, 75, 135),
        imgOffsetY: clamp(Number(src.imgOffsetY) || 0, -15, 15)
      };
    });
    setItems(restoredItems);
    setPkgName(snap.pkgName || '');
    setPkgPrice(formatMoneyInput(snap.pkgPrice));
    setPkgCash(formatMoneyInput(snap.pkgCash));
    setPkgCond(snap.pkgCond || '');
    setSubPkgFee(formatMoneyInput(snap.subPkgFee));
    setSubPkgMonths(snap.subPkgMonths !== undefined ? String(snap.subPkgMonths) : '72');
    setSubCardDisc(formatMoneyInput(snap.subCardDisc));
    setSubCardTarget(snap.subCardTarget || '');
    setMixPriceMode(snap.mixPriceMode === 'combined' ? 'combined' : 'separate');
    setSubIncludeCare(snap.subIncludeCare !== undefined ? Boolean(snap.subIncludeCare) : true);
    setSubCareText(
      typeof snap.subCareText === 'string'
        ? snap.subCareText
        : '약정기간 무상수리 · 전문 구독 케어서비스 포함'
    );
    setSubCash(formatMoneyInput(snap.subCash));
    setSubCond(snap.subCond || '');
    if (snap.monthly && typeof snap.monthly === 'object') {
      if (!isDraftRestore) dirtyMonthlyRef.current = true;
      const rawNotice = typeof snap.monthly.notice === 'string' ? snap.monthly.notice.trim() : '';
      const nextNotice =
        !rawNotice || rawNotice === LEGACY_DEFAULT_NOTICE ? DEFAULT_LEGAL_NOTICE : snap.monthly.notice;
      setMonthly((prev) => ({ ...prev, ...snap.monthly, notice: nextNotice }));
    }

    // 이미지 복원
    const urls = Array.isArray(snap.imageDataUrls) ? snap.imageDataUrls : [];
    const nextImgs = ITEM_INDICES.map(() => null);
    await Promise.all(
      ITEM_INDICES.map(async (i) => {
        if (!urls[i]) return;
        try {
          nextImgs[i] = await loadImg(urls[i]);
        } catch (_) {}
      })
    );
    imagesRef.current = nextImgs;
    origImagesRef.current = ITEM_INDICES.map(() => null);
    imageSourceRef.current = nextImgs.map((img) => (img ? 'manual' : null));
    setModelDrafts(ITEM_INDICES.map(() => null));
    setImgTick((tick) => tick + 1);
    setItemMsgs(
      ITEM_INDICES.map((i) => (nextImgs[i] ? '저장된 이미지를 불러왔습니다.' : ''))
    );

    if (POP_DESIGN_THEMES.some((dt) => dt.id === snap.designTheme)) setDesignTheme(snap.designTheme);
    const migratedSnapLayout = snap.layoutMode === 'zigzag' ? 'showroom_vip' : snap.layoutMode;
    if (POP_LAYOUT_MODES.some((lm) => lm.id === migratedSnapLayout)) setLayoutMode(migratedSnapLayout);
    if (POP_HEADLINE_STYLES.some((hs) => hs.id === snap.headlineStyle)) setHeadlineStyle(snap.headlineStyle);
    if (POP_BADGE_STICKERS.some((bs) => bs.id === snap.badgeSticker)) setBadgeSticker(snap.badgeSticker);
    if (typeof snap.showNoPhoto === 'boolean') setShowNoPhoto(snap.showNoPhoto);
    if (typeof snap.autoCutout === 'boolean') setAutoCutout(snap.autoCutout);
    if (typeof snap.themePreset === 'string') setThemePreset(snap.themePreset);
    if (typeof snap.useBgPaletteTint === 'boolean') setUseBgPaletteTint(snap.useBgPaletteTint);
    if (['graphic_header', 'graphic_headline', 'graphic_right', 'graphic_footer', 'text_badge', 'none'].includes(snap.promoLogoMode)) {
      setPromoLogoMode(snap.promoLogoMode);
    }
    if (typeof snap.promoLogoCutout === 'boolean') setPromoLogoCutout(snap.promoLogoCutout);
    if (typeof snap.promoLogoScale === 'number') setPromoLogoScale(snap.promoLogoScale);
    setPromoLogoOffsetX(typeof snap.promoLogoOffsetX === 'number' ? snap.promoLogoOffsetX : 0);
    setPromoLogoOffsetY(typeof snap.promoLogoOffsetY === 'number' ? snap.promoLogoOffsetY : 0);
    if (snap.promoLogoDataUrl) {
      try {
        const logoImg = await loadImg(snap.promoLogoDataUrl);
        let finalLogoImg = logoImg;
        let finalLogoUrl = snap.promoLogoDataUrl;
        promoLogoRawDataUrlRef.current = snap.promoLogoDataUrl;
        if (snap.promoLogoCutout !== false) {
          const repaired = extractLogoFromImageWithStatus(logoImg, [0, 0, 1000, 1000], true);
          if (repaired.applied && repaired.dataUrl) {
            try {
              finalLogoImg = await loadImg(repaired.dataUrl);
              finalLogoUrl = repaired.dataUrl;
            } catch (_) {}
          }
        }
        promoLogoImgRef.current = finalLogoImg;
        promoLogoDataUrlRef.current = finalLogoUrl;
        setPromoLogoTick((tick) => tick + 1);
      } catch (_) {}
    } else {
      promoLogoImgRef.current = null;
      promoLogoDataUrlRef.current = null;
      promoLogoRawDataUrlRef.current = null;
      setPromoLogoTick((tick) => tick + 1);
    }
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

    if (asDuplicate) {
      const baseTitle = String(entry?.title || 'POP').replace(/\s*\(복제\)$/, '');
      setActivePopId(null);
      setActivePopCreator('');
      setPopTitle(`${baseTitle} (복제)`);
      hasUnsavedWorkRef.current = true;
      setHasUnsavedWork(true);
      setLibMsg(`📄 '${entry?.title || 'POP'}' 복제 완료 — 모델명·사진만 바꿔 [☁️ POP 저장]을 누르세요.`);
    } else if (isDraftRestore) {
      setActivePopId(entry?.id || null);
      setActivePopCreator(entry?.creatorName || '');
      setPopTitle(entry?.title || '');
      hasUnsavedWorkRef.current = true;
      setHasUnsavedWork(true);
      setDraftMsg(`♻️ 이전 임시저장 작업${savedAt ? ` (${savedAt})` : ''}을 복원했습니다.`);
    } else if (entry?.id) {
      const owner = entry?.creatorName || entry?.data?.creatorName || '';
      setActivePopId(entry.id);
      setActivePopCreator(owner);
      setPopTitle(entry.title || '');
      if (isPopOwnedByCurrentUser(owner)) {
        setLibMsg(`📝 '${entry.title || 'POP'}' 불러오기 완료 — 수정 후 [수정 저장]을 누르세요.`);
      } else {
        setLibMsg(
          `📋 '${entry.title || 'POP'}' 불러오기 완료 (작성자: ${owner || '미상'}) — 다른 직원 작성분이므로 [사본으로 저장]됩니다.`
        );
      }
      await clearStoredDraft();
    }
  };
  applyDraftSnapshotRef.current = (draft) =>
    applyPopSnapshot(
      {
        id: draft.activePopId || null,
        creatorName: draft.activePopCreator || draft.data?.creatorName || '',
        title: draft.title || '',
        data: draft.data
      },
      { isDraftRestore: true, savedAt: draft.savedAt || '' }
    );

  const handleDuplicateCurrentPop = () => {
    const base = String(popTitle || pkgName || items[0]?.name || 'POP').trim();
    const nextTitle = base.endsWith('(복제)') ? base : `${base} (복제)`;
    setActivePopId(null);
    setActivePopCreator('');
    setPopTitle(nextTitle);
    hasUnsavedWorkRef.current = true;
    setHasUnsavedWork(true);
    setLibMsg('📄 현재 POP를 복제했습니다 — 모델명·사진만 바꿔 [☁️ POP 저장]을 누르세요.');
  };

  const handleResetPopForm = () => {
    if (hasUnsavedWorkRef.current) {
      const ok = window.confirm('작성 중인 내용과 임시저장을 모두 초기화하고 새로 작성할까요?');
      if (!ok) return;
    }
    skipNextDraftMarkRef.current = true;
    clearStoredDraft();
    setActivePopId(null);
    setActivePopCreator('');
    setPopTitle('');
    setCount(1);
    setItems(ITEM_INDICES.map(createEmptyItem));
    setItemMsgs(ITEM_INDICES.map(() => ''));
    setModelDrafts(ITEM_INDICES.map(() => null));
    setModelHints(ITEM_INDICES.map(() => ''));
    setCollapsedItems(ITEM_INDICES.map(() => false));
    setRecStylePref('auto');
    imagesRef.current = ITEM_INDICES.map(() => null);
    origImagesRef.current = ITEM_INDICES.map(() => null);
    imageSourceRef.current = ITEM_INDICES.map(() => null);
    setPkgName('');
    setPkgPrice('');
    setPkgCash('');
    setPkgCond('');
    setSubPkgFee('');
    setSubPkgMonths('72');
    setSubCardDisc('');
    setSubCardTarget('');
    setMixPriceMode('separate');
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
      const isOverwrite = Boolean(activePopId && canOverwriteActivePop);
      const isCopyFromOther = Boolean(activePopId && !canOverwriteActivePop);
      let title = resolveDefaultTitle();
      if (isCopyFromOther && !/\((사본|복제)\)$/.test(title)) {
        title = `${title} (사본)`;
      }
      const nowStr = formatNowShort();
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

      const actionLabel = isCopyFromOther ? '사본 저장' : isOverwrite ? '수정 저장' : '저장';
      const res = await saveCloudPopDesign(entry);
      if (!res.success) {
        setCloudOnline(false);
        setPopTitle(title);
        setActivePopId(entry.id);
        setActivePopCreator(creatorLabel);
        await clearStoredDraft();
        setLibMsg(`⚠️ 클라우드 연결 실패 — 이 PC 백업에 ${actionLabel}되었습니다.`);
        return;
      }
      setCloudOnline(true);
      setCloudPops((prev) => [entry, ...prev.filter((p) => p.id !== entry.id)].slice(0, 60));
      setPopTitle(title);
      setActivePopId(entry.id);
      setActivePopCreator(creatorLabel);
      await clearStoredDraft();
      setLibMsg(`☁️ '${title}' ${actionLabel} 완료 (팀 전체 공유됨)`);
    } catch (_) {
      setLibMsg('⚠️ POP 저장 중 오류가 발생했습니다.');
    } finally {
      setIsSavingPop(false);
    }
  };

  const executeDeletePop = async (entry) => {
    const nextLocal = localPops.filter((p) => p.id !== entry.id);
    await persistLocalPops(nextLocal).catch(() => {});
    setCloudPops((prev) => prev.filter((p) => p.id !== entry.id));
    if (activePopId === entry.id) {
      setActivePopId(null);
      setActivePopCreator('');
    }

    if (cloudOnline) {
      const res = await deleteCloudPopDesign(entry.id).catch(() => ({ success: false }));
      if (res && res.success) {
        await persistPendingDeletes(pendingDeletesRef.current.filter((id) => id !== entry.id));
        setLibMsg(`🗑️ '${entry.title}' 삭제 완료`);
      } else {
        await persistPendingDeletes([...pendingDeletesRef.current, entry.id]);
        setCloudOnline(false);
        setLibMsg(`🗑️ '${entry.title}' 오프라인 삭제 예약됨 (재연결 시 클라우드 자동 삭제)`);
      }
    } else {
      await persistPendingDeletes([...pendingDeletesRef.current, entry.id]);
      setLibMsg(`🗑️ '${entry.title}' 오프라인 삭제 예약됨 (재연결 시 클라우드 자동 삭제)`);
    }
  };

  const handleDeletePop = async (entry) => {
    if (isPopOwnedByCurrentUser(entry?.creatorName)) {
      if (!window.confirm(`'${entry.title}' POP를 삭제하시겠습니까?`)) return;
      await executeDeletePop(entry);
      return;
    }
    setDeleteAuthModal({ entry, pw: '', err: '' });
  };

  const handleConfirmAdminDelete = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!deleteAuthModal?.entry) return;
    const res = await verifyAdminSlotPassword('pop_admin', deleteAuthModal.pw, {
      fallbackOk: () => verifyPopAdminPasswordSync(deleteAuthModal.pw)
    });
    if (!res.ok) {
      setDeleteAuthModal((prev) =>
        prev ? { ...prev, pw: '', err: res.error || '관리자 비밀번호가 일치하지 않습니다.' } : null
      );
      return;
    }
    const targetEntry = deleteAuthModal.entry;
    setDeleteAuthModal(null);
    await executeDeletePop(targetEntry);
  };

  const clearPaidAiLock = () => {
    try {
      sessionStorage.removeItem(POP_AI_SESSION_KEY);
    } catch (_) {}
    setAiPaidPassword('');
    setAiUnlocked(false);
    setAiPwInput('');
  };

  const promptPaidAiUnlock = (targetIdx) => {
    setStudioTab('ai');
    if (typeof targetIdx === 'number' && !Number.isNaN(targetIdx)) {
      setAiShowroomIdx(Math.min(Math.max(0, targetIdx), count - 1));
    }
    setAiMsg('');
    setAiErr('🔒 유료 AI 기능은 관리자 비밀번호를 입력해 잠금 해제 후 사용할 수 있습니다.');
    setTimeout(() => {
      if (aiPwInputRef.current) aiPwInputRef.current.focus();
    }, 50);
  };

  const handleUnlockPaidAi = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    if (aiBusy) return;
    const pw = aiPwInput.trim();
    if (!pw) {
      setAiErr('관리자 비밀번호를 입력해 주세요.');
      setAiMsg('');
      if (aiPwInputRef.current) aiPwInputRef.current.focus();
      return;
    }
    setAiBusy('auth');
    setAiErr('');
    setAiMsg('🔑 비밀번호를 확인하는 중...');
    try {
      await callPopAi({ action: 'verify_pw', aiPassword: pw });
      try {
        sessionStorage.setItem(POP_AI_SESSION_KEY, pw);
      } catch (_) {}
      setAiPaidPassword(pw);
      setAiUnlocked(true);
      setAiPwInput('');
      setAiMsg('🔓 유료 AI 기능 잠금이 해제되었습니다. (브라우저 종료 시 자동 잠금)');
    } catch (err) {
      setAiMsg('');
      setAiErr(err?.message || '비밀번호 확인에 실패했습니다.');
      setTimeout(() => {
        if (aiPwInputRef.current) aiPwInputRef.current.focus();
      }, 30);
    } finally {
      setAiBusy('');
    }
  };

  const handleLockPaidAi = () => {
    clearPaidAiLock();
    setAiMsg('🔒 유료 AI 기능을 다시 잠갔습니다.');
    setAiErr('');
  };

  const handleAiGenerateBg = async () => {
    if (aiBusy) return;
    if (!aiUnlocked || !aiPaidPassword) {
      promptPaidAiUnlock();
      return;
    }
    setAiBusy('bg');
    setAiErr('');
    setAiMsg('🎨 Gemini AI가 A3 맞춤 배경 이미지를 생성 중입니다... (약 10~20초)');
    try {
      const res = await callPopAi({
        action: 'background',
        aiPassword: aiPaidPassword,
        prompt: aiBgPrompt.trim() || '갤러리아 웨딩 럭셔리 골드',
        designTheme,
        month: monthly.month
      });
      const img = await loadImg(res.dataUrl);
      themeBgRef.current = img;
      themeBgDataUrlRef.current = res.dataUrl;
      const palette = extractThemePalette(img);
      const nextDim = clamp(Math.round((palette.recommendedDim * 0.65) / 5) * 5, 15, 45);
      setThemePalette(palette);
      setThemeBgStyle('cinematic');
      setThemeBgBlur(2);
      setThemeBgDim(nextDim);
      dirtyMonthlyRef.current = true;
      setMonthly((prev) => ({ ...prev, gold: palette.accentColor }));
      setThemeBgTick((tick) => tick + 1);
      await persistThemeBg({
        style: 'cinematic',
        blur: 2,
        dim: nextDim,
        palette,
        dataUrl: res.dataUrl
      });
      const okText = `✨ AI 배경 적용 완료 (${palette.accentColor} 팔레트 자동 연동)`;
      setAiMsg(okText);
      setThemeBgMsg(okText);
    } catch (err) {
      if (err?.code === 'AI_AUTH_REQUIRED' || err?.code === 'AI_AUTH_INVALID') {
        clearPaidAiLock();
      }
      setAiMsg('');
      setAiErr(err?.message || 'AI 배경 생성에 실패했습니다.');
    } finally {
      setAiBusy('');
    }
  };

  const handleAiGenerateCopy = async () => {
    if (aiBusy) return;
    setAiBusy('copy');
    setAiErr('');
    setAiMsg('✍️ Gemini AI가 구성 제품·혜택에 맞는 홍보 카피를 작성 중입니다...');
    try {
      const calc = calcTotal(items, count, pkgPrice, subPkgFee, subPkgMonths, subCardDisc);
      const res = await callPopAi({
        action: 'copy',
        count,
        items: items.slice(0, count).map((it) => ({
          name: it.name,
          model: it.model,
          qty: it.qty,
          was: it.was,
          sub: it.sub,
          fee: it.fee,
          months: it.months
        })),
        summary: {
          sum: calc.sum,
          pkg: calc.pkg,
          save: calc.save,
          pct: calc.pct,
          subSum: calc.subSum,
          displayMonth: calc.displayMonth,
          effectiveMonths: calc.effectiveMonths,
          cardMonthly: calc.cardMonthly,
          subSaveFinal: calc.subSaveFinal,
          subPctFinal: calc.subPctFinal
        },
        pkgName,
        pkgCash,
        subCash,
        month: monthly.month,
        period: monthly.period,
        designTheme,
        tone: aiCopyTone
      });
      dirtyMonthlyRef.current = true;
      setMonthly((prev) => ({
        ...prev,
        headline: res.headline || prev.headline,
        subcopy: res.subcopy || prev.subcopy,
        benefits: Array.isArray(res.benefits) && res.benefits.length ? res.benefits.join('\n') : prev.benefits
      }));
      if (!pkgName.trim() && res.pkgName) {
        setPkgName(res.pkgName);
      }
      setAiMsg('✨ AI 홍보 카피·혜택 문구를 자동 적용했습니다. (하단에서 자유롭게 수정 가능)');
    } catch (err) {
      setAiMsg('');
      setAiErr(err?.message || 'AI 카피 작성에 실패했습니다.');
    } finally {
      setAiBusy('');
    }
  };

  const handleAiShowroomTransform = async (targetIdx = aiShowroomIdx) => {
    if (aiBusy) return;
    if (!aiUnlocked || !aiPaidPassword) {
      promptPaidAiUnlock(targetIdx);
      return;
    }
    const idx = Math.min(Math.max(0, Number(targetIdx) || 0), count - 1);
    const currentImg = imagesRef.current[idx];
    if (!currentImg) {
      setAiErr(`제품 ${idx + 1}에 이미지를 먼저 등록해 주세요.`);
      setAiMsg('');
      return;
    }
    const imageDataUrl = serializePopImage(currentImg, 960);
    if (!imageDataUrl) {
      setAiErr(`제품 ${idx + 1} 이미지를 변환용 데이터로 읽지 못했습니다.`);
      setAiMsg('');
      return;
    }
    setAiShowroomIdx(idx);
    setAiBusy('showroom');
    setAiErr('');
    setAiMsg(`🛋️ 제품 ${idx + 1}을(를) AI 쇼룸 연출컷으로 변환 중입니다... (약 10~25초)`);
    try {
      const res = await callPopAi({
        action: 'showroom',
        aiPassword: aiPaidPassword,
        imageDataUrl,
        productName: items[idx]?.name || '',
        productModel: items[idx]?.model || '',
        roomStyle: aiRoomStyle
      });
      const nextImg = await loadImg(res.dataUrl);
      if (!origImagesRef.current[idx]) {
        origImagesRef.current[idx] = currentImg;
      }
      imagesRef.current[idx] = nextImg;
      setImgTick((tick) => tick + 1);
      setItemMsg(idx, '✨ AI 쇼룸 연출컷이 적용되었습니다.');
      setAiMsg(`✨ 제품 ${idx + 1} 쇼룸 연출컷 변환 완료! [↩️ 원본 복구]로 언제든 되돌릴 수 있습니다.`);
    } catch (err) {
      if (err?.code === 'AI_AUTH_REQUIRED' || err?.code === 'AI_AUTH_INVALID') {
        clearPaidAiLock();
      }
      setAiMsg('');
      setAiErr(err?.message || 'AI 쇼룸 연출컷 변환에 실패했습니다.');
    } finally {
      setAiBusy('');
    }
  };

  const handleRestoreOriginalImage = (targetIdx) => {
    const idx = Math.min(Math.max(0, Number(targetIdx) || 0), 3);
    const orig = origImagesRef.current[idx];
    if (!orig) return;
    imagesRef.current[idx] = orig;
    origImagesRef.current[idx] = null;
    setImgTick((tick) => tick + 1);
    setItemMsg(idx, '↩️ 원본 제품 이미지로 복구했습니다.');
    setAiMsg(`↩️ 제품 ${idx + 1} 이미지를 원본으로 복구했습니다.`);
    setAiErr('');
  };

  const classifyPopType = (entry) => {
    const itemCount = Math.min(MAX_POP_ITEMS, Math.max(1, Number(entry?.data?.count) || 1));
    const list = Array.isArray(entry?.data?.items) ? entry.data.items.slice(0, itemCount) : [];
    const hasSub = list.some((it) => it?.sub);
    const hasGen = list.some((it) => !it?.sub);
    return hasSub && hasGen ? '혼합' : hasSub ? '구독' : '일반';
  };

  const handleOpenLibModal = () => {
    setLibModalOpen(true);
    loadCloudPops(true);
  };

  const activeLibList = cloudOnline ? cloudPops : localPops;
  const libTypeCounts = activeLibList.reduce(
    (acc, entry) => {
      const tp = classifyPopType(entry);
      acc.all += 1;
      acc[tp] = (acc[tp] || 0) + 1;
      return acc;
    },
    { all: 0, 일반: 0, 구독: 0, 혼합: 0 }
  );
  const filteredLibList = activeLibList.filter((entry) => {
    if (popTypeFilter !== 'all' && classifyPopType(entry) !== popTypeFilter) {
      return false;
    }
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
  const bs = calcBenefitSummary(t, { pkgCash, subCash, mixPriceMode });
  const targetLabel = extractTargetSpendLabel(subCardTarget, subCond, t.cardMonthly);
  const priceAnomalies = computePriceAnomalies(items, count, t, bs, subPkgMonths);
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

  const sumText = bs.isMix
    ? `통합 정상가 ${w_(bs.combinedMsrp)} · 총 혜택 ${
        bs.combinedTotalSave > 0 ? `-${w_(bs.combinedTotalSave)} (${bs.combinedTotalPct}%↓)` : '0원'
      } · 월 이용료 ${
        t.displayMonth ? `${w_(t.displayMonth)}${targetLabel ? ` (${targetLabel})` : ''}` : '미입력'
      } · 캐시백 반영 최종 혜택가 ${bs.combinedFinal ? w_(bs.combinedFinal) : '미입력'}`
    : [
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

  const clientToA3Mm = (clientX, clientY) => {
    const cv = canvasRef.current;
    if (!cv) return null;
    const rect = cv.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * 297,
      y: ((clientY - rect.top) / rect.height) * 420
    };
  };

  const defaultPointColor = (() => {
    if (themeBgRef.current && useBgPaletteTint && themePalette?.accentColor) {
      return themePalette.accentColor;
    }
    const activePreset = themePreset ? POP_THEME_PRESETS.find((p) => p.id === themePreset) : null;
    if (activePreset?.accent) return activePreset.accent;
    const dt = POP_DESIGN_THEMES.find((d) => d.id === designTheme) || POP_DESIGN_THEMES[0];
    return dt?.accent || DEFAULT_MONTHLY.gold;
  })();
  const isPointColorModified =
    String(monthly.gold || '').trim().toLowerCase() !== String(defaultPointColor || '').trim().toLowerCase();

  const hitTestLogo = (pt) => {
    const r = logoDrawRectRef.current;
    if (!pt || !r) return false;
    const pad = 3.5;
    return pt.x >= r.x - pad && pt.x <= r.x + r.w + pad && pt.y >= r.y - pad && pt.y <= r.y + r.h + pad;
  };

  const handleCanvasMouseDown = (e) => {
    const pt = clientToA3Mm(e.clientX, e.clientY);
    if (!hitTestLogo(pt)) return;
    e.preventDefault();
    logoDragRef.current = {
      startMx: pt.x,
      startMy: pt.y,
      origX: promoLogoOffsetX,
      origY: promoLogoOffsetY
    };
    setIsDraggingLogo(true);
  };

  const handleCanvasMouseMove = (e) => {
    const pt = clientToA3Mm(e.clientX, e.clientY);
    if (!pt) return;
    if (logoDragRef.current) {
      const nextX = clamp(Math.round(logoDragRef.current.origX + (pt.x - logoDragRef.current.startMx)), -130, 130);
      const nextY = clamp(Math.round(logoDragRef.current.origY + (pt.y - logoDragRef.current.startMy)), -120, 360);
      setPromoLogoOffsetX(nextX);
      setPromoLogoOffsetY(nextY);
      return;
    }
    const hit = hitTestLogo(pt);
    if (hit !== isHoveringLogo) setIsHoveringLogo(hit);
  };

  const handleCanvasMouseUp = () => {
    if (!logoDragRef.current) return;
    logoDragRef.current = null;
    setIsDraggingLogo(false);
    persistThemeBg({ promoLogoOffsetX, promoLogoOffsetY });
  };

  const handleSaveJpg = async () => {
    const activeItems = items.slice(0, count);
    const bad = activeItems.some((it, idx) => !it.model || !imagesRef.current[idx]);
    const short = bs.isMix
      ? !(bs.combinedFinal > 0 && t.month > 0)
      : (t.gen && !t.save && !(bs.genCashNum > 0 && t.pkg > 0)) || (t.subs && !t.month);
    const hasAnomaly = priceAnomalies.length > 0;
    if ((bad || short || hasAnomaly) && !armedJpgRef.current) {
      armedJpgRef.current = true;
      if (hasAnomaly && !bad && !short) {
        setDlmsg(`⚠️ 금액 이상값 감지: ${priceAnomalies[0]} 그래도 저장하려면 한 번 더 누르세요.`);
      } else {
        setDlmsg('모델명·이미지·금액이 빠졌거나 패키지 혜택이 계산되지 않습니다. 그래도 저장하려면 한 번 더 누르세요.');
      }
      return;
    }
    armedJpgRef.current = false;
    setSavingJpg(true);
    setDlmsg('사진을 만드는 중...');
    try {
      const sampleText =
        JSON.stringify([monthly, STORE, items.map((i) => i.name), pkgName, pkgCond, subCond, subCardTarget, subCareText]) +
        '이달의혜택삼성스토어진주갤러리아패키지구독포함제휴카드청구할인무상수리전문케어서비스캐시백반영시월구독개월총납입액일반구매품목별기간이다릅니다납부원대행사기간제품이미지원정상가합계우리매장준비특별대비할인카드할인전이용료실적통합실부담총유의사항법적고지매장전산최종계약서기준';
      await loadNotoFonts(sampleText);
      const cv = document.createElement('canvas');
      drawPopCanvas(cv, 3508, currentState, imagesRef.current, themeBgRef.current, promoLogoImgRef.current);
      const blob = await new Promise((resolve, reject) =>
        cv.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/jpeg', 0.95)
      );
      const fileName = buildPopJpgFilename(popTitle, pkgName, items, count);
      const u = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = u;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 60000);
      setDlmsg(`'${fileName}' 저장 완료! A3 용지에 맞춰 인쇄하세요.`);
    } catch (_) {
      setDlmsg('저장하지 못했습니다. 다시 눌러주세요.');
    } finally {
      setSavingJpg(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div className="pop-maker-root no-print" role="dialog" aria-modal="true" aria-label="삼성스토어 진주 A3 POP 제작기">
      <style>{`
        .pop-ai-card {
          background: #f8fafc;
          border: 1px solid #cbd5e1;
          border-radius: 9px;
          padding: 11px;
          margin-bottom: 10px;
        }
        .pop-ai-card:last-of-type { margin-bottom: 0; }
        .pop-ai-card-title {
          font-size: 13.5px;
          font-weight: 900;
          color: #1e1b4b;
          margin-bottom: 6px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
        }
        .pop-ai-chips {
          display: flex;
          flex-wrap: wrap;
          gap: 5px;
          margin-top: 6px;
          margin-bottom: 8px;
        }
        .pop-ai-chip {
          border: 1px solid #cbd5e1;
          background: #ffffff;
          color: #334155;
          font-size: 12px;
          font-weight: 700;
          padding: 4px 9px;
          border-radius: 999px;
          cursor: pointer;
          line-height: 1.25;
        }
        .pop-ai-chip:hover {
          background: #eef2ff;
          border-color: #6366f1;
          color: #3730a3;
        }
        .pop-btn-ai {
          width: 100%;
          border: none;
          border-radius: 7px;
          padding: 9px 12px;
          font-size: 13.5px;
          font-weight: 800;
          color: #ffffff;
          background: linear-gradient(135deg, #4338ca, #7c3aed);
          cursor: pointer;
          box-shadow: 0 2px 6px rgba(67, 56, 202, 0.28);
        }
        .pop-btn-ai:hover:not(:disabled) {
          filter: brightness(1.06);
        }
        .pop-btn-ai:disabled {
          opacity: 0.6;
          cursor: wait;
        }
        .pop-ai-status {
          margin-top: 6px;
          padding: 8px 10px;
          border-radius: 7px;
          background: #eef2ff;
          border: 1px solid #c7d2fe;
          color: #312e81;
          font-size: 12.5px;
          font-weight: 700;
          line-height: 1.42;
        }
        .pop-ai-err {
          margin-top: 6px;
          padding: 8px 10px;
          border-radius: 7px;
          background: #fef2f2;
          border: 1px solid #fecaca;
          color: #991b1b;
          font-size: 12.5px;
          font-weight: 700;
          line-height: 1.42;
          word-break: keep-all;
        }
        .pop-ai-lock-card {
          background: #fffbeb;
          border: 1px solid #fcd34d;
          border-radius: 9px;
          padding: 11px;
          margin-bottom: 10px;
        }
        .pop-ai-unlock-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          background: #ecfdf5;
          border: 1px solid #6ee7b7;
          border-radius: 8px;
          padding: 8px 10px;
          margin-bottom: 10px;
          font-size: 12.5px;
          font-weight: 800;
          color: #065f46;
        }
        .pop-lib-backdrop {
          position: fixed;
          inset: 0;
          z-index: 100020;
          background: rgba(8, 13, 38, 0.72);
          backdrop-filter: blur(4px);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 18px;
        }
        .pop-lib-modal {
          width: min(1100px, 94vw);
          max-height: 88vh;
          background: #f8fafc;
          border-radius: 14px;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          box-shadow: 0 24px 64px rgba(0, 0, 0, 0.42);
          border: 1px solid rgba(255, 255, 255, 0.18);
        }
        .pop-lib-header {
          background: linear-gradient(135deg, #0b1438, #14225a);
          color: #ffffff;
          padding: 14px 18px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
        }
        .pop-lib-header-title {
          display: flex;
          align-items: center;
          gap: 10px;
          font-size: 16px;
          font-weight: 900;
        }
        .pop-lib-header-pill {
          font-size: 11px;
          font-weight: 800;
          padding: 3px 9px;
          border-radius: 999px;
          background: rgba(227, 194, 122, 0.2);
          color: #f6d88b;
          border: 1px solid rgba(227, 194, 122, 0.45);
        }
        .pop-lib-toolbar {
          padding: 12px 18px;
          background: #ffffff;
          border-bottom: 1px solid #e2e8f0;
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }
        .pop-lib-search {
          flex: 1 1 260px;
          min-width: 200px;
          padding: 9px 12px !important;
          font-size: 13.5px !important;
          border: 1.5px solid #cbd5e1 !important;
          border-radius: 9px !important;
          margin: 0 !important;
        }
        .pop-lib-filters {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-wrap: wrap;
        }
        .pop-lib-filter-btn {
          border: 1px solid #cbd5e1;
          background: #f1f5f9;
          color: #334155;
          padding: 6px 11px;
          border-radius: 999px;
          font-size: 12px;
          font-weight: 800;
          cursor: pointer;
          transition: all 0.14s ease;
        }
        .pop-lib-filter-btn:hover {
          background: #e2e8f0;
        }
        .pop-lib-filter-btn.active {
          background: #1428a0;
          border-color: #1428a0;
          color: #ffffff;
        }
        .pop-lib-body {
          padding: 16px 18px;
          overflow-y: auto;
          flex: 1 1 auto;
        }
        .pop-lib-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
          gap: 14px;
        }
        .pop-lib-card {
          background: #ffffff;
          border: 1.5px solid #e2e8f0;
          border-radius: 12px;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          box-shadow: 0 2px 8px rgba(15, 23, 42, 0.05);
          transition: transform 0.14s ease, box-shadow 0.14s ease, border-color 0.14s ease;
        }
        .pop-lib-card:hover {
          transform: translateY(-2px);
          box-shadow: 0 10px 22px rgba(15, 23, 42, 0.11);
          border-color: #93c5fd;
        }
        .pop-lib-card.active {
          border-color: #1428a0;
          box-shadow: 0 0 0 3px rgba(20, 40, 160, 0.14);
        }
        .pop-lib-card-inner {
          padding: 12px 13px;
          display: flex;
          flex-direction: column;
          gap: 8px;
          flex: 1 1 auto;
        }
        .pop-lib-thumbs {
          display: flex;
          gap: 6px;
          background: #f1f5f9;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          padding: 6px;
          min-height: 88px;
          align-items: center;
          justify-content: center;
        }
        .pop-lib-thumb {
          flex: 1 1 0;
          height: 76px;
          object-fit: contain;
          background: #ffffff;
          border-radius: 6px;
          padding: 3px;
          border: 1px solid #e2e8f0;
        }
        .pop-lib-title-row {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 8px;
        }
        .pop-lib-card-title {
          font-size: 15px;
          font-weight: 900;
          color: #0f172a;
          line-height: 1.3;
          word-break: keep-all;
        }
        .pop-lib-badges {
          display: flex;
          gap: 4px;
          flex-wrap: wrap;
          flex-shrink: 0;
        }
        .pop-lib-badge {
          font-size: 10.5px;
          font-weight: 800;
          padding: 2px 7px;
          border-radius: 999px;
          white-space: nowrap;
        }
        .pop-lib-items {
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 7px;
          padding: 7px 9px;
          font-size: 11.5px;
          color: #334155;
          line-height: 1.48;
        }
        .pop-lib-price-row {
          font-size: 12px;
          font-weight: 800;
          color: #1428a0;
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
        }
        .pop-lib-meta {
          font-size: 11px;
          color: #64748b;
          margin-top: auto;
        }
        .pop-lib-actions {
          display: flex;
          gap: 7px;
          margin-top: 2px;
        }
        .pop-promo-upload-box {
          border: 2px dashed #6366f1;
          background: linear-gradient(180deg, #eef2ff, #f8fafc);
          border-radius: 10px;
          padding: 10px;
          text-align: center;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .pop-promo-upload-box:hover {
          background: linear-gradient(180deg, #e0e7ff, #eef2ff);
          border-color: #4338ca;
        }
        .pop-promo-extract-box {
          margin-top: 8px;
          padding: 8px;
          border-radius: 8px;
          background: #eef2ff;
          border: 1px solid #c7d2fe;
          font-size: 11px;
          color: #1e1b4b;
          display: flex;
          flex-direction: column;
          gap: 5px;
        }
      `}</style>
      <div className="pop-maker-topbar">
        <div className="pop-maker-topbar-title">
          <span>🖼️ 삼성스토어 진주 A3 POP 제작기</span>
          <span className="pop-maker-topbar-badge">PC 오프라인 전용</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            type="button"
            className="pop-maker-close-btn"
            style={{ opacity: historyMeta.canUndo ? 1 : 0.45, padding: '6px 10px' }}
            disabled={!historyMeta.canUndo}
            onClick={handleUndo}
            title="되돌리기 (Ctrl+Z)"
          >
            ↩️
          </button>
          <button
            type="button"
            className="pop-maker-close-btn"
            style={{ opacity: historyMeta.canRedo ? 1 : 0.45, padding: '6px 10px' }}
            disabled={!historyMeta.canRedo}
            onClick={handleRedo}
            title="다시하기 (Ctrl+Y)"
          >
            ↪️
          </button>
          <button type="button" className="pop-maker-close-btn" onClick={requestClosePop}>
            ✕ 닫기 (계산기로 돌아가기){hasUnsavedWork ? ' · 미저장' : ''}
          </button>
        </div>
      </div>

      <div className="pop-wrap">
        <aside ref={asideRef} className="pop-aside">
          <section className="pop-section">
            <h1>삼성스토어 진주 POP</h1>
            <div className="pop-msg">버전 {VERSION}</div>
            <button type="button" className="pop-btn" onClick={handleSaveJpg} disabled={savingJpg}>
              A3 JPG 사진 저장
            </button>
            <div className="pop-btn-row" style={{ marginTop: '6px' }}>
              <button
                type="button"
                className="pop-btn-ghost"
                style={{ flex: '1 1 0' }}
                onClick={handleResetPopForm}
              >
                ✨ 새로 작성
              </button>
              <button
                type="button"
                className="pop-btn-sub"
                style={{ flex: '1 1 0' }}
                onClick={handleDuplicateCurrentPop}
              >
                📄 현재 POP 복제
              </button>
            </div>
            {draftMsg && (
              <div className="pop-msg" role="status" style={{ color: '#0f766e', fontWeight: 700 }}>
                {draftMsg}
              </div>
            )}
            {dlmsg && <div className="pop-msg" role="status">{dlmsg}</div>}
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
                <span>
                  {canOverwriteActivePop
                    ? `📝 수정 중: ${popTitle || '제목 없음'}`
                    : `📋 타인 작성분 (${activePopCreator || '미상'}) · 사본 저장`}
                </span>
                <button
                  type="button"
                  className="pop-btn-ghost"
                  style={{ padding: '2px 7px', fontSize: '11px' }}
                  onClick={() => {
                    setActivePopId(null);
                    setActivePopCreator('');
                  }}
                >
                  새로 저장 전환
                </button>
              </div>
            )}
            <div className="pop-btn-row">
              <button
                type="button"
                className="pop-btn-amber"
                style={{ flex: '1 1 0' }}
                onClick={handleSaveCloudPop}
                disabled={isSavingPop}
              >
                {activePopId
                  ? canOverwriteActivePop
                    ? '☁️ 수정 저장'
                    : '📋 사본으로 저장'
                  : '☁️ POP 저장'}
              </button>
              <button
                type="button"
                className="pop-btn-sub"
                style={{ flex: '1 1 0', fontWeight: 800, whiteSpace: 'nowrap' }}
                onClick={handleOpenLibModal}
              >
                📂 보관함 목록 ({activeLibList.length})
              </button>
            </div>

            <div className="pop-msg" role="status" style={{ fontWeight: 700, color: '#1428a0' }}>
              {libMsg || (cloudOnline ? `총 ${cloudPops.length}건 저장됨 · 클릭해 크게 보기` : `오프라인 백업 ${localPops.length}건 표시 중`)}
            </div>
          </section>

          <section className="pop-section">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', marginBottom: '6px' }}>
              <h2 style={{ margin: 0 }}>🎨 POP 디자인 스튜디오</h2>
              <button
                type="button"
                className="pop-btn-sub"
                style={{ padding: '5px 10px', fontSize: '12.5px', fontWeight: 800, whiteSpace: 'nowrap' }}
                onClick={handleAutoRecommendDesign}
                title="현재 제품 수·구독/할인율에 맞는 최적 템플릿 자동 추천"
              >
                ✨ 자동 추천
              </button>
            </div>

            <div className="pop-tab-bar" style={{ marginTop: 0, marginBottom: '10px' }}>
              {[
                { id: 'template', label: '⚡ 템플릿' },
                { id: 'ai', label: '🤖 AI 생성' },
                { id: 'layout', label: '📐 배치·디테일' },
                { id: 'bg', label: '🖼️ 배경·로고' }
              ].map((tb) => (
                <button
                  key={tb.id}
                  type="button"
                  className={`pop-tab-btn ${studioTab === tb.id ? 'active' : ''}`}
                  style={{ fontSize: '12.5px', padding: '7px 4px', whiteSpace: 'nowrap' }}
                  onClick={() => setStudioTab(tb.id)}
                >
                  {tb.label}
                </button>
              ))}
            </div>

            {studioTab === 'template' && (
              <div>
                {themeBgRef.current && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '6px',
                      marginBottom: '6px',
                      padding: '5px 8px',
                      borderRadius: '7px',
                      background: '#eef2ff',
                      border: '1px solid #c7d2fe',
                      fontSize: '10.5px',
                      fontWeight: 700,
                      color: '#312e81'
                    }}
                  >
                    <span>🖼️ 커스텀 배경 적용 중</span>
                    <button
                      type="button"
                      className="pop-btn-ghost"
                      style={{ padding: '2px 7px', fontSize: '10px', whiteSpace: 'nowrap' }}
                      onClick={handleClearThemeBg}
                    >
                      배경 제거
                    </button>
                  </div>
                )}
                <div className="pop-msg" style={{ marginTop: 0, marginBottom: '6px' }}>
                  테마 · 배치 · 폰트 · 배지 · 자동 누끼가 세트로 완성된 프로 템플릿입니다.
                </div>
                {(() => {
                  const ssfTpl = POP_STUDIO_TEMPLATES.find((x) => x.id === 'ssf_7th_jan');
                  if (!ssfTpl) return null;
                  const active = designTheme === 'ssf_7th' && !themePreset;
                  return (
                    <button
                      type="button"
                      onClick={() => handleApplyStudioTemplate(ssfTpl)}
                      style={{
                        width: '100%',
                        marginBottom: '8px',
                        padding: '10px 11px',
                        borderRadius: '10px',
                        border: active ? '2px solid #2c5e8a' : '1.5px solid #66ad7b',
                        background: 'linear-gradient(120deg, #ffffff 0%, #f1f9f4 58%, #e4f3ea 100%)',
                        boxShadow: active ? '0 0 0 2px rgba(62,117,162,0.28)' : '0 2px 6px rgba(62,117,162,0.10)',
                        cursor: 'pointer',
                        textAlign: 'left',
                        position: 'relative',
                        overflow: 'hidden'
                      }}
                    >
                      <div
                        style={{
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          right: 0,
                          height: '4px',
                          background: 'linear-gradient(90deg, #3e75a2, #66ad7b, #b3d467)'
                        }}
                      />
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                        <span style={{ fontSize: '13.5px', fontWeight: 900, color: '#0f2942' }}>
                          🍀 1~2월 삼세페 7주년 공식 테마
                        </span>
                        <span
                          style={{
                            fontSize: '10px',
                            fontWeight: 900,
                            padding: '2px 7px',
                            borderRadius: '999px',
                            background: 'linear-gradient(90deg, #3e75a2, #66ad7b, #b3d467)',
                            color: '#ffffff',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          무료 벡터 제작
                        </span>
                      </div>
                      <div style={{ fontSize: '11.5px', color: '#2c6684', fontWeight: 700, marginTop: '3px' }}>
                        블루→에메랄드→라임 · 클로버 7주년 심볼 · 1~2월 문구·기간 원클릭 반영
                      </div>
                    </button>
                  );
                })()}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                  {POP_STUDIO_TEMPLATES.filter((t) => t.id !== 'ssf_7th_jan').map((tpl) => {
                    const dt = POP_DESIGN_THEMES.find((d) => d.id === tpl.designTheme) || POP_DESIGN_THEMES[0];
                    const active =
                      designTheme === tpl.designTheme &&
                      layoutMode === tpl.layoutMode &&
                      headlineStyle === tpl.headlineStyle;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => handleApplyStudioTemplate(tpl)}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'flex-start',
                          gap: '2px',
                          padding: '7px 8px',
                          borderRadius: '8px',
                          border: active ? `2px solid ${dt.isLight ? '#0f172a' : dt.accent}` : '1px solid #cbd5e1',
                          background: `linear-gradient(135deg, ${dt.top}, ${dt.mid})`,
                          color: dt.isLight ? '#0f172a' : '#ffffff',
                          cursor: 'pointer',
                          textAlign: 'left',
                          boxShadow: active ? `0 0 0 2px ${hexToRgba(dt.accent, 0.35)}` : 'none'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', width: '100%' }}>
                          <span
                            style={{
                              width: '8px',
                              height: '8px',
                              borderRadius: '999px',
                              background: dt.accent,
                              border: dt.isLight ? '1px solid rgba(0,0,0,0.25)' : '1px solid rgba(255,255,255,0.6)',
                              flex: '0 0 auto'
                            }}
                          />
                          <span style={{ fontSize: '13px', fontWeight: 900, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {tpl.label}
                          </span>
                        </div>
                        <span style={{ fontSize: '11.5px', opacity: dt.isLight ? 0.78 : 0.88 }}>{tpl.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {studioTab === 'ai' && (
              <div>
                <div className="pop-ai-card">
                  <div className="pop-ai-card-title">
                    <span>✍️ AI 카피 · 혜택 자동 작성</span>
                    <span
                      style={{
                        background: '#dcfce7',
                        color: '#166534',
                        padding: '1px 6px',
                        borderRadius: '999px',
                        fontSize: '9.5px',
                        fontWeight: 800
                      }}
                    >
                      무료
                    </span>
                  </div>
                  <label htmlFor="pop-ai-tone" style={{ marginTop: '2px' }}>문구 톤앤매너</label>
                  <select
                    id="pop-ai-tone"
                    value={aiCopyTone}
                    disabled={Boolean(aiBusy)}
                    onChange={(e) => setAiCopyTone(e.target.value)}
                    style={{ marginBottom: '6px' }}
                  >
                    {POP_AI_COPY_TONES.map((tn) => (
                      <option key={tn.id} value={tn.id}>{tn.label}</option>
                    ))}
                  </select>
                  <div style={{ display: 'flex', gap: '6px', alignItems: 'stretch' }}>
                    <button
                      type="button"
                      className="pop-btn-ai"
                      style={{ flex: '1 1 0', marginTop: 0 }}
                      disabled={Boolean(aiBusy)}
                      onClick={handleAiGenerateCopy}
                    >
                      {aiBusy === 'copy' ? '⏳ AI 카피 작성 중...' : '✨ AI 문구 자동 완성'}
                    </button>
                    <button
                      type="button"
                      className="pop-btn-ghost"
                      style={{ flex: '0 0 auto', marginTop: 0, padding: '0 10px', fontSize: '12px', fontWeight: 800, whiteSpace: 'nowrap' }}
                      onClick={() => setShowFreeAiGuide(true)}
                      title="무료 플랜 AI 생성 기준표 확인"
                    >
                      📋 기준표
                    </button>
                  </div>
                </div>

                {!aiUnlocked ? (
                  <div className="pop-ai-lock-card">
                    <div className="pop-ai-card-title" style={{ color: '#92400e' }}>
                      <span>🔒 유료 AI 이미지 기능 (관리자 잠금)</span>
                    </div>
                    <div className="pop-msg" style={{ marginTop: 0, marginBottom: '6px', color: '#78350f' }}>
                      🎨 AI 맞춤 배경 생성 · 🛋️ AI 쇼룸 인테리어 연출컷은 관리자 비밀번호 입력 후 사용할 수 있습니다.
                    </div>
                    <form onSubmit={handleUnlockPaidAi} style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
                      <input
                        ref={aiPwInputRef}
                        type={showAiPw ? 'text' : 'password'}
                        name="pop_ai_unlock_pin"
                        inputMode="numeric"
                        autoComplete="new-password"
                        placeholder="관리자 비밀번호 입력"
                        value={aiPwInput}
                        disabled={Boolean(aiBusy)}
                        onChange={(e) => setAiPwInput(e.target.value)}
                        style={{ flex: '1 1 0', minWidth: 0, marginTop: 0 }}
                      />
                      <button
                        type="button"
                        className="pop-btn-ghost"
                        disabled={Boolean(aiBusy)}
                        onClick={() => setShowAiPw((v) => !v)}
                        title="비밀번호 보기/숨기기"
                        aria-label="비밀번호 보기/숨기기"
                        style={{ flex: '0 0 auto', padding: '6px 8px', fontSize: '12px', lineHeight: 1, marginTop: 0 }}
                      >
                        {showAiPw ? '🙈' : '👁️'}
                      </button>
                      <button
                        type="submit"
                        className="pop-btn-amber"
                        disabled={Boolean(aiBusy)}
                        style={{ flex: '0 0 auto', padding: '7px 12px', fontSize: '12.5px', whiteSpace: 'nowrap', marginTop: 0 }}
                      >
                        {aiBusy === 'auth' ? '확인 중...' : '🔓 잠금 해제'}
                      </button>
                    </form>
                  </div>
                ) : (
                  <>
                    <div className="pop-ai-unlock-bar">
                      <span>🔓 유료 AI 잠금 해제됨</span>
                      <button
                        type="button"
                        className="pop-btn-ghost"
                        style={{ padding: '4px 10px', fontSize: '12px', whiteSpace: 'nowrap' }}
                        disabled={Boolean(aiBusy)}
                        onClick={handleLockPaidAi}
                      >
                        🔒 잠그기
                      </button>
                    </div>

                    <div className="pop-ai-card">
                      <div className="pop-ai-card-title">
                        <span>🎨 AI 맞춤 배경 생성</span>
                        <span
                          style={{
                            background: '#fef3c7',
                            color: '#92400e',
                            padding: '1px 6px',
                            borderRadius: '999px',
                            fontSize: '9.5px',
                            fontWeight: 800
                          }}
                        >
                          유료
                        </span>
                      </div>
                      <input
                        type="text"
                        placeholder="예: 갤러리아 웨딩 럭셔리 골드"
                        value={aiBgPrompt}
                        onChange={(e) => setAiBgPrompt(e.target.value)}
                        disabled={Boolean(aiBusy)}
                        style={{ marginTop: '2px' }}
                      />
                      <div className="pop-ai-chips">
                        {POP_AI_BG_CHIPS.map((chip) => (
                          <button
                            key={chip}
                            type="button"
                            className="pop-ai-chip"
                            disabled={Boolean(aiBusy)}
                            onClick={() => setAiBgPrompt(chip)}
                          >
                            {chip}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="pop-btn-ai"
                        disabled={Boolean(aiBusy)}
                        onClick={handleAiGenerateBg}
                      >
                        {aiBusy === 'bg' ? '⏳ AI 배경 생성 중...' : '✨ AI 배경 생성'}
                      </button>
                    </div>

                    <div className="pop-ai-card">
                      <div className="pop-ai-card-title">
                        <span>🛋️ AI 쇼룸 인테리어 연출컷</span>
                        <span
                          style={{
                            background: '#fef3c7',
                            color: '#92400e',
                            padding: '1px 6px',
                            borderRadius: '999px',
                            fontSize: '9.5px',
                            fontWeight: 800
                          }}
                        >
                          유료
                        </span>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '0.8fr 1.2fr', gap: '5px', marginBottom: '6px' }}>
                        <div>
                          <label htmlFor="pop-ai-slot" style={{ marginTop: '2px' }}>대상 제품</label>
                          <select
                            id="pop-ai-slot"
                            value={Math.min(aiShowroomIdx, count - 1)}
                            disabled={Boolean(aiBusy)}
                            onChange={(e) => setAiShowroomIdx(Number(e.target.value) || 0)}
                          >
                            {Array.from({ length: count }).map((_, idx) => (
                              <option key={idx} value={idx}>
                                제품 {idx + 1}{imagesRef.current[idx] ? '' : ' (사진없음)'}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label htmlFor="pop-ai-room" style={{ marginTop: '2px' }}>공간 스타일</label>
                          <select
                            id="pop-ai-room"
                            value={aiRoomStyle}
                            disabled={Boolean(aiBusy)}
                            onChange={(e) => setAiRoomStyle(e.target.value)}
                          >
                            {POP_AI_ROOM_STYLES.map((rs) => (
                              <option key={rs.id} value={rs.id}>{rs.label}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="pop-btn-ai"
                        disabled={Boolean(aiBusy)}
                        onClick={() => handleAiShowroomTransform(Math.min(aiShowroomIdx, count - 1))}
                      >
                        {aiBusy === 'showroom' ? '⏳ 쇼룸 연출컷 변환 중...' : '✨ 쇼룸 연출컷 변환'}
                      </button>
                      {origImagesRef.current[Math.min(aiShowroomIdx, count - 1)] && (
                        <button
                          type="button"
                          className="pop-btn-ghost"
                          style={{ width: '100%', marginTop: '5px', padding: '5px 8px', fontSize: '11px' }}
                          disabled={Boolean(aiBusy)}
                          onClick={() => handleRestoreOriginalImage(Math.min(aiShowroomIdx, count - 1))}
                        >
                          ↩️ 제품 {Math.min(aiShowroomIdx, count - 1) + 1} 원본 복구
                        </button>
                      )}
                    </div>
                  </>
                )}

                {aiMsg && (
                  <div className="pop-ai-status" role="status">{aiMsg}</div>
                )}
                {aiErr && (
                  <div className="pop-ai-err" role="alert">⚠️ {aiErr}</div>
                )}
              </div>
            )}

            {studioTab === 'layout' && (
              <div>
                {themeBgRef.current && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '6px',
                      marginBottom: '6px',
                      padding: '5px 8px',
                      borderRadius: '7px',
                      background: '#eef2ff',
                      border: '1px solid #c7d2fe',
                      fontSize: '10.5px',
                      fontWeight: 700,
                      color: '#312e81'
                    }}
                  >
                    <span>🖼️ 커스텀 배경 적용 중 (테마 색감 즉시 연동)</span>
                    <button
                      type="button"
                      className="pop-btn-ghost"
                      style={{ padding: '2px 7px', fontSize: '10px', whiteSpace: 'nowrap' }}
                      onClick={handleClearThemeBg}
                    >
                      배경 제거
                    </button>
                  </div>
                )}
                <label style={{ marginTop: 0 }}>전체 연출 테마 ({POP_DESIGN_THEMES.length}종)</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '5px', marginTop: '4px' }}>
                  {POP_DESIGN_THEMES.map((dt) => {
                    const active = designTheme === dt.id && !themePreset;
                    return (
                      <button
                        key={dt.id}
                        type="button"
                        onClick={() => {
                          setDesignTheme(dt.id);
                          setThemePreset('');
                          setUseBgPaletteTint(false);
                          dirtyMonthlyRef.current = true;
                          setMonthly((prev) => ({ ...prev, gold: dt.accent }));
                          persistThemeBg({ designTheme: dt.id, preset: '', useBgPaletteTint: false });
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '5px',
                          padding: '6px 7px',
                          borderRadius: '7px',
                          border: active ? `2px solid ${dt.isLight ? '#0f172a' : dt.accent}` : '1px solid #cbd5e1',
                          background: dt.accentEnd
                            ? `linear-gradient(135deg, ${dt.top} 0%, ${dt.bot} 100%)`
                            : `linear-gradient(135deg, ${dt.top}, ${dt.mid})`,
                          color: dt.isLight ? '#0f172a' : '#ffffff',
                          fontSize: '13px',
                          fontWeight: 800,
                          cursor: 'pointer'
                        }}
                      >
                        <span
                          style={{
                            width: dt.accentEnd ? '14px' : '8px',
                            height: '8px',
                            borderRadius: '999px',
                            background: dt.accentEnd
                              ? `linear-gradient(90deg, ${dt.accent}, ${dt.accentMid || dt.accent}, ${dt.accentEnd})`
                              : dt.accent,
                            flex: '0 0 auto',
                            border: dt.isLight ? '1px solid rgba(0,0,0,0.2)' : '1px solid rgba(255,255,255,0.6)'
                          }}
                        />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{dt.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', marginTop: '10px' }}>
                  <label style={{ margin: 0 }}>제품 배치 엔진 (6종)</label>
                  <button
                    type="button"
                    className="pop-mini-btn hero"
                    onClick={handleCycleRecommendedLayout}
                    title={`누를 때마다 ${count}개 진열 추천 배치 ${countLayoutRec.picks.length}종을 순서대로 바로 적용합니다`}
                  >
                    {recCycleLabel}
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', marginTop: '5px' }}>
                  {POP_LAYOUT_MODES.map((lm) => {
                    const active = layoutMode === lm.id;
                    const isBest = lm.id === countLayoutRec.best;
                    const isPick = countLayoutRec.picks.includes(lm.id);
                    const descText = count === 5 && POP_LAYOUT_DESC_5[lm.id] ? POP_LAYOUT_DESC_5[lm.id] : lm.desc;
                    return (
                      <button
                        key={lm.id}
                        type="button"
                        onClick={() => handleSelectLayoutMode(lm.id)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '7px',
                          padding: '7px 9px',
                          borderRadius: '7px',
                          border: active ? '2px solid #1428a0' : isBest ? '1.5px solid #f59e0b' : '1px solid #cbd5e1',
                          background: active ? '#eef2ff' : isBest ? '#fffbeb' : '#f8fafc',
                          color: active ? '#1428a0' : '#1e293b',
                          cursor: 'pointer',
                          textAlign: 'left'
                        }}
                      >
                        <LayoutWireframeIcon mode={lm.id} active={active} />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '13px', fontWeight: 800, whiteSpace: 'nowrap' }}>
                            {lm.label}
                            {isBest ? (
                              <span className="pop-layout-rec-badge best">⭐ 추천</span>
                            ) : isPick ? (
                              <span className="pop-layout-rec-badge alt">추천</span>
                            ) : null}
                          </div>
                          <div style={{ fontSize: '11px', color: active ? '#3730a3' : '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {descText}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', marginTop: '8px' }}>
                  <div>
                    <label htmlFor="pop-hl-style" style={{ marginTop: 0 }}>제목 스타일</label>
                    <select
                      id="pop-hl-style"
                      value={headlineStyle}
                      onChange={(e) => {
                        const next = e.target.value;
                        setHeadlineStyle(next);
                        persistThemeBg({ headlineStyle: next });
                      }}
                    >
                      {POP_HEADLINE_STYLES.map((hs) => (
                        <option key={hs.id} value={hs.id}>{hs.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="pop-sticker" style={{ marginTop: 0 }}>코너 스티커</label>
                    <select
                      id="pop-sticker"
                      value={badgeSticker}
                      onChange={(e) => {
                        const next = e.target.value;
                        setBadgeSticker(next);
                        persistThemeBg({ badgeSticker: next });
                      }}
                    >
                      {POP_BADGE_STICKERS.map((bs) => (
                        <option key={bs.id} value={bs.id}>{bs.label}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <label className="pop-care-check" style={{ marginTop: '8px' }}>
                  <input
                    type="checkbox"
                    checked={autoCutout}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setAutoCutout(next);
                      persistThemeBg({ autoCutout: next });
                    }}
                  />
                  <span>✨ 흰 배경 자동 누끼 (쇼룸·콜라주 입체 연출)</span>
                </label>
                <label className="pop-care-check" style={{ marginTop: '6px' }}>
                  <input
                    type="checkbox"
                    checked={showNoPhoto}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setShowNoPhoto(next);
                      persistThemeBg({ showNoPhoto: next });
                    }}
                  />
                  <span>📵 우측 상단 '사진촬영 금지' 로고 표시</span>
                </label>
              </div>
            )}

            {studioTab === 'bg' && (
              <div>
                <div className="pop-msg" style={{ marginTop: 0, marginBottom: '6px' }}>
                  회사 행사 포스터나 로고 이미지를 올리면 배경·문구·로고를 자동 추출하고 위치까지 조정할 수 있습니다.
                </div>

                <input
                  ref={bgFileInputRef}
                  type="file"
                  accept="image/*"
                  aria-label="회사 프로모션 및 배경 이미지 파일 선택"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleUseThemeBgFile(file);
                    e.target.value = '';
                  }}
                />
                <div
                  className="pop-promo-upload-box"
                  role="button"
                  tabIndex={0}
                  onClick={() => bgFileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      bgFileInputRef.current?.click();
                    }
                  }}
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
                  <div style={{ fontSize: '12px', fontWeight: 900, color: '#312e81', marginBottom: '3px' }}>
                    📁 회사 프로모션 · 배경 이미지 첨부
                  </div>
                  <div style={{ fontSize: '10px', color: '#475569', lineHeight: 1.4, wordBreak: 'keep-all' }}>
                    클릭 · 드래그 · Ctrl+V 붙여넣기<br />
                    행사 포스터 첨부 시 <strong>글꼴 · 컬러(그라데이션) · 로고 · 문구</strong>를 무료로 자동 반영합니다.
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '6px' }}>
                  <label className="pop-care-check" style={{ marginTop: 0, flex: '1 1 auto' }}>
                    <input
                      type="checkbox"
                      checked={autoExtractPromo}
                      onChange={(e) => setAutoExtractPromo(e.target.checked)}
                    />
                    <span>첨부 시 프로모션 로고·문구 자동 추출 (무료 AI)</span>
                  </label>
                  <button
                    type="button"
                    className="pop-btn-ghost"
                    style={{ flex: '0 0 auto', marginTop: 0, padding: '6px 9px', fontSize: '11.5px', fontWeight: 800, whiteSpace: 'nowrap' }}
                    onClick={() => setShowFreeAiGuide(true)}
                    title="무료 플랜 AI 생성 기준표 확인"
                  >
                    📋 기준표
                  </button>
                </div>

                {themeBgRef.current && (
                  <>
                    <div style={{ display: 'flex', gap: '6px', alignItems: 'stretch', marginTop: '6px' }}>
                      <button
                        type="button"
                        className="pop-btn-ai"
                        style={{ flex: '1 1 0', marginTop: 0 }}
                        disabled={isExtractingPromo}
                        onClick={() => handleExtractPromoFromBg(themeBgRef.current, themePalette)}
                      >
                        {isExtractingPromo ? '⏳ 그래픽 로고·문구 분석 중...' : '✨ 프로모션 로고·문구 다시 추출'}
                      </button>
                      <button
                        type="button"
                        className="pop-btn-ghost"
                        style={{ flex: '0 0 auto', marginTop: 0, padding: '0 10px', fontSize: '12px', fontWeight: 800, whiteSpace: 'nowrap' }}
                        onClick={() => setShowFreeAiGuide(true)}
                        title="무료 플랜 AI 생성 기준표 확인"
                      >
                        📋 기준표
                      </button>
                    </div>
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
                    <button
                      type="button"
                      className="pop-btn-danger"
                      style={{ width: '100%', marginTop: '8px' }}
                      onClick={handleClearThemeBg}
                    >
                      🗑️ 배경 이미지 제거
                    </button>
                  </>
                )}

                <input
                  ref={promoLogoFileInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleUploadPromoLogoFile(file);
                    e.target.value = '';
                  }}
                />

                {!(promoLogoImgRef.current || promoExtractInfo || monthly.promoLogo) && (
                  <button
                    type="button"
                    className="pop-btn-sub"
                    style={{ width: '100%', marginTop: '8px', padding: '7px 10px', fontSize: '11px', fontWeight: 800 }}
                    onClick={() => promoLogoFileInputRef.current?.click()}
                  >
                    📁 행사 로고 파일만 직접 첨부
                  </button>
                )}

                {(promoLogoImgRef.current || promoExtractInfo || monthly.promoLogo) && (
                  <div className="pop-promo-extract-box">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                      <span style={{ fontWeight: 900 }}>
                        {promoLogoImgRef.current ? '🏷️ 행사 그래픽 로고 위치·크기' : '🏷️ 행사 로고 배지'}
                      </span>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <button
                          type="button"
                          className="pop-btn-ghost"
                          style={{ padding: '2px 6px', fontSize: '10px', whiteSpace: 'nowrap' }}
                          onClick={() => promoLogoFileInputRef.current?.click()}
                        >
                          📁 로고 교체
                        </button>
                        <button
                          type="button"
                          className="pop-btn-danger"
                          style={{ padding: '2px 6px', fontSize: '10px', whiteSpace: 'nowrap' }}
                          onClick={handleDeletePromoLogo}
                        >
                          삭제
                        </button>
                      </div>
                    </div>

                    {promoLogoImgRef.current && promoLogoDataUrlRef.current && (
                      <div
                        style={{
                          backgroundImage:
                            'linear-gradient(45deg,#e2e8f0 25%,transparent 25%),linear-gradient(-45deg,#e2e8f0 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#e2e8f0 75%),linear-gradient(-45deg,transparent 75%,#e2e8f0 75%)',
                          backgroundSize: '12px 12px',
                          backgroundPosition: '0 0,0 6px,6px -6px,-6px 0',
                          backgroundColor: '#ffffff',
                          border: '1px solid #cbd5e1',
                          borderRadius: '6px',
                          padding: '6px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          minHeight: '46px'
                        }}
                      >
                        <img
                          src={promoLogoDataUrlRef.current}
                          alt="행사 로고 미리보기"
                          style={{ maxWidth: '100%', maxHeight: '48px', objectFit: 'contain' }}
                        />
                      </div>
                    )}

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '4px' }}>
                      {[
                        { id: 'graphic_header', label: '상단 중앙' },
                        { id: 'graphic_headline', label: '제목 대체' },
                        { id: 'graphic_right', label: '상단 우측' },
                        { id: 'graphic_footer', label: '하단 우측' },
                        { id: 'text_badge', label: '텍스트' },
                        { id: 'none', label: '숨김' }
                      ].map((md) => {
                        const active = promoLogoMode === md.id;
                        const disabled =
                          ['graphic_header', 'graphic_headline', 'graphic_right', 'graphic_footer'].includes(md.id) &&
                          !promoLogoImgRef.current;
                        return (
                          <button
                            key={md.id}
                            type="button"
                            disabled={disabled}
                            onClick={() => {
                              setPromoLogoMode(md.id);
                              setPromoLogoOffsetX(0);
                              setPromoLogoOffsetY(0);
                              persistThemeBg({ promoLogoMode: md.id, promoLogoOffsetX: 0, promoLogoOffsetY: 0 });
                            }}
                            style={{
                              padding: '6px 4px',
                              borderRadius: '6px',
                              fontSize: '12px',
                              fontWeight: 800,
                              border: active ? '1.5px solid #1428a0' : '1px solid #cbd5e1',
                              background: active ? '#1428a0' : disabled ? '#f1f5f9' : '#ffffff',
                              color: active ? '#ffffff' : disabled ? '#94a3b8' : '#334155',
                              cursor: disabled ? 'not-allowed' : 'pointer',
                              whiteSpace: 'nowrap'
                            }}
                          >
                            {md.label}
                          </button>
                        );
                      })}
                    </div>

                    {promoLogoMode !== 'none' && (
                      <>
                        <div style={{ fontSize: '12px', color: '#4338ca', fontWeight: 700, marginTop: '4px' }}>
                          💡 미리보기에서 로고를 마우스로 직접 끌어 이동할 수 있습니다.
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                          <div>
                            <label htmlFor="pop-logo-ox" style={{ marginTop: 0, fontSize: '12px' }}>
                              좌우 (X): {promoLogoOffsetX}mm
                            </label>
                            <input
                              id="pop-logo-ox"
                              type="range"
                              min={-130}
                              max={130}
                              step={2}
                              value={promoLogoOffsetX}
                              onChange={(e) => {
                                const nextX = Number(e.target.value);
                                setPromoLogoOffsetX(nextX);
                                persistThemeBg({ promoLogoOffsetX: nextX });
                              }}
                              style={{ width: '100%', padding: 0, cursor: 'pointer' }}
                            />
                          </div>
                          <div>
                            <label htmlFor="pop-logo-oy" style={{ marginTop: 0, fontSize: '12px' }}>
                              상하 (Y): {promoLogoOffsetY}mm
                            </label>
                            <input
                              id="pop-logo-oy"
                              type="range"
                              min={-120}
                              max={360}
                              step={2}
                              value={promoLogoOffsetY}
                              onChange={(e) => {
                                const nextY = Number(e.target.value);
                                setPromoLogoOffsetY(nextY);
                                persistThemeBg({ promoLogoOffsetY: nextY });
                              }}
                              style={{ width: '100%', padding: 0, cursor: 'pointer' }}
                            />
                          </div>
                        </div>
                        {(promoLogoOffsetX !== 0 || promoLogoOffsetY !== 0) && (
                          <button
                            type="button"
                            className="pop-btn-ghost"
                            style={{ width: '100%', padding: '6px 10px', fontSize: '12px' }}
                            onClick={() => {
                              setPromoLogoOffsetX(0);
                              setPromoLogoOffsetY(0);
                              persistThemeBg({ promoLogoOffsetX: 0, promoLogoOffsetY: 0 });
                            }}
                          >
                            ↺ 로고 위치 초기화
                          </button>
                        )}
                      </>
                    )}

                    {promoLogoMode !== 'none' && (
                      <>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '4px' }}>
                          <label htmlFor="pop-logo-scale" style={{ margin: 0, fontSize: '12.5px' }}>
                            로고 크기: {promoLogoScale}%
                          </label>
                          {promoLogoScale !== 100 && (
                            <button
                              type="button"
                              className="pop-btn-ghost"
                              style={{ padding: '2px 8px', fontSize: '11.5px' }}
                              onClick={() => {
                                setPromoLogoScale(100);
                                persistThemeBg({ promoLogoScale: 100 });
                              }}
                            >
                              100%
                            </button>
                          )}
                        </div>
                        <input
                          id="pop-logo-scale"
                          type="range"
                          min={50}
                          max={300}
                          step={10}
                          value={promoLogoScale}
                          onChange={(e) => {
                            const nextScale = Number(e.target.value);
                            setPromoLogoScale(nextScale);
                            persistThemeBg({ promoLogoScale: nextScale });
                          }}
                          style={{ width: '100%', padding: 0, cursor: 'pointer' }}
                        />
                      </>
                    )}

                    {promoLogoImgRef.current && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '4px' }}>
                        <label className="pop-care-check" style={{ margin: 0, flex: '1 1 auto', fontSize: '12.5px', padding: '6px 10px' }}>
                          <input
                            type="checkbox"
                            checked={promoLogoCutout}
                            onChange={(e) => handleTogglePromoLogoCutout(e.target.checked)}
                          />
                          <span>로고 배경 투명 누끼</span>
                        </label>
                        <button
                          type="button"
                          className="pop-mini-btn hero"
                          style={{ padding: '6px 9px', fontSize: '11.5px', whiteSpace: 'nowrap', flex: '0 0 auto' }}
                          onClick={handleRepairPromoLogoHoles}
                          title="기존 저장된 로고 이미지에 남은 ㅇ·ㅁ·ㅍ 내부 흰 구멍을 즉시 제거합니다 (클로버 속 작은 흰 글씨는 보호)"
                        >
                          ✨ ㅇ·ㅁ 구멍 보정
                        </button>
                      </div>
                    )}

                    {promoExtractInfo && (
                      <div
                        style={{
                          padding: '7px 8px',
                          borderRadius: '7px',
                          background: '#f8fafc',
                          border: '1px solid #cbd5e1',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '5px'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                          <span style={{ fontSize: '11px', fontWeight: 900, color: '#0f172a' }}>
                            🎨 자동 반영 결과 ({promoExtractInfo.isLightBg ? '라이트 톤' : '다크 톤'})
                          </span>
                          <span
                            style={{
                              fontSize: '10px',
                              fontWeight: 800,
                              padding: '1px 6px',
                              borderRadius: '999px',
                              background: '#e0e7ff',
                              color: '#3730a3',
                              whiteSpace: 'nowrap'
                            }}
                          >
                            {(POP_HEADLINE_STYLES.find((h) => h.id === promoExtractInfo.headlineStyle) || { label: '볼드' }).label}
                          </span>
                        </div>
                        {Array.isArray(promoExtractInfo.gradientColors) && promoExtractInfo.gradientColors.length > 0 && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            {promoExtractInfo.gradientColors.map((col, idx) => (
                              <span
                                key={`${col}-${idx}`}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: '10.5px', fontWeight: 700, color: '#334155' }}
                              >
                                <span
                                  style={{
                                    width: '12px',
                                    height: '12px',
                                    borderRadius: '999px',
                                    background: col,
                                    border: '1px solid rgba(15,23,42,0.2)',
                                    display: 'inline-block'
                                  }}
                                />
                                {col.toUpperCase()}
                              </span>
                            ))}
                          </div>
                        )}
                        {themeBgRef.current && (
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px' }}>
                            <button
                              type="button"
                              onClick={() => {
                                setThemeBgStyle('vector_theme');
                                setThemeBgBlur(0);
                                setThemeBgDim(0);
                                persistThemeBg({ style: 'vector_theme', blur: 0, dim: 0 });
                              }}
                              style={{
                                padding: '5px 4px',
                                borderRadius: '6px',
                                fontSize: '10.5px',
                                fontWeight: 800,
                                border: themeBgStyle === 'vector_theme' ? '1.5px solid #1428a0' : '1px solid #cbd5e1',
                                background: themeBgStyle === 'vector_theme' ? '#1428a0' : '#ffffff',
                                color: themeBgStyle === 'vector_theme' ? '#ffffff' : '#334155',
                                cursor: 'pointer'
                              }}
                            >
                              ✨ 벡터 테마 배경
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setThemeBgStyle('ambient');
                                setThemeBgBlur(16);
                                setThemeBgDim(35);
                                persistThemeBg({ style: 'ambient', blur: 16, dim: 35 });
                              }}
                              style={{
                                padding: '5px 4px',
                                borderRadius: '6px',
                                fontSize: '10.5px',
                                fontWeight: 800,
                                border: themeBgStyle === 'ambient' ? '1.5px solid #1428a0' : '1px solid #cbd5e1',
                                background: themeBgStyle === 'ambient' ? '#1428a0' : '#ffffff',
                                color: themeBgStyle === 'ambient' ? '#ffffff' : '#334155',
                                cursor: 'pointer'
                              }}
                            >
                              🌫️ 원본 흐림 배경
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {promoExtractInfo?.recommendedTheme &&
                      promoExtractInfo.recommendedTheme !== designTheme && (
                        <button
                          type="button"
                          className="pop-btn-sub"
                          style={{ width: '100%', padding: '7px 10px', fontSize: '12.5px', fontWeight: 800 }}
                          onClick={async () => {
                            const dt =
                              POP_DESIGN_THEMES.find((d) => d.id === promoExtractInfo.recommendedTheme) ||
                              POP_DESIGN_THEMES[0];
                            setDesignTheme(dt.id);
                            setThemePreset('');
                            setUseBgPaletteTint(false);
                            dirtyMonthlyRef.current = true;
                            setMonthly((prev) => ({ ...prev, gold: dt.accent }));
                            await persistThemeBg({ designTheme: dt.id, preset: '', useBgPaletteTint: false });
                            setThemeBgMsg(`🎨 추천 테마 '${dt.label}'를 적용했습니다.`);
                          }}
                        >
                          🎨 추천 테마 (
                          {(
                            POP_DESIGN_THEMES.find((d) => d.id === promoExtractInfo.recommendedTheme) ||
                            POP_DESIGN_THEMES[0]
                          ).label}
                          ) 적용
                        </button>
                      )}
                  </div>
                )}
              </div>
            )}
            <div className="pop-msg" role="status" style={{ fontWeight: 700, color: '#1428a0' }}>{themeBgMsg}</div>
          </section>

          <section className="pop-section">
            <h2>제품 (직원 입력 · 최대 5개)</h2>
            <label htmlFor="pop-count">진열 개수</label>
            <div className="pop-count-row">
              <select
                id="pop-count"
                value={count}
                onChange={(e) => setCount(Number(e.target.value) || 1)}
              >
                <option value={1}>1개</option>
                <option value={2}>2개</option>
                <option value={3}>3개</option>
                <option value={4}>4개</option>
                <option value={5}>5개</option>
              </select>
              {count >= 2 && (
                <button
                  type="button"
                  className="pop-btn-ghost"
                  onClick={handleToggleAllCollapsed}
                >
                  {allActiveCollapsed ? '📂 전체 펼치기' : '📁 전체 접기'}
                </button>
              )}
            </div>
            <div className="pop-rec-box">
              <div className="pop-rec-head">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexWrap: 'wrap', minWidth: 0 }}>
                  <span>✨ {count}개 · {countLayoutRec.badgeText}</span>
                  {countLayoutRec.hasImageSignal && countLayoutRec.shapeSummary && (
                    <span className="pop-rec-shape-tag">📐 {countLayoutRec.shapeSummary}</span>
                  )}
                </span>
                <button
                  type="button"
                  className="pop-mini-btn hero"
                  onClick={handleCycleRecommendedLayout}
                  title={`누를 때마다 ${countLayoutRec.badgeText} 추천 배치 ${countLayoutRec.picks.length}종을 순서대로 바로 적용합니다`}
                >
                  {recCycleLabel}
                </button>
              </div>
              {count >= 2 && (
                <div className="pop-rec-mode-row" role="group" aria-label="배치 추천 기준">
                  {[
                    { id: 'auto', label: '🤖 자동 판별' },
                    { id: 'equal', label: '⚖️ 동급 메인' },
                    { id: 'hero', label: '👑 히어로 중심' }
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`pop-rec-mode-btn${recStylePref === m.id ? ' active' : ''}`}
                      onClick={() => setRecStylePref(m.id)}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              )}
              <div className="pop-rec-reason">{countLayoutRec.reason}</div>
              {countLayoutRec.promoteCandidate && (
                <div className="pop-rec-promote-bar">
                  <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    💡 최고가 '{countLayoutRec.promoteCandidate.name}'({w_(countLayoutRec.promoteCandidate.was)})가{' '}
                    {countLayoutRec.promoteCandidate.idx + 1}번에 있습니다
                  </span>
                  <button
                    type="button"
                    className="pop-mini-btn hero"
                    onClick={() => handlePromoteItemToMain(countLayoutRec.promoteCandidate.idx)}
                  >
                    ★ 1번 메인으로
                  </button>
                </div>
              )}
              {countLayoutRec.orderSuggestion && (
                <div className="pop-rec-promote-bar">
                  <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    💡 세로형은 상단·가로형은 하단으로 맞추면 사진이 약 +{countLayoutRec.orderSuggestion.gainPct}% 더 커집니다
                  </span>
                  <button
                    type="button"
                    className="pop-mini-btn hero"
                    onClick={() => handleReorderItems(countLayoutRec.orderSuggestion.order)}
                  >
                    🔀 비율 맞춤 순서 정렬
                  </button>
                </div>
              )}
              <div className="pop-rec-chips">
                {countLayoutRec.picks.map((modeId, idx) => {
                  const lm = POP_LAYOUT_MODES.find((m) => m.id === modeId);
                  if (!lm) return null;
                  const active = layoutMode === modeId;
                  return (
                    <button
                      key={modeId}
                      type="button"
                      className={`pop-rec-chip${idx === 0 ? ' best' : ''}${active ? ' active' : ''}`}
                      onClick={() => handleSelectLayoutMode(modeId)}
                    >
                      {idx === 0 ? `⭐ ${lm.label}` : lm.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <div>
            {items.slice(0, count).map((it, i) => {
              const isCollapsed = Boolean(collapsedItems[i]);
              const summaryParts = [
                it.name || it.model || '미입력',
                num(it.was) ? w_(num(it.was)) : ''
              ].filter(Boolean);
              return (
              <fieldset className="pop-fieldset" key={i}>
                <div className={`pop-item-header${isCollapsed ? ' collapsed' : ''}`}>
                  <button
                    type="button"
                    className="pop-item-toggle"
                    onClick={() => toggleItemCollapsed(i)}
                    aria-expanded={!isCollapsed}
                  >
                    <span>{isCollapsed ? '▶' : '▼'} 제품 {i + 1}</span>
                    {isCollapsed && (
                      <span className="pop-item-summary">· {summaryParts.join(' · ')}</span>
                    )}
                    {isCollapsed && it.sub && (
                      <span className="pop-item-sub-tag">구독</span>
                    )}
                  </button>
                  <div className="pop-item-order-btns">
                    {i > 0 && (
                      <button
                        type="button"
                        className="pop-mini-btn hero"
                        onClick={() => handlePromoteItemToMain(i)}
                        title="이 제품을 1번(메인)으로 이동"
                      >
                        ★ 메인
                      </button>
                    )}
                    {count >= 2 && (
                      <>
                        <button
                          type="button"
                          className="pop-mini-btn"
                          disabled={i === 0}
                          onClick={() => handleMoveItem(i, -1)}
                          title="위로 이동"
                          aria-label={`제품 ${i + 1} 위로 이동`}
                        >
                          ▲
                        </button>
                        <button
                          type="button"
                          className="pop-mini-btn"
                          disabled={i >= count - 1}
                          onClick={() => handleMoveItem(i, 1)}
                          title="아래로 이동"
                          aria-label={`제품 ${i + 1} 아래로 이동`}
                        >
                          ▼
                        </button>
                      </>
                    )}
                  </div>
                </div>
                {!isCollapsed && (
                <>
                <div className="pop-field-head">
                  <label htmlFor={`pop-model-${i}`}>모델명 (풀네이밍 · 영문/숫자/하이픈)</label>
                  <a
                    className="pop-link pop-link-inline"
                    target="_blank"
                    rel="noopener noreferrer"
                    href={`https://www.bing.com/images/search?q=${encodeURIComponent(`site:samsung.com/sec ${it.model.trim()}`)}`}
                  >
                    🔍 삼성 이미지 찾기
                  </a>
                </div>
                <input
                  id={`pop-model-${i}`}
                  value={modelDrafts[i] !== null ? modelDrafts[i] : it.model}
                  placeholder="예: RF85DB91F1AP, HW-Q930H (한글 자판도 자동 영문 변환)"
                  autoComplete="off"
                  spellCheck={false}
                  autoCapitalize="characters"
                  style={{ textTransform: 'uppercase' }}
                  onCompositionStart={(e) => {
                    composingModelRef.current[i] = true;
                    const val = e.currentTarget.value;
                    setModelDrafts((prev) => prev.map((v, k) => (k === i ? val : v)));
                  }}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (e.nativeEvent?.isComposing || composingModelRef.current[i]) {
                      setModelDrafts((prev) => prev.map((v, k) => (k === i ? raw : v)));
                      return;
                    }
                    commitModelInput(i, raw, e.target, { convertHangul: true });
                  }}
                  onCompositionEnd={(e) => {
                    composingModelRef.current[i] = false;
                    commitModelInput(i, e.currentTarget.value, e.currentTarget, { convertHangul: true });
                  }}
                  onBlur={(e) => {
                    if (composingModelRef.current[i] || modelDrafts[i] !== null) {
                      composingModelRef.current[i] = false;
                      commitModelInput(i, e.currentTarget.value, e.currentTarget, { convertHangul: true });
                    }
                  }}
                  onPaste={(e) => {
                    const text = e.clipboardData?.getData('text');
                    if (typeof text === 'string') {
                      e.preventDefault();
                      const el = e.currentTarget;
                      const base = modelDrafts[i] !== null ? modelDrafts[i] : it.model;
                      const start = el.selectionStart ?? base.length;
                      const end = el.selectionEnd ?? base.length;
                      composingModelRef.current[i] = false;
                      const pastedClean = sanitizeModelCodeWithMeta(text, { convertHangul: false }).clean;
                      const merged = base.slice(0, start) + pastedClean + base.slice(end);
                      const nextCaret =
                        sanitizeModelCodeWithMeta(base.slice(0, start), { convertHangul: false }).clean.length +
                        pastedClean.length;
                      setModelDrafts((prev) => (prev[i] === null ? prev : prev.map((v, k) => (k === i ? null : v))));
                      handleItemChange(i, 'model', sanitizeModelCodeWithMeta(merged, { convertHangul: false }).clean);
                      requestAnimationFrame(() => {
                        try {
                          if (document.activeElement === el) el.setSelectionRange(nextCaret, nextCaret);
                        } catch (_) {}
                      });
                      if (pastedClean !== text.trim().toUpperCase()) {
                        flashModelHint(i, 'ℹ️ 붙여넣은 텍스트에서 모델명(영문·숫자·-)만 추출했습니다.');
                      }
                    }
                  }}
                />
                {modelHints[i] && (
                  <div
                    className="pop-msg"
                    style={{
                      marginTop: '3px',
                      color: '#1d4ed8',
                      background: '#eff6ff',
                      border: '1px solid #bfdbfe',
                      borderRadius: '6px',
                      padding: '4px 6px',
                      fontWeight: 700
                    }}
                  >
                    {modelHints[i]}
                  </div>
                )}
                {it.model.trim().length > 0 && it.model.trim().length < 8 && (
                  <div
                    className="pop-msg"
                    style={{
                      marginTop: '3px',
                      color: '#b45309',
                      background: '#fffbeb',
                      border: '1px solid #fcd34d',
                      borderRadius: '6px',
                      padding: '4px 6px',
                      fontWeight: 700
                    }}
                  >
                    ⚠️ 축약 모델명입니다. 정확한 검색·표기를 위해 풀네이밍을 입력해 주세요.
                  </div>
                )}
                <div className="pop-item-img-row">
                  <div
                    className="pop-drop pop-drop-compact"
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
                    📋 클릭 후 Ctrl+V / 이미지 드래그
                  </div>
                  <label className="pop-file-btn">
                    📁 파일 선택
                    <input
                      type="file"
                      accept="image/*"
                      aria-label={`제품 ${i + 1} 이미지 파일 선택`}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleUseFile(i, file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
                {imagesRef.current[i] && (
                  <div style={{ display: 'flex', gap: '5px', marginTop: '6px' }}>
                    {aiUnlocked ? (
                      <button
                        type="button"
                        className="pop-btn-ai"
                        style={{ flex: '1 1 auto', padding: '7px 10px', fontSize: '12.5px' }}
                        disabled={Boolean(aiBusy)}
                        onClick={() => {
                          setStudioTab('ai');
                          handleAiShowroomTransform(i);
                        }}
                      >
                        {aiBusy === 'showroom' && aiShowroomIdx === i ? '⏳ 변환 중...' : '🛋️ AI 쇼룸 연출'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="pop-btn-ghost"
                        style={{ flex: '1 1 auto', padding: '7px 10px', fontSize: '12.5px' }}
                        disabled={Boolean(aiBusy)}
                        onClick={() => promptPaidAiUnlock(i)}
                      >
                        🔒 AI 쇼룸 연출 (관리자)
                      </button>
                    )}
                    {origImagesRef.current[i] && (
                      <button
                        type="button"
                        className="pop-btn-ghost"
                        style={{ flex: '0 0 auto', padding: '7px 10px', fontSize: '12.5px', whiteSpace: 'nowrap' }}
                        disabled={Boolean(aiBusy)}
                        onClick={() => handleRestoreOriginalImage(i)}
                      >
                        ↩️ 원본 복구
                      </button>
                    )}
                  </div>
                )}
                {imagesRef.current[i] && (
                  <div className="pop-img-tune-bar">
                    <label className="pop-img-tune-item" htmlFor={`pop-img-scale-${i}`}>
                      <span>크기 {it.imgScale ?? 100}%</span>
                      <input
                        id={`pop-img-scale-${i}`}
                        type="range"
                        min={75}
                        max={135}
                        step={5}
                        value={it.imgScale ?? 100}
                        onChange={(e) => handleItemChange(i, 'imgScale', Number(e.target.value))}
                      />
                    </label>
                    <label className="pop-img-tune-item" htmlFor={`pop-img-oy-${i}`}>
                      <span>상하 {it.imgOffsetY ?? 0}</span>
                      <input
                        id={`pop-img-oy-${i}`}
                        type="range"
                        min={-15}
                        max={15}
                        step={1}
                        value={it.imgOffsetY ?? 0}
                        onChange={(e) => handleItemChange(i, 'imgOffsetY', Number(e.target.value))}
                      />
                    </label>
                    <button
                      type="button"
                      className="pop-mini-btn"
                      disabled={(it.imgScale ?? 100) === 100 && (it.imgOffsetY ?? 0) === 0}
                      onClick={() => {
                        handleItemChange(i, 'imgScale', 100);
                        handleItemChange(i, 'imgOffsetY', 0);
                      }}
                      title="크기·위치 기본값으로 복원"
                    >
                      ↺
                    </button>
                  </div>
                )}
                {itemMsgs[i] && <div className="pop-msg">{itemMsgs[i]}</div>}

                <div className="pop-item-name-sub-row">
                  <div className="pop-field-col">
                    <label htmlFor={`pop-name-${i}`}>제품명</label>
                    <input
                      id={`pop-name-${i}`}
                      value={it.name}
                      placeholder="예: 비스포크 AI 냉장고"
                      onChange={(e) => handleItemChange(i, 'name', e.target.value)}
                    />
                  </div>
                  <label htmlFor={`pop-sub-${i}`} className="pop-sub-check pop-sub-check-inline">
                    <input
                      id={`pop-sub-${i}`}
                      type="checkbox"
                      checked={it.sub}
                      onChange={(e) => handleItemChange(i, 'sub', e.target.checked)}
                    />
                    <span>구독으로 구매</span>
                  </label>
                </div>

                <label htmlFor={`pop-was-${i}`}>정상가격 (원)</label>
                <input
                  id={`pop-was-${i}`}
                  inputMode="numeric"
                  placeholder="예: 5,050,000"
                  value={formatMoneyInput(it.was)}
                  onChange={(e) => handleFormattedMoneyChange(e, (v) => handleItemChange(i, 'was', v))}
                />

                {it.sub && (
                  <>
                    <div className="pop-item-sub-grid">
                      <div className="pop-field-col">
                        <label htmlFor={`pop-fee-${i}`}>월 구독료 (원)</label>
                        <input
                          id={`pop-fee-${i}`}
                          inputMode="numeric"
                          placeholder="세트 일괄 시 비움"
                          value={formatMoneyInput(it.fee)}
                          onChange={(e) => handleFormattedMoneyChange(e, (v) => handleItemChange(i, 'fee', v))}
                        />
                      </div>
                      <div className="pop-field-col">
                        <label htmlFor={`pop-months-${i}`}>구독 기간 (개월)</label>
                        <input
                          id={`pop-months-${i}`}
                          inputMode="numeric"
                          placeholder="예: 60, 72"
                          value={it.months}
                          onChange={(e) => handleItemChange(i, 'months', e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="pop-sub-hint">※ 여러 품목 세트 구독료로 일괄 입력 시 위 두 칸은 비워두세요.</div>
                  </>
                )}
                </>
                )}
              </fieldset>
              );
            })}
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
            {t.gen > 0 && t.subs > 0 && (
              <div style={{ marginTop: '8px', marginBottom: '4px' }}>
                <div style={{ fontSize: '13px', fontWeight: 800, color: '#1428a0', marginBottom: '5px' }}>
                  혼합구매(일반+구독) 금액 입력 기준
                </div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    type="button"
                    className={mixPriceMode === 'separate' ? 'pop-btn-blue' : 'pop-btn-ghost'}
                    style={{ flex: 1, padding: '8px 10px', fontSize: '13px', marginTop: 0 }}
                    onClick={() => setMixPriceMode('separate')}
                  >
                    일반 + 구독 자동 합산
                  </button>
                  <button
                    type="button"
                    className={mixPriceMode === 'combined' ? 'pop-btn-blue' : 'pop-btn-ghost'}
                    style={{ flex: 1, padding: '8px 10px', fontSize: '13px', marginTop: 0 }}
                    onClick={() => setMixPriceMode('combined')}
                  >
                    합산 금액 직접 입력
                  </button>
                </div>
              </div>
            )}
            {t.gen > 0 && (
              <>
                <label htmlFor="pop-pkgPrice">
                  {t.subs > 0
                    ? mixPriceMode === 'combined'
                      ? '통합 패키지 금액 (원, 일반+구독 합산 · 캐시백 전)'
                      : '일반구매 결제금액 (원, 구독 품목 제외)'
                    : '일반구매 패키지 금액 (원)'}
                </label>
                <input
                  id="pop-pkgPrice"
                  inputMode="numeric"
                  value={formatMoneyInput(pkgPrice)}
                  onChange={(e) => handleFormattedMoneyChange(e, setPkgPrice)}
                />
                {t.subs > 0 && mixPriceMode === 'separate' && t.pkg > t.sum && t.sum > 0 && (
                  <div
                    style={{
                      marginTop: '6px',
                      padding: '8px 10px',
                      background: '#fffbeb',
                      border: '1px solid #f59e0b',
                      borderRadius: '6px',
                      fontSize: '11px',
                      color: '#92400e',
                      lineHeight: 1.45
                    }}
                  >
                    입력하신 금액({w_(t.pkg)})이 일반 품목 정상가({w_(t.sum)})보다 큽니다. 구독까지 합산한 패키지 금액이라면 아래 버튼을 눌러 전환해 주세요.
                    <button
                      type="button"
                      className="pop-btn-amber"
                      style={{ width: '100%', marginTop: '6px', padding: '5px 8px', fontSize: '11px' }}
                      onClick={() => setMixPriceMode('combined')}
                    >
                      합산 금액 직접 입력 모드로 전환
                    </button>
                  </div>
                )}
                <label htmlFor="pop-pkgCash">
                  {t.subs > 0 ? '통합 / 일반구매 캐시백 (원, 선택)' : '일반구매 캐시백 (원, 선택)'}
                </label>
                <input
                  id="pop-pkgCash"
                  inputMode="numeric"
                  value={formatMoneyInput(pkgCash)}
                  onChange={(e) => handleFormattedMoneyChange(e, setPkgCash)}
                />
                <label htmlFor="pop-pkgCond">일반구매 적용 조건</label>
                <input
                  id="pop-pkgCond"
                  placeholder="예: 제휴카드 청구할인 적용 시"
                  value={pkgCond}
                  onChange={(e) => setPkgCond(e.target.value)}
                />
              </>
            )}
            <div
              style={
                t.gen > 0
                  ? { marginTop: '12px', paddingTop: '10px', borderTop: '1px dashed #c9ccd6' }
                  : { marginTop: '10px', paddingTop: '2px' }
              }
            >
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
              placeholder="예: 140,000 (미입력 시 개별 합산)"
              value={formatMoneyInput(subPkgFee)}
              onChange={(e) => handleFormattedMoneyChange(e, setSubPkgFee)}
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
              placeholder="예: 26,000"
              value={formatMoneyInput(subCardDisc)}
              onChange={(e) => handleFormattedMoneyChange(e, setSubCardDisc)}
            />
            <label htmlFor="pop-subCardTarget">제휴카드 목표실적 (월 이용료 옆 괄호 표기)</label>
            <input
              id="pop-subCardTarget"
              placeholder="예: 월 30만원 실적 (미입력 시 적용조건 자동 추출)"
              value={subCardTarget}
              onChange={(e) => setSubCardTarget(e.target.value)}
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
              value={formatMoneyInput(subCash)}
              onChange={(e) => handleFormattedMoneyChange(e, setSubCash)}
            />
            <label htmlFor="pop-subCond">구독 적용 조건</label>
            <input
              id="pop-subCond"
              placeholder="예: 제휴카드 이용 실적 충족 시"
              value={subCond}
              onChange={(e) => setSubCond(e.target.value)}
            />
            {priceAnomalies.length > 0 && (
              <div
                role="alert"
                style={{
                  marginTop: '8px',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  background: '#fef2f2',
                  border: '1.5px solid #ef4444',
                  color: '#991b1b',
                  fontSize: '12px',
                  fontWeight: 700,
                  lineHeight: 1.45
                }}
              >
                <div style={{ fontWeight: 900, marginBottom: '3px' }}>⚠️ 금액·할인 이상값 확인 필요</div>
                {priceAnomalies.map((msg, idx) => (
                  <div key={idx}>• {msg}</div>
                ))}
              </div>
            )}
            <div className="pop-msg" role="status" style={{ fontWeight: 700, color: '#1428a0' }}>{sumText}</div>
          </section>

          <section className="pop-section">
            <h2>이달의 행사 (자동 저장)</h2>
            {Object.keys(MF).map((k) => (
              <React.Fragment key={k}>
                <label htmlFor={`pop-m-${k}`}>{MF[k]}</label>
                {k === 'notice' ? (
                  <>
                    <textarea
                      id={`pop-m-${k}`}
                      rows={6}
                      value={monthly[k]}
                      onChange={(e) => {
                        dirtyMonthlyRef.current = true;
                        const val = e.target.value;
                        setMonthly((prev) => ({ ...prev, [k]: val }));
                      }}
                    />
                    <button
                      type="button"
                      className="pop-btn-ghost"
                      style={{ width: '100%', marginTop: '4px', padding: '5px 8px', fontSize: '11px' }}
                      onClick={() => {
                        dirtyMonthlyRef.current = true;
                        setMonthly((prev) => ({ ...prev, notice: DEFAULT_LEGAL_NOTICE }));
                      }}
                    >
                      ⚖️ 법적 고지 기본 문구 복원
                    </button>
                  </>
                ) : k === 'gold' ? (
                  <div className="pop-color-row">
                    <input
                      id={`pop-m-${k}`}
                      type="color"
                      value={monthly[k]}
                      onChange={(e) => {
                        dirtyMonthlyRef.current = true;
                        const val = e.target.value;
                        setMonthly((prev) => ({ ...prev, gold: val }));
                      }}
                    />
                    <span className="pop-color-hex">{String(monthly.gold || '').toUpperCase()}</span>
                    <button
                      type="button"
                      className="pop-btn-ghost pop-color-reset-btn"
                      disabled={!isPointColorModified}
                      title={`처음 기본 포인트 색상(${defaultPointColor.toUpperCase()})으로 되돌리기`}
                      onClick={() => {
                        dirtyMonthlyRef.current = true;
                        setMonthly((prev) => ({ ...prev, gold: defaultPointColor }));
                        setMmsg(`↩️ 기본 포인트 색상(${defaultPointColor.toUpperCase()})으로 복원했습니다.`);
                      }}
                    >
                      <span className="pop-color-swatch" style={{ background: defaultPointColor }} />
                      ↩️ 기본색 복원
                    </button>
                  </div>
                ) : (
                  <input
                    id={`pop-m-${k}`}
                    type="text"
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
          <div className="pop-preview-bar" role="toolbar" aria-label="POP 미리보기 확대 도구">
            <button
              type="button"
              className={`pop-preview-btn${previewZoom === 1 ? ' active' : ''}`}
              onClick={() => setPreviewZoom(1)}
              title="화면에 맞게 기본 크기로 보기"
            >
              🖼️ 기본 보기
            </button>
            <button
              type="button"
              className="pop-preview-btn"
              disabled={previewZoom <= 1}
              onClick={() => setPreviewZoom((z) => Math.max(1, +(z - 0.25).toFixed(2)))}
              title="축소"
              aria-label="축소"
            >
              ➖
            </button>
            <span className="pop-preview-zoom-val">
              {previewZoom === 1 ? '기본 맞춤' : `${Math.round(previewZoom * 100)}%`}
            </span>
            <button
              type="button"
              className="pop-preview-btn"
              disabled={previewZoom >= 3}
              onClick={() => setPreviewZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))}
              title="확대"
              aria-label="확대"
            >
              ➕
            </button>
            <button
              type="button"
              className="pop-preview-btn primary"
              onClick={openZoomModal}
              title="고화질 돋보기 팝업으로 디테일 검수"
            >
              🔍 돋보기 팝업
            </button>
          </div>
          <div className={`pop-canvas-stage${previewZoom > 1 ? ' zoomed' : ''}`}>
            <canvas
              ref={canvasRef}
              className={`pop-canvas${previewZoom > 1 ? ' zoomed' : ''}`}
              aria-label="A3 POP 미리보기"
              style={{
                width: previewZoom > 1 ? `${Math.round(previewZoom * 520)}px` : undefined,
                cursor: isDraggingLogo ? 'grabbing' : isHoveringLogo ? 'grab' : 'zoom-in'
              }}
              onMouseDown={handleCanvasMouseDown}
              onMouseMove={handleCanvasMouseMove}
              onMouseUp={handleCanvasMouseUp}
              onMouseLeave={handleCanvasMouseUp}
              onDoubleClick={() => {
                if (!isHoveringLogo) openZoomModal();
              }}
            />
          </div>
        </main>
      </div>

      {libModalOpen && (
        <div
          className="pop-lib-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="POP 보관함 목록"
          onClick={() => setLibModalOpen(false)}
        >
          <div className="pop-lib-modal" onClick={(e) => e.stopPropagation()}>
            <div className="pop-lib-header">
              <div className="pop-lib-header-title">
                <span>☁️ POP 보관함 (팀 공유)</span>
                <span className="pop-lib-header-pill">
                  {cloudOnline ? `클라우드 ${cloudPops.length}건` : `오프라인 백업 ${localPops.length}건`}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  className="pop-btn-ghost"
                  style={{
                    background: 'rgba(255,255,255,0.12)',
                    color: '#fff',
                    border: '1px solid rgba(255,255,255,0.28)',
                    padding: '6px 12px',
                    fontSize: '12px',
                    fontWeight: 700
                  }}
                  disabled={isSyncingLib}
                  onClick={() => loadCloudPops(false)}
                >
                  {isSyncingLib ? '⏳ 동기화 중...' : '🔄 새로고침'}
                </button>
                <button
                  type="button"
                  className="pop-maker-close-btn"
                  onClick={() => setLibModalOpen(false)}
                >
                  ✕ 닫기
                </button>
              </div>
            </div>

            <div className="pop-lib-toolbar">
              <input
                type="text"
                className="pop-lib-search"
                placeholder="🔍 제목 · 모델명 · 제품명 · 작성자 검색..."
                value={popSearch}
                onChange={(e) => setPopSearch(e.target.value)}
                autoFocus
              />
              <div className="pop-lib-filters">
                {[
                  { id: 'all', label: `전체 ${libTypeCounts.all}` },
                  { id: '일반', label: `일반 ${libTypeCounts.일반}` },
                  { id: '구독', label: `구독 ${libTypeCounts.구독}` },
                  { id: '혼합', label: `혼합 ${libTypeCounts.혼합}` }
                ].map((flt) => (
                  <button
                    key={flt.id}
                    type="button"
                    className={`pop-lib-filter-btn ${popTypeFilter === flt.id ? 'active' : ''}`}
                    onClick={() => setPopTypeFilter(flt.id)}
                  >
                    {flt.label}
                  </button>
                ))}
              </div>
              {libMsg && (
                <div style={{ fontSize: '12px', fontWeight: 700, color: '#1428a0' }}>
                  {libMsg}
                </div>
              )}
            </div>

            <div className="pop-lib-body">
              {filteredLibList.length === 0 ? (
                <div
                  style={{
                    textAlign: 'center',
                    padding: '56px 16px',
                    color: '#64748b',
                    fontSize: '14px',
                    fontWeight: 700
                  }}
                >
                  조건에 맞는 저장된 POP가 없습니다.
                </div>
              ) : (
                <div className="pop-lib-grid">
                  {filteredLibList.map((entry) => {
                    const isCurrent = activePopId === entry.id;
                    const itemCount = Math.min(MAX_POP_ITEMS, Math.max(1, Number(entry.data?.count) || 1));
                    const typeLabel = classifyPopType(entry);
                    const themeObj =
                      POP_DESIGN_THEMES.find((dt) => dt.id === entry.data?.designTheme) ||
                      POP_DESIGN_THEMES[0];
                    const itemList = Array.isArray(entry.data?.items)
                      ? entry.data.items.slice(0, itemCount)
                      : [];
                    const imgUrls = Array.isArray(entry.data?.imageDataUrls)
                      ? entry.data.imageDataUrls.slice(0, itemCount).filter(Boolean)
                      : [];
                    const pkgPriceNum = num(entry.data?.pkgPrice);
                    const subFeeNum = num(entry.data?.subPkgFee);
                    const subMonthsNum = num(entry.data?.subPkgMonths);
                    const typeStyle =
                      typeLabel === '구독'
                        ? { bg: '#fee2e2', fg: '#b91c1c' }
                        : typeLabel === '혼합'
                          ? { bg: '#ede9fe', fg: '#6d28d9' }
                          : { bg: '#e0e7ff', fg: '#1e40af' };
                    return (
                      <div key={entry.id} className={`pop-lib-card ${isCurrent ? 'active' : ''}`}>
                        <div
                          style={{
                            height: '5px',
                            background: `linear-gradient(90deg, ${themeObj.top}, ${themeObj.accent})`
                          }}
                        />
                        <div className="pop-lib-card-inner">
                          <div className="pop-lib-thumbs">
                            {imgUrls.length > 0 ? (
                              imgUrls.map((src, idx) => (
                                <img
                                  key={idx}
                                  src={src}
                                  alt={`${entry.title} 제품 ${idx + 1}`}
                                  className="pop-lib-thumb"
                                />
                              ))
                            ) : (
                              <span style={{ fontSize: '12px', color: '#94a3b8', fontWeight: 700 }}>
                                등록된 제품 이미지 없음
                              </span>
                            )}
                          </div>

                          <div className="pop-lib-title-row">
                            <div className="pop-lib-card-title">{entry.title}</div>
                            <div className="pop-lib-badges">
                              <span
                                className="pop-lib-badge"
                                style={{ background: typeStyle.bg, color: typeStyle.fg }}
                              >
                                {typeLabel}
                              </span>
                              <span
                                className="pop-lib-badge"
                                style={{ background: '#f1f5f9', color: '#334155' }}
                              >
                                {itemCount}개
                              </span>
                              {isCurrent && (
                                <span
                                  className="pop-lib-badge"
                                  style={{ background: '#1428a0', color: '#ffffff' }}
                                >
                                  편집 중
                                </span>
                              )}
                            </div>
                          </div>

                          {itemList.length > 0 && (
                            <div className="pop-lib-items">
                              {itemList.map((it, idx) => {
                                const label = it?.name || '(제품명 미입력)';
                                const model = it?.model ? String(it.model).toUpperCase() : '';
                                return (
                                  <div
                                    key={idx}
                                    style={{
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      whiteSpace: 'nowrap'
                                    }}
                                  >
                                    {idx + 1}. <strong>{label}</strong>
                                    {model ? ` · ${model}` : ''}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {(pkgPriceNum > 0 || subFeeNum > 0) && (
                            <div className="pop-lib-price-row">
                              {pkgPriceNum > 0 && <span>일반 패키지 {w_(pkgPriceNum)}</span>}
                              {subFeeNum > 0 && (
                                <span style={{ color: '#c4161c' }}>
                                  구독 월 {w_(subFeeNum)}
                                  {subMonthsNum ? `/${subMonthsNum}M` : ''}
                                </span>
                              )}
                            </div>
                          )}

                          <div className="pop-lib-meta">
                            {entry.creatorName ? `작성: ${entry.creatorName} · ` : ''}
                            {entry.savedAt || ''} · 테마: {themeObj.label}
                          </div>

                          <div className="pop-lib-actions">
                            <button
                              type="button"
                              className="pop-btn-sub"
                              style={{
                                flex: '1 1 auto',
                                padding: '8px 8px',
                                fontSize: '12.5px',
                                fontWeight: 800
                              }}
                              onClick={async () => {
                                await applyPopSnapshot(entry);
                                setLibModalOpen(false);
                              }}
                            >
                              {isPopOwnedByCurrentUser(entry.creatorName) ? '✏️ 불러와 수정' : '📋 열기 (사본)'}
                            </button>
                            <button
                              type="button"
                              className="pop-btn-ghost"
                              style={{
                                padding: '8px 9px',
                                fontSize: '12.5px',
                                fontWeight: 800,
                                whiteSpace: 'nowrap'
                              }}
                              onClick={async () => {
                                await applyPopSnapshot(entry, { asDuplicate: true });
                                setLibModalOpen(false);
                              }}
                              title="이 POP를 복제해 새 POP로 작성"
                            >
                              📄 복제
                            </button>
                            <button
                              type="button"
                              className="pop-btn-danger"
                              style={{ padding: '8px 10px', fontSize: '12.5px' }}
                              onClick={() => handleDeletePop(entry)}
                              title={isPopOwnedByCurrentUser(entry.creatorName) ? '삭제' : '타인 작성분 삭제 (관리자 인증)'}
                            >
                              {isPopOwnedByCurrentUser(entry.creatorName) ? '🗑️' : '🔒🗑️'}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {zoomModalOpen && (
        <div
          className="pop-zoom-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="POP 고화질 돋보기 검수"
          onClick={() => {
            setZoomModalOpen(false);
            setLoupeState(null);
          }}
        >
          <div className="pop-zoom-modal" onClick={(e) => e.stopPropagation()}>
            <div className="pop-zoom-header">
              <div className="pop-zoom-title">🔍 POP 고화질 돋보기 검수 (2376px)</div>
              <div className="pop-zoom-controls">
                <button
                  type="button"
                  className={`pop-zoom-btn${modalZoom === 'fit' ? ' active' : ''}`}
                  onClick={() => setModalZoom('fit')}
                >
                  🖼️ 기본 보기
                </button>
                {[1, 1.5, 2, 3].map((z) => (
                  <button
                    key={z}
                    type="button"
                    className={`pop-zoom-btn${modalZoom === z ? ' active' : ''}`}
                    onClick={() => setModalZoom(z)}
                  >
                    {Math.round(z * 100)}%
                  </button>
                ))}
                <button
                  type="button"
                  className="pop-zoom-btn"
                  disabled={modalZoom !== 'fit' && modalZoom <= 0.5}
                  onClick={() => {
                    const cur = modalZoom === 'fit' ? 1 : Number(modalZoom);
                    setModalZoom(clamp(+(cur - 0.25).toFixed(2), 0.5, 4.0));
                  }}
                  title="축소"
                >
                  ➖
                </button>
                <button
                  type="button"
                  className="pop-zoom-btn"
                  disabled={modalZoom !== 'fit' && modalZoom >= 4}
                  onClick={() => {
                    const cur = modalZoom === 'fit' ? 1 : Number(modalZoom);
                    setModalZoom(clamp(+(cur + 0.25).toFixed(2), 0.5, 4.0));
                  }}
                  title="확대"
                >
                  ➕
                </button>
                <button
                  type="button"
                  className={`pop-zoom-btn${loupeEnabled ? ' loupe-on' : ''}`}
                  onClick={() => {
                    setLoupeEnabled((v) => !v);
                    setLoupeState(null);
                  }}
                >
                  {loupeEnabled ? '🔎 돋보기 렌즈 ON' : '🔎 돋보기 렌즈 OFF'}
                </button>
                <button
                  type="button"
                  className="pop-maker-close-btn"
                  onClick={() => {
                    setZoomModalOpen(false);
                    setLoupeState(null);
                  }}
                >
                  ✕ 닫기
                </button>
              </div>
            </div>

            <div
              ref={zoomStageRef}
              className={`pop-zoom-stage${modalZoom !== 'fit' ? ' zoomed' : ''}`}
              onMouseDown={handleZoomStageMouseDown}
              onMouseMove={handleZoomCanvasMouseMove}
              onMouseUp={handleZoomStageMouseUp}
              onMouseLeave={() => {
                handleZoomStageMouseUp();
                setLoupeState(null);
              }}
              onWheel={handleZoomStageWheel}
            >
              <canvas
                ref={zoomCanvasRef}
                className={`pop-zoom-canvas${modalZoom === 'fit' ? ' fit' : ''}`}
                aria-label="고화질 POP 확대 미리보기"
                style={{
                  width: modalZoom === 'fit' ? undefined : `${Math.round(Number(modalZoom) * 680)}px`,
                  cursor: isPanningZoom
                    ? 'grabbing'
                    : loupeEnabled
                      ? 'none'
                      : modalZoom !== 'fit'
                        ? 'grab'
                        : 'default'
                }}
              />
            </div>

            <div
              className="pop-zoom-loupe"
              style={{
                display: loupeEnabled && loupeState && !isPanningZoom ? 'block' : 'none',
                left: loupeState ? `${loupeState.left}px` : '0px',
                top: loupeState ? `${loupeState.top}px` : '0px'
              }}
            >
              <canvas ref={loupeCanvasRef} width={224} height={224} />
            </div>

            <div className="pop-zoom-footer">
              마우스를 움직여 2.8배 원형 돋보기로 글자·로고·누끼 디테일을 확인하세요 · 확대 상태에서 드래그 이동 · Ctrl+휠 미세 확대/축소 · ESC 닫기
            </div>
          </div>
        </div>
      )}
      {deleteAuthModal && (
        <div
          className="pop-lib-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="타인 작성 POP 삭제 관리자 인증"
          style={{ zIndex: 100020 }}
          onClick={() => setDeleteAuthModal(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleConfirmAdminDelete}
            style={{
              width: 'min(400px, 92vw)',
              background: '#ffffff',
              borderRadius: '14px',
              padding: '20px',
              boxShadow: '0 24px 60px rgba(0,0,0,0.45)',
              color: '#0f172a'
            }}
          >
            <div style={{ fontSize: '16px', fontWeight: 900, marginBottom: '6px' }}>
              🔒 관리자 삭제 인증
            </div>
            <div style={{ fontSize: '13px', color: '#475569', lineHeight: 1.5, marginBottom: '12px' }}>
              <strong>'{deleteAuthModal.entry?.title}'</strong> POP는{' '}
              <strong>{deleteAuthModal.entry?.creatorName || '다른 직원'}</strong> 작성분입니다.
              삭제하려면 관리자 비밀번호를 입력해 주세요.
            </div>
            <input
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              autoFocus
              placeholder="관리자 비밀번호 입력"
              value={deleteAuthModal.pw}
              onChange={(e) =>
                setDeleteAuthModal((prev) => (prev ? { ...prev, pw: e.target.value, err: '' } : null))
              }
              style={{ marginBottom: '8px' }}
            />
            {deleteAuthModal.err && (
              <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#dc2626', marginBottom: '8px' }}>
                {deleteAuthModal.err}
              </div>
            )}
            <div className="pop-btn-row" style={{ marginTop: '8px' }}>
              <button
                type="button"
                className="pop-btn-ghost"
                style={{ flex: '1 1 0' }}
                onClick={() => setDeleteAuthModal(null)}
              >
                취소
              </button>
              <button
                type="submit"
                className="pop-btn-danger"
                style={{ flex: '1 1 0', background: '#dc2626', color: '#fff', border: '1px solid #b91c1c' }}
              >
                삭제 확인
              </button>
            </div>
          </form>
        </div>
      )}
      {showFreeAiGuide && (
        <div
          className="pop-lib-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="무료 플랜 AI 생성 기준표"
          style={{ zIndex: 100025 }}
          onClick={() => setShowFreeAiGuide(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 'min(540px, 94vw)',
              maxHeight: '86vh',
              display: 'flex',
              flexDirection: 'column',
              background: '#ffffff',
              borderRadius: '14px',
              overflow: 'hidden',
              boxShadow: '0 24px 60px rgba(0,0,0,0.45)',
              color: '#0f172a'
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                padding: '15px 18px',
                borderBottom: '1px solid #e2e8f0',
                background: '#f8fafc'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '16px', fontWeight: 900, color: '#0f172a' }}>
                  📋 무료 플랜 AI 생성 기준표
                </span>
                <span
                  style={{
                    background: '#dcfce7',
                    color: '#166534',
                    border: '1px solid #86efac',
                    padding: '2px 8px',
                    borderRadius: '999px',
                    fontSize: '11px',
                    fontWeight: 800
                  }}
                >
                  무료 · 비번 없음
                </span>
              </div>
              <button
                type="button"
                className="pop-btn-ghost"
                style={{ padding: '4px 9px', fontSize: '14px', fontWeight: 800 }}
                onClick={() => setShowFreeAiGuide(false)}
                aria-label="닫기"
              >
                ✕
              </button>
            </div>

            <div style={{ padding: '16px 18px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px', fontSize: '12.5px', lineHeight: 1.55 }}>
              <div>
                <div style={{ fontSize: '13.5px', fontWeight: 900, color: '#1428a0', marginBottom: '6px' }}>
                  1. ✍️ AI 카피 · 혜택 자동 작성
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', border: '1px solid #cbd5e1' }}>
                  <tbody>
                    {[
                      ['사용 모델', 'Gemini Flash-Lite (서버 혼잡 시 자동 폴백)'],
                      ['입력 근거', '등록된 제품명·모델명·정상가·구독 여부·월 구독료(최대 5품목), 계산된 패키지 금액·할인율·캐시백, 디자인 테마, 선택 톤 4종'],
                      ['글자수·형식', '큰 제목 10~18자 · 부제 14~28자 · 핵심 혜택 2~3줄(각 26자 이내) · 패키지명 8~16자'],
                      ['창작 제한', '입력되지 않은 금액·할인율·사은품 창작 금지 (실제 입력 데이터만 사용)']
                    ].map(([k, v]) => (
                      <tr key={k}>
                        <th style={{ width: '98px', textAlign: 'left', padding: '7px 9px', background: '#f1f5f9', borderBottom: '1px solid #e2e8f0', borderRight: '1px solid #e2e8f0', fontWeight: 800, color: '#334155', verticalAlign: 'top', whiteSpace: 'nowrap' }}>
                          {k}
                        </th>
                        <td style={{ padding: '7px 10px', borderBottom: '1px solid #e2e8f0', color: '#1e293b', wordBreak: 'keep-all' }}>
                          {v}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <div style={{ fontSize: '13.5px', fontWeight: 900, color: '#1428a0', marginBottom: '6px' }}>
                  2. ✨ 판촉 포스터 로고 · 문구 자동 추출
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', border: '1px solid #cbd5e1' }}>
                  <tbody>
                    {[
                      ['사용 모델', 'Gemini Flash-Lite 비전 분석'],
                      ['입력 근거', '첨부한 회사 행사·판촉 포스터 이미지 + 현재 행사 월'],
                      ['추출 항목', '행사 로고 문구(2~16자) · 제목 · 부제 · 기간 · 핵심 혜택(2~3줄) · 유의사항 · 추천 디자인 테마 1종'],
                      ['자동 보정', '그래픽 로고 영역(logoBox) 자동 크롭 + 외곽·ㅇ·ㅁ·ㅍ 내부 구멍 투명 누끼(클로버 속 작은 흰 글씨 보호) + 큰 글자가 많은 포스터는 배경 자동 흐림(블러 16px)']
                    ].map(([k, v]) => (
                      <tr key={k}>
                        <th style={{ width: '98px', textAlign: 'left', padding: '7px 9px', background: '#f1f5f9', borderBottom: '1px solid #e2e8f0', borderRight: '1px solid #e2e8f0', fontWeight: 800, color: '#334155', verticalAlign: 'top', whiteSpace: 'nowrap' }}>
                          {k}
                        </th>
                        <td style={{ padding: '7px 10px', borderBottom: '1px solid #e2e8f0', color: '#1e293b', wordBreak: 'keep-all' }}>
                          {v}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div style={{ padding: '10px 12px', borderRadius: '10px', background: '#f8fafc', border: '1px solid #cbd5e1', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ fontSize: '12.5px', fontWeight: 900, color: '#0f172a' }}>
                  3. 무료 vs 유료 한도 안내
                </div>
                <div style={{ color: '#166534', wordBreak: 'keep-all' }}>
                  <strong>• 무료 (비번 없음):</strong> 카피 작성 · 포스터 추출 — 별도 횟수 제한 없이 Google AI Studio 무료 플랜 쿼터 범위 내 사용 가능 (호출 몰림 시 잠시 후 재시도).
                </div>
                <div style={{ color: '#92400e', wordBreak: 'keep-all' }}>
                  <strong>• 유료 (관리자 잠금):</strong> AI 맞춤 배경 생성(3:4 1K) · AI 쇼룸 인테리어 연출(1:1 1K) — Nano Banana 이미지 모델 사용(결제 계정 연결 필요).
                </div>
              </div>
            </div>

            <div style={{ padding: '12px 18px', borderTop: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="pop-btn-ai"
                style={{ width: 'auto', minWidth: '100px', padding: '8px 20px', marginTop: 0 }}
                onClick={() => setShowFreeAiGuide(false)}
              >
                확인
              </button>
            </div>
          </div>
        </div>
      )}
      {showCloseConfirm && (
        <div
          className="pop-lib-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="POP 닫기 확인"
          style={{ zIndex: 100030 }}
          onClick={() => setShowCloseConfirm(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 'min(420px, 92vw)',
              background: '#ffffff',
              borderRadius: '14px',
              padding: '22px 20px 18px',
              boxShadow: '0 24px 60px rgba(0,0,0,0.45)',
              color: '#0f172a'
            }}
          >
            <div style={{ fontSize: '16.5px', fontWeight: 900, marginBottom: '8px', color: '#0f172a' }}>
              ⚠️ 저장하지 않은 작업이 있습니다
            </div>
            <div style={{ fontSize: '13px', color: '#475569', lineHeight: 1.55, marginBottom: '16px', wordBreak: 'keep-all' }}>
              POP 제작기를 닫기 전에 어떻게 처리할까요?
              <br />
              <strong>임시저장 후 닫기</strong>를 누르면 다음에 열 때 이어서 작업할 수 있고,
              <strong> 저장하지 않고 나가기</strong>를 누르면 임시저장 내용까지 비우고 종료합니다.
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <button
                type="button"
                className="pop-btn"
                style={{ marginTop: 0, width: '100%' }}
                onClick={handleSaveDraftAndClose}
              >
                💾 임시저장 후 닫기
              </button>
              <button
                type="button"
                className="pop-btn-ghost"
                style={{
                  marginTop: 0,
                  width: '100%',
                  background: '#fff1f2',
                  borderColor: '#fca5a5',
                  color: '#dc2626',
                  fontWeight: 800,
                  padding: '10px 14px'
                }}
                onClick={handleDiscardAndClose}
              >
                🗑️ 저장하지 않고 나가기
              </button>
              <button
                type="button"
                className="pop-btn-ghost"
                style={{ marginTop: 0, width: '100%', padding: '9px 14px', fontWeight: 700 }}
                onClick={() => setShowCloseConfirm(false)}
              >
                계속 작업하기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}
