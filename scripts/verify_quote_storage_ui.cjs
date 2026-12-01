const { chromium } = require('playwright');
const path = require('path');

const artifactDir = 'C:/Users/진센조/.gemini/antigravity/brain/3ca4ffe5-d17f-4218-abfa-c9da004ae864';

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1200 } });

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

  const privateBtn = page.locator('button:has-text("개인 저장")').first();
  const publicBtn = page.locator('button:has-text("공용 저장")').first();
  const oldToggleCount = await page.locator('button:has-text("내 개인 보관함에 저장"), button:has-text("팀 공용 보관함에 저장")').count();

  console.log('1-click [개인 저장] visible:', await privateBtn.isVisible());
  console.log('1-click [공용 저장] visible:', await publicBtn.isVisible());
  console.log('Old redundant long save button count (expect 0):', oldToggleCount);

  // Screenshot the quote storage section
  const storageSection = page.locator('div:has(> div button:has-text("내 개인 보관함"))').first().locator('..');
  await storageSection.screenshot({
    path: path.resolve(artifactDir, 'screenshot_simplified_quote_storage_private.png')
  });

  // Switch to 공용 보관함 tab and screenshot
  await page.locator('button:has-text("팀 공용 보관함")').first().click();
  await page.waitForTimeout(300);
  await storageSection.screenshot({
    path: path.resolve(artifactDir, 'screenshot_simplified_quote_storage_public.png')
  });

  if (!(await privateBtn.isVisible()) || !(await publicBtn.isVisible()) || oldToggleCount !== 0) {
    console.error('❌ Verification failed!');
    process.exit(1);
  }
  console.log('✅ Simplified quote storage UI verified!');
  await browser.close();
})();
