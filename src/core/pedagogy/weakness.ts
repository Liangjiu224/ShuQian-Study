import { sanitizeTeachingSvg } from '../ai/svg-sanitizer';
import type {
  LearnerMemoryItem,
  MentalModelCard,
  QuestionItem,
  WarmLampDatabase,
} from '../types';

export interface WeaknessQuestionEntry {
  materialId: string;
  materialTitle: string;
  subject: string;
  question: QuestionItem;
  reasonLabel: string;
  urgent: boolean;
  priority: number;
  fuzzyConcepts: string[];
  commonTraps: string[];
  keyInsight?: string;
  linkedModels: MentalModelCard[];
}

export interface WeaknessBundle {
  items: WeaknessQuestionEntry[];
  weakMemories: LearnerMemoryItem[];
  subjects: string[];
  linkedModels: MentalModelCard[];
}

export interface WeaknessFilterOptions {
  subject?: string;
  urgentOnly?: boolean;
}

function escapeHtml(text: string): string {
  return (text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function stripRichMarkers(md: string): string {
  const src = md || '';
  if (!src) return '';
  const masks: string[] = [];
  const mask = (raw: string) => {
    const idx = masks.length;
    masks.push(raw);
    return `\uE000WLWK${idx}\uE001`;
  };
  const work = src
    .replace(/```[\s\S]*?```/g, mask)
    .replace(/`[^`\n]+`/g, mask)
    .replace(/\$\$[\s\S]*?\$\$/g, mask)
    .replace(/(?<!\\)\$(?!\$)(?:\\[^\n]|[^$\\\n])+\$/g, mask)
    .replace(/==([^\n=](?:[^\n]*?[^\n=])?)==/g, '**$1**')
    .replace(/!!([^\n!](?:[^\n]*?[^\n!])?)!!/g, '**$1**')
    .replace(/::(?:red|yellow|green|blue)\[([^\]]+)\](?:::)?/g, '**$1**');

  return masks.length ? work.replace(/\uE000WLWK(\d+)\uE001/g, (_m, i) => masks[Number(i)] ?? '') : work;
}

/**
 * Aggregates cross-material unmastered / fuzzy / error-prone questions, linked mental models,
 * and weak learner memories into a unified exam-review bundle.
 */
export function collectWeaknessBundle(db: WarmLampDatabase): WeaknessBundle {
  const weakMemories = (db.learnerMemories || []).filter((m) => m.category === 'weak');
  const weakQuestionIds = new Set(
    weakMemories.map((m) => m.sourceQuestionId).filter((id): id is string => Boolean(id))
  );
  const allModels = db.mentalModels || [];
  const items: WeaknessQuestionEntry[] = [];

  for (const mat of db.materials || []) {
    if (mat.status !== 'ready') continue;
    const matSubject = (mat.subject || '综合').trim() || '综合';

    for (const q of mat.questions || []) {
      const conceptStates = q.diagnostic?.conceptStates || {};
      const fuzzyConcepts = (q.prerequisites || [])
        .filter((p) => conceptStates[p.id] === 'fuzzy' || conceptStates[p.id] === 'unknown')
        .map((p) => p.name);
      const commonTraps = (q.hiddenScaffold?.commonTraps || []).filter(Boolean);
      const hasWeakMem = weakQuestionIds.has(q.id);
      const isMastered = q.masteryStatus === 'mastered';

      // Include every unmastered question, or mastered question that still has an active weak memory tag
      if (isMastered && !hasWeakMem) continue;

      let reasonLabel = '待攻克';
      let priority = 1;
      let urgent = false;

      if (fuzzyConcepts.length > 0 || hasWeakMem) {
        reasonLabel = fuzzyConcepts.length > 0 ? '诊断模糊' : '易错薄弱';
        priority = 4;
        urgent = true;
      } else if (q.masteryStatus === 'learning') {
        reasonLabel = '学习中待巩固';
        priority = 3;
        urgent = true;
      } else if (q.masteryStatus === 'verified') {
        reasonLabel = '待最终巩固';
        priority = 2;
        urgent = commonTraps.length > 0;
      } else if (commonTraps.length > 0) {
        reasonLabel = '含易错陷阱';
        priority = 2;
        urgent = true;
      }

      const directModels = allModels.filter(
        (m) => m.sourceMaterialId === mat.id && m.sourceQuestionId === q.id
      );
      const tagLower = (q.subjectTag || '').toLowerCase();
      const subLower = matSubject.toLowerCase();
      const relatedModels =
        directModels.length > 0
          ? directModels
          : allModels
              .filter((m) => {
                const ms = (m.subject || '').toLowerCase();
                const mt = (m.title || '').toLowerCase();
                return (
                  (tagLower && (ms.includes(tagLower) || mt.includes(tagLower))) ||
                  (subLower.length >= 2 && ms.includes(subLower))
                );
              })
              .slice(0, 2);

      items.push({
        materialId: mat.id,
        materialTitle: mat.title,
        subject: matSubject,
        question: q,
        reasonLabel,
        urgent,
        priority,
        fuzzyConcepts,
        commonTraps,
        keyInsight: q.hiddenScaffold?.keyInsight,
        linkedModels: relatedModels,
      });
    }
  }

  items.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return (b.question.updatedAt || 0) - (a.question.updatedAt || 0);
  });

  const subjects = Array.from(
    new Set([
      ...items.map((i) => i.subject),
      ...weakMemories.map((m) => m.subject).filter(Boolean),
    ])
  );

  const modelMap = new Map<string, MentalModelCard>();
  for (const item of items) {
    for (const m of item.linkedModels) {
      modelMap.set(m.id, m);
    }
  }

  return {
    items,
    weakMemories,
    subjects,
    linkedModels: Array.from(modelMap.values()),
  };
}

export function filterWeaknessBundle(
  bundle: WeaknessBundle,
  options?: WeaknessFilterOptions
): WeaknessBundle {
  const subject = options?.subject && options.subject !== 'ALL' ? options.subject : undefined;
  const urgentOnly = Boolean(options?.urgentOnly);

  const items = bundle.items.filter((item) => {
    if (subject && item.subject !== subject) return false;
    if (urgentOnly && !item.urgent) return false;
    return true;
  });

  const weakMemories = bundle.weakMemories.filter((m) => (!subject ? true : m.subject === subject));

  const modelMap = new Map<string, MentalModelCard>();
  for (const item of items) {
    for (const m of item.linkedModels) modelMap.set(m.id, m);
  }

  return {
    items,
    weakMemories,
    subjects: bundle.subjects,
    linkedModels: Array.from(modelMap.values()),
  };
}

/**
 * Generates an exam-ready Markdown study handout from the filtered weakness bundle.
 */
export function exportWeaknessHandoutMarkdown(
  bundle: WeaknessBundle,
  options?: WeaknessFilterOptions
): string {
  const filtered = filterWeaknessBundle(bundle, options);
  const scopeLabel =
    options?.subject && options.subject !== 'ALL' ? `${options.subject} · ` : '';
  const dateStr = new Date().toLocaleDateString('zh-CN');

  const lines: string[] = [
    `# ${scopeLabel}舒芊考前错题与薄弱项讲义`,
    '',
    `> 生成日期：${dateStr} · 汇总待攻克题目 **${filtered.items.length}** 道 · 薄弱记忆 **${filtered.weakMemories.length}** 条 · 关联思维模型 **${filtered.linkedModels.length}** 张`,
    '',
  ];

  if (filtered.weakMemories.length > 0) {
    lines.push('## 一、高频薄弱点与易错记忆清单', '');
    for (const m of filtered.weakMemories) {
      lines.push(`- **[${m.subject}] ${m.concept}**：${m.detail}`);
    }
    lines.push('');
  }

  lines.push('## 二、重点错题与薄弱题拆解', '');
  if (filtered.items.length === 0) {
    lines.push('当前筛选范围内暂无待攻克错题，继续保持。', '');
  } else {
    filtered.items.forEach((entry, idx) => {
      const q = entry.question;
      lines.push(
        `### ${idx + 1}. ${q.indexLabel} · ${q.subjectTag || entry.subject}（${entry.reasonLabel}）`,
        '',
        `> 来源：${entry.materialTitle} · 题型：${q.questionType} · 难度：${q.difficulty}`,
        '',
        stripRichMarkers(q.stem),
        ''
      );
      if (q.options && q.options.length > 0) {
        for (const opt of q.options) lines.push(`- ${stripRichMarkers(opt)}`);
        lines.push('');
      }
      if (entry.fuzzyConcepts.length > 0) {
        lines.push(`- **前置薄弱概念**：${entry.fuzzyConcepts.join('、')}`);
      }
      if (entry.keyInsight) {
        lines.push(`- **破题核心思路**：${stripRichMarkers(entry.keyInsight)}`);
      }
      if (entry.commonTraps.length > 0) {
        lines.push(`- **考前易错提醒**：`);
        for (const trap of entry.commonTraps) {
          lines.push(`  - ${stripRichMarkers(trap)}`);
        }
      }
      if (q.hiddenScaffold?.referenceAnswer) {
        lines.push(`- **参考结论**：${stripRichMarkers(q.hiddenScaffold.referenceAnswer)}`);
      }
      lines.push('', '---', '');
    });
  }

  if (filtered.linkedModels.length > 0) {
    lines.push('## 三、关联思维模型与公式速查', '');
    for (const model of filtered.linkedModels) {
      lines.push(`### ${model.title}（${model.subject}）`, '', `- 摘要：${model.summary}`);
      if (model.formulaTex) {
        lines.push('', '$$', model.formulaTex, '$$');
      }
      if (model.formulaRead) {
        lines.push('', `> **直觉读法**：${model.formulaRead}`);
      }
      if (model.steps?.length) {
        lines.push('');
        model.steps.forEach((s, sIdx) => lines.push(`${sIdx + 1}. ${stripRichMarkers(s.say)}`));
      }
      lines.push('');
    }
  }

  return `${lines.join('\n').trim()}\n`;
}

/**
 * Generates a self-contained A4 print/PDF HTML study handout (safe escaped HTML + sanitized SVG).
 */
export function buildPrintableWeaknessHtml(
  bundle: WeaknessBundle,
  options?: WeaknessFilterOptions
): string {
  const filtered = filterWeaknessBundle(bundle, options);
  const scopeLabel =
    options?.subject && options.subject !== 'ALL' ? `${options.subject} · ` : '';
  const dateStr = new Date().toLocaleDateString('zh-CN');

  const memoriesHtml =
    filtered.weakMemories.length > 0
      ? `<section class="section">
          <h2>一、高频薄弱点与易错记忆清单</h2>
          <ul class="mem-list">
            ${filtered.weakMemories
              .map(
                (m) =>
                  `<li><strong>[${escapeHtml(m.subject)}] ${escapeHtml(m.concept)}</strong>：${escapeHtml(m.detail)}</li>`
              )
              .join('')}
          </ul>
        </section>`
      : '';

  const questionsHtml = filtered.items
    .map((entry, idx) => {
      const q = entry.question;
      const opts = (q.options || []).length
        ? `<ul class="opts">${(q.options || []).map((o) => `<li>${escapeHtml(stripRichMarkers(o))}</li>`).join('')}</ul>`
        : '';
      const traps = entry.commonTraps.length
        ? `<div class="callout warn"><strong>考前易错提醒：</strong>${entry.commonTraps.map((t) => escapeHtml(stripRichMarkers(t))).join('；')}</div>`
        : '';
      const insight = entry.keyInsight
        ? `<div class="callout"><strong>破题核心思路：</strong>${escapeHtml(stripRichMarkers(entry.keyInsight))}</div>`
        : '';
      const fuzzy = entry.fuzzyConcepts.length
        ? `<div class="meta">前置薄弱概念：${escapeHtml(entry.fuzzyConcepts.join('、'))}</div>`
        : '';
      const answer = q.hiddenScaffold?.referenceAnswer
        ? `<div class="meta">参考结论：${escapeHtml(stripRichMarkers(q.hiddenScaffold.referenceAnswer))}</div>`
        : '';

      return `<article class="q-card">
        <div class="q-head">
          <strong>${idx + 1}. ${escapeHtml(q.indexLabel)} · ${escapeHtml(q.subjectTag || entry.subject)}</strong>
          <span class="badge">${escapeHtml(entry.reasonLabel)}</span>
        </div>
        <div class="meta">来源：${escapeHtml(entry.materialTitle)} · ${escapeHtml(q.questionType)} · ${escapeHtml(q.difficulty)}</div>
        <p class="stem">${escapeHtml(stripRichMarkers(q.stem)).replace(/\n/g, '<br/>')}</p>
        ${opts}
        ${fuzzy}
        ${insight}
        ${traps}
        ${answer}
      </article>`;
    })
    .join('');

  const modelsHtml =
    filtered.linkedModels.length > 0
      ? `<section class="section">
          <h2>三、关联思维模型与图解速查</h2>
          ${filtered.linkedModels
            .map((m) => {
              const svgMarkup = m.svg ? `<div class="svg-wrap">${sanitizeTeachingSvg(m.svg)}</div>` : '';
              const formulaMarkup = m.formulaTex
                ? `<div class="formula">${escapeHtml(m.formulaTex)}</div>`
                : '';
              return `<article class="q-card">
                <div class="q-head">
                  <strong>${escapeHtml(m.title)}</strong>
                  <span class="badge">${escapeHtml(m.subject)}</span>
                </div>
                <p class="stem">${escapeHtml(m.summary)}</p>
                ${formulaMarkup}
                ${m.formulaRead ? `<div class="callout"><strong>直觉读法：</strong>${escapeHtml(m.formulaRead)}</div>` : ''}
                ${svgMarkup}
              </article>`;
            })
            .join('')}
        </section>`
      : '';

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(scopeLabel)}舒芊考前错题讲义</title>
<style>
  @page { size: A4; margin: 16mm 15mm; }
  :root {
    --ink: #1F1B16; --ink-2: #524A42; --rule: #D6CDC0; --sheet: #FFFFFF; --paper: #F7F4EE;
    --accent: #9A4D2E; --accent-soft: #F9EFE9; --ok: #3B6B51; --ok-soft: #EEF5F0;
    --marker: #E8BA46; --rule-soft: #E8E1D6; --rule-crisp: #C8BEB0;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; color: var(--ink); background: #fff;
    font-family: "PingFang SC", "Microsoft YaHei UI", "Noto Sans SC", system-ui, sans-serif;
    font-size: 10.5pt; line-height: 1.65;
  }
  header { border-bottom: 1.5px solid var(--ink); padding-bottom: 8px; margin-bottom: 16px; }
  h1 { margin: 0 0 4px; font-size: 16pt; }
  .sub { font-size: 9pt; color: var(--ink-2); font-family: ui-monospace, Consolas, monospace; }
  h2 { font-size: 12pt; margin: 18px 0 10px; padding-left: 8px; border-left: 3px solid var(--accent); }
  .mem-list { margin: 0; padding-left: 18px; }
  .mem-list li { margin-bottom: 5px; }
  .q-card {
    border: 1px solid var(--rule); border-radius: 8px; padding: 11px 13px;
    margin-bottom: 11px; break-inside: avoid; page-break-inside: avoid;
  }
  .q-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 3px; }
  .badge { font-size: 8.5pt; border: 1px solid var(--rule); border-radius: 999px; padding: 1px 8px; color: var(--accent); }
  .meta { font-size: 8.8pt; color: var(--ink-2); margin: 4px 0; }
  .stem { margin: 6px 0; }
  .opts { margin: 4px 0 6px; padding-left: 18px; }
  .callout { margin-top: 6px; padding: 6px 9px; border-radius: 6px; background: var(--paper); font-size: 9.4pt; }
  .callout.warn { background: var(--accent-soft); border-left: 2.5px solid var(--accent); }
  .formula { font-family: ui-monospace, Consolas, monospace; padding: 6px 10px; background: var(--paper); border-radius: 6px; margin: 6px 0; }
  .svg-wrap { margin-top: 8px; max-width: 100%; }
  .svg-wrap svg { max-width: 100%; height: auto; display: block; }
</style>
</head>
<body>
  <header>
    <h1>${escapeHtml(scopeLabel)}舒芊考前错题与薄弱项讲义</h1>
    <div class="sub">生成日期：${escapeHtml(dateStr)} · 待攻克题目 ${filtered.items.length} 道 · 薄弱记忆 ${filtered.weakMemories.length} 条 · 关联思维模型 ${filtered.linkedModels.length} 张</div>
  </header>
  ${memoriesHtml}
  <section class="section">
    <h2>二、重点错题与薄弱题拆解</h2>
    ${questionsHtml || '<p class="meta">当前筛选范围内暂无待攻克题目。</p>'}
  </section>
  ${modelsHtml}
</body>
</html>`;
}

/**
 * Triggers a clean A4 print / Save-as-PDF dialog using an isolated hidden iframe.
 */
export function printWeaknessHandout(
  bundle: WeaknessBundle,
  options?: WeaknessFilterOptions
): boolean {
  if (typeof document === 'undefined') return false;
  const html = buildPrintableWeaknessHtml(bundle, options);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  let cleaned = false;
  let fallbackTimer: number | undefined;
  const cleanupNow = () => {
    if (cleaned) return;
    cleaned = true;
    if (fallbackTimer !== undefined) {
      window.clearTimeout(fallbackTimer);
      fallbackTimer = undefined;
    }
    try {
      iframe.remove();
    } catch {}
  };

  try {
    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    const win = iframe.contentWindow;
    if (!doc || !win) {
      cleanupNow();
      return false;
    }
    win.addEventListener('afterprint', cleanupNow, { once: true });
    window.addEventListener('afterprint', cleanupNow, { once: true });
    fallbackTimer = window.setTimeout(cleanupNow, 60_000);
    doc.open();
    doc.write(html);
    doc.close();
    win.focus();
    win.print();
    return true;
  } catch {
    cleanupNow();
    return false;
  }
}
