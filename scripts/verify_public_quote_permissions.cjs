const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1200 } });

  await page.route('**/*supabase.co/**', (route) => route.abort());
  await page.route('**/*vercel.app/**', (route) => route.abort());
  await page.route('**/*jsdelivr.net/**', (route) => route.abort());
  await page.route('**/*githubusercontent.com/**', (route) => route.abort());

  const fileUrl = 'file:///' + path.resolve('JCC_혜택계산기.html').replace(/\\/g, '/');

  // 1. 일반 매니저 로그인 + 공용 보관함 견적 1건 주입
  await page.addInitScript(() => {
    try {
      indexedDB.deleteDatabase('jcc_ota_engine_v1');
      localStorage.removeItem('jcc_ota_bundle_backup_v1');
      localStorage.setItem('jcc_calc_saved_quotes_compare', JSON.stringify([
        {
          id: 'pub_quote_1',
          mode: 'compare',
          scope: 'public',
          title: '신혼 4대 공용 패키지',
          savedAt: '2026-12-01 23:00',
          creatorId: 'admin',
          creatorName: '조준석',
          data: { scope: 'public', customerName: '김고객' }
        }
      ]));
    } catch (e) {}
    sessionStorage.setItem('jcc_calc_auth_user', JSON.stringify({
      uid: 'mgr_1',
      id: 'manager_kim',
      name: '김영수',
      level: 'lv2',
      isMaster: false
    }));
    sessionStorage.setItem('jcc_calc_auth', 'true');
    sessionStorage.removeItem('jcc_calc_screen_locked');
  });

  await page.goto(fileUrl, { waitUntil: 'load' });
  await page.waitForTimeout(900);

  // 팀 공용 보관함 탭 클릭
  await page.locator('button:has-text("팀 공용 보관함")').first().click();
  await page.waitForTimeout(400);

  const deleteBtnForManager = await page.locator('button[title="삭제"], button[title="삭제 (관리자 전용)"]').count();
  const privateMoveBtnForManager = await page.locator('button:has-text("개인전환")').count();
  const loadBtn = page.locator('button:has-text("불러오기")').first();
  const canLoad = await loadBtn.isVisible();

  await loadBtn.click();
  await page.waitForTimeout(300);
  const overwriteBtn = page.locator('button:has-text("수정 저장(덮어쓰기)")').first();
  const canEditOverwrite = await overwriteBtn.isVisible();

  console.log('[Manager in Public] Delete button count (expect 0):', deleteBtnForManager);
  console.log('[Manager in Public] Move-to-private button count (expect 0):', privateMoveBtnForManager);
  console.log('[Manager in Public] Can load public quote (expect true):', canLoad);
  console.log('[Manager in Public] Can edit/overwrite public quote (expect true):', canEditOverwrite);

  if (deleteBtnForManager !== 0 || privateMoveBtnForManager !== 0 || !canLoad || !canEditOverwrite) {
    console.error('❌ Manager permission verification failed!');
    process.exit(1);
  }
  console.log('✅ Public quote permissions verified: Admin-only delete, Manager edit/overwrite allowed!');
  await browser.close();
})();
