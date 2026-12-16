import React from 'react';

export interface ShuQianIconProps extends React.SVGProps<SVGSVGElement> {
  size?: number | string;
  color?: string;
  strokeWidth?: number;
}

/**
 * 舒芊「书斋手绘笔触」原创图标体系 (ShuQian Bespoke Hand-Drawn Icon System)
 *
 * 设计语言：
 * - 以宣纸书签、钢笔细锋与古铜书斋印章为灵感，彻底告别千篇一律的通用几何线框图标。
 * - 统一采用 1.55px 钢笔笔锋 + 轻微有机弧度 + 淡彩内衬 (fillOpacity 0.11~0.14) 与细副线 (strokeOpacity 0.45~0.55) 双层墨韵。
 */
function makeIcon(
  displayName: string,
  render: (sw: number) => React.ReactNode,
  defaultStrokeWidth = 1.55
): React.FC<ShuQianIconProps> {
  const Icon: React.FC<ShuQianIconProps> = ({
    size = 18,
    color = 'currentColor',
    strokeWidth = defaultStrokeWidth,
    className,
    style,
    ...rest
  }) => (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={['wl-sq-icon', className].filter(Boolean).join(' ')}
      style={{ flexShrink: 0, ...style }}
      aria-hidden={rest['aria-label'] ? undefined : true}
      {...rest}
    >
      {render(strokeWidth)}
    </svg>
  );
  Icon.displayName = displayName;
  return Icon;
}

/** 行内外语朗读小喇叭 SVG 字符串（与 ShuQianIcons 声波喇叭保持完全一致的手绘风格） */
export const INLINE_SPEAKER_SVG =
  '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M4.2 10.1c0-.9.7-1.6 1.6-1.6h2.3l4.9-3.6c.7-.5 1.7 0 1.7.9v12.4c0 .9-1 1.4-1.7.9l-4.9-3.6H5.8c-.9 0-1.6-.7-1.6-1.6v-3.8z" fill="currentColor" fill-opacity="0.14"/>' +
  '<path d="M17.5 9.1c1.3 1.5 1.3 4.3 0 5.8"/>' +
  '<path d="M20.1 6.8c2.2 2.9 2.2 7.5 0 10.4" stroke-opacity="0.58"/>' +
  '</svg>';

/* ============================================================================
 * 1. 核心导航与品牌意象（书桌 / 自由探索 / 思维模型 / 设置）
 * ========================================================================== */

/** 书桌：摊开的线装书卷 + 垂落丝带书签 */
export const Home = makeIcon('DeskBookIcon', () => (
  <>
    <path
      d="M3.2 6.8c2.9-.8 6.1-.4 8.8 1.4 2.7-1.8 5.9-2.2 8.8-1.4v11.6c-2.9-.8-6.1-.4-8.8 1.3-2.7-1.7-5.9-2.1-8.8-1.3V6.8z"
      fill="currentColor"
      fillOpacity="0.1"
    />
    <path d="M12 8.2v11.4" strokeOpacity="0.55" />
    <path d="M15.4 6.7v5.4l1.6-1.2 1.6 1.2V6.3" fill="currentColor" fillOpacity="0.22" />
    <path d="M5.8 10.6c1.3-.2 2.6-.1 3.7.4M5.8 13.7c1.3-.2 2.4-.1 3.4.3" strokeOpacity="0.5" />
  </>
));

/** 自由探索：星象仪四芒星与轨道弧 */
export const Compass = makeIcon('AstrolabeCompassIcon', () => (
  <>
    <circle cx="12" cy="12" r="8.6" strokeDasharray="19 4" strokeOpacity="0.65" />
    <path
      d="M12 5.4c.5 3.6 2.8 5.9 6.4 6.6-3.6.7-5.9 3-6.4 6.6-.5-3.6-2.8-5.9-6.4-6.6 3.6-.7 5.9-3 6.4-6.6z"
      fill="currentColor"
      fillOpacity="0.16"
    />
    <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="18.3" cy="6.1" r="1" fill="currentColor" stroke="none" opacity="0.7" />
  </>
));

/** 思维模型：三枚相连的知识棱镜卡与星链连线 */
export const BrainCircuit = makeIcon('ModelPrismIcon', () => (
  <>
    <path d="M12 3.4l4.2 2.5v4.6L12 13l-4.2-2.5V5.9L12 3.4z" fill="currentColor" fillOpacity="0.13" />
    <path d="M7.8 10.5l-3.6 2.4v4.4l3.8 2.3 3.6-2.2" fill="currentColor" fillOpacity="0.08" />
    <path d="M16.2 10.5l3.6 2.4v4.4L16 19.6l-3.6-2.2" fill="currentColor" fillOpacity="0.08" />
    <path d="M12 13v4.4" strokeOpacity="0.55" />
    <circle cx="12" cy="8.2" r="1.25" fill="currentColor" stroke="none" />
    <circle cx="7.4" cy="15.3" r="1.05" fill="currentColor" stroke="none" opacity="0.75" />
    <circle cx="16.6" cy="15.3" r="1.05" fill="currentColor" stroke="none" opacity="0.75" />
  </>
));

/** 设置：书斋古铜调音拨片与菱形刻钮（非机械齿轮） */
export const Settings = makeIcon('StudioSealDialIcon', () => (
  <>
    <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" fill="currentColor" fillOpacity="0.07" strokeOpacity="0.5" />
    <path d="M7.2 8.4h9.6M7.2 12h9.6M7.2 15.6h9.6" strokeOpacity="0.45" />
    <path d="M10.4 6.8l1.6 1.6-1.6 1.6-1.6-1.6 1.6-1.6z" fill="currentColor" fillOpacity="0.32" />
    <path d="M14.6 10.4l1.6 1.6-1.6 1.6-1.6-1.6 1.6-1.6z" fill="currentColor" fillOpacity="0.32" />
    <path d="M9.4 14l1.6 1.6-1.6 1.6-1.6-1.6 1.6-1.6z" fill="currentColor" fillOpacity="0.32" />
  </>
));

/** 学习计划图谱（DAG）：星图节点分叉与汇合曲线 */
export const Network = makeIcon('PlanConstellationIcon', () => (
  <>
    <rect x="8.6" y="3" width="6.8" height="4.1" rx="1.6" fill="currentColor" fillOpacity="0.18" />
    <rect x="2.8" y="10.4" width="6.2" height="3.8" rx="1.5" fill="currentColor" fillOpacity="0.1" />
    <rect x="15" y="10.4" width="6.2" height="3.8" rx="1.5" fill="currentColor" fillOpacity="0.1" />
    <rect x="8.8" y="17.2" width="6.4" height="3.8" rx="1.6" fill="currentColor" fillOpacity="0.16" />
    <path d="M10.4 7.1c-.4 1.6-2.4 1.6-3.9 3.3M13.6 7.1c.4 1.6 2.4 1.6 3.9 3.3" strokeOpacity="0.7" />
    <path d="M6.4 14.2c1 1.6 2.6 1.8 4 3M17.6 14.2c-1 1.6-2.6 1.8-4 3" strokeOpacity="0.7" />
  </>
));

/** 教学页：翻开讲义与斜置钢笔尖 */
export const BookOpen = makeIcon('OpenLectureIcon', () => (
  <>
    <path
      d="M3.2 6.6c2.6-.7 5.8-.3 8.3 1.4 2.5-1.7 5.7-2.1 8.3-1.4v10.9c-2.6-.7-5.8-.3-8.3 1.3-2.5-1.6-5.7-2-8.3-1.3V6.6z"
      fill="currentColor"
      fillOpacity="0.1"
    />
    <path d="M11.5 8v10.8" strokeOpacity="0.45" />
    <path d="M15.4 14.5l4.4-4.8 1.5 1.4-4.4 4.8-2.1.6.6-2z" fill="currentColor" fillOpacity="0.24" />
  </>
));

/** 已审阅书卷（材料完成 / 知识已读） */
export const BookOpenCheck = makeIcon('FolioCheckedIcon', () => (
  <>
    <path
      d="M3.2 6.8c2.7-.7 5.9-.3 8.8 1.4 2.9-1.7 6.1-2.1 8.8-1.4v11c-2.7-.7-5.9-.3-8.8 1.3-2.9-1.6-6.1-2-8.8-1.3v-11z"
      fill="currentColor"
      fillOpacity="0.1"
    />
    <path d="M12 8.2v10.8" strokeOpacity="0.45" />
    <path d="M14.5 12.6l1.7 1.7 3.1-3.4" />
  </>
));

/** 带书签的典籍 */
export const BookMarked = makeIcon('AnnotatedBookIcon', () => (
  <>
    <path
      d="M5.2 4.2h12.2a1.8 1.8 0 0 1 1.8 1.8v13.2a1.2 1.2 0 0 1-1.2 1.2H6.6A2.2 2.2 0 0 1 4.4 18.2V6a1.8 1.8 0 0 1 1.8-1.8z"
      fill="currentColor"
      fillOpacity="0.1"
    />
    <path d="M4.6 17.4c.5-.8 1.3-1.2 2.4-1.2h12.2" strokeOpacity="0.55" />
    <path d="M11.2 4.2v6.6l2.1-1.5 2.1 1.5V4.2" fill="currentColor" fillOpacity="0.24" />
  </>
));

/* ============================================================================
 * 2. 书签、标记、星光与教学互动
 * ========================================================================== */

/** 燕尾银杏丝带书签 */
export const Bookmark = makeIcon('RibbonBookmarkIcon', () => (
  <>
    <path
      d="M6.6 4.4a1.6 1.6 0 0 1 1.6-1.6h7.6a1.6 1.6 0 0 1 1.6 1.6v16.1l-5.4-3.7-5.4 3.7V4.4z"
      fill="currentColor"
      fillOpacity="0.11"
    />
    <path d="M9.6 6.8h4.8" strokeOpacity="0.48" />
  </>
));

/** 已收藏书签（带落印对勾） */
export const BookmarkCheck = makeIcon('RibbonBookmarkSavedIcon', () => (
  <>
    <path
      d="M6.6 4.4a1.6 1.6 0 0 1 1.6-1.6h7.6a1.6 1.6 0 0 1 1.6 1.6v16.1l-5.4-3.7-5.4 3.7V4.4z"
      fill="currentColor"
      fillOpacity="0.2"
    />
    <path d="M9.4 10.3l1.9 1.9 3.5-3.6" />
  </>
));

/** 保存为新预设书签 */
export const BookmarkPlus = makeIcon('RibbonBookmarkAddIcon', () => (
  <>
    <path
      d="M6.6 4.4a1.6 1.6 0 0 1 1.6-1.6h7.6a1.6 1.6 0 0 1 1.6 1.6v16.1l-5.4-3.7-5.4 3.7V4.4z"
      fill="currentColor"
      fillOpacity="0.12"
    />
    <path d="M12 7.6v4.8M9.6 10h4.8" />
  </>
));

/** 书院星芒（替代通用 Sparkles） */
export const Sparkles = makeIcon('BookplateSparkIcon', () => (
  <>
    <path
      d="M11.6 3.2c.6 4.2 2.4 6 6.6 6.6-4.2.6-6 2.4-6.6 6.6-.6-4.2-2.4-6-6.6-6.6 4.2-.6 6-2.4 6.6-6.6z"
      fill="currentColor"
      fillOpacity="0.18"
    />
    <path d="M18.6 14.5c.3 1.7 1 2.4 2.7 2.7-1.7.3-2.4 1-2.7 2.7-.3-1.7-1-2.4-2.7-2.7 1.7-.3 2.4-1 2.7-2.7z" />
    <circle cx="5.2" cy="17.8" r="1" fill="currentColor" stroke="none" opacity="0.7" />
  </>
));

/** 鹅黄斜头荧光笔 */
export const Highlighter = makeIcon('StudyHighlighterIcon', () => (
  <>
    <path d="M14.2 4.3l5.5 5.5-7.6 7.6-5.5-5.5 7.6-7.6z" fill="currentColor" fillOpacity="0.15" />
    <path d="M6.6 11.9l-2.3 4.6 3.2 3.2 4.6-2.3" />
    <path d="M4.2 20.6h11.8" strokeWidth={2.2} strokeOpacity="0.45" />
  </>
));

/** 侧栏眉批分支（主线生枝叶） */
export const GitBranch = makeIcon('MarginBranchIcon', () => (
  <>
    <path d="M7.2 6.5v11" />
    <path d="M7.2 14.8c0-3.8 3.2-4.2 6.6-4.6 1.6-.2 2.8-1 3.2-2.5" />
    <circle cx="7.2" cy="5.2" r="2" fill="currentColor" fillOpacity="0.16" />
    <circle cx="7.2" cy="18.8" r="2" fill="currentColor" fillOpacity="0.16" />
    <path d="M15.6 5.2c1.8-.8 3.4-.2 3.8 1.5-.9 1.6-2.7 2-4.1 1-.3-.9-.1-1.9.3-2.5z" fill="currentColor" fillOpacity="0.22" />
  </>
));

/** 原题准星锚点 */
export const Crosshair = makeIcon('FocusAnchorIcon', () => (
  <>
    <circle cx="12" cy="12" r="6.2" fill="currentColor" fillOpacity="0.08" />
    <circle cx="12" cy="12" r="1.8" fill="currentColor" fillOpacity="0.35" />
    <path d="M12 2.8v3.2M12 18v3.2M2.8 12h3.2M18 12h3.2" />
  </>
));

/** 零基础嫩芽 */
export const Sprout = makeIcon('SeedlingSproutIcon', () => (
  <>
    <path d="M12 20.5v-9.2" />
    <path d="M12 13.5c-4.5-.2-7-2.6-6.8-6.4 3.9-.2 6.5 1.8 6.8 6.4z" fill="currentColor" fillOpacity="0.16" />
    <path d="M12 11.4c4.3-.3 6.8-2.5 6.6-6.2-3.7-.1-6.2 1.8-6.6 6.2z" fill="currentColor" fillOpacity="0.12" />
    <path d="M8.5 20.5h7" strokeOpacity="0.55" />
  </>
));

/** 探索足迹 */
export const Footprints = makeIcon('PathStepsIcon', () => (
  <>
    <path d="M7.8 4.4c1.8 0 3 1.8 2.8 4.5-.2 2.2-1.2 3.3-2.5 3.3-1.5 0-2.4-1.4-2.5-3.5-.1-2.5.8-4.3 2.2-4.3z" fill="currentColor" fillOpacity="0.15" />
    <path d="M8.2 14.3c1.1 0 1.8.8 1.8 1.9 0 1.2-.8 2-1.9 2s-1.8-.8-1.8-2c0-1.1.8-1.9 1.9-1.9z" fill="currentColor" fillOpacity="0.15" />
    <path d="M16.1 8.8c1.6 0 2.7 1.7 2.5 4.2-.2 2.1-1.1 3.2-2.4 3.2-1.4 0-2.3-1.4-2.4-3.4-.1-2.3.8-4 2.3-4z" fill="currentColor" fillOpacity="0.12" />
    <path d="M16.1 18.2c1 0 1.7.7 1.7 1.7 0 1-.7 1.7-1.7 1.7s-1.7-.7-1.7-1.7c0-1 .7-1.7 1.7-1.7z" fill="currentColor" fillOpacity="0.12" />
  </>
));

/** 勋章印鉴（费曼掌握） */
export const Award = makeIcon('WaxSealAwardIcon', () => (
  <>
    <circle cx="12" cy="9.4" r="5.6" fill="currentColor" fillOpacity="0.14" />
    <path d="M12 6.6l.8 1.8 1.9.2-1.4 1.3.4 1.9-1.7-.9-1.7.9.4-1.9-1.4-1.3 1.9-.2.8-1.8z" fill="currentColor" fillOpacity="0.22" />
    <path d="M8.6 14.2l-1.4 6.6 4.8-2.2 4.8 2.2-1.4-6.6" />
  </>
));

/** 思维脑图树（费曼建模） */
export const Brain = makeIcon('MindTreeIcon', () => (
  <>
    <path
      d="M12 5.2c-1.8-1.4-4.8-.9-5.8 1.2-1.8.6-2.8 2.5-2.2 4.5-1.1 1.6-.6 4 1.1 5 .7 1.8 2.8 2.8 4.8 2.2.8.8 1.6 1 2.1 1 .5 0 1.3-.2 2.1-1 2 .6 4.1-.4 4.8-2.2 1.7-1 2.2-3.4 1.1-5 .6-2-.4-3.9-2.2-4.5-1-2.1-4-2.6-5.8-1.2z"
      fill="currentColor"
      fillOpacity="0.12"
    />
    <path d="M12 5.4v13.4" strokeOpacity="0.5" />
    <path d="M8.4 9.5c1.1.3 2 .9 2.4 1.8M15.6 9.5c-1.1.3-2 .9-2.4 1.8M8.8 14.4c1-.2 1.8-.6 2.3-1.2M15.2 14.4c-1-.2-1.8-.6-2.3-1.2" strokeOpacity="0.65" />
  </>
));

/* ============================================================================
 * 3. 语音、音频与播放控制
 * ========================================================================== */

/** 书斋声波喇叭（温润弧形音筒） */
export const Volume2 = makeIcon('AcousticBellIcon', () => (
  <>
    <path
      d="M4.1 10c0-.9.7-1.6 1.6-1.6h2.4l4.8-3.5c.7-.5 1.7 0 1.7.9v12.4c0 .9-1 1.4-1.7.9l-4.8-3.5H5.7c-.9 0-1.6-.7-1.6-1.6V10z"
      fill="currentColor"
      fillOpacity="0.15"
    />
    <path d="M17.5 8.9c1.4 1.6 1.4 4.6 0 6.2" />
    <path d="M20.2 6.4c2.3 3 2.3 8.2 0 11.2" strokeOpacity="0.55" />
  </>
));

/** 播放（温润圆角三角） */
export const Play = makeIcon('SoftPlayIcon', () => (
  <path
    d="M7.2 5.4c0-1 1.1-1.6 2-1.1l10.2 6.4c.8.5.8 1.7 0 2.2L9.2 19.3c-.9.5-2-.1-2-1.1V5.4z"
    fill="currentColor"
    fillOpacity="0.18"
  />
));

/** 停止 / 窗口方框 */
export const Square = makeIcon('SoftSquareIcon', () => (
  <rect x="5.4" y="5.4" width="13.2" height="13.2" rx="2.6" fill="currentColor" fillOpacity="0.16" />
));

/** 跳过（双弧前跃） */
export const SkipForward = makeIcon('SkipNodeIcon', () => (
  <>
    <path d="M5.6 6.2l7.8 5.2c.5.3.5 1 0 1.3l-7.8 5.2c-.6.4-1.4 0-1.4-.7V6.9c0-.7.8-1.1 1.4-.7z" fill="currentColor" fillOpacity="0.15" />
    <path d="M17.6 6.2v11.6" />
    <circle cx="17.6" cy="5.8" r="0.9" fill="currentColor" stroke="none" opacity="0.6" />
  </>
));

/** 墨滴旋转加载 */
export const Loader2 = makeIcon('InkSpinnerIcon', () => (
  <>
    <path d="M12 3.5a8.5 8.5 0 1 1-6.9 3.6" />
    <circle cx="12" cy="3.5" r="1.2" fill="currentColor" stroke="none" />
  </>
));

/* ============================================================================
 * 4. 日夜、画卷、字体与外观定制
 * ========================================================================== */

/** 晨光微阳 */
export const Sun = makeIcon('DawnSunIcon', () => (
  <>
    <circle cx="12" cy="12" r="4.1" fill="currentColor" fillOpacity="0.18" />
    <path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4" />
    <path d="M5.7 5.7l1.5 1.5M16.8 16.8l1.5 1.5M18.3 5.7l-1.5 1.5M7.2 16.8l-1.5 1.5" strokeOpacity="0.62" />
  </>
));

/** 午夜弯月伴星 */
export const Moon = makeIcon('CrescentLanternIcon', () => (
  <>
    <path
      d="M19.4 14.2a7.7 7.7 0 0 1-9.6-9.6 7.9 7.9 0 1 0 9.6 9.6z"
      fill="currentColor"
      fillOpacity="0.16"
    />
    <path d="M17.2 4.6c.2 1.1.7 1.6 1.8 1.8-1.1.2-1.6.7-1.8 1.8-.2-1.1-.7-1.6-1.8-1.8 1.1-.2 1.6-.7 1.8-1.8z" fill="currentColor" fillOpacity="0.24" />
  </>
));

/** 宣纸调色盘 */
export const Palette = makeIcon('AtelierPaletteIcon', () => (
  <>
    <path
      d="M12.2 3.4c-5 0-8.8 3.6-8.8 8.2 0 4.3 3.3 7.8 7.6 7.8 1.3 0 2.1-.8 2.1-1.9 0-.7-.3-1.2-.3-1.8 0-.9.7-1.6 1.7-1.6h2.2c2.4 0 4.1-1.6 4.1-3.9 0-3.9-3.7-6.8-8.6-6.8z"
      fill="currentColor"
      fillOpacity="0.1"
    />
    <circle cx="8" cy="10.4" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="11.2" cy="7.6" r="1.1" fill="currentColor" stroke="none" opacity="0.8" />
    <circle cx="15.2" cy="8.2" r="1.1" fill="currentColor" stroke="none" opacity="0.65" />
    <circle cx="16.8" cy="11.3" r="1" fill="currentColor" stroke="none" opacity="0.5" />
  </>
));

/** 楷墨字样 */
export const Type = makeIcon('CalligraphyTypeIcon', () => (
  <>
    <path d="M4.8 6.4c2.4-.5 4.9-.8 7.2-.8s4.8.3 7.2.8" />
    <path d="M12 5.6v13.4" />
    <path d="M8.6 19.2c1.1-.2 2.3-.3 3.4-.3s2.3.1 3.4.3" />
    <path d="M5.2 6.4v2.1M18.8 6.4v2.1" strokeOpacity="0.6" />
  </>
));

/** 氛围微调滑杆 */
export const SlidersHorizontal = makeIcon('FineSlidersIcon', () => (
  <>
    <path d="M4 7.4h16M4 12h16M4 16.6h16" strokeOpacity="0.45" />
    <circle cx="9.2" cy="7.4" r="2" fill="currentColor" fillOpacity="0.22" />
    <circle cx="15.4" cy="12" r="2" fill="currentColor" fillOpacity="0.22" />
    <circle cx="8.2" cy="16.6" r="2" fill="currentColor" fillOpacity="0.22" />
  </>
));

/** 画卷图片 */
export const Image = makeIcon('ScrollImageIcon', () => (
  <>
    <rect x="3.5" y="4.5" width="17" height="15" rx="3" fill="currentColor" fillOpacity="0.09" />
    <circle cx="8.8" cy="9.2" r="1.5" fill="currentColor" fillOpacity="0.28" />
    <path d="M4.2 16.8l4.5-4.4a1.5 1.5 0 0 1 2.1 0l2.6 2.5 2.1-2a1.4 1.4 0 0 1 2 0l2.4 2.5" />
  </>
));

/** 添加壁纸图片 */
export const ImagePlus = makeIcon('ScrollImageAddIcon', () => (
  <>
    <path d="M14.2 4.5H6.5a3 3 0 0 0-3 3v9a3 3 0 0 0 3 3h11a3 3 0 0 0 3-3v-5.2" fill="currentColor" fillOpacity="0.08" />
    <circle cx="8.6" cy="9.5" r="1.3" fill="currentColor" fillOpacity="0.28" />
    <path d="M4.2 16.6l4.4-4.1a1.4 1.4 0 0 1 2 0l3.2 3.1 2-1.8a1.3 1.3 0 0 1 1.9 0l2.2 2.2" />
    <path d="M18.4 3.6v5.2M15.8 6.2H21" />
  </>
));

/** 语言地球仪 */
export const Globe = makeIcon('LanguageGlobeIcon', () => (
  <>
    <circle cx="12" cy="12" r="8.6" fill="currentColor" fillOpacity="0.08" />
    <ellipse cx="12" cy="12" rx="4" ry="8.6" strokeOpacity="0.65" />
    <path d="M4.1 9.2c2.4.8 5.2 1.2 7.9 1.2s5.5-.4 7.9-1.2M4.1 14.8c2.4-.8 5.2-1.2 7.9-1.2s5.5.4 7.9 1.2" strokeOpacity="0.55" />
  </>
));

/* ============================================================================
 * 5. 文档、上传、代码实例与本地档案
 * ========================================================================== */

/** 讲义文稿 */
export const FileText = makeIcon('ManuscriptIcon', () => (
  <>
    <path d="M6.2 3.4h7.5l4.5 4.5v11.5a1.8 1.8 0 0 1-1.8 1.8H6.2a1.8 1.8 0 0 1-1.8-1.8V5.2a1.8 1.8 0 0 1 1.8-1.8z" fill="currentColor" fillOpacity="0.09" />
    <path d="M13.5 3.6v4.6h4.6" strokeOpacity="0.55" />
    <path d="M8.2 12h7.6M8.2 15.4h5.4" strokeOpacity="0.7" />
  </>
));

/** 代码实例手稿 */
export const FileCode2 = makeIcon('CodeScrollIcon', () => (
  <>
    <path d="M6.2 3.4h7.5l4.5 4.5v11.5a1.8 1.8 0 0 1-1.8 1.8H6.2a1.8 1.8 0 0 1-1.8-1.8V5.2a1.8 1.8 0 0 1 1.8-1.8z" fill="currentColor" fillOpacity="0.09" />
    <path d="M13.5 3.6v4.6h4.6" strokeOpacity="0.5" />
    <path d="M9.6 12.6L7.5 14.5l2.1 1.9M14.4 12.6l2.1 1.9-2.1 1.9M12.6 12l-1.2 5" />
  </>
));

/** 图文试卷 */
export const FileImage = makeIcon('ExamSheetImageIcon', () => (
  <>
    <path d="M6.2 3.4h7.5l4.5 4.5v11.5a1.8 1.8 0 0 1-1.8 1.8H6.2a1.8 1.8 0 0 1-1.8-1.8V5.2a1.8 1.8 0 0 1 1.8-1.8z" fill="currentColor" fillOpacity="0.09" />
    <path d="M13.5 3.6v4.6h4.6" strokeOpacity="0.5" />
    <circle cx="9.2" cy="11.6" r="1.2" fill="currentColor" fillOpacity="0.3" />
    <path d="M6.4 18.6l3.4-3.3 2.1 2 2.4-2.4 2.4 2.6" />
  </>
));

/** 附件回形针（单色线性） */
export const Paperclip = makeIcon('PaperclipIcon', () => (
  <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57a4 4 0 1 1 5.66 5.66l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
));

/** 已整理完成的档案 */
export const FileCheck2 = makeIcon('DossierDoneIcon', () => (
  <>
    <path d="M6.2 3.4h7.5l4.5 4.5v11.5a1.8 1.8 0 0 1-1.8 1.8H6.2a1.8 1.8 0 0 1-1.8-1.8V5.2a1.8 1.8 0 0 1 1.8-1.8z" fill="currentColor" fillOpacity="0.1" />
    <path d="M13.5 3.6v4.6h4.6" strokeOpacity="0.5" />
    <path d="M8.8 14.3l2.2 2.2 4.2-4.4" />
  </>
));

/** 卷轴上传云端 */
export const UploadCloud = makeIcon('ScrollUploadIcon', () => (
  <>
    <path
      d="M7.2 18.4H6.4a4.1 4.1 0 0 1-.5-8.1 5.6 5.6 0 0 1 10.9-1.2 3.7 3.7 0 0 1 .9 7.3h-.8"
      fill="currentColor"
      fillOpacity="0.09"
    />
    <path d="M12 20.2v-8.4" />
    <path d="M8.8 14.6L12 11.4l3.2 3.2" />
  </>
));

/** 语音包下载 */
export const Download = makeIcon('PackDownloadIcon', () => (
  <>
    <path d="M12 4.2v10.2" />
    <path d="M8.3 11.2L12 14.9l3.7-3.7" />
    <path d="M4.6 16.4v1.8a2 2 0 0 0 2 2h10.8a2 2 0 0 0 2-2v-1.8" fill="currentColor" fillOpacity="0.08" />
  </>
));

/** 层叠卡片 */
export const Layers = makeIcon('StackedCardsIcon', () => (
  <>
    <path d="M12 3.6l8.4 4.3L12 12.2 3.6 7.9 12 3.6z" fill="currentColor" fillOpacity="0.16" />
    <path d="M4.2 12.4L12 16.4l7.8-4" strokeOpacity="0.72" />
    <path d="M4.2 16.4L12 20.4l7.8-4" strokeOpacity="0.45" />
  </>
));

/** 打开文件夹 */
export const FolderOpen = makeIcon('ArchiveFolderOpenIcon', () => (
  <>
    <path d="M3.6 7.2a1.8 1.8 0 0 1 1.8-1.8h4l1.9 2.1h7.3a1.8 1.8 0 0 1 1.8 1.8v1.2H5.5l-1.9 7.8V7.2z" fill="currentColor" fillOpacity="0.1" />
    <path d="M3.6 18.6l2-7.8h15l-2 7.8a1.6 1.6 0 0 1-1.5 1.2H5.1a1.5 1.5 0 0 1-1.5-1.2z" fill="currentColor" fillOpacity="0.14" />
  </>
));

/** 文件夹导入 */
export const FolderInput = makeIcon('ArchiveImportIcon', () => (
  <>
    <path d="M3.8 7a1.8 1.8 0 0 1 1.8-1.8h4.1l1.8 2h7a1.8 1.8 0 0 1 1.8 1.8v8.4a1.8 1.8 0 0 1-1.8 1.8H5.6a1.8 1.8 0 0 1-1.8-1.8V7z" fill="currentColor" fillOpacity="0.09" />
    <path d="M8.5 13.4h6.8M12.6 10.7l2.7 2.7-2.7 2.7" />
  </>
));

/** 文件夹管理 */
export const FolderCog = makeIcon('ArchiveConfigIcon', () => (
  <>
    <path d="M3.8 7a1.8 1.8 0 0 1 1.8-1.8h4.1l1.8 2h7a1.8 1.8 0 0 1 1.8 1.8v3.2" fill="currentColor" fillOpacity="0.09" />
    <path d="M3.8 7v10.2a1.8 1.8 0 0 0 1.8 1.8h6.2" />
    <circle cx="17.2" cy="16.8" r="2.8" fill="currentColor" fillOpacity="0.18" />
    <path d="M17.2 12.8v1.2M17.2 19.6v1.2M13.2 16.8h1.2M20 16.8h1.2" strokeOpacity="0.65" />
  </>
));

/** 本地硬盘缓存 */
export const HardDrive = makeIcon('LocalVaultIcon', () => (
  <>
    <rect x="3.5" y="13.2" width="17" height="6.4" rx="2.2" fill="currentColor" fillOpacity="0.13" />
    <path d="M5.4 13.2l2.1-7.4a1.8 1.8 0 0 1 1.7-1.3h5.6a1.8 1.8 0 0 1 1.7 1.3l2.1 7.4" fill="currentColor" fillOpacity="0.07" />
    <circle cx="7.4" cy="16.4" r="0.9" fill="currentColor" stroke="none" />
    <path d="M13.8 16.4h3.4" strokeOpacity="0.6" />
  </>
));

/** 粘贴剪贴板 */
export const ClipboardPaste = makeIcon('PasteNoteIcon', () => (
  <>
    <path d="M9.2 4.6h5.6a1.2 1.2 0 0 1 1.2 1.2v1H8v-1a1.2 1.2 0 0 1 1.2-1.2z" fill="currentColor" fillOpacity="0.2" />
    <path d="M8 5.8H6a1.8 1.8 0 0 0-1.8 1.8v11a1.8 1.8 0 0 0 1.8 1.8h5.8" />
    <path d="M16 5.8h2a1.8 1.8 0 0 1 1.8 1.8v3.2" />
    <rect x="11.6" y="11.6" width="8.6" height="9" rx="1.8" fill="currentColor" fillOpacity="0.12" />
    <path d="M14.2 15.2h3.4M14.2 17.8h2.4" strokeOpacity="0.6" />
  </>
));

/** 保存落盘 */
export const Save = makeIcon('InkSaveIcon', () => (
  <>
    <path d="M5.4 4.2h10.8l3.6 3.6v10.8a1.6 1.6 0 0 1-1.6 1.6H5.4a1.6 1.6 0 0 1-1.6-1.6V5.8a1.6 1.6 0 0 1 1.6-1.6z" fill="currentColor" fillOpacity="0.1" />
    <rect x="7.8" y="4.2" width="7.2" height="5" rx="1" fill="currentColor" fillOpacity="0.14" />
    <rect x="7.4" y="13.2" width="9.2" height="7" rx="1.2" fill="currentColor" fillOpacity="0.08" />
  </>
));

/* ============================================================================
 * 6. 对话、追问、API 引擎与安全
 * ========================================================================== */

/** 侧栏追问卡片 */
export const MessageSquareText = makeIcon('MarginNoteIcon', () => (
  <>
    <path
      d="M4.2 6.2a2.2 2.2 0 0 1 2.2-2.2h11.2a2.2 2.2 0 0 1 2.2 2.2v8.4a2.2 2.2 0 0 1-2.2 2.2H9.6l-4.2 3.2v-3.2H6.4a2.2 2.2 0 0 1-2.2-2.2V6.2z"
      fill="currentColor"
      fillOpacity="0.1"
    />
    <path d="M8.2 8.8h7.6M8.2 12.2h5.2" strokeOpacity="0.72" />
  </>
));

/** 新建侧栏追问 */
export const MessageSquarePlus = makeIcon('MarginAskAddIcon', () => (
  <>
    <path
      d="M4.2 6.2a2.2 2.2 0 0 1 2.2-2.2h11.2a2.2 2.2 0 0 1 2.2 2.2v8.4a2.2 2.2 0 0 1-2.2 2.2H9.6l-4.2 3.2v-3.2H6.4a2.2 2.2 0 0 1-2.2-2.2V6.2z"
      fill="currentColor"
      fillOpacity="0.1"
    />
    <path d="M12 7.5v5.4M9.3 10.2h5.4" />
  </>
));

/** 困惑问答气泡 */
export const MessageCircleQuestion = makeIcon('InquiryBubbleIcon', () => (
  <>
    <path
      d="M12 3.8c4.6 0 8.2 3.3 8.2 7.6 0 4.3-3.6 7.6-8.2 7.6-1.3 0-2.5-.3-3.6-.8L4.2 19.8l1.2-3.7A7.2 7.2 0 0 1 3.8 11.4c0-4.3 3.6-7.6 8.2-7.6z"
      fill="currentColor"
      fillOpacity="0.1"
    />
    <path d="M9.9 9.4a2.2 2.2 0 0 1 4.2.7c0 1.4-2.1 1.6-2.1 2.9" />
    <circle cx="12" cy="15.7" r="0.85" fill="currentColor" stroke="none" />
  </>
));

/** 疑惑小圆 */
export const HelpCircle = makeIcon('GentleHelpIcon', () => (
  <>
    <circle cx="12" cy="12" r="8.6" fill="currentColor" fillOpacity="0.09" />
    <path d="M9.8 9.5a2.3 2.3 0 0 1 4.4.8c0 1.4-2.2 1.7-2.2 3" />
    <circle cx="12" cy="16.2" r="0.9" fill="currentColor" stroke="none" />
  </>
));

/** 本地神经算力芯片 */
export const Cpu = makeIcon('LocalNeuralCoreIcon', () => (
  <>
    <rect x="6.5" y="6.5" width="11" height="11" rx="2.6" fill="currentColor" fillOpacity="0.12" />
    <path d="M12 9.2l2.3 2.8-2.3 2.8-2.3-2.8L12 9.2z" fill="currentColor" fillOpacity="0.25" />
    <path d="M9.5 3.6v2.6M14.5 3.6v2.6M9.5 17.8v2.6M14.5 17.8v2.6M3.6 9.5h2.6M3.6 14.5h2.6M17.8 9.5h2.6M17.8 14.5h2.6" strokeOpacity="0.6" />
  </>
));

/** 云端人声 */
export const Cloud = makeIcon('CloudVoiceIcon', () => (
  <path
    d="M7.2 18.2h10.2a3.8 3.8 0 0 0 .8-7.5 5.4 5.4 0 0 0-10.5-1.5 4.2 4.2 0 0 0-.5 9z"
    fill="currentColor"
    fillOpacity="0.12"
  />
));

/** 密钥铜匙 */
export const KeyRound = makeIcon('BrassKeyIcon', () => (
  <>
    <circle cx="8.4" cy="12" r="4.2" fill="currentColor" fillOpacity="0.14" />
    <circle cx="8.4" cy="12" r="1.2" fill="currentColor" stroke="none" opacity="0.65" />
    <path d="M12.6 12h7.6M17.2 12v2.8M20 12v2.2" />
  </>
));

/** 识图明眸 */
export const ScanEye = makeIcon('VisionLensIcon', () => (
  <>
    <path d="M4.2 8.2V5.8A1.6 1.6 0 0 1 5.8 4.2h2.4M15.8 4.2h2.4a1.6 1.6 0 0 1 1.6 1.6v2.4M19.8 15.8v2.4a1.6 1.6 0 0 1-1.6 1.6h-2.4M8.2 19.8H5.8a1.6 1.6 0 0 1-1.6-1.6v-2.4" strokeOpacity="0.6" />
    <path d="M6.8 12c1.4-2.2 3.2-3.2 5.2-3.2s3.8 1 5.2 3.2c-1.4 2.2-3.2 3.2-5.2 3.2S8.2 14.2 6.8 12z" fill="currentColor" fillOpacity="0.12" />
    <circle cx="12" cy="12" r="1.6" fill="currentColor" />
  </>
));

/** 守护印盾 */
export const ShieldCheck = makeIcon('PrivacyShieldIcon', () => (
  <>
    <path d="M12 3.4l7.2 2.8v5.5c0 4.6-3 7.6-7.2 9.1-4.2-1.5-7.2-4.5-7.2-9.1V6.2L12 3.4z" fill="currentColor" fillOpacity="0.12" />
    <path d="M9.1 11.9l2.1 2.1 4-4.2" />
  </>
));

/** 学习者肖像 */
export const UserRound = makeIcon('ScholarPortraitIcon', () => (
  <>
    <circle cx="12" cy="8.4" r="3.6" fill="currentColor" fillOpacity="0.15" />
    <path d="M5.2 19.6c1-3.4 3.6-5.2 6.8-5.2s5.8 1.8 6.8 5.2" fill="currentColor" fillOpacity="0.09" />
  </>
));

/** 连通信号 */
export const Wifi = makeIcon('SignalArcIcon', () => (
  <>
    <path d="M4.2 9.8a11.4 11.4 0 0 1 15.6 0" strokeOpacity="0.55" />
    <path d="M7.2 13a7.2 7.2 0 0 1 9.6 0" strokeOpacity="0.8" />
    <path d="M10 16.1a3.1 3.1 0 0 1 4 0" />
    <circle cx="12" cy="18.8" r="1.15" fill="currentColor" stroke="none" />
  </>
));

/** 灵感闪电 */
export const Zap = makeIcon('InsightFlashIcon', () => (
  <path
    d="M13.2 3.2L5.6 13.1h5.8l-1 7.7 8-10.1h-5.8l.6-7.5z"
    fill="currentColor"
    fillOpacity="0.16"
  />
));

/** 已锁定印锁 */
export const Lock = makeIcon('DiaryLockIcon', () => (
  <>
    <rect x="5.4" y="10.6" width="13.2" height="9.4" rx="2.6" fill="currentColor" fillOpacity="0.14" />
    <path d="M8.4 10.6V8a3.6 3.6 0 0 1 7.2 0v2.6" />
    <circle cx="12" cy="14.9" r="1.15" fill="currentColor" stroke="none" />
    <path d="M12 15.9v1.6" strokeOpacity="0.7" />
  </>
));

/* ============================================================================
 * 7. 通用动作、状态、方向与窗口控制
 * ========================================================================== */

/** 纸鹤发送 */
export const Send = makeIcon('OrigamiSendIcon', () => (
  <>
    <path d="M20.2 4.2L3.8 10.6l6.4 2.8 2.8 6.4 7.2-15.6z" fill="currentColor" fillOpacity="0.15" />
    <path d="M20 4.4l-9.8 9" strokeOpacity="0.65" />
  </>
));

/** 笔锋对勾 */
export const Check = makeIcon('CalligraphyCheckIcon', () => (
  <path d="M4.8 12.6l4.6 4.6 9.8-10.2" />
));

/** 印章完成 */
export const CheckCircle2 = makeIcon('SealCheckIcon', () => (
  <>
    <circle cx="12" cy="12" r="8.6" fill="currentColor" fillOpacity="0.12" />
    <path d="M8.4 12.2l2.5 2.5 4.9-5.2" />
  </>
));

/** 提醒小圈 */
export const AlertCircle = makeIcon('GentleAlertIcon', () => (
  <>
    <circle cx="12" cy="12" r="8.6" fill="currentColor" fillOpacity="0.1" />
    <path d="M12 8v4.6" />
    <circle cx="12" cy="15.9" r="0.95" fill="currentColor" stroke="none" />
  </>
));

/** 失败叉圈 */
export const XCircle = makeIcon('SealCrossIcon', () => (
  <>
    <circle cx="12" cy="12" r="8.6" fill="currentColor" fillOpacity="0.1" />
    <path d="M9.2 9.2l5.6 5.6M14.8 9.2l-5.6 5.6" />
  </>
));

/** 时钟记忆 */
export const Clock = makeIcon('StudyClockIcon', () => (
  <>
    <circle cx="12" cy="12" r="8.5" fill="currentColor" fillOpacity="0.09" />
    <path d="M12 7.2v5l3.4 2.1" />
    <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
  </>
));

/** 可见眼睛 */
export const Eye = makeIcon('OpenEyeIcon', () => (
  <>
    <path d="M3.2 12c2.1-3.6 5.1-5.4 8.8-5.4s6.7 1.8 8.8 5.4c-2.1 3.6-5.1 5.4-8.8 5.4S5.3 15.6 3.2 12z" fill="currentColor" fillOpacity="0.09" />
    <circle cx="12" cy="12" r="2.6" fill="currentColor" fillOpacity="0.22" />
  </>
));

/** 隐藏眼睛 */
export const EyeOff = makeIcon('ClosedEyeIcon', () => (
  <>
    <path d="M4.2 10.6c2 3.2 4.6 4.8 7.8 4.8s5.8-1.6 7.8-4.8" />
    <path d="M5.4 5.4l13.2 13.2" strokeOpacity="0.7" />
    <path d="M9 14.8l-.8 2.2M15 14.8l.8 2.2M12 15.4v2.3" strokeOpacity="0.6" />
  </>
));

/** 放大镜检索 */
export const Search = makeIcon('LoupeSearchIcon', () => (
  <>
    <circle cx="10.6" cy="10.6" r="6.3" fill="currentColor" fillOpacity="0.09" />
    <path d="M15.4 15.4l4.8 4.8" strokeWidth={1.9} />
    <path d="M8.3 8.5c.8-.8 1.9-1.1 3-.9" strokeOpacity="0.5" />
  </>
));

/** 画布放大 */
export const ZoomIn = makeIcon('LoupeZoomInIcon', () => (
  <>
    <circle cx="10.6" cy="10.6" r="6.3" fill="currentColor" fillOpacity="0.09" />
    <path d="M15.4 15.4l4.6 4.6" strokeWidth={1.85} />
    <path d="M10.6 7.9v5.4M7.9 10.6h5.4" />
  </>
));

/** 画布缩小 */
export const ZoomOut = makeIcon('LoupeZoomOutIcon', () => (
  <>
    <circle cx="10.6" cy="10.6" r="6.3" fill="currentColor" fillOpacity="0.09" />
    <path d="M15.4 15.4l4.6 4.6" strokeWidth={1.85} />
    <path d="M7.9 10.6h5.4" />
  </>
));

/** 居中适配四隅 */
export const Maximize2 = makeIcon('FitFrameIcon', () => (
  <>
    <path d="M4.5 9V5.8A1.3 1.3 0 0 1 5.8 4.5H9M15 4.5h3.2a1.3 1.3 0 0 1 1.3 1.3V9M19.5 15v3.2a1.3 1.3 0 0 1-1.3 1.3H15M9 19.5H5.8a1.3 1.3 0 0 1-1.3-1.3V15" />
    <circle cx="12" cy="12" r="1.5" fill="currentColor" fillOpacity="0.28" />
  </>
));

/** 删除废纸篓 */
export const Trash2 = makeIcon('PaperBasketIcon', () => (
  <>
    <path d="M4.6 7h14.8M9.2 7V5.2a1.2 1.2 0 0 1 1.2-1.2h3.2a1.2 1.2 0 0 1 1.2 1.2V7" />
    <path d="M6.6 7l1 12.1a1.8 1.8 0 0 0 1.8 1.7h5.2a1.8 1.8 0 0 0 1.8-1.7l1-12.1" fill="currentColor" fillOpacity="0.09" />
    <path d="M10.2 11v5.6M13.8 11v5.6" strokeOpacity="0.58" />
  </>
));

/** 恢复重置 */
export const RotateCcw = makeIcon('RewindArcIcon', () => (
  <>
    <path d="M5.2 9.4A7.6 7.6 0 1 1 6.4 16.8" />
    <path d="M5.2 4.6v4.8h4.8" />
  </>
));

/** 刷新重解析 */
export const RefreshCw = makeIcon('RefreshCycleIcon', () => (
  <>
    <path d="M19.2 10.2A7.4 7.4 0 0 0 6.2 7.2M4.8 13.8a7.4 7.4 0 0 0 13 3" />
    <path d="M19.4 5.6v4.6h-4.6M4.6 18.4v-4.6h4.6" />
  </>
));

/** 外部链接 */
export const ExternalLink = makeIcon('OpenExternalIcon', () => (
  <>
    <path d="M14.2 4.6h5.2v5.2M19.2 4.8L11.4 12.6" />
    <path d="M17.4 13.8v4.2a1.8 1.8 0 0 1-1.8 1.8H6a1.8 1.8 0 0 1-1.8-1.8V8.4A1.8 1.8 0 0 1 6 6.6h4.2" fill="currentColor" fillOpacity="0.08" />
  </>
));

/** 右上直达 */
export const ArrowUpRight = makeIcon('JumpCornerIcon', () => (
  <>
    <path d="M7.2 16.8L16.8 7.2" />
    <path d="M9.6 7.2h7.2v7.2" />
  </>
));

/** 返回左箭 */
export const ArrowLeft = makeIcon('ReturnLeftIcon', () => (
  <>
    <path d="M19 12H5.6" />
    <path d="M10.8 6.8L5.4 12l5.4 5.2" />
  </>
));

/** 前进右箭 */
export const ArrowRight = makeIcon('ForwardRightIcon', () => (
  <>
    <path d="M5 12h13.4" />
    <path d="M13.2 6.8L18.6 12l-5.4 5.2" />
  </>
));

/** 向上发出 */
export const ArrowUp = makeIcon('SendUpIcon', () => (
  <>
    <path d="M12 18.8V5.6" />
    <path d="M6.8 10.6L12 5.4l5.2 5.2" />
  </>
));

/** 向下定位 */
export const ArrowDown = makeIcon('JumpDownIcon', () => (
  <>
    <path d="M12 5.2v13.2" />
    <path d="M6.8 13.4L12 18.6l5.2-5.2" />
  </>
));

/** 图钉置顶 */
export const Pin = makeIcon('PinTackIcon', () => (
  <>
    <path d="M9 4.5h6l-.8 4.4 2.5 2.4v1.5H7.3v-1.5l2.5-2.4L9 4.5z" fill="currentColor" fillOpacity="0.1" />
    <path d="M12 12.8v6.7" />
  </>
));

/** 方向折角 */
export const ChevronDown = makeIcon('FoldDownIcon', () => (
  <path d="M6.4 9.4l5.6 5.4 5.6-5.4" />
));

export const ChevronUp = makeIcon('FoldUpIcon', () => (
  <path d="M6.4 14.6L12 9.2l5.6 5.4" />
));

export const ChevronLeft = makeIcon('FoldLeftIcon', () => (
  <path d="M14.6 6.4L9.2 12l5.4 5.6" />
));

export const ChevronRight = makeIcon('FoldRightIcon', () => (
  <path d="M9.4 6.4L14.8 12l-5.4 5.6" />
));

/** 新增十字 */
export const Plus = makeIcon('AddCrossIcon', () => (
  <path d="M12 5.2v13.6M5.2 12h13.6" />
));

/** 窗口最小化 */
export const Minus = makeIcon('WindowMinIcon', () => (
  <path d="M5.5 12h13" />
));

/** 窗口还原双叠 */
export const Copy = makeIcon('WindowRestoreIcon', () => (
  <>
    <rect x="4.8" y="8.2" width="10.6" height="10.6" rx="2.2" fill="currentColor" fillOpacity="0.1" />
    <path d="M8.6 8.2V6.6a2 2 0 0 1 2-2h6.8a2 2 0 0 1 2 2v6.8a2 2 0 0 1-2 2h-1.8" strokeOpacity="0.72" />
  </>
));

/** 关闭叉号 */
export const X = makeIcon('CloseCrossIcon', () => (
  <path d="M6.4 6.4l11.2 11.2M17.6 6.4L6.4 17.6" />
));

/** 浮窗弹出 */
export const PictureInPicture2 = makeIcon('PopOutFloatIcon', () => (
  <>
    <rect x="3.5" y="4.5" width="17" height="14" rx="2.4" fill="currentColor" fillOpacity="0.06" />
    <rect x="11.2" y="10.2" width="7.2" height="5.6" rx="1.4" fill="currentColor" fillOpacity="0.22" />
  </>
));

/** 停靠右侧栏 */
export const PanelRight = makeIcon('DockRightIcon', () => (
  <>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2.4" fill="currentColor" fillOpacity="0.06" />
    <path d="M14.2 4.8v14.4" />
    <rect x="14.2" y="4.8" width="6" height="14.4" rx="1.2" fill="currentColor" fillOpacity="0.18" stroke="none" />
  </>
));

/** 横向/纵向切换 */
export const ArrowRightLeft = makeIcon('SwapDirectionIcon', () => (
  <>
    <path d="M5.2 8.2h13.6M15.2 4.8l3.6 3.4-3.6 3.4" />
    <path d="M18.8 15.8H5.2M8.8 12.4l-3.6 3.4 3.6 3.4" />
  </>
));

/** 裁切画框 */
export const Crop = makeIcon('WallpaperCropIcon', () => (
  <>
    <path d="M7.2 3.8v12.8a1.2 1.2 0 0 0 1.2 1.2h11.8" />
    <path d="M3.8 7.2h12.8a1.2 1.2 0 0 1 1.2 1.2v11.8" strokeOpacity="0.78" />
  </>
));

/** 同桌共学伙伴 */
export const Users = makeIcon('PeerPartnerIcon', () => (
  <>
    <circle cx="9.2" cy="8.4" r="3" fill="currentColor" fillOpacity="0.14" />
    <path d="M3.8 19a5.4 5.4 0 0 1 10.8 0" />
    <circle cx="16.4" cy="9.4" r="2.3" fill="currentColor" fillOpacity="0.1" />
    <path d="M16.2 14.2a4.3 4.3 0 0 1 4 4.8" />
  </>
));

/** 书院导师 */
export const GraduationCap = makeIcon('MentorCapIcon', () => (
  <>
    <path d="M3.2 9.4L12 5l8.8 4.4L12 13.8 3.2 9.4z" fill="currentColor" fillOpacity="0.16" />
    <path d="M6.6 11.4v4.2c0 1.7 2.4 3 5.4 3s5.4-1.3 5.4-3v-4.2" />
    <path d="M20.2 10.2v5.2" />
  </>
));

/** 更多菜单 */
export const MoreHorizontal = makeIcon('MoreDotsIcon', () => (
  <>
    <circle cx="6" cy="12" r="1.35" fill="currentColor" />
    <circle cx="12" cy="12" r="1.35" fill="currentColor" />
    <circle cx="18" cy="12" r="1.35" fill="currentColor" />
  </>
));

/** 舒芊直接对话气泡 */
export const MessageCircle = makeIcon('DirectChatBubbleIcon', () => (
  <>
    <path
      d="M4.6 11.4a7.4 7.4 0 1 1 3.7 6.4l-3.7 1.1 1.1-3.5a7.3 7.3 0 0 1-1.1-4z"
      fill="currentColor"
      fillOpacity="0.11"
    />
    <path d="M9.4 11.4h.1M12.1 11.4h.1M14.8 11.4h.1" strokeWidth={2.1} />
  </>
));

/** 编辑 / 重命名 */
export const Pencil = makeIcon('EditQuillIcon', () => (
  <>
    <path d="M14.8 5.2l4 4L9.2 18.8H5.2v-4L14.8 5.2z" fill="currentColor" fillOpacity="0.1" />
    <path d="M12.9 7.1l4 4" strokeOpacity="0.7" />
  </>
));

/** 导出笔记文档 */
export const FileDown = makeIcon('ExportNoteIcon', () => (
  <>
    <path
      d="M6.2 3.8h7.4l4.2 4.2v11.2a1.8 1.8 0 0 1-1.8 1.8H6.2a1.8 1.8 0 0 1-1.8-1.8V5.6a1.8 1.8 0 0 1 1.8-1.8z"
      fill="currentColor"
      fillOpacity="0.08"
    />
    <path d="M13.6 3.8V8h4.2" />
    <path d="M12 11.2v5.4M9.6 14.3L12 16.7l2.4-2.4" />
  </>
));

/** 展开/收起左侧会话栏 */
export const PanelLeft = makeIcon('DockLeftIcon', () => (
  <>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2.4" fill="currentColor" fillOpacity="0.06" />
    <path d="M9.6 4.8v14.4" />
    <rect x="3.8" y="4.8" width="5.8" height="14.4" rx="1.2" fill="currentColor" fillOpacity="0.18" stroke="none" />
  </>
));

/** 局域网配对二维码 */
export const QrCode = makeIcon('LanQrSealIcon', () => (
  <>
    <rect x="3.8" y="3.8" width="6.2" height="6.2" rx="1.3" fill="currentColor" fillOpacity="0.14" />
    <rect x="14" y="3.8" width="6.2" height="6.2" rx="1.3" fill="currentColor" fillOpacity="0.14" />
    <rect x="3.8" y="14" width="6.2" height="6.2" rx="1.3" fill="currentColor" fillOpacity="0.14" />
    <rect x="6" y="6" width="1.8" height="1.8" fill="currentColor" stroke="none" />
    <rect x="16.2" y="6" width="1.8" height="1.8" fill="currentColor" stroke="none" />
    <rect x="6" y="16.2" width="1.8" height="1.8" fill="currentColor" stroke="none" />
    <path d="M14 14h2.5v2.5M19.8 14v2.2M14 19.8h2.2M17.5 18.2h2.3v1.6" />
  </>
));

/** 手机端同步终端 */
export const Smartphone = makeIcon('MobileHandsetIcon', () => (
  <>
    <rect x="6.6" y="3.2" width="10.8" height="17.6" rx="2.4" fill="currentColor" fillOpacity="0.09" />
    <path d="M10.4 6.2h3.2" strokeOpacity="0.55" />
    <circle cx="12" cy="17.6" r="0.95" fill="currentColor" stroke="none" />
  </>
));

/** 镜头扫码 */
export const Camera = makeIcon('LensCameraIcon', () => (
  <>
    <path
      d="M4.2 8.6a2 2 0 0 1 2-2h2.1l1.2-1.8h5l1.2 1.8h2.1a2 2 0 0 1 2 2v8.2a2 2 0 0 1-2 2H6.2a2 2 0 0 1-2-2V8.6z"
      fill="currentColor"
      fillOpacity="0.09"
    />
    <circle cx="12" cy="12.8" r="3.1" fill="currentColor" fillOpacity="0.16" />
  </>
));
