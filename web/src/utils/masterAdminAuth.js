const SUPABASE_URL = 'https://nuptkcozqdwirafrbfyx.supabase.co';
const SUPABASE_KEY = 'sb_publishable_qEjEObM6m8ICxhY2d62Nog_-WIVl4A5';
const SLOT_CACHE_PREFIX = 'jcc_admin_slot_cache_v1_';
const LEGACY_MASTER_CACHE_KEY = 'jcc_master_offline_cache_v1';

export const ADMIN_PW_SLOTS = ['master', 'calc_master', 'pop_admin', 'b2b_manager'];

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
];

export function normalizeMasterPassword(raw) {
  return String(raw ?? '')
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .trim();
}

export function computeSha256HexSync(str) {
  const bytes = new TextEncoder().encode(String(str));
  const bitLen = bytes.length * 8;
  const padLen = (bytes.length + 9 + 63) & ~63;
  const buf = new Uint8Array(padLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(padLen - 4, bitLen >>> 0, false);
  view.setUint32(padLen - 8, Math.floor(bitLen / 4294967296) >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let i = 0; i < padLen; i += 64) {
    for (let t = 0; t < 16; t += 1) w[t] = view.getUint32(i + t * 4, false);
    for (let t = 16; t < 64; t += 1) {
      const s0 =
        ((w[t - 15] >>> 7) | (w[t - 15] << 25)) ^
        ((w[t - 15] >>> 18) | (w[t - 15] << 14)) ^
        (w[t - 15] >>> 3);
      const s1 =
        ((w[t - 2] >>> 17) | (w[t - 2] << 15)) ^
        ((w[t - 2] >>> 19) | (w[t - 2] << 13)) ^
        (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
    }
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;
    for (let t = 0; t < 64; t += 1) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + SHA256_K[t] + w[t]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((v) => v.toString(16).padStart(8, '0')).join('');
}

function generateLocalSalt(slotId) {
  const arr = new Uint8Array(12);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < arr.length; i += 1) arr[i] = Math.floor(Math.random() * 256);
  }
  return `JCC_LOCAL_${String(slotId || 'master').toUpperCase()}_${Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('')}::`;
}

function writeSlotOfflineCache(slotId, normPw, pwVersion, updatedAt) {
  if (typeof window === 'undefined' || !normPw || !slotId) return;
  try {
    const salt = generateLocalSalt(slotId);
    const hash = computeSha256HexSync(`${salt}${normPw}`);
    const payload = JSON.stringify({
      salt,
      hash,
      pwVersion: Number(pwVersion) || 1,
      updatedAt: updatedAt || null
    });
    window.localStorage.setItem(`${SLOT_CACHE_PREFIX}${slotId}`, payload);
    if (slotId === 'master') {
      window.localStorage.setItem(LEGACY_MASTER_CACHE_KEY, payload);
    }
  } catch (_) {}
}

function verifySlotOfflineCache(slotId, normPw) {
  if (typeof window === 'undefined' || !slotId) return null;
  try {
    const raw =
      window.localStorage.getItem(`${SLOT_CACHE_PREFIX}${slotId}`) ||
      (slotId === 'master' ? window.localStorage.getItem(LEGACY_MASTER_CACHE_KEY) : null);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.salt || !parsed?.hash) return null;
    return computeSha256HexSync(`${parsed.salt}${normPw}`) === parsed.hash;
  } catch (_) {
    return null;
  }
}

function formatLockoutMessage(retryAfterSec) {
  const mins = Math.max(1, Math.ceil((Number(retryAfterSec) || 900) / 60));
  return `오입력 누적으로 잠시 잠겼습니다. 약 ${mins}분 후 다시 시도해 주세요.`;
}

async function callMasterRpc(fnName, body, timeoutMs = 5000) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const url = `${SUPABASE_URL}/rest/v1/rpc/${fnName}?apikey=${SUPABASE_KEY}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
      signal: controller?.signal
    });
    if (!res.ok) {
      throw new Error(`RPC HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function verifyAdminSlotPassword(slotId, inputPw, { fallbackOk } = {}) {
  const normSlot = String(slotId || '').trim();
  const normPw = normalizeMasterPassword(inputPw);
  if (!ADMIN_PW_SLOTS.includes(normSlot)) {
    return { ok: false, online: true, locked: false, error: '유효하지 않은 관리자 구분입니다.' };
  }
  if (!normPw) {
    return { ok: false, online: true, locked: false, error: '비밀번호를 입력해 주세요.' };
  }

  try {
    const data = await callMasterRpc(
      'verify_admin_slot_pw',
      { slot_id: normSlot, input_pw: normPw },
      5000
    );
    if (data && data.ok === true) {
      writeSlotOfflineCache(normSlot, normPw, data.pw_version, data.updated_at);
      return {
        ok: true,
        slot: normSlot,
        online: true,
        pwVersion: data.pw_version,
        updatedAt: data.updated_at
      };
    }

    const locked = Boolean(data?.locked);
    const retryAfterSec = Number(data?.retry_after_sec) || 0;
    const remainingAttempts =
      typeof data?.remaining_attempts === 'number' ? data.remaining_attempts : undefined;
    const error = locked
      ? formatLockoutMessage(retryAfterSec)
      : remainingAttempts !== undefined
        ? `비밀번호가 틀렸습니다. (남은 시도 ${remainingAttempts}회 / 5회 오류 시 15분 잠금)`
        : data?.error || '비밀번호가 틀렸습니다.';

    return {
      ok: false,
      slot: normSlot,
      online: true,
      locked,
      retryAfterSec,
      remainingAttempts,
      error
    };
  } catch (_) {
    // 네트워크·사내망 차단 시에만 해당 슬롯의 오프라인 캐시 또는 기존 해시 폴백 사용
    const cachedCheck = verifySlotOfflineCache(normSlot, normPw);
    if (cachedCheck !== null) {
      return {
        ok: cachedCheck,
        slot: normSlot,
        online: false,
        offlineFallback: true,
        error: cachedCheck ? '' : '비밀번호가 틀렸습니다. (오프라인 캐시 기준)'
      };
    }
    if (typeof fallbackOk === 'function') {
      const ok = Boolean(await fallbackOk(normPw));
      return {
        ok,
        slot: normSlot,
        online: false,
        offlineFallback: true,
        error: ok ? '' : '비밀번호가 틀렸습니다.'
      };
    }
    return {
      ok: false,
      slot: normSlot,
      online: false,
      offlineFallback: true,
      error: '인증 서버에 연결할 수 없습니다. 인터넷 연결 상태를 확인해 주세요.'
    };
  }
}

export async function verifyMasterAdminPassword(inputPw, opts) {
  return verifyAdminSlotPassword('master', inputPw, opts);
}

export async function setAdminSlotPasswordsByMaster(masterPw, targetSlots, newPw) {
  const normMaster = normalizeMasterPassword(masterPw);
  const normNew = normalizeMasterPassword(newPw);
  const slots = Array.isArray(targetSlots)
    ? Array.from(new Set(targetSlots.map((s) => String(s || '').trim()).filter((s) => ADMIN_PW_SLOTS.includes(s))))
    : [];

  if (!normMaster) {
    return { ok: false, error: '현재 홈페이지 마스터 비밀번호를 입력해 주세요.' };
  }
  if (!slots.length) {
    return { ok: false, error: '변경할 관리자 대상을 1곳 이상 선택해 주세요.' };
  }
  if (normNew.length < 4 || normNew.length > 32) {
    return { ok: false, error: '새 비밀번호는 4~32자로 입력해 주세요.' };
  }

  try {
    const data = await callMasterRpc(
      'set_admin_slot_pw_by_master',
      { master_pw: normMaster, target_slots: slots, new_pw: normNew },
      7000
    );
    if (data && data.ok === true) {
      const meta = data.meta || {};
      slots.forEach((sl) => {
        const slMeta = meta[sl] || {};
        writeSlotOfflineCache(sl, normNew, slMeta.pw_version, slMeta.updated_at);
      });
      return {
        ok: true,
        updatedSlots: data.updated_slots || slots,
        meta
      };
    }

    const locked = Boolean(data?.locked);
    const retryAfterSec = Number(data?.retry_after_sec) || 0;
    const remainingAttempts =
      typeof data?.remaining_attempts === 'number' ? data.remaining_attempts : undefined;
    const error = locked
      ? formatLockoutMessage(retryAfterSec)
      : remainingAttempts !== undefined && data?.code === 'INVALID_MASTER_PW'
        ? `현재 홈페이지 마스터 비밀번호가 일치하지 않습니다. (남은 시도 ${remainingAttempts}회)`
        : data?.error || '비밀번호 변경에 실패했습니다.';

    return {
      ok: false,
      locked,
      retryAfterSec,
      remainingAttempts,
      error
    };
  } catch (_) {
    return {
      ok: false,
      error: '서버에 연결할 수 없어 비밀번호를 변경하지 못했습니다. 인터넷 연결을 확인해 주세요.'
    };
  }
}

export async function changeMasterAdminPassword(currentPw, newPw) {
  return setAdminSlotPasswordsByMaster(currentPw, ['master'], newPw);
}

export async function fetchAllAdminPwMeta() {
  try {
    const data = await callMasterRpc('get_all_admin_pw_meta', {}, 5000);
    return { ok: true, meta: data && typeof data === 'object' ? data : {} };
  } catch (_) {
    return { ok: false, meta: {} };
  }
}

export async function fetchMasterAdminPwMeta() {
  const res = await fetchAllAdminPwMeta();
  const m = res.meta?.master || {};
  return {
    ok: res.ok,
    pwVersion: Number(m.pw_version) || 1,
    updatedAt: m.updated_at || null,
    locked: Boolean(m.locked)
  };
}
