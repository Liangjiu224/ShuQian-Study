import React, { useEffect, useRef, useState } from 'react';
import { getActiveThemePreset, normalizeAppearance } from '../core/theme/themes';
import { AppearanceSettings } from '../core/types';

interface BackgroundPatternProps {
  appearance: AppearanceSettings;
}

function renderAmbientFx(themeId: string): React.ReactNode {
  switch (themeId) {
    case 'journal':
      return (
        <>
          <div className="wl-fx-sunbeam is-warm" style={{ right: '11%', width: 120, animationDelay: '0s' }} />
          <svg className="wl-fx-leaf" style={{ left: '5%', top: '4%', animationDelay: '0s', width: 28, height: 28 }} viewBox="0 0 32 32">
            <path d="M16 28 L16 18 C7 17,4 9,10 5 C13 8,15 11,16 13 C17 11,19 8,22 5 C28 9,25 17,16 18 Z" fill="rgba(224,180,96,0.68)" stroke="#9B7242" strokeWidth="1.35" />
          </svg>
          <svg className="wl-fx-leaf" style={{ left: '16%', top: '12%', animationDelay: '5.6s', width: 21, height: 21 }} viewBox="0 0 32 32">
            <path d="M16 28 L16 18 C7 17,4 9,10 5 C13 8,15 11,16 13 C17 11,19 8,22 5 C28 9,25 17,16 18 Z" fill="rgba(218,170,88,0.58)" stroke="#9B7242" strokeWidth="1.3" />
          </svg>
          <svg className="wl-fx-leaf" style={{ left: '78%', top: '3%', animationDelay: '2.4s', width: 25, height: 25 }} viewBox="0 0 32 32">
            <path d="M16 28 L16 18 C7 17,4 9,10 5 C13 8,15 11,16 13 C17 11,19 8,22 5 C28 9,25 17,16 18 Z" fill="rgba(226,184,104,0.62)" stroke="#9B7242" strokeWidth="1.3" />
          </svg>
          <svg className="wl-fx-leaf" style={{ left: '89%', top: '18%', animationDelay: '7.8s', width: 22, height: 22 }} viewBox="0 0 32 32">
            <path d="M16 28 L16 18 C7 17,4 9,10 5 C13 8,15 11,16 13 C17 11,19 8,22 5 C28 9,25 17,16 18 Z" fill="rgba(210,158,92,0.55)" stroke="#9B7242" strokeWidth="1.25" />
          </svg>
          <svg className="wl-fx-leaf" style={{ left: '93%', top: '36%', animationDelay: '4.1s', width: 18, height: 18 }} viewBox="0 0 32 32">
            <path d="M16 28 L16 18 C7 17,4 9,10 5 C13 8,15 11,16 13 C17 11,19 8,22 5 C28 9,25 17,16 18 Z" fill="rgba(222,180,100,0.52)" stroke="#9B7242" strokeWidth="1.2" />
          </svg>
          <div className="wl-fx-mote" style={{ left: '10%', bottom: '28%', width: 7, height: 7, animationDelay: '0.8s' }} />
          <div className="wl-fx-mote" style={{ right: '14%', bottom: '34%', width: 8, height: 8, animationDelay: '3.2s' }} />
          <div className="wl-fx-mote" style={{ right: '22%', top: '26%', width: 6, height: 6, animationDelay: '5.5s' }} />
        </>
      );
    case 'saltblue':
      return (
        <>
          <div className="wl-fx-cloud-puff" style={{ left: '3%', top: '12%', width: 112, height: 30, animationDelay: '0s' }} />
          <div className="wl-fx-cloud-puff" style={{ left: '14%', top: '24%', width: 84, height: 22, animationDelay: '4.6s' }} />
          <div className="wl-fx-cloud-puff" style={{ right: '5%', top: '16%', width: 124, height: 32, animationDelay: '2.4s' }} />
          <div className="wl-fx-cloud-puff" style={{ right: '16%', top: '28%', width: 90, height: 24, animationDelay: '6.8s' }} />
          <svg className="wl-fx-plane" style={{ right: '11%', top: '14%', width: 32, height: 32, animationDelay: '0.4s' }} viewBox="0 0 36 36">
            <path d="M3 18 L33 6 L22 30 L17 20 Z M17 20 L33 6" fill="rgba(255,255,255,0.86)" stroke="#4E7FA9" strokeWidth="1.55" strokeLinejoin="round" />
          </svg>
          <svg className="wl-fx-plane" style={{ left: '8%', bottom: '24%', width: 24, height: 24, animationDelay: '5.2s' }} viewBox="0 0 36 36">
            <path d="M3 18 L33 6 L22 30 L17 20 Z M17 20 L33 6" fill="rgba(255,255,255,0.78)" stroke="#5E8BB5" strokeWidth="1.5" strokeLinejoin="round" />
          </svg>
        </>
      );
    case 'nature':
      return (
        <>
          <div className="wl-fx-sunbeam" style={{ right: '10%', width: 118, animationDelay: '0s' }} />
          <div className="wl-fx-sunbeam" style={{ right: '21%', width: 82, animationDelay: '2.8s' }} />
          <div className="wl-fx-sunbeam" style={{ left: '6%', width: 76, animationDelay: '5.4s' }} />
          <svg className="wl-fx-leaf" style={{ left: '84%', top: '8%', animationDelay: '0.8s', width: 24, height: 24 }} viewBox="0 0 32 32">
            <path d="M6 24 C10 10, 22 6, 26 8 C24 20, 14 26, 6 24 Z" fill="rgba(116,174,132,0.56)" stroke="#4F825C" strokeWidth="1.35" />
          </svg>
          <svg className="wl-fx-leaf" style={{ left: '91%', top: '22%', animationDelay: '4.6s', width: 20, height: 20 }} viewBox="0 0 32 32">
            <path d="M6 24 C10 10, 22 6, 26 8 C24 20, 14 26, 6 24 Z" fill="rgba(124,180,138,0.52)" stroke="#4F825C" strokeWidth="1.3" />
          </svg>
          <svg className="wl-fx-leaf" style={{ left: '7%', top: '10%', animationDelay: '2.2s', width: 22, height: 22 }} viewBox="0 0 32 32">
            <path d="M6 24 C10 10, 22 6, 26 8 C24 20, 14 26, 6 24 Z" fill="rgba(116,174,132,0.52)" stroke="#4F825C" strokeWidth="1.3" />
          </svg>
          <svg className="wl-fx-leaf" style={{ left: '15%', top: '26%', animationDelay: '7.4s', width: 18, height: 18 }} viewBox="0 0 32 32">
            <path d="M6 24 C10 10, 22 6, 26 8 C24 20, 14 26, 6 24 Z" fill="rgba(130,186,142,0.48)" stroke="#4F825C" strokeWidth="1.25" />
          </svg>
          <div className="wl-fx-mote" style={{ right: '16%', top: '34%', width: 7, height: 7, animationDelay: '1.4s' }} />
          <div className="wl-fx-mote" style={{ left: '11%', bottom: '28%', width: 8, height: 8, animationDelay: '4.1s' }} />
        </>
      );
    case 'prince-day':
      return (
        <>
          <div className="wl-fx-lamp-glow is-prince-day" />
          <div className="wl-fx-shooter is-day" style={{ left: '7%', top: '12%', animationDelay: '1.2s' }} />
          <div className="wl-fx-shooter is-day" style={{ right: '22%', top: '8%', animationDelay: '5.1s' }} />
          <svg className="wl-fx-star" style={{ left: '6%', top: '11%', animationDelay: '0.2s', width: 17, height: 17 }} viewBox="0 0 24 24">
            <path d="M12 2 L14 10 L22 12 L14 14 L12 22 L10 14 L2 12 L10 10 Z" fill="#DDA046" />
          </svg>
          <svg className="wl-fx-star" style={{ right: '10%', top: '13%', animationDelay: '1.4s', width: 16, height: 16 }} viewBox="0 0 24 24">
            <path d="M12 2 L14 10 L22 12 L14 14 L12 22 L10 14 L2 12 L10 10 Z" fill="#E8B85C" />
          </svg>
          <svg className="wl-fx-star" style={{ left: '5%', bottom: '20%', animationDelay: '2.3s', width: 14, height: 14 }} viewBox="0 0 24 24">
            <path d="M12 2 L14 10 L22 12 L14 14 L12 22 L10 14 L2 12 L10 10 Z" fill="#7BA5C9" />
          </svg>
          <svg className="wl-fx-star" style={{ right: '6%', top: '32%', animationDelay: '3.0s', width: 13, height: 13 }} viewBox="0 0 24 24">
            <path d="M12 2 L14 10 L22 12 L14 14 L12 22 L10 14 L2 12 L10 10 Z" fill="#DDA046" />
          </svg>
          <svg className="wl-fx-star" style={{ left: '14%', top: '26%', animationDelay: '0.9s', width: 11, height: 11 }} viewBox="0 0 24 24">
            <path d="M12 2 L14 10 L22 12 L14 14 L12 22 L10 14 L2 12 L10 10 Z" fill="#E6B254" />
          </svg>
          <div className="wl-fx-mote" style={{ right: '14%', bottom: '26%', width: 8, height: 8, animationDelay: '2.1s' }} />
        </>
      );
    case 'cosmos':
      return (
        <>
          <div className="wl-fx-shooter" style={{ left: '5%', top: '16%', animationDelay: '0.8s' }} />
          <div className="wl-fx-shooter" style={{ right: '24%', top: '9%', animationDelay: '4.6s' }} />
          <svg className="wl-fx-star" style={{ left: '6%', top: '11%', animationDelay: '0s', width: 15, height: 15 }} viewBox="0 0 24 24">
            <path d="M12 2 L14 10 L22 12 L14 14 L12 22 L10 14 L2 12 L10 10 Z" fill="#F6E2AC" />
          </svg>
          <svg className="wl-fx-star" style={{ right: '7%', top: '19%', animationDelay: '1.1s', width: 16, height: 16 }} viewBox="0 0 24 24">
            <path d="M12 2 L14 10 L22 12 L14 14 L12 22 L10 14 L2 12 L10 10 Z" fill="#F6E2AC" />
          </svg>
          <svg className="wl-fx-star" style={{ right: '12%', bottom: '22%', animationDelay: '2.1s', width: 14, height: 14 }} viewBox="0 0 24 24">
            <path d="M12 2 L14 10 L22 12 L14 14 L12 22 L10 14 L2 12 L10 10 Z" fill="#BED8FC" />
          </svg>
          <svg className="wl-fx-star" style={{ left: '10%', bottom: '18%', animationDelay: '2.9s', width: 12, height: 12 }} viewBox="0 0 24 24">
            <path d="M12 2 L14 10 L22 12 L14 14 L12 22 L10 14 L2 12 L10 10 Z" fill="#F6E2AC" />
          </svg>
          <svg className="wl-fx-star" style={{ left: '15%', top: '34%', animationDelay: '1.7s', width: 11, height: 11 }} viewBox="0 0 24 24">
            <path d="M12 2 L14 10 L22 12 L14 14 L12 22 L10 14 L2 12 L10 10 Z" fill="#BED8FC" />
          </svg>
          <svg className="wl-fx-star" style={{ right: '4%', bottom: '42%', animationDelay: '0.6s', width: 12, height: 12 }} viewBox="0 0 24 24">
            <path d="M12 2 L14 10 L22 12 L14 14 L12 22 L10 14 L2 12 L10 10 Z" fill="#F6E2AC" />
          </svg>
        </>
      );
    case 'whale':
      return (
        <>
          <div className="wl-fx-sunbeam is-sea" style={{ right: '14%', width: 124, animationDelay: '0s' }} />
          <div className="wl-fx-sunbeam is-sea" style={{ left: '8%', width: 92, animationDelay: '3.6s' }} />
          <div className="wl-fx-bubble" style={{ left: '4%', bottom: '8%', width: 18, height: 18, animationDelay: '0s' }} />
          <div className="wl-fx-bubble" style={{ left: '8%', bottom: '14%', width: 11, height: 11, animationDelay: '2.6s' }} />
          <div className="wl-fx-bubble" style={{ left: '14%', bottom: '20%', width: 14, height: 14, animationDelay: '5.1s' }} />
          <div className="wl-fx-bubble" style={{ right: '5%', bottom: '10%', width: 20, height: 20, animationDelay: '1.2s' }} />
          <div className="wl-fx-bubble" style={{ right: '10%', bottom: '18%', width: 13, height: 13, animationDelay: '3.8s' }} />
          <div className="wl-fx-bubble" style={{ right: '16%', bottom: '12%', width: 9, height: 9, animationDelay: '6.4s' }} />
          <div className="wl-fx-bubble" style={{ right: '3%', bottom: '30%', width: 12, height: 12, animationDelay: '4.5s' }} />
          <div className="wl-fx-bubble" style={{ left: '6%', bottom: '38%', width: 9, height: 9, animationDelay: '7.2s' }} />
        </>
      );
    case 'prince-night':
      return (
        <>
          <div className="wl-fx-lamp-glow is-prince-night" />
          <div className="wl-fx-shooter" style={{ left: '8%', top: '14%', animationDelay: '1.0s' }} />
          <div className="wl-fx-shooter" style={{ right: '20%', top: '10%', animationDelay: '4.8s' }} />
          <svg className="wl-fx-star" style={{ left: '5%', top: '12%', animationDelay: '0.2s', width: 16, height: 16 }} viewBox="0 0 24 24">
            <path d="M12 2 L14 10 L22 12 L14 14 L12 22 L10 14 L2 12 L10 10 Z" fill="#F8E09C" />
          </svg>
          <svg className="wl-fx-star" style={{ right: '8%', top: '16%', animationDelay: '1.4s', width: 17, height: 17 }} viewBox="0 0 24 24">
            <path d="M12 2 L14 10 L22 12 L14 14 L12 22 L10 14 L2 12 L10 10 Z" fill="#F8E09C" />
          </svg>
          <svg className="wl-fx-star" style={{ left: '9%', bottom: '24%', animationDelay: '2.3s', width: 13, height: 13 }} viewBox="0 0 24 24">
            <path d="M12 2 L14 10 L22 12 L14 14 L12 22 L10 14 L2 12 L10 10 Z" fill="#A6C8F4" />
          </svg>
          <svg className="wl-fx-star" style={{ right: '13%', bottom: '18%', animationDelay: '3.0s', width: 14, height: 14 }} viewBox="0 0 24 24">
            <path d="M12 2 L14 10 L22 12 L14 14 L12 22 L10 14 L2 12 L10 10 Z" fill="#F8E09C" />
          </svg>
          <svg className="wl-fx-star" style={{ left: '15%', top: '30%', animationDelay: '1.9s', width: 11, height: 11 }} viewBox="0 0 24 24">
            <path d="M12 2 L14 10 L22 12 L14 14 L12 22 L10 14 L2 12 L10 10 Z" fill="#F8E09C" />
          </svg>
          <svg className="wl-fx-star" style={{ right: '5%', top: '42%', animationDelay: '0.8s', width: 12, height: 12 }} viewBox="0 0 24 24">
            <path d="M12 2 L14 10 L22 12 L14 14 L12 22 L10 14 L2 12 L10 10 Z" fill="#A6C8F4" />
          </svg>
        </>
      );
    case 'meadow':
      return (
        <>
          <div className="wl-fx-shooter" style={{ left: '10%', top: '12%', animationDelay: '2.1s' }} />
          <svg className="wl-fx-star" style={{ left: '7%', top: '10%', animationDelay: '0.3s', width: 14, height: 14 }} viewBox="0 0 24 24">
            <path d="M12 2 L14 10 L22 12 L14 14 L12 22 L10 14 L2 12 L10 10 Z" fill="#F6E6B6" />
          </svg>
          <svg className="wl-fx-star" style={{ right: '11%', top: '13%', animationDelay: '1.6s', width: 15, height: 15 }} viewBox="0 0 24 24">
            <path d="M12 2 L14 10 L22 12 L14 14 L12 22 L10 14 L2 12 L10 10 Z" fill="#E0F0FA" />
          </svg>
          <svg className="wl-fx-star" style={{ left: '16%', top: '18%', animationDelay: '2.8s', width: 12, height: 12 }} viewBox="0 0 24 24">
            <path d="M12 2 L14 10 L22 12 L14 14 L12 22 L10 14 L2 12 L10 10 Z" fill="#F6E6B6" />
          </svg>
          <div className="wl-fx-firefly" style={{ left: '5%', bottom: '16%', animationDelay: '0s', width: 12, height: 12 }} />
          <div className="wl-fx-firefly" style={{ left: '11%', bottom: '30%', animationDelay: '1.8s', width: 9, height: 9 }} />
          <div className="wl-fx-firefly" style={{ left: '18%', bottom: '12%', animationDelay: '3.6s', width: 11, height: 11 }} />
          <div className="wl-fx-firefly" style={{ left: '24%', bottom: '24%', animationDelay: '5.1s', width: 8, height: 8 }} />
          <div className="wl-fx-firefly" style={{ right: '6%', bottom: '18%', animationDelay: '0.9s', width: 13, height: 13 }} />
          <div className="wl-fx-firefly" style={{ right: '13%', bottom: '34%', animationDelay: '2.9s', width: 10, height: 10 }} />
          <div className="wl-fx-firefly" style={{ right: '19%', bottom: '12%', animationDelay: '4.4s', width: 9, height: 9 }} />
          <div className="wl-fx-firefly" style={{ right: '8%', bottom: '44%', animationDelay: '6.0s', width: 8, height: 8 }} />
          <div className="wl-fx-firefly" style={{ left: '8%', bottom: '46%', animationDelay: '4.2s', width: 9, height: 9 }} />
        </>
      );
    default:
      return null;
  }
}

/**
 * Renders ShuQian's background layer + smooth dual-layer theme cross-fade + subtle ambient motion:
 * 1. Smoothly cross-fades between previous and active wallpapers/themes (pure opacity, zero text blur)
 * 2. Supports 4 Day + 4 Night built-in line-art illustrations and user custom wallpapers
 * 3. Lightweight perimeter ambient effects (toggleable in Settings)
 */
export const BackgroundPattern: React.FC<BackgroundPatternProps> = ({ appearance }) => {
  const effective = normalizeAppearance(appearance);
  const preset = getActiveThemePreset(effective.themeId);
  const customImage = (effective.customBgDataUrl || '').trim();
  const [isPortraitMobile, setIsPortraitMobile] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(max-width: 900px) and (orientation: portrait)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 900px) and (orientation: portrait)');
    const sync = () => setIsPortraitMobile(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  const activeImage =
    effective.themeId === 'custom'
      ? customImage
      : ((isPortraitMobile ? preset?.mobileBgImage : undefined) || preset?.bgImage || '');
  const showFx = effective.ambientMotion !== false;

  const [displayImage, setDisplayImage] = useState(activeImage);
  const [prevImage, setPrevImage] = useState('');
  const [fadeNonce, setFadeNonce] = useState(0);
  const lastImageRef = useRef(activeImage);

  useEffect(() => {
    if (activeImage === lastImageRef.current) return;
    const outgoing = lastImageRef.current;
    lastImageRef.current = activeImage;
    setPrevImage(outgoing);
    setDisplayImage(activeImage);
    setFadeNonce((n) => n + 1);

    const timer = window.setTimeout(() => {
      setPrevImage('');
    }, 680);
    return () => window.clearTimeout(timer);
  }, [activeImage]);

  return (
    <div className="wl-bg-layer" aria-hidden="true">
      {!displayImage && <div className="wl-bg-dot-grid" />}
      {prevImage && (
        <div
          key={`prev-${fadeNonce}`}
          className="wl-bg-photo wl-bg-photo-out"
          style={{ backgroundImage: `url("${prevImage}")` }}
        />
      )}
      {displayImage && (
        <div
          key={`curr-${fadeNonce}`}
          className={`wl-bg-photo ${fadeNonce > 0 && prevImage !== displayImage ? 'wl-bg-photo-in' : ''}`}
          style={{ backgroundImage: `url("${displayImage}")` }}
        />
      )}
      {(displayImage || prevImage) && <div className="wl-bg-veil" />}
      {showFx && (
        <div key={`fx-${effective.themeId}`} className="wl-ambient-fx">
          {renderAmbientFx(effective.themeId)}
        </div>
      )}
    </div>
  );
};
