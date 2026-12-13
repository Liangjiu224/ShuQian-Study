import { afterEach, describe, expect, it, vi } from 'vitest';
import { extractJsonObject } from '../src/core/ai/jsonl-parser';
import { createDefaultSettings } from '../src/core/ai/presets';
import {
  normalizePdfText,
  parseAnswerKeySection,
  parseStructuredExam,
} from '../src/core/ingest/exam-parser';
import { runMaterialIngestionPipeline } from '../src/core/ingest/queue';
import { StudyMaterial } from '../src/core/types';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('normalizePdfText & parseStructuredExam', () => {
  it('removes spurious spaces between Chinese characters while keeping English/code spacing', () => {
    const raw = [
      'Java 基 础 综 合 测 试 卷',
      '1.   抛 出 异 常 使 用 的 关 键 字 是 ？',
      'A. Java Database Connectivity   B.   throw',
      'Java 基 础 综 合 测 试 卷   Page 1 of 9',
    ].join('\n');
    const cleaned = normalizePdfText(raw);
    expect(cleaned).toContain('Java 基础综合测试卷');
    expect(cleaned).toContain('1. 抛出异常使用的关键字是？');
    expect(cleaned).toContain('Java Database Connectivity');
    expect(cleaned).not.toContain('Page 1 of 9');
  });

  it('parses tabular answer keys and inline keys accurately', () => {
    const table = [
      '1 2 3 4 5',
      'B B C B C',
      '6 7 8 9 10',
      'A B B C C',
    ].join('\n');
    expect(parseAnswerKeySection(table)).toEqual({
      1: 'B',
      2: 'B',
      3: 'C',
      4: 'B',
      5: 'C',
      6: 'A',
      7: 'B',
      8: 'B',
      9: 'C',
      10: 'C',
    });
  });

  it('extracts numbered questions, splits inline/multiline options, skips 答题卡, and links 参考答案', () => {
    const exam = [
      'Java 基 础 综 合 测 试 卷',
      '姓 名 ： _____ 班 级 ： _____',
      '一 、 单 项 选 择 题 （ 共 6 题 ）',
      '1. 抛 出 异 常 使 用 的 关 键 字 是 ？',
      'A. try   B. throw   C. catch   D. throws',
      '2. String 对 象 创 建 后 ？',
      'A. 长 度 可 以 改 变',
      'B. 内 容 不 可 改 变',
      'C. 内 容 可 以 改 变',
      'D. 类 型 可 以 改 变',
      '3. Java 集 合 框 架 的 根 接 口 是 ？',
      'A. Map   B. Set   C. Collection   D. List',
      '4. 字 节 流 的 抽 象 基 类 是 ？',
      'A. Reader   B. InputStream 和 OutputStream   C. Writer   D. Buffer',
      '5. JDBC 全 称 是 ？',
      'A. Java Database Control   B. Java Direct   C. Java Database Connectivity   D. None',
      '6. 线 程 是 ？',
      'A. 程 序 中 的 单 个 执 行 流   B. 进 程   C. 系 统   D. 端 口',
      '二 、 答 题 卡',
      '1 2 3 4 5 6',
      '三 、 参 考 答 案',
      '1 2 3 4 5 6',
      'B B C B C A',
    ].join('\n');

    const parsed = parseStructuredExam(exam);
    expect(parsed.isStructuredExam).toBe(true);
    expect(parsed.detectedTitle).toBe('Java 基础综合测试卷');
    expect(parsed.questions).toHaveLength(6);
    expect(parsed.questions[0].stem).toBe('抛出异常使用的关键字是？');
    expect(parsed.questions[0].options).toEqual(['A. try', 'B. throw', 'C. catch', 'D. throws']);
    expect(parsed.questions[0].referenceAnswer).toBe('B');
    expect(parsed.questions[5].referenceAnswer).toBe('A');
    expect(parsed.questions.every((q) => q.questionType === '单项选择题')).toBe(true);
  });
});

describe('extractJsonObject resilience', () => {
  it('salvages completed items when LLM output is truncated mid-array by max_tokens', () => {
    const truncated = `{
      "title": "Java测试卷",
      "subject": "Java",
      "questions": [
        { "indexLabel": "第 1 题", "stem": "抛出异常用什么？", "options": ["A. try", "B. throw"] },
        { "indexLabel": "第 2 题", "stem": "String创建后？", "options": ["A. 可变", "B. 不可变"] },
        { "indexLabel": "第 3 题", "stem": "集合根接口是`;
    const parsed = extractJsonObject<{ title: string; questions: Array<{ indexLabel: string }> }>(truncated);
    expect(parsed.title).toBe('Java测试卷');
    expect(parsed.questions.length).toBeGreaterThanOrEqual(2);
    expect(parsed.questions[0].indexLabel).toBe('第 1 题');
    expect(parsed.questions[1].indexLabel).toBe('第 2 题');
  });

  it('repairs trailing commas and raw newlines inside JSON string values', () => {
    const messy = `{\n  "title": "第1行\n第2行",\n  "items": [1, 2,],\n}`;
    const parsed = extractJsonObject<{ title: string; items: number[] }>(messy);
    expect(parsed.title).toBe('第1行\n第2行');
    expect(parsed.items).toEqual([1, 2]);
  });
});

describe('runMaterialIngestionPipeline batched large-exam path', () => {
  it('processes a 30-question exam in batches without truncation and falls back if response_format is rejected', async () => {
    const lines = ['Java 测 试 卷', '一 、 单 项 选 择 题'];
    for (let i = 1; i <= 30; i++) {
      lines.push(`${i}. Java 第 ${i} 题 考 查 什 么 ？`);
      lines.push(`A. 选 项A${i}   B. 选 项B${i}   C. 选 项C${i}   D. 选 项D${i}`);
    }
    lines.push('二 、 答 题 卡', '1 2 3 4 5');
    lines.push('三 、 参 考 答 案');
    lines.push(Array.from({ length: 10 }, (_, i) => i + 1).join(' '));
    lines.push('B B C B C A B B C C');

    let callCount = 0;
    let sawResponseFormatFallback = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        callCount++;
        const payload = JSON.parse(String(init?.body || '{}'));
        // Simulate first request rejecting response_format with HTTP 400 to test automatic retry
        if (callCount === 1 && payload.response_format) {
          sawResponseFormatFallback = true;
          return new Response(JSON.stringify({ error: 'response_format is unsupported' }), { status: 400 });
        }
        const userText = String(payload.messages?.[1]?.content || '');
        if (userText.includes('总题量：30')) {
          return new Response(
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      title: 'Java基础综合测试卷',
                      subject: 'Java编程',
                      assessment: {
                        summary: '覆盖 Java 核心基础语法。',
                        knowledgeMap: [
                          { name: '异常处理', importance: '核心', questionCount: 15, brief: '掌握 try/catch/throw' },
                        ],
                        questionTypes: [{ type: '单项选择题', count: 30, tip: '排除干扰项' }],
                        difficultyOverview: '基础为主',
                        recommendedOrder: ['第 1 题', '第 2 题'],
                        studyAdvice: '逐模块突破',
                      },
                    }),
                  },
                },
              ],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          );
        }

        // Batch tagging response
        const nums = [...userText.matchAll(/^(\d+)\./gm)].map((m) => Number(m[1]));
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    subject: 'Java编程',
                    items: nums.map((num) => ({
                      num,
                      questionType: '单项选择题',
                      difficulty: '基础',
                      subjectTag: num <= 15 ? '异常处理' : '集合框架',
                      prerequisites: [{ name: '基础语法', brief: '掌握核心概念' }],
                      keyInsight: `第${num}题破题点`,
                    })),
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      })
    );

    const settings = createDefaultSettings();
    settings.mainProvider.apiKey = 'sk-test';
    const state: Partial<StudyMaterial> = {};

    await runMaterialIngestionPipeline(
      'mat_java_30',
      { name: 'Java测试卷.txt', mime: 'text/plain', textContent: lines.join('\n') },
      settings,
      { onUpdate: (patch) => Object.assign(state, patch) }
    );

    expect(sawResponseFormatFallback).toBe(true);
    expect(state.status).toBe('ready');
    expect(state.subject).toBe('Java编程');
    expect(state.questions).toHaveLength(30);
    expect(state.questions?.[0].hiddenScaffold?.referenceAnswer).toBe('B');
    expect(state.questions?.[0].subjectTag).toBe('异常处理');
    expect(state.questions?.[29].subjectTag).toBe('集合框架');
    expect(state.assessment?.knowledgeMap?.[0].name).toBe('异常处理');
  });
});
