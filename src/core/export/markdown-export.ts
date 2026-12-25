import type { MentalModelCard, QuestionItem, QuickChatSession, TeachingTurn } from '../types';
import { splitQuickChatFollowUps } from '../pedagogy/prompts';

export function sanitizeFileName(name: string): string {
  const cleaned = (name || 'shuqian-note')
    .replace(/[\\/:*?"<>|\r\n]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return (cleaned || 'shuqian-note').slice(0, 72);
}

/**
 * Strips ShuQian's notebook highlight markers cleanly to plain readable prose or standard Markdown
 * while protecting fenced code, inline code, and LaTeX math spans.
 */
function formatRichProse(md: string): string {
  const src = md || '';
  if (!src) return '';
  const masks: string[] = [];
  const mask = (raw: string) => {
    const idx = masks.length;
    masks.push(raw);
    return `\uE000WLMX${idx}\uE001`;
  };
  const work = src
    .replace(/```[\s\S]*?```/g, mask)
    .replace(/`[^`\n]+`/g, mask)
    .replace(/\$\$[\s\S]*?\$\$/g, mask)
    .replace(/(?<!\\)\$(?!\$)(?:\\[^\n]|[^$\\\n])+\$/g, mask)
    .replace(/==([^\n=](?:[^\n]*?[^\n=])?)==/g, '**$1**')
    .replace(/!!([^\n!](?:[^\n]*?[^\n!])?)!!/g, '**$1**')
    .replace(/::(?:red|yellow|green|blue)\[([^\]]+)\](?:::)?/g, '**$1**');

  return masks.length ? work.replace(/\uE000WLMX(\d+)\uE001/g, (_m, i) => masks[Number(i)] ?? '') : work;
}

function escapeTableCell(raw: string): string {
  return formatRichProse(raw || '')
    .trim()
    .replace(/\r?\n/g, '<br>')
    .replace(/\|/g, '\\|');
}

function formatBlockquote(labelPrefix: string, body: string): string {
  const combined = labelPrefix ? `${labelPrefix}${body || ''}` : body || '';
  return `> ${combined.trim().replace(/\r?\n/g, '\n> ')}`;
}

function formatTurnsToMarkdown(turns: TeachingTurn[]): string {
  const sections: string[] = [];
  for (const turn of turns) {
    if (turn.hidden) continue;
    if (turn.role === 'user') {
      if (turn.userText?.trim()) {
        sections.push(`### 我的思考 / 追问\n\n> ${turn.userText.trim().replace(/\n/g, '\n> ')}`);
      }
      continue;
    }

    const parts: string[] = [];
    for (const block of Array.isArray(turn.blocks) ? turn.blocks : []) {
      if (block.t === 'focus') {
        parts.push(formatBlockquote('**定位条件**：', block.quote));
      } else if (block.t === 'text') {
        parts.push(formatRichProse(block.md));
      } else if (block.t === 'view') {
        if (block.kind === 'draw') {
          parts.push(`#### 图解 · ${block.title}\n\n- 要点：${block.alt}`);
        } else if (block.kind === 'steps') {
          const stepLines = (block.steps || [])
            .map((s, idx) => `${idx + 1}. ${formatRichProse(s.say)}`)
            .join('\n');
          parts.push(`#### 步进推演 · ${block.title}\n\n- 总览：${block.alt}\n${stepLines}`);
        } else if (block.kind === 'formula') {
          const symLines = (block.parts || [])
            .map((p) => `- \`${p.sym}\`：${p.means}`)
            .join('\n');
          parts.push(
            `#### 公式拆解 · ${block.title || block.tex}\n\n$$\n${block.tex}\n$$\n\n${symLines}\n\n${formatBlockquote('**直觉读法**：', formatRichProse(block.read))}`
          );
        } else if (block.kind === 'compare') {
          const header = `| 对比维度 | ${block.items.map((i) => escapeTableCell(i.name)).join(' | ')} |`;
          const sep = `| --- | ${block.items.map(() => '---').join(' | ')} |`;
          const rows = block.rows
            .map((r) => `| ${escapeTableCell(r.aspect)} | ${r.values.map((v) => escapeTableCell(v)).join(' | ')} |`)
            .join('\n');
          parts.push(
            `#### 概念对比 · ${block.title || '对比'}\n\n${header}\n${sep}\n${rows}${block.bottom ? `\n\n${formatBlockquote('', formatRichProse(block.bottom))}` : ''}`
          );
        }
      } else if (block.t === 'check') {
        const opts = block.options.map((o) => `- ${formatRichProse(o)}`).join('\n');
        parts.push(`**互动思考**：${formatRichProse(block.prompt)}\n\n${opts}`);
      } else if (block.t === 'mastery_ready') {
        parts.push(formatBlockquote('**本节小结**：', formatRichProse(block.summary)));
      } else if (block.t === 'source' && block.items.length > 0) {
        const cites = block.items
          .map(
            (s) =>
              `- **${s.title}**${s.authors || s.author ? ` · ${s.authors || s.author}` : ''}${s.year ? ` (${s.year})` : ''}${s.note ? `：${s.note}` : ''}`
          )
          .join('\n');
        parts.push(`**来源考据**\n\n${cites}`);
      }
    }
    if (parts.length > 0) {
      sections.push(`### 舒芊讲解\n\n${parts.join('\n\n')}`);
    }
  }
  return sections.join('\n\n---\n\n');
}

/**
 * Extracts clean plain readable text from a TeachingTurn for 1-click clipboard copying (U2).
 */
export function extractTurnPlainText(turn: TeachingTurn): string {
  if (turn.role === 'user') return (turn.userText || '').trim();
  const chunks: string[] = [];
  for (const b of Array.isArray(turn.blocks) ? turn.blocks : []) {
    if (b.t === 'text') chunks.push(formatRichProse(b.md).replace(/\*\*/g, ''));
    else if (b.t === 'focus') chunks.push(`定位：${b.quote}`);
    else if (b.t === 'view' && (b.kind === 'draw' || b.kind === 'steps')) {
      chunks.push(`【${b.title}】${b.alt}`);
    } else if (b.t === 'view' && b.kind === 'formula') {
      chunks.push(`【${b.title || b.tex}】${b.tex} — ${b.read}`);
    } else if (b.t === 'view' && b.kind === 'compare') {
      const rowText = b.rows.map((r) => `${r.aspect}：${r.values.join(' / ')}`).join('\n');
      chunks.push(`【${b.title || '对比'}】\n${rowText}`);
    } else if (b.t === 'check') {
      chunks.push(`${b.prompt}\n${b.options.join('\n')}`);
    } else if (b.t === 'mastery_ready') {
      chunks.push(`小结：${b.summary}`);
    }
  }
  return chunks.join('\n\n').trim();
}

export function exportChatToMarkdown(session: QuickChatSession): string {
  const header = `# ${session.title || '舒芊随问对话'}\n\n> 导出自舒芊 · 对话时间：${new Date(session.updatedAt || session.createdAt).toLocaleString('zh-CN')}\n`;
  const body = session.messages
    .map((m) => {
      const label = m.role === 'user' ? '### 我' : '### 舒芊';
      const cleanBody = m.role === 'assistant' ? splitQuickChatFollowUps(m.content).displayMarkdown : m.content.trim();
      const attNames = m.attachments?.map((a) => `${a.name} (${a.metaLabel})`) || [];
      const attNote = attNames.length ? `\n\n*（附资料：${attNames.join('、')}）*` : '';
      const imgCount = (m.images?.length || 0);
      const imgNote = imgCount && attNames.length === 0 ? `\n\n*（附 ${imgCount} 张图片）*` : '';
      return `${label}\n\n${cleanBody}${attNote}${imgNote}`;
    })
    .join('\n\n---\n\n');
  return `${header}\n---\n\n${body}\n`;
}

export function exportExploreEntryToMarkdown(params: {
  topicTitle: string;
  entryTitle: string;
  brief?: string;
  turns: TeachingTurn[];
}): string {
  const header = [
    `# ${params.entryTitle}（${params.topicTitle}）`,
    params.brief ? `\n${formatBlockquote('**学习目标**：', params.brief)}` : '',
    `\n> 导出自舒芊 · 自由探索`,
  ]
    .filter(Boolean)
    .join('\n');
  return `${header}\n\n---\n\n${formatTurnsToMarkdown(params.turns)}\n`;
}

export function exportQuestionToMarkdown(params: {
  materialTitle: string;
  question: QuestionItem;
}): string {
  const { materialTitle, question } = params;
  const optionsText =
    Array.isArray(question.options) && question.options.length > 0
      ? `\n\n${question.options.map((opt) => `- ${opt}`).join('\n')}`
      : '';
  const header = `# ${question.indexLabel} · ${question.subjectTag || materialTitle}\n\n> 所属资料：${materialTitle} · 题型：${question.questionType} · 难度：${question.difficulty}\n\n## 原题题干\n\n${question.stem}${optionsText}\n`;
  return `${header}\n---\n\n${formatTurnsToMarkdown(question.turns)}\n`;
}

export function exportMentalModelToMarkdown(model: MentalModelCard): string {
  const lines = [`# 思维模型 · ${model.title}`, `\n- **领域**：${model.subject}`, `- **摘要**：${model.summary}`];
  if (model.formulaTex) {
    lines.push(`\n$$\n${model.formulaTex}\n$$`);
  }
  if (model.formulaRead) {
    lines.push(`\n${formatBlockquote('**大白话读法**：', model.formulaRead)}`);
  }
  if (model.steps?.length) {
    lines.push('\n## 推演步骤\n');
    model.steps.forEach((s, idx) => lines.push(`${idx + 1}. ${formatRichProse(s.say)}`));
  }
  if (model.questionStem) {
    lines.push(`\n## 原题 / 主题回顾\n\n${model.questionStem}`);
  }
  return `${lines.join('\n')}\n`;
}
