import {
  AppLanguage,
  AppearanceSettings,
  CardCornerStyle,
  CardEdgeStyle,
  ContentWidthMode,
  CustomThemePreset,
  FontFamilyId,
  FontScale,
  FontWeightLevel,
  PageTransitionMs,
  TextContrastLevel,
  ThemePresetId,
  UiLayoutStyle,
  UiStyleProfile,
} from '../types';

export interface ThemePalette {
  id: Exclude<ThemePresetId, 'custom'>;
  name: string;
  emoji: string;
  mode: 'day' | 'night';
  isDark: boolean;
  tagline: string;
  fxHint: string;
  bgImage?: string;
  mobileBgImage?: string;
  previewSwatches: [string, string, string];
  vars: {
    paper: string;
    paperDeep: string;
    sheet: string;
    sheetHover: string;
    rule: string;
    ruleSoft: string;
    ruleCrisp: string;
    ruleBold: string;
    btnBorder: string;
    ink: string;
    ink2: string;
    ink3: string;
    accent: string;
    accentHover: string;
    accentOn: string;
    accentSoft: string;
    accentBorder: string;
    marker: string;
    markerSoft: string;
    ok: string;
    okSoft: string;
    okBorder: string;
    err: string;
    errSoft: string;
    errBorder: string;
    glowA: string;
    glowB: string;
    patternInk: string;
    cardRadius: string;
    cardShadow: string;
    veilCss: string;
  };
}

export interface FontFamilyPreset {
  id: FontFamilyId;
  name: string;
  badge: string;
  sample: string;
  cssFamily: string;
  webCssUrl?: string;
  fallbackWebCssUrl?: string;
}

export const DEFAULT_APPEARANCE: Required<
  Pick<
    AppearanceSettings,
    | 'themeId'
    | 'patternId'
    | 'fontScale'
    | 'fontFamily'
    | 'fontWeight'
    | 'language'
    | 'transitionMs'
    | 'cardEdgeStyle'
    | 'cardCornerStyle'
    | 'textContrast'
    | 'hideExploreInspirations'
    | 'bgOpacity'
    | 'cardAlpha'
    | 'ambientMotion'
    | 'uiVersion'
    | 'uiLayoutStyle'
    | 'contentWidth'
  >
> = {
  themeId: 'journal',
  patternId: 'theme-art',
  fontScale: 'compact',
  fontFamily: 'wenkai',
  fontWeight: 600,
  language: 'zh-CN',
  transitionMs: 680,
  cardEdgeStyle: 'soft',
  cardCornerStyle: 'rounded',
  textContrast: 'standard',
  hideExploreInspirations: true,
  bgOpacity: 100,
  cardAlpha: 50,
  ambientMotion: true,
  uiVersion: 4,
  uiLayoutStyle: 'clean4a',
  contentWidth: 'wide',
};

export const MOBILE_DEFAULT_APPEARANCE: AppearanceSettings = {
  ...DEFAULT_APPEARANCE,
};

export const THEME_PRESETS: ThemePalette[] = [
  {
    id: 'journal',
    name: '书院植物手账',
    emoji: '🍂',
    mode: 'day',
    isDark: false,
    tagline: '翻开书本 × 夹页银杏书签 · 陶土书签折带与手账双线卡',
    fxHint: '轻缓飘落的银杏书签叶影',
    bgImage: './backgrounds/journal-bookmark.jpg',
    mobileBgImage: './backgrounds/mobile/journal-mobile.jpg',
    previewSwatches: ['#F6EFE4', '#B4603E', '#EBD49E'],
    vars: {
      paper: '#F6EFE4',
      paperDeep: '#ECE1D0',
      sheet: '#FFFCF6',
      sheetHover: '#FAF3E7',
      rule: '#DFD2BF',
      ruleSoft: '#EAE0D0',
      ruleCrisp: 'rgba(154, 128, 96, 0.58)',
      ruleBold: 'rgba(132, 102, 68, 0.84)',
      btnBorder: 'rgba(144, 115, 80, 0.72)',
      ink: '#2D241D',
      ink2: '#665749',
      ink3: '#958474',
      accent: '#B4603E',
      accentHover: '#96492B',
      accentOn: '#FFFFFF',
      accentSoft: '#F8E9E0',
      accentBorder: '#DFB7A2',
      marker: '#F3CE72',
      markerSoft: '#FCF1CE',
      ok: '#4C7E62',
      okSoft: '#E9F3EC',
      okBorder: '#B9D6C3',
      err: '#C05647',
      errSoft: '#FBECE9',
      errBorder: '#ECC2BA',
      glowA: 'rgba(232, 200, 146, 0.14)',
      glowB: 'rgba(180, 96, 62, 0.08)',
      patternInk: '#8A7055',
      cardRadius: '16px',
      cardShadow: '4px 5px 0 rgba(162, 136, 102, 0.24), 0 10px 24px rgba(66, 48, 30, 0.07)',
      veilCss: 'radial-gradient(ellipse 56% 58% at 46% 48%, rgba(252, 248, 241, 0.18), transparent 72%)',
    },
  },
  {
    id: 'saltblue',
    name: '海盐奶油晴空',
    emoji: '☁️',
    mode: 'day',
    isDark: false,
    tagline: '线条晴空标杆 · 云海与纸飞机，清透晴空信笺卡',
    fxHint: '云影缓慢横飘与纸飞机轻滑',
    bgImage: './backgrounds/salt-blue.jpg',
    mobileBgImage: './backgrounds/mobile/saltblue-mobile.jpg',
    previewSwatches: ['#EAF3FA', '#5282B0', '#F3D27B'],
    vars: {
      paper: '#EAF3FA',
      paperDeep: '#DDEBF6',
      sheet: '#FCFEFF',
      sheetHover: '#F3F9FD',
      rule: '#CFE0EE',
      ruleSoft: '#E1ECF5',
      ruleCrisp: 'rgba(98, 144, 186, 0.56)',
      ruleBold: 'rgba(72, 122, 170, 0.80)',
      btnBorder: 'rgba(84, 134, 180, 0.70)',
      ink: '#223445',
      ink2: '#526A80',
      ink3: '#8197AC',
      accent: '#5282B0',
      accentHover: '#3C6B97',
      accentOn: '#FFFFFF',
      accentSoft: '#E5F0F9',
      accentBorder: '#ACCBE4',
      marker: '#F4D57B',
      markerSoft: '#FDF3D3',
      ok: '#467E6F',
      okSoft: '#E6F3EF',
      okBorder: '#B4D6CB',
      err: '#BF6059',
      errSoft: '#F9ECEA',
      errBorder: '#E8C2BF',
      glowA: 'rgba(130, 178, 218, 0.14)',
      glowB: 'rgba(243, 210, 123, 0.10)',
      patternInk: '#5E7C98',
      cardRadius: '20px',
      cardShadow: '0 2px 0 rgba(82, 130, 176, 0.18), 0 10px 24px rgba(56, 94, 132, 0.09)',
      veilCss: 'radial-gradient(ellipse 58% 60% at 44% 46%, rgba(248, 252, 255, 0.16), transparent 72%)',
    },
  },
  {
    id: 'nature',
    name: '森光书窗',
    emoji: '🌿',
    mode: 'day',
    isDark: false,
    tagline: '雾青细线桉叶窗框与小雀晨光 · 植物标本角花卡',
    fxHint: '斜洒晨光束轻晃与浮叶飘落',
    bgImage: './backgrounds/nature-lineart.jpg',
    mobileBgImage: './backgrounds/mobile/nature-mobile.jpg',
    previewSwatches: ['#EDF4EC', '#447B59', '#EBD89A'],
    vars: {
      paper: '#EDF4EC',
      paperDeep: '#DFEAE0',
      sheet: '#FCFEFA',
      sheetHover: '#F3F9F2',
      rule: '#CDDCCC',
      ruleSoft: '#DFEAE0',
      ruleCrisp: 'rgba(82, 126, 91, 0.50)',
      ruleBold: 'rgba(58, 108, 70, 0.78)',
      btnBorder: 'rgba(68, 118, 80, 0.68)',
      ink: '#223024',
      ink2: '#4D6350',
      ink3: '#7C9380',
      accent: '#447B59',
      accentHover: '#316344',
      accentOn: '#FFFFFF',
      accentSoft: '#E2F1E6',
      accentBorder: '#9EC8AC',
      marker: '#F2D378',
      markerSoft: '#FCF2D0',
      ok: '#3F7958',
      okSoft: '#E4F3EA',
      okBorder: '#AED3BC',
      err: '#BE5C4F',
      errSoft: '#FBECE9',
      errBorder: '#EBC2BC',
      glowA: 'rgba(130, 184, 146, 0.14)',
      glowB: 'rgba(235, 216, 154, 0.12)',
      patternInk: '#5E8066',
      cardRadius: '18px',
      cardShadow: '0 2px 0 rgba(68, 110, 78, 0.16), 0 10px 24px rgba(42, 70, 48, 0.09)',
      veilCss: 'radial-gradient(ellipse 56% 60% at 46% 48%, rgba(250, 253, 248, 0.16), transparent 72%)',
    },
  },
  {
    id: 'prince-day',
    name: '小王子 · 晨光星途',
    emoji: '👑',
    mode: 'day',
    isDark: false,
    tagline: '水彩钢笔绘本 · B612 小行星、路灯与晨星，烫金星角手账卡',
    fxHint: '路灯暖晕呼吸、星芒微闪与流星',
    bgImage: './backgrounds/prince-morning.jpg',
    mobileBgImage: './backgrounds/mobile/prince-day-mobile.jpg',
    previewSwatches: ['#FBF4E6', '#C78436', '#7BA5C9'],
    vars: {
      paper: '#FBF4E6',
      paperDeep: '#F2E7D2',
      sheet: '#FFFDF7',
      sheetHover: '#FAF2E1',
      rule: '#E4D5BB',
      ruleSoft: '#EFE4CE',
      ruleCrisp: 'rgba(176, 134, 82, 0.54)',
      ruleBold: 'rgba(154, 108, 52, 0.80)',
      btnBorder: 'rgba(164, 118, 62, 0.70)',
      ink: '#3A2B1C',
      ink2: '#6E5A44',
      ink3: '#9E8970',
      accent: '#C78436',
      accentHover: '#A66A24',
      accentOn: '#FFFFFF',
      accentSoft: '#FBF0DB',
      accentBorder: '#E6C288',
      marker: '#F4CE6A',
      markerSoft: '#FDF2CE',
      ok: '#4C7E62',
      okSoft: '#E9F3EC',
      okBorder: '#B9D6C3',
      err: '#C05647',
      errSoft: '#FBECE9',
      errBorder: '#ECC2BA',
      glowA: 'rgba(244, 206, 120, 0.16)',
      glowB: 'rgba(123, 165, 201, 0.11)',
      patternInk: '#9B7D56',
      cardRadius: '18px',
      cardShadow: '0 2px 0 rgba(199, 132, 54, 0.20), 0 10px 24px rgba(102, 72, 34, 0.08)',
      veilCss: 'radial-gradient(ellipse 56% 58% at 46% 48%, rgba(255, 251, 242, 0.16), transparent 72%)',
    },
  },
  {
    id: 'cosmos',
    name: '宇宙星空',
    emoji: '🌌',
    mode: 'night',
    isDark: true,
    tagline: '黑夜模式 · 午夜靛蓝与香槟金线条星图，星象仪角标卡',
    fxHint: '星芒微闪烁与偶发流星划过',
    bgImage: './backgrounds/night-cosmos.svg',
    mobileBgImage: './backgrounds/mobile/cosmos-mobile.jpg',
    previewSwatches: ['#101627', '#DFC07A', '#7E98C9'],
    vars: {
      paper: '#101627',
      paperDeep: '#18223A',
      sheet: '#161F36',
      sheetHover: '#1D2946',
      rule: 'rgba(164, 186, 232, 0.24)',
      ruleSoft: 'rgba(164, 186, 232, 0.15)',
      ruleCrisp: 'rgba(182, 200, 238, 0.36)',
      ruleBold: 'rgba(218, 192, 132, 0.56)',
      btnBorder: 'rgba(186, 202, 238, 0.44)',
      ink: '#EDF2FB',
      ink2: '#B5C2DC',
      ink3: '#8091B2',
      accent: '#DFC07A',
      accentHover: '#EED494',
      accentOn: '#121826',
      accentSoft: 'rgba(223, 192, 122, 0.16)',
      accentBorder: 'rgba(223, 192, 122, 0.42)',
      marker: '#DFC07A',
      markerSoft: 'rgba(223, 192, 122, 0.20)',
      ok: '#6EC89E',
      okSoft: 'rgba(110, 200, 158, 0.16)',
      okBorder: 'rgba(110, 200, 158, 0.38)',
      err: '#F0887C',
      errSoft: 'rgba(240, 136, 124, 0.16)',
      errBorder: 'rgba(240, 136, 124, 0.38)',
      glowA: 'rgba(98, 132, 204, 0.14)',
      glowB: 'rgba(223, 192, 122, 0.08)',
      patternInk: '#93AEDB',
      cardRadius: '18px',
      cardShadow: '0 10px 30px rgba(4, 8, 20, 0.42)',
      veilCss: 'radial-gradient(ellipse 56% 58% at 48% 50%, rgba(16, 22, 39, 0.22), transparent 74%)',
    },
  },
  {
    id: 'whale',
    name: '深海蓝鲸',
    emoji: '🐋',
    mode: 'night',
    isDark: true,
    tagline: '黑夜模式 · 深海靛蓝与冰青细线蓝鲸，潜望水波柔光卡',
    fxHint: '两侧轻缓上升的透明深海气泡流',
    bgImage: './backgrounds/night-whale.jpg',
    mobileBgImage: './backgrounds/mobile/whale-mobile.jpg',
    previewSwatches: ['#0C1926', '#68C2D6', '#98D4E2'],
    vars: {
      paper: '#0C1926',
      paperDeep: '#132638',
      sheet: '#112436',
      sheetHover: '#173046',
      rule: 'rgba(128, 204, 224, 0.24)',
      ruleSoft: 'rgba(128, 204, 224, 0.14)',
      ruleCrisp: 'rgba(136, 212, 232, 0.36)',
      ruleBold: 'rgba(120, 204, 226, 0.56)',
      btnBorder: 'rgba(130, 208, 228, 0.44)',
      ink: '#E7F5FA',
      ink2: '#A8CBD8',
      ink3: '#739BAC',
      accent: '#68C2D6',
      accentHover: '#84D3E4',
      accentOn: '#081822',
      accentSoft: 'rgba(104, 194, 214, 0.16)',
      accentBorder: 'rgba(104, 194, 214, 0.42)',
      marker: '#8AD4E4',
      markerSoft: 'rgba(104, 194, 214, 0.20)',
      ok: '#68CDA8',
      okSoft: 'rgba(104, 205, 168, 0.16)',
      okBorder: 'rgba(104, 205, 168, 0.38)',
      err: '#F0887C',
      errSoft: 'rgba(240, 136, 124, 0.16)',
      errBorder: 'rgba(240, 136, 124, 0.38)',
      glowA: 'rgba(78, 178, 206, 0.14)',
      glowB: 'rgba(130, 214, 224, 0.08)',
      patternInk: '#78BFD2',
      cardRadius: '20px',
      cardShadow: '0 10px 30px rgba(3, 10, 18, 0.45)',
      veilCss: 'radial-gradient(ellipse 56% 58% at 46% 50%, rgba(12, 25, 38, 0.20), transparent 74%)',
    },
  },
  {
    id: 'meadow',
    name: '仲夏月野',
    emoji: '✨',
    mode: 'night',
    isDark: true,
    tagline: '黑夜模式 · 仲夏月夜草坪、星河与流萤，萤火暖金草叶夜读卡',
    fxHint: '月夜草坪飘游的蜜金萤火虫与繁星轻眨',
    bgImage: './backgrounds/night-meadow.jpg',
    mobileBgImage: './backgrounds/mobile/meadow-mobile.jpg',
    previewSwatches: ['#0F1A28', '#F0CE74', '#6EAB95'],
    vars: {
      paper: '#0F1A28',
      paperDeep: '#162638',
      sheet: '#132234',
      sheetHover: '#1B2E45',
      rule: 'rgba(154, 196, 208, 0.23)',
      ruleSoft: 'rgba(154, 196, 208, 0.14)',
      ruleCrisp: 'rgba(220, 196, 128, 0.36)',
      ruleBold: 'rgba(240, 206, 116, 0.56)',
      btnBorder: 'rgba(182, 210, 222, 0.44)',
      ink: '#EEF4F8',
      ink2: '#B2C6D4',
      ink3: '#7C96A8',
      accent: '#F0CE74',
      accentHover: '#F9DD8F',
      accentOn: '#101A24',
      accentSoft: 'rgba(240, 206, 116, 0.16)',
      accentBorder: 'rgba(240, 206, 116, 0.44)',
      marker: '#F0CE74',
      markerSoft: 'rgba(240, 206, 116, 0.20)',
      ok: '#78CCA4',
      okSoft: 'rgba(120, 204, 164, 0.16)',
      okBorder: 'rgba(120, 204, 164, 0.38)',
      err: '#EE8878',
      errSoft: 'rgba(238, 136, 120, 0.16)',
      errBorder: 'rgba(238, 136, 120, 0.38)',
      glowA: 'rgba(240, 206, 116, 0.12)',
      glowB: 'rgba(104, 174, 152, 0.12)',
      patternInk: '#93BAC4',
      cardRadius: '18px',
      cardShadow: '0 10px 30px rgba(4, 10, 18, 0.46)',
      veilCss: 'radial-gradient(ellipse 56% 58% at 46% 50%, rgba(15, 26, 40, 0.20), transparent 74%)',
    },
  },
  {
    id: 'prince-night',
    name: '小王子 · 午夜点灯人',
    emoji: '🪐',
    mode: 'night',
    isDark: true,
    tagline: '黑夜模式 · 午夜星空、小行星与路灯，鎏金星角童话夜读卡',
    fxHint: '琥珀路灯暖晕、香槟金星芒与划空流星',
    bgImage: './backgrounds/prince-midnight.jpg',
    mobileBgImage: './backgrounds/mobile/prince-night-mobile.jpg',
    previewSwatches: ['#11192E', '#E8C068', '#8AA8D6'],
    vars: {
      paper: '#11192E',
      paperDeep: '#182440',
      sheet: '#16213B',
      sheetHover: '#1E2C4D',
      rule: 'rgba(170, 192, 236, 0.24)',
      ruleSoft: 'rgba(170, 192, 236, 0.15)',
      ruleCrisp: 'rgba(186, 204, 240, 0.36)',
      ruleBold: 'rgba(232, 192, 104, 0.58)',
      btnBorder: 'rgba(196, 210, 240, 0.44)',
      ink: '#F0F3FA',
      ink2: '#B9C5DE',
      ink3: '#8393B5',
      accent: '#E8C068',
      accentHover: '#F5D282',
      accentOn: '#151C2E',
      accentSoft: 'rgba(232, 192, 104, 0.16)',
      accentBorder: 'rgba(232, 192, 104, 0.44)',
      marker: '#E8C068',
      markerSoft: 'rgba(232, 192, 104, 0.22)',
      ok: '#6EC89E',
      okSoft: 'rgba(110, 200, 158, 0.16)',
      okBorder: 'rgba(110, 200, 158, 0.38)',
      err: '#F0887C',
      errSoft: 'rgba(240, 136, 124, 0.16)',
      errBorder: 'rgba(240, 136, 124, 0.38)',
      glowA: 'rgba(232, 192, 104, 0.13)',
      glowB: 'rgba(110, 148, 214, 0.11)',
      patternInk: '#A3B8DF',
      cardRadius: '18px',
      cardShadow: '0 10px 30px rgba(4, 8, 22, 0.46)',
      veilCss: 'radial-gradient(ellipse 56% 58% at 46% 50%, rgba(17, 25, 46, 0.20), transparent 74%)',
    },
  },
];

/**
 * 8 most beloved reading & note-taking fonts (first 4 shown by default, rest via expand).
 */
export const FONT_FAMILY_PRESETS: FontFamilyPreset[] = [
  {
    id: 'system',
    name: '清雅默认',
    badge: '现代均衡',
    sample: '舒展心绪，步步弄懂',
    cssFamily:
      "'PingFang SC', 'Microsoft YaHei UI', 'Noto Sans SC', 'Segoe UI', 'Hiragino Sans', 'Malgun Gothic', system-ui, sans-serif",
  },
  {
    id: 'wenkai',
    name: '霞鹜文楷',
    badge: '治愈手写人气榜 #1',
    sample: '温润书卷，温柔伴读',
    cssFamily:
      "'LXGW WenKai Screen', 'LXGW WenKai', 'Microsoft YaHei UI', 'PingFang SC', 'STKaiti', 'KaiTi', serif",
    webCssUrl: 'https://s4.zstatic.net/ajax/libs/lxgw-wenkai-screen-webfont/1.7.0/style.min.css',
    fallbackWebCssUrl: 'https://cdn.jsdelivr.net/npm/lxgw-wenkai-screen-webfont@1.7.0/style.css',
  },
  {
    id: 'noto-serif',
    name: '思源宋体',
    badge: '典雅纸书衬线',
    sample: '纸书沉静，深读首选',
    cssFamily:
      "'Source Han Serif SC', 'Noto Serif SC', 'STSong', 'SimSun', 'Georgia', serif",
  },
  {
    id: 'noto-sans',
    name: '思源黑体',
    badge: '严谨清晰百搭',
    sample: '结构利落，久看不累',
    cssFamily:
      "'Noto Sans SC', 'Source Han Sans SC', 'Microsoft YaHei UI', 'Segoe UI', sans-serif",
  },
  {
    id: 'yahei',
    name: '微软雅黑',
    badge: '经典国民屏幕字',
    sample: '清晰稳重，熟悉安心',
    cssFamily: "'Microsoft YaHei UI', 'Microsoft YaHei', 'Segoe UI', sans-serif",
  },
  {
    id: 'fangsong',
    name: '雅致仿宋',
    badge: '古典文人手札',
    sample: '纤秀古朴，书信韵味',
    cssFamily: "'STFangsong', 'FangSong', 'FangSong_GB2312', 'Georgia', serif",
  },
  {
    id: 'youyuan',
    name: '软萌幼圆',
    badge: '奶油圆润亲和',
    sample: '圆滚可爱，轻松解压',
    cssFamily: "'YouYuan', 'STYuanti', 'Hiragino Maru Gothic ProN', 'Microsoft YaHei UI', sans-serif",
  },
  {
    id: 'dengxian',
    name: '轻盈等线',
    badge: '纤细清爽笔记',
    sample: '轻快透气，简洁笔记',
    cssFamily: "'DengXian', 'STXihei', 'Segoe UI', sans-serif",
  },
];

export const FONT_WEIGHT_PRESETS: Array<{
  weight: FontWeightLevel;
  name: string;
}> = [
  { weight: 300, name: '纤细 300' },
  { weight: 400, name: '常规 400' },
  { weight: 500, name: '适中 500' },
  { weight: 600, name: '偏粗 600' },
];

export const TRANSITION_PRESETS: Array<{
  ms: PageTransitionMs;
  name: string;
  desc: string;
}> = [
  { ms: 280, name: '280ms 轻快', desc: '干脆利落，快速切换' },
  { ms: 480, name: '480ms 柔缓', desc: '柔和淡入，不急不躁' },
  { ms: 680, name: '680ms 慢境', desc: '如轻翻书页般舒缓渐入（默认）' },
];

export const CARD_EDGE_PRESETS: Array<{
  id: CardEdgeStyle;
  name: string;
  desc: string;
}> = [
  { id: 'soft', name: '细边', desc: '1px 轻量纸张分界' },
  { id: 'crisp', name: '清晰描边', desc: '1.5px 柔和显眼边界' },
  { id: 'bold', name: '手账浓边', desc: '2px 分明手账立体轮廓（默认）' },
];

export const FONT_SCALES: Array<{
  id: FontScale;
  name: string;
  basePx: number;
  desc: string;
}> = [
  { id: 'compact', name: '标准精简', basePx: 15, desc: '同屏容纳更多内容' },
  { id: 'comfortable', name: '舒适阅读（推荐）', basePx: 16, desc: '舒朗护眼，久读不费力' },
  { id: 'large', name: '宽松大字', basePx: 17.5, desc: '大字号高行距，阅读零压力' },
];

const LEGACY_THEME_MAP: Record<string, ThemePresetId> = {
  'warm-paper': 'journal',
  'cream-blue': 'saltblue',
  'celadon-ink': 'nature',
  'dusk-oat': 'prince-day',
  kawaii: 'prince-day',
  firefly: 'meadow',
  minimal: 'journal',
};

export function mapThemeId(rawId?: string): ThemePresetId {
  if (!rawId) return DEFAULT_APPEARANCE.themeId;
  if (rawId === 'custom') return 'custom';
  if (THEME_PRESETS.some((t) => t.id === rawId)) return rawId as ThemePresetId;
  return LEGACY_THEME_MAP[rawId] || DEFAULT_APPEARANCE.themeId;
}

function normalizeCustomColors(
  raw?: Partial<{ paper: string; sheet: string; accent: string; ink?: string; border?: string }>
): { paper: string; sheet: string; accent: string; ink?: string; border?: string } {
  return {
    paper: raw?.paper || '#F7F1E7',
    sheet: raw?.sheet || '#FFFCF6',
    accent: raw?.accent || '#B4603E',
    ...(typeof raw?.ink === 'string' && raw.ink.trim() ? { ink: raw.ink.trim() } : {}),
    ...(typeof raw?.border === 'string' && raw.border.trim() ? { border: raw.border.trim() } : {}),
  };
}

function normalizeStyleFields(raw?: Partial<AppearanceSettings>) {
  const themeId = mapThemeId(raw?.themeId);
  const transitionMs: PageTransitionMs =
    raw?.transitionMs === 280 || raw?.transitionMs === 480 || raw?.transitionMs === 680
      ? raw.transitionMs
      : DEFAULT_APPEARANCE.transitionMs;
  const cardEdgeStyle: CardEdgeStyle =
    raw?.cardEdgeStyle === 'soft' || raw?.cardEdgeStyle === 'crisp' || raw?.cardEdgeStyle === 'bold'
      ? raw.cardEdgeStyle
      : DEFAULT_APPEARANCE.cardEdgeStyle;
  const cardCornerStyle: CardCornerStyle =
    raw?.cardCornerStyle === 'sharp' || raw?.cardCornerStyle === 'rounded'
      ? raw.cardCornerStyle
      : DEFAULT_APPEARANCE.cardCornerStyle;
  const textContrast: TextContrastLevel =
    raw?.textContrast === 'soft' ||
    raw?.textContrast === 'standard' ||
    raw?.textContrast === 'high' ||
    raw?.textContrast === 'ultra'
      ? raw.textContrast
      : DEFAULT_APPEARANCE.textContrast;
  const hideExploreInspirations =
    typeof raw?.hideExploreInspirations === 'boolean'
      ? raw.hideExploreInspirations
      : DEFAULT_APPEARANCE.hideExploreInspirations;
  const bgOpacity =
    typeof raw?.bgOpacity === 'number' && !Number.isNaN(raw.bgOpacity)
      ? Math.max(0, Math.min(100, Math.round(raw.bgOpacity)))
      : DEFAULT_APPEARANCE.bgOpacity;
  const cardAlpha =
    typeof raw?.cardAlpha === 'number' && !Number.isNaN(raw.cardAlpha)
      ? Math.max(0, Math.min(100, Math.round(raw.cardAlpha)))
      : DEFAULT_APPEARANCE.cardAlpha;
  const ambientMotion =
    typeof raw?.ambientMotion === 'boolean' ? raw.ambientMotion : DEFAULT_APPEARANCE.ambientMotion;
  const contentWidth: ContentWidthMode =
    raw?.contentWidth === 'standard' || raw?.contentWidth === 'wide' || raw?.contentWidth === 'full'
      ? raw.contentWidth
      : DEFAULT_APPEARANCE.contentWidth;
  const fontScale: FontScale =
    raw?.fontScale === 'compact' || raw?.fontScale === 'comfortable' || raw?.fontScale === 'large'
      ? raw.fontScale
      : DEFAULT_APPEARANCE.fontScale;
  const fontFamily: FontFamilyId =
    raw?.fontFamily && FONT_FAMILY_PRESETS.some((f) => f.id === raw.fontFamily)
      ? raw.fontFamily
      : DEFAULT_APPEARANCE.fontFamily;
  const fontWeight: FontWeightLevel =
    raw?.fontWeight === 300 || raw?.fontWeight === 400 || raw?.fontWeight === 500 || raw?.fontWeight === 600
      ? raw.fontWeight
      : DEFAULT_APPEARANCE.fontWeight;
  return {
    themeId,
    patternId: 'theme-art' as const,
    fontScale,
    fontFamily,
    fontWeight,
    transitionMs,
    cardEdgeStyle,
    cardCornerStyle,
    textContrast,
    hideExploreInspirations,
    bgOpacity,
    cardAlpha,
    ambientMotion,
    contentWidth,
    customBgDataUrl: typeof raw?.customBgDataUrl === 'string' ? raw.customBgDataUrl : '',
    customBgName: typeof raw?.customBgName === 'string' ? raw.customBgName : '',
    customColors: normalizeCustomColors(raw?.customColors),
    activeCustomThemeId: typeof raw?.activeCustomThemeId === 'string' ? raw.activeCustomThemeId : '',
  };
}

/**
 * Snapshots only the per-style surface/texture fields (P2) into a portable profile.
 */
export function extractStyleProfile(appearance: AppearanceSettings): UiStyleProfile {
  const fields = normalizeStyleFields(appearance);
  return {
    cardCornerStyle: fields.cardCornerStyle,
    cardEdgeStyle: fields.cardEdgeStyle,
    cardAlpha: fields.cardAlpha,
    bgOpacity: fields.bgOpacity,
    transitionMs: fields.transitionMs,
    ambientMotion: fields.ambientMotion,
  };
}

/**
 * Validates and normalizes a stored per-style surface/texture profile (including legacy 17-field entries).
 */
export function normalizeStyleProfile(raw: unknown): UiStyleProfile | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  return extractStyleProfile(raw as AppearanceSettings);
}

export function normalizeAppearance(raw?: Partial<AppearanceSettings>): AppearanceSettings {
  const baseFields = normalizeStyleFields(raw);
  const { themeId } = baseFields;
  const uiLayoutStyle: UiLayoutStyle =
    raw?.uiLayoutStyle === 'classic' || raw?.uiLayoutStyle === 'clean4a'
      ? raw.uiLayoutStyle
      : DEFAULT_APPEARANCE.uiLayoutStyle;
  const rawBackup = raw?.classicSurfaceBackup;
  const classicSurfaceBackup =
    rawBackup &&
    typeof rawBackup === 'object' &&
    (rawBackup.cardEdgeStyle === 'soft' ||
      rawBackup.cardEdgeStyle === 'crisp' ||
      rawBackup.cardEdgeStyle === 'bold') &&
    (rawBackup.cardCornerStyle === 'rounded' || rawBackup.cardCornerStyle === 'sharp') &&
    typeof rawBackup.cardAlpha === 'number' &&
    !Number.isNaN(rawBackup.cardAlpha)
      ? {
          cardEdgeStyle: rawBackup.cardEdgeStyle,
          cardCornerStyle: rawBackup.cardCornerStyle,
          cardAlpha: Math.max(0, Math.min(100, Math.round(rawBackup.cardAlpha))),
        }
      : undefined;
  const language: AppLanguage = 'zh-CN';

  const savedCustomThemes: CustomThemePreset[] = Array.isArray(raw?.savedCustomThemes)
    ? raw.savedCustomThemes
        .filter((item): item is CustomThemePreset => Boolean(item && typeof item === 'object' && typeof item.id === 'string' && item.id.trim()))
        .map((item) => ({
          id: item.id.trim(),
          name: typeof item.name === 'string' && item.name.trim() ? item.name.trim() : '我的配色',
          paper: typeof item.paper === 'string' && item.paper.trim() ? item.paper.trim() : '#F7F1E7',
          sheet: typeof item.sheet === 'string' && item.sheet.trim() ? item.sheet.trim() : '#FFFCF6',
          accent: typeof item.accent === 'string' && item.accent.trim() ? item.accent.trim() : '#B4603E',
          ...(typeof item.ink === 'string' && item.ink.trim() ? { ink: item.ink.trim() } : {}),
          ...(typeof item.border === 'string' && item.border.trim() ? { border: item.border.trim() } : {}),
          ...(typeof item.bgOpacity === 'number' && !Number.isNaN(item.bgOpacity)
            ? { bgOpacity: Math.max(0, Math.min(100, Math.round(item.bgOpacity))) }
            : {}),
          ...(typeof item.cardAlpha === 'number' && !Number.isNaN(item.cardAlpha)
            ? { cardAlpha: Math.max(0, Math.min(100, Math.round(item.cardAlpha))) }
            : {}),
          ...(typeof item.customBgDataUrl === 'string' && item.customBgDataUrl
            ? { customBgDataUrl: item.customBgDataUrl }
            : {}),
          ...(typeof item.customBgName === 'string' && item.customBgName
            ? { customBgName: item.customBgName }
            : {}),
          createdAt: typeof item.createdAt === 'number' && !Number.isNaN(item.createdAt) ? item.createdAt : Date.now(),
        }))
    : [];

  const activeCustomThemeId =
    themeId === 'custom' &&
    typeof raw?.activeCustomThemeId === 'string' &&
    savedCustomThemes.some((p) => p.id === raw.activeCustomThemeId)
      ? raw.activeCustomThemeId
      : '';

  const classicProfile = normalizeStyleProfile(raw?.styleProfiles?.classic);
  const clean4aProfile = normalizeStyleProfile(raw?.styleProfiles?.clean4a);
  const styleProfiles: Partial<Record<UiLayoutStyle, UiStyleProfile>> | undefined =
    classicProfile || clean4aProfile
      ? {
          ...(classicProfile ? { classic: classicProfile } : {}),
          ...(clean4aProfile ? { clean4a: clean4aProfile } : {}),
        }
      : undefined;

  return {
    ...baseFields,
    language,
    uiVersion: raw?.uiVersion ?? DEFAULT_APPEARANCE.uiVersion,
    uiLayoutStyle,
    ...(styleProfiles ? { styleProfiles } : {}),
    ...(classicSurfaceBackup ? { classicSurfaceBackup } : {}),
    savedCustomThemes,
    activeCustomThemeId,
  };
}

/**
 * Switches between 'classic' and 'clean4a' (P2): preserves per-style surface/texture
 * profiles (corner, edge, cardAlpha, bgOpacity, transitionMs, ambientMotion) while
 * sharing theme, wallpaper, font, contrast, and contentWidth across both styles.
 */
export function switchUiLayoutAppearance(
  current: AppearanceSettings,
  targetStyle: UiLayoutStyle
): AppearanceSettings {
  const cur = normalizeAppearance(current);
  const curStyle: UiLayoutStyle = cur.uiLayoutStyle === 'clean4a' ? 'clean4a' : 'classic';
  if (curStyle === targetStyle) return cur;

  const outgoingTexture = extractStyleProfile(cur);
  const nextProfiles: Partial<Record<UiLayoutStyle, UiStyleProfile>> = {
    ...(cur.styleProfiles || {}),
    [curStyle]: outgoingTexture,
  };

  const savedTarget = nextProfiles[targetStyle];
  let targetTexture: UiStyleProfile;
  if (savedTarget) {
    targetTexture = { ...savedTarget };
  } else if (targetStyle === 'clean4a') {
    targetTexture = {
      ...outgoingTexture,
      cardCornerStyle: 'rounded',
      cardEdgeStyle: 'soft',
      cardAlpha: Math.max(cur.cardAlpha ?? DEFAULT_APPEARANCE.cardAlpha, 88),
    };
  } else {
    targetTexture = {
      ...outgoingTexture,
      cardEdgeStyle: cur.classicSurfaceBackup?.cardEdgeStyle || DEFAULT_APPEARANCE.cardEdgeStyle,
      cardCornerStyle: cur.classicSurfaceBackup?.cardCornerStyle || DEFAULT_APPEARANCE.cardCornerStyle,
      cardAlpha:
        typeof cur.classicSurfaceBackup?.cardAlpha === 'number'
          ? cur.classicSurfaceBackup.cardAlpha
          : DEFAULT_APPEARANCE.cardAlpha,
    };
  }

  return normalizeAppearance({
    ...cur,
    ...targetTexture,
    uiVersion: cur.uiVersion ?? DEFAULT_APPEARANCE.uiVersion,
    uiLayoutStyle: targetStyle,
    styleProfiles: nextProfiles,
  });
}

export function getActiveThemePreset(themeId: ThemePresetId): ThemePalette | null {
  if (themeId === 'custom') return null;
  const resolved = mapThemeId(themeId);
  return THEME_PRESETS.find((t) => t.id === resolved) || THEME_PRESETS[0];
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [247, 241, 231];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
  );
}

function mixHex(a: string, b: string, weightB: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const w = Math.max(0, Math.min(1, weightB));
  return rgbToHex(r1 + (r2 - r1) * w, g1 + (g2 - g1) * w, b1 + (b2 - b1) * w);
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => c / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function isAppearanceDark(appearance?: AppearanceSettings): boolean {
  const normalized = normalizeAppearance(appearance);
  if (normalized.themeId !== 'custom') {
    return Boolean(getActiveThemePreset(normalized.themeId)?.isDark);
  }
  return relativeLuminance(normalized.customColors?.paper || '#F7F1E7') < 0.36;
}

export function resolveAppearanceVars(appearance: AppearanceSettings): ThemePalette['vars'] {
  const normalized = normalizeAppearance(appearance);
  if (normalized.themeId !== 'custom') {
    const preset = getActiveThemePreset(normalized.themeId) || THEME_PRESETS[0];
    return preset.vars;
  }

  const paper = normalized.customColors?.paper || '#F7F1E7';
  const sheet = normalized.customColors?.sheet || '#FFFCF6';
  const accent = normalized.customColors?.accent || '#B4603E';
  const customInk = normalized.customColors?.ink?.trim() || '';
  const customBorder = normalized.customColors?.border?.trim() || '';
  const [ar, ag, ab] = hexToRgb(accent);
  const dark = relativeLuminance(paper) < 0.36;
  const accentOn = relativeLuminance(accent) > 0.58 ? '#181A1F' : '#FFFFFF';
  const [br, bg, bb] = customBorder ? hexToRgb(customBorder) : [0, 0, 0];

  const resolvedInk = customInk || (dark ? '#EFF3FA' : '#2A2726');
  const resolvedInk2 = customInk ? mixHex(customInk, paper, 0.32) : dark ? '#B5C0D0' : '#5E5957';
  const resolvedInk3 = customInk ? mixHex(customInk, paper, 0.52) : dark ? '#808DA0' : '#8D8784';

  const resolvedRule = customBorder
    ? `rgba(${br}, ${bg}, ${bb}, ${dark ? 0.36 : 0.34})`
    : dark
      ? 'rgba(210, 220, 238, 0.22)'
      : mixHex(paper, '#2C2A28', 0.14);
  const resolvedRuleSoft = customBorder
    ? `rgba(${br}, ${bg}, ${bb}, ${dark ? 0.22 : 0.2})`
    : dark
      ? 'rgba(210, 220, 238, 0.14)'
      : mixHex(paper, '#2C2A28', 0.08);
  const resolvedRuleCrisp = customBorder
    ? `rgba(${br}, ${bg}, ${bb}, ${dark ? 0.62 : 0.58})`
    : dark
      ? 'rgba(210, 220, 238, 0.36)'
      : mixHex(paper, accent, 0.36);
  const resolvedRuleBold = customBorder || (dark ? mixHex(accent, '#FFFFFF', 0.18) : mixHex(accent, '#3A322C', 0.42));
  const resolvedBtnBorder = customBorder
    ? `rgba(${br}, ${bg}, ${bb}, ${dark ? 0.68 : 0.62})`
    : dark
      ? 'rgba(210, 220, 238, 0.42)'
      : mixHex(accent, '#3A322C', 0.35);

  if (dark) {
    return {
      paper,
      paperDeep: mixHex(paper, '#FFFFFF', 0.08),
      sheet,
      sheetHover: mixHex(sheet, accent, 0.1),
      rule: resolvedRule,
      ruleSoft: resolvedRuleSoft,
      ruleCrisp: resolvedRuleCrisp,
      ruleBold: resolvedRuleBold,
      btnBorder: resolvedBtnBorder,
      ink: resolvedInk,
      ink2: resolvedInk2,
      ink3: resolvedInk3,
      accent,
      accentHover: mixHex(accent, '#FFFFFF', 0.14),
      accentOn,
      accentSoft: `rgba(${ar}, ${ag}, ${ab}, 0.18)`,
      accentBorder: `rgba(${ar}, ${ag}, ${ab}, 0.44)`,
      marker: '#E5C374',
      markerSoft: 'rgba(229, 195, 116, 0.22)',
      ok: '#6EC89E',
      okSoft: 'rgba(110, 200, 158, 0.16)',
      okBorder: 'rgba(110, 200, 158, 0.38)',
      err: '#F0887C',
      errSoft: 'rgba(240, 136, 124, 0.16)',
      errBorder: 'rgba(240, 136, 124, 0.38)',
      glowA: `rgba(${ar}, ${ag}, ${ab}, 0.14)`,
      glowB: 'rgba(140, 172, 220, 0.08)',
      patternInk: mixHex(accent, '#C8D4E6', 0.45),
      cardRadius: '18px',
      cardShadow: '0 10px 30px rgba(0, 0, 0, 0.42)',
      veilCss: 'radial-gradient(ellipse 60% 64% at 45% 48%, rgba(16, 22, 36, 0.20), transparent 72%)',
    };
  }

  return {
    paper,
    paperDeep: mixHex(paper, '#2C2A28', 0.06),
    sheet,
    sheetHover: mixHex(sheet, accent, 0.045),
    rule: resolvedRule,
    ruleSoft: resolvedRuleSoft,
    ruleCrisp: resolvedRuleCrisp,
    ruleBold: resolvedRuleBold,
    btnBorder: resolvedBtnBorder,
    ink: resolvedInk,
    ink2: resolvedInk2,
    ink3: resolvedInk3,
    accent,
    accentHover: mixHex(accent, '#1B1A19', 0.16),
    accentOn,
    accentSoft: mixHex(sheet, accent, 0.14),
    accentBorder: mixHex(sheet, accent, 0.36),
    marker: '#ECC96A',
    markerSoft: '#FBF3D5',
    ok: '#4F826A',
    okSoft: '#E9F3EE',
    okBorder: '#BED8CA',
    err: '#C15B50',
    errSoft: '#FBECE9',
    errBorder: '#ECC4BE',
    glowA: `rgba(${ar}, ${ag}, ${ab}, 0.13)`,
    glowB: 'rgba(235, 209, 154, 0.10)',
    patternInk: mixHex(accent, '#4A4642', 0.42),
    cardRadius: '18px',
    cardShadow: '0 2px 6px rgba(42, 36, 28, 0.07), 0 10px 24px rgba(42, 36, 28, 0.05)',
    veilCss: 'radial-gradient(ellipse 60% 64% at 45% 48%, rgba(255, 255, 255, 0.18), transparent 72%)',
  };
}

function ensureWebFontStylesheet(id: string, href?: string, fallbackHref?: string): void {
  if (!href || typeof document === 'undefined') return;
  const linkId = `wl-webfont-${id}`;
  if (document.getElementById(linkId)) return;
  const link = document.createElement('link');
  link.id = linkId;
  link.rel = 'stylesheet';
  link.href = href;
  if (fallbackHref && fallbackHref !== href) {
    link.onerror = () => {
      if (link.dataset.fbUsed) return;
      link.dataset.fbUsed = '1';
      link.href = fallbackHref;
    };
  }
  document.head.appendChild(link);
}

let lastAppliedThemeSig = '';
let lastAppliedDark: boolean | null = null;
let themeSwitchTimer: ReturnType<typeof setTimeout> | null = null;
let themeSnapRaf1: number | null = null;
let themeSnapRaf2: number | null = null;

export interface CardAlphaTokens {
  readingAlpha: number;
  paneAlpha: number;
  glassAlpha: number;
  controlAlpha: number;
  veilOpacity: number;
  blurPx: number;
  transparentCards: boolean;
}

/**
 * Linear, perceptibly distinct card opacity mapping across 0% (crystal-clear glass) to 100% (solid paper).
 * Never hijacked by contrast presets so dragging the slider always responds immediately.
 */
export function computeCardAlphaTokens(rawAlpha: number): CardAlphaTokens {
  const clamped = Math.max(0, Math.min(100, Math.round(Number.isFinite(rawAlpha) ? rawAlpha : 50)));
  const readingAlpha = Math.round(clamped * 0.96); // 0% -> 0%, 50% -> 48%, 100% -> 96%
  const paneAlpha = Math.round(clamped * 0.86); // 0% -> 0%, 50% -> 43%, 100% -> 86%
  const glassAlpha = Math.round(8 + clamped * 0.80); // 0% -> 8%, 50% -> 48%, 100% -> 88%
  const controlAlpha = Math.min(96, Math.round(4 + clamped * 0.92)); // 0% -> 4%, 50% -> 50%, 100% -> 96%
  const veilOpacity = Number((0.05 + (clamped / 100) * 0.85).toFixed(2));
  const blurPx = clamped <= 12 ? 3 : clamped <= 35 ? 9 : 16;
  return {
    readingAlpha,
    paneAlpha,
    glassAlpha,
    controlAlpha,
    veilOpacity,
    blurPx,
    transparentCards: clamped <= 30,
  };
}

export function applyAppearanceToDocument(appearance?: AppearanceSettings): void {
  if (typeof document === 'undefined') return;
  const effective = normalizeAppearance(appearance);
  const vars = resolveAppearanceVars(effective);
  const root = document.documentElement;
  const dark = isAppearanceDark(effective);

  const themeSig = `${effective.themeId}|${effective.activeCustomThemeId || ''}|${vars.paper}|${vars.sheet}|${vars.accent}|${vars.ink}|${vars.ruleBold}|${effective.themeId === 'custom' && effective.customBgDataUrl ? '1' : '0'}`;
  const polarityFlipped = lastAppliedDark !== null && lastAppliedDark !== dark;

  if (polarityFlipped) {
    // Crossing day <-> night: snap all text/surface tokens atomically in one frame
    // to prevent white-on-light transient contrast mismatch while background art still cross-fades.
    if (themeSwitchTimer) {
      clearTimeout(themeSwitchTimer);
      themeSwitchTimer = null;
    }
    root.dataset.themeSwitching = '0';
    root.dataset.themeSnap = '1';
    if (typeof requestAnimationFrame === 'function') {
      if (themeSnapRaf1 !== null) cancelAnimationFrame(themeSnapRaf1);
      if (themeSnapRaf2 !== null) cancelAnimationFrame(themeSnapRaf2);
      themeSnapRaf1 = requestAnimationFrame(() => {
        themeSnapRaf1 = null;
        themeSnapRaf2 = requestAnimationFrame(() => {
          themeSnapRaf2 = null;
          root.dataset.themeSnap = '0';
        });
      });
    } else {
      root.dataset.themeSnap = '0';
    }
  } else if (lastAppliedThemeSig && lastAppliedThemeSig !== themeSig) {
    root.dataset.themeSnap = '0';
    root.dataset.themeSwitching = '1';
    if (themeSwitchTimer) clearTimeout(themeSwitchTimer);
    themeSwitchTimer = setTimeout(() => {
      root.dataset.themeSwitching = '0';
      themeSwitchTimer = null;
    }, 280);
  }
  lastAppliedThemeSig = themeSig;
  lastAppliedDark = dark;

  const contrastLevel: TextContrastLevel = effective.textContrast || 'standard';
  const inkTarget = dark ? '#FFFFFF' : '#0A0908';
  const resolvedInk =
    contrastLevel === 'ultra'
      ? dark
        ? '#FFFFFF'
        : '#080808'
      : contrastLevel === 'high'
        ? mixHex(vars.ink, inkTarget, 0.5)
        : contrastLevel === 'standard'
          ? mixHex(vars.ink, inkTarget, 0.14)
          : vars.ink;
  const resolvedInk2 =
    contrastLevel === 'ultra'
      ? mixHex(vars.ink2, resolvedInk, 0.68)
      : contrastLevel === 'high'
        ? mixHex(vars.ink2, resolvedInk, 0.42)
        : contrastLevel === 'standard'
          ? mixHex(vars.ink2, resolvedInk, 0.14)
          : vars.ink2;
  const resolvedInk3 =
    contrastLevel === 'ultra'
      ? mixHex(vars.ink3, resolvedInk2, 0.56)
      : contrastLevel === 'high'
        ? mixHex(vars.ink3, resolvedInk2, 0.34)
        : vars.ink3;

  root.style.setProperty('--paper', vars.paper);
  root.style.setProperty('--paper-deep', vars.paperDeep);
  root.style.setProperty('--sheet', vars.sheet);
  root.style.setProperty('--sheet-hover', vars.sheetHover);
  root.style.setProperty('--rule', vars.rule);
  root.style.setProperty('--rule-soft', vars.ruleSoft);
  root.style.setProperty('--rule-crisp', vars.ruleCrisp);
  root.style.setProperty('--rule-bold', vars.ruleBold);
  root.style.setProperty('--btn-border', vars.btnBorder);
  root.style.setProperty('--ink', resolvedInk);
  root.style.setProperty('--ink-2', resolvedInk2);
  root.style.setProperty('--ink-3', resolvedInk3);
  root.style.setProperty('--accent', vars.accent);
  root.style.setProperty('--accent-hover', vars.accentHover);
  root.style.setProperty('--accent-on', vars.accentOn);
  root.style.setProperty('--accent-soft', vars.accentSoft);
  root.style.setProperty('--accent-border', vars.accentBorder);
  root.style.setProperty('--marker', vars.marker);
  root.style.setProperty('--marker-soft', vars.markerSoft);
  root.style.setProperty('--ok', vars.ok);
  root.style.setProperty('--ok-soft', vars.okSoft);
  root.style.setProperty('--ok-border', vars.okBorder);
  root.style.setProperty('--err', vars.err);
  root.style.setProperty('--err-soft', vars.errSoft);
  root.style.setProperty('--err-border', vars.errBorder);
  root.style.setProperty('--bg-glow-a', vars.glowA);
  root.style.setProperty('--bg-glow-b', vars.glowB);
  root.style.setProperty('--pattern-ink', vars.patternInk);
  const cornerStyle: CardCornerStyle = effective.cardCornerStyle === 'sharp' ? 'sharp' : 'rounded';
  root.style.setProperty('--card-radius', cornerStyle === 'sharp' ? '0px' : vars.cardRadius);
  root.style.setProperty('--card-shadow-theme', vars.cardShadow);
  root.style.setProperty('--bg-veil', vars.veilCss);

  const edgeStyle = effective.cardEdgeStyle || 'soft';
  const cardBw = edgeStyle === 'bold' ? '1.5px' : '1px';
  const cardEdge =
    edgeStyle === 'soft' ? vars.rule : edgeStyle === 'crisp' ? vars.ruleCrisp : vars.ruleBold;
  const btnEdge =
    edgeStyle === 'soft' ? vars.rule : edgeStyle === 'crisp' ? vars.btnBorder : vars.ruleBold;

  root.style.setProperty('--card-bw', cardBw);
  root.style.setProperty('--card-edge', cardEdge);
  root.style.setProperty('--btn-bw', cardBw);
  root.style.setProperty('--btn-edge', btnEdge);
  const rawCardAlpha = effective.cardAlpha ?? DEFAULT_APPEARANCE.cardAlpha;
  const alphaTokens = computeCardAlphaTokens(rawCardAlpha);
  root.style.setProperty('--fade-ms', `${effective.transitionMs || 680}ms`);
  root.style.setProperty('--bg-opacity', ((effective.bgOpacity ?? DEFAULT_APPEARANCE.bgOpacity) / 100).toFixed(2));
  root.style.setProperty('--bg-veil-opacity', String(alphaTokens.veilOpacity));
  root.style.setProperty('--card-blur', `${alphaTokens.blurPx}px`);
  root.style.setProperty('--card-alpha-pct', `${alphaTokens.readingAlpha}%`);
  root.style.setProperty('--card-alpha-pane-pct', `${alphaTokens.paneAlpha}%`);
  root.style.setProperty('--card-alpha-topbar-pct', `${alphaTokens.glassAlpha}%`);
  root.style.setProperty('--card-alpha-control-pct', `${alphaTokens.controlAlpha}%`);

  const scaleInfo = FONT_SCALES.find((f) => f.id === effective.fontScale) || FONT_SCALES[1];
  root.style.setProperty('--font-base', `${scaleInfo.basePx}px`);

  const fontPreset =
    FONT_FAMILY_PRESETS.find((f) => f.id === effective.fontFamily) || FONT_FAMILY_PRESETS[0];
  if (fontPreset.webCssUrl) {
    ensureWebFontStylesheet(fontPreset.id, fontPreset.webCssUrl, fontPreset.fallbackWebCssUrl);
  }
  root.style.setProperty('--font-sans', fontPreset.cssFamily);

  const bodyWeight = effective.fontWeight ?? DEFAULT_APPEARANCE.fontWeight;
  root.style.setProperty('--font-weight-body', String(bodyWeight));
  root.style.setProperty('--font-weight-heading', String(Math.min(800, bodyWeight + 250)));

  const activePreset = getActiveThemePreset(effective.themeId);
  const hasPhotoArt = Boolean(effective.themeId === 'custom' ? effective.customBgDataUrl : activePreset?.bgImage);

  root.lang = 'zh-CN';
  root.dataset.theme = effective.themeId;
  root.dataset.dark = dark ? '1' : '0';
  root.dataset.ambient = effective.ambientMotion === false ? '0' : '1';
  root.dataset.transparentCards = alphaTokens.transparentCards ? '1' : '0';
  root.dataset.edge = edgeStyle;
  root.dataset.corners = cornerStyle;
  root.dataset.contrast = contrastLevel;
  root.dataset.uiLayout = effective.uiLayoutStyle || 'classic';
  root.dataset.contentWidth = effective.contentWidth || 'wide';
  root.dataset.hasArt = hasPhotoArt ? '1' : '0';
}
