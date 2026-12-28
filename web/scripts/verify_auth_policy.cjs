'use strict';

const fs = require('fs');
const path = require('path');

const webDir = path.resolve(__dirname, '..');
const rootDir = path.resolve(webDir, '..');

const HOMEPAGE_ADMIN_HASH = '05cd4fcb34e265ff90d11e63994b970aeb14545147dede907664515306d7fe5a';
const B2B_ISOLATED_SALT = 'JCC_B2B_MANAGER_SALT_2026::';
const B2B_ISOLATED_HASH = '4c7fda6fd25f53f57e38c49a6071d2d50a171d85d7f0eb1da622ab8dd0b2286a';
const B2B_LEGACY_HASH = '986d6dab6e6c21ae50fb4fa54f3b7ff94a1ce6508dfc6cd2282d0608f7d75ef0';

const MASTER_CALC_HASHES = [
  { id: 'jcc', hash: 'sha256$6f62cf23874442b1a3b918c40d6e54e9c25d353b3a3956563382c75797bff12c' },
  { id: 'saeootang', hash: 'sha256$006b2762a7a1ebee1241dcbea74ac965a919ec4894505244828e6ab162f8d9b0' },
  { id: 'admin', hash: 'sha256$beb2c80da2b7bfd9aa93d984183377ff34ebf4ebb63bcf5608483da588c5b558' }
];

const PLAINTEXT_RE = /['"`](1207|2017)['"`]/;

const failures = [];
let checksPassed = 0;

function assert(condition, label, detail) {
  if (condition) {
    checksPassed += 1;
  } else {
    failures.push(`${label}${detail ? ` — ${detail}` : ''}`);
  }
}

function readText(filePath) {
  return fs.readFileSync(filePath, 'utf8');
}

// 1. src/components/AdminSchedule.jsx (Homepage admin = 1207)
const adminSchedulePath = path.join(webDir, 'src', 'components', 'AdminSchedule.jsx');
if (fs.existsSync(adminSchedulePath)) {
  const src = readText(adminSchedulePath);
  assert(
    src.includes(HOMEPAGE_ADMIN_HASH),
    'AdminSchedule.jsx must contain homepage admin 1207 hash',
    HOMEPAGE_ADMIN_HASH
  );
  assert(
    !src.includes(B2B_ISOLATED_HASH) && !src.includes(B2B_LEGACY_HASH),
    'AdminSchedule.jsx must NOT contain B2B 2017 hashes'
  );
  assert(
    !PLAINTEXT_RE.test(src),
    'AdminSchedule.jsx must NOT contain hardcoded plaintext 1207/2017'
  );
} else {
  failures.push('Missing required file: src/components/AdminSchedule.jsx');
}

// 2. src/components/BenefitCalculator.jsx (Master admins = 1207)
const calcPath = path.join(webDir, 'src', 'components', 'BenefitCalculator.jsx');
if (fs.existsSync(calcPath)) {
  const src = readText(calcPath);
  for (const item of MASTER_CALC_HASHES) {
    assert(
      src.includes(item.hash),
      `BenefitCalculator.jsx must contain master 1207 hash for ${item.id}`,
      item.hash
    );
  }
  assert(
    src.includes('MASTER_ADMIN_HASH'),
    'BenefitCalculator.jsx must keep MASTER_ADMIN_HASH check'
  );
  assert(
    !PLAINTEXT_RE.test(src),
    'BenefitCalculator.jsx must NOT contain hardcoded plaintext 1207/2017'
  );
} else {
  failures.push('Missing required file: src/components/BenefitCalculator.jsx');
}

// 3. src/components/PopMakerModal.jsx (Pinned endpoint + autofill block)
const popModalPath = path.join(webDir, 'src', 'components', 'PopMakerModal.jsx');
if (fs.existsSync(popModalPath)) {
  const src = readText(popModalPath);
  assert(
    src.includes('https://jcc-band.vercel.app/api/pop-ai'),
    'PopMakerModal.jsx must pin POP AI endpoint to https://jcc-band.vercel.app/api/pop-ai'
  );
  assert(
    src.includes('autoComplete="new-password"'),
    'PopMakerModal.jsx must block password autofill with autoComplete="new-password"'
  );
  assert(
    !PLAINTEXT_RE.test(src),
    'PopMakerModal.jsx must NOT contain hardcoded plaintext 1207/2017'
  );
} else {
  failures.push('Missing required file: src/components/PopMakerModal.jsx');
}

// 4. api/pop-ai.js (Env var based, no bad fallbacks)
const popApiPath = path.join(webDir, 'api', 'pop-ai.js');
if (fs.existsSync(popApiPath)) {
  const src = readText(popApiPath);
  assert(
    src.includes('process.env.POP_AI_ADMIN_PW'),
    'api/pop-ai.js must read process.env.POP_AI_ADMIN_PW'
  );
  assert(
    !/\|\|\s*['"`](1234|0000|2017)['"`]/.test(src),
    'api/pop-ai.js must NOT fall back to 1234, 0000, or 2017'
  );
} else {
  failures.push('Missing required file: api/pop-ai.js');
}

// 5. src/utils/b2bService.js (Conditional: absent on GitHub main auto-builds)
const b2bServicePath = path.join(webDir, 'src', 'utils', 'b2bService.js');
if (fs.existsSync(b2bServicePath)) {
  const src = readText(b2bServicePath);
  assert(
    src.includes(`B2B_MANAGER_SALT = '${B2B_ISOLATED_SALT}'`),
    'b2bService.js must use isolated B2B_MANAGER_SALT',
    B2B_ISOLATED_SALT
  );
  assert(
    src.includes(`B2B_MANAGER_PW_HASH = '${B2B_ISOLATED_HASH}'`),
    'b2bService.js must use isolated B2B_MANAGER_PW_HASH (2017)',
    B2B_ISOLATED_HASH
  );
  assert(
    !src.includes('ADMIN_SCHEDULE_PW_HASH') && !src.includes('ADMIN_SCHEDULE_SALT'),
    'b2bService.js must NOT reference ADMIN_SCHEDULE_* constants'
  );
  assert(
    !src.includes(HOMEPAGE_ADMIN_HASH),
    'b2bService.js must NOT contain homepage admin 1207 hash'
  );
  assert(
    !PLAINTEXT_RE.test(src),
    'b2bService.js must NOT contain hardcoded plaintext 1207/2017'
  );
}

// 6. ../B2B_실적관리.html (Conditional: absent on GitHub main auto-builds)
const b2bHtmlPath = path.join(rootDir, 'B2B_실적관리.html');
if (fs.existsSync(b2bHtmlPath)) {
  const src = readText(b2bHtmlPath);
  assert(
    src.includes(`B2B_MANAGER_SALT = '${B2B_ISOLATED_SALT}'`),
    'B2B_실적관리.html must use isolated B2B_MANAGER_SALT',
    B2B_ISOLATED_SALT
  );
  assert(
    src.includes(`B2B_MANAGER_PW_HASH = '${B2B_ISOLATED_HASH}'`),
    'B2B_실적관리.html must use isolated B2B_MANAGER_PW_HASH (2017)',
    B2B_ISOLATED_HASH
  );
  assert(
    !src.includes('ADMIN_SCHEDULE_PW_HASH') && !src.includes('ADMIN_SCHEDULE_SALT'),
    'B2B_실적관리.html must NOT reference ADMIN_SCHEDULE_* constants'
  );
  assert(
    !src.includes(HOMEPAGE_ADMIN_HASH),
    'B2B_실적관리.html must NOT contain homepage admin 1207 hash'
  );
  assert(
    !PLAINTEXT_RE.test(src),
    'B2B_실적관리.html must NOT contain hardcoded plaintext 1207/2017'
  );
}

if (failures.length > 0) {
  console.error('[verify_auth_policy] FAIL:');
  for (const err of failures) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(`[verify_auth_policy] PASS: all ${checksPassed} auth policy checks verified.`);
