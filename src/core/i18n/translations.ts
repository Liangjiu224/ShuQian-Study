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
  fadeSpeedLabel: '切页渐入：',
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

const EN: UIStrings = {
  brandName: 'ShuQian',
  brandSubtitle: 'GINKGO STUDY',
  navDesk: 'Desk',
  navExplore: 'Explore',
  navChat: 'Chat',
  navModels: 'Mental Models',
  navSettings: 'Settings',
  noApi: 'API Not Set',
  homeTitle: 'Unwind your mind, master tough problems, and wander freely',
  homeSubtitle:
    'Upload exams or exercises to learn step by step with interactive diagrams and side Q&A — or step outside grades in Free Explore to learn a new language or intriguing concept out of pure curiosity.',
  uploadMaterial: 'Upload Exam / Material',
  exploreNew: 'Free Explore',
  configureApi: 'Configure API',
  reviewBannerTitle: (n) => `${n} mental model${n > 1 ? 's' : ''} due for review today`,
  reviewBannerDesc: 'Spend 1 minute reviewing the diagram and core rule — 3× stronger retention.',
  goReviewModels: 'Review Now',
  myMaterials: (n) => `My Study Library (${n})`,
  addMaterialBtn: 'Add Material',
  emptyDesk: 'Your desk is empty. Upload your first exam or worksheet to begin!',
  uploadFirstBtn: 'Upload Exam / Worksheet',
  masteredRatio: (m, total) => `Mastered ${m} / ${total}`,
  openStudyLink: 'Open Report & Tutor →',
  reanalyzeLink: 'Open to Re-analyze →',
  exploreFootprints: (n) => `Exploration Journeys (${n})`,
  enterExploreLobby: 'Open Explore Hub →',
  myModels: (n) => `My Mental Models (${n})`,
  viewAll: 'View All →',
  confirmDelete: 'Confirm',
  settingsTitle: 'Preferences & AI Settings',
  settingsSubtitle: 'All visual themes, study records, and API keys stay strictly local on your device.',
  tabAppearance: 'Appearance, Fonts & Language',
  tabApi: 'AI API, OCR & Storage',
  languageSection: 'Interface & AI Teaching Language',
  languageDesc: 'Updates UI immediately and guides the AI tutor to teach in your chosen language.',
  themeSection: 'Watercolor Line-Art Themes (4 Day + 4 Night)',
  dayThemesLabel: 'Daytime Themes',
  nightThemesLabel: 'Night Reading Themes',
  ambientMotionLabel: 'Ambient FX:',
  ambientMotionOn: 'Gentle Motion On',
  ambientMotionOff: 'Static Off',
  resetJournalDefault: 'Reset Journal Default',
  customThemeTitle: 'Custom Colors',
  customThemeDesc: 'Pick your own paper, card, and accent colors with any wallpaper.',
  motionAndBgSection: 'Transitions, Card Edges & Glass Opacity',
  fadeSpeedLabel: 'Page Fade:',
  cardEdgeLabel: 'Card Edge:',
  bgOpacityLabel: 'BG Visibility',
  cardAlphaLabel: 'Card Opacity',
  customBgTitle: 'Upload a Local Wallpaper Image',
  customBgActivePrefix: 'Custom wallpaper active: ',
  customBgHint: 'Supports PNG / JPG / WebP, stored locally on your machine. Restore built-in art anytime.',
  chooseBgBtn: 'Choose Image',
  changeBgBtn: 'Change Image',
  restoreThemeArtBtn: 'Restore Theme Art',
  fontSection: 'Font Family & Weight',
  expandMoreFonts: (total) => `More Fonts (${total} total)`,
  collapseFonts: 'Show Fewer Fonts',
  fontWeightLabel: 'Font Weight:',
  fontScaleSection: 'Global Reading Size',
  apiMainTitle: '1. Primary AI Tutor API (DeepSeek / OpenAI-Compatible)',
  apiVisionTitle: '2. Exam Image & PDF Recognition',
  profileAndDataTitle: '3. Learner Profile & Local Data',
  yourName: 'Your Name',
  yourStage: 'Learning Stage (adjusts explanation depth & analogies)',
  dataLocationPrefix: 'Data Folder: ',
  changeDataDirBtn: 'Change Folder',
  openDataDirBtn: 'Open Folder',
  modelsHeroTitle: 'Mental Models & Spaced Review',
  modelsHeroDesc:
    'Collect diagrams and formulas you built during tutoring and Feynman retelling, then review on a spaced schedule.',
  modelsEmpty: 'No mental models saved yet. Click "Save Model" on any diagram card to add one here.',
  reviewPrompt: 'Self-check: Can you explain this model in your own words without peeking?',
  reviewHard: 'Fuzzy · Tomorrow',
  reviewGood: 'Recalled It',
  reviewEasy: 'Crystal Clear',
  sideAsk: 'Ask in Sidebar',
  highlightYellow: 'Highlight',
  saveToModel: 'Save Model',
  savedToggle: 'Saved · Remove',
  savedTooltip: 'Click to unsave',
  backToMaterials: 'All Questions',
  sideBranchBtn: 'Side Q&A',
  similarPracticeBtn: 'Similar Quiz',
  feynmanBtn: 'Feynman Check',
  backToLobby: 'Back to Explore',
  exploreHeroTitle: 'Free Explore · Learn for Pure Curiosity',
  exploreHeroDesc: 'Step beyond scores and deadlines. Plan a structured roadmap or roam a single fascinating concept.',
};

const JA: UIStrings = {
  brandName: '舒芊',
  brandSubtitle: 'SHUQIAN · 銀杏の栞',
  navDesk: '書斎',
  navExplore: '自由探索',
  navChat: 'チャット',
  navModels: '思考モデル',
  navSettings: '設定',
  noApi: 'API 未設定',
  homeTitle: '心をほどき、難問を解き明かし、好奇心のまま世界を旅しよう',
  homeSubtitle:
    '問題集や試験用紙をアップロードして図解とサイド質問で一歩ずつ理解したり、「自由探索」で点数にとらわれず新しい言語や気になる概念を純粋に学べます。',
  uploadMaterial: '問題・資料を追加',
  exploreNew: '自由探索へ',
  configureApi: 'API 設定',
  reviewBannerTitle: (n) => `今日復習すべき思考モデルが ${n} 件あります`,
  reviewBannerDesc: '1分だけ図解を見直すだけで、記憶の定着がぐっと高まります。',
  goReviewModels: '復習する',
  myMaterials: (n) => `学習資料ブック (${n})`,
  addMaterialBtn: '資料を追加',
  emptyDesk: 'まだ資料がありません。最初の問題用紙やノートをアップロードしてみましょう。',
  uploadFirstBtn: '問題・資料をアップロード',
  masteredRatio: (m, total) => `習得 ${m} / ${total} 問`,
  openStudyLink: '分析と解説を開く →',
  reanalyzeLink: '開いて再解析する →',
  exploreFootprints: (n) => `自由探索の足あと (${n})`,
  enterExploreLobby: '探索ホールへ →',
  myModels: (n) => `思考モデル帳 (${n})`,
  viewAll: 'すべて見る →',
  confirmDelete: '削除を確認',
  settingsTitle: '外観・AI 接口設定',
  settingsSubtitle: 'テーマ、学習データ、API キーはすべてお使いの PC にローカル保存されます。',
  tabAppearance: 'テーマ・フォント・言語',
  tabApi: 'AI 接口・OCR・保存先',
  languageSection: '表示言語 & AI 解説言語',
  languageDesc: '切り替えると UI と AI チューターの解説言語が即座に反映されます。',
  themeSection: '水彩ラインアートテーマ（昼間4種＋夜間4種）',
  dayThemesLabel: '昼間モード',
  nightThemesLabel: '夜間モード',
  ambientMotionLabel: '環境エフェクト：',
  ambientMotionOn: 'オン（やさしい動き）',
  ambientMotionOff: '静止オフ',
  resetJournalDefault: '手帳デフォルトに戻す',
  customThemeTitle: 'カスタム配色',
  customThemeDesc: '背景色・カード色・アクセント色を自由に組み合わせられます',
  motionAndBgSection: '切替アニメ・カード枠線・透過質感',
  fadeSpeedLabel: 'フェード速度：',
  cardEdgeLabel: 'カード枠線：',
  bgOpacityLabel: '背景濃さ',
  cardAlphaLabel: 'カード透過',
  customBgTitle: 'パソコン内の画像を背景に設定',
  customBgActivePrefix: 'カスタム背景適用中：',
  customBgHint: 'PNG / JPG / WebP 対応。ローカル保存され、いつでもテーマ標準イラストに戻せます。',
  chooseBgBtn: '背景画像を選ぶ',
  changeBgBtn: '背景画像を変更',
  restoreThemeArtBtn: 'テーマ背景に戻す',
  fontSection: 'フォントスタイル & 太さ',
  expandMoreFonts: (total) => `さらにフォントを表示（全 ${total} 種）`,
  collapseFonts: 'フォント一覧を折りたたむ',
  fontWeightLabel: '文字の太さ：',
  fontScaleSection: '文字サイズ',
  apiMainTitle: '1. メイン AI 講師 API（DeepSeek / OpenAI 互換）',
  apiVisionTitle: '2. 画像・PDF 問題読み取り',
  profileAndDataTitle: '3. 学習プロフィール & 保存フォルダ',
  yourName: '呼び名',
  yourStage: '学習段階（解説の深さと例えを調整）',
  dataLocationPrefix: '学習データ保存先：',
  changeDataDirBtn: 'フォルダ変更',
  openDataDirBtn: 'フォルダを開く',
  modelsHeroTitle: '思考モデル帳 & 間隔復習',
  modelsHeroDesc: '解説図解やファインマン復習でまとめたモデルを保存し、忘却曲線に沿って復習できます。',
  modelsEmpty: 'まだ思考モデルがありません。図解右上の「モデル保存」から追加できます。',
  reviewPrompt: 'セルフ確認：文字を隠して、このモデルを自分の言葉で説明できますか？',
  reviewHard: 'あいまい・明日もう一度',
  reviewGood: '思い出せた',
  reviewEasy: 'ばっちり定着',
  sideAsk: 'サイドで質問',
  highlightYellow: 'ハイライト',
  saveToModel: 'モデルに保存',
  savedToggle: '保存済み・解除',
  savedTooltip: 'クリックで保存解除',
  backToMaterials: '問題一覧へ',
  sideBranchBtn: 'サイド質問',
  similarPracticeBtn: '類題演習',
  feynmanBtn: 'ファインマン確認',
  backToLobby: '探索ホールへ戻る',
  exploreHeroTitle: '自由探索 · 好奇心のまま学ぶ',
  exploreHeroDesc: '点数や締切から離れて、体系的な学習ロードマップや気になる概念を自由に探求しましょう。',
};

const KO: UIStrings = {
  brandName: '舒芊',
  brandSubtitle: 'SHUQIAN · 은행잎 책갈피',
  navDesk: '책상',
  navExplore: '자유 탐색',
  navChat: '대화',
  navModels: '사고 모델',
  navSettings: '설정',
  noApi: 'API 미설정',
  homeTitle: '마음을 편히 열고, 어려운 문제를 풀며 호기심의 세계를 거닐어요',
  homeSubtitle:
    '시험지나 연습 문제를 올려 단계별 도해와 사이드 질문으로 차근차근 익히고, 점수에서 벗어나 「자유 탐색」에서 새로운 언어나 흥미로운 개념을 순수하게 배워보세요.',
  uploadMaterial: '시험지 / 자료 올리기',
  exploreNew: '자유 탐색 시작',
  configureApi: 'API 설정',
  reviewBannerTitle: (n) => `오늘 복습할 사고 모델이 ${n}개 있습니다`,
  reviewBannerDesc: '1분만 도해와 핵심 원리를 훑어봐도 기억이 훨씬 오래갑니다.',
  goReviewModels: '복습하러 가기',
  myMaterials: (n) => `내 학습 자료집 (${n})`,
  addMaterialBtn: '새 자료 추가',
  emptyDesk: '책상이 아직 비어 있습니다. 첫 번째 시험지나 학습 자료를 올려보세요!',
  uploadFirstBtn: '시험지 / 자료 업로드',
  masteredRatio: (m, total) => `완료 ${m} / ${total}문제`,
  openStudyLink: '분석 및 풀이 열기 →',
  reanalyzeLink: '열어서 다시 분석 →',
  exploreFootprints: (n) => `자유 탐색 발자취 (${n})`,
  enterExploreLobby: '탐색 로비 열기 →',
  myModels: (n) => `내 사고 모델 노트 (${n})`,
  viewAll: '전체 보기 →',
  confirmDelete: '삭제 확인',
  settingsTitle: '환경 및 API 설정',
  settingsSubtitle: '모든 테마, 학습 기록 및 API 키는 내 PC에만 안전하게 로컬 저장됩니다.',
  tabAppearance: '테마 · 글꼴 · 언어',
  tabApi: 'AI API · OCR · 저장 경로',
  languageSection: '화면 및 AI 튜터 언어',
  languageDesc: '언어를 바꾸면 UI와 AI 튜터의 설명 언어가 즉시 전환됩니다.',
  themeSection: '수채 라인아트 테마 (주간 4종 + 야간 4종)',
  dayThemesLabel: '주간 테마',
  nightThemesLabel: '야간 독서 테마',
  ambientMotionLabel: '분위기 모션:',
  ambientMotionOn: '켜짐 (은은한 움직임)',
  ambientMotionOff: '꺼짐 (정적)',
  resetJournalDefault: '기본 다이어리 테마 복원',
  customThemeTitle: '사용자 지정 색상',
  customThemeDesc: '배경색, 카드색, 강조색을 자유롭게 조합하세요',
  motionAndBgSection: '전환 효과 · 카드 테두리 · 투명도 질감',
  fadeSpeedLabel: '페이드 속도:',
  cardEdgeLabel: '카드 테두리:',
  bgOpacityLabel: '배경 선명도',
  cardAlphaLabel: '카드 불투명도',
  customBgTitle: '내 PC 이미지를 배경으로 사용',
  customBgActivePrefix: '사용자 배경 적용 중: ',
  customBgHint: 'PNG / JPG / WebP 지원. 로컬에 저장되며 언제든 기본 테마 일러스트로 되돌릴 수 있습니다.',
  chooseBgBtn: '배경 이미지 선택',
  changeBgBtn: '배경 이미지 변경',
  restoreThemeArtBtn: '테마 기본 일러스트 복원',
  fontSection: '글꼴 스타일 및 굵기',
  expandMoreFonts: (total) => `글꼴 더 보기 (총 ${total}종)`,
  collapseFonts: '글꼴 접기',
  fontWeightLabel: '글꼴 굵기:',
  fontScaleSection: '전체 글자 크기',
  apiMainTitle: '1. 메인 AI 튜터 API (DeepSeek / OpenAI 호환)',
  apiVisionTitle: '2. 시험지 이미지 및 PDF 인식',
  profileAndDataTitle: '3. 학습자 프로필 및 로컬 저장소',
  yourName: '호칭',
  yourStage: '학습 단계 (설명 깊이와 비유 스타일 조절)',
  dataLocationPrefix: '학습 기록 저장 위치: ',
  changeDataDirBtn: '폴더 변경',
  openDataDirBtn: '폴더 열기',
  modelsHeroTitle: '내 사고 모델 & 간격 복습',
  modelsHeroDesc: '수업 도해와 파인만 복습에서 정리한 핵심 모델을 모아두고 주기적으로 복습하세요.',
  modelsEmpty: '아직 저장된 사고 모델이 없습니다. 도해 오른쪽 위의 「모델 저장」을 눌러 담아보세요.',
  reviewPrompt: '자가 점검: 글자를 가리고 이 모델을 내 말로 설명할 수 있나요?',
  reviewHard: '조금 헷갈림 · 내일 다시',
  reviewGood: '떠올려서 설명함',
  reviewEasy: '완벽히 기억함',
  sideAsk: '사이드 질문',
  highlightYellow: '형광펜 표시',
  saveToModel: '사고 모델 저장',
  savedToggle: '저장됨 · 취소',
  savedTooltip: '클릭하여 저장 취소',
  backToMaterials: '전체 문제',
  sideBranchBtn: '사이드 질문',
  similarPracticeBtn: '유사 문제 연습',
  feynmanBtn: '파인만 복습',
  backToLobby: '탐색 로비로',
  exploreHeroTitle: '자유 탐색 · 순수한 호기심으로 배우기',
  exploreHeroDesc: '성적과 시험을 잠시 내려놓고 체계적인 학습 로드맵이나 흥미로운 개념 하나를 깊이 탐구해 보세요.',
};

const RU: UIStrings = {
  brandName: 'ShuQian',
  brandSubtitle: 'ЗАКЛАДКА ГИНКГО',
  navDesk: 'Стол',
  navExplore: 'Исследование',
  navChat: 'Чат',
  navModels: 'Модели',
  navSettings: 'Настройки',
  noApi: 'API не задан',
  homeTitle: 'Спокойный ум, понятные задачи и свободное познание мира',
  homeSubtitle:
    'Загружайте тесты и задания, чтобы разбирать их шаг за шагом со схемами и боковыми вопросами, или откройте «Исследование», чтобы учить языки и идеи ради чистого любопытства.',
  uploadMaterial: 'Загрузить материалы',
  exploreNew: 'Свободное исследование',
  configureApi: 'Настроить API',
  reviewBannerTitle: (n) => `Сегодня к повторению: ${n} ментальных моделей`,
  reviewBannerDesc: 'Потратьте 1 минуту на схему и ключевой принцип — память станет в 3 раза крепче.',
  goReviewModels: 'Повторить',
  myMaterials: (n) => `Мои учебные материалы (${n})`,
  addMaterialBtn: 'Добавить файл',
  emptyDesk: 'На столе пока пусто. Загрузите первый тест или конспект!',
  uploadFirstBtn: 'Загрузить тест / файл',
  masteredRatio: (m, total) => `Освоено ${m} / ${total}`,
  openStudyLink: 'Открыть разбор →',
  reanalyzeLink: 'Открыть для повторного анализа →',
  exploreFootprints: (n) => `Мои исследования (${n})`,
  enterExploreLobby: 'В зал исследований →',
  myModels: (n) => `Ментальные модели (${n})`,
  viewAll: 'Показать все →',
  confirmDelete: 'Удалить?',
  settingsTitle: 'Оформление и настройки API',
  settingsSubtitle: 'Все темы, учебные записи и API-ключи хранятся исключительно локально на вашем ПК.',
  tabAppearance: 'Стиль, шрифты и язык',
  tabApi: 'AI API, OCR и хранилище',
  languageSection: 'Язык интерфейса и AI-наставника',
  languageDesc: 'Мгновенно меняет язык интерфейса и переводит объяснения AI-наставника на выбранный язык.',
  themeSection: 'Акварельные темы (4 дневных + 4 ночных)',
  dayThemesLabel: 'Дневные темы',
  nightThemesLabel: 'Ночной режим',
  ambientMotionLabel: 'Анимация фона:',
  ambientMotionOn: 'Вкл. (плавно)',
  ambientMotionOff: 'Выкл. (статика)',
  resetJournalDefault: 'Сбросить к теме «Дневник»',
  customThemeTitle: 'Своя палитра',
  customThemeDesc: 'Настройте цвета фона, карточек и акцентов с любыми обоями',
  motionAndBgSection: 'Анимация, рамки карточек и прозрачность',
  fadeSpeedLabel: 'Плавность:',
  cardEdgeLabel: 'Рамка:',
  bgOpacityLabel: 'Яркость фона',
  cardAlphaLabel: 'Плотность карт',
  customBgTitle: 'Загрузить своё фоновое изображение',
  customBgActivePrefix: 'Выбран свой фон: ',
  customBgHint: 'Поддержка PNG / JPG / WebP. Сохраняется локально, в любой момент можно вернуть фон темы.',
  chooseBgBtn: 'Выбрать картинку',
  changeBgBtn: 'Сменить картинку',
  restoreThemeArtBtn: 'Вернуть фон темы',
  fontSection: 'Шрифт и насыщенность',
  expandMoreFonts: (total) => `Ещё шрифты (всего ${total})`,
  collapseFonts: 'Свернуть список',
  fontWeightLabel: 'Толщина шрифта:',
  fontScaleSection: 'Размер текста',
  apiMainTitle: '1. Основной API AI-наставника (DeepSeek / OpenAI-совместимый)',
  apiVisionTitle: '2. Распознавание фото и PDF',
  profileAndDataTitle: '3. Профиль ученика и папка данных',
  yourName: 'Ваше имя',
  yourStage: 'Уровень обучения (влияет на глубину объяснений)',
  dataLocationPrefix: 'Папка данных: ',
  changeDataDirBtn: 'Сменить папку',
  openDataDirBtn: 'Открыть папку',
  modelsHeroTitle: 'Ментальные модели и интервальное повторение',
  modelsHeroDesc: 'Сохраняйте схемы и формулы с уроков и повторяйте их по кривой забывания.',
  modelsEmpty: 'Моделей пока нет. Нажмите «Сохранить модель» на любой схеме во время занятия.',
  reviewPrompt: 'Самопроверка: сможете объяснить эту модель своими словами без подсказки?',
  reviewHard: 'Смутно · завтра',
  reviewGood: 'Вспомнил(а)',
  reviewEasy: 'Отлично помню',
  sideAsk: 'Спросить сбоку',
  highlightYellow: 'Выделить',
  saveToModel: 'В модели',
  savedToggle: 'Сохранено · Убрать',
  savedTooltip: 'Нажмите, чтобы убрать из избранного',
  backToMaterials: 'К списку задач',
  sideBranchBtn: 'Боковые вопросы',
  similarPracticeBtn: 'Похожая задача',
  feynmanBtn: 'Метод Фейнмана',
  backToLobby: 'К исследованиям',
  exploreHeroTitle: 'Свободное исследование · Учиться ради интереса',
  exploreHeroDesc: 'Вне оценок и экзаменов: составьте личный план обучения или разберите одну интригующую идею.',
};

export const TRANSLATIONS: Record<AppLanguage, UIStrings> = {
  'zh-CN': ZH_CN,
  en: EN,
  ja: JA,
  ko: KO,
  ru: RU,
};

export function getDict(_lang?: AppLanguage): UIStrings {
  return ZH_CN;
}

export function getAiLanguageDirective(_lang?: AppLanguage): string {
  return '';
}
