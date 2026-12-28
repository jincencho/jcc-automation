---
description: Permanent authentication, password separation, security, and deployment policy for jincenchoproject
---

# 인증·비밀번호 분리 및 배포 영구 정책

이 저장소에서 인증·관리자 모드·배포 관련 작업을 수행할 때는 아래 원칙을 반드시 준수한다.

## 1. 비밀번호 분리 원칙 (혼합·덮어쓰기 절대 금지)

| 구분 | 비밀번호 | 대상 파일 / 위치 | 상수 / 솔트 / 검증 기준 |
| --- | --- | --- | --- |
| 홈페이지 관리자 모드 | `1207` | `web/src/components/AdminSchedule.jsx` | `HOMEPAGE_ADMIN_SALT = 'JCC_SCHEDULE_ADMIN_SALT_2026::'`<br>`HOMEPAGE_ADMIN_PW_HASH = '05cd4fcb34e265ff90d11e63994b970aeb14545147dede907664515306d7fe5a'` |
| 혜택계산기 마스터 관리자 (`jcc`, `saeootang`, `admin`) | `1207` | `web/src/components/BenefitCalculator.jsx` & Supabase `__jcc_user_accounts_v1__` | `AUTH_PW_SALT = 'JCC_AUTH_SECURE_SALT_2026_V2'`<br>`jcc`: `sha256$6f62cf23874442b1a3b918c40d6e54e9c25d353b3a3956563382c75797bff12c`<br>`saeootang`: `sha256$006b2762a7a1ebee1241dcbea74ac965a919ec4894505244828e6ab162f8d9b0`<br>`admin`: `sha256$beb2c80da2b7bfd9aa93d984183377ff34ebf4ebb63bcf5608483da588c5b558` |
| POP 제작기 유료 AI 잠금해제 | `1207` | `web/api/pop-ai.js` & Vercel 환경변수 `POP_AI_ADMIN_PW` | 서버 환경변수 검증 (`https://jcc-band.vercel.app/api/pop-ai`) |
| **B2B 지점장(점장) 관리자 모드** | **`2017`** | `web/src/utils/b2bService.js`, `B2B_실적관리.html`, `web/src/components/B2BTracker.jsx` | **독립 솔트·해시 사용 (홈페이지와 절대 통합 금지)**<br>`B2B_MANAGER_SALT = 'JCC_B2B_MANAGER_SALT_2026::'`<br>`B2B_MANAGER_PW_HASH = '4c7fda6fd25f53f57e38c49a6071d2d50a171d85d7f0eb1da622ab8dd0b2286a'` |
| 혜택계산기 매니저 / 직원 계정 | **변경 금지** | `lv1`, `lv2`, Supabase `__jcc_user_accounts_v1__` 내 일반 직원 행 | **절대 수정·초기화·덮어쓰기 금지** |

## 2. 보안 및 입력 호환 원칙

- 프론트엔드 JS/HTML 코드에 평문 비밀번호(`'1207'`, `'2017'`)를 절대 하드코딩하지 않는다. 반드시 SHA-256 해시만 사용한다.
- 모든 비밀번호 `<input type="password">`에는 브라우저 자동완성 오작동을 막기 위해 `autoComplete="new-password"`를 적용한다.
- 비HTTPS / 인앱 WebView 환경을 대비해 `window.crypto.subtle` 미지원 시 동작하는 순수 JS SHA-256 폴백을 유지한다.
- 모바일·태블릿 전각 숫자(`０-９`) 입력 정규화를 유지한다.

## 3. 대표 운영 URL 및 빌드 가드 원칙

- **대표 운영 홈페이지 URL**: `https://jcc-band.vercel.app` (`jcc-band` Vercel 프로젝트, 로컬 `web/` 디렉터리 직접 배포)
- **주의**: `https://jincenchoproject.vercel.app`은 GitHub `main` 브랜치 자동 배포 프로젝트이며, 로컬 미커밋 파일(B2B 및 로컬 `AdminSchedule.jsx` 변경분)이 포함되지 않는다.
- `web/scripts/verify_auth_policy.cjs` 빌드 가드 및 `web/package.json`의 `"build": "node scripts/verify_auth_policy.cjs && vite build"` 구성을 제거하거나 우회하지 않는다.
- `web/src/components/AdminSchedule.jsx`는 로컬 전용 B2B 모듈을 참조하므로 Git 커밋에 임의로 스테이징하지 않는다.
