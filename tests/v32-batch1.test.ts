import { describe, expect, it } from 'vitest';
import { createSafeMarkdown } from '../src/core/ai/safe-links';
import { isStepVisible } from '../src/core/ai/svg-sanitizer';
import { normalizeCjkBoldDelimiters } from '../src/components/RichBlock';

describe('v3.2.0 Batch 1 — CJK bold delimiter normalization', () => {
  const md = createSafeMarkdown();

  it('converts bold spans tightly flanked by CJK fullwidth punctuation without leaving raw **', () => {
    const cases = [
      {
        input: '有没有**「牛顿第二定律」**这条结论？',
        expectStrong: '<strong>「牛顿第二定律」</strong>',
      },
      {
        input: '注意这里的**（关键约束）**条件。',
        expectStrong: '<strong>（关键约束）</strong>',
      },
      {
        input: '请翻看**《概率论基础》**第三章。',
        expectStrong: '<strong>《概率论基础》</strong>',
      },
      {
        input: '区分**“惯性系”**与**“非惯性系”**的边界。',
        expectStrong: '<strong>“惯性系”</strong>',
      },
      {
        input: '这是**【核心公式】**所在位置。',
        expectStrong: '<strong>【核心公式】</strong>',
      },
    ];

    for (const c of cases) {
      const normalized = normalizeCjkBoldDelimiters(c.input);
      const html = md.parse(normalized, { async: false }) as string;
      expect(html).toContain(c.expectStrong);
      expect(html).not.toContain('**');
    }
  });

  it('preserves code blocks, inline code, and math expressions untouched', () => {
    const src = [
      '说明**「重点」**内容。',
      '行内代码 `有没有**「xxx」**这条` 保持原样。',
      '公式 $a ** b$ 保持原样。',
      '```ts',
      'const s = "有没有**「xxx」**这条";',
      '```',
    ].join('\n');

    const normalized = normalizeCjkBoldDelimiters(src);
    expect(normalized).toContain('说明<strong>「重点」</strong>内容。');
    expect(normalized).toContain('`有没有**「xxx」**这条`');
    expect(normalized).toContain('$a ** b$');
    expect(normalized).toContain('const s = "有没有**「xxx」**这条";');
  });

  it('keeps math inside CJK-flanked bold spans intact', () => {
    const src = '记住**「$F = ma$」**这条公式';
    const normalized = normalizeCjkBoldDelimiters(src);
    expect(normalized).toBe('记住<strong>「$F = ma$」</strong>这条公式');
  });

  it('does not cross-match separate bold spans on the same line', () => {
    const src = '先看**普通加粗**，再看**「带引号加粗」**结尾';
    const normalized = normalizeCjkBoldDelimiters(src);
    const html = md.parse(normalized, { async: false }) as string;
    expect(html).toContain('<strong>普通加粗</strong>');
    expect(html).toContain('<strong>「带引号加粗」</strong>');
    expect(html).not.toContain('**');
  });

  it('supports open-ended data-step ranges like "2-" in isStepVisible', () => {
    expect(isStepVisible('1-', 1)).toBe(true);
    expect(isStepVisible('2-', 1)).toBe(false);
    expect(isStepVisible('2-', 2)).toBe(true);
    expect(isStepVisible('2-', 4)).toBe(true);
    expect(isStepVisible('2-3', 4)).toBe(false);
  });
});
