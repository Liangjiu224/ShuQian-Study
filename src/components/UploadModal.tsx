import React, { useEffect, useRef, useState } from 'react';
import { AutoGrowField } from './AutoGrowField';
import { QuestionCropModal } from './QuestionCropModal';
import { useAnimatedPresence } from './useAnimatedPresence';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Crop,
  FileImage,
  FileText,
  Plus,
  Sparkles,
  UploadCloud,
  X,
} from './ShuQianIcons';
import { UploadedSourceInput } from '../core/ingest/extractor';
import { useBackLayer } from '../core/navigation/back-stack';
import { useStore } from '../core/store/store';

interface UploadModalProps {
  open: boolean;
  onClose: () => void;
  onSubmitSource: (input: UploadedSourceInput) => void;
  onOpenExploreExample?: () => void;
}

interface StagedFile {
  name: string;
  size: number;
  mime: string;
  arrayBuffer: ArrayBuffer;
  originalBuffer?: ArrayBuffer;
  originalMime?: string;
  previewUrl?: string;
  cropped?: boolean;
}

const MAX_SINGLE_FILE_BYTES = 25 * 1024 * 1024;
const MAX_TOTAL_UPLOAD_BYTES = 60 * 1024 * 1024;

function isImageFile(name: string, mime: string): boolean {
  return mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(name);
}

const NOTE_CHIPS = [
  '这是试卷/练习题，请优先围绕原题逐题讲透',
  '我完全零基础，请先从底层概念与语法讲起',
  '这是我看不懂的代码/案例，想逐行弄懂并学会自己写出来',
  '我有一定基础，重点帮我梳理难点与易错陷阱',
];

const ACCEPTED_FILE_TYPES =
  'image/*,.pdf,.docx,.txt,.md,.java,.py,.js,.ts,.tsx,.jsx,.c,.cpp,.h,.cs,.go,.rs,.html,.css,.sql,.json';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const UploadModal: React.FC<UploadModalProps> = ({
  open,
  onClose,
  onSubmitSource,
  onOpenExploreExample,
}) => {
  const { db } = useStore();
  const [tab, setTab] = useState<'file' | 'paste'>('file');
  const [dragOver, setDragOver] = useState(false);
  const [stagedFiles, setStagedFiles] = useState<StagedFile[]>([]);
  const [croppingIdx, setCroppingIdx] = useState<number | null>(null);
  const [croppingSrc, setCroppingSrc] = useState<string | null>(null);
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [userNote, setUserNote] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const readVersion = useRef(0);
  const stagedFilesRef = useRef(stagedFiles);
  stagedFilesRef.current = stagedFiles;
  const croppingSrcRef = useRef(croppingSrc);
  croppingSrcRef.current = croppingSrc;
  const [fileError, setFileError] = useState('');

  const revokeUrls = (list: StagedFile[]) => {
    for (const f of list) {
      if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
    }
  };

  useEffect(() => {
    return () => {
      revokeUrls(stagedFilesRef.current);
      if (croppingSrcRef.current) URL.revokeObjectURL(croppingSrcRef.current);
    };
  }, []);

  const resetAndClose = () => {
    readVersion.current++;
    setFileError('');
    setCroppingIdx(null);
    if (croppingSrcRef.current) {
      URL.revokeObjectURL(croppingSrcRef.current);
      setCroppingSrc(null);
    }
    revokeUrls(stagedFilesRef.current);
    setStagedFiles([]);
    setPasteTitle('');
    setPasteText('');
    setUserNote('');
    onClose();
  };

  useBackLayer(open, resetAndClose, 40);
  const modalPresence = useAnimatedPresence(open, '--motion-modal-ms', 260);

  if (!modalPresence.mounted) return null;

  const hasVision =
    db.settings.visionProvider.enabled &&
    (db.settings.visionProvider.sameAsMain
      ? Boolean(db.settings.mainProvider.apiKey)
      : Boolean(db.settings.visionProvider.apiKey));

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const pickedRaw = Array.from(files).slice(0, 12);
    const prev = stagedFilesRef.current;
    let runningBytes = prev.reduce((sum, f) => sum + (f.size || 0), 0);
    const skippedOversize: string[] = [];
    const picked: File[] = [];
    for (const file of pickedRaw) {
      if (file.size > MAX_SINGLE_FILE_BYTES) {
        skippedOversize.push(`${file.name}（${formatBytes(file.size)}，单文件上限 25 MB）`);
        continue;
      }
      if (runningBytes + file.size > MAX_TOTAL_UPLOAD_BYTES) {
        skippedOversize.push(`${file.name}（超出单次总体积上限 60 MB）`);
        continue;
      }
      runningBytes += file.size;
      picked.push(file);
    }

    if (picked.length === 0) {
      if (skippedOversize.length > 0) {
        setFileError(`以下文件超过体积限制已跳过：${skippedOversize.join('、')}`);
      }
      return;
    }

    const version = ++readVersion.current;
    setFileError(
      skippedOversize.length > 0
        ? `部分超大文件已跳过：${skippedOversize.join('、')}`
        : ''
    );
    try {
      const loaded = await Promise.all(
        picked.map(async (file) => {
          const buf = await file.arrayBuffer();
          const mime = file.type || '';
          const previewUrl = isImageFile(file.name, mime)
            ? URL.createObjectURL(new Blob([buf], { type: mime || 'image/jpeg' }))
            : undefined;
          return {
            name: file.name,
            size: file.size,
            mime,
            arrayBuffer: buf,
            originalBuffer: previewUrl ? buf : undefined,
            originalMime: previewUrl ? mime || 'image/jpeg' : undefined,
            previewUrl,
          };
        })
      );
      if (version !== readVersion.current) {
        revokeUrls(loaded);
        return;
      }
      const current = stagedFilesRef.current;
      const seen = new Set(current.map((f) => `${f.name}::${f.size}`));
      const accepted: StagedFile[] = [];
      for (const item of loaded) {
        const sig = `${item.name}::${item.size}`;
        if (!seen.has(sig) && current.length + accepted.length < 12) {
          seen.add(sig);
          accepted.push(item);
        } else if (item.previewUrl) {
          URL.revokeObjectURL(item.previewUrl);
        }
      }
      if (accepted.length > 0) {
        setStagedFiles((cur) => [...cur, ...accepted].slice(0, 12));
      }
    } catch {
      if (version === readVersion.current) setFileError('读取文件失败，请确认文件仍可访问后重试。');
    }
  };

  const moveStagedFile = (idx: number, delta: -1 | 1) => {
    setStagedFiles((prev) => {
      const nextIdx = idx + delta;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  const removeStagedFile = (idx: number) => {
    const target = stagedFilesRef.current[idx];
    if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
    setStagedFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  const openCropForFile = (idx: number) => {
    const f = stagedFiles[idx];
    if (!f || !isImageFile(f.name, f.mime)) return;
    if (croppingSrc) URL.revokeObjectURL(croppingSrc);
    const srcBuf = f.originalBuffer || f.arrayBuffer;
    const srcMime = f.originalMime || f.mime || 'image/jpeg';
    setCroppingSrc(URL.createObjectURL(new Blob([srcBuf], { type: srcMime })));
    setCroppingIdx(idx);
  };

  const canSubmit = tab === 'file' ? stagedFiles.length > 0 : Boolean(pasteText.trim());

  const handleSubmit = () => {
    const trimmedNote = userNote.trim() || undefined;
    if (tab === 'file') {
      if (stagedFiles.length === 0) return;
      if (stagedFiles.length === 1) {
        const only = stagedFiles[0];
        onSubmitSource({
          name: only.name,
          mime: only.mime,
          arrayBuffer: only.arrayBuffer,
          files: [{ name: only.name, mime: only.mime, arrayBuffer: only.arrayBuffer }],
          userNote: trimmedNote,
        });
      } else {
        const firstBase = stagedFiles[0].name.replace(/\.[^.]+$/, '') || stagedFiles[0].name;
        onSubmitSource({
          name: `${firstBase} 等 ${stagedFiles.length} 份资料`,
          mime: stagedFiles[0].mime,
          files: stagedFiles.map(({ name, mime, arrayBuffer }) => ({ name, mime, arrayBuffer })),
          userNote: trimmedNote,
        });
      }
      resetAndClose();
      return;
    }
    if (!pasteText.trim()) return;
    onSubmitSource({
      name: (pasteTitle.trim() || '粘贴学习资料') + '.txt',
      mime: 'text/plain',
      textContent: pasteText.trim(),
      userNote: trimmedNote,
    });
    resetAndClose();
  };

  return (
    <div
      className="wl-modal-backdrop"
      data-motion-state={modalPresence.state}
      onClick={resetAndClose}
    >
      <div className="wl-modal" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()}>
        <div className="wl-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <UploadCloud size={20} color="var(--accent)" />
            <strong style={{ fontSize: 16.5 }}>收录新学习资料</strong>
          </div>
          <button className="wl-win-btn" onClick={resetAndClose}>
            <X size={16} />
          </button>
        </div>

        <div className="wl-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div className="wl-nav-pills">
              <button
                type="button"
                className={`wl-nav-pill ${tab === 'file' ? 'active' : ''}`}
                onClick={() => setTab('file')}
              >
                <FileImage size={14} />
                <span>上传文件 / 试卷照片</span>
              </button>
              <button
                type="button"
                className={`wl-nav-pill ${tab === 'paste' ? 'active' : ''}`}
                onClick={() => {
                  readVersion.current++;
                  setTab('paste');
                }}
              >
                <FileText size={14} />
                <span>粘贴题目 / 代码文本</span>
              </button>
            </div>

            {onOpenExploreExample && (
              <button
                type="button"
                className="wl-btn wl-btn-ghost wl-btn-xs"
                onClick={() => {
                  resetAndClose();
                  onOpenExploreExample();
                }}
                title="想拿一段代码或案例系统学一门技能？在自由探索里以实例开课更顺手"
              >
                <Compass size={13} />
                <span>以实例系统学新技能 →</span>
              </button>
            )}
          </div>

          {fileError && (
            <div role="alert" style={{ color: 'var(--err)', fontSize: 13.5, fontWeight: 600 }}>
              {fileError}
            </div>
          )}

          {tab === 'file' ? (
            <>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  void handleFiles(e.dataTransfer.files);
                }}
                onClick={() => fileInputRef.current?.click()}
                style={{
                  border: `2px dashed ${dragOver || stagedFiles.length > 0 ? 'var(--accent)' : 'var(--rule)'}`,
                  background: dragOver || stagedFiles.length > 0 ? 'var(--accent-soft)' : 'var(--card-bg-sub)',
                  borderRadius: 16,
                  padding: stagedFiles.length > 0 ? '16px 18px' : '28px 22px',
                  textAlign: 'center',
                  cursor: 'pointer',
                  transition: 'all 0.18s ease',
                }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept={ACCEPTED_FILE_TYPES}
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    void handleFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
                {stagedFiles.length > 0 ? (
                  <div
                    style={{ display: 'flex', flexDirection: 'column', gap: 10, textAlign: 'left' }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <CheckCircle2 size={18} color="var(--ok)" />
                        <strong style={{ fontSize: 14 }}>已选 {stagedFiles.length} 份文件/图片（按顺序合并识题）</strong>
                      </div>
                      <button
                        type="button"
                        className="wl-btn wl-btn-soft wl-btn-xs"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <Plus size={12} />
                        <span>继续添加</span>
                      </button>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 168, overflowY: 'auto' }}>
                      {stagedFiles.map((f, idx) => {
                        const imgFile = isImageFile(f.name, f.mime);
                        return (
                        <div
                          key={`${f.name}_${f.size}_${idx}`}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            padding: '6px 10px',
                            borderRadius: 10,
                            background: 'var(--card-bg)',
                            border: '1px solid var(--rule-soft)',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                            {f.previewUrl ? (
                              <img
                                src={f.previewUrl}
                                alt={f.name}
                                style={{ width: 28, height: 28, borderRadius: 6, objectFit: 'cover', flexShrink: 0, border: '1px solid var(--rule-soft)' }}
                              />
                            ) : (
                              <span className="wl-tag" style={{ fontSize: 11, flexShrink: 0 }}>{idx + 1}</span>
                            )}
                            <span style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {f.name}
                            </span>
                            {f.cropped && (
                              <span className="wl-tag ok" style={{ fontSize: 10.5, padding: '1px 6px', flexShrink: 0 }}>
                                已框选单题
                              </span>
                            )}
                            <span style={{ fontSize: 11.5, color: 'var(--ink-3)', flexShrink: 0 }}>
                              {formatBytes(f.size)}
                            </span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                            {imgFile && (
                              <button
                                type="button"
                                className="wl-btn wl-btn-soft wl-btn-xs"
                                onClick={() => openCropForFile(idx)}
                                title="手动框选整页试卷中的局部单题"
                              >
                                <Crop size={12} />
                                <span>{f.cropped ? '重选区域' : '框选单题'}</span>
                              </button>
                            )}
                            {stagedFiles.length > 1 && (
                              <>
                                <button
                                  type="button"
                                  className="wl-win-btn"
                                  disabled={idx === 0}
                                  onClick={() => moveStagedFile(idx, -1)}
                                  title="上移顺序"
                                >
                                  <ChevronUp size={13} />
                                </button>
                                <button
                                  type="button"
                                  className="wl-win-btn"
                                  disabled={idx === stagedFiles.length - 1}
                                  onClick={() => moveStagedFile(idx, 1)}
                                  title="下移顺序"
                                >
                                  <ChevronDown size={13} />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              className="wl-win-btn"
                              onClick={() => removeStagedFile(idx)}
                              title="移除该文件"
                            >
                              <X size={13} />
                            </button>
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <>
                    <div
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: 15,
                        background: 'var(--accent-soft)',
                        color: 'var(--accent)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginBottom: 10,
                      }}
                    >
                      <UploadCloud size={24} />
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 5 }}>
                      把多张试卷照片、PDF、Word 或代码文件拖到这里，或点击选择（支持多选）
                    </div>
                    <div style={{ fontSize: 12.8, color: 'var(--ink-2)' }}>
                      支持同时选中多份 <strong>PNG / JPG / WebP</strong>、<strong>PDF</strong>、<strong>Word (.docx)</strong>、<strong>TXT / MD / 代码源文件</strong>
                    </div>
                  </>
                )}
              </div>

              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: 12,
                  background: 'var(--card-bg-sub)',
                  border: '1px solid var(--rule-soft)',
                  fontSize: 12.6,
                  color: 'var(--ink-2)',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                }}
              >
                <Sparkles size={14} color="var(--accent)" style={{ marginTop: 2, flexShrink: 0 }} />
                <div>
                  图片识题通道：
                  <strong style={{ color: 'var(--ink)' }}>
                    {db.settings.ocrMode === 'local-ocr-only'
                      ? '本地免费离线 OCR（无需视觉 API）'
                      : hasVision
                        ? '多模态视觉大模型优先 + 本地离线 OCR 兜底'
                        : '本地免费离线 OCR（未配置视觉 API 时自动接管）'}
                  </strong>
                  <div style={{ marginTop: 3, fontSize: 11.8, color: 'var(--ink-3)' }}>
                    拍整页试卷时，可对图片点「框选单题」只裁出要问的那一题，更省额度且准确率更高。
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input
                className="wl-input"
                placeholder="给这份资料起个名字（如：高数极限练习 / Java 零钱兑换代码）"
                value={pasteTitle}
                onChange={(e) => setPasteTitle(e.target.value)}
              />
              <AutoGrowField
                isCode
                minRows={5}
                modalTitle="编辑粘贴的题目/代码/笔记"
                placeholder="在这里粘贴试卷练习题、看不懂的课堂笔记或完整代码片段（支持 LaTeX 公式与多行代码）..."
                value={pasteText}
                onChange={setPasteText}
              />
            </div>
          )}

          {/* User Situation & Teaching Goal Note (Shared for File & Paste) */}
          <div
            style={{
              padding: '13px 15px',
              borderRadius: 14,
              background: 'var(--card-bg-sub)',
              border: '1.5px solid var(--rule-crisp)',
              display: 'flex',
              flexDirection: 'column',
              gap: 9,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 13.8 }}>你的情况与学习需求备注（选填）</strong>
              <span style={{ fontSize: 12, color: 'var(--ink-2)' }}>
                有试卷题优先围绕解题；有代码/案例则按备注规划由浅入深学法
              </span>
            </div>
            <AutoGrowField
              minRows={2}
              modalTitle="编辑学习需求备注"
              placeholder="例如：这是段 Java 代码我完全零基础看不懂，想从基础语法学起并最终能自己写出来；或：这是期末真题，帮我重点拆解大题思路..."
              value={userNote}
              onChange={setUserNote}
            />
            <div className="wl-note-chip-row">
              {NOTE_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  className="wl-note-chip"
                  onClick={() => setUserNote((prev) => (prev.trim() ? `${prev.trim()}；${chip}` : chip))}
                >
                  + {chip}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="wl-btn wl-btn-ghost" onClick={resetAndClose}>
              取消
            </button>
            <button
              type="button"
              className="wl-btn wl-btn-primary"
              disabled={!canSubmit}
              onClick={handleSubmit}
            >
              <Sparkles size={15} />
              <span>收录并开始后台解析</span>
            </button>
          </div>
        </div>
      </div>

      <QuestionCropModal
        open={croppingIdx !== null && Boolean(croppingSrc)}
        imageSrc={croppingSrc}
        fileName={croppingIdx !== null ? stagedFiles[croppingIdx]?.name || '试卷照片' : ''}
        onCancel={() => {
          setCroppingIdx(null);
          if (croppingSrc) {
            URL.revokeObjectURL(croppingSrc);
            setCroppingSrc(null);
          }
        }}
        onConfirm={({ arrayBuffer, mime, size }) => {
          const targetIdx = croppingIdx;
          if (targetIdx !== null) {
            const oldItem = stagedFilesRef.current[targetIdx];
            if (oldItem?.previewUrl) URL.revokeObjectURL(oldItem.previewUrl);
            const nextPreview = URL.createObjectURL(new Blob([arrayBuffer], { type: mime }));
            setStagedFiles((prev) =>
              prev.map((item, i) =>
                i === targetIdx
                  ? {
                      ...item,
                      arrayBuffer,
                      mime,
                      size,
                      previewUrl: nextPreview,
                      cropped: true,
                    }
                  : item
              )
            );
          }
          setCroppingIdx(null);
          if (croppingSrcRef.current) {
            URL.revokeObjectURL(croppingSrcRef.current);
            setCroppingSrc(null);
          }
        }}
      />
    </div>
  );
};
