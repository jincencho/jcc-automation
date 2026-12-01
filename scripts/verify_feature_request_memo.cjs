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
      // 미리 테스트용 미확인 요청 1건 로컬 주입 (클라우드 차단 상태)
      localStorage.setItem('jcc_feature_requests_v1', JSON.stringify([
        {
          id: 'freq_demo_1',
          category: '기능 추가',
          memo: '견적서 출력 시 설치 희망일 메모칸도 같이 들어갔으면 좋겠습니다!',
          authorId: 'manager_kim',
          authorName: '김영수',
          createdAt: '2026-12-01 22:40',
          createdAtIso: '2026-12-01T13:40:00.000Z',
          isRead: false
        }
      ]));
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

  const reqBtn = page.locator('button:has-text("기능개선요구")').first();
  const alertBanner = page.locator('text=새 기능개선요구 메모 1건이 도착했습니다!').first();

  console.log('[기능개선요구] button visible:', await reqBtn.isVisible());
  console.log('Admin notification memo banner visible:', await alertBanner.isVisible());

  // 상단 알림 배너 + 초기화/기능개선요구 버튼 영역 캡처
  await page.screenshot({
    path: path.resolve(artifactDir, 'screenshot_feature_request_admin_alert.png'),
    clip: { x: 0, y: 0, width: 1440, height: 520 }
  });

  // 모달 열기
  await reqBtn.click();
  await page.waitForTimeout(500);

  const modal = page.locator('[role="dialog"] .calc-modal-dialog').first();
  console.log('Feature request modal visible:', await modal.isVisible());
  await modal.screenshot({
    path: path.resolve(artifactDir, 'screenshot_feature_request_modal.png')
  });

  if (!(await reqBtn.isVisible()) || !(await alertBanner.isVisible()) || !(await modal.isVisible())) {
    console.error('❌ Verification failed!');
    process.exit(1);
  }

  console.log('✅ Feature request button, admin alert banner, and modal verified!');
  await browser.close();
})();
