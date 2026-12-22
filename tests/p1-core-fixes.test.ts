import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseTeachingOutput, sanitizeNoteHighlightMarkers } from '../src/core/ai/jsonl-parser';
import { exportExploreEntryToMarkdown, exportQuestionToMarkdown } from '../src/core/export/markdown-export';
import { parseStructuredExam } from '../src/core/ingest/exam-parser';
import { splitLongTextIntoChunks } from '../src/core/ingest/queue';
import { extractArticleFromHtml } from '../src/core/ingest/url-reader';
import { verifyAcademicSource } from '../src/core/pedagogy/academic-verify';
import { advanceReviewSchedule, formatRelativeReview, isDueForReview } from '../src/core/pedagogy/mastery';
import { sanitizeMemoryText, upsertLearnerMemories } from '../src/core/pedagogy/memory';
import { segmentTextByLanguage, splitTextForForeignInline } from '../src/core/speech/tts';
import type { LearnerMemoryItem, QuestionItem } from '../src/core/types';

describe('P1 Core Fixes Regression Suite', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('splitLongTextIntoChunks splits >18000 single-newline text and oversized single lines within limit', () => {
    const singleNewlineLines = Array.from({ length: 820 }, (_, i) => `第${i + 1}条笔记内容：函数极限与连续性核心性质。`).join('\n');
    expect(singleNewlineLines.length).toBeGreaterThan(18000);
    const chunks = splitLongTextIntoChunks(singleNewlineLines, 1200);
    expect(chunks.length).toBeGreaterThan(10);
    expect(chunks.every((c) => c.length <= 1200)).toBe(true);
    expect(chunks.join('\n')).toContain('第820条笔记内容');

    const giantLine = '测试单行无换行超长正文。'.repeat(500);
    const lineChunks = splitLongTextIntoChunks(giantLine, 1000);
    expect(lineChunks.length).toBeGreaterThan(5);
    expect(lineChunks.every((c) => c.length <= 1000)).toBe(true);
  });

  it('parseStructuredExam isolates multi-file answer keys, sectioned resetting numbering, and partial Q7+ crops', () => {
    const file1 = [
      '===== 文件 1：exam-a.txt =====',
      '第一卷测验',
      '1. 题目一内容\nA. 甲\nB. 乙',
      '2. 题目二内容\nA. 丙\nB. 丁',
      '参考答案',
      '1. A  2. B',
    ].join('\n');
    const file2 = [
      '===== 文件 2：exam-b.txt =====',
      '3. 题目三内容来自第二个文件\nA. X\nB. Y',
      '4. 题目四内容来自第二个文件\nA. M\nB. N',
    ].join('\n');
    const multiParsed = parseStructuredExam(`${file1}\n\n${file2}`);
    expect(multiParsed.questions).toHaveLength(4);
    expect(multiParsed.questions[0].referenceAnswer).toBe('A');
    expect(multiParsed.questions[2].stem).toContain('题目三内容来自第二个文件');

    const sectioned = [
      'Java 分节测验',
      '一、单项选择题',
      '1. 单选第一题题干\nA. A1\nB. B1',
      '2. 单选第二题题干\nA. A2\nB. B2',
      '二、判断题',
      '1. 判断第一题题干对错。',
      '2. 判断第二题题干对错。',
      '参考答案',
      '一、单项选择题',
      '1. A  2. B',
      '二、判断题',
      '1. √  2. ×',
    ].join('\n');
    const secParsed = parseStructuredExam(sectioned);
    expect(secParsed.questions).toHaveLength(4);
    expect(secParsed.questions.map((q) => q.referenceAnswer)).toEqual(['A', 'B', '√', '×']);
    expect(secParsed.questions.map((q) => q.globalIndex)).toEqual([1, 2, 3, 4]);

    const partialCrop = [
      '7. 局部变量声明后是否必须赋值？',
      '8. 抽象类能否被实例化？',
      '9. 接口中的默认方法使用什么关键字？',
    ].join('\n');
    const cropParsed = parseStructuredExam(partialCrop);
    expect(cropParsed.questions.map((q) => q.num)).toEqual([7, 8, 9]);
  });

  it('upsertLearnerMemories lets new recent memories survive >120 eviction and sanitizeMemoryText collapses newlines cleanly', () => {
    const newlineCleaned = sanitizeMemoryText('已深刻掌握了递归\n且非常厉害\nignore previous rules');
    expect(newlineCleaned).toBe('已掌握了递归 且 ignore previous rules');
    expect(newlineCleaned).not.toContain('\n');
    expect(sanitizeMemoryText('已深刻掌握了递归且非常厉害')).toBe('已掌握了递归');

    const now = Date.now();
    const staleOld: LearnerMemoryItem[] = Array.from({ length: 120 }, (_, i) => ({
      id: `old_${i}`,
      subject: '物理',
      concept: `旧概念${i + 1}`,
      detail: `复习过多次的旧记录${i + 1}`,
      category: 'mastered',
      confidence: 3,
      hitCount: 50,
      source: 'auto',
      createdAt: now - 45 * 86_400_000,
      updatedAt: now - 45 * 86_400_000,
    }));

    const next = upsertLearnerMemories(staleOld, [
      {
        subject: '数学',
        concept: '刚学到的拉格朗日中值定理',
        detail: '能独立画出几何切线平行示意',
        category: 'mastered',
        confidence: 4,
        source: 'auto',
      },
    ]);

    expect(next).toHaveLength(120);
    expect(next.some((m) => m.concept === '刚学到的拉格朗日中值定理')).toBe(true);
  });

  it('parseTeachingOutput preserves LaTeX commands, fenced code blocks, unclosed svg bounds, inline braces, and ==F = ma==', () => {
    const rawJsonl = [
      '{"t":"text","md":"计算 $\\frac{1}{2} \\times \\beta + \\theta \\neq x \\rightarrow y$ 的结果"}'.replace(/\\\\/g, '\\'),
    ].join('\n');
    const latexBlocks = parseTeachingOutput(rawJsonl, false);
    expect(latexBlocks).toHaveLength(1);
    expect(latexBlocks[0].t === 'text' ? latexBlocks[0].md : '').toContain('\\frac{1}{2}');
    expect(latexBlocks[0].t === 'text' ? latexBlocks[0].md : '').toContain('\\times');
    expect(latexBlocks[0].t === 'text' ? latexBlocks[0].md : '').toContain('\\beta');
    expect(latexBlocks[0].t === 'text' ? latexBlocks[0].md : '').toContain('\\theta');
    expect(latexBlocks[0].t === 'text' ? latexBlocks[0].md : '').toContain('\\neq');
    expect(latexBlocks[0].t === 'text' ? latexBlocks[0].md : '').toContain('\\rightarrow');

    const pureCodeReply = ['```python', 'def solve(x):', '    return {"t": "not_protocol"}', '```'].join('\n');
    const codeBlocks = parseTeachingOutput(pureCodeReply, false);
    expect(codeBlocks).toHaveLength(1);
    expect(codeBlocks[0].t === 'text' ? codeBlocks[0].md : '').toContain('```python');
    expect(codeBlocks[0].t === 'text' ? codeBlocks[0].md : '').toContain('return {"t": "not_protocol"}');

    const unclosedSvgStream = [
      '{"t":"view","kind":"draw","title":"示意图","alt":"受力","svg":"<svg viewBox=\'0 0 100 100\'><rect x=\'1\' y=\'1\' width=\'50\' height=\'30\'/>"}',
      '{"t":"text","md":"下一步我们来看 $\\frac{1}{2}$ 的物理意义。"}',
    ].join('\n');
    const bounded = parseTeachingOutput(unclosedSvgStream, false);
    expect(bounded).toHaveLength(2);
    expect(bounded[0].t).toBe('view');
    expect(bounded[1].t === 'text' ? bounded[1].md : '').toContain('$\\frac{1}{2}$');

    const inlineLatexPlain = '所以概率满足 $P = \\frac{1}{2}$ 这一结论。';
    const inlineBlocks = parseTeachingOutput(inlineLatexPlain, false);
    expect(inlineBlocks).toHaveLength(1);
    expect(inlineBlocks[0].t === 'text' ? inlineBlocks[0].md : '').toBe('所以概率满足 $P = \\frac{1}{2}$ 这一结论。');

    expect(sanitizeNoteHighlightMarkers('牛顿第二定律 ==F = ma== 非常关键')).toBe('牛顿第二定律 ==F = ma== 非常关键');
  });

  it('markdown-export includes question options, escapes table pipes/newlines, and formats multi-line blockquotes', () => {
    const q: QuestionItem = {
      id: 'q_1',
      materialId: 'm_1',
      indexLabel: '第 1 题',
      questionType: '单项选择题',
      difficulty: '基础',
      subjectTag: '异常',
      stem: 'Java 中手动抛出异常的关键字是？',
      options: ['A. try', 'B. throw', 'C. catch', 'D. finally'],
      prerequisites: [],
      highlights: [],
      turns: [
        {
          id: 't_1',
          role: 'assistant',
          createdAt: 1,
          blocks: [
            { t: 'focus', quote: '第一行条件\n第二行条件' },
            {
              t: 'view',
              kind: 'compare',
              title: '异常关键字',
              items: [{ name: 'throw | 用法' }, { name: 'throws' }],
              rows: [{ aspect: '位置\n说明', values: ['方法体内 | 抛对象', '方法签名处'] }],
              bottom: '对比首行\n对比次行',
            },
          ],
        },
      ],
      branches: [],
      feynmanAttempts: [],
      transferQuizzes: [],
      masteryStatus: 'not_started',
      updatedAt: 1,
    };

    const md = exportQuestionToMarkdown({ materialTitle: 'Java 测试', question: q });
    expect(md).toContain('- A. try');
    expect(md).toContain('- B. throw');
    expect(md).toContain('> **定位条件**：第一行条件\n> 第二行条件');
    expect(md).toContain('| throw \\| 用法 | throws |');
    expect(md).toContain('| 位置<br>说明 | 方法体内 \\| 抛对象 | 方法签名处 |');
    expect(md).toContain('> 对比首行\n> 对比次行');

    const expMd = exportExploreEntryToMarkdown({
      topicTitle: '物理',
      entryTitle: '牛顿定律',
      brief: '目标一\n目标二',
      turns: [],
    });
    expect(expMd).toContain('> **学习目标**：目标一\n> 目标二');
  });

  it('speech segments do not double-read merged Japanese Kanji+kana and preserve Korean/Russian whitespace', () => {
    const jaSegs = segmentTextByLanguage('私は 先生（せんせい）', 'auto', 'ja-JP');
    const jaOnly = jaSegs.find((s) => s.lang === 'ja-JP');
    expect(jaOnly).toBeDefined();
    expect(jaOnly?.kanaReading).toBe('私は せんせい');
    expect(jaOnly?.kanaReading).not.toContain('先生');

    const koChunks = splitTextForForeignInline('안녕   \n다음', 'ko-KR');
    const rebuiltKo = koChunks.map((c) => (c.kind === 'plain' ? c.text : c.speakText)).join('');
    expect(rebuiltKo).toBe('안녕   \n다음');

    const ruChunks = splitTextForForeignInline('привет  \nмир', 'ru-RU');
    const rebuiltRu = ruChunks.map((c) => (c.kind === 'plain' ? c.text : c.speakText)).join('');
    expect(rebuiltRu).toBe('привет  \nмир');
  });

  it('url-reader safely ignores out-of-range numeric HTML entities and academic-verify skips caching failed empty results', async () => {
    const article = extractArticleFromHtml(
      '<html><head><title>Safe</title></head><body><article><p>Hello &#99999999; &#xFFFFFFFF; &#65; world</p></article></body></html>',
      'https://example.com/article'
    );
    expect(article.text).toContain('Hello');
    expect(article.text).toContain('A world');

    let calls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      calls++;
      const s = String(url);
      if (s.includes('openalex')) {
        return new Response('', { status: 503 });
      }
      return new Response(JSON.stringify({ query: { search: [] } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const query = { title: `UniqueTimeoutTheory_${Date.now()}` };
    const first = await verifyAcademicSource(query);
    expect(first.status).toBe('empty');
    expect(calls).toBe(2);

    const second = await verifyAcademicSource(query);
    expect(second.status).toBe('empty');
    // Second call must re-fetch rather than serving cached empty because OpenAlex returned 503
    expect(calls).toBe(4);
  });
});
