const { chromium } = require('playwright');
const path = require('path');

const artifactDir = 'C:/Users/진센조/.gemini/antigravity/brain/3ca4ffe5-d17f-4218-abfa-c9da004ae864';

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 1400 } });

  await page.route('**/*supabase.co/**', (route) => route.abort());
  await page.route('**/*vercel.app/**', (route) => route.abort());
  await page.route('**/*jsdelivr.net/**', (route) => route.abort());
  await page.route('**/*githubusercontent.com/**', (route) => route.abort());

  await page.addInitScript(() => {
    try {
      indexedDB.deleteDatabase('jcc_ota_engine_v1');
      localStorage.removeItem('jcc_ota_bundle_backup_v1');
      localStorage.setItem('jcc_calc_theme', 'light');
      localStorage.setItem('jcc_calc_saved_quotes_compare', JSON.stringify([
        { id: 'q1', mode: 'compare', scope: 'private', title: '김아름', savedAt: '2026-11-29 14:52', creatorId: 'admin', creatorName: '조준석', data: { scope: 'private' } }
      ]));
    } catch (e) {}
    sessionStorage.setItem('jcc_calc_auth_user', JSON.stringify({
      uid: 'admin_1', id: 'admin', name: '조준석', level: 'admin', isMaster: true
    }));
    sessionStorage.setItem('jcc_calc_auth', 'true');
    sessionStorage.removeItem('jcc_calc_screen_locked');
  });

  const fileUrl = 'file:///' + path.resolve('JCC_혜택계산기.html').replace(/\\/g, '/');
  await page.goto(fileUrl, { waitUntil: 'load' });
  await page.waitForTimeout(900);

  const colors = await page.evaluate(() => {
    const getCol = (sel) => {
      const el = document.querySelector(sel);
      return el ? getComputedStyle(el).color : 'NOT_FOUND';
    };
    const activeBtn = document.querySelector('button.calc-mode-btn-active');
    const spans = activeBtn ? Array.from(activeBtn.querySelectorAll('span')).map(s => ({ text: s.textContent.trim(), color: getComputedStyle(s).color })) : [];
    return {
      managerFilter: getCol('.calc-force-white-text'),
      activeBtnSpans: spans
    };
  });

  console.log('Computed Light Mode Colors:', JSON.stringify(colors, null, 2));

  await page.screenshot({
    path: path.resolve(artifactDir, 'screenshot_light_theme_white_text_verified.png'),
    clip: { x: 0, y: 360, width: 1280, height: 900 }
  });

  const allWhite = colors.managerFilter === 'rgb(255, 255, 255)' &&
    colors.activeBtnSpans.length > 0 &&
    colors.activeBtnSpans.every(s => s.color === 'rgb(255, 255, 255)');

  console.log('ALL TARGET TEXTS PURE WHITE (rgb(255, 255, 255)):', allWhite);
  if (!allWhite) process.exit(1);
  await browser.close();
})();
