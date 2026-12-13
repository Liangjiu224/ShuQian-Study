import { completeChatOnce } from '../ai/client';
import { extractJsonObject } from '../ai/jsonl-parser';
import {
  buildBatchQuestionTagPrompt,
  buildMaterialIngestPrompt,
  buildWholePaperAssessmentPrompt,
} from '../pedagogy/prompts';
import {
  AppSettings,
  MaterialAssessment,
  QuestionItem,
  StudyMaterial,
} from '../types';
import { parseStructuredExam, PreParsedQuestion } from './exam-parser';
import { extractMaterialContent, UploadedSourceInput } from './extractor';

interface RawIngestResponse {
  title?: string;
  subject?: string;
  assessment?: Partial<MaterialAssessment>;
  questions?: Array<{
    indexLabel?: string;
    questionType?: string;
    difficulty?: '基础' | '中等' | '拔高';
    subjectTag?: string;
    stem?: string;
    options?: string[];
    prerequisites?: Array<{ id?: string; name: string; brief: string }>;
    hiddenScaffold?: {
      keyInsight?: string;
      stepsOutline?: string[];
      commonTraps?: string[];
      referenceAnswer?: string;
    };
  }>;
}

interface BatchTagResponse {
  subject?: string;
  items?: Array<{
    num?: number;
    questionType?: string;
    difficulty?: '基础' | '中等' | '拔高';
    subjectTag?: string;
    prerequisites?: Array<{ name?: string; brief?: string }>;
    keyInsight?: string;
    commonTrap?: string;
  }>;
}

interface AssessmentOnlyResponse {
  title?: string;
  subject?: string;
  assessment?: Partial<MaterialAssessment>;
}

export function createId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

const str = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && v.trim().length > 0) : [];

function toQuestionItemFromPreParsed(
  materialId: string,
  pq: PreParsedQuestion,
  subject: string,
  hasImages: boolean,
  now: number
): QuestionItem {
  return {
    id: createId('q'),
    materialId,
    indexLabel: pq.indexLabel,
    questionType: pq.questionType,
    difficulty: '中等',
    subjectTag: subject || '综合考点',
    stem: pq.stem,
    options: pq.options,
    sourceImageIndex: hasImages ? 0 : undefined,
    prerequisites: [
      { id: 'p1', name: '题干核心概念', brief: '读懂题目里的关键词和已知条件' },
      { id: 'p2', name: '核心规律应用', brief: '把已知条件对应到正确原理或语法' },
    ],
    hiddenScaffold: pq.referenceAnswer
      ? {
          keyInsight: '结合题干关键词辨析核心概念',
          stepsOutline: [],
          commonTraps: [],
          referenceAnswer: pq.referenceAnswer,
        }
      : undefined,
    highlights: [],
    turns: [],
    branches: [],
    feynmanAttempts: [],
    transferQuizzes: [],
    masteryStatus: 'not_started',
    updatedAt: now,
  };
}

/**
 * Fallback local rule-based splitter if the user hasn't configured an AI API yet
 * OR if a document needs offline structural splitting.
 */
function buildFallbackQuestions(
  materialId: string,
  rawText: string,
  subject: string,
  hasImages = false
): QuestionItem[] {
  const now = Date.now();
  const structured = parseStructuredExam(rawText);
  if (structured.isStructuredExam && structured.questions.length > 0) {
    return structured.questions.map((pq) =>
      toQuestionItemFromPreParsed(materialId, pq, subject, hasImages, now)
    );
  }

  const parts = structured.bodyText
    .split(/(?=(?:^|\n)\s*(?:\d+[.、)）]|第[一二三四五六七八九十\d]+题))/g)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks = parts.length > 0 ? parts : [structured.bodyText.trim()].filter(Boolean);

  return chunks.map((stem, idx) => ({
    id: createId('q'),
    materialId,
    indexLabel: `第 ${idx + 1} 题`,
    questionType: '综合练习题',
    difficulty: '中等',
    subjectTag: subject || '待AI细化',
    stem,
    options: [],
    sourceImageIndex: hasImages ? 0 : undefined,
    prerequisites: [
      { id: 'p1', name: '题干核心概念', brief: '读懂题目里的关键词和已知条件' },
      { id: 'p2', name: '模型与公式建立', brief: '知道把已知条件翻译成什么规律' },
    ],
    highlights: [],
    turns: [],
    branches: [],
    feynmanAttempts: [],
    transferQuizzes: [],
    masteryStatus: 'not_started',
    updatedAt: now,
  }));
}

// Keep completed work when the model reorders, rewrites or splits a question.
export function mergeReanalyzedQuestions(previous: QuestionItem[], analyzed: QuestionItem[]): QuestionItem[] {
  const remaining = new Set(previous);
  const merged = analyzed.map((fresh) => {
    const matches = [...remaining].filter(
      (q) =>
        q.stem.trim() === fresh.stem.trim() &&
        JSON.stringify(q.options) === JSON.stringify(fresh.options)
    );
    const old = matches.length === 1 ? matches[0] : matches.find((q) => q.indexLabel === fresh.indexLabel);
    if (!old) return fresh;
    remaining.delete(old);
    return {
      ...old,
      indexLabel: fresh.indexLabel,
      questionType: fresh.questionType,
      difficulty: fresh.difficulty,
      subjectTag: fresh.subjectTag,
      hiddenScaffold: fresh.hiddenScaffold ?? old.hiddenScaffold,
      prerequisites: old.diagnostic ? old.prerequisites : fresh.prerequisites,
    };
  });
  return merged.concat(
    [...remaining].filter(
      (q) =>
        q.masteryStatus !== 'not_started' ||
        q.diagnostic ||
        q.highlights.length ||
        q.turns.length ||
        q.branches.length ||
        q.feynmanAttempts.length ||
        q.transferQuizzes.length ||
        q.reviewSchedule
    )
  );
}

function normalizeAssessment(
  raw: Partial<MaterialAssessment> | undefined,
  questions: QuestionItem[]
): MaterialAssessment {
  const typeCounts = new Map<string, number>();
  for (const q of questions) {
    typeCounts.set(q.questionType, (typeCounts.get(q.questionType) || 0) + 1);
  }
  const fallbackTypes = [...typeCounts.entries()].map(([type, count]) => ({
    type,
    count,
    tip: '先做 15 秒学前摸底，抓准题干关键词再一步步拆解',
  }));

  const parsedTypes = Array.isArray(raw?.questionTypes)
    ? raw!.questionTypes.filter(
        (q) => q && typeof q.type === 'string' && typeof q.tip === 'string' && typeof q.count === 'number'
      )
    : [];

  return {
    summary: str(raw?.summary) || `这份资料已整理出 ${questions.length} 道题，你可以按考点筛选或按顺序一题题轻松攻克。`,
    knowledgeMap: Array.isArray(raw?.knowledgeMap)
      ? raw!.knowledgeMap.filter(
          (k) => k && typeof k.name === 'string' && typeof k.brief === 'string' && typeof k.importance === 'string'
        )
      : [],
    questionTypes: parsedTypes.length > 0 ? parsedTypes : fallbackTypes,
    difficultyOverview: str(raw?.difficultyOverview) || '整体覆盖全面，适合由浅入深逐个击破。',
    recommendedOrder:
      Array.isArray(raw?.recommendedOrder) && raw!.recommendedOrder.length > 0
        ? strings(raw!.recommendedOrder)
        : questions.slice(0, 8).map((q) => q.indexLabel),
    studyAdvice: str(raw?.studyAdvice) || '每道题先花 15 秒做好摸底，遇到听不懂的词随时划词在侧栏追问。',
  };
}

function splitLongTextIntoChunks(text: string, maxChunkChars = 3200): string[] {
  const paragraphs = text.split(/\n{2,}/);
  const chunks: string[] = [];
  let current = '';
  for (const p of paragraphs) {
    if (current.length + p.length + 2 > maxChunkChars && current.trim()) {
      chunks.push(current.trim());
      current = p;
    } else {
      current = current ? `${current}\n\n${p}` : p;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

function mapRawAiQuestions(
  rawList: RawIngestResponse['questions'],
  materialId: string,
  subject: string,
  hasImages: boolean,
  now: number,
  indexOffset = 0
): QuestionItem[] {
  return (Array.isArray(rawList) ? rawList : [])
    .filter((q) => q && typeof q.stem === 'string' && q.stem.trim().length > 0)
    .map((q, idx) => ({
      id: createId('q'),
      materialId,
      indexLabel: str(q.indexLabel) || `第 ${indexOffset + idx + 1} 题`,
      questionType: str(q.questionType) || '综合题',
      difficulty: q.difficulty === '基础' || q.difficulty === '拔高' ? q.difficulty : '中等',
      subjectTag: str(q.subjectTag) || subject,
      stem: q.stem!.trim(),
      options: strings(q.options),
      sourceImageIndex: hasImages ? 0 : undefined,
      prerequisites:
        Array.isArray(q.prerequisites) && q.prerequisites.length > 0
          ? q.prerequisites
              .filter(Boolean)
              .slice(0, 4)
              .map((p, pIdx) => ({
                id: str(p.id) || `p${pIdx + 1}`,
                name: str(p.name) || `前置点 ${pIdx + 1}`,
                brief: str(p.brief) || '本题会用到的基础知识',
              }))
          : [
              { id: 'p1', name: '题干条件翻译', brief: '看懂题目告诉我们的已知信息' },
              { id: 'p2', name: '核心规律建模', brief: '把已知条件对应到学科规律' },
            ],
      hiddenScaffold: q.hiddenScaffold
        ? {
            keyInsight: str(q.hiddenScaffold.keyInsight) || '',
            stepsOutline: strings(q.hiddenScaffold.stepsOutline),
            commonTraps: strings(q.hiddenScaffold.commonTraps),
            referenceAnswer: str(q.hiddenScaffold.referenceAnswer),
          }
        : undefined,
      highlights: [],
      turns: [],
      branches: [],
      feynmanAttempts: [],
      transferQuizzes: [],
      masteryStatus: 'not_started',
      updatedAt: now,
    }));
}

async function runStructuredExamBatchedAi(params: {
  materialId: string;
  fileName: string;
  detectedTitle?: string;
  preParsed: PreParsedQuestion[];
  hasImages: boolean;
  userNote?: string;
  settings: AppSettings;
  onUpdate: (patch: Partial<StudyMaterial>) => void;
  signal?: AbortSignal;
}): Promise<{ title: string; subject: string; assessment: MaterialAssessment; questions: QuestionItem[] }> {
  const { materialId, fileName, detectedTitle, preParsed, hasImages, userNote, settings, onUpdate, signal } = params;
  const now = Date.now();
  const BATCH_SIZE = 25;
  const batches: PreParsedQuestion[][] = [];
  for (let i = 0; i < preParsed.length; i += BATCH_SIZE) {
    batches.push(preParsed.slice(i, i + BATCH_SIZE));
  }

  const tagByNum = new Map<number, NonNullable<BatchTagResponse['items']>[number]>();
  const subjectVotes = new Map<string, number>();
  let completedBatches = 0;

  onUpdate({
    progressPercent: 64,
    progressText: `已精准识别 ${preParsed.length} 道原题，AI 正在分 ${batches.length} 批标注知识点与破题抓手...`,
  });

  // Process up to 2 batches concurrently to stay fast while avoiding rate limits
  let cursor = 0;
  const runBatchWorker = async () => {
    while (cursor < batches.length) {
      const batchIdx = cursor++;
      const batch = batches[batchIdx];
      signal?.throwIfAborted();

      let parsed: BatchTagResponse | null = null;
      for (let attempt = 0; attempt < 2 && !parsed; attempt++) {
        try {
          const messages = buildBatchQuestionTagPrompt(batch, fileName, settings.studentProfile);
          const raw = await completeChatOnce({
            provider: { ...settings.mainProvider, temperature: 0.2 },
            messages,
            signal,
            maxTokens: 4096,
            jsonMode: true,
          });
          parsed = extractJsonObject<BatchTagResponse>(raw);
        } catch (err) {
          if (signal?.aborted) throw err;
          if (attempt === 1) {
            console.warn(`[ingest] Batch ${batchIdx + 1} tagging fallback:`, err);
          }
        }
      }

      if (parsed) {
        const sub = str(parsed.subject);
        if (sub) subjectVotes.set(sub, (subjectVotes.get(sub) || 0) + 1);
        for (const item of Array.isArray(parsed.items) ? parsed.items : []) {
          if (item && typeof item.num === 'number') {
            tagByNum.set(item.num, item);
          }
        }
      }

      completedBatches++;
      const doneQuestions = Math.min(preParsed.length, completedBatches * BATCH_SIZE);
      onUpdate({
        progressPercent: Math.round(64 + (completedBatches / batches.length) * 24),
        progressText: `AI 正在分析知识点（已完成 ${doneQuestions}/${preParsed.length} 题）...`,
      });
    }
  };

  await Promise.all(Array.from({ length: Math.min(2, batches.length) }, () => runBatchWorker()));

  const topSubject =
    [...subjectVotes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '综合';

  const questions: QuestionItem[] = preParsed.map((pq) => {
    const meta = tagByNum.get(pq.num);
    const prereqs =
      Array.isArray(meta?.prerequisites) && meta!.prerequisites.length > 0
        ? meta!.prerequisites
            .filter((p) => p && str(p.name))
            .slice(0, 4)
            .map((p, idx) => ({
              id: `p${idx + 1}`,
              name: str(p.name),
              brief: str(p.brief) || '本题会用到的前置概念',
            }))
        : [
            { id: 'p1', name: str(meta?.subjectTag) || '核心知识点', brief: '掌握本题考查的核心定义与规则' },
            { id: 'p2', name: '选项辨析能力', brief: '区分正确概念与常见干扰项' },
          ];

    const keyInsight = str(meta?.keyInsight);
    const commonTrap = str(meta?.commonTrap);
    const hasScaffold = Boolean(keyInsight || commonTrap || pq.referenceAnswer);

    return {
      id: createId('q'),
      materialId,
      indexLabel: pq.indexLabel,
      questionType: str(meta?.questionType) || pq.questionType,
      difficulty:
        meta?.difficulty === '基础' || meta?.difficulty === '拔高' ? meta.difficulty : '中等',
      subjectTag: str(meta?.subjectTag) || topSubject,
      stem: pq.stem,
      options: pq.options,
      sourceImageIndex: hasImages ? 0 : undefined,
      prerequisites: prereqs,
      hiddenScaffold: hasScaffold
        ? {
            keyInsight: keyInsight || '聚焦题干关键词，联系对应基础概念',
            stepsOutline: [],
            commonTraps: commonTrap ? [commonTrap] : [],
            referenceAnswer: pq.referenceAnswer,
          }
        : undefined,
      highlights: [],
      turns: [],
      branches: [],
      feynmanAttempts: [],
      transferQuizzes: [],
      masteryStatus: 'not_started',
      updatedAt: now,
    };
  });

  // Stage 2: Compact whole-paper assessment report
  onUpdate({
    progressPercent: 90,
    progressText: `正在生成整卷体检报告（共 ${questions.length} 题）...`,
  });

  const tagCounts = new Map<string, number>();
  const typeCounts = new Map<string, number>();
  for (const q of questions) {
    tagCounts.set(q.subjectTag, (tagCounts.get(q.subjectTag) || 0) + 1);
    typeCounts.set(q.questionType, (typeCounts.get(q.questionType) || 0) + 1);
  }
  const tagStats = [...tagCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([tag, count]) => ({ tag, count }));
  const typeStats = [...typeCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([type, count]) => ({ type, count }));

  // Evenly sample 12 representative stems across the whole exam
  const stride = Math.max(1, Math.floor(questions.length / 12));
  const sampleStems: string[] = [];
  for (let i = 0; i < questions.length && sampleStems.length < 12; i += stride) {
    const q = questions[i];
    sampleStems.push(`${q.indexLabel} [${q.subjectTag}]: ${q.stem.slice(0, 90)}`);
  }

  let assessResp: AssessmentOnlyResponse | null = null;
  try {
    const assessRaw = await completeChatOnce({
      provider: { ...settings.mainProvider, temperature: 0.25 },
      messages: buildWholePaperAssessmentPrompt({
        fileName,
        titleHint: detectedTitle,
        subjectHint: topSubject,
        totalQuestions: questions.length,
        tagStats,
        typeStats,
        sampleStems,
        profile: settings.studentProfile,
        userNote,
      }),
      signal,
      maxTokens: 2048,
      jsonMode: true,
    });
    assessResp = extractJsonObject<AssessmentOnlyResponse>(assessRaw);
  } catch (err) {
    if (signal?.aborted) throw err;
    console.warn('[ingest] Whole-paper assessment fallback:', err);
  }

  const finalSubject = str(assessResp?.subject) || topSubject;
  const finalTitle =
    str(assessResp?.title) || detectedTitle || fileName.replace(/\.[^.]+$/, '') || '学习资料';
  const assessment = normalizeAssessment(assessResp?.assessment, questions);

  // Fill knowledgeMap from tagStats if AI assessment fell back
  if (assessment.knowledgeMap.length === 0 && tagStats.length > 0) {
    assessment.knowledgeMap = tagStats.slice(0, 8).map((t, i) => ({
      name: t.tag,
      importance: i < 3 ? '核心' : i < 6 ? '重要' : '拓展',
      questionCount: t.count,
      brief: `本卷共出现 ${t.count} 道相关题目`,
    }));
  }

  return {
    title: finalTitle,
    subject: finalSubject,
    assessment,
    questions,
  };
}

export interface IngestCallbacks {
  onUpdate: (patch: Partial<StudyMaterial>) => void;
}

/**
 * Runs the full background ingestion pipeline for an uploaded learning file:
 * Step 1: Extract text/images (PDF / DOCX / Image dual-channel OCR / Text)
 * Step 2: Locally normalize & pre-parse exam structure (questions, options, answer key, strip 答题卡)
 * Step 3: Scalable AI enrichment & whole-paper assessment (batched for large exams so it NEVER truncates!)
 */
export async function runMaterialIngestionPipeline(
  materialId: string,
  input: UploadedSourceInput,
  settings: AppSettings,
  callbacks: IngestCallbacks,
  signal?: AbortSignal
): Promise<void> {
  try {
    callbacks.onUpdate({
      status: 'extracting',
      progressPercent: 10,
      progressText: '正在准备读取学习资料...',
      errorMessage: undefined,
    });

    const extracted = await extractMaterialContent(
      input,
      settings,
      (percent, message) => {
        callbacks.onUpdate({
          status: 'extracting',
          progressPercent: Math.min(55, Math.round(percent * 0.55)),
          progressText: message,
        });
      },
      signal
    );

    if (!extracted.rawText.trim()) {
      throw new Error('未能提取到有效题目文字，请检查文件是否清晰或为空。');
    }

    const preParsedExam = parseStructuredExam(extracted.rawText);

    callbacks.onUpdate({
      sourceType: extracted.sourceType,
      rawExtractedText: extracted.rawText,
      sourceImages: extracted.images,
      extractionMethod: extracted.method,
      status: 'analyzing',
      progressPercent: 60,
      progressText:
        preParsedExam.isStructuredExam
          ? `文字已提取（共 ${preParsedExam.questions.length} 题），正在分批评估知识点...`
          : '文字已提取，正在后台切分单题并生成整卷体检评估...',
    });

    const hasMainApi =
      Boolean(settings.mainProvider.apiKey.trim()) ||
      settings.mainProvider.baseUrl.includes('127.0.0.1') ||
      settings.mainProvider.baseUrl.includes('localhost');

    if (!hasMainApi) {
      const fallbackQuestions = buildFallbackQuestions(
        materialId,
        extracted.rawText,
        '综合',
        extracted.images.length > 0
      );
      callbacks.onUpdate({
        title: preParsedExam.detectedTitle || input.name.replace(/\.[^.]+$/, '') || '新上传资料',
        subject: '待配置 AI 深度评估',
        status: 'ready',
        progressPercent: 100,
        progressText: `已完成本地识题切分（共 ${fallbackQuestions.length} 题，配置 API 后可一键深度评估）`,
        assessment: {
          summary: `已成功通过本地通道提取并切分 ${fallbackQuestions.length} 道题目${Object.keys(preParsedExam.answerMap).length > 0 ? `（并自动匹配了 ${Object.keys(preParsedExam.answerMap).length} 题参考答案）` : ''}。填入 DeepSeek 或免费公益 API 密钥后，点击「重新 AI 整卷评估」即可获得完整知识点图谱与一对一微步教学。`,
          knowledgeMap: [],
          questionTypes: [
            { type: '初步切分题', count: fallbackQuestions.length, tip: '配置 API 后自动识别精准题型' },
          ],
          difficultyOverview: '等待 AI 评估难度梯度',
          recommendedOrder: fallbackQuestions.slice(0, 8).map((q) => q.indexLabel),
          studyAdvice: '先到右上角「设置 → AI 接口」填好免费或 DeepSeek 密钥，就能立刻开启舒芊 AI 导师陪伴讲解。',
        },
        questions: fallbackQuestions,
        updatedAt: Date.now(),
      });
      return;
    }

    // PATH A: Structured multi-question exam (>= 8 questions) -> Batched lightweight enrichment!
    if (preParsedExam.isStructuredExam && preParsedExam.questions.length >= 8) {
      const result = await runStructuredExamBatchedAi({
        materialId,
        fileName: input.name,
        detectedTitle: preParsedExam.detectedTitle,
        preParsed: preParsedExam.questions,
        hasImages: extracted.images.length > 0,
        userNote: input.userNote,
        settings,
        onUpdate: callbacks.onUpdate,
        signal,
      });

      const answerCount = Object.keys(preParsedExam.answerMap).length;
      callbacks.onUpdate({
        title: result.title,
        subject: result.subject,
        assessment: result.assessment,
        questions: result.questions,
        status: 'ready',
        progressPercent: 100,
        progressText: `整理完成 · 共识别 ${result.questions.length} 道题${answerCount > 0 ? `（已自动收录 ${answerCount} 题参考答案）` : ''}`,
        updatedAt: Date.now(),
      });
      return;
    }

    // PATH B: Long unstructured material (> 3800 chars, e.g., long study notes or messy OCR) -> Chunked extraction
    if (preParsedExam.bodyText.length > 3800) {
      const chunks = splitLongTextIntoChunks(preParsedExam.bodyText, 3200);
      const allQuestions: QuestionItem[] = [];
      let detectedSubject = '综合';
      let detectedTitle = preParsedExam.detectedTitle || input.name.replace(/\.[^.]+$/, '') || '学习资料';
      const now = Date.now();

      for (let i = 0; i < chunks.length; i++) {
        signal?.throwIfAborted();
        callbacks.onUpdate({
          progressPercent: Math.round(62 + (i / chunks.length) * 26),
          progressText: `资料较长，AI 正在分块解析第 ${i + 1}/${chunks.length} 部分...`,
        });
        try {
          const rawResp = await completeChatOnce({
            provider: { ...settings.mainProvider, temperature: 0.2 },
            messages: buildMaterialIngestPrompt(chunks[i], `${input.name} (第${i + 1}部分)`, settings.studentProfile, input.userNote),
            signal,
            maxTokens: 4096,
            jsonMode: true,
          });
          const parsed = extractJsonObject<RawIngestResponse>(rawResp);
          if (i === 0) {
            if (str(parsed.subject)) detectedSubject = str(parsed.subject);
            if (str(parsed.title)) detectedTitle = str(parsed.title);
          }
          const qs = mapRawAiQuestions(
            parsed.questions,
            materialId,
            detectedSubject,
            extracted.images.length > 0,
            now,
            allQuestions.length
          );
          allQuestions.push(...qs);
        } catch (err) {
          if (signal?.aborted) throw err;
          console.warn(`[ingest] Chunk ${i + 1} fallback:`, err);
        }
      }

      const finalQuestions =
        allQuestions.length > 0
          ? allQuestions
          : buildFallbackQuestions(materialId, extracted.rawText, detectedSubject, extracted.images.length > 0);

      callbacks.onUpdate({
        progressPercent: 92,
        progressText: '正在汇总整份资料体检报告...',
      });

      const tagCounts = new Map<string, number>();
      const typeCounts = new Map<string, number>();
      for (const q of finalQuestions) {
        tagCounts.set(q.subjectTag, (tagCounts.get(q.subjectTag) || 0) + 1);
        typeCounts.set(q.questionType, (typeCounts.get(q.questionType) || 0) + 1);
      }

      let assessResp: AssessmentOnlyResponse | null = null;
      try {
        const raw = await completeChatOnce({
          provider: { ...settings.mainProvider, temperature: 0.25 },
          messages: buildWholePaperAssessmentPrompt({
            fileName: input.name,
            titleHint: detectedTitle,
            subjectHint: detectedSubject,
            totalQuestions: finalQuestions.length,
            tagStats: [...tagCounts.entries()].map(([tag, count]) => ({ tag, count })),
            typeStats: [...typeCounts.entries()].map(([type, count]) => ({ type, count })),
            sampleStems: finalQuestions.slice(0, 12).map((q) => `${q.indexLabel}: ${q.stem.slice(0, 90)}`),
            profile: settings.studentProfile,
            userNote: input.userNote,
          }),
          signal,
          maxTokens: 2048,
          jsonMode: true,
        });
        assessResp = extractJsonObject<AssessmentOnlyResponse>(raw);
      } catch (err) {
        if (signal?.aborted) throw err;
      }

      callbacks.onUpdate({
        title: str(assessResp?.title) || detectedTitle,
        subject: str(assessResp?.subject) || detectedSubject,
        assessment: normalizeAssessment(assessResp?.assessment, finalQuestions),
        questions: finalQuestions,
        status: 'ready',
        progressPercent: 100,
        progressText: `整理完成 · 共识别 ${finalQuestions.length} 道题`,
        updatedAt: Date.now(),
      });
      return;
    }

    // PATH C: Compact material (1~7 questions or <= 3800 chars) -> Single fast call with jsonMode + 8192 tokens
    const promptMessages = buildMaterialIngestPrompt(
      preParsedExam.bodyText || extracted.rawText,
      input.name,
      settings.studentProfile,
      input.userNote
    );
    const rawAiResp = await completeChatOnce({
      provider: { ...settings.mainProvider, temperature: 0.2 },
      messages: promptMessages,
      signal,
      maxTokens: 8192,
      jsonMode: true,
    });

    callbacks.onUpdate({
      progressPercent: 90,
      progressText: '正在整理知识点图谱与学前摸底卡...',
    });

    const parsed = extractJsonObject<RawIngestResponse>(rawAiResp);
    const now = Date.now();
    const subject = str(parsed.subject) || '综合';
    const questions = mapRawAiQuestions(
      parsed.questions,
      materialId,
      subject,
      extracted.images.length > 0,
      now
    );

    const finalQuestions =
      questions.length > 0
        ? questions
        : buildFallbackQuestions(materialId, extracted.rawText, subject, extracted.images.length > 0);

    // Attach parsed reference answers if available and missing
    for (let i = 0; i < finalQuestions.length; i++) {
      const refAns = preParsedExam.answerMap[i + 1];
      if (refAns && !finalQuestions[i].hiddenScaffold?.referenceAnswer) {
        finalQuestions[i].hiddenScaffold = {
          keyInsight: finalQuestions[i].hiddenScaffold?.keyInsight || '',
          stepsOutline: finalQuestions[i].hiddenScaffold?.stepsOutline || [],
          commonTraps: finalQuestions[i].hiddenScaffold?.commonTraps || [],
          referenceAnswer: refAns,
        };
      }
    }

    callbacks.onUpdate({
      title: str(parsed.title) || preParsedExam.detectedTitle || input.name.replace(/\.[^.]+$/, '') || '学习资料',
      subject,
      assessment: normalizeAssessment(parsed.assessment, finalQuestions),
      questions: finalQuestions,
      status: 'ready',
      progressPercent: 100,
      progressText: `整理完成 · 共识别 ${finalQuestions.length} 道题`,
      updatedAt: now,
    });
  } catch (err) {
    callbacks.onUpdate({
      status: 'error',
      subject: '待重试',
      progressText: '后台处理中断',
      errorMessage: (err as Error)?.message || '资料解析时遇到未知错误',
      updatedAt: Date.now(),
    });
  }
}
