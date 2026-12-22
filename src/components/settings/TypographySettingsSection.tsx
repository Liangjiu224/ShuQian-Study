import React from 'react';
import { SpringPillBg } from '../SpringPillBg';
import { getDict } from '../../core/i18n/translations';
import { useStore } from '../../core/store/store';
import {
  CARD_EDGE_PRESETS,
  DEFAULT_APPEARANCE,
  FONT_FAMILY_PRESETS,
  FONT_SCALES,
  FONT_WEIGHT_PRESETS,
  normalizeAppearance,
  TRANSITION_PRESETS,
} from '../../core/theme/themes';
import {
  AppearanceSettings,
  CardCornerStyle,
  CardEdgeStyle,
  ContentWidthMode,
  FontFamilyId,
  FontScale,
  FontWeightLevel,
  PageTransitionMs,
  TextContrastLevel,
} from '../../core/types';
import { Check, SlidersHorizontal, Type } from '../ShuQianIcons';

export const TypographySettingsSection: React.FC = () => {
  const { db, updateSettings } = useStore();
  const effAppearance = normalizeAppearance(db.settings.appearance);
  const t = getDict(effAppearance.language);

  const setAppearance = (patch: Partial<AppearanceSettings>) => {
    updateSettings((prev) => ({
      ...prev,
      appearance: {
        ...normalizeAppearance(prev.appearance),
        ...patch,
        uiVersion: DEFAULT_APPEARANCE.uiVersion,
      },
    }));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* 1. 8 Font Families with Live Specimen Preview */}
      <section className="wl-card wl-settings-card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Type size={17} color="var(--accent)" />
            <strong style={{ fontSize: '1.02rem' }}>字体选择（<span className="wl-mono-num">{FONT_FAMILY_PRESETS.length}</span> 款实时预览）</strong>
          </div>
          <span style={{ fontSize: '0.78rem', color: 'var(--ink-3)' }}>
            每张卡片均以对应字体排版呈现 · 点选即时生效
          </span>
        </div>

        <div className="wl-font-grid-2col">
          {FONT_FAMILY_PRESETS.map((f) => {
            const selected = effAppearance.fontFamily === f.id;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={selected}
                className={`wl-font-preview-card ${selected ? 'selected' : ''}`}
                style={{ fontFamily: f.cssFamily }}
                onClick={() => setAppearance({ fontFamily: f.id as FontFamilyId })}
              >
                <div className="wl-font-preview-top">
                  <strong className="wl-font-preview-name">{f.name}</strong>
                  <span className="wl-tag" style={{ fontSize: '0.72rem', padding: '1px 7px' }}>
                    {f.badge}
                  </span>
                  {selected && <Check size={14} color="var(--accent)" style={{ marginLeft: 'auto' }} />}
                </div>
                <span className="wl-font-preview-sample">{f.sample}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Size, Weight & Eye-Care Contrast */}
      <section className="wl-card wl-settings-card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Type size={17} color="var(--accent)" />
          <strong style={{ fontSize: '1.02rem' }}>字号、字重与护眼对比度</strong>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px 22px' }}>
          <div className="wl-setting-seg-row">
            <span style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--ink-2)' }}>字号</span>
            <div className="wl-seg-group wl-seg-wrap" data-seg-cols="3" role="group" aria-label="字体字号">
              {FONT_SCALES.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  className={`wl-seg-btn ${effAppearance.fontScale === sc.id ? 'active' : ''}`}
                  onClick={() => setAppearance({ fontScale: sc.id as FontScale })}
                  title={sc.desc}
                >
                  {effAppearance.fontScale === sc.id && <SpringPillBg layoutId="wl-seg-typo-scale" />}
                  {sc.id === 'compact' ? '标准' : sc.id === 'comfortable' ? '舒适' : '宽松'}
                </button>
              ))}
            </div>
          </div>

          <div className="wl-setting-seg-row">
            <span style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--ink-2)' }}>字重</span>
            <div className="wl-seg-group wl-seg-wrap" data-seg-cols="4" role="group" aria-label="字体粗细">
              {FONT_WEIGHT_PRESETS.map((fw) => {
                const [fwLabel, fwNum] = fw.name.split(' ');
                return (
                  <button
                    key={fw.weight}
                    type="button"
                    className={`wl-seg-btn ${effAppearance.fontWeight === fw.weight ? 'active' : ''}`}
                    style={{ fontWeight: fw.weight }}
                    onClick={() => setAppearance({ fontWeight: fw.weight as FontWeightLevel })}
                  >
                    {effAppearance.fontWeight === fw.weight && (
                      <SpringPillBg layoutId="wl-seg-typo-weight" />
                    )}
                    <span className="wl-fw-name">{fwLabel}</span>
                    {fwNum && <span className="wl-fw-num wl-mono-num">{fwNum}</span>}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="wl-setting-seg-row">
            <span style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--ink-2)' }}>对比度</span>
            <div className="wl-seg-group wl-seg-wrap" data-seg-cols="2" role="group" aria-label="护眼对比度">
              {(
                [
                  { id: 'soft' as TextContrastLevel, label: '柔和' },
                  { id: 'standard' as TextContrastLevel, label: '标准清晰' },
                  { id: 'high' as TextContrastLevel, label: '高对比护眼' },
                  { id: 'ultra' as TextContrastLevel, label: '极锐' },
                ] as const
              ).map((lv) => (
                <button
                  key={lv.id}
                  type="button"
                  className={`wl-seg-btn ${(effAppearance.textContrast || 'standard') === lv.id ? 'active' : ''}`}
                  onClick={() => setAppearance({ textContrast: lv.id })}
                  title="加深文字对比并智能提高卡片护眼底度，避免背景色干扰阅读"
                >
                  {(effAppearance.textContrast || 'standard') === lv.id && (
                    <SpringPillBg layoutId="wl-seg-typo-contrast" />
                  )}
                  {lv.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 3. Card Geometry, Content Width, Page Transition & Explore Inspirations */}
      <section className="wl-card wl-settings-card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <SlidersHorizontal size={17} color="var(--accent)" />
          <strong style={{ fontSize: '1.02rem' }}>版式几何与动效细节</strong>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px 22px' }}>
          <div className="wl-setting-seg-row">
            <span style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--ink-2)' }}>边角</span>
            <div className="wl-seg-group wl-seg-wrap" data-seg-cols="2" role="group" aria-label="卡片边角">
              <button
                type="button"
                className={`wl-seg-btn ${(effAppearance.cardCornerStyle || 'rounded') === 'rounded' ? 'active' : ''}`}
                onClick={() => setAppearance({ cardCornerStyle: 'rounded' as CardCornerStyle })}
              >
                {(effAppearance.cardCornerStyle || 'rounded') === 'rounded' && (
                  <SpringPillBg layoutId="wl-seg-typo-corners" />
                )}
                温和圆角
              </button>
              <button
                type="button"
                className={`wl-seg-btn ${effAppearance.cardCornerStyle === 'sharp' ? 'active' : ''}`}
                onClick={() => setAppearance({ cardCornerStyle: 'sharp' as CardCornerStyle })}
              >
                {effAppearance.cardCornerStyle === 'sharp' && (
                  <SpringPillBg layoutId="wl-seg-typo-corners" />
                )}
                利落方角
              </button>
            </div>
          </div>

          <div className="wl-setting-seg-row">
            <span style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--ink-2)' }}>边框</span>
            <div className="wl-seg-group wl-seg-wrap" data-seg-cols="3" role="group" aria-label="卡片边框粗细">
              {CARD_EDGE_PRESETS.map((edge) => (
                <button
                  key={edge.id}
                  type="button"
                  className={`wl-seg-btn ${effAppearance.cardEdgeStyle === edge.id ? 'active' : ''}`}
                  onClick={() => setAppearance({ cardEdgeStyle: edge.id as CardEdgeStyle })}
                  title={edge.desc}
                >
                  {effAppearance.cardEdgeStyle === edge.id && (
                    <SpringPillBg layoutId="wl-seg-typo-edge" />
                  )}
                  {edge.name}
                </button>
              ))}
            </div>
          </div>

          <div className="wl-setting-seg-row">
            <span style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--ink-2)' }}>内容宽度</span>
            <div className="wl-seg-group wl-seg-wrap" data-seg-cols="3" role="group" aria-label="内容宽度">
              {(
                [
                  { id: 'standard' as ContentWidthMode, label: '标准', desc: '固定经典居中阅读宽度 (1120px)' },
                  { id: 'wide' as ContentWidthMode, label: '宽松', desc: '大屏与全屏自动放宽内容区 (推荐)' },
                  { id: 'full' as ContentWidthMode, label: '铺满', desc: '充分利用宽屏横向空间' },
                ] as const
              ).map((w) => (
                <button
                  key={w.id}
                  type="button"
                  className={`wl-seg-btn ${(effAppearance.contentWidth || 'wide') === w.id ? 'active' : ''}`}
                  onClick={() => setAppearance({ contentWidth: w.id })}
                  title={w.desc}
                >
                  {(effAppearance.contentWidth || 'wide') === w.id && (
                    <SpringPillBg layoutId="wl-seg-typo-width" />
                  )}
                  {w.label}
                </button>
              ))}
            </div>
          </div>

          <div className="wl-setting-seg-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <span style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--ink-2)' }}>{t.fadeSpeedLabel}</span>
              <div className="wl-seg-group wl-seg-wrap" data-seg-cols="3" role="group" aria-label="界面与切页动效节奏">
                {TRANSITION_PRESETS.map((tp) => (
                  <button
                    key={tp.ms}
                    type="button"
                    className={`wl-seg-btn ${effAppearance.transitionMs === tp.ms ? 'active' : ''}`}
                    onClick={() => setAppearance({ transitionMs: tp.ms as PageTransitionMs })}
                    title={tp.desc}
                  >
                    {effAppearance.transitionMs === tp.ms && (
                      <SpringPillBg layoutId="wl-seg-typo-motion" />
                    )}
                    {tp.name}
                  </button>
                ))}
              </div>
            </div>
            <span style={{ fontSize: '0.76rem', color: 'var(--ink-3)' }}>
              同时控制切页、原题/侧栏滑出及弹窗动画节奏
            </span>
          </div>

          <div className="wl-setting-seg-row">
            <span style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--ink-2)' }}>探索灵感示例</span>
            <div className="wl-seg-group wl-seg-wrap" data-seg-cols="2" role="group" aria-label="探索灵感示例显示开关">
              <button
                type="button"
                className={`wl-seg-btn ${!effAppearance.hideExploreInspirations ? 'active' : ''}`}
                onClick={() => setAppearance({ hideExploreInspirations: false })}
              >
                {!effAppearance.hideExploreInspirations && (
                  <SpringPillBg layoutId="wl-seg-typo-insp" />
                )}
                显示推荐词
              </button>
              <button
                type="button"
                className={`wl-seg-btn ${effAppearance.hideExploreInspirations ? 'active' : ''}`}
                onClick={() => setAppearance({ hideExploreInspirations: true })}
              >
                {effAppearance.hideExploreInspirations && (
                  <SpringPillBg layoutId="wl-seg-typo-insp" />
                )}
                已永久隐藏
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
