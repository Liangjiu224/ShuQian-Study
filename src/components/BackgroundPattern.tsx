import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  advanceDualWallpaperSlots,
  commitDualWallpaperSlot,
  createInitialDualWallpaperState,
  DualWallpaperSlotState,
  getActiveThemePreset,
  isPortraitMobileViewport,
  normalizeAppearance,
  preloadAndDecodeWallpaper,
  registerWallpaperUnderlayPreparer,
  sanitizeCustomBgDataUrl,
} from '../core/theme/themes';
import { AppearanceSettings, ThemePresetId } from '../core/types';

interface BackgroundPatternProps {
  appearance: AppearanceSettings;
  readingMode?: boolean;
}

/**
 * Theme-tailored living vector scenes (GPU-composited SVG skeleton animations).
 * Layered gracefully along screen margins & depth planes so they enrich every theme
 * without competing with reading text; completely unmounted when user selects Static mode.
 */
function renderLivingScene(themeId: string): React.ReactNode {
  switch (themeId) {
    case 'journal':
      return (
        <div className="wl-live-scene is-journal">
          {/* Top-left articulated ginkgo bough swaying in a gentle breeze */}
          <svg
            className="wl-live-bough is-ginkgo-tl"
            viewBox="0 0 320 260"
            fill="none"
          >
            <g className="wl-sway-stem" style={{ transformOrigin: '8px 18px' }}>
              <path
                d="M-8 14 C 52 30, 118 54, 186 108 C 216 132, 244 150, 272 158"
                stroke="#8E683E"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeOpacity="0.62"
              />
              <path
                d="M96 48 C 122 34, 152 24, 188 26"
                stroke="#8E683E"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeOpacity="0.52"
              />
              <path
                d="M144 76 C 132 108, 126 136, 134 166"
                stroke="#8E683E"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeOpacity="0.48"
              />
              {/* Leaf cluster 1 */}
              <g className="wl-sway-leaf-a" style={{ transformOrigin: '94px 48px' }}>
                <path
                  d="M94 48 L72 64 C52 54, 48 30, 68 22 C74 30, 78 36, 82 40 C86 32, 92 26, 102 22 C116 32, 110 54, 94 48 Z"
                  fill="rgba(229, 187, 104, 0.56)"
                  stroke="#9C7343"
                  strokeWidth="1.25"
                />
              </g>
              {/* Leaf cluster 2 */}
              <g className="wl-sway-leaf-b" style={{ transformOrigin: '186px 26px' }}>
                <path
                  d="M186 26 L204 18 C222 10, 242 22, 234 40 C224 40, 216 38, 212 36 C216 42, 222 48, 222 56 C206 60, 188 46, 186 26 Z"
                  fill="rgba(218, 174, 88, 0.52)"
                  stroke="#9C7343"
                  strokeWidth="1.2"
                />
              </g>
              {/* Leaf cluster 3 */}
              <g className="wl-sway-leaf-c" style={{ transformOrigin: '134px 162px' }}>
                <path
                  d="M134 162 L134 176 C112 178, 102 198, 116 212 C124 204, 129 198, 134 192 C139 198, 144 204, 152 212 C166 198, 156 178, 134 176 Z"
                  fill="rgba(232, 194, 114, 0.50)"
                  stroke="#9C7343"
                  strokeWidth="1.2"
                />
              </g>
              {/* Tip ginkgo fan */}
              <g className="wl-sway-leaf-b" style={{ transformOrigin: '266px 156px' }}>
                <path
                  d="M266 156 L278 160 C296 146, 314 158, 308 176 C298 176, 290 174, 285 172 C290 178, 296 184, 296 194 C278 198, 264 180, 266 156 Z"
                  fill="rgba(222, 178, 94, 0.54)"
                  stroke="#9C7343"
                  strokeWidth="1.2"
                />
              </g>
            </g>
          </svg>

          {/* Bottom-right ginkgo sprig swaying gently */}
          <svg
            className="wl-live-bough is-ginkgo-br"
            viewBox="0 0 280 240"
            fill="none"
          >
            <g className="wl-sway-stem-slow" style={{ transformOrigin: '272px 230px' }}>
              <path
                d="M286 244 C 236 206, 186 176, 128 134 C 98 112, 74 96, 48 88"
                stroke="#8E683E"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeOpacity="0.54"
              />
              <path
                d="M178 170 C 194 134, 206 106, 202 74"
                stroke="#8E683E"
                strokeWidth="1.45"
                strokeLinecap="round"
                strokeOpacity="0.46"
              />
              <g className="wl-sway-leaf-a" style={{ transformOrigin: '202px 76px' }}>
                <path
                  d="M202 76 L202 64 C182 62, 174 42, 188 30 C194 38, 198 44, 202 48 C206 44, 210 38, 216 30 C230 42, 222 62, 202 64 Z"
                  fill="rgba(226, 184, 102, 0.50)"
                  stroke="#9C7343"
                  strokeWidth="1.2"
                />
              </g>
              <g className="wl-sway-leaf-c" style={{ transformOrigin: '52px 88px' }}>
                <path
                  d="M52 88 L40 84 C24 96, 8 82, 16 64 C26 66, 33 68, 38 71 C33 64, 28 58, 30 48 C46 46, 58 64, 52 88 Z"
                  fill="rgba(218, 170, 88, 0.48)"
                  stroke="#9C7343"
                  strokeWidth="1.2"
                />
              </g>
            </g>
          </svg>
        </div>
      );

    case 'whale':
      return (
        <div className="wl-live-scene is-whale">
          {/* Primary deep-sea articulated blue whale with fluid S-curve body & tail undulation */}
          <div className="wl-whale-glider is-main">
            <svg className="wl-whale-svg" viewBox="0 0 460 190" fill="none">
              <defs>
                <linearGradient id="wlWhaleGrad" x1="0" y1="0" x2="1" y2="0.4">
                  <stop offset="0%" stopColor="#66B2D8" stopOpacity="0.44" />
                  <stop offset="55%" stopColor="#3B7FA8" stopOpacity="0.34" />
                  <stop offset="100%" stopColor="#8BD2F2" stopOpacity="0.46" />
                </linearGradient>
                <linearGradient id="wlWhaleBelly" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#B8E6FA" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="#4A8EB8" stopOpacity="0.06" />
                </linearGradient>
              </defs>
              <g className="wl-whale-torso" style={{ transformOrigin: '245px 96px' }}>
                {/* Articulated tail peduncle + nested fluke fin */}
                <g className="wl-whale-tail" style={{ transformOrigin: '176px 98px' }}>
                  <path
                    d="M192 84 C 154 88, 118 94, 84 100 C 118 112, 154 114, 192 114 Z"
                    fill="url(#wlWhaleGrad)"
                    stroke="#8FD6F5"
                    strokeOpacity="0.45"
                    strokeWidth="1.2"
                  />
                  <g className="wl-whale-fluke" style={{ transformOrigin: '86px 100px' }}>
                    <path
                      d="M92 98 C 68 82, 42 58, 18 52 C 30 74, 42 88, 56 100 C 42 112, 30 126, 22 146 C 46 138, 70 116, 92 104 Z"
                      fill="url(#wlWhaleGrad)"
                      stroke="#9EE0FA"
                      strokeOpacity="0.52"
                      strokeWidth="1.25"
                    />
                  </g>
                </g>

                {/* Main whale head & streamlined torso */}
                <path
                  d="M174 84 C 218 60, 294 52, 366 64 C 404 71, 434 86, 444 102 C 434 116, 404 126, 356 128 C 292 130, 226 124, 174 114 Z"
                  fill="url(#wlWhaleGrad)"
                  stroke="#9EE0FA"
                  strokeOpacity="0.52"
                  strokeWidth="1.35"
                />
                {/* Soft throat pleats / luminous belly */}
                <path
                  d="M274 118 C 324 122, 384 120, 428 106 C 396 122, 336 129, 274 124 Z"
                  fill="url(#wlWhaleBelly)"
                />
                {/* Dorsal ridge */}
                <path
                  d="M214 69 C 222 58, 232 58, 236 67"
                  stroke="#9EE0FA"
                  strokeOpacity="0.45"
                  strokeWidth="1.3"
                  fill="rgba(116, 190, 226, 0.24)"
                />
                {/* Articulated pectoral fin */}
                <g className="wl-whale-fin" style={{ transformOrigin: '322px 116px' }}>
                  <path
                    d="M326 112 C 306 128, 282 146, 260 154 C 276 136, 292 122, 306 112 Z"
                    fill="rgba(128, 206, 240, 0.36)"
                    stroke="#A6E4FC"
                    strokeOpacity="0.48"
                    strokeWidth="1.15"
                  />
                </g>
                {/* Gentle starlight speckles on whale back */}
                <circle cx="386" cy="96" r="2.1" fill="#E6F8FF" fillOpacity="0.72" />
                <circle cx="348" cy="78" r="1.6" fill="#C4EEFF" fillOpacity="0.62" />
                <circle cx="310" cy="72" r="2" fill="#E6F8FF" fillOpacity="0.56" />
                <circle cx="270" cy="76" r="1.4" fill="#C4EEFF" fillOpacity="0.52" />
                <circle cx="238" cy="84" r="1.5" fill="#E6F8FF" fillOpacity="0.45" />
              </g>
            </svg>
          </div>

          {/* Distant depth companion whale */}
          <div className="wl-whale-glider is-distant">
            <svg className="wl-whale-svg" viewBox="0 0 320 120" fill="none">
              <g className="wl-whale-torso" style={{ transformOrigin: '160px 60px' }}>
                <g className="wl-whale-tail" style={{ transformOrigin: '124px 62px' }}>
                  <path
                    d="M132 54 C 102 58, 76 62, 54 64 C 76 72, 104 72, 132 72 Z"
                    fill="rgba(116, 192, 228, 0.24)"
                  />
                  <g className="wl-whale-fluke" style={{ transformOrigin: '54px 64px' }}>
                    <path
                      d="M58 62 C 42 50, 26 36, 12 34 C 20 48, 28 56, 36 64 C 28 72, 20 80, 14 92 C 30 88, 44 74, 58 66 Z"
                      fill="rgba(124, 202, 236, 0.26)"
                    />
                  </g>
                </g>
                <path
                  d="M122 54 C 156 38, 212 34, 262 44 C 288 49, 304 58, 308 66 C 300 74, 280 80, 246 82 C 200 84, 156 78, 122 72 Z"
                  fill="rgba(116, 192, 228, 0.24)"
                />
              </g>
            </svg>
          </div>
        </div>
      );

    case 'nature':
      return (
        <div className="wl-live-scene is-nature">
          {/* Hanging forest botanical sprig top-right */}
          <svg className="wl-live-bough is-nature-tr" viewBox="0 0 300 260" fill="none">
            <g className="wl-sway-stem" style={{ transformOrigin: '292px 8px' }}>
              <path
                d="M298 -4 C 254 44, 216 96, 178 168 C 164 194, 154 216, 146 238"
                stroke="#4F7E5B"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeOpacity="0.52"
              />
              <g className="wl-sway-leaf-a" style={{ transformOrigin: '240px 64px' }}>
                <path d="M240 64 C216 54, 198 62, 192 78 C212 86, 230 78, 240 64 Z" fill="rgba(114,174,132,0.44)" stroke="#4F7E5B" strokeWidth="1.2" />
              </g>
              <g className="wl-sway-leaf-b" style={{ transformOrigin: '214px 104px' }}>
                <path d="M214 104 C236 100, 256 112, 258 130 C236 134, 220 122, 214 104 Z" fill="rgba(128,184,142,0.42)" stroke="#4F7E5B" strokeWidth="1.2" />
              </g>
              <g className="wl-sway-leaf-c" style={{ transformOrigin: '188px 148px' }}>
                <path d="M188 148 C164 142, 146 154, 142 172 C164 176, 180 166, 188 148 Z" fill="rgba(110,168,128,0.42)" stroke="#4F7E5B" strokeWidth="1.2" />
              </g>
              <g className="wl-sway-leaf-a" style={{ transformOrigin: '152px 226px' }}>
                <path d="M152 226 C132 232, 122 246, 128 258 C144 256, 156 244, 152 226 Z" fill="rgba(122,180,138,0.44)" stroke="#4F7E5B" strokeWidth="1.15" />
              </g>
            </g>
          </svg>
          {/* Bottom-left swaying fern */}
          <svg className="wl-live-bough is-nature-bl" viewBox="0 0 240 220" fill="none">
            <g className="wl-sway-stem-slow" style={{ transformOrigin: '12px 214px' }}>
              <path d="M4 224 C 36 172, 76 128, 134 86" stroke="#4F7E5B" strokeWidth="2" strokeLinecap="round" strokeOpacity="0.46" />
              <g className="wl-sway-leaf-b" style={{ transformOrigin: '62px 150px' }}>
                <path d="M62 150 C48 128, 56 108, 74 106 C82 126, 76 142, 62 150 Z" fill="rgba(114,174,132,0.40)" stroke="#4F7E5B" strokeWidth="1.15" />
              </g>
              <g className="wl-sway-leaf-c" style={{ transformOrigin: '112px 104px' }}>
                <path d="M112 104 C106 82, 120 66, 138 68 C140 88, 128 100, 112 104 Z" fill="rgba(128,184,142,0.42)" stroke="#4F7E5B" strokeWidth="1.15" />
              </g>
            </g>
          </svg>
        </div>
      );

    case 'saltblue':
      return (
        <div className="wl-live-scene is-saltblue">
          {/* Drifting translucent hand-drawn cloud silhouettes */}
          <svg className="wl-live-cloud is-c1" viewBox="0 0 240 84" fill="none">
            <path
              d="M28 64 H206 C220 64 230 55 228 43 C226 32 214 26 202 28 C196 14 180 8 164 14 C154 4 132 4 120 16 C106 10 86 14 78 28 C64 24 46 32 44 46 C32 46 22 54 28 64 Z"
              fill="rgba(255, 255, 255, 0.56)"
              stroke="rgba(120, 166, 206, 0.28)"
              strokeWidth="1.4"
            />
          </svg>
          <svg className="wl-live-cloud is-c2" viewBox="0 0 200 72" fill="none">
            <path
              d="M22 54 H172 C184 54 192 46 190 36 C188 26 176 22 166 24 C158 10 140 8 126 16 C112 8 92 14 84 26 C70 22 52 28 50 40 C36 40 24 46 22 54 Z"
              fill="rgba(255, 255, 255, 0.46)"
              stroke="rgba(120, 166, 206, 0.24)"
              strokeWidth="1.3"
            />
          </svg>
        </div>
      );

    case 'meadow':
      return (
        <div className="wl-live-scene is-meadow">
          {/* Swaying moonlit meadow grass blades along bottom margins */}
          <svg className="wl-live-grass is-grass-bl" viewBox="0 0 320 180" fill="none">
            <path className="wl-grass-blade is-g1" style={{ transformOrigin: '36px 180px' }} d="M36 184 C32 132, 42 84, 58 46" stroke="rgba(156, 204, 174, 0.42)" strokeWidth="2.4" strokeLinecap="round" />
            <path className="wl-grass-blade is-g2" style={{ transformOrigin: '78px 180px' }} d="M78 184 C74 126, 90 74, 118 32" stroke="rgba(176, 222, 188, 0.36)" strokeWidth="2" strokeLinecap="round" />
            <path className="wl-grass-blade is-g3" style={{ transformOrigin: '126px 180px' }} d="M126 184 C120 138, 134 98, 154 66" stroke="rgba(148, 198, 168, 0.34)" strokeWidth="1.8" strokeLinecap="round" />
            <path className="wl-grass-blade is-g2" style={{ transformOrigin: '182px 180px' }} d="M182 184 C188 144, 202 108, 224 82" stroke="rgba(166, 212, 182, 0.28)" strokeWidth="1.7" strokeLinecap="round" />
          </svg>
          <svg className="wl-live-grass is-grass-br" viewBox="0 0 320 180" fill="none">
            <path className="wl-grass-blade is-g2" style={{ transformOrigin: '284px 180px' }} d="M284 184 C286 128, 272 78, 250 38" stroke="rgba(156, 204, 174, 0.42)" strokeWidth="2.4" strokeLinecap="round" />
            <path className="wl-grass-blade is-g1" style={{ transformOrigin: '238px 180px' }} d="M238 184 C242 134, 228 86, 204 52" stroke="rgba(176, 222, 188, 0.36)" strokeWidth="2" strokeLinecap="round" />
            <path className="wl-grass-blade is-g3" style={{ transformOrigin: '190px 180px' }} d="M190 184 C194 142, 182 104, 162 76" stroke="rgba(148, 198, 168, 0.32)" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </div>
      );

    case 'cosmos':
      return (
        <div className="wl-live-scene is-cosmos">
          {/* Slowly rotating celestial starlight orbital rings */}
          <svg className="wl-live-orbit is-orbit-tr" viewBox="0 0 320 320" fill="none">
            <g className="wl-orbit-spin-slow" style={{ transformOrigin: '160px 160px' }}>
              <circle cx="160" cy="160" r="126" stroke="rgba(246, 226, 172, 0.22)" strokeWidth="1.1" strokeDasharray="8 10" />
              <circle cx="286" cy="160" r="4.2" fill="#F6E2AC" fillOpacity="0.68" />
            </g>
            <g className="wl-orbit-spin-rev" style={{ transformOrigin: '160px 160px' }}>
              <circle cx="160" cy="160" r="84" stroke="rgba(190, 216, 252, 0.22)" strokeWidth="1" strokeDasharray="4 8" />
              <circle cx="160" cy="76" r="3.2" fill="#BED8FC" fillOpacity="0.72" />
            </g>
          </svg>
        </div>
      );

    case 'prince-day':
      return (
        <div className="wl-live-scene is-prince-day">
          {/* Delicate slowly rotating B612 golden orbital halo */}
          <svg className="wl-live-orbit is-orbit-tl" viewBox="0 0 260 260" fill="none">
            <g className="wl-orbit-spin-slow" style={{ transformOrigin: '130px 130px' }}>
              <ellipse cx="130" cy="130" rx="96" ry="42" transform="rotate(-18 130 130)" stroke="rgba(218, 160, 72, 0.30)" strokeWidth="1.2" strokeDasharray="6 8" />
              <circle cx="222" cy="100" r="3.5" fill="#DDA046" fillOpacity="0.68" />
            </g>
          </svg>
        </div>
      );

    case 'prince-night':
      return (
        <div className="wl-live-scene is-prince-night">
          {/* Flickering warm oil-lantern aura & drifting starlight ring */}
          <div className="wl-lantern-flicker" />
          <svg className="wl-live-orbit is-orbit-tl" viewBox="0 0 260 260" fill="none">
            <g className="wl-orbit-spin-slow" style={{ transformOrigin: '130px 130px' }}>
              <circle cx="130" cy="130" r="92" stroke="rgba(248, 224, 156, 0.20)" strokeWidth="1" strokeDasharray="5 9" />
              <circle cx="222" cy="130" r="3.2" fill="#F8E09C" fillOpacity="0.7" />
            </g>
          </svg>
        </div>
      );

    default:
      return null;
  }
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
 * Renders ShuQian's layered background canvas:
 * 1. Permanent A/B dual-slot wallpapers with GPU pre-decode before cross-fade (zero key unmount flicker)
 * 2. Living GPU-composited theme SVG scenes with smooth cross-dissolve on theme switch
 * 3. Instant Dynamic / Static toggle (`appearance.ambientMotion`) + automatic calm dimming in StudyRoom
 */
export const BackgroundPattern: React.FC<BackgroundPatternProps> = ({
  appearance,
  readingMode = false,
}) => {
  const effective = normalizeAppearance(appearance);
  const preset = getActiveThemePreset(effective.themeId);
  const customImage = sanitizeCustomBgDataUrl(effective.customBgDataUrl);
  const [isPortraitMobile, setIsPortraitMobile] = useState(() => isPortraitMobileViewport());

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

  const [slots, setSlots] = useState<DualWallpaperSlotState>(() =>
    createInitialDualWallpaperState(activeImage)
  );
  const [outgoingFading, setOutgoingFading] = useState(false);
  const slotsRef = useRef(slots);
  slotsRef.current = slots;
  const slotARef = useRef<HTMLImageElement | null>(null);
  const slotBRef = useRef<HTMLImageElement | null>(null);
  const targetImageRef = useRef(activeImage);
  const preparedUnderlayUrlRef = useRef('');
  const reqIdRef = useRef(0);
  const commitTimerRef = useRef<number | null>(null);
  const raf1Ref = useRef<number | null>(null);
  const raf2Ref = useRef<number | null>(null);

  const [fxThemes, setFxThemes] = useState<{ current: ThemePresetId; outgoing: ThemePresetId | null }>({
    current: effective.themeId,
    outgoing: null,
  });
  const fxTimerRef = useRef<number | null>(null);

  const vtActive = typeof document !== 'undefined' && document.documentElement.dataset.themeVt === '1';

  // Register live DOM underlay pre-mounter so runThemeSwitchTransition guarantees the next <img>
  // is GPU-decoded and rasterized underneath the opaque current slot BEFORE palette tokens flip.
  useEffect(() => {
    const prepareUnderlay = async (nextUrl: string, timeoutMs = 450): Promise<void> => {
      if (!nextUrl) return;
      const cur = slotsRef.current;
      const curActiveUrl = cur.activeSlot === 'a' ? cur.slotA : cur.slotB;
      if (curActiveUrl === nextUrl && !cur.fadingSlot) {
        preparedUnderlayUrlRef.current = nextUrl;
        return;
      }
      if (commitTimerRef.current !== null) {
        window.clearTimeout(commitTimerRef.current);
        commitTimerRef.current = null;
      }
      const baseState = cur.fadingSlot ? commitDualWallpaperSlot(cur) : cur;
      const nextState = advanceDualWallpaperSlots(baseState, nextUrl, { immediate: false });
      flushSync(() => {
        setOutgoingFading(false);
        setSlots(nextState);
      });
      if (!nextState.fadingSlot) {
        preparedUnderlayUrlRef.current = nextUrl;
        return;
      }
      const incomingSlot = nextState.fadingSlot;
      await new Promise<void>((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          window.clearTimeout(timer);
          resolve();
        };
        const timer = window.setTimeout(finish, Math.max(80, timeoutMs));
        requestAnimationFrame(() => {
          const imgEl = incomingSlot === 'a' ? slotARef.current : slotBRef.current;
          const waitImg = async () => {
            if (!imgEl) return;
            if (!imgEl.complete) {
              await new Promise<void>((r) => {
                const onEnd = () => r();
                imgEl.addEventListener('load', onEnd, { once: true });
                imgEl.addEventListener('error', onEnd, { once: true });
                window.setTimeout(onEnd, Math.max(80, timeoutMs - 40));
              });
            }
            if (typeof imgEl.decode === 'function') {
              await imgEl.decode().catch(() => {});
            }
          };
          void waitImg().then(() => {
            requestAnimationFrame(() => finish());
          });
        });
      });
      preparedUnderlayUrlRef.current = nextUrl;
    };

    registerWallpaperUnderlayPreparer(prepareUnderlay);
    return () => {
      registerWallpaperUnderlayPreparer(null);
    };
  }, []);

  useLayoutEffect(() => {
    if (effective.themeId === fxThemes.current && (!vtActive || !fxThemes.outgoing)) return;
    const reduced =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    if (!showFx || vtActive || reduced) {
      if (fxTimerRef.current !== null) {
        window.clearTimeout(fxTimerRef.current);
        fxTimerRef.current = null;
      }
      setFxThemes({ current: effective.themeId, outgoing: null });
      return;
    }
    const prevTheme = fxThemes.current;
    setFxThemes({ current: effective.themeId, outgoing: prevTheme });
    if (fxTimerRef.current !== null) window.clearTimeout(fxTimerRef.current);
    fxTimerRef.current = window.setTimeout(() => {
      fxTimerRef.current = null;
      setFxThemes((s) => ({ ...s, outgoing: null }));
    }, 390);
  }, [effective.themeId, showFx, vtActive, fxThemes.current, fxThemes.outgoing]);

  useLayoutEffect(() => {
    if (activeImage === targetImageRef.current && (!vtActive || !slotsRef.current.fadingSlot)) {
      return;
    }
    targetImageRef.current = activeImage;
    const reqId = ++reqIdRef.current;

    const clearPendingTimers = () => {
      if (commitTimerRef.current !== null) {
        window.clearTimeout(commitTimerRef.current);
        commitTimerRef.current = null;
      }
      if (raf1Ref.current !== null) {
        cancelAnimationFrame(raf1Ref.current);
        raf1Ref.current = null;
      }
      if (raf2Ref.current !== null) {
        cancelAnimationFrame(raf2Ref.current);
        raf2Ref.current = null;
      }
    };
    clearPendingTimers();

    const reduced =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    const immediate = !showFx || vtActive || reduced || !activeImage;

    if (immediate) {
      if (activeImage) void preloadAndDecodeWallpaper(activeImage, 300);
      preparedUnderlayUrlRef.current = '';
      setOutgoingFading(false);
      setSlots((prev) => {
        if (vtActive) {
          // If the target wallpaper was already pre-mounted & GPU-decoded in the underlay slot,
          // promote that exact DOM slot directly so Chromium snapshots its live texture on frame 0!
          const underlayUrl = prev.fadingSlot === 'a' ? prev.slotA : prev.fadingSlot === 'b' ? prev.slotB : '';
          if (prev.fadingSlot && underlayUrl === activeImage) {
            return commitDualWallpaperSlot(prev);
          }
          return {
            activeSlot: prev.activeSlot,
            slotA: prev.activeSlot === 'a' ? activeImage : '',
            slotB: prev.activeSlot === 'b' ? activeImage : '',
            fadingSlot: null,
          };
        }
        return advanceDualWallpaperSlots(prev, activeImage, { immediate: true });
      });
      return;
    }

    // Fast zero-tear path: target <img> was ALREADY pre-mounted & GPU-decoded in the underlay slot!
    // Start the pure GPU 260ms opacity fade-out on the outgoing top slot immediately on frame 0.
    const curSlots = slotsRef.current;
    const preMountedUrl =
      curSlots.fadingSlot === 'a' ? curSlots.slotA : curSlots.fadingSlot === 'b' ? curSlots.slotB : '';
    if (curSlots.fadingSlot && preMountedUrl === activeImage && preparedUnderlayUrlRef.current === activeImage) {
      preparedUnderlayUrlRef.current = '';
      setOutgoingFading(true);
      commitTimerRef.current = window.setTimeout(() => {
        commitTimerRef.current = null;
        if (reqId !== reqIdRef.current) return;
        setOutgoingFading(false);
        setSlots((cur) => commitDualWallpaperSlot(cur));
      }, 280);
      return () => {
        clearPendingTimers();
      };
    }

    // Standard top-layer fade-out fallback (when triggered outside runThemeSwitchTransition):
    // Mount new real <img> underneath (z-index: 1, full target opacity), verify decode & paint,
    // then fade ONLY the old top <img> (z-index: 2) from target -> 0 (zero paper bleed-through).
    void preloadAndDecodeWallpaper(activeImage, 500).then(() => {
      if (reqId !== reqIdRef.current) return;
      const baseState = slotsRef.current.fadingSlot
        ? commitDualWallpaperSlot(slotsRef.current)
        : slotsRef.current;
      const nextState = advanceDualWallpaperSlots(baseState, activeImage, { immediate: false });
      setOutgoingFading(false);
      setSlots(nextState);

      if (!nextState.fadingSlot) return;
      const incomingSlot = nextState.fadingSlot;

      raf1Ref.current = requestAnimationFrame(() => {
        raf1Ref.current = null;
        if (reqId !== reqIdRef.current) return;
        const imgEl = incomingSlot === 'a' ? slotARef.current : slotBRef.current;
        const waitReady = async () => {
          if (!imgEl) return;
          if (!imgEl.complete) {
            await new Promise<void>((resolve) => {
              const done = () => resolve();
              imgEl.addEventListener('load', done, { once: true });
              imgEl.addEventListener('error', done, { once: true });
              window.setTimeout(done, 250);
            });
          }
          if (typeof imgEl.decode === 'function') {
            await imgEl.decode().catch(() => {});
          }
        };
        void waitReady().then(() => {
          if (reqId !== reqIdRef.current) return;
          raf2Ref.current = requestAnimationFrame(() => {
            raf2Ref.current = null;
            if (reqId !== reqIdRef.current) return;
            setOutgoingFading(true);
            commitTimerRef.current = window.setTimeout(() => {
              commitTimerRef.current = null;
              if (reqId !== reqIdRef.current) return;
              setOutgoingFading(false);
              setSlots((cur) => commitDualWallpaperSlot(cur));
            }, 280);
          });
        });
      });
    });

    return () => {
      clearPendingTimers();
    };
  }, [activeImage, showFx, vtActive]);

  useEffect(() => {
    return () => {
      if (commitTimerRef.current !== null) window.clearTimeout(commitTimerRef.current);
      if (fxTimerRef.current !== null) window.clearTimeout(fxTimerRef.current);
      if (raf1Ref.current !== null) cancelAnimationFrame(raf1Ref.current);
      if (raf2Ref.current !== null) cancelAnimationFrame(raf2Ref.current);
    };
  }, []);

  // Under active View Transition, promote the pre-mounted underlay slot synchronously inside flushSync
  // so Chromium's new-state snapshot captures the already-decoded GPU texture on frame 0.
  const currentActiveUrl = slots.activeSlot === 'a' ? slots.slotA : slots.slotB;
  const underlayUrl = slots.fadingSlot === 'a' ? slots.slotA : slots.fadingSlot === 'b' ? slots.slotB : '';
  const syncVtSlot = vtActive && (activeImage !== currentActiveUrl || slots.fadingSlot !== null);
  const renderSlots: DualWallpaperSlotState = syncVtSlot
    ? slots.fadingSlot && underlayUrl === activeImage
      ? commitDualWallpaperSlot(slots)
      : {
          activeSlot: slots.activeSlot,
          slotA: slots.activeSlot === 'a' ? activeImage : '',
          slotB: slots.activeSlot === 'b' ? activeImage : '',
          fadingSlot: null,
        }
    : slots;
  const renderOutgoingFading = syncVtSlot ? false : outgoingFading;
  const renderFxCurrent = vtActive ? effective.themeId : fxThemes.current;
  const renderFxOutgoing = vtActive ? null : fxThemes.outgoing;

  const getSlotRenderInfo = (slotId: 'a' | 'b') => {
    const url = slotId === 'a' ? renderSlots.slotA : renderSlots.slotB;
    const hasFading = Boolean(renderSlots.fadingSlot);
    const isActive = renderSlots.activeSlot === slotId && Boolean(url);
    const isUnderlay = renderSlots.fadingSlot === slotId && Boolean(url);
    const roleClass = isUnderlay
      ? 'is-slot-underlay'
      : isActive
        ? hasFading
          ? renderOutgoingFading
            ? 'is-slot-fading-out'
            : 'is-slot-top-hold'
          : 'is-slot-base'
        : 'is-slot-hidden';
    return {
      url,
      className: `wl-bg-photo ${showFx ? 'is-living-photo' : ''} ${roleClass}`,
    };
  };

  const slotAInfo = getSlotRenderInfo('a');
  const slotBInfo = getSlotRenderInfo('b');
  const hasAnyImage = Boolean(renderSlots.slotA || renderSlots.slotB);

  return (
    <div
      className="wl-bg-layer"
      data-reading={readingMode ? '1' : '0'}
      data-bg-motion={showFx ? 'dynamic' : 'static'}
      aria-hidden="true"
    >
      {!hasAnyImage && <div className="wl-bg-dot-grid" />}
      {slotAInfo.url ? (
        <img
          ref={slotARef}
          data-bg-slot="a"
          src={slotAInfo.url}
          alt=""
          decoding="sync"
          draggable={false}
          className={slotAInfo.className}
        />
      ) : null}
      {slotBInfo.url ? (
        <img
          ref={slotBRef}
          data-bg-slot="b"
          src={slotBInfo.url}
          alt=""
          decoding="sync"
          draggable={false}
          className={slotBInfo.className}
        />
      ) : null}
      {hasAnyImage && <div className="wl-bg-veil" />}
      <div className="wl-bg-grain" />
      {showFx && <div className="wl-bg-atmosphere" />}
      {showFx && renderFxOutgoing && (
        <div key={`scene-out-${renderFxOutgoing}`} className="wl-scene-fx-stage is-exiting">
          {renderFxOutgoing !== 'custom' && renderLivingScene(renderFxOutgoing)}
          <div className="wl-ambient-fx">{renderAmbientFx(renderFxOutgoing)}</div>
        </div>
      )}
      {showFx && (
        <div
          key={`scene-in-${renderFxCurrent}`}
          className={`wl-scene-fx-stage ${renderFxOutgoing ? 'is-entering' : ''}`}
        >
          {renderFxCurrent !== 'custom' && renderLivingScene(renderFxCurrent)}
          <div className="wl-ambient-fx">{renderAmbientFx(renderFxCurrent)}</div>
        </div>
      )}
    </div>
  );
};
