import { ProviderConfig, VisionProviderConfig } from '../types';
import { appFetch, isMobileNative } from '../platform';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content:
    | string
    | Array<
        | { type: 'text'; text: string }
        | { type: 'image_url'; image_url: { url: string; detail?: 'auto' | 'high' | 'low' } }
      >;
}

export interface StreamOptions {
  provider: Pick<ProviderConfig, 'baseUrl' | 'apiKey' | 'model' | 'temperature'>;
  messages: ChatMessage[];
  signal?: AbortSignal;
  onDelta?: (accumulatedText: string, chunk: string) => void;
  onThinking?: (thinking: boolean) => void;
  maxTokens?: number;
  /** True for native free-flowing Markdown chats (skip JSONL reminders & JSON brace heuristics) */
  plainMarkdown?: boolean;
}

function normalizeEndpoint(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) throw new Error('尚未填写 API 接口地址（Base URL）。');
  if (trimmed.endsWith('/chat/completions')) return trimmed;
  return `${trimmed}/chat/completions`;
}

function formatHttpError(status: number, bodyText: string): string {
  const snippet = bodyText.slice(0, 220).trim();
  if (status === 401) {
    return `API 密钥鉴权失败 (401)：请检查 API Key 是否填写正确或已过期。${snippet ? `\n详情：${snippet}` : ''}`;
  }
  if (status === 402) {
    return `API 账户余额不足 (402)：请检查平台额度或切换免费公益 API。`;
  }
  if (status === 404) {
    return `接口路径或模型名不存在 (404)：请检查 Base URL（通常需以 /v1 结尾）与模型名称是否正确。${snippet ? `\n详情：${snippet}` : ''}`;
  }
  if (status === 429) {
    return `请求频率受限或额度已满 (429)：请稍等几秒再试，或切换到其他模型。`;
  }
  if (status === 503) {
    return `模型服务端当前高峰拥堵 (503)：已自动重试仍繁忙，请稍候点「继续讲解」，或到设置中临时切换其他型号（如 gemini-3.6-flash / gemini-3.5-flash-lite）。${snippet ? `\n详情：${snippet}` : ''}`;
  }
  return `接口请求失败 (${status})：${snippet || '请检查网络连接与 API 配置。'}`;
}

const TRANSIENT_RETRY_STATUSES = new Set([429, 502, 503, 504]);

function sleepWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'));
  }
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function fetchWithTransientRetry(
  url: string,
  init: RequestInit,
  opts?: { maxRetries?: number; signal?: AbortSignal }
): Promise<Response> {
  const maxRetries = Math.max(0, opts?.maxRetries ?? 2);
  const signal = opts?.signal ?? init.signal ?? undefined;
  let lastRes: Response | null = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const res = await appFetch(url, init);
    lastRes = res;
    if (!TRANSIENT_RETRY_STATUSES.has(res.status) || attempt === maxRetries) {
      return res;
    }
    const retryAfterSec = Number(res.headers?.get?.('retry-after'));
    const backoffMs =
      Number.isFinite(retryAfterSec) && retryAfterSec > 0
        ? Math.min(5000, Math.round(retryAfterSec * 1000))
        : 1400 * Math.pow(2, attempt);
    // Release body reader before retrying to avoid holding open connections
    await res.body?.cancel?.().catch(() => {});
    await sleepWithSignal(backoffMs, signal);
  }
  return lastRes!;
}

function analyzeTrailingJsonState(text: string): { inString: boolean; braceDepth: number } {
  const lines = text.split(/\r?\n/);
  let startIdx = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (/^\s*\{/.test(lines[i])) {
      startIdx = i;
      break;
    }
  }
  if (startIdx === -1) return { inString: false, braceDepth: 0 };
  const tail = lines.slice(startIdx).join('\n');
  let inString = false;
  let esc = false;
  let braceDepth = 0;
  for (let i = 0; i < tail.length; i++) {
    const ch = tail[i];
    if (esc) {
      esc = false;
      continue;
    }
    if (ch === '\\' && inString) {
      esc = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (!inString) {
      if (ch === '{') braceDepth++;
      else if (ch === '}') braceDepth--;
    }
  }
  return { inString, braceDepth };
}

const NON_TRUNCATED_FINISH_REASONS = new Set(['stop', 'end_turn', 'content_filter']);

function isLikelyTruncatedStream(
  accumulated: string,
  finishReason: string | null,
  _sawDone: boolean
): boolean {
  const trimmed = accumulated.trimEnd();
  if (!trimmed) return false;
  const normReason = finishReason ? finishReason.trim().toLowerCase() : null;
  if (normReason === 'length' || normReason === 'max_tokens') return true;
  const jsonState = analyzeTrailingJsonState(trimmed);
  if (jsonState.inString || jsonState.braceDepth > 0) return true;
  if (normReason !== null && !NON_TRUNCATED_FINISH_REASONS.has(normReason)) return true;
  return false;
}

function stitchStreamContinuation(base: string, cont: string): string {
  if (!cont) return base;
  const trimmedCont = cont.trimStart();
  const state = analyzeTrailingJsonState(base.trimEnd());
  if ((state.inString || state.braceDepth > 0) && /^\{\s*"t"\s*:/.test(trimmedCont)) {
    const opener = state.inString ? '"' : '';
    const closer = state.braceDepth > 0 ? '}'.repeat(state.braceDepth) : '';
    return `${base.trimEnd()}${opener}${closer}\n${trimmedCont}`;
  }
  if (!state.inString && state.braceDepth <= 0 && trimmedCont.startsWith('{') && !base.endsWith('\n')) {
    return `${base}\n${trimmedCont}`;
  }
  return `${base}${cont}`;
}

function isGlmOrWeakJsonlProvider(provider: Pick<ProviderConfig, 'baseUrl' | 'model'>): boolean {
  return /glm/i.test(provider.model || '') || /bigmodel\.cn/i.test(provider.baseUrl || '');
}

function attachJsonlProtocolReminderIfNeeded(
  provider: Pick<ProviderConfig, 'baseUrl' | 'model'>,
  messages: ChatMessage[]
): ChatMessage[] {
  if (!isGlmOrWeakJsonlProvider(provider)) return messages;
  const sys = messages[0]?.role === 'system' ? messages[0].content : '';
  if (typeof sys !== 'string' || !sys.includes('{"t":"text"')) return messages;
  const cloned = messages.map((m) => ({ ...m }));
  const reminder =
    '\n\n[系统格式提醒：请严格逐行输出合法 JSON 对象，例如 {"t":"text","md":"..."} 与 {"t":"check","prompt":"...","options":["A. ...","B. ..."]}，禁止退化为纯文本选项或普通文本]';
  for (let i = cloned.length - 1; i >= 0; i--) {
    if (cloned[i].role === 'user') {
      const c = cloned[i].content;
      if (typeof c === 'string') {
        cloned[i].content = c + reminder;
      } else if (Array.isArray(c)) {
        cloned[i].content = [...c, { type: 'text', text: reminder }];
      }
      break;
    }
  }
  return cloned;
}

export async function streamChatCompletion(opts: StreamOptions): Promise<string> {
  const { provider, messages, signal, onDelta, onThinking, maxTokens, plainMarkdown } = opts;
  if (!provider.apiKey.trim() && !provider.baseUrl.includes('127.0.0.1') && !provider.baseUrl.includes('localhost')) {
    throw new Error('还没有配置 API Key，请先到右上角「API 设置」填入 DeepSeek 或免费公益 API 密钥。');
  }

  const endpoint = normalizeEndpoint(provider.baseUrl);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (provider.apiKey.trim()) {
    headers['Authorization'] = `Bearer ${provider.apiKey.trim()}`;
  }

  const runSsePass = async (
    passMessages: ChatMessage[],
    baseAccumulated: string
  ): Promise<{ text: string; finishReason: string | null; sawDone: boolean }> => {
    const body: Record<string, unknown> = {
      model: provider.model.trim(),
      messages: plainMarkdown ? passMessages : attachJsonlProtocolReminderIfNeeded(provider, passMessages),
      stream: true,
      temperature: typeof provider.temperature === 'number' ? provider.temperature : 0.45,
    };
    if (maxTokens) body.max_tokens = maxTokens;

    let res: Response;
    try {
      res = await fetchWithTransientRetry(
        endpoint,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
          signal,
        },
        { maxRetries: 2, signal }
      );
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        throw new DOMException('已暂停本次讲解。', 'AbortError');
      }
      if (isMobileNative()) {
        let capHttpError: Error | null = null;
        try {
          const { CapacitorHttp } = await import('@capacitor/core');
          const capRes = await CapacitorHttp.post({
            url: endpoint,
            headers,
            data: { ...body, stream: false },
          });
          if (capRes.status >= 200 && capRes.status < 300) {
            const data = typeof capRes.data === 'string' ? JSON.parse(capRes.data) : capRes.data;
            const full = (data as { choices?: { message?: { content?: string } }[] })?.choices?.[0]?.message?.content || '';
            if (full) {
              const merged = plainMarkdown ? `${baseAccumulated}${full}` : stitchStreamContinuation(baseAccumulated, full);
              onDelta?.(merged, full);
              return { text: merged, finishReason: 'stop', sawDone: true };
            }
          } else {
            capHttpError = new Error(formatHttpError(capRes.status, JSON.stringify(capRes.data ?? '')));
          }
        } catch (capErr) {
          if (capErr instanceof Error && /API|HTTP|4\d\d|5\d\d/.test(capErr.message)) throw capErr;
        }
        if (capHttpError) throw capHttpError;
      }
      throw new Error(`无法连接到 API 服务器（${endpoint}），请检查网络或代理设置。`);
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(formatHttpError(res.status, errText));
    }

    const contentType = res.headers.get('content-type') || '';
    // Fallback if provider ignores stream:true and returns plain JSON
    if (contentType.includes('application/json')) {
      const json = (await res.json()) as {
        choices?: { message?: { content?: string }; finish_reason?: string | null }[];
      };
      const full = json.choices?.[0]?.message?.content || '';
      const merged = plainMarkdown ? `${baseAccumulated}${full}` : stitchStreamContinuation(baseAccumulated, full);
      onDelta?.(merged, full);
      return {
        text: merged,
        finishReason: json.choices?.[0]?.finish_reason ?? 'stop',
        sawDone: true,
      };
    }

    if (!res.body) {
      throw new Error('服务器未返回可读流。');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let passText = '';
    let wasThinking = false;
    let finishReason: string | null = null;
    let sawDone = false;

    while (true) {
      const { done, value } = await reader.read();
      buffer += done ? decoder.decode() + '\n' : decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || !line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (payload === '[DONE]') {
          sawDone = true;
          if (wasThinking) onThinking?.(false);
          await reader.cancel().catch(() => {});
          return {
            text: plainMarkdown ? `${baseAccumulated}${passText}` : stitchStreamContinuation(baseAccumulated, passText),
            finishReason,
            sawDone: true,
          };
        }

        try {
          const parsed = JSON.parse(payload) as {
            choices?: {
              delta?: { content?: string | null; reasoning_content?: string | null };
              message?: { content?: string | null };
              finish_reason?: string | null;
            }[];
          };
          const choice = parsed.choices?.[0];
          if (choice?.finish_reason) finishReason = choice.finish_reason;
          const delta = choice?.delta;
          if (delta?.reasoning_content && !delta?.content) {
            if (!wasThinking) {
              wasThinking = true;
              onThinking?.(true);
            }
            continue;
          }
          const piece = delta?.content ?? choice?.message?.content ?? '';
          if (piece) {
            if (wasThinking) {
              wasThinking = false;
              onThinking?.(false);
            }
            passText += piece;
            onDelta?.(plainMarkdown ? `${baseAccumulated}${passText}` : stitchStreamContinuation(baseAccumulated, passText), piece);
          }
        } catch {
          // Ignore non-JSON keepalive lines
        }
      }
      if (done) break;
    }

    if (wasThinking) onThinking?.(false);
    return {
      text: plainMarkdown ? `${baseAccumulated}${passText}` : stitchStreamContinuation(baseAccumulated, passText),
      finishReason,
      sawDone,
    };
  };

  const first = await runSsePass(messages, '');
  let finalText = first.text;

  const needsContinuation = plainMarkdown
    ? (first.finishReason || '').trim().toLowerCase() === 'length'
    : isLikelyTruncatedStream(finalText, first.finishReason, first.sawDone);

  // Automatic seamless continuation when a stream stops mid-sentence or mid-JSON
  if (!signal?.aborted && needsContinuation) {
    try {
      const contMessages: ChatMessage[] = [
        ...messages,
        { role: 'assistant', content: finalText },
        {
          role: 'user',
          content: plainMarkdown
            ? '上一条回复因长度限制被截断了，请紧接着刚才未完之处自然补全，不要重复已经写过的内容。'
            : '上一条回复在结尾处被意外截断了，请严格紧接上面的末尾字符把剩下的内容补全并闭合 JSONL，不要重复已写过的内容。',
        },
      ];
      const second = await runSsePass(contMessages, finalText);
      if (second.text.length > finalText.length) {
        finalText = second.text;
      }
    } catch (contErr) {
      if ((contErr as Error)?.name === 'AbortError') throw contErr;
      // Preserve first partial output so UI never loses already-streamed teaching
    }
  }

  return finalText;
}

export async function completeChatOnce(
  opts: Omit<StreamOptions, 'onDelta' | 'onThinking'> & { jsonMode?: boolean; maxRetries?: number }
): Promise<string> {
  const { provider, messages, signal, maxTokens, jsonMode, maxRetries = 2 } = opts;
  if (!provider.apiKey.trim() && !provider.baseUrl.includes('127.0.0.1') && !provider.baseUrl.includes('localhost')) {
    throw new Error('还没有配置 API Key，请先在「API 设置」中配置。');
  }

  const endpoint = normalizeEndpoint(provider.baseUrl);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (provider.apiKey.trim()) {
    headers['Authorization'] = `Bearer ${provider.apiKey.trim()}`;
  }

  const sendRequest = async (useJsonMode: boolean): Promise<Response> => {
    const body: Record<string, unknown> = {
      model: provider.model.trim(),
      messages,
      stream: false,
      temperature: typeof provider.temperature === 'number' ? provider.temperature : 0.25,
    };
    if (maxTokens) body.max_tokens = maxTokens;
    if (useJsonMode) body.response_format = { type: 'json_object' };
    const payloadData = body;
    return fetchWithTransientRetry(
      endpoint,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(payloadData),
        signal,
      },
      { maxRetries, signal }
    );
  };

  let res: Response;
  try {
    res = await sendRequest(Boolean(jsonMode));
  } catch (err) {
    if (isMobileNative() && (err as Error)?.name !== 'AbortError') {
      const { CapacitorHttp } = await import('@capacitor/core');
      const reqBody: Record<string, unknown> = {
        model: provider.model.trim(),
        messages,
        stream: false,
        temperature: typeof provider.temperature === 'number' ? provider.temperature : 0.25,
      };
      if (maxTokens) reqBody.max_tokens = maxTokens;
      if (jsonMode) reqBody.response_format = { type: 'json_object' };
      const capRes = await CapacitorHttp.post({ url: endpoint, headers, data: reqBody });
      if (capRes.status < 200 || capRes.status >= 300) {
        throw new Error(formatHttpError(capRes.status, JSON.stringify(capRes.data ?? '')));
      }
      const data = typeof capRes.data === 'string' ? JSON.parse(capRes.data) : capRes.data;
      return (data as { choices?: { message?: { content?: string } }[] })?.choices?.[0]?.message?.content || '';
    }
    throw err;
  }
  // Gracefully retry without response_format if a custom proxy or older model rejects it
  if (!res.ok && jsonMode && (res.status === 400 || res.status === 422)) {
    const errPreview = await res.text().catch(() => '');
    if (/response_format|json_object|unsupported|invalid/i.test(errPreview)) {
      res = await sendRequest(false);
    } else {
      throw new Error(formatHttpError(res.status, errPreview));
    }
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(formatHttpError(res.status, errText));
  }

  const json = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  return json.choices?.[0]?.message?.content || '';
}

export const MAX_VISION_IMAGES_PER_REQUEST = 8;

export async function recognizeImageWithVisionApi(
  vision: VisionProviderConfig,
  main: ProviderConfig,
  imageDataUrls: string[],
  signal?: AbortSignal
): Promise<string> {
  if (!imageDataUrls.length) return '';
  const effectiveProvider = vision.sameAsMain
    ? {
        baseUrl: main.baseUrl,
        apiKey: main.apiKey,
        model: main.model,
        temperature: 0.1,
      }
    : {
        baseUrl: vision.baseUrl,
        apiKey: vision.apiKey,
        model: vision.model,
        temperature: 0.1,
      };

  const recognizeBatch = async (batchUrls: string[], batchIndex: number, totalBatches: number): Promise<string> => {
    signal?.throwIfAborted();
    const content: Array<
      { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string; detail: 'high' } }
    > = [
      {
        type: 'text',
        text: [
          totalBatches > 1
            ? `请精准识别以下学习资料（第 ${batchIndex + 1}/${totalBatches} 批，共 ${batchUrls.length} 张图片）的全部内容。`
            : '请精准识别以下学习资料（试卷、练习题或笔记图片）的全部内容。',
          '要求：',
          '1. 忠实保留原题题号、题干、选项、图表文字与标注；',
          '2. 所有数学/物理/化学公式统一使用标准 LaTeX 语法（行内用 $...$，独立公式用 $$...$$）；',
          '3. 若题目含几何图、电路图、坐标图或受力图，请在题干下方用【附图描述：……】简洁准确描述图中的关键点、线、标注与数值；',
          '4. 只输出识别出的清晰文本内容，不要解题、不要多余寒暄。',
        ].join('\n'),
      },
      ...batchUrls.map((url) => ({
        type: 'image_url' as const,
        image_url: { url, detail: 'high' as const },
      })),
    ];

    return completeChatOnce({
      provider: effectiveProvider,
      messages: [{ role: 'user', content }],
      signal,
      maxTokens: 4096,
    });
  };

  if (imageDataUrls.length <= MAX_VISION_IMAGES_PER_REQUEST) {
    return recognizeBatch(imageDataUrls, 0, 1);
  }

  const totalBatches = Math.ceil(imageDataUrls.length / MAX_VISION_IMAGES_PER_REQUEST);
  const results: string[] = [];
  for (let i = 0; i < totalBatches; i++) {
    const slice = imageDataUrls.slice(
      i * MAX_VISION_IMAGES_PER_REQUEST,
      (i + 1) * MAX_VISION_IMAGES_PER_REQUEST
    );
    const chunkText = await recognizeBatch(slice, i, totalBatches);
    if (chunkText.trim()) results.push(chunkText.trim());
  }
  return results.join('\n\n');
}

export async function testProviderConnection(
  provider: Pick<ProviderConfig, 'baseUrl' | 'apiKey' | 'model'>,
  opts?: { timeoutMs?: number; signal?: AbortSignal }
): Promise<{ ok: boolean; latencyMs: number; message: string }> {
  const start = Date.now();
  const timeoutMs = Math.max(1000, opts?.timeoutMs ?? 20000);
  const controller = new AbortController();
  let timedOut = false;
  const externalSignal = opts?.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const reply = await completeChatOnce({
      provider: { ...provider, temperature: 0 },
      messages: [{ role: 'user', content: '请只回复两个字：连上了' }],
      maxTokens: 20,
      maxRetries: 1,
      signal: controller.signal,
    });
    const latencyMs = Date.now() - start;
    return {
      ok: true,
      latencyMs,
      message: `连接成功（${latencyMs} ms）· 模型回复：${reply.trim().slice(0, 24)}`,
    };
  } catch (err) {
    const latencyMs = Date.now() - start;
    if (timedOut) {
      return {
        ok: false,
        latencyMs,
        message: '连接超时（20 秒无响应）：模型可能正在高峰排队或代理不通，建议稍后再试或切换更轻快的模型（如 gemini-3.5-flash-lite）。',
      };
    }
    return {
      ok: false,
      latencyMs,
      message: (err as Error).message || '连接失败',
    };
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}
