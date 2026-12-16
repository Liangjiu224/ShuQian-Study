import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowUpRight,
  Brain,
  BrainCircuit,
  Check,
  FileDown,
  FileText,
  X,
} from './ShuQianIcons';
import { MathInline, MathMarkdown } from './RichBlock';
import { sanitizeFileName } from '../core/export/markdown-export';
import { useBackLayer } from '../core/navigation/back-stack';
import {
  collectWeaknessBundle,
  exportWeaknessHandoutMarkdown,
  filterWeaknessBundle,
  printWeaknessHandout,
} from '../core/pedagogy/weakness';
import { triggerFileDownload } from '../core/store/backup';
import { useStore } from '../core/store/store';

export interface WeaknessBookModalProps {
  open: boolean;
  onClose: () => void;
  onOpenQuestion: (materialId: string, questionId: string) => void;
}

export const WeaknessBookModal: React.FC<WeaknessBookModalProps> = ({
  open,
  onClose,
  onOpenQuestion,
}) => {
  const { db } = useStore();
  const [subject, setSubject] = useState<string>('ALL');
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [exportNotice, setExportNotice] = useState('');

  useBackLayer(open, onClose, 42);

  const bundle = useMemo(() => collectWeaknessBundle(db), [db]);
  const filtered = useMemo(
    () => filterWeaknessBundle(bundle, { subject, urgentOnly }),
    [bundle, subject, urgentOnly]
  );

  if (!open || typeof document === 'undefined') return null;

  const handleExportMd = () => {
    const md = exportWeaknessHandoutMarkdown(bundle, { subject, urgentOnly });
    const titlePrefix = subject !== 'ALL' ? `${subject}-` : '';
    const filename = `${sanitizeFileName(`${titlePrefix}舒芊考前错题讲义`)}.md`;
    triggerFileDownload(filename, md, 'text/markdown;charset=utf-8');
    navigator.clipboard?.writeText(md).catch(() => {});
    setExportNotice(`已导出 ${filename}（同步复制到剪贴板）`);
    window.setTimeout(() => setExportNotice(''), 3000);
  };

  const handlePrintPdf = () => {
    const ok = printWeaknessHandout(bundle, { subject, urgentOnly });
    setExportNotice(ok ? '已调起 A4 打印 / 另存为 PDF 对话框' : '当前环境暂不支持直接打印，请使用导出 Markdown');
    window.setTimeout(() => setExportNotice(''), 3000);
  };

  return createPortal(
    <div
      className="wl-modal-backdrop"
      style={{ zIndex: 120 }}
      role="dialog"
      aria-modal="true"
      aria-label="错题与薄弱项讲义"
      onClick={onClose}
    >
      <div className="wl-modal wl-weakness-modal" onClick={(e) => e.stopPropagation()}>
        <div className="wl-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px 9px', flexWrap: 'wrap', minWidth: 0 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, whiteSpace: 'nowrap' }}>
              <AlertCircle size={18} color="var(--accent)" />
              <strong style={{ fontSize: 15.5 }}>错题与薄弱项讲义</strong>
            </div>
            <span className="wl-mono-badge">
              {filtered.items.length} 题 · {filtered.weakMemories.length} 易错记忆
            </span>
          </div>
          <button type="button" className="wl-win-btn" onClick={onClose} aria-label="关闭错题讲义">
            <X size={16} />
          </button>
        </div>

        <div className="wl-modal-body wl-weakness-body">
          {/* Filter + Export Bar */}
          <div className="wl-weakness-toolbar">
            <div className="wl-weakness-filters">
              <button
                type="button"
                className={`wl-check-pill ${subject === 'ALL' ? 'wl-btn-soft' : ''}`}
                style={{ padding: '4px 11px', fontSize: '0.8rem' }}
                onClick={() => setSubject('ALL')}
              >
                全部学科
              </button>
              {bundle.subjects.map((sub) => (
                <button
                  key={sub}
                  type="button"
                  className={`wl-check-pill ${subject === sub ? 'wl-btn-soft' : ''}`}
                  style={{ padding: '4px 11px', fontSize: '0.8rem' }}
                  onClick={() => setSubject(sub)}
                >
                  {sub}
                </button>
              ))}
              <label className="wl-weakness-toggle">
                <input
                  type="checkbox"
                  checked={urgentOnly}
                  onChange={(e) => setUrgentOnly(e.target.checked)}
                />
                <span>仅看模糊 / 易错</span>
              </label>
            </div>

            <div className="wl-weakness-exports">
              <button
                type="button"
                className="wl-btn wl-btn-soft wl-btn-sm"
                disabled={filtered.items.length === 0 && filtered.weakMemories.length === 0}
                onClick={handleExportMd}
              >
                <FileDown size={14} />
                <span>导出 Markdown</span>
              </button>
              <button
                type="button"
                className="wl-btn wl-btn-primary wl-btn-sm"
                disabled={filtered.items.length === 0 && filtered.weakMemories.length === 0}
                onClick={handlePrintPdf}
              >
                <FileText size={14} />
                <span>打印 / 导出 PDF</span>
              </button>
            </div>
          </div>

          {exportNotice && (
            <div className="wl-weakness-notice" role="status">
              <Check size={14} />
              <span>{exportNotice}</span>
            </div>
          )}

          {/* Weak Memories Strip */}
          {filtered.weakMemories.length > 0 && (
            <div className="wl-weakness-mem-box">
              <div className="wl-weakness-subhead">
                <Brain size={14} color="var(--accent)" />
                <strong>高频薄弱点与易错记忆（{filtered.weakMemories.length}）</strong>
              </div>
              <div className="wl-weakness-mem-list">
                {filtered.weakMemories.map((m) => (
                  <div key={m.id} className="wl-weakness-mem-item">
                    <span className="wl-tag accent" style={{ fontSize: 11 }}>{m.subject}</span>
                    <strong>{m.concept}</strong>
                    <span style={{ color: 'var(--ink-2)' }}>{m.detail}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Aggregated Questions List */}
          {filtered.items.length === 0 ? (
            <div className="wl-card" style={{ padding: '32px 20px', textAlign: 'center', color: 'var(--ink-2)' }}>
              当前筛选条件下没有待攻克的错题或薄弱项，书桌状态很清爽。
            </div>
          ) : (
            <div className="wl-weakness-list">
              {filtered.items.map((entry) => {
                const q = entry.question;
                return (
                  <article key={`${entry.materialId}_${q.id}`} className="wl-card wl-weakness-card">
                    <div className="wl-weakness-card-head">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span className="wl-tag accent">{entry.subject}</span>
                        <span className={`wl-tag ${entry.urgent ? 'warn' : ''}`}>{entry.reasonLabel}</span>
                        <strong style={{ fontSize: '0.95rem' }}>
                          {q.indexLabel} · {q.subjectTag || entry.materialTitle}
                        </strong>
                        <span style={{ fontSize: '0.78rem', color: 'var(--ink-3)' }}>
                          来自「{entry.materialTitle}」
                        </span>
                      </div>
                      <button
                        type="button"
                        className="wl-btn wl-btn-soft wl-btn-xs"
                        onClick={() => {
                          onClose();
                          onOpenQuestion(entry.materialId, q.id);
                        }}
                      >
                        <span>去伴学室攻克</span>
                        <ArrowUpRight size={13} />
                      </button>
                    </div>

                    <div className="wl-weakness-stem">
                      <MathMarkdown content={q.stem} />
                    </div>

                    {entry.fuzzyConcepts.length > 0 && (
                      <div className="wl-weakness-meta-row">
                        <span style={{ fontSize: '0.78rem', color: 'var(--ink-3)' }}>前置薄弱点：</span>
                        {entry.fuzzyConcepts.map((c) => (
                          <span key={c} className="wl-tag warn" style={{ fontSize: 11 }}>{c}</span>
                        ))}
                      </div>
                    )}

                    {entry.keyInsight && (
                      <div className="wl-weakness-insight">
                        <strong>破题思路：</strong>
                        <MathInline text={entry.keyInsight} />
                      </div>
                    )}

                    {entry.commonTraps.length > 0 && (
                      <div className="wl-weakness-traps">
                        <strong>易错提醒：</strong>
                        <span>{entry.commonTraps.join('；')}</span>
                      </div>
                    )}

                    {entry.linkedModels.length > 0 && (
                      <div className="wl-weakness-meta-row">
                        <BrainCircuit size={13} color="var(--ok)" />
                        <span style={{ fontSize: '0.78rem', color: 'var(--ink-3)' }}>关联思维模型：</span>
                        {entry.linkedModels.map((m) => (
                          <span key={m.id} className="wl-tag ok" style={{ fontSize: 11 }}>
                            {m.title}
                          </span>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
