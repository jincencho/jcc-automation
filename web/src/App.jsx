import React, { useState } from 'react';
import Hero from './components/Hero';
import Reservation from './components/Reservation';
import AdminSchedule from './components/AdminSchedule';
import About from './components/About';
import WhySamsung from './components/WhySamsung';
import BenefitCalculator from './components/BenefitCalculator';
import { BRAND_LOGO_B64 } from './constants/brandAssets';
import './index.css';

function App() {
  const isStandaloneSurveyMode =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('mode') === 'survey';

  const [currentView, setCurrentView] = useState(isStandaloneSurveyMode ? 'calculator' : 'home'); // 'home', 'admin', 'reservation', 'about', 'why-samsung', 'calculator'
  const [calcAuthUser, setCalcAuthUser] = useState(() => {
    try {
      const raw = sessionStorage.getItem('jcc_calc_auth_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  // 계산기 로그인/로그아웃 상태 실시간 동기화 (일반 매니저 접속 시 상단 진센조 마크 숨김)
  React.useEffect(() => {
    const syncAuth = (e) => {
      if (e && 'detail' in e) {
        setCalcAuthUser(e.detail || null);
        return;
      }
      try {
        const raw = sessionStorage.getItem('jcc_calc_auth_user');
        setCalcAuthUser(raw ? JSON.parse(raw) : null);
      } catch {
        setCalcAuthUser(null);
      }
    };
    window.addEventListener('jcc-auth-user-changed', syncAuth);
    window.addEventListener('storage', syncAuth);
    return () => {
      window.removeEventListener('jcc-auth-user-changed', syncAuth);
      window.removeEventListener('storage', syncAuth);
    };
  }, []);

  const isNonAdminManagerInCalc =
    currentView === 'calculator' && Boolean(calcAuthUser) && calcAuthUser.level !== 'admin';

  // 페이지 진입 시 UTM 태그 캡처 및 페이지 이동 시 최상단으로 스크롤
  React.useEffect(() => {
    // UTM 태그 캡처
    const params = new URLSearchParams(window.location.search);
    const utmTags = {
      utm_source: params.get('utm_source'),
      utm_medium: params.get('utm_medium'),
      utm_campaign: params.get('utm_campaign'),
      utm_content: params.get('utm_content'),
      utm_term: params.get('utm_term'),
    };
    
    if (utmTags.utm_source) {
      sessionStorage.setItem('jcc_utm_tags', JSON.stringify(utmTags));
    }

    window.scrollTo(0, 0);
  }, [currentView]);

  if (isStandaloneSurveyMode) {
    return (
      <div className="app-container" style={{ minHeight: '100dvh', margin: 0, padding: 0, overflow: 'hidden' }}>
        <BenefitCalculator onBack={() => setCurrentView('home')} />
      </div>
    );
  }

  return (
    <div className="app-container">
      {/* Navigation Bar (Simple Mock) */}
      <nav className="site-nav" style={{ padding: '1.5rem 2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--glass-border)', background: 'var(--bg-color)', position: 'sticky', top: 0, zIndex: 100 }}>
        <div 
          onClick={() => setCurrentView('home')}
          className="navbar-logo-container"
          style={{ 
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            height: 'var(--nav-logo-height)'
          }}
        >
          {isNonAdminManagerInCalc ? (
            <span style={{ fontWeight: 900, fontSize: '1.05rem', color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
              삼성스토어 통합진주
            </span>
          ) : (
            <img 
              src={BRAND_LOGO_B64} 
              alt="JINCENCHO" 
              style={{ 
                height: '100%', 
                width: 'auto',
                objectFit: 'contain',
                filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.2))'
              }} 
            />
          )}
        </div>
        <div className="nav-links" style={{ display: 'flex', gap: 'clamp(0.5rem, 2.5vw, 1.5rem)', fontWeight: 600, color: 'var(--text-secondary)', fontSize: 'clamp(0.72rem, 2.4vw, 0.95rem)', whiteSpace: 'nowrap', flexWrap: 'nowrap' }}>
          <a href="#" onClick={(e) => { e.preventDefault(); setCurrentView('about'); }} style={{ color: currentView === 'about' || currentView === 'why-samsung' ? 'var(--text-primary)' : 'inherit', textDecoration: 'none' }}>더 알아보기</a>
          <a href="#" onClick={(e) => { e.preventDefault(); setCurrentView('reservation'); }} style={{ color: currentView === 'reservation' ? 'var(--text-primary)' : 'inherit', textDecoration: 'none' }}>상담 예약</a>
          <a href="#" onClick={(e) => { e.preventDefault(); setCurrentView('calculator'); }} style={{ color: currentView === 'calculator' ? 'var(--accent-gold-light)' : 'inherit', textDecoration: 'none' }}>혜택 계산기</a>
          <a href="#" onClick={(e) => { e.preventDefault(); setCurrentView('admin'); }} style={{ color: currentView === 'admin' ? 'var(--text-primary)' : 'inherit', textDecoration: 'none' }}>관리자</a>
        </div>
      </nav>

      <main>
        {currentView === 'home' && <Hero onNavigateToReservation={() => setCurrentView('reservation')} onNavigateToAbout={() => setCurrentView('about')} />}
        {currentView === 'about' && <About onNavigateToWhySamsung={() => setCurrentView('why-samsung')} onBack={() => setCurrentView('home')} />}
        {currentView === 'why-samsung' && <WhySamsung onBack={() => setCurrentView('about')} />}
        {currentView === 'reservation' && <Reservation onBack={() => setCurrentView('home')} />}
        {currentView === 'admin' && <AdminSchedule onBack={() => setCurrentView('home')} />}
        {currentView === 'calculator' && <BenefitCalculator onBack={() => setCurrentView('home')} />}
      </main>

      <footer className="site-footer" style={{ textAlign: 'center', padding: '3rem 2rem', color: 'var(--text-secondary)', borderTop: '1px solid var(--glass-border)', marginTop: '4rem' }}>
        <p>{isNonAdminManagerInCalc ? '© 2026 삼성스토어 통합진주. All rights reserved.' : '© 2026 JCC (JINJU CENTUM CHOJUNSEOK). All rights reserved.'}</p>
      </footer>
    </div>
  );
}

export default App;
