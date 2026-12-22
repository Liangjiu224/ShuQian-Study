import { useEffect, useState } from 'react';
import { appFetch, isDesktopElectron, isMobileNative } from '../platform';
import { nativeAndroidTts } from './nativeAndroidTts';
import {
  CloudTtsProtocol,
  ForeignTargetLang,
  FuriganaPosition,
  SpeechLangMode,
  SpeechProviderMode,
  SpeechRate,
  SpeechSettings,
  TeachingBlock,
} from '../types';

export type ConcreteSpeechLang = Exclude<SpeechLangMode, 'auto'>;

export function isForeignLanguageStudy(lang?: ConcreteSpeechLang | 'none'): lang is ForeignTargetLang {
  return lang === 'ja-JP' || lang === 'en-US' || lang === 'ko-KR' || lang === 'ru-RU';
}

export const DEFAULT_AZURE_VOICES: Record<ConcreteSpeechLang, string> = {
  'zh-CN': 'zh-CN-XiaoxiaoNeural',
  'ja-JP': 'ja-JP-NanamiNeural',
  'en-US': 'en-US-AriaNeural',
  'ko-KR': 'ko-KR-SunHiNeural',
  'ru-RU': 'ru-RU-SvetlanaNeural',
};

const AZURE_REGION_RE = /^[a-z0-9-]+$/i;

export function isValidAzureRegion(region: string): boolean {
  const clean = String(region || '').trim();
  return clean.length >= 2 && clean.length <= 32 && AZURE_REGION_RE.test(clean);
}

export function isValidHttpEndpointUrl(rawUrl: string): boolean {
  const clean = String(rawUrl || '').trim();
  if (!clean) return false;
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    if (!parsed.hostname) return false;
    if (parsed.username || parsed.password) return false;
    return true;
  } catch {
    return false;
  }
}

export const DEFAULT_SPEECH_SETTINGS: SpeechSettings = {
  provider: 'local-neural',
  langMode: 'auto',
  rate: 0.7,
  volume: 0.9,
  furiganaPosition: 'inline',
  showInlineSpeakButtons: false,
  kokoroSid: 48,
  supertonicSid: 1,
  cloudProtocol: 'azure',
  azureRegion: 'eastus',
  azureKey: '',
  azureVoices: { ...DEFAULT_AZURE_VOICES },
  ttsBaseUrl: 'https://api.siliconflow.cn/v1',
  ttsApiKey: '',
  ttsModel: 'FunAudioLLM/CosyVoice2-0.5B',
  ttsVoice: 'FunAudioLLM/CosyVoice2-0.5B:anna',
  geminiTtsKey: '',
  geminiTtsVoice: 'Kore',
  enableDiskCache: true,
  preferredVoices: {},
};

export const SPEECH_RATE_OPTIONS: Array<{ value: SpeechRate; label: string; shortLabel: string }> = [
  { value: 0.55, label: '0.55x 超慢精听', shortLabel: '0.55x 超慢' },
  { value: 0.6, label: '0.6x 极慢细听', shortLabel: '0.6x 极慢' },
  { value: 0.7, label: '0.7x 慢速跟读（推荐）', shortLabel: '0.7x 慢读' },
  { value: 0.85, label: '0.85x 清晰连读', shortLabel: '0.85x' },
  { value: 1, label: '1.0x 原速标准', shortLabel: '1.0x' },
];

export const SPEECH_LANG_OPTIONS: Array<{ id: SpeechLangMode; label: string; shortLabel: string }> = [
  { id: 'auto', label: '智能语境混排（推荐）', shortLabel: '自动语种' },
  { id: 'zh-CN', label: '中文', shortLabel: '中文' },
  { id: 'ja-JP', label: '日本語 (日语)', shortLabel: '日语' },
  { id: 'en-US', label: 'English (英语)', shortLabel: '英语' },
  { id: 'ko-KR', label: '한국어 (韩语)', shortLabel: '韩语' },
  { id: 'ru-RU', label: 'Русский (俄语)', shortLabel: '俄语' },
];

export const CLOUD_TTS_PRESETS: Array<{
  id: string;
  protocol: CloudTtsProtocol;
  name: string;
  badge: string;
  hint: string;
  consoleUrl?: string;
  consoleLabel?: string;
  baseUrl?: string;
  model?: string;
  voice?: string;
}> = [
  {
    id: 'azure-f0',
    protocol: 'azure',
    name: '微软 Azure Speech 免费层 F0',
    badge: '每月永久免费 50 万字 · 外语天花板',
    hint: '官方提供每月 50 万字符免费神经人声（晓晓 / Nanami 日语 / Aria 英语），一条 SSML 原生实现中日英丝滑混读，复杂日语汉字准确度最高。',
    consoleUrl: 'https://portal.azure.com/#create/Microsoft.CognitiveServicesSpeechServices',
    consoleLabel: '前往 Azure 创建免费 F0 语音',
  },
  {
    id: 'siliconflow-cosyvoice',
    protocol: 'openai',
    name: '硅基流动 CosyVoice2-0.5B',
    badge: '国内直连 · 可复用硅基 Key',
    hint: '国内直连低延迟，单个模型自然支持中/日/英/韩混读；若上方已配置硅基流动 API Key，可一键复用。',
    consoleUrl: 'https://cloud.siliconflow.cn/account/ak',
    consoleLabel: '打开硅基流动控制台',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'FunAudioLLM/CosyVoice2-0.5B',
    voice: 'FunAudioLLM/CosyVoice2-0.5B:anna',
  },
  {
    id: 'gemini-tts',
    protocol: 'gemini',
    name: 'Google Gemini Flash TTS（3.8 / 2.5 自动适配）',
    badge: '免费层可用 · 原生多语种',
    hint: '优先调用 Google 最新 Gemini 3.8 Flash TTS 原生音频通道，并自动兼容回退 Gemini 2.5 Flash TTS；若上方已填 Gemini Key 可一键复用。',
    consoleUrl: 'https://aistudio.google.com/apikey',
    consoleLabel: '获取 Gemini 免费 Key',
  },
  {
    id: 'openai-compatible',
    protocol: 'openai',
    name: 'OpenAI TTS / 本地 Kokoro-FastAPI',
    badge: '任意 /audio/speech 协议',
    hint: '兼容 OpenAI tts-1 或本机自建 Kokoro-FastAPI (http://127.0.0.1:8880/v1) / FishSpeech 接口。',
    baseUrl: 'http://127.0.0.1:8880/v1',
    model: 'kokoro',
    voice: 'af_bella',
  },
];

export const AZURE_REGION_OPTIONS = [
  { id: 'eastus', label: 'eastus (美国东部 · 常用)' },
  { id: 'eastasia', label: 'eastasia (香港 · 延迟低)' },
  { id: 'japaneast', label: 'japaneast (日本东部)' },
  { id: 'southeastasia', label: 'southeastasia (新加坡)' },
  { id: 'westus2', label: 'westus2 (美国西部 2)' },
];

export const GEMINI_TTS_VOICES = [
  { id: 'Kore', label: 'Kore（温和清晰女声）' },
  { id: 'Aoede', label: 'Aoede（自然轻柔女声）' },
  { id: 'Puck', label: 'Puck（轻快自然男声）' },
  { id: 'Charon', label: 'Charon（沉稳讲解男声）' },
];

export function normalizeSpeechSettings(raw?: Partial<SpeechSettings> & { provider?: string }): SpeechSettings {
  const mobile = isMobileNative();
  const defaultProvider: SpeechProviderMode =
    !isDesktopElectron() && typeof window !== 'undefined'
      ? mobile
        ? 'system'
        : 'cloud-tts'
      : mobile
        ? 'system'
        : DEFAULT_SPEECH_SETTINGS.provider;
  const rawProvider = raw?.provider as string | undefined;
  let provider: SpeechProviderMode = defaultProvider;
  if (rawProvider === 'local-neural') {
    provider = mobile ? 'system' : 'local-neural';
  } else if (rawProvider === 'cloud-tts' || rawProvider === 'system') {
    provider = rawProvider;
  } else if (rawProvider === 'openai-tts') {
    // Seamless migration from v1.7.0
    provider = 'cloud-tts';
  }

  const cloudProtocol: CloudTtsProtocol =
    raw?.cloudProtocol === 'azure' || raw?.cloudProtocol === 'openai' || raw?.cloudProtocol === 'gemini'
      ? raw.cloudProtocol
      : rawProvider === 'openai-tts'
        ? 'openai'
        : DEFAULT_SPEECH_SETTINGS.cloudProtocol!;

  const langMode: SpeechLangMode =
    raw?.langMode === 'auto' ||
    raw?.langMode === 'zh-CN' ||
    raw?.langMode === 'ja-JP' ||
    raw?.langMode === 'en-US' ||
    raw?.langMode === 'ko-KR' ||
    raw?.langMode === 'ru-RU'
      ? raw.langMode
      : DEFAULT_SPEECH_SETTINGS.langMode;

  const rawRate = Number(raw?.rate);
  const rate: SpeechRate =
    rawRate === 0.55 || rawRate === 0.6 || rawRate === 0.7 || rawRate === 0.85 || rawRate === 1
      ? rawRate
      : rawRate > 1
        ? 1
        : DEFAULT_SPEECH_SETTINGS.rate;

  const volume =
    typeof raw?.volume === 'number' && !Number.isNaN(raw.volume)
      ? Math.max(0.1, Math.min(1, Math.round(raw.volume * 100) / 100))
      : DEFAULT_SPEECH_SETTINGS.volume!;
  const furiganaPosition: FuriganaPosition =
    raw?.furiganaPosition === 'inline' || raw?.furiganaPosition === 'over' || raw?.furiganaPosition === 'under'
      ? raw.furiganaPosition
      : DEFAULT_SPEECH_SETTINGS.furiganaPosition!;
  const showInlineSpeakButtons =
    typeof raw?.showInlineSpeakButtons === 'boolean'
      ? raw.showInlineSpeakButtons
      : DEFAULT_SPEECH_SETTINGS.showInlineSpeakButtons!;

  return {
    provider,
    langMode,
    rate,
    volume,
    furiganaPosition,
    showInlineSpeakButtons,
    kokoroSid: typeof raw?.kokoroSid === 'number' && !Number.isNaN(raw.kokoroSid) ? raw.kokoroSid : DEFAULT_SPEECH_SETTINGS.kokoroSid,
    supertonicSid:
      typeof raw?.supertonicSid === 'number' && !Number.isNaN(raw.supertonicSid)
        ? raw.supertonicSid
        : DEFAULT_SPEECH_SETTINGS.supertonicSid,
    cloudProtocol,
    azureRegion: typeof raw?.azureRegion === 'string' && raw.azureRegion.trim() ? raw.azureRegion.trim() : DEFAULT_SPEECH_SETTINGS.azureRegion,
    azureKey: typeof raw?.azureKey === 'string' ? raw.azureKey : '',
    azureVoices: { ...DEFAULT_AZURE_VOICES, ...(raw?.azureVoices || {}) },
    ttsBaseUrl:
      typeof raw?.ttsBaseUrl === 'string' && raw.ttsBaseUrl.trim()
        ? raw.ttsBaseUrl.trim()
        : DEFAULT_SPEECH_SETTINGS.ttsBaseUrl,
    ttsApiKey: typeof raw?.ttsApiKey === 'string' ? raw.ttsApiKey : '',
    ttsModel:
      typeof raw?.ttsModel === 'string' && raw.ttsModel.trim()
        ? raw.ttsModel.trim()
        : DEFAULT_SPEECH_SETTINGS.ttsModel,
    ttsVoice:
      typeof raw?.ttsVoice === 'string' && raw.ttsVoice.trim()
        ? raw.ttsVoice.trim()
        : DEFAULT_SPEECH_SETTINGS.ttsVoice,
    geminiTtsKey: typeof raw?.geminiTtsKey === 'string' ? raw.geminiTtsKey : '',
    geminiTtsVoice:
      typeof raw?.geminiTtsVoice === 'string' && raw.geminiTtsVoice.trim()
        ? raw.geminiTtsVoice.trim()
        : DEFAULT_SPEECH_SETTINGS.geminiTtsVoice,
    enableDiskCache: typeof raw?.enableDiskCache === 'boolean' ? raw.enableDiskCache : true,
    preferredVoices: { ...(raw?.preferredVoices || {}) },
  };
}

/**
 * Infers the target foreign language being studied from topic/material metadata so
 * pure-Kanji Japanese words (e.g. 「先生」「学生」「日本語」) are NEVER confused with Chinese Hanzi!
 */
export function inferStudyContextLang(...hints: Array<string | undefined>): ConcreteSpeechLang | undefined {
  const joined = hints.filter(Boolean).join(' ');
  if (!joined.trim()) return undefined;
  if (/日语|日本语|日本語|日文|假名|五十音|平假名|片假名|助词|敬语|jlpt|japanese/i.test(joined)) return 'ja-JP';
  if (/韩语|朝鲜语|한국어|韩文|korean|topik/i.test(joined)) return 'ko-KR';
  if (/俄语|俄文|русский|russian/i.test(joined)) return 'ru-RU';
  if (/英语|英文|english|ielts|toefl|雅思|托福|四级|六级|英语语法|单词/i.test(joined)) return 'en-US';
  return undefined;
}

/**
 * Common beginner/core Japanese Kanji -> Hiragana reading table used as an extra safeguard
 * when feeding pure-Kanji quotes (without inline furigana) into compact offline Japanese models.
 */
const COMMON_JA_KANJI_TO_KANA: Record<string, string> = {
  私: 'わたし',
  僕: 'ぼく',
  彼: 'かれ',
  彼女: 'かのじょ',
  先生: 'せんせい',
  学生: 'がくせい',
  生徒: 'せいと',
  学校: 'がっこう',
  大学: 'だいがく',
  日本: 'にほん',
  日本語: 'にほんご',
  中国: 'ちゅうごく',
  中国語: 'ちゅうごくご',
  英語: 'えいご',
  今日: 'きょう',
  明日: 'あした',
  昨日: 'きのう',
  毎日: 'まいにち',
  時間: 'じかん',
  今: 'いま',
  朝: 'あさ',
  昼: 'ひる',
  夜: 'よる',
  友達: 'ともだち',
  家族: 'かぞく',
  仕事: 'しごと',
  会社: 'かいしゃ',
  勉強: 'べんきょう',
  練習: 'れんしゅう',
  質問: 'しつもん',
  意味: 'いみ',
  言葉: 'ことば',
  文章: 'ぶんしょう',
  文法: 'ぶんぽう',
  漢字: 'かんじ',
  天気: 'てんき',
  電車: 'でんしゃ',
  駅: 'えき',
  食事: 'しょくじ',
  水: 'みず',
  本: 'ほん',
  猫: 'ねこ',
  犬: 'いぬ',
  花: 'はな',
  山: 'やま',
  川: 'かわ',
  海: 'うみ',
  空: 'そら',
  人: 'ひと',
  大人: 'おとな',
  子供: 'こども',
  上手: 'じょうず',
  下手: 'へた',
  好き: 'すき',
  元気: 'げんき',
  親切: 'しんせつ',
  有名: 'ゆうめい',
  静か: 'しずか',
  大変: 'たいへん',
  大丈夫: 'だいじょうぶ',
};

export function normalizeJapaneseTextForLocalTts(jaText: string): string {
  const strippedQuotes = jaText.replace(/^[「『"“]+|[」』"”]+$/g, '').trim();
  if (!strippedQuotes) return jaText;
  if (COMMON_JA_KANJI_TO_KANA[strippedQuotes]) {
    return COMMON_JA_KANJI_TO_KANA[strippedQuotes];
  }
  return strippedQuotes;
}

/**
 * Cleans Markdown, inline/display LaTeX, and code syntax into natural spoken prose.
 */
export function cleanTextForSpeech(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/\[(?:PASS|RETRY|VERDICT:[^\]\n]*)\]/gi, ' ')
    .replace(/```[a-zA-Z0-9_-]*\n?/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\$\$([\s\S]*?)\$\$/g, ' $1 ')
    .replace(/\$([^$\n]+)\$/g, ' $1 ')
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '$1 除以 $2')
    .replace(/\\sqrt\{([^}]+)\}/g, '根号 $1')
    .replace(/\\(?:times|cdot)/g, ' 乘 ')
    .replace(/\\(?:le|leq)/g, ' 小于等于 ')
    .replace(/\\(?:ge|geq)/g, ' 大于等于 ')
    .replace(/\\neq/g, ' 不等于 ')
    .replace(/\\(?:text|mathrm|mathbf)\{([^}]+)\}/g, '$1')
    .replace(/\\[a-zA-Z]+/g, ' ')
    .replace(/^[ \t]*#{1,6}\s+/gm, '')
    .replace(/^[ \t]*>[ \t]?/gm, '')
    .replace(/^[ \t]*[-*+]\s+/gm, '')
    .replace(/::(?:red|yellow|green|blue)\[([^\]]+)\](?:::)?/g, '$1')
    .replace(/==([^=\n]+)==/g, '$1')
    .replace(/!!([^!\n]+)!!/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/[{}[\]]/g, ' ')
    .replace(/\r?\n+/g, '。')
    .replace(/。{2,}/g, '。')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractTurnSpeechText(blocks: TeachingBlock[]): string {
  const parts: string[] = [];
  for (const b of blocks) {
    if (b.t === 'focus') {
      if (b.quote) parts.push(b.quote);
      if (b.note) parts.push(b.note);
    } else if (b.t === 'text') {
      if (b.md) parts.push(b.md);
    } else if (b.t === 'view') {
      if (b.kind === 'steps') {
        if (b.title) parts.push(b.title);
        for (const st of b.steps) {
          if (st.say) parts.push(st.say);
        }
      } else if (b.kind === 'formula') {
        if (b.title) parts.push(b.title);
        if (b.read) parts.push(b.read);
      } else if (b.kind === 'compare') {
        if (b.title) parts.push(b.title);
        if (b.bottom) parts.push(b.bottom);
      }
    } else if (b.t === 'check') {
      if (b.prompt) parts.push(b.prompt);
    } else if (b.t === 'mastery_ready') {
      if (b.summary) parts.push(b.summary);
    }
  }
  return cleanTextForSpeech(parts.join('。'));
}

export interface SpeechSegment {
  text: string;
  lang: ConcreteSpeechLang;
  /** Optional Kana reading extracted from inline furigana so local Japanese models never misread Kanji */
  kanaReading?: string;
}

const HAS_KANA = /[\u3040-\u309F\u30A0-\u30FF\u31F0-\u31FF]/;
const HAS_HANGUL = /[\uAC00-\uD7AF\u1100-\u11FF]/;
const HAS_CYRILLIC = /[\u0400-\u04FF]/;
const HAS_CJK = /[\u4E00-\u9FFF]/;
const HAS_LATIN = /[A-Za-z]/;
const CHINESE_GLOSS_CUE = /(?:意思[是为]?|表示|意思是|翻译[为成]?|中文[是为]?|相当于|意思是说|指的是)[：:\s]*$/;

function detectClauseLang(clause: string, contextLang?: ConcreteSpeechLang): ConcreteSpeechLang {
  if (HAS_KANA.test(clause)) return 'ja-JP';
  if (HAS_HANGUL.test(clause)) return 'ko-KR';
  if (HAS_CYRILLIC.test(clause)) return 'ru-RU';
  if (HAS_CJK.test(clause)) return 'zh-CN';
  if (HAS_LATIN.test(clause)) return 'en-US';
  return contextLang || 'zh-CN';
}

/**
 * Splits mixed-language study text into clean per-language runs with full Japanese Kanji vs Chinese Hanzi disambiguation:
 * 1. Recognizes inline furigana like `先生（せんせい）` or `「私は学生です」（わたしはがくせいです）` and prevents double-reading.
 * 2. When `contextLang === 'ja-JP'` (inside a Japanese exploration/material), quoted Kanji terms like `「先生」`, `「学生」`, `「日本語」`
 *    are routed to `ja-JP` instead of Chinese, while Chinese translation glosses like `意思是“我是学生”` stay `zh-CN`!
 */
export function segmentTextByLanguage(
  text: string,
  langMode: SpeechLangMode,
  contextLang?: ConcreteSpeechLang
): SpeechSegment[] {
  const cleaned = cleanTextForSpeech(text);
  if (!cleaned) return [];

  // Normalize Japanese inline furigana patterns first when Japanese is active or Kana is present:
  // Pattern 1: 「私は学生です」（わたしはがくせいです） -> special tagged marker preserving both kanji & kana
  // Pattern 2: 先生（せんせい） -> special tagged marker
  const hasJaSignal = langMode === 'ja-JP' || contextLang === 'ja-JP' || HAS_KANA.test(cleaned);
  let working = cleaned;
  const furiganaPlaceholders: Array<{ token: string; kanji: string; kana: string }> = [];

  if (hasJaSignal) {
    const stash = (kanji: string, kana: string) => {
      const idx = furiganaPlaceholders.length;
      const token = `\uE000JA${idx}\uE001`;
      furiganaPlaceholders.push({
        token,
        kanji: kanji.replace(/^[「『"“]+|[」』"”]+$/g, '').trim(),
        kana: kana.replace(/\s+/g, '').trim(),
      });
      return token;
    };

    // Match furigana inside corner brackets: 「先生（せんせい）」 / 「私は学生です（わたしはがくせいです）」
    working = working.replace(
      /[「『]\s*([\u4E00-\u9FFF々\u3040-\u309F\u30A0-\u30FFー]{1,40})\s*[（(]([ぁ-んァ-ヶー\s・]{1,60})[）)]\s*[」』]/g,
      (_m, word: string, kana: string) => stash(word, kana)
    );
    // Match quoted Japanese + trailing parenthesized Kana: 「私は学生です」（わたしはがくせいです）
    working = working.replace(
      /([「『][^」』]{1,40}[」』])\s*[（(]([ぁ-んァ-ヶー\s・]{1,60})[）)]/g,
      (_m, quoted: string, kana: string) => stash(quoted, kana)
    );
    // Match inline Kanji/Japanese word + parenthesized Kana: 先生（せんせい） / 食べる（たべる）
    working = working.replace(
      /([\u4E00-\u9FFF々\u3040-\u309F\u30A0-\u30FFー]{1,24})\s*[（(]([ぁ-んァ-ヶー\s・]{1,48})[）)]/g,
      (_m, word: string, kana: string) => stash(word, kana)
    );
  }

  if (langMode !== 'auto') {
    const restored = working.replace(/\uE000JA(\d+)\uE001/g, (_m, i: string) => {
      const item = furiganaPlaceholders[Number(i)];
      return item ? item.kanji : '';
    });
    const kanaMerged =
      langMode === 'ja-JP' && furiganaPlaceholders.length > 0
        ? working.replace(/\uE000JA(\d+)\uE001/g, (_m, i: string) => {
            const item = furiganaPlaceholders[Number(i)];
            return item ? item.kana : '';
          })
        : undefined;
    return [{ text: restored, lang: langMode, ...(kanaMerged ? { kanaReading: kanaMerged } : {}) }];
  }

  const tokens = working
    .split(/(\uE000JA\d+\uE001|「[^」]+」|『[^』]+』|"[^"]+"|“[^”]+”|[。！？!?;；\n]+)/)
    .map((s) => s.trim())
    .filter(Boolean);

  const rawSegments: SpeechSegment[] = [];
  let prevNonPunctText = '';

  for (const token of tokens) {
    if (/^[。！？!?;；,.，、]+$/.test(token)) {
      if (rawSegments.length) rawSegments[rawSegments.length - 1].text += token;
      continue;
    }

    // Furigana-annotated Japanese token (standalone or multi-furigana quote like 「私（わたし）は学生（がくせい）です」)
    if (token.includes('\uE000JA')) {
      const restoredKanji = token
        .replace(/\uE000JA(\d+)\uE001/g, (_m, i: string) => furiganaPlaceholders[Number(i)]?.kanji || '')
        .replace(/^[「『"“]+|[」』"”]+$/g, '')
        .trim();
      const restoredKana = token
        .replace(/\uE000JA(\d+)\uE001/g, (_m, i: string) => furiganaPlaceholders[Number(i)]?.kana || '')
        .replace(/^[「『"“]+|[」』"”]+$/g, '')
        .trim();
      if (restoredKanji) {
        rawSegments.push({ text: restoredKanji, kanaReading: restoredKana || undefined, lang: 'ja-JP' });
        prevNonPunctText = restoredKanji;
      }
      continue;
    }

    if (HAS_KANA.test(token)) {
      rawSegments.push({ text: token, lang: 'ja-JP' });
      prevNonPunctText = token;
      continue;
    }
    if (HAS_HANGUL.test(token)) {
      rawSegments.push({ text: token, lang: 'ko-KR' });
      prevNonPunctText = token;
      continue;
    }
    if (HAS_CYRILLIC.test(token)) {
      rawSegments.push({ text: token, lang: 'ru-RU' });
      prevNonPunctText = token;
      continue;
    }

    // Context-aware Japanese Kanji disambiguation:
    // Inside a Japanese learning session (`contextLang === 'ja-JP'`), corner-bracket quotes 「先生」「学生」「日本語」
    // (not immediately preceded by a Chinese translation cue like `意思是` / `表示`) belong to Japanese!
    const isCornerQuote = /^[「『][^」』]{1,24}[」』]$/.test(token);
    if (contextLang === 'ja-JP' && isCornerQuote && HAS_CJK.test(token) && !CHINESE_GLOSS_CUE.test(prevNonPunctText)) {
      const inner = token.slice(1, -1).trim();
      // Exclude obvious Chinese grammar meta-labels like 「主语+宾语+动词」 or 「主题助词」
      const isChineseMetaTerm = /[+＋]|主语|宾语|动词|助词|句型|语序|判断句|礼貌体|变形|语法|时态|中文|汉语|意思/.test(inner);
      if (!isChineseMetaTerm) {
        const knownKana = COMMON_JA_KANJI_TO_KANA[inner];
        rawSegments.push({ text: inner, ...(knownKana ? { kanaReading: knownKana } : {}), lang: 'ja-JP' });
        prevNonPunctText = token;
        continue;
      }
    }

    // Pure short selection inside a Japanese room (e.g., user highlighted "先生" or "日本語" directly!)
    if (contextLang === 'ja-JP' && tokens.length === 1 && COMMON_JA_KANJI_TO_KANA[token]) {
      rawSegments.push({ text: token, kanaReading: COMMON_JA_KANJI_TO_KANA[token], lang: 'ja-JP' });
      prevNonPunctText = token;
      continue;
    }

    // Mixed Chinese + substantial English phrases
    if (HAS_CJK.test(token) && HAS_LATIN.test(token)) {
      const subParts = token.split(/([A-Za-z][A-Za-z0-9'’\- ]{2,}[A-Za-z0-9])/).filter(Boolean);
      for (const part of subParts) {
        const trimmed = part.trim();
        if (!trimmed) continue;
        const lang: ConcreteSpeechLang =
          HAS_LATIN.test(trimmed) && !HAS_CJK.test(trimmed) ? 'en-US' : 'zh-CN';
        rawSegments.push({ text: trimmed, lang });
      }
      prevNonPunctText = token;
      continue;
    }

    rawSegments.push({ text: token, lang: detectClauseLang(token, contextLang) });
    prevNonPunctText = token;
  }

  // Merge adjacent segments of the same language (keeping kanaReading coherent)
  const merged: SpeechSegment[] = [];
  for (const seg of rawSegments) {
    const prev = merged[merged.length - 1];
    if (prev && prev.lang === seg.lang && prev.text.length + seg.text.length < 220) {
      const prevTextBeforeMerge = prev.text;
      prev.text = `${prevTextBeforeMerge} ${seg.text}`.trim();
      if (prev.kanaReading || seg.kanaReading) {
        prev.kanaReading = `${prev.kanaReading || prevTextBeforeMerge} ${seg.kanaReading || seg.text}`.trim();
      }
    } else {
      merged.push({ ...seg });
    }
  }
  return merged;
}

/**
 * Splits a spoken phrase at explicit rhythm/pause delimiter markers (`・`, `·`, `•`, `／`, `/`, `｜`, `|`, `—`, `…`)
 * so lists like `あ・い・う・え・お` or rhythmic breakdowns like `わたしは・たなかさん・が・すきです`
 * insert a natural learner-friendly acoustic pause instead of rushing through in one breath.
 */
export function splitSpeechPauseChunks(text: string): Array<{ text: string; pauseAfterMs: number }> {
  const src = (text || '').trim();
  if (!src) return [];
  const pauseRe = /([・·•／/｜|]+|[—…]+)/g;
  const result: Array<{ text: string; pauseAfterMs: number }> = [];
  let cursor = 0;
  for (const m of src.matchAll(pauseRe)) {
    const idx = m.index ?? 0;
    const part = src.slice(cursor, idx).trim();
    const sym = m[1];
    const pauseMs = /[—…]/.test(sym) ? 460 : 380;
    if (part && /[\p{L}\p{N}]/u.test(part)) {
      result.push({ text: part, pauseAfterMs: pauseMs });
    }
    cursor = idx + sym.length;
  }
  const tail = src.slice(cursor).trim();
  if (tail && /[\p{L}\p{N}]/u.test(tail)) {
    result.push({ text: tail, pauseAfterMs: 0 });
  } else if (result.length > 0) {
    result[result.length - 1].pauseAfterMs = 0;
  }
  return result.length ? result : [{ text: src, pauseAfterMs: 0 }];
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildAzureSsml(
  segments: SpeechSegment[],
  rate: SpeechRate,
  voices?: Partial<Record<ConcreteSpeechLang, string>>
): string {
  const voiceMap = { ...DEFAULT_AZURE_VOICES, ...(voices || {}) };
  const pct = Math.round((rate - 1) * 100);
  const rateAttr = pct === 0 ? '0%' : pct > 0 ? `+${pct}%` : `${pct}%`;
  const primaryLang = segments[0]?.lang || 'zh-CN';

  const voiceBlocks = segments
    .map((seg) => {
      const voiceName = voiceMap[seg.lang] || DEFAULT_AZURE_VOICES[seg.lang];
      const pauseChunks = splitSpeechPauseChunks(seg.text);
      const inner = pauseChunks
        .map((c) => `${escapeXml(c.text)}${c.pauseAfterMs > 0 ? `<break time="${c.pauseAfterMs}ms"/>` : ''}`)
        .join('');
      return `<voice name="${escapeXml(voiceName)}"><prosody rate="${rateAttr}">${inner}</prosody></voice>`;
    })
    .join('');

  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${primaryLang}">${voiceBlocks}</speak>`;
}

export function buildGeminiTtsFallbackPrompt(text: string): string {
  return `Read aloud the following text verbatim with clear, natural pronunciation. Output audio only and do not answer, translate, or add any commentary:\n\n${text}`;
}

export function extractGeminiInteractionsAudio(json: unknown): { data: string; mimeType: string } | null {
  if (!json || typeof json !== 'object') return null;
  const rec = json as Record<string, unknown>;
  const tryContentList = (list: unknown): { data: string; mimeType: string } | null => {
    if (!Array.isArray(list)) return null;
    for (let i = list.length - 1; i >= 0; i--) {
      const item = list[i] as Record<string, unknown> | undefined;
      if (!item || typeof item !== 'object') continue;
      if (item.type === 'audio' && typeof item.data === 'string' && item.data.length > 0) {
        return {
          data: item.data,
          mimeType: typeof item.mime_type === 'string' ? item.mime_type : typeof item.mimeType === 'string' ? item.mimeType : 'audio/wav',
        };
      }
    }
    return null;
  };
  if (Array.isArray(rec.steps)) {
    for (let s = rec.steps.length - 1; s >= 0; s--) {
      const step = rec.steps[s] as Record<string, unknown> | undefined;
      const hit = tryContentList(step?.content);
      if (hit) return hit;
    }
  }
  const fromOutputs = tryContentList(rec.outputs);
  if (fromOutputs) return fromOutputs;
  const outputAudio = rec.output_audio as Record<string, unknown> | undefined;
  if (outputAudio && typeof outputAudio.data === 'string' && outputAudio.data.length > 0) {
    return {
      data: outputAudio.data,
      mimeType: typeof outputAudio.mime_type === 'string' ? outputAudio.mime_type : 'audio/wav',
    };
  }
  return null;
}

function pcm16Base64ToWavBase64(pcmBase64: string, sampleRate = 24000): string {
  const raw = atob(pcmBase64);
  const pcmLen = raw.length;
  const wav = new Uint8Array(44 + pcmLen);
  const view = new DataView(wav.buffer);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) wav[off + i] = s.charCodeAt(i);
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcmLen, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, pcmLen, true);
  for (let i = 0; i < pcmLen; i++) wav[44 + i] = raw.charCodeAt(i);

  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < wav.length; i += chunk) {
    binary += String.fromCharCode(...wav.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBlobUrl(base64: string, mime: string): string {
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: mime }));
}

export interface SpeechRuntimeState {
  speakingId: string | null;
  loadingId: string | null;
  error: string | null;
  notice: string | null;
  missingLang: ConcreteSpeechLang | null;
}

const LANG_LABEL_MAP: Record<ConcreteSpeechLang, string> = {
  'zh-CN': '中文',
  'ja-JP': '日语',
  'en-US': '英语',
  'ko-KR': '韩语',
  'ru-RU': '俄语',
};

export interface CleanSelectionSpeechData {
  text: string;
  speakText: string;
  speakKana?: string;
  isForeign: boolean;
}

/**
 * Returns true ONLY when selected text contains speakable non-Chinese foreign script
 * (Japanese Kana, Korean Hangul, Russian Cyrillic, or English/Latin words >= 2 letters).
 * Pure Chinese prose, numbers, or punctuation return `false` so selection toolbar hides "朗读".
 */
export function hasSpeakableForeignText(text: string): boolean {
  const s = (text || '').trim();
  if (!s) return false;
  if (HAS_KANA.test(s) || HAS_HANGUL.test(s) || HAS_CYRILLIC.test(s)) return true;
  if (/[A-Za-z]{2,}/.test(s)) return true;
  return false;
}

function stripFuriganaNotation(raw: string): { cleanText: string; kanaText: string } {
  let cleanText = raw;
  let kanaText = raw;
  // Convert inline Kanji(kana) -> Kanji for clean text, -> kana for non-repeating speech!
  const pairRe = /([\u4E00-\u9FFF々]+)\s*[（(]([ぁ-んァ-ヶー・\s]+)[）)]/g;
  cleanText = cleanText.replace(pairRe, '$1');
  kanaText = kanaText.replace(pairRe, '$2');
  // Strip any leftover bare furigana paren fragments from partial edge selections
  cleanText = cleanText.replace(/[（(][ぁ-んァ-ヶー・\s]+[）)]/g, '').trim();
  kanaText = kanaText.replace(/[（()）]/g, '').trim();
  return { cleanText, kanaText };
}

/**
 * Safely extracts user-selected text from the DOM while:
 * 1. Removing ruby <rt>, inline parenthesized (.wl-furi-paren), and speaker icon noise so highlights stay clean.
 * 2. Converting ruby / .wl-furi-inline pairs directly to their Kana reading so Kanji + furigana are NEVER double-read!
 * 3. Detecting whether the selection contains non-Chinese foreign language content (otherwise hides "朗读").
 */
export function extractCleanSelectionData(selection: Selection | null): CleanSelectionSpeechData | null {
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (range.collapsed) return null;

  const cleanHost = document.createElement('div');
  cleanHost.append(range.cloneContents());
  for (const el of cleanHost.querySelectorAll('rt, rp, .wl-furi-paren, .wl-inline-speak, .katex-mathml, button')) {
    el.remove();
  }
  const rawClean = (cleanHost.textContent || '').replace(/\s+/g, ' ').trim();
  if (!rawClean) return null;

  const kanaHost = document.createElement('div');
  kanaHost.append(range.cloneContents());
  for (const el of kanaHost.querySelectorAll('.wl-inline-speak, .katex-mathml, button')) {
    el.remove();
  }
  for (const rubyEl of kanaHost.querySelectorAll('ruby')) {
    const rt = rubyEl.querySelector('rt')?.textContent?.trim() || '';
    if (rt) {
      rubyEl.replaceWith(document.createTextNode(rt));
    } else {
      for (const rp of rubyEl.querySelectorAll('rp')) rp.remove();
    }
  }
  for (const inlineEl of kanaHost.querySelectorAll<HTMLElement>('.wl-furi-inline')) {
    const kana = inlineEl.dataset.kana?.trim();
    if (kana) {
      inlineEl.replaceWith(document.createTextNode(kana));
    } else {
      for (const p of inlineEl.querySelectorAll('.wl-furi-paren')) p.remove();
    }
  }
  const rawKana = (kanaHost.textContent || '').replace(/\s+/g, ' ').trim();

  const fromClean = stripFuriganaNotation(rawClean);
  const fromKana = stripFuriganaNotation(rawKana);
  const text = fromClean.cleanText || rawClean;
  if (!text) return null;

  const ancestorEl =
    range.commonAncestorContainer instanceof Element
      ? range.commonAncestorContainer
      : range.commonAncestorContainer.parentElement;
  const cleanProbe = document.createElement('div');
  cleanProbe.append(range.cloneContents());
  const hasAnnotatedForeignNode = Boolean(
    ancestorEl?.closest('.wl-foreign-run, .wl-ruby, .wl-furi-inline') ||
      cleanProbe.querySelector('.wl-foreign-run, .wl-ruby, .wl-furi-inline')
  );

  const isForeign = hasSpeakableForeignText(text) || hasAnnotatedForeignNode;
  const candidateKana = fromKana.kanaText || '';
  const hasMeaningfulKanaDiff =
    Boolean(candidateKana) && candidateKana !== text && HAS_KANA.test(candidateKana);

  return {
    text,
    speakText: text,
    speakKana: hasMeaningfulKanaDiff ? candidateKana : undefined,
    isForeign,
  };
}

export function getLangDisplayName(lang: ConcreteSpeechLang): string {
  return LANG_LABEL_MAP[lang] || lang;
}

function hashTtsCacheKey(key: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < key.length; i++) {
    const c = key.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + ((i & 0xff) << 3);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

class SpeechController {
  private state: SpeechRuntimeState = {
    speakingId: null,
    loadingId: null,
    error: null,
    notice: null,
    missingLang: null,
  };
  private listeners = new Set<() => void>();
  private runNonce = 0;
  private activeAudio: HTMLAudioElement | null = null;
  private activeAudioUrl: string | null = null;
  private activeAbort: AbortController | null = null;
  private memCache = new Map<string, { base64: string; mime: string; bytes: number }>();
  private memCacheBytes = 0;
  private readonly maxMemCacheEntries = 60;
  private readonly maxMemCacheBytes = 12 * 1024 * 1024;
  private readonly maxWebCacheEntries = 120;

  getState(): SpeechRuntimeState {
    return this.state;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(patch: Partial<SpeechRuntimeState>) {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn();
  }

  clearNotice() {
    this.emit({ error: null, notice: null, missingLang: null });
  }

  getVoices(): SpeechSynthesisVoice[] {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
    return window.speechSynthesis.getVoices() || [];
  }

  pickBestVoice(
    lang: ConcreteSpeechLang,
    preferredVoices?: SpeechSettings['preferredVoices']
  ): SpeechSynthesisVoice | null {
    const voices = this.getVoices();
    if (!voices.length) return null;

    const preferredName = preferredVoices?.[lang];
    if (preferredName) {
      const exact = voices.find((v) => v.name === preferredName);
      if (exact) return exact;
    }

    const prefix = lang.split('-')[0].toLowerCase();
    const matching = voices.filter((v) => v.lang.toLowerCase().startsWith(prefix));
    if (!matching.length) return null;

    const scored = [...matching].sort((a, b) => {
      const score = (v: SpeechSynthesisVoice) => {
        let s = 0;
        if (v.lang.toLowerCase() === lang.toLowerCase()) s += 4;
        if (/natural|neural|online/i.test(v.name)) s += 10;
        if (/xiaoxiao|nanami|aria|jenny|sunhi|svetlana|yaoyao|haruka/i.test(v.name)) s += 5;
        return s;
      };
      return score(b) - score(a);
    });
    return scored[0];
  }

  private stopActiveAudioElement() {
    if (this.activeAudio) {
      try {
        this.activeAudio.pause();
        this.activeAudio.src = '';
      } catch {
        // ignore
      }
      this.activeAudio = null;
    }
    if (this.activeAudioUrl) {
      try {
        URL.revokeObjectURL(this.activeAudioUrl);
      } catch {
        // ignore
      }
      this.activeAudioUrl = null;
    }
  }

  stop() {
    this.runNonce++;
    if (this.activeAbort) {
      this.activeAbort.abort();
      this.activeAbort = null;
    }
    this.stopActiveAudioElement();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    if (isMobileNative()) {
      void nativeAndroidTts.stop().catch(() => {});
    }
    this.emit({ speakingId: null, loadingId: null });
  }

  private async playBase64Audio(
    base64: string,
    mime: string,
    nonce: number,
    playbackRate = 1,
    volume = 0.9
  ): Promise<void> {
    if (nonce !== this.runNonce) return;
    this.stopActiveAudioElement();

    const url = base64ToBlobUrl(base64, mime);
    const audio = new Audio(url);
    audio.playbackRate = playbackRate;
    audio.volume = Math.max(0.05, Math.min(1, volume));
    this.activeAudio = audio;
    this.activeAudioUrl = url;
    try {
      await new Promise<void>((resolve, reject) => {
        if (nonce !== this.runNonce) {
          resolve();
          return;
        }
        audio.onended = () => resolve();
        audio.onerror = () => reject(new Error('音频播放失败'));
        audio.play().catch(reject);
      });
    } finally {
      if (this.activeAudio === audio) this.activeAudio = null;
      if (this.activeAudioUrl === url) {
        URL.revokeObjectURL(url);
        this.activeAudioUrl = null;
      }
    }
    if (nonce !== this.runNonce) return;
  }

  private setMemCacheEntry(key: string, base64: string, mime: string) {
    const bytes = Math.ceil((base64.length * 3) / 4);
    const prev = this.memCache.get(key);
    if (prev) {
      this.memCacheBytes = Math.max(0, this.memCacheBytes - prev.bytes);
      this.memCache.delete(key);
    }
    if (bytes > this.maxMemCacheBytes) return;
    while (
      this.memCache.size > 0 &&
      (this.memCache.size >= this.maxMemCacheEntries || this.memCacheBytes + bytes > this.maxMemCacheBytes)
    ) {
      const oldestKey = this.memCache.keys().next().value;
      if (!oldestKey) break;
      const oldest = this.memCache.get(oldestKey);
      if (oldest) this.memCacheBytes = Math.max(0, this.memCacheBytes - oldest.bytes);
      this.memCache.delete(oldestKey);
    }
    this.memCache.set(key, { base64, mime, bytes });
    this.memCacheBytes += bytes;
  }

  private async readCachedClip(key: string, enableDiskCache: boolean): Promise<{ base64: string; mime: string } | null> {
    const mem = this.memCache.get(key);
    if (mem) {
      this.memCache.delete(key);
      this.memCache.set(key, mem);
      return { base64: mem.base64, mime: mem.mime };
    }
    if (enableDiskCache && typeof window !== 'undefined') {
      if (window.warmlamp?.ttsCacheRead) {
        const disk = await window.warmlamp.ttsCacheRead(key).catch(() => null);
        if (disk) {
          this.setMemCacheEntry(key, disk.base64, disk.mime);
          return disk;
        }
      } else if ('caches' in window) {
        try {
          const cache = await window.caches.open('shuqian-tts-cache-v1');
          const cacheUrl = `https://tts-cache.local/clip-${hashTtsCacheKey(key)}.json`;
          const resp = await cache.match(cacheUrl);
          if (resp) {
            const disk = (await resp.json()) as { base64: string; mime: string };
            if (disk?.base64) {
              this.setMemCacheEntry(key, disk.base64, disk.mime);
              return disk;
            }
          }
        } catch {
          // ignore
        }
      }
    }
    return null;
  }

  private async saveCachedClip(key: string, base64: string, mime: string, enableDiskCache: boolean): Promise<void> {
    this.setMemCacheEntry(key, base64, mime);
    if (enableDiskCache && typeof window !== 'undefined') {
      if (window.warmlamp?.ttsCacheWrite) {
        await window.warmlamp.ttsCacheWrite(key, base64, mime).catch(() => {});
      } else if ('caches' in window) {
        try {
          const cache = await window.caches.open('shuqian-tts-cache-v1');
          const cacheUrl = `https://tts-cache.local/clip-${hashTtsCacheKey(key)}.json`;
          await cache.delete(cacheUrl).catch(() => {});
          await cache.put(
            cacheUrl,
            new Response(JSON.stringify({ base64, mime }), {
              headers: { 'Content-Type': 'application/json' },
            })
          );
          const keys = await cache.keys();
          if (keys.length > this.maxWebCacheEntries) {
            const excess = keys.length - this.maxWebCacheEntries;
            for (let i = 0; i < excess; i++) {
              await cache.delete(keys[i]).catch(() => {});
            }
          }
        } catch {
          // ignore
        }
      }
    }
  }

  private async speakSegmentsWithSystem(
    segments: SpeechSegment[],
    rate: SpeechRate,
    cfg: SpeechSettings,
    id: string,
    nonce: number,
    extraNotice?: string | null
  ): Promise<void> {
    if (isMobileNative()) {
      const expanded: Array<{ text: string; lang: ConcreteSpeechLang; pauseAfterMs: number }> = [];
      for (const seg of segments) {
        const spoken = seg.lang === 'ja-JP' && seg.kanaReading ? seg.kanaReading : seg.text;
        for (const c of splitSpeechPauseChunks(spoken)) {
          expanded.push({ text: c.text, lang: seg.lang, pauseAfterMs: c.pauseAfterMs });
        }
      }
      this.emit({
        speakingId: id,
        loadingId: null,
        missingLang: null,
        notice: extraNotice ?? this.state.notice,
      });
      try {
        for (let i = 0; i < expanded.length; i++) {
          if (nonce !== this.runNonce) return;
          const item = expanded[i];
          const res = await nativeAndroidTts.speak({
            text: item.text,
            lang: item.lang,
            rate,
            volume: Math.max(0.05, Math.min(1, cfg.volume ?? 0.9)),
          });
          if (nonce !== this.runNonce) return;
          if (res?.missingLanguage) {
            this.emit({
              missingLang: item.lang !== 'zh-CN' ? item.lang : null,
              notice: `手机系统尚未安装「${getLangDisplayName(item.lang)}」离线语音数据，可在「语音设置 → 打开手机系统语音设置」安装，或切换方案 B 云端人声。`,
            });
            break;
          }
          if (item.pauseAfterMs > 0 && i + 1 < expanded.length) {
            await new Promise<void>((r) => window.setTimeout(r, item.pauseAfterMs));
          }
        }
      } catch (err) {
        if (nonce === this.runNonce) {
          this.emit({
            error: `手机原生语音朗读失败：${err instanceof Error ? err.message : String(err)}`,
          });
        }
      } finally {
        if (nonce === this.runNonce) {
          this.emit({ speakingId: null, loadingId: null });
        }
      }
      return;
    }

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.emit({ error: '当前运行环境不支持语音合成。', speakingId: null, loadingId: null });
      return;
    }

    let missingLang: ConcreteSpeechLang | null = null;
    for (const seg of segments) {
      if (!this.pickBestVoice(seg.lang, cfg.preferredVoices)) {
        if (!missingLang && seg.lang !== 'zh-CN') missingLang = seg.lang;
      }
    }

    this.emit({
      speakingId: id,
      loadingId: null,
      missingLang,
      notice: extraNotice ?? this.state.notice,
    });

    // Expand explicit pause markers (`・` / `·` / `/` / `—`) into real timed gaps for system speech too!
    const expanded: Array<{ text: string; lang: ConcreteSpeechLang; pauseAfterMs: number }> = [];
    for (const seg of segments) {
      const spoken = seg.lang === 'ja-JP' && seg.kanaReading ? seg.kanaReading : seg.text;
      for (const c of splitSpeechPauseChunks(spoken)) {
        expanded.push({ text: c.text, lang: seg.lang, pauseAfterMs: c.pauseAfterMs });
      }
    }

    await new Promise<void>((resolve) => {
      const speakNext = (index: number) => {
        if (nonce !== this.runNonce || index >= expanded.length) {
          if (nonce === this.runNonce) this.emit({ speakingId: null });
          resolve();
          return;
        }
        const item = expanded[index];
        const utt = new SpeechSynthesisUtterance(item.text);
        utt.lang = item.lang;
        utt.rate = rate;
        utt.volume = Math.max(0.05, Math.min(1, cfg.volume ?? 0.9));
        const voice = this.pickBestVoice(item.lang, cfg.preferredVoices);
        if (voice) utt.voice = voice;
        const advance = () => {
          if (nonce !== this.runNonce) {
            resolve();
            return;
          }
          if (item.pauseAfterMs > 0 && index + 1 < expanded.length) {
            window.setTimeout(() => speakNext(index + 1), item.pauseAfterMs);
          } else {
            speakNext(index + 1);
          }
        };
        utt.onend = advance;
        utt.onerror = (ev) => {
          if (nonce !== this.runNonce) {
            resolve();
            return;
          }
          if (ev.error === 'canceled' || ev.error === 'interrupted') {
            this.emit({ speakingId: null });
            resolve();
          } else {
            advance();
          }
        };
        window.speechSynthesis.speak(utt);
      };
      speakNext(0);
    });
  }

  async speak(params: {
    id: string;
    text: string;
    settings?: SpeechSettings;
    overrideLang?: SpeechLangMode;
    overrideRate?: SpeechRate;
    contextLang?: ConcreteSpeechLang;
  }): Promise<void> {
    const { id, text, overrideLang, overrideRate, contextLang } = params;
    if (this.state.speakingId === id || this.state.loadingId === id) {
      this.stop();
      return;
    }

    this.stop();
    const cleaned = cleanTextForSpeech(text);
    if (!cleaned) return;

    const cfg = normalizeSpeechSettings(params.settings);
    const rate = overrideRate ?? cfg.rate;
    const langMode = overrideLang ?? cfg.langMode;
    const segments = segmentTextByLanguage(cleaned, langMode, contextLang);
    if (!segments.length) return;

    const nonce = ++this.runNonce;
    this.emit({ error: null, notice: null, missingLang: null });

    // =========================================================================
    // TRACK A: Local Open-Source Sherpa-ONNX Neural Packs (Windows Desktop Only)
    // =========================================================================
    if (cfg.provider === 'local-neural' && !isDesktopElectron()) {
      this.emit({
        notice:
          '本地离线语音包仅支持 Windows 桌面端；手机/平板请切换为「方案 B · 云端人声 + 本地缓存」（当前已自动回退系统朗读）。',
      });
      await this.speakSegmentsWithSystem(segments, rate, cfg, id, nonce);
      return;
    }

    if (cfg.provider === 'local-neural' && typeof window !== 'undefined' && window.warmlamp?.localTtsListPacks && window.warmlamp?.localTtsSynthesize) {
      try {
        const packs = await window.warmlamp.localTtsListPacks();
        if (nonce !== this.runNonce) return;
        const hasKokoro = Boolean(packs.find((p) => p.id === 'kokoro-zh-en')?.installed);
        const hasSupertonic = Boolean(packs.find((p) => p.id === 'supertonic-3')?.installed);

        if (!hasKokoro && !hasSupertonic) {
          this.emit({
            notice:
              '尚未下载本地开源神经语音包（已临时回退系统语音）。请前往「设置 → AI 接口、识图与档案 → 语音朗读」下载免费本地包，或切换方案 B 云端自然人声。',
          });
          await this.speakSegmentsWithSystem(segments, rate, cfg, id, nonce);
          return;
        }

        const missingPackNames = new Set<string>();
        this.emit({ loadingId: id, speakingId: null });

        type PlannedLocalStep =
          | { kind: 'system'; seg: SpeechSegment }
          | {
              kind: 'local';
              seg: SpeechSegment;
              packId: 'kokoro-zh-en' | 'supertonic-3';
              synthText: string;
              sid: number;
              cacheKey: string;
            };

        const planned: PlannedLocalStep[] = [];
        for (const seg of segments) {
          const synthText = (
            seg.lang === 'ja-JP' ? seg.kanaReading || normalizeJapaneseTextForLocalTts(seg.text) : seg.text
          ).trim();
          if (!synthText || !/[\p{L}\p{N}]/u.test(synthText)) continue;

          let packId: 'kokoro-zh-en' | 'supertonic-3' | null = null;
          if (seg.lang === 'zh-CN') {
            packId = hasKokoro ? 'kokoro-zh-en' : null;
            if (!packId) missingPackNames.add('中英自然语音包 (Kokoro)');
          } else if (seg.lang === 'en-US') {
            packId = hasSupertonic ? 'supertonic-3' : hasKokoro ? 'kokoro-zh-en' : null;
          } else {
            packId = hasSupertonic ? 'supertonic-3' : null;
            if (!packId) missingPackNames.add('日/韩/俄 31 国语音包 (Supertonic 3)');
          }

          if (!packId) {
            planned.push({ kind: 'system', seg });
          } else {
            const sid = packId === 'kokoro-zh-en' ? cfg.kokoroSid ?? 48 : cfg.supertonicSid ?? 1;
            const cacheKey = `local|${packId}|${seg.lang}|${sid}|${rate}|${synthText}`;
            planned.push({ kind: 'local', seg, packId, synthText, sid, cacheKey });
          }
        }

        const synthesizeStep = async (step: Extract<PlannedLocalStep, { kind: 'local' }>) => {
          const cached = await this.readCachedClip(step.cacheKey, false);
          if (nonce !== this.runNonce) throw new DOMException('已暂停朗读', 'AbortError');
          if (cached) return cached;
          const res = await window.warmlamp!.localTtsSynthesize!({
            packId: step.packId,
            text: step.synthText,
            lang: step.seg.lang,
            speed: rate,
            sid: step.sid,
          });
          if (nonce !== this.runNonce) throw new DOMException('已暂停朗读', 'AbortError');
          if (!res.ok || !res.wavBase64) {
            throw new Error(res.error || '本地神经语音合成失败');
          }
          const clip = { base64: res.wavBase64, mime: 'audio/wav' };
          await this.saveCachedClip(step.cacheKey, clip.base64, clip.mime, false);
          return clip;
        };

        // Pipeline prefetch: synthesize next local segment while current segment plays!
        let prefetchedIdx = -1;
        let prefetchedPromise: Promise<{ base64: string; mime: string }> | null = null;

        for (let i = 0; i < planned.length; i++) {
          if (nonce !== this.runNonce) return;
          const step = planned[i];

          if (step.kind === 'system') {
            await this.speakSegmentsWithSystem([step.seg], rate, cfg, id, nonce);
            continue;
          }

          let clip: { base64: string; mime: string };
          if (prefetchedIdx === i && prefetchedPromise) {
            clip = await prefetchedPromise;
            prefetchedPromise = null;
          } else {
            this.emit({ loadingId: id });
            clip = await synthesizeStep(step);
          }
          if (nonce !== this.runNonce) return;

          // Kick off next local segment synthesis concurrently during audio playback
          const nextStep = planned[i + 1];
          if (nextStep && nextStep.kind === 'local') {
            prefetchedIdx = i + 1;
            prefetchedPromise = synthesizeStep(nextStep).catch((e) => {
              // Surface error only when loop actually advances to nextStep
              throw e;
            });
            // Prevent unhandled rejection if user stops playback mid-clip
            prefetchedPromise.catch(() => {});
          }

          this.emit({
            loadingId: null,
            speakingId: id,
            notice:
              missingPackNames.size > 0
                ? `部分语种缺少本地包（${[...missingPackNames].join('、')}），可在「AI 接口与语音」页补下。`
                : null,
          });
          await this.playBase64Audio(clip.base64, clip.mime, nonce, 1, cfg.volume ?? 0.9);
        }

        if (nonce === this.runNonce) this.emit({ speakingId: null, loadingId: null });
        return;
      } catch (err) {
        if (nonce !== this.runNonce) return;
        this.emit({
          loadingId: null,
          error: `本地神经语音调用异常（已自动回退系统语音）：${err instanceof Error ? err.message : String(err)}`,
        });
        await this.speakSegmentsWithSystem(segments, rate, cfg, id, nonce);
        return;
      }
    }

    // =========================================================================
    // TRACK B: Free / High-Naturalness Cloud Neural TTS API + Local Disk Cache
    // =========================================================================
    if (cfg.provider === 'cloud-tts') {
      const protocol = cfg.cloudProtocol || 'azure';
      const useCache = cfg.enableDiskCache !== false;
      const abort = new AbortController();
      this.activeAbort = abort;

      try {
        // B1: Microsoft Azure Speech F0 (Multi-voice SSML in 1 call!)
        if (protocol === 'azure') {
          if (!cfg.azureKey?.trim()) {
            this.emit({
              notice: '尚未填写 Azure Speech 密钥（已临时回退系统语音）。可在「设置 → AI 接口、识图与档案」配置免费 F0 密钥。',
            });
            await this.speakSegmentsWithSystem(segments, rate, cfg, id, nonce);
            return;
          }
          const region = (cfg.azureRegion || 'eastus').trim();
          if (!isValidAzureRegion(region)) {
            throw new Error('Azure 服务区域格式无效，请在语音设置中重新选择区域。');
          }
          const ssml = buildAzureSsml(segments, rate, cfg.azureVoices);
          const cacheKey = `azure|${region}|${ssml}`;

          let clip = await this.readCachedClip(cacheKey, useCache);
          if (nonce !== this.runNonce) return;
          if (!clip) {
            this.emit({ loadingId: id, speakingId: null });
            const resp = await appFetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
              method: 'POST',
              signal: abort.signal,
              headers: {
                'Ocp-Apim-Subscription-Key': cfg.azureKey.trim(),
                'Content-Type': 'application/ssml+xml',
                'X-Microsoft-OutputFormat': 'audio-24khz-160kbitrate-mono-mp3',
                'User-Agent': 'ShuQian-Study/1.8',
              },
              body: ssml,
            });
            if (!resp.ok) {
              const errTxt = await resp.text().catch(() => '');
              throw new Error(`Azure Speech 返回 ${resp.status}${errTxt ? `：${errTxt.slice(0, 80)}` : ''}`);
            }
            const b64 = arrayBufferToBase64(await resp.arrayBuffer());
            if (nonce !== this.runNonce) return;
            clip = { base64: b64, mime: 'audio/mpeg' };
            await this.saveCachedClip(cacheKey, clip.base64, clip.mime, useCache);
            if (nonce !== this.runNonce) return;
          }

          this.emit({ loadingId: null, speakingId: id });
          await this.playBase64Audio(clip.base64, clip.mime, nonce, 1, cfg.volume ?? 0.9);
          if (nonce === this.runNonce) this.emit({ speakingId: null });
          return;
        }

        // B2: Google Gemini 3.8 Flash TTS (/v1beta/interactions) with automatic Gemini 2.5 Flash TTS fallback
        if (protocol === 'gemini') {
          if (!cfg.geminiTtsKey?.trim()) {
            this.emit({
              notice: '尚未填写 Gemini API Key（已临时回退系统语音）。可在「AI 接口、识图与档案」复用已填 Gemini Key。',
            });
            await this.speakSegmentsWithSystem(segments, rate, cfg, id, nonce);
            return;
          }
          const voiceName = (cfg.geminiTtsVoice || 'Kore').trim();
          const plainPrompt = segments.map((s) => s.text).join(' ').trim();
          const cacheKey = `gemini|${voiceName}|${plainPrompt}`;

          let clip = await this.readCachedClip(cacheKey, useCache);
          if (nonce !== this.runNonce) return;
          if (!clip) {
            this.emit({ loadingId: id, speakingId: null });
            const apiKey = cfg.geminiTtsKey.trim();
            const safeText = plainPrompt.slice(0, 3200);
            let inline: { mimeType: string; data: string } | null = null;

            // 1. Primary path: modern Gemini 3.8 Flash TTS via Interactions API
            try {
              const interResp = await appFetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
                method: 'POST',
                signal: abort.signal,
                headers: {
                  'Content-Type': 'application/json',
                  'x-goog-api-key': apiKey,
                },
                body: JSON.stringify({
                  model: 'gemini-3.8-flash-tts',
                  input: [
                    {
                      type: 'user_input',
                      content: [
                        {
                          type: 'text',
                          text: safeText,
                          annotations: [
                            {
                              type: 'speech_metadata',
                              style: 'clear, natural native pronunciation',
                            },
                          ],
                        },
                      ],
                    },
                  ],
                  response_format: { type: 'audio' },
                  generation_config: {
                    speech_config: [{ voice: voiceName }],
                  },
                }),
              });
              if (interResp.ok) {
                const interJson = await interResp.json();
                inline = extractGeminiInteractionsAudio(interJson);
              }
            } catch (err) {
              if ((err as Error)?.name === 'AbortError') throw err;
            }

            // 2. Fallback path: Gemini 2.5 Flash Preview TTS with strict read-aloud directive so short words never produce text 400
            if (!inline) {
              const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent';
              const resp = await appFetch(endpoint, {
                method: 'POST',
                signal: abort.signal,
                headers: {
                  'Content-Type': 'application/json',
                  'x-goog-api-key': apiKey,
                },
                body: JSON.stringify({
                  contents: [{ parts: [{ text: buildGeminiTtsFallbackPrompt(safeText) }] }],
                  generationConfig: {
                    responseModalities: ['AUDIO'],
                    speechConfig: {
                      voiceConfig: {
                        prebuiltVoiceConfig: { voiceName },
                      },
                    },
                  },
                }),
              });
              if (!resp.ok) {
                const errTxt = await resp.text().catch(() => '');
                throw new Error(`Gemini TTS 返回 ${resp.status}${errTxt ? `：${errTxt.slice(0, 90)}` : ''}`);
              }
              const json = (await resp.json()) as {
                candidates?: Array<{
                  content?: { parts?: Array<{ inlineData?: { mimeType?: string; data?: string } }> };
                }>;
              };
              const part = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
              if (part?.data) {
                inline = {
                  data: part.data,
                  mimeType: part.mimeType || 'audio/L16;rate=24000',
                };
              }
            }

            if (!inline?.data) throw new Error('Gemini TTS 未返回有效音频数据');
            const mime = inline.mimeType || 'audio/L16;rate=24000';
            if (mime.toLowerCase().includes('l16') || mime.toLowerCase().includes('pcm')) {
              const rateMatch = mime.match(/rate=(\d+)/i);
              const sr = rateMatch ? Number(rateMatch[1]) : 24000;
              clip = { base64: pcm16Base64ToWavBase64(inline.data, sr), mime: 'audio/wav' };
            } else {
              clip = { base64: inline.data, mime };
            }
            if (nonce !== this.runNonce) return;
            await this.saveCachedClip(cacheKey, clip.base64, clip.mime, useCache);
            if (nonce !== this.runNonce) return;
          }

          this.emit({ loadingId: null, speakingId: id });
          await this.playBase64Audio(clip.base64, clip.mime, nonce, rate, cfg.volume ?? 0.9);
          if (nonce === this.runNonce) this.emit({ speakingId: null });
          return;
        }

        // B3: OpenAI-compatible /audio/speech (SiliconFlow CosyVoice2 / OpenAI / Local Kokoro-FastAPI)
        const baseUrl = (cfg.ttsBaseUrl || '').trim();
        if (!isValidHttpEndpointUrl(baseUrl)) {
          throw new Error('云端 TTS 接口地址无效，必须为合法的 http(s):// 地址。');
        }
        const isLocal = /localhost|127\.0\.0\.1/.test(baseUrl);
        if (!baseUrl || (!cfg.ttsApiKey?.trim() && !isLocal)) {
          this.emit({
            notice: '尚未填写云端 TTS 密钥（已临时回退系统语音）。请在「AI 接口、识图与档案」配置硅基流动或 OpenAI Key。',
          });
          await this.speakSegmentsWithSystem(segments, rate, cfg, id, nonce);
          return;
        }

        const input = segments.map((s) => s.text).join(' ').slice(0, 3800);
        const model = cfg.ttsModel || 'FunAudioLLM/CosyVoice2-0.5B';
        const voice = cfg.ttsVoice || 'alloy';
        const cacheKey = `openai|${baseUrl}|${model}|${voice}|${rate}|${input}`;

        let clip = await this.readCachedClip(cacheKey, useCache);
        if (nonce !== this.runNonce) return;
        if (!clip) {
          this.emit({ loadingId: id, speakingId: null });
          const endpoint = `${baseUrl.replace(/\/+$/, '')}/audio/speech`;
          const headers: Record<string, string> = { 'Content-Type': 'application/json' };
          if (cfg.ttsApiKey?.trim()) headers.Authorization = `Bearer ${cfg.ttsApiKey.trim()}`;
          const resp = await appFetch(endpoint, {
            method: 'POST',
            headers,
            signal: abort.signal,
            body: JSON.stringify({ model, input, voice, speed: rate, response_format: 'mp3' }),
          });
          if (!resp.ok) {
            const errTxt = await resp.text().catch(() => '');
            throw new Error(`TTS 接口返回 ${resp.status}${errTxt ? `：${errTxt.slice(0, 90)}` : ''}`);
          }
          const b64 = arrayBufferToBase64(await resp.arrayBuffer());
          if (nonce !== this.runNonce) return;
          clip = { base64: b64, mime: 'audio/mpeg' };
          await this.saveCachedClip(cacheKey, clip.base64, clip.mime, useCache);
          if (nonce !== this.runNonce) return;
        }

        this.emit({ loadingId: null, speakingId: id });
        await this.playBase64Audio(clip.base64, clip.mime, nonce, 1, cfg.volume ?? 0.9);
        if (nonce === this.runNonce) this.emit({ speakingId: null });
        return;
      } catch (err) {
        if (nonce !== this.runNonce) return;
        this.activeAbort = null;
        this.emit({
          loadingId: null,
          error: `云端人声请求失败（已自动回退系统语音）：${err instanceof Error ? err.message : String(err)}`,
        });
        await this.speakSegmentsWithSystem(segments, rate, cfg, id, nonce);
        return;
      }
    }

    // =========================================================================
    // FALLBACK TRACK: Built-in OS Web Speech Synthesis
    // =========================================================================
    await this.speakSegmentsWithSystem(segments, rate, cfg, id, nonce);
  }

  /**
   * Speaks a single foreign-language word, Kana, phrase, or sentence in 100% pure target language
   * (zero Chinese/Japanese mixing). Ideal for inline click-to-speak chips & single-char selections.
   */
  async speakForeignPhrase(params: {
    id: string;
    text: string;
    kanaReading?: string;
    lang: ForeignTargetLang;
    settings?: SpeechSettings;
    overrideRate?: SpeechRate;
  }): Promise<void> {
    // Strip any non-Kana Chinese gloss parentheticals (e.g. `きって（切手／邮票）` -> `きって`) as an ironclad safeguard
    const stripChineseGloss = (s: string) =>
      params.lang === 'ja-JP'
        ? s.replace(/\s*[（(][^）)]*(?:[\u4E00-\u9FFF／/]|主题|主语|宾语|助词|礼貌|意思|中文)[^）)]*[）)]/g, '').trim()
        : s.trim();
    const cleanText = stripChineseGloss(params.text);
    const cleanKana = params.kanaReading ? stripChineseGloss(params.kanaReading) : '';
    if (!cleanText) return;
    const spoken =
      params.lang === 'ja-JP' && cleanKana
        ? `${cleanText}（${cleanKana}）`
        : cleanText;
    return this.speak({
      id: params.id,
      text: spoken,
      settings: params.settings,
      overrideLang: params.lang,
      overrideRate: params.overrideRate,
      contextLang: params.lang,
    });
  }
}

export const speechController = new SpeechController();

export interface ForeignInlinePart {
  base: string;
  ruby?: string;
}

export type ForeignInlineChunk =
  | { kind: 'plain'; text: string }
  | {
      kind: 'foreign';
      parts: ForeignInlinePart[];
      speakText: string;
      speakKana?: string;
      lang: ForeignTargetLang;
    };

const JA_META_EXCLUDE = /[+＋]|主语|宾语|动词|助词|句型|语序|判断句|礼貌体|变形|语法|时态|中文|汉语|意思|话题|对象|对比|例句|作用|用法|特点|情感|总结|提示|注意/;

function parseJapaneseParts(raw: string): { parts: ForeignInlinePart[]; speakText: string; speakKana: string } {
  // Check single full-sentence trailing furigana first: e.g. 私は学生です（わたしはがくせいです）
  const wholeMatch = raw.match(/^([^（()）]+[ぁ-んァ-ヶー][^（()）]*?)\s*[（(]([ぁ-んァ-ヶー・\s]{2,64})[）)]$/);
  if (wholeMatch && !/[（(]/.test(wholeMatch[1]) && wholeMatch[2].replace(/\s+/g, '').length >= wholeMatch[1].length) {
    const base = wholeMatch[1].trim();
    const ruby = wholeMatch[2].replace(/\s+/g, '');
    return { parts: [{ base, ruby }], speakText: base, speakKana: ruby };
  }

  // Otherwise match per-Kanji furigana ONLY on Kanji stems so surrounding particles (は / さんが) stay intact!
  const parts: ForeignInlinePart[] = [];
  let speakText = '';
  let speakKana = '';
  const unitRe = /([\u4E00-\u9FFF々]{1,12})\s*[（(]([ぁ-んァ-ヶー・\s]{1,40})[）)]/g;
  let last = 0;
  for (const m of raw.matchAll(unitRe)) {
    const idx = m.index ?? 0;
    if (idx > last) {
      const pre = raw.slice(last, idx);
      parts.push({ base: pre });
      speakText += pre;
      speakKana += pre;
    }
    const base = m[1];
    const ruby = m[2].replace(/\s+/g, '');
    parts.push({ base, ruby });
    speakText += base;
    speakKana += ruby;
    last = idx + m[0].length;
  }
  if (last < raw.length) {
    const tail = raw.slice(last);
    parts.push({ base: tail });
    speakText += tail;
    speakKana += tail;
  }
  return { parts, speakText: speakText.trim(), speakKana: speakKana.trim() };
}

const PURE_KANA_READING_RE = /^[ぁ-んァ-ヶー・\s]{1,48}$/;
// Common Chinese-prose introducer/glue Hanzi that frequently touch Japanese Kana directly
// (e.g. `日语中即あ・い・う・え・お`, `这里的ます形`, `比如は和が`) and must NEVER be swallowed as Japanese Kanji!
const CHINESE_PROSE_GLUE_RE = /[的了着过把被给让向从对与和或则即中里这那个们是要会能就都也很更最请看写读说叫如像词句语法音字形体示为在有]/;

/** Returns true if a parenthetical inside Japanese text is a Chinese/Kanji explanation gloss (NOT pure Kana furigana). */
function hasNonKanaParenthetical(s: string): boolean {
  for (const pm of s.matchAll(/[（(]([^）)]+)[）)]/g)) {
    const inside = pm[1].trim();
    if (!PURE_KANA_READING_RE.test(inside)) return true;
  }
  return false;
}

/**
 * If an un-annotated Kanji prefix immediately precedes Kana inside running Chinese prose
 * (e.g. `中即あ・い・う・え・お` or `这里的ます`), trim the Chinese prose prefix back to plain text
 * while keeping genuine furigana-annotated words (`私（わたし）は`) and post-delimiter Japanese (`：好きです`) intact!
 */
function trimLeadingChineseBeforeKana(raw: string, beforeChar: string): { leadingPlain: string; jaCore: string } {
  // Never trim if it starts with an explicit furigana annotation like `私（わたし）`
  if (/^[\u4E00-\u9FFF々]{1,12}\s*[（(][ぁ-んァ-ヶー・\s]{1,32}[）)]/.test(raw)) {
    return { leadingPlain: '', jaCore: raw };
  }
  const m = raw.match(/^([\u4E00-\u9FFF々]{1,8})([\u3040-\u309F\u30A0-\u30FFー][\s\S]*)$/);
  if (!m) return { leadingPlain: '', jaCore: raw };
  const kanjiPrefix = m[1];
  const rest = m[2];
  // If glued to previous Chinese Hanzi (no punctuation/space boundary) OR contains Chinese prose glue chars, split it off!
  const gluedToPrevCjk = Boolean(beforeChar && /[\u4E00-\u9FFF]/.test(beforeChar));
  if (gluedToPrevCjk || CHINESE_PROSE_GLUE_RE.test(kanjiPrefix)) {
    return { leadingPlain: kanjiPrefix, jaCore: rest };
  }
  return { leadingPlain: '', jaCore: raw };
}

function splitJapanesePlainRuns(text: string): ForeignInlineChunk[] {
  const chunks: ForeignInlineChunk[] = [];
  // Matches contiguous Japanese runs ONLY:
  // - Kanji + (pure Kana furigana): 田中（たなか）
  // - Pure Kana / prolonged mark: きって / あ・い・う・え・お / ます
  // - Kanji immediately followed by Kana: 好き / 食べます
  // NEVER swallows non-Kana parenthetical glosses like （切手／邮票） or （主题）!
  const jaPiece =
    '(?:[\\u4E00-\\u9FFF々]{1,12}\\s*[（(][ぁ-んァ-ヶー・\\s]{1,32}[）)]|[\\u3040-\\u309F\\u30A0-\\u30FFー]+|[\\u4E00-\\u9FFF々]{1,6}(?=[\\u3040-\\u309F\\u30A0-\\u30FFー]))';
  const runRe = new RegExp(`${jaPiece}(?:[、・·•\\s]*${jaPiece})*`, 'g');

  let cursor = 0;
  for (const m of text.matchAll(runRe)) {
    const idx = m.index ?? 0;
    const raw = m[0];
    const trimmed = raw.replace(/[、。！？!?\s・·•]+$/, '');
    if (!trimmed) continue;
    const beforeChar = idx > 0 ? text[idx - 1] : '';
    const { leadingPlain, jaCore } = trimLeadingChineseBeforeKana(trimmed, beforeChar);
    const jaStart = idx + leadingPlain.length;
    if (jaStart > cursor) chunks.push({ kind: 'plain', text: text.slice(cursor, jaStart) });
    const parsed = parseJapaneseParts(jaCore);
    chunks.push({
      kind: 'foreign',
      parts: parsed.parts,
      speakText: parsed.speakText,
      speakKana: parsed.speakKana,
      lang: 'ja-JP',
    });
    cursor = jaStart + jaCore.length;
  }
  if (cursor < text.length) chunks.push({ kind: 'plain', text: text.slice(cursor) });
  return chunks;
}

/**
 * Splits a text node into plain prose + pure target-language inline chunks (with Kanji ruby readings for Japanese)
 * so every foreign word, Kana, or sentence gets its own click-to-speak button right beside it.
 */
export function splitTextForForeignInline(text: string, lang: ForeignTargetLang): ForeignInlineChunk[] {
  if (!text) return [];

  if (lang === 'ja-JP') {
    const chunks: ForeignInlineChunk[] = [];
    // Matches:
    // 1. Corner-quoted Japanese phrases 「私は学生です」（わたしはがくせいです） or 「先生」
    // 2. Contiguous Japanese runs (never swallows Chinese gloss parentheticals like きって（切手／邮票）!)
    const jaPiece =
      '(?:[\\u4E00-\\u9FFF々]{1,12}\\s*[（(][ぁ-んァ-ヶー・\\s]{1,32}[）)]|[\\u3040-\\u309F\\u30A0-\\u30FFー]+|[\\u4E00-\\u9FFF々]{1,6}(?=[\\u3040-\\u309F\\u30A0-\\u30FFー]))';
    const tokenRe = new RegExp(
      `([「『][^」』]{1,64}[」』](?:\\s*[（(][ぁ-んァ-ヶー・\\s]{1,64}[）)])?|${jaPiece}(?:[、・·•\\s]*${jaPiece})*)`,
      'g'
    );

    let cursor = 0;
    for (const m of text.matchAll(tokenRe)) {
      const idx = m.index ?? 0;
      const raw = m[0];
      const before = text.slice(0, idx);

      // Handle corner quotes 「...」 selectively so Chinese explanations & gloss parentheticals stay plain Chinese!
      const isCornerQuoted = /^[「『]/.test(raw);
      if (isCornerQuoted) {
        const trailingFuri = raw.match(/^([「『])([^」』]+)([」』])\s*[（(]([ぁ-んァ-ヶー・\s]+)[）)]$/);
        if (trailingFuri && !hasNonKanaParenthetical(trailingFuri[2])) {
          if (idx > cursor) chunks.push({ kind: 'plain', text: text.slice(cursor, idx) });
          const inner = trailingFuri[2].trim();
          const kana = trailingFuri[4].replace(/\s+/g, '');
          chunks.push({ kind: 'plain', text: trailingFuri[1] });
          chunks.push({
            kind: 'foreign',
            parts: [{ base: inner, ruby: kana }],
            speakText: inner,
            speakKana: kana,
            lang: 'ja-JP',
          });
          chunks.push({ kind: 'plain', text: trailingFuri[3] });
          cursor = idx + raw.length;
          continue;
        }

        const qMatch = raw.match(/^([「『])([^」』]+)([」』])$/);
        if (qMatch) {
          const inner = qMatch[2].trim();
          const hasKanaOrFuri = HAS_KANA.test(inner);
          const knownKana = COMMON_JA_KANJI_TO_KANA[inner];
          const isGloss = CHINESE_GLOSS_CUE.test(before.slice(-12));

          // CRITICAL: If the corner quote mixes Japanese + a Chinese gloss parenthetical
          // like `「きって（切手／邮票）」` or `「私（わたし）は学生（がくせい）です（我是学生）」`,
          // place the speak button RIGHT AFTER the pure Japanese part and leave the gloss as plain text!
          if (hasKanaOrFuri && hasNonKanaParenthetical(inner)) {
            if (idx > cursor) chunks.push({ kind: 'plain', text: text.slice(cursor, idx) });
            chunks.push({ kind: 'plain', text: qMatch[1] });
            chunks.push(...splitJapanesePlainRuns(qMatch[2]));
            chunks.push({ kind: 'plain', text: qMatch[3] });
            cursor = idx + raw.length;
            continue;
          }

          if ((hasKanaOrFuri || (knownKana && !isGloss)) && !JA_META_EXCLUDE.test(inner)) {
            if (idx > cursor) chunks.push({ kind: 'plain', text: text.slice(cursor, idx) });
            chunks.push({ kind: 'plain', text: qMatch[1] });
            if (hasKanaOrFuri) {
              const parsed = parseJapaneseParts(inner);
              chunks.push({
                kind: 'foreign',
                parts: parsed.parts,
                speakText: parsed.speakText,
                speakKana: parsed.speakKana,
                lang: 'ja-JP',
              });
            } else {
              chunks.push({
                kind: 'foreign',
                parts: [{ base: inner, ruby: knownKana }],
                speakText: inner,
                speakKana: knownKana,
                lang: 'ja-JP',
              });
            }
            chunks.push({ kind: 'plain', text: qMatch[3] });
            cursor = idx + raw.length;
            continue;
          }
        }
        // Not a Japanese quote (e.g. Chinese grammar label 「主题」) -> leave as plain Chinese
        continue;
      }

      // Trim trailing Chinese/Japanese sentence punctuation outside the button
      const trimmed = raw.replace(/[、。！？!?\s・·•]+$/, '');
      if (!trimmed) continue;

      const beforeChar = idx > 0 ? text[idx - 1] : '';
      const { leadingPlain, jaCore } = trimLeadingChineseBeforeKana(trimmed, beforeChar);
      const jaStart = idx + leadingPlain.length;
      if (jaStart > cursor) chunks.push({ kind: 'plain', text: text.slice(cursor, jaStart) });
      const parsed = parseJapaneseParts(jaCore);
      chunks.push({
        kind: 'foreign',
        parts: parsed.parts,
        speakText: parsed.speakText,
        speakKana: parsed.speakKana,
        lang: 'ja-JP',
      });
      cursor = jaStart + jaCore.length;
    }

    if (cursor < text.length) {
      chunks.push({ kind: 'plain', text: text.slice(cursor) });
    }
    return chunks;
  }

  // English / Korean / Russian inline phrase detection (use [ \t] so newlines & surrounding spaces are preserved)
  const pattern =
    lang === 'ko-KR'
      ? /[\uAC00-\uD7AF][ \t,.!?'"\uAC00-\uD7AF-]*(?<=[\uAC00-\uD7AF!?])/g
      : lang === 'ru-RU'
        ? /[\u0400-\u04FF][ \t,.!?'"\u0400-\u04FF-]*(?<=[\u0400-\u04FF!?])/g
        : /\b[A-Za-z][A-Za-z'’\-]*(?:[ ,.;:!?'"-]+[A-Za-z][A-Za-z0-9'’\-]*)*[!?]?/g;

  const chunks: ForeignInlineChunk[] = [];
  let cursor = 0;
  for (const m of text.matchAll(pattern)) {
    const idx = m.index ?? 0;
    const rawMatched = m[0].trimEnd();
    const phrase = rawMatched.trim();
    if (!phrase) continue;
    // Skip tiny single-letter labels like "A." / "B." or abbreviations <= 1 char in English
    if (lang === 'en-US' && phrase.replace(/[^A-Za-z]/g, '').length < 2) continue;
    if (idx > cursor) chunks.push({ kind: 'plain', text: text.slice(cursor, idx) });
    chunks.push({
      kind: 'foreign',
      parts: [{ base: phrase }],
      speakText: phrase,
      lang,
    });
    cursor = idx + rawMatched.length;
  }
  if (cursor < text.length) chunks.push({ kind: 'plain', text: text.slice(cursor) });
  return chunks;
}

/**
 * Checks whether the user currently has a ready high-naturalness foreign-language TTS engine
 * (Plan A Supertonic-3 installed, or Plan B cloud key configured, or explicit OS system fallback).
 */
export async function checkForeignVoiceReadiness(settings?: SpeechSettings): Promise<{
  ready: boolean;
  reason?: string;
}> {
  const cfg = normalizeSpeechSettings(settings);
  if (cfg.provider === 'system' || (isMobileNative() && cfg.provider === 'local-neural')) {
    return { ready: true };
  }
  if (cfg.provider === 'cloud-tts') {
    const proto = cfg.cloudProtocol || 'azure';
    if (proto === 'azure' && cfg.azureKey?.trim()) return { ready: true };
    if (proto === 'gemini' && cfg.geminiTtsKey?.trim()) return { ready: true };
    if (proto === 'openai') {
      const isLocal = /localhost|127\.0\.0\.1/.test(cfg.ttsBaseUrl || '');
      if (cfg.ttsBaseUrl?.trim() && (cfg.ttsApiKey?.trim() || isLocal)) return { ready: true };
    }
    return {
      ready: false,
      reason: '尚未配置云端自然人声密钥（可选 Azure F0 免费 50 万字/月，或一键复用硅基流动 / Gemini Key）。',
    };
  }
  // Plan A: local-neural -> check Supertonic 3 (the 44.1kHz foreign-language pack!)
  if (typeof window !== 'undefined' && window.warmlamp?.localTtsListPacks) {
    try {
      const packs = await window.warmlamp.localTtsListPacks();
      const hasSupertonic = Boolean(packs.find((p) => p.id === 'supertonic-3')?.installed);
      if (hasSupertonic) return { ready: true };
      return {
        ready: false,
        reason: '尚未下载 123 MB 的「Supertonic 3 免费离线外语神经语音包」（支持日/英/韩/俄 31 语种，无电流音），或也可切换方案 B 云端人声。',
      };
    } catch {
      // fall through
    }
  }
  return {
    ready: false,
    reason: '当前尚未开启外语自然人声，可前往设置开启离线外语语音包或云端自然人声。',
  };
}

export function useSpeechState(): SpeechRuntimeState {
  const [state, setState] = useState<SpeechRuntimeState>(() => speechController.getState());
  useEffect(() => speechController.subscribe(() => setState(speechController.getState())), []);
  return state;
}

export function useSystemVoices(): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => speechController.getVoices());
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const sync = () => setVoices(speechController.getVoices());
    sync();
    window.speechSynthesis.addEventListener?.('voiceschanged', sync);
    return () => window.speechSynthesis.removeEventListener?.('voiceschanged', sync);
  }, []);
  return voices;
}
