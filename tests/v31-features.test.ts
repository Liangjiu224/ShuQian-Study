import { describe, expect, it } from 'vitest';
import { exportChatToMarkdown } from '../src/core/export/markdown-export';
import { TRANSLATIONS } from '../src/core/i18n/translations';
import { buildQuickChatPrompt, splitQuickChatFollowUps } from '../src/core/pedagogy/prompts';
import type { QuickChatSession } from '../src/core/types';

describe('v3.1.0 features (A + D1 + F1 + no-emoji)', () => {
  it('F1: splitQuickChatFollowUps parses hidden marker cleanly and hides partial streaming tails', () => {
    const partial = '这里是解答正文。\n\n<!--SHUQIAN_FOLLOWUPS:["第一句还没输出完';
    const mid = splitQuickChatFollowUps(partial);
    expect(mid.displayMarkdown).toBe('这里是解答正文。');
    expect(mid.followUps).toEqual([]);

    const done =
      '正文结论。\n\n<!--SHUQIAN_FOLLOWUPS:["USDT 和美元怎么锚定？","USDT 和美元怎么锚定？","对比 Visa 与银联区别","A","这一条明确超过四十个字符限制的超长测试追问语句用来验证上限过滤是否能够稳妥生效不被展示"]-->\n';
    const parsed = splitQuickChatFollowUps(done);
    expect(parsed.displayMarkdown).toBe('正文结论。');
    expect(parsed.followUps).toEqual(['USDT 和美元怎么锚定？', '对比 Visa 与银联区别']);
  });

  it('D1 + F1: buildQuickChatPrompt injects document attachment text, consolidates images, caps overflow, and strips assistant markers', () => {
    const longDoc = 'A'.repeat(17000);
    const msgs: QuickChatSession['messages'] = [
      {
        id: 'u1',
        role: 'user',
        content: '请帮我分析这份材料的核心逻辑',
        attachments: [
          {
            id: 'att1',
            name: '支付清算架构.pdf',
            kind: 'pdf',
            metaLabel: 'PDF · 17.0k 字',
            extractedText: longDoc,
          },
          {
            id: 'att2',
            name: '流程图.png',
            kind: 'image',
            metaLabel: 'IMG · 120 KB',
            images: ['data:image/jpeg;base64,BBB'],
          },
        ],
        createdAt: 1,
      },
      {
        id: 'a1',
        role: 'assistant',
        content: '核心在于发卡行与清算机构记账。\n\n<!--SHUQIAN_FOLLOWUPS:["清算延迟怎么算？"]-->',
        createdAt: 2,
      },
    ];

    const prompt = buildQuickChatPrompt({
      messages: msgs,
      profile: { name: '同学', stage: '大学', pacePreference: 'gentle' },
      useMemory: false,
    });

    expect(prompt[0].content).toContain('SHUQIAN_FOLLOWUPS');
    expect(Array.isArray(prompt[1].content)).toBe(true);
    const userParts = prompt[1].content as Array<{ type: string; text?: string; image_url?: { url: string } }>;
    expect(userParts[0].text).toContain('【附件：支付清算架构.pdf（PDF · 17.0k 字）】');
    expect(userParts[0].text).toContain('内容较长已截取前部');
    expect(userParts[1].image_url?.url).toBe('data:image/jpeg;base64,BBB');
    expect(prompt[2].content).toBe('核心在于发卡行与清算机构记账。');
    expect(String(prompt[2].content)).not.toContain('SHUQIAN_FOLLOWUPS');
  });

  it('U4 + F1: exportChatToMarkdown strips hidden follow-up tags and keeps attachment names', () => {
    const session: QuickChatSession = {
      id: 'chat_v31',
      title: '支付文档问答',
      createdAt: 1,
      updatedAt: 1,
      messages: [
        {
          id: 'u1',
          role: 'user',
          content: '总结一下重点',
          attachments: [
            {
              id: 'att_pdf',
              name: '讲义.pdf',
              kind: 'pdf',
              metaLabel: 'PDF · 12 页',
              extractedText: '示例正文',
            },
          ],
          createdAt: 1,
        },
        {
          id: 'a1',
          role: 'assistant',
          content: '第一点结论。\n\n<!--SHUQIAN_FOLLOWUPS:["延伸提问一"]-->',
          createdAt: 2,
        },
      ],
    };

    const md = exportChatToMarkdown(session);
    expect(md).toContain('讲义.pdf (PDF · 12 页)');
    expect(md).toContain('第一点结论。');
    expect(md).not.toContain('SHUQIAN_FOLLOWUPS');
  });

  it('Pillar 3: removes palette emoji prefix from all localized customThemeTitle strings', () => {
    for (const dict of Object.values(TRANSLATIONS)) {
      expect(dict.customThemeTitle).not.toContain('🎨');
    }
  });
});
