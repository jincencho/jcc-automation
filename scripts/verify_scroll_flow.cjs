const { chromium } = require('playwright');
const path = require('path');

const artifactDir = 'C:/Users/진센조/.gemini/antigravity/brain/3ca4ffe5-d17f-4218-abfa-c9da004ae864';

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1500 } });

  await page.route('**/*supabase.co/**', (route) => route.abort());
  await page.route('**/*vercel.app/**', (route) => route.abort());
  await page.route('**/*jsdelivr.net/**', (route) => route.abort());
  await page.route('**/*githubusercontent.com/**', (route) => route.abort());

  await page.addInitScript(() => {
    try {
      indexedDB.deleteDatabase('jcc_ota_engine_v1');
      localStorage.removeItem('jcc_ota_bundle_backup_v1');
    } catch (e) {}
    sessionStorage.setItem('jcc_calc_auth_user', JSON.stringify({
      uid: 'admin_1',
      id: 'admin',
      name: '조준석',
      level: 'admin',
      isMaster: true
    }));
    sessionStorage.setItem('jcc_calc_auth', 'true');
    sessionStorage.removeItem('jcc_calc_screen_locked');
  });

  const fileUrl = 'file:///' + path.resolve('JCC_혜택계산기.html').replace(/\\/g, '/');
  await page.goto(fileUrl, { waitUntil: 'load' });
  await page.waitForTimeout(1000);

  const step1Box = await page.locator('text=STEP 1').first().boundingBox();
  const step2Box = await page.locator('text=STEP 2').first().boundingBox();
  const calcMode1Box = await page.locator('button:has-text("1번 구독 비교 계산기")').first().boundingBox();
  const eventTypeBox = await page.locator('text=② 행사 유형 선택').first().boundingBox();

  console.log('STEP 1 (견적 보관함) Y:', step1Box?.y);
  console.log('STEP 2 (상담 유형 및 기본 정보) Y:', step2Box?.y);
  console.log('① 계산기 유형 선택 (1번/2번) Y:', calcMode1Box?.y);
  console.log('② 행사 유형 선택 Y:', eventTypeBox?.y);

  const orderValid =
    step1Box && step2Box && calcMode1Box && eventTypeBox &&
    step1Box.y < step2Box.y &&
    step2Box.y < calcMode1Box.y &&
    calcMode1Box.y < eventTypeBox.y;

  console.log('Scroll order valid (STEP 1 -> STEP 2 -> ① 계산기 선택 -> ② 행사 유형):', orderValid);

  await page.screenshot({
    path: path.resolve(artifactDir, 'screenshot_scroll_flow_step1_step2.png'),
    clip: { x: 0, y: 0, width: 1440, height: 1450 }
  });

  if (!orderValid) {
    console.error('❌ Scroll order verification failed!');
    process.exit(1);
  }
  console.log('✅ Scroll order STEP 1 -> STEP 2 verified!');
  await browser.close();
})();
