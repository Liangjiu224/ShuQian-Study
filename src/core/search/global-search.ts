import type { TeachingTurn, WarmLampDatabase } from '../types';

export type GlobalSearchKind = 'chat' | 'study' | 'explore' | 'model' | 'memory';

export interface GlobalSearchResult {
  id: string;
  kind: GlobalSearchKind;
  title: string;
  subtitle: string;
  snippet: string;
  updatedAt: number;
  chatId?: string;
  materialId?: string;
  questionId?: string;
  topicId?: string;
  lessonId?: string;
  modelId?: string;
}

function collectTurnText(turns: TeachingTurn[]): string {
  const parts: string[] = [];
  for (const turn of turns) {
    if (turn.userText) parts.push(turn.userText);
    for (const b of Array.isArray(turn.blocks) ? turn.blocks : []) {
      if (b.t === 'text') parts.push(b.md);
      else if (b.t === 'view' && (b.kind === 'draw' || b.kind === 'steps')) parts.push(`${b.title} ${b.alt}`);
      else if (b.t === 'view' && b.kind === 'formula') parts.push(`${b.tex} ${b.read}`);
      else if (b.t === 'mastery_ready') parts.push(b.summary);
    }
  }
  return parts.join(' ');
}

function makeSnippet(text: string, needle: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const idx = clean.toLowerCase().indexOf(needle.toLowerCase());
  if (idx < 0) return clean.slice(0, 72);
  const start = Math.max(0, idx - 18);
  const end = Math.min(clean.length, idx + needle.length + 48);
  return `${start > 0 ? '…' : ''}${clean.slice(start, end)}${end < clean.length ? '…' : ''}`;
}

/**
 * Searches across Quick Chat sessions, Study Desk materials/questions, Free Exploration
 * roadmaps/concepts, Saved Mental Models, and Learner Memory records.
 */
export function searchWorkspace(
  db: WarmLampDatabase,
  rawQuery: string,
  limit = 30
): GlobalSearchResult[] {
  const q = (rawQuery || '').trim().toLowerCase();
  const scored: Array<{ score: number; item: GlobalSearchResult }> = [];

  const pushMatch = (
    item: GlobalSearchResult,
    primaryText: string,
    secondaryText: string
  ) => {
    if (!q) {
      scored.push({ score: 1, item });
      return;
    }
    const pLow = primaryText.toLowerCase();
    const sLow = secondaryText.toLowerCase();
    const inPrimary = pLow.includes(q);
    const inSecondary = sLow.includes(q);
    if (!inPrimary && !inSecondary) return;
    const score = (inPrimary ? 10 : 0) + (pLow.startsWith(q) ? 5 : 0) + (inSecondary ? 2 : 0);
    scored.push({
      score,
      item: {
        ...item,
        snippet: inSecondary ? makeSnippet(secondaryText, q) : item.snippet || primaryText.slice(0, 72),
      },
    });
  };

  for (const chat of db.chats || []) {
    const title = chat.title || '新对话';
    const body = chat.messages.map((m) => m.content).join(' ');
    pushMatch(
      {
        id: `chat_${chat.id}`,
        kind: 'chat',
        title,
        subtitle: `对话 · ${chat.messages.length} 条消息`,
        snippet: makeSnippet(body, q),
        updatedAt: chat.updatedAt || chat.createdAt,
        chatId: chat.id,
      },
      title,
      body
    );
  }

  for (const mat of db.materials || []) {
    pushMatch(
      {
        id: `mat_${mat.id}`,
        kind: 'study',
        title: mat.title,
        subtitle: `书桌资料册 · ${mat.subject} · ${mat.questions.length} 题`,
        snippet: makeSnippet(mat.rawExtractedText || '', q),
        updatedAt: mat.updatedAt || mat.createdAt,
        materialId: mat.id,
      },
      `${mat.title} ${mat.subject}`,
      mat.rawExtractedText || ''
    );

    for (const qu of mat.questions || []) {
      const qLabel = qu.indexLabel || '单题';
      const qMeta = [qu.subjectTag || mat.subject, qu.questionType].filter(Boolean).join(' · ');
      const body = `${qu.stem || ''} ${collectTurnText(qu.turns || [])}`;
      pushMatch(
        {
          id: `q_${qu.id}`,
          kind: 'study',
          title: `${mat.title} · ${qLabel}`,
          subtitle: qMeta ? `书桌单题 · ${qMeta}` : '书桌单题',
          snippet: makeSnippet(body, q),
          updatedAt: qu.updatedAt || mat.updatedAt,
          materialId: mat.id,
          questionId: qu.id,
        },
        `${qLabel} ${qu.subjectTag || mat.subject || ''} ${(qu.stem || '').slice(0, 48)}`,
        body
      );
    }
  }

  for (const ex of db.explorations || []) {
    pushMatch(
      {
        id: `ex_${ex.id}`,
        kind: 'explore',
        title: ex.title,
        subtitle: `自由探索 · ${ex.domain || (ex.mode === 'concept' ? '概念漫游' : '系统路线')}`,
        snippet: makeSnippet(ex.overview || ex.initialGoal, q),
        updatedAt: ex.updatedAt || ex.createdAt,
        topicId: ex.id,
      },
      `${ex.title} ${ex.domain || ''}`,
      `${ex.overview || ''} ${ex.initialGoal || ''}`
    );

    for (const stage of ex.stages || []) {
      for (const lesson of stage.lessons || []) {
        const body = `${lesson.brief} ${collectTurnText(lesson.turns)}`;
        pushMatch(
          {
            id: `ls_${lesson.id}`,
            kind: 'explore',
            title: `${lesson.title}（${ex.title}）`,
            subtitle: `探索微课 · ${stage.title}`,
            snippet: makeSnippet(body, q),
            updatedAt: ex.updatedAt || ex.createdAt,
            topicId: ex.id,
            lessonId: lesson.id,
          },
          lesson.title,
          body
        );
      }
    }

    for (const node of ex.conceptNodes || []) {
      const body = `${node.prompt} ${collectTurnText(node.turns)}`;
      pushMatch(
        {
          id: `nd_${node.id}`,
          kind: 'explore',
          title: `${node.title}（${ex.title}）`,
          subtitle: `概念节点 · ${ex.domain || '概念漫游'}`,
          snippet: makeSnippet(body, q),
          updatedAt: node.createdAt || ex.updatedAt,
          topicId: ex.id,
          lessonId: node.id,
        },
        node.title,
        body
      );
    }
  }

  for (const mm of db.mentalModels || []) {
    const mmSubject = mm.subject || '思维模型';
    const body = `${mm.summary} ${mm.questionStem || ''} ${mm.formulaRead || ''}`;
    pushMatch(
      {
        id: `mm_${mm.id}`,
        kind: 'model',
        title: mm.title,
        subtitle: `思维模型 · ${mmSubject}`,
        snippet: makeSnippet(body, q),
        updatedAt: mm.createdAt,
        modelId: mm.id,
        materialId: mm.sourceMaterialId,
        questionId: mm.sourceQuestionId,
        topicId: mm.sourceExploreTopicId,
        lessonId: mm.sourceLessonId,
      },
      `${mm.title} ${mmSubject}`,
      body
    );
  }

  for (const mem of db.learnerMemories || []) {
    const memSubject = mem.subject || '综合学习';
    const body = `${mem.detail || ''} ${memSubject}`.trim();
    pushMatch(
      {
        id: `mem_${mem.id}`,
        kind: 'memory',
        title: mem.concept,
        subtitle: `学习记忆 · ${memSubject}`,
        snippet: makeSnippet(body, q),
        updatedAt: mem.updatedAt || mem.createdAt,
        materialId: mem.sourceMaterialId,
        questionId: mem.sourceQuestionId,
        topicId: mem.sourceExploreTopicId,
        lessonId: mem.sourceLessonId,
      },
      `${mem.concept} ${memSubject}`,
      body
    );
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (b.item.updatedAt || 0) - (a.item.updatedAt || 0);
  });

  return scored.slice(0, limit).map((entry) => entry.item);
}
