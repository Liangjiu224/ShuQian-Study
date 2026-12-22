import { recognizeImageWithVisionApi } from '../ai/client';
import { AppSettings } from '../types';
import { normalizePdfText } from './exam-parser';

export interface UploadedSourceInput {
  name: string;
  mime: string;
  arrayBuffer?: ArrayBuffer;
  files?: Array<{ name: string; mime: string; arrayBuffer: ArrayBuffer }>;
  textContent?: string;
  userNote?: string;
}

const PLAIN_TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'markdown', 'java', 'py', 'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx',
  'c', 'cpp', 'cc', 'cxx', 'h', 'hpp', 'cs', 'go', 'rs', 'rb', 'php', 'kt', 'kts',
  'swift', 'gd', 'html', 'htm', 'css', 'scss', 'sql', 'json', 'xml', 'yaml', 'yml', 'sh', 'bat', 'ps1',
]);

export interface ExtractionOutput {
  sourceType: 'image' | 'pdf' | 'docx' | 'text';
  rawText: string;
  images: string[];
  method: string;
}

export type ProgressCallback = (percent: number, message: string) => void;

function arrayBufferToDataUrl(buffer: ArrayBuffer, mime: string): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return `data:${mime || 'image/png'};base64,${btoa(binary)}`;
}

async function downscaleImageDataUrl(dataUrl: string, maxDim = 1600): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      try {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.88));
      } catch (err) { reject(err); }
    };
    img.onerror = () => reject(new Error('无法读取这张图片，请确认文件完整，或转换为 PNG / JPG 再上传。'));
    img.src = dataUrl;
  });
}

function canUseVisionApi(settings: AppSettings): boolean {
  const v = settings.visionProvider;
  if (!v.enabled) return false;
  if (v.sameAsMain) {
    return Boolean(settings.mainProvider.baseUrl && (settings.mainProvider.apiKey || settings.mainProvider.baseUrl.includes('localhost') || settings.mainProvider.baseUrl.includes('127.0.0.1')));
  }
  return Boolean(v.baseUrl && v.model && (v.apiKey || v.baseUrl.includes('localhost') || v.baseUrl.includes('127.0.0.1')));
}

type TesseractWorker = Awaited<ReturnType<typeof import('tesseract.js').createWorker>>;

interface SharedTesseractHolder {
  workerPromise?: Promise<TesseractWorker>;
  worker?: TesseractWorker;
  progressRef?: { current?: ProgressCallback };
}

async function createShuQianTesseractWorker(progressRef?: { current?: ProgressCallback }): Promise<TesseractWorker> {
  const { createWorker } = await import('tesseract.js');
  return new Promise<TesseractWorker>((resolve, reject) => {
    createWorker(['chi_sim', 'eng'], 1, {
      errorHandler: (err) => reject(new Error(String(err))),
      logger: (m: { status?: string; progress?: number }) => {
        if (m.status === 'recognizing text' && typeof m.progress === 'number') {
          progressRef?.current?.(
            Math.round(35 + m.progress * 50),
            `本地离线 OCR 识别中 ${Math.round(m.progress * 100)}%...`
          );
        } else if (m.status === 'loading language traineddata') {
          progressRef?.current?.(30, '正在加载本地中英文 OCR 字库...');
        }
      },
    }).then(resolve, reject);
  });
}

async function runLocalTesseractOcr(
  images: string[],
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
  sharedTesseract?: SharedTesseractHolder
): Promise<string> {
  onProgress?.(25, '正在启动本地离线 OCR 引擎（首次使用将缓存中文识别模型）...');
  let ownWorker: TesseractWorker | null = null;
  let worker: TesseractWorker;

  if (sharedTesseract) {
    sharedTesseract.progressRef = { current: onProgress };
    if (!sharedTesseract.workerPromise) {
      sharedTesseract.workerPromise = createShuQianTesseractWorker(sharedTesseract.progressRef).then((w) => {
        sharedTesseract.worker = w;
        return w;
      });
    }
    worker = await sharedTesseract.workerPromise;
  } else {
    ownWorker = await createShuQianTesseractWorker({ current: onProgress });
    worker = ownWorker;
  }

  try {
    const pages: string[] = [];
    for (let i = 0; i < images.length; i++) {
      onProgress?.(
        Math.round(35 + (i / Math.max(1, images.length)) * 50),
        `本地离线 OCR 正在识别第 ${i + 1}/${images.length} 页...`
      );
      signal?.throwIfAborted();
      const { data } = await worker.recognize(images[i]);
      signal?.throwIfAborted();
      const cleaned = (data.text || '').trim();
      if (cleaned) {
        pages.push(images.length > 1 ? `【第 ${i + 1} 页】\n${cleaned}` : cleaned);
      }
    }
    return pages.join('\n\n').trim();
  } finally {
    if (ownWorker) {
      await ownWorker.terminate().catch(() => {});
    }
  }
}

async function recognizeImagesDualChannel(
  images: string[],
  settings: AppSettings,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
  sharedTesseract?: SharedTesseractHolder
): Promise<{ text: string; method: string }> {
  signal?.throwIfAborted();
  const hasVision = canUseVisionApi(settings);

  if (settings.ocrMode === 'vision-only') {
    if (!hasVision) {
      throw new Error('当前设置为「仅视觉 API 识图」，请先到「API 设置」开启并填写视觉模型，或切换为「双通道自动」模式。');
    }
    onProgress?.(35, '正在使用多模态视觉大模型精准识题与公式...');
    const text = await recognizeImageWithVisionApi(settings.visionProvider, settings.mainProvider, images, signal);
    if (!text.trim()) throw new Error('视觉模型未识别到文字，请检查图片或切换 OCR 模式。');
    return { text, method: `视觉大模型识图 (${settings.visionProvider.sameAsMain ? settings.mainProvider.model : settings.visionProvider.model})` };
  }

  if (settings.ocrMode === 'auto' && hasVision) {
    try {
      onProgress?.(35, '正在通过视觉大模型精准识别题干与公式...');
      const text = await recognizeImageWithVisionApi(settings.visionProvider, settings.mainProvider, images, signal);
      if (text.trim()) {
        return {
          text,
          method: `视觉大模型识图 (${settings.visionProvider.sameAsMain ? settings.mainProvider.model : settings.visionProvider.model})`,
        };
      }
    } catch (err) {
      if (signal?.aborted || (err as Error)?.name === 'AbortError') throw err;
      onProgress?.(30, '视觉接口暂不可用，已自动切换本地离线 OCR 兜底识别...');
    }
  }

  const text = await runLocalTesseractOcr(images, onProgress, signal, sharedTesseract);
  if (!text) {
    throw new Error('未能从图片中识别出清晰文字，建议换一张光线充足的照片，或在设置中配置免费视觉模型（如智谱 GLM-4V-Flash）。');
  }
  return { text, method: '本地免费离线 OCR (Tesseract 中英双语)' };
}

async function extractPdfContent(
  buffer: ArrayBuffer,
  settings: AppSettings,
  onProgress?: ProgressCallback,
  signal?: AbortSignal
): Promise<ExtractionOutput> {
  onProgress?.(15, '正在读取 PDF 页面内容...');
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString();

  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
  const sharedTesseract: SharedTesseractHolder = {};
  try {
    const pdf = await loadingTask.promise;
    const maxPages = Math.min(pdf.numPages, 50);
    const maxOcrPages = 15;
    let ocrPagesUsed = 0;
    const textChunks: string[] = [];
    const images: string[] = [];
    const methods = new Set<string>();
    for (let p = 1; p <= maxPages; p++) {
      signal?.throwIfAborted();
      const page = await pdf.getPage(p);
      try {
        const textContent = await page.getTextContent().catch(() => ({ items: [] }));
        const rawPageText = textContent.items.map((item) => 'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '').join('').trim();
        let text = normalizePdfText(rawPageText);
        // A scan can have a selectable page number but no selectable questions.
        const needsOcr = (!text || (text.length < 45 && (await page.getOperatorList()).fnArray.some(
          (op) => op === pdfjs.OPS.paintImageXObject || op === pdfjs.OPS.paintInlineImageXObject
        ))) && ocrPagesUsed < maxOcrPages;
        if (p <= 4 || needsOcr) {
          const size = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: Math.min(1.5, 1800 / Math.max(size.width, size.height)) });
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.ceil(viewport.width));
          canvas.height = Math.max(1, Math.ceil(viewport.height));
          try {
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('无法生成第 ' + p + ' 页的图片。');
            await page.render({ canvasContext: ctx, viewport }).promise;
            const image = canvas.toDataURL('image/jpeg', 0.85);
            if (p <= 4) images.push(image);
            // A blank separator page has no ink and does not require an OCR service.
            if (needsOcr && ctx.getImageData(0, 0, canvas.width, canvas.height).data.some((v) => v < 240)) {
              ocrPagesUsed++;
              const result = await recognizeImagesDualChannel([image], settings, onProgress, signal, sharedTesseract);
              text = normalizePdfText(result.text.trim()) || text;
              methods.add(result.method);
            }
          } catch (err) {
            if (needsOcr || signal?.aborted) throw err;
            // An optional preview must not discard a readable text layer.
          } finally {
            canvas.width = canvas.height = 0;
          }
        }
        if (text) textChunks.push('【第 ' + p + ' 页】\n' + text);
        onProgress?.(Math.round(15 + (p / maxPages) * 20), '已解析 PDF 第 ' + p + '/' + maxPages + ' 页...');
      } finally {
        page.cleanup();
      }
    }
    return {
      sourceType: 'pdf',
      rawText: textChunks.join('\n\n'),
      images,
      method: ['PDF（已读取 ' + maxPages + '/' + pdf.numPages + ' 页）', ...methods].join(' · '),
    };
  } finally {
    await sharedTesseract.worker?.terminate().catch(() => {});
    await loadingTask.destroy();
  }
}

async function extractSingleFileItem(
  item: { name: string; mime: string; arrayBuffer: ArrayBuffer },
  settings: AppSettings,
  onProgress?: ProgressCallback,
  signal?: AbortSignal
): Promise<ExtractionOutput> {
  signal?.throwIfAborted();
  const lower = item.name.toLowerCase();
  if (!item.arrayBuffer?.byteLength) {
    throw new Error(`文件「${item.name}」内容为空，请重新选择文件。`);
  }

  const ext = lower.includes('.') ? lower.split('.').pop() || '' : '';
  if (PLAIN_TEXT_EXTENSIONS.has(ext) || item.mime.startsWith('text/') || item.mime === 'application/json') {
    onProgress?.(40, `正在读取「${item.name}」文本内容...`);
    const decoder = new TextDecoder('utf-8');
    return {
      sourceType: 'text',
      rawText: decoder.decode(item.arrayBuffer).trim(),
      images: [],
      method: ext && ext !== 'txt' && ext !== 'md' ? `代码/文本源文件直读 (.${ext})` : '纯文本文档直读',
    };
  }

  if (lower.endsWith('.docx') || item.mime.includes('wordprocessingml')) {
    onProgress?.(30, `正在解析 Word「${item.name}」...`);
    const { default: mammoth } = await import('mammoth');
    const result = await mammoth.extractRawText({ arrayBuffer: item.arrayBuffer }).catch(() => {
      throw new Error(`无法解析 Word 文档「${item.name}」，请确认文件完整且未加密。`);
    });
    const rawText = (result.value || '').trim();
    if (!rawText) {
      throw new Error(`Word 文档「${item.name}」中未检测到可提取的文字。`);
    }
    return {
      sourceType: 'docx',
      rawText,
      images: [],
      method: '本地 Word (.docx) 解析',
    };
  }

  if (lower.endsWith('.pdf') || item.mime === 'application/pdf') {
    return extractPdfContent(item.arrayBuffer, settings, onProgress, signal);
  }

  onProgress?.(18, `正在优化图片「${item.name}」清晰度...`);
  const extension = lower.split('.').pop() || '';
  const imageTypes: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', bmp: 'image/bmp' };
  const mime = item.mime.startsWith('image/') ? item.mime : imageTypes[extension];
  if (!mime) throw new Error(`不支持「${item.name}」的文件格式，请选择图片、PDF、DOCX、TXT 或 MD。`);
  const rawUrl = arrayBufferToDataUrl(item.arrayBuffer, mime);
  const cleanUrl = await downscaleImageDataUrl(rawUrl, 1600);
  const ocrResult = await recognizeImagesDualChannel([cleanUrl], settings, onProgress, signal);
  return {
    sourceType: 'image',
    rawText: ocrResult.text,
    images: [cleanUrl],
    method: ocrResult.method,
  };
}

function isImageFileItem(item: { name: string; mime: string }): boolean {
  if (item.mime.startsWith('image/')) return true;
  const ext = item.name.toLowerCase().split('.').pop() || '';
  return ['png', 'jpg', 'jpeg', 'webp', 'bmp'].includes(ext);
}

export async function extractMaterialContent(
  input: UploadedSourceInput,
  settings: AppSettings,
  onProgress?: ProgressCallback,
  signal?: AbortSignal
): Promise<ExtractionOutput> {
  signal?.throwIfAborted();

  if (input.textContent !== undefined) {
    onProgress?.(40, '已读取粘贴的题目文本...');
    return {
      sourceType: 'text',
      rawText: input.textContent.trim(),
      images: [],
      method: '直接输入文本',
    };
  }

  // Batch multi-file extraction path
  if (input.files && input.files.length > 0) {
    if (input.files.length === 1) {
      return extractSingleFileItem(input.files[0], settings, onProgress, signal);
    }

    const imageItems: Array<{ idx: number; item: { name: string; mime: string; arrayBuffer: ArrayBuffer } }> = [];
    const docItems: Array<{ idx: number; item: { name: string; mime: string; arrayBuffer: ArrayBuffer } }> = [];
    input.files.forEach((f, idx) => {
      if (isImageFileItem(f)) imageItems.push({ idx, item: f });
      else docItems.push({ idx, item: f });
    });

    const textSegments: Array<{ idx: number; text: string }> = [];
    const allImages: string[] = [];
    const methods = new Set<string>();
    let detectedSourceType: ExtractionOutput['sourceType'] = imageItems.length === input.files.length ? 'image' : 'text';

    // Batch process all images in one dual-channel OCR pass
    if (imageItems.length > 0) {
      onProgress?.(16, `正在优化 ${imageItems.length} 张图片清晰度...`);
      const cleanUrls: string[] = [];
      for (const { item } of imageItems) {
        signal?.throwIfAborted();
        const ext = item.name.toLowerCase().split('.').pop() || '';
        const imageTypes: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', bmp: 'image/bmp' };
        const mime = item.mime.startsWith('image/') ? item.mime : imageTypes[ext] || 'image/png';
        const rawUrl = arrayBufferToDataUrl(item.arrayBuffer, mime);
        cleanUrls.push(await downscaleImageDataUrl(rawUrl, 1600));
      }
      allImages.push(...cleanUrls);
      const ocrResult = await recognizeImagesDualChannel(cleanUrls, settings, onProgress, signal);
      methods.add(ocrResult.method);
      if (ocrResult.text.trim()) {
        textSegments.push({
          idx: imageItems[0].idx,
          text: docItems.length > 0 ? `===== 图片资料（共 ${imageItems.length} 张）=====\n${ocrResult.text.trim()}` : ocrResult.text.trim(),
        });
      }
    }

    // Process documents in order
    for (let i = 0; i < docItems.length; i++) {
      const { idx, item } = docItems[i];
      const out = await extractSingleFileItem(
        item,
        settings,
        (pct, msg) => onProgress?.(Math.min(92, Math.round(35 + ((i + pct / 100) / Math.max(1, docItems.length)) * 55)), msg),
        signal
      );
      if (out.sourceType === 'pdf' || out.sourceType === 'docx') {
        detectedSourceType = out.sourceType;
      }
      if (out.images.length) allImages.push(...out.images);
      methods.add(out.method);
      if (out.rawText.trim()) {
        textSegments.push({
          idx,
          text: `===== 文件 ${idx + 1}：${item.name} =====\n${out.rawText.trim()}`,
        });
      }
    }

    textSegments.sort((a, b) => a.idx - b.idx);
    return {
      sourceType: detectedSourceType,
      rawText: textSegments.map((s) => s.text).join('\n\n').trim(),
      images: allImages,
      method: `多文件合并（共 ${input.files.length} 份） · ${Array.from(methods).join(' + ')}`,
    };
  }

  if (!input.arrayBuffer?.byteLength) {
    throw new Error('文件内容为空，请重新选择文件。');
  }
  return extractSingleFileItem(
    { name: input.name, mime: input.mime, arrayBuffer: input.arrayBuffer },
    settings,
    onProgress,
    signal
  );
}
