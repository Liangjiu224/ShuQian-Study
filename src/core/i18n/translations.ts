import { AppLanguage } from '../types';

export interface LanguageOption {
  id: AppLanguage;
  nativeName: string;
  zhName: string;
  shortTag: string;
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { id: 'zh-CN', nativeName: '简体中文', zhName: '默认首选', shortTag: '中' },
  { id: 'en', nativeName: 'English', zhName: '英文', shortTag: 'EN' },
  { id: 'ja', nativeName: '日本語', zhName: '日语', shortTag: '日' },
  { id: 'ko', nativeName: '한국어', zhName: '韩语', shortTag: '한' },
  { id: 'ru', nativeName: 'Русский', zhName: '俄语', shortTag: 'RU' },
];

export interface UIStrings {
  brandName: string;
  brandSubtitle: string;
  navDesk: string;
  navExplore: string;
  navChat: string;
  navModels: string;
  navSettings: string;
  noApi: string;
  homeTitle: string;
  homeSubtitle: string;
  uploadMaterial: string;
  exploreNew: string;
  configureApi: string;
  reviewBannerTitle: (n: number) => string;
  reviewBannerDesc: string;
  goReviewModels: string;
  myMaterials: (n: number) => string;
  addMaterialBtn: string;
  emptyDesk: string;
  uploadFirstBtn: string;
  masteredRatio: (m: number, total: number) => string;
  openStudyLink: string;
  reanalyzeLink: string;
  exploreFootprints: (n: number) => string;
  enterExploreLobby: string;
  myModels: (n: number) => string;
  viewAll: string;
  confirmDelete: string;
  settingsTitle: string;
  settingsSubtitle: string;
  tabAppearance: string;
  tabApi: string;
  languageSection: string;
  languageDesc: string;
  themeSection: string;
  dayThemesLabel: string;
  nightThemesLabel: string;
  ambientMotionLabel: string;
  ambientMotionOn: string;
  ambientMotionOff: string;
  resetJournalDefault: string;
  customThemeTitle: string;
  customThemeDesc: string;
  motionAndBgSection: string;
  fadeSpeedLabel: string;
  cardEdgeLabel: string;
  bgOpacityLabel: string;
  cardAlphaLabel: string;
  customBgTitle: string;
  customBgActivePrefix: string;
  customBgHint: string;
  chooseBgBtn: string;
  changeBgBtn: string;
  restoreThemeArtBtn: string;
  fontSection: string;
  expandMoreFonts: (total: number) => string;
  collapseFonts: string;
  fontWeightLabel: string;
  fontScaleSection: string;
  apiMainTitle: string;
  apiVisionTitle: string;
  profileAndDataTitle: string;
  yourName: string;
  yourStage: string;
  dataLocationPrefix: string;
  changeDataDirBtn: string;
  openDataDirBtn: string;
  modelsHeroTitle: string;
  modelsHeroDesc: string;
  modelsEmpty: string;
  reviewPrompt: string;
  reviewHard: string;
  reviewGood: string;
  reviewEasy: string;
  sideAsk: string;
  highlightYellow: string;
  saveToModel: string;
  savedToggle: string;
  savedTooltip: string;
  backToMaterials: string;
  sideBranchBtn: string;
  similarPracticeBtn: string;
  feynmanBtn: string;
  backToLobby: string;
  exploreHeroTitle: string;
  exploreHeroDesc: string;
}

const ZH_CN: UIStrings = {
  brandName: '舒芊',
  brandSubtitle: 'SHUQIAN · 银杏书签',
  navDesk: '书桌',
  navExplore: '自由探索',
  navChat: '对话',
  navModels: '思维模型',
  navSettings: '设置',
  noApi: '未配置 API',
  homeTitle: '舒展心绪，拆懂难题，也漫游好奇的世界',
  homeSubtitle:
    '既可以上传试卷与习题，在分步图解与划词追问里稳步掌握；也可以走出分数与考核，在「自由探索」里为了纯粹的求知欲，系统学习一门语言或弄懂一个让你心动的陌生概念。',
  uploadMaterial: '上传试卷 / 资料',
  exploreNew: '自由探索新知',
  configureApi: '配置 API',
  reviewBannerTitle: (n) => `今天有 ${n} 个思维模型到点温习啦`,
  reviewBannerDesc: '花 1 分钟瞄一眼图、顺一遍规律，比临时抱佛脚记得久 3 倍。',
  goReviewModels: '去温习模型',
  myMaterials: (n) => `我的学习资料册 (${n})`,
  addMaterialBtn: '收录新资料',
  emptyDesk: '书桌上还是空的，上传第一份试卷或练习题试试吧！',
  uploadFirstBtn: '上传试卷 / 练习题',
  masteredRatio: (m, total) => `已掌握 ${m} / ${total} 题`,
  openStudyLink: '打开体检与讲题 →',
  reanalyzeLink: '点开重新评估或查看详情 →',
  exploreFootprints: (n) => `自由探索足迹 (${n})`,
  enterExploreLobby: '进入探索大厅 →',
  myModels: (n) => `我的思维模型本 (${n})`,
  viewAll: '查看全部 →',
  confirmDelete: '确认删除',
  settingsTitle: '偏好与接口设置',
  settingsSubtitle: '所有界面风格、学习资料与 API 密钥均仅保存在本机，修改即刻生效。',
  tabAppearance: '界面与字体',
  tabApi: 'AI 与语音',
  languageSection: '界面与 AI 教学语言',
  languageDesc: '切换后界面文字立即生效，AI 导师讲解与探索路线也会同步采用所选语言。',
  themeSection: '统一水彩线条主题（4 款日间 + 4 款黑夜模式）',
  dayThemesLabel: '日间线条治愈',
  nightThemesLabel: '黑夜护眼夜读',
  ambientMotionLabel: '氛围微动效：',
  ambientMotionOn: '开启（轻柔漂浮）',
  ambientMotionOff: '静态关闭',
  resetJournalDefault: '恢复默认手账配置',
  customThemeTitle: '自由自定义配色',
  customThemeDesc: '自由搭配纸面底色、卡片色与主强调色，可叠加任意壁纸',
  motionAndBgSection: '动效节奏、卡片边缘与页面质感',
  fadeSpeedLabel: '界面与切页动效',
  cardEdgeLabel: '卡片边缘：',
  bgOpacityLabel: '背景显色',
  cardAlphaLabel: '卡片透光',
  customBgTitle: '上传本机图片作为软件背景',
  customBgActivePrefix: '当前已启用自定义背景：',
  customBgHint: '支持 PNG / JPG / WebP，自动轻量优化后仅保存在你的电脑本地，可随时恢复主题自带画卷。',
  chooseBgBtn: '选择本机背景图',
  changeBgBtn: '更换自定义背景图',
  restoreThemeArtBtn: '恢复主题自带插画',
  fontSection: '字体样式与字重粗细',
  expandMoreFonts: (total) => `展开更多字体（共 ${total} 种）`,
  collapseFonts: '收起更多字体',
  fontWeightLabel: '字体粗细：',
  fontScaleSection: '全局阅读字号',
  apiMainTitle: '1. 主力教学老师 API（支持 DeepSeek 与免费公益接口）',
  apiVisionTitle: '2. 试卷图片与 PDF 识题渠道',
  profileAndDataTitle: '3. 学习档案与本地数据',
  yourName: '你的称呼',
  yourStage: '当前学习阶段（决定老师讲解深浅与比喻风格）',
  dataLocationPrefix: '学习记录保存位置：',
  changeDataDirBtn: '更改目录',
  openDataDirBtn: '打开数据目录',
  modelsHeroTitle: '我的思维模型库 & 间隔复习',
  modelsHeroDesc:
    '在这里收藏你在讲题白板和「费曼复述」里亲手搭出来的清晰模型。按记忆曲线隔几天回来扫一眼，真正做到学一个会一类。',
  modelsEmpty: '还没有收藏思维模型。讲题或探索时点击任意图解右上角的「收进思维模型」，即可收藏到这里！',
  reviewPrompt: '温习打卡：现在遮住文字，你能自己讲出这个模型吗？',
  reviewHard: '有点模糊 · 明天再看',
  reviewGood: '想了一下会了',
  reviewEasy: '秒懂记住',
  sideAsk: '侧栏追问',
  highlightYellow: '鹅黄标重点',
  saveToModel: '收进思维模型',
  savedToggle: '已收藏 · 取消',
  savedTooltip: '点击取消收藏',
  backToMaterials: '整卷列表',
  sideBranchBtn: '侧栏追问',
  similarPracticeBtn: '同题型练手',
  feynmanBtn: '费曼复述',
  backToLobby: '返回探索大厅',
  exploreHeroTitle: '自由探索 · 为好奇心而学',
  exploreHeroDesc: '不必围绕考试或分数。挑一个想系统掌握的领域，或随口问一个让你心动的陌生概念，一起慢慢探索。',
};

export const TRANSLATIONS: Record<AppLanguage, UIStrings> = {
  'zh-CN': ZH_CN,
  en: ZH_CN,
  ja: ZH_CN,
  ko: ZH_CN,
  ru: ZH_CN,
};

export function getDict(_lang?: AppLanguage): UIStrings {
  return ZH_CN;
}

export function getAiLanguageDirective(_lang?: AppLanguage): string {
  return '';
}
