import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { RELEASE_NOTES, LATEST_RELEASE } from '../constants/releaseNotes';

const TAG_STYLE_MAP = {
  'POP 엔진': { bg: 'rgba(56, 189, 248, 0.18)', border: 'rgba(56, 189, 248, 0.45)', color: '#7dd3fc' },
  'VIP 쇼룸': { bg: 'rgba(212, 175, 55, 0.18)', border: 'rgba(212, 175, 55, 0.48)', color: '#fde68a' },
  '스마트 정렬': { bg: 'rgba(16, 185, 129, 0.18)', border: 'rgba(16, 185, 129, 0.45)', color: '#6ee7b7' },
  '업데이트 안내': { bg: 'rgba(167, 139, 250, 0.2)', border: 'rgba(167, 139, 250, 0.48)', color: '#ddd6fe' },
  'POP 5품목': { bg: 'rgba(59, 130, 246, 0.18)', border: 'rgba(59, 130, 246, 0.45)', color: '#93c5fd' },
  '구성 판별': { bg: 'rgba(251, 191, 36, 0.18)', border: 'rgba(251, 191, 36, 0.45)', color: '#fde68a' },
  '안전성': { bg: 'rgba(248, 113, 113, 0.18)', border: 'rgba(248, 113, 113, 0.42)', color: '#fca5a5' },
  '편의성': { bg: 'rgba(45, 212, 191, 0.18)', border: 'rgba(45, 212, 191, 0.45)', color: '#5eead4' }
};

function getTagStyle(tag) {
  return (
    TAG_STYLE_MAP[tag] || {
      bg: 'rgba(148, 163, 184, 0.18)',
      border: 'rgba(148, 163, 184, 0.4)',
      color: '#e2e8f0'
    }
  );
}

export default function UpdateNotesModal({ isOpen, onClose, activeVersion, isAutoNotice = false }) {
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) setShowHistory(false);
  }, [isOpen]);

  if (!isOpen || typeof document === 'undefined') return null;

  const olderReleases = RELEASE_NOTES.slice(1);
  const displayVersion = activeVersion || LATEST_RELEASE.date;

  const modalContent = (
    <div
      className="no-print"
      role="dialog"
      aria-modal="true"
      aria-label={isAutoNotice ? '새 기능 업데이트 안내' : '최근 업데이트 내역'}
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10050,
        background: 'rgba(6, 10, 24, 0.68)',
        backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
        fontFamily: "'Noto Sans KR', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif"
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '500px',
          maxHeight: '86vh',
          display: 'flex',
          flexDirection: 'column',
          borderRadius: '16px',
          background: 'linear-gradient(160deg, #0f172a 0%, #172554 58%, #0b1120 100%)',
          border: '1px solid rgba(212, 175, 55, 0.5)',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255,255,255,0.06) inset',
          color: '#f8fafc',
          overflow: 'hidden'
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '16px 18px 14px',
            borderBottom: '1px solid rgba(212, 175, 55, 0.28)',
            background: 'rgba(11, 17, 32, 0.55)',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '12px'
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '1.05rem', fontWeight: 900, color: '#fde68a', letterSpacing: '-0.02em' }}>
                ✨ {isAutoNotice ? '새 기능 업데이트 안내' : '최근 업데이트 내역'}
              </span>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  color: '#7dd3fc',
                  background: 'rgba(56, 189, 248, 0.16)',
                  border: '1px solid rgba(56, 189, 248, 0.42)',
                  padding: '2px 7px',
                  borderRadius: '999px'
                }}
              >
                v{displayVersion}
              </span>
            </div>
            <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '4px', fontWeight: 600 }}>
              적용일: {LATEST_RELEASE.date}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            style={{
              width: '30px',
              height: '30px',
              borderRadius: '8px',
              border: '1px solid rgba(148, 163, 184, 0.35)',
              background: 'rgba(255, 255, 255, 0.06)',
              color: '#e2e8f0',
              fontSize: '0.95rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flex: '0 0 auto'
            }}
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '16px 18px', overflowY: 'auto', flex: '1 1 auto' }}>
          <div
            style={{
              padding: '13px 14px',
              borderRadius: '12px',
              background: 'rgba(255, 255, 255, 0.05)',
              border: '1px solid rgba(212, 175, 55, 0.32)'
            }}
          >
            <div style={{ fontSize: '0.94rem', fontWeight: 800, color: '#ffffff', marginBottom: '10px', lineHeight: 1.4 }}>
              {LATEST_RELEASE.title}
            </div>
            <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {LATEST_RELEASE.highlights.map((item, idx) => {
                const ts = getTagStyle(item.tag);
                return (
                  <li
                    key={idx}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '8px',
                      fontSize: '0.84rem',
                      lineHeight: 1.5,
                      color: '#e2e8f0'
                    }}
                  >
                    <span
                      style={{
                        flex: '0 0 auto',
                        marginTop: '2px',
                        padding: '1px 6px',
                        borderRadius: '5px',
                        fontSize: '0.69rem',
                        fontWeight: 800,
                        background: ts.bg,
                        border: `1px solid ${ts.border}`,
                        color: ts.color,
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {item.tag}
                    </span>
                    <span style={{ minWidth: 0 }}>{item.text}</span>
                  </li>
                );
              })}
            </ul>
          </div>

          {olderReleases.length > 0 && (
            <div style={{ marginTop: '12px' }}>
              <button
                type="button"
                onClick={() => setShowHistory((v) => !v)}
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: '1px solid rgba(148, 163, 184, 0.25)',
                  background: 'rgba(255, 255, 255, 0.04)',
                  color: '#cbd5e1',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between'
                }}
              >
                <span>📜 이전 업데이트 내역 보기 ({olderReleases.length}건)</span>
                <span>{showHistory ? '▲' : '▼'}</span>
              </button>

              {showHistory && (
                <div style={{ marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {olderReleases.map((rel) => (
                    <div
                      key={rel.id}
                      style={{
                        padding: '10px 12px',
                        borderRadius: '10px',
                        background: 'rgba(15, 23, 42, 0.6)',
                        border: '1px solid rgba(148, 163, 184, 0.2)'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                        <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#f1f5f9' }}>{rel.title}</span>
                        <span style={{ fontSize: '0.7rem', color: '#94a3b8', whiteSpace: 'nowrap' }}>{rel.date}</span>
                      </div>
                      <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '5px' }}>
                        {rel.highlights.map((item, idx) => {
                          const ts = getTagStyle(item.tag);
                          return (
                            <li
                              key={idx}
                              style={{
                                display: 'flex',
                                alignItems: 'flex-start',
                                gap: '6px',
                                fontSize: '0.77rem',
                                lineHeight: 1.45,
                                color: '#cbd5e1'
                              }}
                            >
                              <span
                                style={{
                                  flex: '0 0 auto',
                                  marginTop: '1px',
                                  padding: '0 5px',
                                  borderRadius: '4px',
                                  fontSize: '0.66rem',
                                  fontWeight: 800,
                                  background: ts.bg,
                                  border: `1px solid ${ts.border}`,
                                  color: ts.color,
                                  whiteSpace: 'nowrap'
                                }}
                              >
                                {item.tag}
                              </span>
                              <span style={{ minWidth: 0 }}>{item.text}</span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '12px 18px 14px',
            borderTop: '1px solid rgba(148, 163, 184, 0.2)',
            background: 'rgba(11, 17, 32, 0.45)',
            display: 'flex',
            justifyContent: 'flex-end'
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              height: '38px',
              padding: '0 22px',
              borderRadius: '9px',
              border: '1px solid rgba(251, 191, 36, 0.6)',
              background: 'linear-gradient(135deg, #d97706 0%, #b45309 100%)',
              color: '#ffffff',
              fontSize: '0.86rem',
              fontWeight: 800,
              cursor: 'pointer',
              boxShadow: '0 4px 14px rgba(217, 119, 6, 0.35)'
            }}
          >
            {isAutoNotice ? '확인 (다시 보지 않기)' : '확인'}
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
