export type OcrMode = 'auto' | 'vision-only' | 'local-ocr-only';

export type ThemePresetId =
  | 'journal'
  | 'saltblue'
  | 'nature'
  | 'prince-day'
  | 'cosmos'
  | 'whale'
  | 'prince-night'
  | 'meadow'
  | 'custom';

export interface CustomThemePreset {
  id: string;
  name: string;
  paper: string;
  sheet: string;
  accent: string;
  ink?: string;
  border?: string;
  bgOpacity?: number;
  cardAlpha?: number;
  customBgDataUrl?: string;
  customBgName?: string;
  createdAt: number;
}

export type BackgroundPatternId = 'theme-art' | 'dot-grid' | 'academy' | 'botanical' | 'none';
export type FontScale = 'compact' | 'comfortable' | 'large';
export type FontFamilyId =
  | 'system'
  | 'wenkai'
  | 'noto-serif'
  | 'noto-sans'
  | 'yahei'
  | 'fangsong'
  | 'youyuan'
  | 'dengxian';
export type FontWeightLevel = 300 | 400 | 500 | 600;
export type AppLanguage = 'zh-CN' | 'en' | 'ja' | 'ko' | 'ru';
export type PageTransitionMs = 280 | 480 | 680;
export type CardEdgeStyle = 'soft' | 'crisp' | 'bold';
export type CardCornerStyle = 'rounded' | 'sharp';
export type UiLayoutStyle = 'classic' | 'clean4a';
export type ContentWidthMode = 'standard' | 'wide' | 'full';
export type TextContrastLevel = 'soft' | 'standard' | 'high' | 'ultra';

/**
 * Per-style texture/surface profile (P2): theme, wallpaper, font, contrast, and
 * width remain shared across styles; only corner, edge, opacity, and motion are stored per style.
 */
export interface UiStyleProfile {
  cardCornerStyle: CardCornerStyle;
  cardEdgeStyle: CardEdgeStyle;
  cardAlpha: number;
  bgOpacity: number;
  transitionMs: PageTransitionMs;
  ambientMotion: boolean;
}

export interface AppearanceSettings {
  themeId: ThemePresetId;
  patternId: BackgroundPatternId;
  fontScale: FontScale;
  fontFamily?: FontFamilyId;
  fontWeight?: FontWeightLevel;
  language?: AppLanguage;
  transitionMs?: PageTransitionMs;
  cardEdgeStyle?: CardEdgeStyle;
  cardCornerStyle?: CardCornerStyle;
  textContrast?: TextContrastLevel;
  hideExploreInspirations?: boolean;
  bgOpacity?: number;
  cardAlpha?: number;
  ambientMotion?: boolean;
  customBgDataUrl?: string;
  customBgName?: string;
  uiVersion?: number;
  uiLayoutStyle?: UiLayoutStyle;
  contentWidth?: ContentWidthMode;
  styleProfiles?: Partial<Record<UiLayoutStyle, UiStyleProfile>>;
  classicSurfaceBackup?: {
    cardEdgeStyle: CardEdgeStyle;
    cardCornerStyle: CardCornerStyle;
    cardAlpha: number;
  };
  customColors?: {
    paper: string;
    sheet: string;
    accent: string;
    ink?: string;
    border?: string;
  };
  savedCustomThemes?: CustomThemePreset[];
  activeCustomThemeId?: string;
}

export interface ProviderConfig {
  presetId: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature: number;
}

export interface VisionProviderConfig {
  enabled: boolean;
  sameAsMain: boolean;
  presetId: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface StudentProfile {
  name: string;
  stage: '初中' | '高中' | '大学' | '考研/考证' | '自学/通用';
  pacePreference: 'gentle' | 'balanced' | 'compact';
  tutorPersona?: 'teacher' | 'peer';
}

export interface SavedProviderEntry {
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature?: number;
}

export type SpeechLangMode = 'auto' | 'zh-CN' | 'ja-JP' | 'en-US' | 'ko-KR' | 'ru-RU';
export type SpeechRate = 0.55 | 0.6 | 0.7 | 0.85 | 1;
export type SpeechProviderMode = 'local-neural' | 'cloud-tts' | 'system';
export type CloudTtsProtocol = 'azure' | 'openai' | 'gemini';

export type FuriganaPosition = 'inline' | 'under' | 'over';
export type ForeignTargetLang = 'ja-JP' | 'en-US' | 'ko-KR' | 'ru-RU';

export interface SpeechSettings {
  provider: SpeechProviderMode;
  langMode: SpeechLangMode;
  rate: SpeechRate;
  volume?: number;
  furiganaPosition?: FuriganaPosition;
  /** Whether to render inline small speaker buttons next to foreign phrases in text (default: false -> clean reading + select-to-speak) */
  showInlineSpeakButtons?: boolean;
  // Plan A: Local Open-Source Sherpa-ONNX Neural Packs (Offline, Free)
  kokoroSid?: number;
  supertonicSid?: number;
  // Plan B: Free / High-Naturalness Cloud Neural TTS API + Local Disk Cache
  cloudProtocol?: CloudTtsProtocol;
  azureRegion?: string;
  azureKey?: string;
  azureVoices?: Partial<Record<Exclude<SpeechLangMode, 'auto'>, string>>;
  ttsBaseUrl?: string;
  ttsApiKey?: string;
  ttsModel?: string;
  ttsVoice?: string;
  geminiTtsKey?: string;
  geminiTtsVoice?: string;
  enableDiskCache?: boolean;
  // Fallback: OS Web Speech API
  preferredVoices?: Partial<Record<Exclude<SpeechLangMode, 'auto'>, string>>;
}

export type MemoryCategory = 'mastered' | 'weak' | 'habit';

export interface LearnerMemoryItem {
  id: string;
  subject: string;
  concept: string;
  detail: string;
  category: MemoryCategory;
  confidence: number;
  hitCount: number;
  source: 'auto' | 'manual';
  sourceMaterialId?: string;
  sourceQuestionId?: string;
  sourceExploreTopicId?: string;
  sourceLessonId?: string;
  sourceLabel?: string;
  createdAt: number;
  updatedAt: number;
}

export interface LearnerMemorySettings {
  enabled: boolean;
}

export type TeachingDepthMode = 'auto' | 'deep' | 'compact';

export interface AppSettings {
  mainProvider: ProviderConfig;
  visionProvider: VisionProviderConfig;
  savedMainProviders?: Record<string, SavedProviderEntry>;
  savedVisionProviders?: Record<string, SavedProviderEntry>;
  ocrMode: OcrMode;
  studentProfile: StudentProfile;
  showOriginalImageByDefault: boolean;
  appearance: AppearanceSettings;
  speech?: SpeechSettings;
  memory?: LearnerMemorySettings;
  academicVerification?: { enabled: boolean };
  teachingDepth?: TeachingDepthMode;
}

// Structured teaching blocks (inspired by vibe-learning + Socratic visual pedagogy)
export interface FocusBlock {
  t: 'focus';
  quote: string;
  note?: string;
}

export interface TextBlock {
  t: 'text';
  md: string;
}

export interface DrawViewBlock {
  t: 'view';
  kind: 'draw';
  title: string;
  alt: string;
  svg: string;
}

export interface StepsViewBlock {
  t: 'view';
  kind: 'steps';
  title: string;
  alt: string;
  steps: { say: string }[];
  svg: string;
}

export interface FormulaViewBlock {
  t: 'view';
  kind: 'formula';
  title?: string;
  tex: string;
  parts: { sym: string; means: string }[];
  read: string;
}

export interface CompareViewBlock {
  t: 'view';
  kind: 'compare';
  title?: string;
  items: { name: string }[];
  rows: { aspect: string; values: string[] }[];
  bottom?: string;
}

export interface CheckBlock {
  t: 'check';
  prompt: string;
  options: string[];
  multi?: boolean;
}

export interface HintsBlock {
  t: 'hints';
  items: string[];
}

export interface SessionHandoffNote {
  summary: string;
  nextFocus: string;
  updatedAt: number;
}

export interface MasteryReadyBlock {
  t: 'mastery_ready';
  summary: string;
}

export type SourceConsensusLevel = 'consensus' | 'classic' | 'debated' | 'emerging';

export interface SourceCitationItem {
  title: string;
  authors?: string;
  author?: string;
  work?: string;
  year?: string;
  field?: string;
  consensus?: SourceConsensusLevel;
  note?: string;
  query?: string;
  verifyQuery?: string;
}

export interface SourceBlock {
  t: 'source';
  items: SourceCitationItem[];
}

export type TeachingBlock =
  | FocusBlock
  | TextBlock
  | DrawViewBlock
  | StepsViewBlock
  | FormulaViewBlock
  | CompareViewBlock
  | CheckBlock
  | HintsBlock
  | MasteryReadyBlock
  | SourceBlock;

export interface MemoryRecallSummary {
  count: number;
  label: string;
  concepts: Array<{
    concept: string;
    category: MemoryCategory;
    subject?: string;
  }>;
}

export interface TeachingTurn {
  id: string;
  role: 'user' | 'assistant';
  createdAt: number;
  userText?: string;
  hidden?: boolean;
  blocks: TeachingBlock[];
  rawText?: string;
  memoryRecall?: MemoryRecallSummary;
  streaming?: boolean;
  error?: string;
}

export interface SideBranch {
  id: string;
  anchorText: string;
  anchorSource: 'question' | 'turn';
  anchorTurnId?: string;
  title: string;
  createdAt: number;
  resolved?: boolean;
  colorTag?: 'terracotta' | 'sage' | 'amber' | 'plum' | 'slate';
  turns: TeachingTurn[];
}

export interface TextHighlight {
  id: string;
  text: string;
  source: 'question' | 'turn';
  sourceId?: string;
  createdAt: number;
}

export interface PrerequisiteConcept {
  id: string;
  name: string;
  brief: string;
}

export type DiagnosticLevel = 'guided_probe' | 'quick_solve' | 'zero_base' | 'concept_fuzzy' | 'stuck_midway';
export type ConceptKnowledgeState = 'know' | 'fuzzy' | 'unknown';

export interface DiagnosticResult {
  completed: boolean;
  level: DiagnosticLevel;
  conceptStates: Record<string, ConceptKnowledgeState>;
  unfamiliarConceptIds?: string[];
  stuckNote?: string;
  confusedQuote?: string;
  completedAt?: number;
}

export interface FeynmanAttempt {
  id: string;
  createdAt: number;
  studentExplanation: string;
  blocks: TeachingBlock[];
  verdict: 'mastered' | 'partial' | 'needs_fix';
  savedModelId?: string;
}

export interface TransferQuiz {
  id: string;
  createdAt: number;
  stem: string;
  options?: string[];
  hint: string;
  targetConcept: string;
  studentAnswer?: string;
  feedbackBlocks?: TeachingBlock[];
  passed?: boolean;
}

export interface ReviewSchedule {
  nextReviewAt: number;
  intervalDays: number;
  easeFactor: number;
  reviewCount: number;
  lastReviewedAt: number;
}

export type MasteryStatus = 'not_started' | 'learning' | 'verified' | 'mastered';

export interface QuestionItem {
  id: string;
  materialId: string;
  indexLabel: string;
  questionType: string;
  difficulty: '基础' | '中等' | '拔高';
  subjectTag: string;
  stem: string;
  options?: string[];
  sourceImageIndex?: number;
  prerequisites: PrerequisiteConcept[];
  hiddenScaffold?: {
    keyInsight: string;
    stepsOutline: string[];
    commonTraps: string[];
    referenceAnswer?: string;
  };
  diagnostic?: DiagnosticResult;
  highlights: TextHighlight[];
  turns: TeachingTurn[];
  branches: SideBranch[];
  feynmanAttempts: FeynmanAttempt[];
  transferQuizzes: TransferQuiz[];
  handoffNote?: SessionHandoffNote;
  masteryStatus: MasteryStatus;
  reviewSchedule?: ReviewSchedule;
  updatedAt: number;
}

export interface MaterialAssessment {
  summary: string;
  knowledgeMap: { name: string; importance: '核心' | '重要' | '拓展'; questionCount: number; brief: string }[];
  questionTypes: { type: string; count: number; tip: string }[];
  difficultyOverview: string;
  recommendedOrder: string[];
  studyAdvice: string;
}

export type MaterialStatus = 'queued' | 'extracting' | 'analyzing' | 'ready' | 'error';

export interface StudyMaterial {
  id: string;
  title: string;
  subject: string;
  sourceType: 'image' | 'pdf' | 'docx' | 'text' | 'demo';
  fileName: string;
  createdAt: number;
  updatedAt: number;
  status: MaterialStatus;
  progressText: string;
  progressPercent: number;
  errorMessage?: string;
  extractionMethod?: string;
  rawExtractedText: string;
  sourceImages?: string[];
  assessment?: MaterialAssessment;
  autoZeroBase?: boolean;
  autoQuickSolve?: boolean;
  userNote?: string;
  pinned?: boolean;
  pinnedAt?: number;
  questions: QuestionItem[];
}

export type MentalModelKind =
  | 'draw'
  | 'steps'
  | 'formula'
  | 'question'
  | 'explore-stage'
  | 'explore-lesson';

export interface MentalModelCard {
  id: string;
  title: string;
  subject: string;
  summary: string;
  svg?: string;
  kind: MentalModelKind;
  steps?: { say: string }[];
  formulaTex?: string;
  formulaParts?: { sym: string; means: string }[];
  formulaRead?: string;
  // Snapshot fields for bookmarked Desk Questions & Free Exploration Stages/Lessons
  questionIndexLabel?: string;
  questionStem?: string;
  questionOptions?: string[];
  keyTakeaway?: string;
  stageGoal?: string;
  stageLessons?: { id: string; title: string; brief: string; status: 'not_started' | 'learning' | 'completed' }[];
  // Deep-link source references
  sourceMaterialId?: string;
  sourceQuestionId?: string;
  sourceExploreTopicId?: string;
  sourceStageId?: string;
  sourceLessonId?: string;
  createdAt: number;
  reviewSchedule: ReviewSchedule;
}

// Free Exploration Studio (Curiosity-driven learning beyond exam papers)
export type ExplorationMode = 'roadmap' | 'concept' | 'example';

export interface RoadmapLesson {
  id: string;
  title: string;
  brief: string;
  status: 'not_started' | 'learning' | 'completed';
  dependsOn?: string[];
  skipped?: boolean;
  turns: TeachingTurn[];
  branches: SideBranch[];
  feynmanAttempts?: FeynmanAttempt[];
  transferQuizzes?: TransferQuiz[];
  handoffNote?: SessionHandoffNote;
}

export interface RoadmapStage {
  id: string;
  title: string;
  goal: string;
  lessons: RoadmapLesson[];
}

export interface ConceptExtension {
  id: string;
  title: string;
  angle: string;
  description: string;
}

export interface ConceptNode {
  id: string;
  title: string;
  prompt: string;
  parentId?: string;
  createdAt: number;
  turns: TeachingTurn[];
  branches: SideBranch[];
  extensions: ConceptExtension[];
  completed?: boolean;
  feynmanAttempts?: FeynmanAttempt[];
  transferQuizzes?: TransferQuiz[];
  handoffNote?: SessionHandoffNote;
}

export interface ExplorationTopic {
  id: string;
  title: string;
  domain: string;
  mode: ExplorationMode;
  planningPhase: 'co_plan' | 'active';
  initialGoal: string;
  userNote?: string;
  exampleSourceName?: string;
  exampleContent?: string;
  exampleImages?: string[];
  coPlanTurns: TeachingTurn[];
  overview?: string;
  stages: RoadmapStage[];
  activeLessonId?: string;
  conceptNodes: ConceptNode[];
  activeNodeId?: string;
  targetLang?: ForeignTargetLang | 'none';
  depthOverride?: 'deep' | 'compact';
  pinned?: boolean;
  pinnedAt?: number;
  createdAt: number;
  updatedAt: number;
}

export interface QuickChatAttachment {
  id: string;
  name: string;
  kind: 'image' | 'pdf' | 'docx' | 'text';
  metaLabel: string;
  extractedText?: string;
  images?: string[];
}

export interface QuickChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  images?: string[];
  attachments?: QuickChatAttachment[];
  followUps?: string[];
  memoryRecall?: MemoryRecallSummary;
  createdAt: number;
  streaming?: boolean;
  error?: string;
}

export interface QuickChatSession {
  id: string;
  title: string;
  messages: QuickChatMessage[];
  useMemory?: boolean;
  pinned?: boolean;
  pinnedAt?: number;
  createdAt: number;
  updatedAt: number;
}

export interface WarmLampDatabase {
  schemaVersion: number;
  settings: AppSettings;
  materials: StudyMaterial[];
  mentalModels: MentalModelCard[];
  explorations: ExplorationTopic[];
  chats?: QuickChatSession[];
  learnerMemories?: LearnerMemoryItem[];
}
