import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../src/core/ai/presets';
import { streamChatCompletion } from '../src/core/ai/client';
import { mergeReanalyzedQuestions, runMaterialIngestionPipeline } from '../src/core/ingest/queue';
import { extractMaterialContent } from '../src/core/ingest/extractor';
import { createDemoData } from '../src/core/store/demo-data';
import type { StudyMaterial } from '../src/core/types';

afterEach(() => vi.unstubAllGlobals());

describe('资料导入与重评', () => {
  it('本地切分保留短题和第十三题', async () => {
    const text = Array.from({ length: 14 }, (_, i) => (i + 1) + '. x?').join('\n');
    const material: Partial<StudyMaterial> = {};
    await runMaterialIngestionPipeline('m', { name: '练习.txt', mime: 'text/plain', textContent: text },
      createDefaultSettings(), { onUpdate: (patch) => Object.assign(material, patch) });
    expect(material.status).toBe('ready');
    expect(material.questions?.map((q) => q.stem)).toEqual(text.split('\n'));
  });

  it('重排后保留原题 ID 与摸底，新拆分的题不继承别题的历史', () => {
    const [studied, untouched] = createDemoData().materials[0].questions;
    const fresh = { ...untouched, id: 'new', indexLabel: '第 1 题' };
    const rewritten = { ...fresh, stem: '新的题干', id: 'rewritten' };
    const merged = mergeReanalyzedQuestions([studied, untouched], [fresh, rewritten]);
    expect(merged.map((q) => q.id)).toEqual([untouched.id, rewritten.id, studied.id]);
    expect(merged[2]).toEqual(studied);
    expect(merged[1].turns).toEqual([]);
    const rematched = mergeReanalyzedQuestions([studied], [{ ...studied, id: 'renumbered', turns: [], indexLabel: '第 3 题' }]);
    expect(rematched[0]).toEqual({ ...studied, indexLabel: '第 3 题' });
  });

  it('空文件、损坏的 Word 和不支持的格式在进入识图前报错', async () => {
    const settings = createDefaultSettings();
    for (const [name, size, error] of [['空.txt', 0, '内容为空'], ['坏.docx', 3, 'Word 文档'], ['未知.zip', 2, '不支持']] as const) {
      await expect(extractMaterialContent({ name, mime: '', arrayBuffer: new ArrayBuffer(size) }, settings))
        .rejects.toThrow(error);
    }
  });
});

describe('流式响应的结束边界', () => {
  const provider = { ...createDefaultSettings().mainProvider, baseUrl: 'http://localhost' };
  const line = 'data: ' + JSON.stringify({ choices: [{ delta: { content: '最后一行' } }] });
  it('保留没有换行符的最后一个增量', async () => {
    vi.stubGlobal('fetch', async () => new Response(line));
    await expect(streamChatCompletion({ provider, messages: [] })).resolves.toBe('最后一行');
  });

  it('收到 DONE 后即使连接保持打开也释放读取器', async () => {
    const cancel = vi.fn();
    const stream = new ReadableStream({
      start(c) { c.enqueue(new TextEncoder().encode(line + '\n\ndata: [DONE]\n\n')); },
      cancel,
    });
    vi.stubGlobal('fetch', async () => new Response(stream));
    await expect(streamChatCompletion({ provider, messages: [] })).resolves.toBe('最后一行');
    expect(cancel).toHaveBeenCalledOnce();
  });
});
