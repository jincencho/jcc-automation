const { chromium } = require('playwright');
const path = require('path');

const artifactDir = 'C:/Users/진센조/.gemini/antigravity/brain/3ca4ffe5-d17f-4218-abfa-c9da004ae864';

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1800 } });

  // Block external Supabase/OTA requests during test so we never pollute cloud DB with test accounts
  await page.route('**/*supabase.co/**', (route) => route.abort());
  await page.route('**/*vercel.app/**', (route) => route.abort());
  await page.route('**/*jsdelivr.net/**', (route) => route.abort());
  await page.route('**/*githubusercontent.com/**', (route) => route.abort());

  page.on('dialog', async (d) => await d.accept());

  const fileUrl = 'file:///' + path.resolve('JCC_혜택계산기.html').replace(/\\/g, '/');

  // ==================== TEST 1: 일반 매니저(Lv.2) 브랜딩 및 명함 점검 ====================
  await page.addInitScript(() => {
    try {
      indexedDB.deleteDatabase('jcc_ota_engine_v1');
      localStorage.removeItem('jcc_ota_bundle_backup_v1');
      localStorage.setItem('jcc_calc_manager_phone', '010-9999-8888');
    } catch (e) {}
    sessionStorage.setItem('jcc_calc_auth_user', JSON.stringify({
      uid: 'mgr_test_1',
      id: 'manager_kim',
      name: '김영수',
      level: 'lv2',
      isMaster: false
    }));
    sessionStorage.setItem('jcc_calc_auth', 'true');
    sessionStorage.removeItem('jcc_calc_screen_locked');
  });

  await page.goto(fileUrl, { waitUntil: 'load' });
  await page.waitForTimeout(1000);

  // 1-1. 상단 네비게이션 바 진센조 마크 확인
  const topNavJccImgCount = await page.locator('nav.site-nav img[alt="JINCENCHO"]').count();
  console.log('[TEST 1] Top nav JINCENCHO logo count (expect 0):', topNavJccImgCount);

  // 1-2. 견적서 결과 화면으로 이동
  const resultBtn = page.locator('button:has-text("최종 비교 견적서 보기"), button:has-text("견적서 보기"), button:has-text("비교 결과 보기")').first();
  if (await resultBtn.isVisible()) {
    await resultBtn.click({ force: true });
    await page.waitForTimeout(800);
  }

  const a4Sheet = page.locator('.a4-print-sheet').first();
  const a4Visible = await a4Sheet.isVisible();
  console.log('[TEST 1] A4 sheet visible:', a4Visible);

  const a4TopJccLogoCount = await page.locator('.a4-header img[alt="JCC"]').count();
  const a4Card = page.locator('.a4-manager-card').last();
  const a4CardText = (await a4Card.count()) > 0 ? await a4Card.innerText() : '';
  const a4QrCount = await page.locator('.a4-manager-card .a4-manager-qr').count();
  const a4HomepageLinkCount = await page.locator('.a4-manager-card a[href*="jcc-band"]').count();
  const hasLoggedInManagerName = a4CardText.includes('김영수 매니저');
  const hasJojunseokOrJcc = a4CardText.includes('조준석') || a4CardText.includes('진센조') || a4CardText.includes('JCC');
  const hasAdminPhoneLeak = a4CardText.includes('010-9999-8888');
  const hasAnyPhoneWhenEmpty = a4CardText.includes('직통 문의');

  console.log('[TEST 1] A4 Header JCC logo count (expect 0):', a4TopJccLogoCount);
  console.log('[TEST 1] A4 Footer QR count (expect 0):', a4QrCount);
  console.log('[TEST 1] A4 Footer Homepage URL link count (expect 0):', a4HomepageLinkCount);
  console.log('[TEST 1] A4 Footer auto-displays logged-in manager name "김영수 매니저" (expect true):', hasLoggedInManagerName);
  console.log('[TEST 1] A4 Footer has 조준석/진센조/JCC (expect false):', hasJojunseokOrJcc);
  console.log('[TEST 1] A4 Footer leaks admin phone (expect false):', hasAdminPhoneLeak);
  console.log('[TEST 1] A4 Footer shows phone when manager left empty (expect false):', hasAnyPhoneWhenEmpty);
  console.log('[TEST 1] A4 Footer text:', a4CardText.replace(/\s+/g, ' ').trim());

  if (a4Visible) {
    await a4Sheet.screenshot({
      path: path.resolve(artifactDir, 'screenshot_non_admin_manager_quote_verified.png')
    });
  }
  if ((await a4Card.count()) > 0) {
    await a4Card.screenshot({
      path: path.resolve(artifactDir, 'screenshot_non_admin_manager_card_verified.png')
    });
  }

  if (topNavJccImgCount !== 0 || a4TopJccLogoCount !== 0 || a4QrCount !== 0 || a4HomepageLinkCount !== 0 || !hasLoggedInManagerName || hasJojunseokOrJcc || hasAdminPhoneLeak || hasAnyPhoneWhenEmpty) {
    console.error('❌ TEST 1 FAILED!');
    process.exit(1);
  }
  console.log('✅ TEST 1 PASSED: Non-admin manager auto-name, optional phone, and zero homepage/QR/JCC branding verified!');

  // ==================== TEST 2: 장기 미접속 10일 1차 잠금 / +20일(총 30일) 2차 삭제 ====================
  const page2 = await browser.newPage({ viewport: { width: 1440, height: 1200 } });
  await page2.route('**/*supabase.co/**', (route) => route.abort());
  await page2.route('**/*vercel.app/**', (route) => route.abort());
  await page2.route('**/*jsdelivr.net/**', (route) => route.abort());
  await page2.route('**/*githubusercontent.com/**', (route) => route.abort());

  const now = Date.now();
  const daysAgo = (d) => new Date(now - d * 24 * 60 * 60 * 1000).toISOString();

  await page2.addInitScript(({ d2, d12, d32, d60 }) => {
    const testAccounts = [
      {
        uid: 'acc_admin_test',
        id: 'admin',
        pw: '1234',
        name: '총괄 관리자',
        status: 'approved',
        level: 'admin',
        isMaster: true,
        loginCount: 50,
        lastLoginAt: d60, // 관리자: 60일 미접속이어도 절대 보호
        createdAt: '2026-01-01'
      },
      {
        uid: 'acc_active',
        id: 'active_mgr',
        pw: '1111',
        name: '정상매니저',
        status: 'approved',
        level: 'lv1',
        isMaster: false,
        loginCount: 10,
        lastLoginAt: d2, // 2일 전 -> 정상
        createdAt: '2026-01-01'
      },
      {
        uid: 'acc_lock12',
        id: 'sleep_mgr',
        pw: '1111',
        name: '휴면잠금대상',
        status: 'approved',
        level: 'lv1',
        isMaster: false,
        loginCount: 3,
        lastLoginAt: d12, // 12일 전 -> 1차 잠금
        createdAt: '2026-01-01'
      },
      {
        uid: 'acc_del32',
        id: 'ghost_mgr',
        pw: '1111',
        name: '자동삭제대상',
        status: 'approved',
        level: 'lv1',
        isMaster: false,
        loginCount: 1,
        lastLoginAt: d32, // 32일 전 -> 2차 자동 삭제
        createdAt: '2026-01-01'
      }
    ];
    localStorage.setItem('jcc_auth_accounts_v1', JSON.stringify(testAccounts));
    sessionStorage.removeItem('jcc_calc_auth_user');
    sessionStorage.removeItem('jcc_calc_auth');
  }, { d2: daysAgo(2), d12: daysAgo(12), d32: daysAgo(32), d60: daysAgo(60) });

  await page2.goto(fileUrl, { waitUntil: 'load' });
  await page2.waitForTimeout(800);

  // 2-1. 12일 미접속 계정(sleep_mgr) 로그인 시도 -> 1차 잠금 차단 확인
  await page2.locator('input[placeholder*="아이디"]').first().fill('sleep_mgr');
  await page2.locator('input[type="password"]').first().fill('1111');
  await page2.locator('button[type="submit"]').first().click();
  await page2.waitForTimeout(600);

  const bodyTextAfterSleepLogin = await page2.locator('body').innerText();
  const isSleepBlocked = bodyTextAfterSleepLogin.includes('1차 잠금') && bodyTextAfterSleepLogin.includes('추가 20일');
  console.log('[TEST 2] 12-day inactive user blocked with 1st-stage lock message:', isSleepBlocked);

  // 2-2. localStorage 확인: ghost_mgr(32일 미접속) 자동 삭제 여부, sleep_mgr 잠금 여부, admin/active_mgr 유지 여부
  const storedAccounts = await page2.evaluate(() => JSON.parse(localStorage.getItem('jcc_auth_accounts_v1') || '[]'));
  const hasAdmin = storedAccounts.some((a) => a.id === 'admin' && a.status === 'approved');
  const hasActive = storedAccounts.some((a) => a.id === 'active_mgr' && a.status === 'approved');
  const isSleepLocked = storedAccounts.some((a) => a.id === 'sleep_mgr' && a.status === 'locked');
  const isGhostDeleted = !storedAccounts.some((a) => a.id === 'ghost_mgr');

  console.log('[TEST 2] Admin exempt & approved:', hasAdmin);
  console.log('[TEST 2] Active manager approved:', hasActive);
  console.log('[TEST 2] 12-day inactive manager locked:', isSleepLocked);
  console.log('[TEST 2] 32-day inactive manager deleted:', isGhostDeleted);

  // 2-3. 관리자로 로그인 후 계정 관리 모달 스크린샷
  await page2.locator('input[placeholder*="아이디"]').first().fill('admin');
  await page2.locator('input[type="password"]').first().fill('1234');
  await page2.locator('button[type="submit"]').first().click();
  await page2.waitForTimeout(800);

  const adminModalBtn = page2.locator('button:has-text("계정 · 권한")').first();
  await adminModalBtn.click();
  await page2.waitForTimeout(600);

  const adminModal = page2.locator('[role="dialog"] .calc-modal-dialog').first();
  if (await adminModal.isVisible()) {
    await adminModal.screenshot({
      path: path.resolve(artifactDir, 'screenshot_admin_inactivity_policy_modal.png')
    });
  }

  if (!isSleepBlocked || !hasAdmin || !hasActive || !isSleepLocked || !isGhostDeleted) {
    console.error('❌ TEST 2 FAILED!');
    process.exit(1);
  }
  console.log('✅ TEST 2 PASSED: 10-day lock & 30-day auto-delete policy verified!');

  await browser.close();
})();
