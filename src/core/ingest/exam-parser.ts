export interface PreParsedQuestion {
  num: number;
  sectionIndex?: number;
  globalIndex?: number;
  indexLabel: string;
  sectionTitle: string;
  questionType: string;
  stem: string;
  options: string[];
  referenceAnswer?: string;
}

export interface ParsedExamStructure {
  detectedTitle?: string;
  bodyText: string;
  questions: PreParsedQuestion[];
  answerMap: Record<number, string>;
  isStructuredExam: boolean;
}

const CJK_OR_PUNCT = '[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]';
const CJK_SPACE_RE = new RegExp(`(${CJK_OR_PUNCT})[ \\t]+(?=${CJK_OR_PUNCT})`, 'g');
const CJK_PUNCT_LEFT_SPACE_RE = /[ \t]+([，。？！：；、（）《》【】“”‘’])/g;
const CJK_PUNCT_RIGHT_SPACE_RE = /([，。？！：；、（）《》【】“”‘’])[ \t]+(?![A-H][.、)）])/g;

/**
 * Cleans spurious intra-character spaces commonly produced by PDF.js when extracting
 * Chinese Word/WPS-exported PDFs, while keeping English/code spacing and line breaks intact.
 */
export function normalizePdfText(raw: string): string {
  if (!raw) return '';
  let text = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // Remove repetitive page footers like "Java基础综合测试卷 Page 1 of 9" or "第 1 页 共 9 页"
  text = text
    .replace(/^[ \t]*.*?\bPage[ \t]+\d+[ \t]+of[ \t]+\d+[ \t]*$/gim, '')
    .replace(/^[ \t]*第[ \t]*\d+[ \t]*页(?:[ \t]*[\/共][ \t]*\d+[ \t]*页)?[ \t]*$/gim, '')
    .replace(/^[ \t]*[-—–][ \t]*\d+[ \t]*[-—–][ \t]*$/gm, '');

  // Collapse repeated spaces between CJK characters (run twice for alternating matches)
  text = text.replace(CJK_SPACE_RE, '$1').replace(CJK_SPACE_RE, '$1');
  text = text.replace(CJK_PUNCT_LEFT_SPACE_RE, '$1').replace(CJK_PUNCT_RIGHT_SPACE_RE, '$1');

  // Collapse spaces between CJK and ASCII word/number gently only when there are 2+ spaces,
  // or tighten spaces after question/option markers ("1.   抛出" -> "1. 抛出")
  text = text
    .replace(/^([ \t]*\d+[.、)）])[ \t]+/gm, '$1 ')
    .replace(/\b([A-H][.、)）])[ \t]{2,}/g, '$1 ')
    .replace(/[ \t]{3,}/g, '  ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return text;
}

/**
 * Parses reference answer sections such as:
 *   1 2 3 4 5 6 7 8 9 10
 *   B B C B C A B B C C
 * or inline formats like:
 *   1. B  2. B  3. C  /  1-5: BBCBC
 */
export function parseAnswerKeySection(sectionText: string): Record<number, string> {
  const answers: Record<number, string> = {};
  if (!sectionText.trim()) return answers;

  const lines = sectionText
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !/^【第\s*\d+\s*页】$/.test(l));

  // Pattern 1: Paired tabular rows (row of numbers followed by row of answers)
  for (let i = 0; i < lines.length - 1; i++) {
    const nums = lines[i].split(/\s+/).filter(Boolean);
    const vals = lines[i + 1].split(/\s+/).filter(Boolean);
    if (
      nums.length >= 2 &&
      nums.every((n) => /^\d{1,3}$/.test(n)) &&
      vals.length === nums.length &&
      vals.every((v) => /^[A-Ha-h√×✓✗对错TF]{1,4}$/.test(v))
    ) {
      for (let k = 0; k < nums.length; k++) {
        answers[Number(nums[k])] = vals[k].toUpperCase();
      }
      i++;
    }
  }

  // Pattern 2: Inline pairs like "1. B" or "1、B" or "1) B" or "1: B"
  const inlineRe = /(?:^|[\s，,；;])(\d{1,3})[.、)）:：]\s*([A-Ha-h√×✓✗对错]{1,4})(?=$|[\s，,；;])/g;
  let match: RegExpExecArray | null;
  while ((match = inlineRe.exec(sectionText)) !== null) {
    const num = Number(match[1]);
    if (!answers[num]) {
      answers[num] = match[2].toUpperCase();
    }
  }

  // Pattern 3: Range blocks like "1-5 BBCBC" or "1～5：BBCBC"
  const rangeRe = /(\d{1,3})\s*[-~～—–]\s*(\d{1,3})\s*[:：.]?\s*([A-Ha-h]{2,15})/g;
  while ((match = rangeRe.exec(sectionText)) !== null) {
    const start = Number(match[1]);
    const end = Number(match[2]);
    const letters = match[3].toUpperCase();
    if (end - start + 1 === letters.length) {
      for (let k = 0; k < letters.length; k++) {
        if (!answers[start + k]) answers[start + k] = letters[k];
      }
    }
  }

  return answers;
}

function inferQuestionTypeFromSection(sectionTitle: string, hasOptions: boolean): string {
  if (/多选/.test(sectionTitle)) return '多项选择题';
  if (/单选|选择/.test(sectionTitle)) return '单项选择题';
  if (/判断/.test(sectionTitle)) return '判断题';
  if (/填空/.test(sectionTitle)) return '填空题';
  if (/编程|代码|算法/.test(sectionTitle)) return '编程题';
  if (/简答|问答|论述/.test(sectionTitle)) return '简答题';
  if (/计算|解答|综合/.test(sectionTitle)) return '解答题';
  return hasOptions ? '选择题' : '综合题';
}

/**
 * Separates stem and A./B./C./D. options from a single question block
 * (supports both multi-line options and single-line options like "A. try B. throw C. catch D. throws").
 */
function splitStemAndOptions(block: string): { stem: string; options: string[] } {
  const cleaned = block.trim();
  // Find first option marker "A." / "A、" / "A）" / "(A)" at line start or after whitespace
  const firstOptMatch = cleaned.match(/(?:^|\n|\s)A[.、)）]\s*/);
  if (!firstOptMatch || firstOptMatch.index === undefined) {
    return { stem: cleaned, options: [] };
  }

  const optStart = firstOptMatch.index;
  const stemPart = cleaned.slice(0, optStart).trim();
  const optRegion = cleaned.slice(optStart).trim();

  // Verify at least B. also exists so we don't split prose mentioning "A."
  if (!/(?:^|\n|\s)B[.、)）]\s*/.test(optRegion)) {
    return { stem: cleaned, options: [] };
  }

  // Split at sequential option labels A., B., C., D., E., F.
  const markers: Array<{ label: string; start: number; contentStart: number }> = [];
  const optRe = /(?:^|[\n\s])([A-F])[.、)）]\s*/g;
  const expectedOrder = ['A', 'B', 'C', 'D', 'E', 'F'];
  let nextIdx = 0;
  let m: RegExpExecArray | null;
  while ((m = optRe.exec(optRegion)) !== null && nextIdx < expectedOrder.length) {
    if (m[1] === expectedOrder[nextIdx]) {
      const leadSpace = m[0].startsWith(m[1]) ? 0 : 1;
      markers.push({
        label: m[1],
        start: m.index + leadSpace,
        contentStart: m.index + m[0].length,
      });
      nextIdx++;
    }
  }

  if (markers.length < 2) {
    return { stem: cleaned, options: [] };
  }

  const options: string[] = [];
  for (let i = 0; i < markers.length; i++) {
    const end = i + 1 < markers.length ? markers[i + 1].start : optRegion.length;
    const text = optRegion.slice(markers[i].contentStart, end).replace(/\s*\n\s*/g, ' ').trim();
    if (text) {
      options.push(`${markers[i].label}. ${text}`);
    }
  }

  return {
    stem: stemPart || cleaned,
    options,
  };
}

/**
 * Structurally pre-parses exam papers locally:
 * - Normalizes CJK spacing & strips page headers/footers
 * - Detects and extracts answer keys (参考答案 / 标准答案)
 * - Strips blank answer sheets (答题卡) so bare number grids aren't parsed as questions
 * - Cleanly splits numbered questions and their A/B/C/D options
 */
/**
 * Parses a reference answer section while preserving per-section answer maps when
 * question numbers reset across major exam sections (e.g. "一、单选 1..10" + "二、判断 1..5").
 */
function parseSectionedAnswerKeys(sectionText: string): {
  flat: Record<number, string>;
  bySection: Map<number, Record<number, string>>;
} {
  const flat: Record<number, string> = {};
  const bySection = new Map<number, Record<number, string>>();
  if (!sectionText.trim()) return { flat, bySection };

  const lines = sectionText.split('\n');
  const secHeadingRe = /^\s*[一二三四五六七八九十]+[、.．]\s*(.+)$/;
  let secIdx = 0;
  let seenHeading = false;
  let bucket: string[] = [];

  const flushBucket = () => {
    const chunk = bucket.join('\n').trim();
    bucket = [];
    if (!chunk) return;
    const secMap = parseAnswerKeySection(chunk);
    const prev = bySection.get(secIdx) || {};
    bySection.set(secIdx, { ...prev, ...secMap });
    for (const [kStr, val] of Object.entries(secMap)) {
      const k = Number(kStr);
      if (flat[k] === undefined) flat[k] = val;
    }
  };

  for (const line of lines) {
    if (secHeadingRe.test(line)) {
      if (seenHeading || bucket.some((b) => b.trim().length > 0)) {
        flushBucket();
        if (seenHeading) secIdx++;
      }
      seenHeading = true;
      continue;
    }
    bucket.push(line);
  }
  flushBucket();

  if (Object.keys(flat).length === 0) {
    const whole = parseAnswerKeySection(sectionText);
    return { flat: whole, bySection };
  }
  return { flat, bySection };
}

function parseSingleExamSegment(rawSegment: string): ParsedExamStructure {
  const normalized = normalizePdfText(rawSegment);

  // 1. Separate Reference Answer section if present (usually near the end of this file)
  const answerHeadingRe = /(?:^|\n)\s*(?:[一二三四五六七八九十]+[、.．]\s*)?(?:参考答案|标准答案|试题答案|答案与解析|参考答案及解析)(?=$|\s|[：:（(【\[])[^\n]*/;
  const ansMatch = normalized.match(answerHeadingRe);
  let bodyPart = normalized;
  let answerMap: Record<number, string> = {};
  let answerBySection = new Map<number, Record<number, string>>();

  if (ansMatch && ansMatch.index !== undefined && ansMatch.index > normalized.length * 0.35) {
    bodyPart = normalized.slice(0, ansMatch.index).trim();
    const ansText = normalized.slice(ansMatch.index + ansMatch[0].length);
    const parsedKeys = parseSectionedAnswerKeys(ansText);
    answerMap = parsedKeys.flat;
    answerBySection = parsedKeys.bySection;
  }

  // 2. Strip blank answer-sheet section ("二、答题卡" + bare number tables)
  const sheetHeadingRe = /(?:^|\n)\s*(?:[一二三四五六七八九十]+[、.．]\s*)?答题卡(?=$|\s|[：:（(【\[])[^\n]*/;
  const sheetMatch = bodyPart.match(sheetHeadingRe);
  if (sheetMatch && sheetMatch.index !== undefined && sheetMatch.index > bodyPart.length * 0.3) {
    bodyPart = bodyPart.slice(0, sheetMatch.index).trim();
  }

  // 3. Remove page boundary markers ("【第 2 页】") so questions spanning page breaks stay intact
  const cleanLines = bodyPart
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !/^【第\s*\d+\s*页】$/.test(l));

  // Detect paper title from first non-metadata line before section/question 1
  let detectedTitle: string | undefined;
  for (const line of cleanLines.slice(0, 5)) {
    if (
      line.length >= 4 &&
      line.length <= 42 &&
      !/^(?:姓名|班级|学号|得分|说明|一[、.]|1[.、])/.test(line)
    ) {
      detectedTitle = line;
      break;
    }
  }

  // 4. Walk line by line collecting section headings and numbered questions
  const sectionHeadingRe = /^[一二三四五六七八九十]+[、.．]\s*(.+)$/;
  const questionStartRe = /^(\d{1,3})[.、)）]\s*(.+)$/;

  let currentSection = '';
  let currentSectionIndex = 0;
  let seenSectionHeading = false;
  const rawQuestions: Array<{ num: number; sectionIndex: number; sectionTitle: string; lines: string[] }> = [];
  let activeQ: { num: number; sectionIndex: number; sectionTitle: string; lines: string[] } | null = null;

  for (const line of cleanLines) {
    // Ignore exam header metadata lines before first question
    if (!activeQ && /^(?:姓名|班级|学号|得分|考试时间|说明|注意事项)[：:]/.test(line)) {
      continue;
    }

    const secMatch = line.match(sectionHeadingRe);
    if (secMatch && !/^A[.、]/.test(line)) {
      if (seenSectionHeading || rawQuestions.length > 0) {
        currentSectionIndex++;
      }
      seenSectionHeading = true;
      currentSection = secMatch[1].trim();
      continue;
    }

    const qMatch = line.match(questionStartRe);
    if (qMatch) {
      const num = Number(qMatch[1]);
      const rest = qMatch[2].trim();
      // Allow cropped/partial pages starting at any reasonable question number (1..200)
      // while guarding sequential order or section resets once inside a section.
      const looksSequential = !activeQ
        ? num >= 1 && num <= 200
        : num === activeQ.num + 1 ||
          num === 1 ||
          (num > activeQ.num && num <= activeQ.num + 5);

      if (looksSequential && rest.length >= 2) {
        activeQ = {
          num,
          sectionIndex: currentSectionIndex,
          sectionTitle: currentSection,
          lines: [rest],
        };
        rawQuestions.push(activeQ);
        continue;
      }
    }

    if (activeQ) {
      activeQ.lines.push(line);
    }
  }

  // Detect whether question numbering resets across sections (duplicate numbers exist)
  const seenNums = new Set<number>();
  let hasNumberReset = false;
  for (const rq of rawQuestions) {
    if (seenNums.has(rq.num)) {
      hasNumberReset = true;
      break;
    }
    seenNums.add(rq.num);
  }

  const questions: PreParsedQuestion[] = rawQuestions.map((rq, idx) => {
    const joined = rq.lines.join('\n').trim();
    const { stem, options } = splitStemAndOptions(joined);
    const num = rq.num || idx + 1;
    const secAns = answerBySection.get(rq.sectionIndex)?.[num];
    const refAns = secAns ?? (hasNumberReset && rq.sectionIndex > 0 ? undefined : answerMap[num]);
    return {
      num,
      sectionIndex: rq.sectionIndex,
      globalIndex: idx + 1,
      indexLabel: `第 ${num} 题`,
      sectionTitle: rq.sectionTitle,
      questionType: inferQuestionTypeFromSection(rq.sectionTitle, options.length > 0),
      stem,
      options,
      referenceAnswer: refAns,
    };
  });

  // Consider it a cleanly structured exam when we found >= 6 sequential questions with real stems
  const isStructuredExam =
    questions.length >= 6 &&
    questions.filter((q) => q.stem.length >= 4).length >= Math.floor(questions.length * 0.85);

  return {
    detectedTitle,
    bodyText: cleanLines.join('\n'),
    questions,
    answerMap,
    isStructuredExam,
  };
}

/**
 * Structurally pre-parses exam papers locally:
 * - Splits multi-file upload banners independently so one file's answer key never truncates the next
 * - Normalizes CJK spacing & strips page headers/footers
 * - Detects and extracts sectioned/flat answer keys (参考答案 / 标准答案)
 * - Strips blank answer sheets (答题卡)
 * - Cleanly splits numbered questions (including partial cropped pages) and options
 */
export function parseStructuredExam(rawInput: string): ParsedExamStructure {
  const bannerRe = /(?:^|\n)={5,}\s*(?:文件\s*\d+：[^\n]*|图片资料[^\n]*)\s*={5,}(?=\n|$)/g;
  const matches = [...rawInput.matchAll(bannerRe)];
  if (matches.length >= 2) {
    const segments: string[] = [];
    for (let i = 0; i < matches.length; i++) {
      const start = (matches[i].index ?? 0) + matches[i][0].length;
      const end = i + 1 < matches.length ? (matches[i + 1].index ?? rawInput.length) : rawInput.length;
      const body = rawInput.slice(start, end).trim();
      if (body) segments.push(body);
    }
    if (segments.length >= 2) {
      const parsedParts = segments.map((seg) => parseSingleExamSegment(seg));
      const allQuestions: PreParsedQuestion[] = [];
      const mergedAnswerMap: Record<number, string> = {};
      const bodyParts: string[] = [];
      let detectedTitle: string | undefined;

      for (const part of parsedParts) {
        if (!detectedTitle && part.detectedTitle) detectedTitle = part.detectedTitle;
        if (part.bodyText) bodyParts.push(part.bodyText);
        for (const [kStr, v] of Object.entries(part.answerMap)) {
          const k = Number(kStr);
          if (mergedAnswerMap[k] === undefined) mergedAnswerMap[k] = v;
        }
        for (const q of part.questions) {
          allQuestions.push({
            ...q,
            globalIndex: allQuestions.length + 1,
          });
        }
      }

      const isStructuredExam =
        allQuestions.length >= 6 &&
        allQuestions.filter((q) => q.stem.length >= 4).length >= Math.floor(allQuestions.length * 0.85);

      return {
        detectedTitle,
        bodyText: bodyParts.join('\n\n'),
        questions: allQuestions,
        answerMap: mergedAnswerMap,
        isStructuredExam,
      };
    }
  }

  return parseSingleExamSegment(rawInput);
}
