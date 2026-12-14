import { describe, expect, it } from 'vitest';
import { escapePipesInTableMath } from '../src/components/RichBlock';
import { createDefaultSettings } from '../src/core/ai/presets';
import {
  exportChatToMarkdown,
  exportExploreEntryToMarkdown,
  exportMentalModelToMarkdown,
  exportQuestionToMarkdown,
  extractTurnPlainText,
} from '../src/core/export/markdown-export';
import { buildQuickChatPrompt } from '../src/core/pedagogy/prompts';
import { searchWorkspace } from '../src/core/search/global-search';
import {
  createDatabaseBackupJson,
  mergeDatabases,
  parseDatabaseBackup,
} from '../src/core/store/backup';
import type { QuickChatSession, WarmLampDatabase } from '../src/core/types';

function makeSampleDb(): WarmLampDatabase {
  const settings = createDefaultSettings(false);
  settings.mainProvider.apiKey = 'sk-secret-main-key';
  settings.speech = {
    ...(settings.speech || { provider: 'system', rate: 0.7, volume: 0.9, langMode: 'auto' as const }),
    geminiTtsKey: 'AIza-secret-gemini',
  };

  return {
    schemaVersion: 1,
    settings,
    materials: [
      {
        id: 'mat_1',
        title: '高数对数专项',
        subject: '高等数学',
        sourceType: 'text',
        fileName: 'log.txt',
        createdAt: 100,
        updatedAt: 500,
        status: 'ready',
        progressPercent: 100,
        progressText: 'done',
        rawExtractedText: '计算 log_2 8',
        questions: [
          {
            id: 'q_1',
            materialId: 'mat_1',
            indexLabel: '第 1 题',
            questionType: '计算题',
            difficulty: '基础',
            subjectTag: '对数',
            stem: '求 $\\log_2 8$',
            prerequisites: [],
            highlights: [],
            turns: [
              {
                id: 't1',
                role: 'assistant',
                createdAt: 400,
                blocks: [
                  { t: 'text', md: '因为 $2^3 = 8$，所以 ==对数== 为 3。' },
                  { t: 'mastery_ready', summary: '理解对数是指数的逆运算' },
                ],
              },
            ],
            branches: [],
            feynmanAttempts: [],
            transferQuizzes: [],
            masteryStatus: 'mastered',
            updatedAt: 500,
          },
        ],
      },
    ],
    mentalModels: [
      {
        id: 'mm_1',
        title: '换底公式图解',
        subject: '高等数学',
        summary: '统一底数简化乘法',
        kind: 'formula',
        formulaTex: '\\log_a b = \\frac{\\ln b}{\\ln a}',
        formulaRead: '分子分母各取同底对数',
        reviewSchedule: { nextReviewAt: 1000, intervalDays: 1, easeFactor: 2.5, reviewCount: 0, lastReviewedAt: 0 },
        createdAt: 300,
      },
    ],
    explorations: [
      {
        id: 'ex_1',
        title: '跨境支付与 Visa / USDT',
        domain: '金融科普',
        mode: 'concept',
        planningPhase: 'active',
        initialGoal: '搞懂借记卡与 USDT 的差异',
        coPlanTurns: [],
        stages: [],
        conceptNodes: [
          {
            id: 'nd_1',
            title: '借记卡与 Visa 网络',
            prompt: '清算路径对比',
            createdAt: 450,
            turns: [
              {
                id: 'et_1',
                role: 'assistant',
                createdAt: 460,
                blocks: [{ t: 'text', md: 'Visa 是银行卡国际清算通道，USDT 则是锚定美元的链上稳定币。' }],
              },
            ],
            branches: [],
            extensions: [],
          },
        ],
        createdAt: 400,
        updatedAt: 600,
      },
    ],
    chats: [
      {
        id: 'chat_1',
        title: '关于 DNS 门牌的随问',
        messages: [
          { id: 'm1', role: 'user', content: 'DNS 缓存失效怎么办？', createdAt: 700 },
          { id: 'm2', role: 'assistant', content: '可以执行 `ipconfig /flushdns` 清空本地缓存。', createdAt: 710 },
        ],
        useMemory: true,
        createdAt: 700,
        updatedAt: 710,
      },
    ],
    learnerMemories: [
      {
        id: 'mem_1',
        category: 'weak',
        subject: '高等数学',
        concept: '对数换底法则',
        detail: '偶尔混淆底数位置',
        sourceLabel: '高数对数专项',
        confidence: 0.8,
        hitCount: 1,
        source: 'manual',
        createdAt: 200,
        updatedAt: 200,
      },
    ],
  };
}

describe('ShuQian v3.0.0 — C2-A Direct Chat, U1 Backup/Merge, U4 Markdown Export & U5 Global Search', () => {
  it('U1: strips API keys by default on backup export and smart-merges two devices by id & timestamp', () => {
    const dbA = makeSampleDb();
    const safeJson = createDatabaseBackupJson(dbA);
    const parsedSafe = parseDatabaseBackup(safeJson);
    expect(parsedSafe.ok).toBe(true);
    if (!parsedSafe.ok) return;
    expect(parsedSafe.includesApiKeys).toBe(false);
    expect(parsedSafe.data.settings.mainProvider.apiKey).toBe('');
    expect(parsedSafe.data.settings.speech?.geminiTtsKey).toBe('');

    const fullJson = createDatabaseBackupJson(dbA, { includeApiKeys: true });
    const parsedFull = parseDatabaseBackup(fullJson);
    expect(parsedFull.ok).toBe(true);
    if (parsedFull.ok) {
      expect(parsedFull.data.settings.mainProvider.apiKey).toBe('sk-secret-main-key');
    }

    // Device B has its own local API key + newer chat_1 + extra chat_2
    const dbB = makeSampleDb();
    dbB.settings.mainProvider.apiKey = 'sk-device-b-local-key';
    dbB.chats = [
      {
        id: 'chat_2',
        title: '手机端新问的问题',
        messages: [{ id: 'm3', role: 'user', content: '手机端随口问', createdAt: 900 }],
        createdAt: 900,
        updatedAt: 900,
      },
    ];

    const merged = mergeDatabases(dbB, parsedSafe.data, {
      mode: 'merge',
      importSettings: false,
      importApiKeys: false,
    });
    expect(merged.db.settings.mainProvider.apiKey).toBe('sk-device-b-local-key');
    expect(merged.db.chats?.map((c) => c.id).sort()).toEqual(['chat_1', 'chat_2']);
    expect(merged.stats.materials).toBe(1);
    expect(merged.stats.chats).toBe(2);
  });

  it('U4: exports Chat, Explore, Study Question, and MentalModel cleanly as structured Markdown notes', () => {
    const db = makeSampleDb();
    const chatMd = exportChatToMarkdown(db.chats![0]);
    expect(chatMd).toContain('# 关于 DNS 门牌的随问');
    expect(chatMd).toContain('ipconfig /flushdns');

    const exploreMd = exportExploreEntryToMarkdown({
      topicTitle: db.explorations[0].title,
      entryTitle: db.explorations[0].conceptNodes[0].title,
      turns: db.explorations[0].conceptNodes[0].turns,
    });
    expect(exploreMd).toContain('# 借记卡与 Visa 网络');
    expect(exploreMd).toContain('稳定币');

    const qMd = exportQuestionToMarkdown({
      materialTitle: db.materials[0].title,
      question: db.materials[0].questions[0],
    });
    expect(qMd).toContain('**对数**');
    expect(qMd).toContain('本节小结');

    const plain = extractTurnPlainText(db.materials[0].questions[0].turns[0]);
    expect(plain).toContain('对数');
    expect(plain).not.toContain('==');

    const mmMd = exportMentalModelToMarkdown(db.mentalModels[0]);
    expect(mmMd).toContain('# 思维模型 · 换底公式图解');
    expect(mmMd).toContain('\\log_a b');
  });

  it('U5: searchWorkspace searches across Chat, Study, Explore, Models, and Memory', () => {
    const db = makeSampleDb();
    expect(searchWorkspace(db, 'DNS')[0].kind).toBe('chat');
    expect(searchWorkspace(db, 'USDT')[0].kind).toBe('explore');
    expect(searchWorkspace(db, '换底公式图解')[0].kind).toBe('model');
    expect(searchWorkspace(db, '对数换底法则')[0].kind).toBe('memory');
    expect(searchWorkspace(db, 'log_2').some((r) => r.kind === 'study')).toBe(true);
  });

  it('C2-A: buildQuickChatPrompt builds plain Markdown chat without JSONL, honors useMemory, and packs images', () => {
    const session: QuickChatSession = {
      id: 'chat_t',
      title: '测试',
      messages: [
        {
          id: 'u1',
          role: 'user',
          content: '图里这道题怎么理解？',
          images: ['data:image/jpeg;base64,AAA'],
          createdAt: 1,
        },
      ],
      createdAt: 1,
      updatedAt: 1,
    };

    const withMemory = buildQuickChatPrompt({
      messages: session.messages,
      profile: { name: '同学', stage: '大学', pacePreference: 'gentle' },
      memoryContext: '\n【隐形记忆】\n- 对数换底',
      useMemory: true,
    });
    expect(withMemory[0].content).toContain('标准 Markdown');
    expect(withMemory[0].content).toContain('绝不要输出 JSON');
    expect(withMemory[0].content).toContain('对数换底');
    expect(Array.isArray(withMemory[1].content)).toBe(true);

    const pureChat = buildQuickChatPrompt({
      messages: session.messages,
      profile: { name: '同学', stage: '大学', pacePreference: 'gentle' },
      memoryContext: '\n【隐形记忆】\n- 对数换底',
      useMemory: false,
    });
    expect(pureChat[0].content).not.toContain('对数换底');
  });

  it('guards searchWorkspace against undefined on sparse legacy question/memory items and protects table math pipes', () => {
    const db = makeSampleDb();
    db.materials[0].questions.push({
      id: 'q_legacy',
      materialId: 'mat_1',
      stem: '稀疏测试对数边界题',
      prerequisites: [],
      highlights: [],
      turns: [],
      branches: [],
      feynmanAttempts: [],
      transferQuizzes: [],
      masteryStatus: 'learning',
      updatedAt: 500,
    } as unknown as WarmLampDatabase['materials'][number]['questions'][number]);
    (db.learnerMemories ||= []).push({
      id: 'mem_legacy',
      concept: '稀疏对数记忆',
      detail: '记录补充',
      category: 'concept',
      confidence: 0.6,
      hitCount: 1,
      source: 'auto',
      createdAt: 400,
      updatedAt: 400,
    } as unknown as NonNullable<WarmLampDatabase['learnerMemories']>[number]);

    const hits = searchWorkspace(db, '对数');
    expect(hits.length).toBeGreaterThanOrEqual(3);
    for (const h of hits) {
      expect(h.title).not.toContain('undefined');
      expect(h.subtitle).not.toContain('undefined');
      expect(h.snippet).not.toContain('undefined');
    }

    const mdTable = '| 对比 | 说明 |\n| :--- | :--- |\n| 概率 | 坍缩为 `0`（概率 $|\\alpha|^2$ 或 $P(A|B)$） |\n正文中的 $|x| > 0$ 不改动';
    const protectedMd = escapePipesInTableMath(mdTable);
    expect(protectedMd).toContain('$\\vert \\alpha\\vert ^2$');
    expect(protectedMd).toContain('$P(A\\vert B)$');
    expect(protectedMd).toContain('正文中的 $|x| > 0$ 不改动');
  });
});
