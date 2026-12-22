import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Compass,
  Loader2,
  Network,
  Sparkles,
  X,
  Zap,
} from './ShuQianIcons';
import { MathInline } from './RichBlock';
import { useAnimatedPresence } from './useAnimatedPresence';
import { sanitizeTeachingSvg } from '../core/ai/svg-sanitizer';
import { createId } from '../core/ingest/queue';
import { useBackLayer } from '../core/navigation/back-stack';
import {
  ConceptFlashCard,
  generateConceptFlashCard,
  POPULAR_CONCEPT_TERMS,
} from '../core/pedagogy/concept-card';
import { createInitialReviewSchedule } from '../core/pedagogy/mastery';
import { useStore } from '../core/store/store';

export interface ConceptCardModalProps {
  open: boolean;
  initialTerm?: string;
  onClose: () => void;
  onOpenSettings?: () => void;
  onExpandToExplore?: (term: string, mode: 'roadmap' | 'concept') => void;
}

export const ConceptCardModal: React.FC<ConceptCardModalProps> = ({
  open,
  initialTerm = '',
  onClose,
  onOpenSettings,
  onExpandToExplore,
}) => {
  const { db, addMentalModel } = useStore();
  const [termInput, setTermInput] = useState(initialTerm);
  const [card, setCard] = useState<ConceptFlashCard | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [savedTerm, setSavedTerm] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useBackLayer(open, onClose, 44);

  const provider = db.settings.mainProvider;
  const ready =
    Boolean(provider.apiKey.trim()) ||
    provider.baseUrl.includes('127.0.0.1') ||
    provider.baseUrl.includes('localhost');

  const runGenerate = async (targetTerm: string) => {
    const clean = targetTerm.trim();
    if (!clean) return;
    setTermInput(clean);
    setError('');
    if (!ready) {
      setError('请先配置一个免费或商业 AI 接口，即可 15 秒生成新词速览卡。');
      return;
    }
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setSavedTerm(null);
    try {
      const next = await generateConceptFlashCard({
        provider,
        term: clean,
        language: db.settings.appearance.language,
        signal: ctrl.signal,
      });
      setCard(next);
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setError((err as Error)?.message || '生成概念卡失败，请重试。');
      }
    } finally {
      if (abortRef.current === ctrl) {
        abortRef.current = null;
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      return;
    }
    setError('');
    if (initialTerm.trim()) {
      setTermInput(initialTerm.trim());
      if (ready) {
        void runGenerate(initialTerm.trim());
      }
    } else {
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open, initialTerm]);

  const safeCardSvg = useMemo(
    () => (card?.svg ? sanitizeTeachingSvg(card.svg) : ''),
    [card?.svg]
  );

  const modalPresence = useAnimatedPresence(open, '--motion-modal-ms', 260);

  if (!modalPresence.mounted || typeof document === 'undefined') return null;

  const isSaved = Boolean(card && savedTerm === card.term);

  const handleSaveModel = () => {
    if (!card || isSaved) return;
    addMentalModel({
      id: createId('model'),
      title: card.term,
      subject: card.domain || '新知速览',
      summary: `${card.tagline}｜${card.threeLines.join(' ')}`.slice(0, 220),
      kind: 'draw',
      svg: card.svg,
      keyTakeaway: card.tagline,
      createdAt: Date.now(),
      reviewSchedule: createInitialReviewSchedule(),
    });
    setSavedTerm(card.term);
  };

  return createPortal(
    <div
      className="wl-modal-backdrop"
      data-motion-state={modalPresence.state}
      style={{ zIndex: 124 }}
      role="dialog"
      aria-modal="true"
      aria-label="新词 15 秒概念卡"
      onClick={onClose}
    >
      <div className="wl-modal wl-concept-card-modal" onClick={(e) => e.stopPropagation()}>
        <div className="wl-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Zap size={17} color="var(--accent)" />
            <strong style={{ fontSize: 15.5 }}>新词 15 秒概念卡</strong>
            <span className="wl-tag ok" style={{ fontSize: 11 }}>三句白话 · 结构图 · 前置铺垫</span>
          </div>
          <button type="button" className="wl-win-btn" onClick={onClose} aria-label="关闭概念卡">
            <X size={16} />
          </button>
        </div>

        <div className="wl-modal-body wl-concept-card-body">
          <form
            className="wl-concept-search-row"
            onSubmit={(e) => {
              e.preventDefault();
              void runGenerate(termInput);
            }}
          >
            <input
              ref={inputRef}
              className="wl-input"
              style={{ flex: 1, padding: '9px 13px', fontSize: '0.93rem' }}
              placeholder="输入陌生新词或术语（如：MCP、MoE、前景理论、RAG…）"
              value={termInput}
              onChange={(e) => setTermInput(e.target.value)}
            />
            <button
              type="submit"
              className="wl-btn wl-btn-primary wl-btn-sm"
              disabled={loading || !termInput.trim()}
            >
              {loading ? <Loader2 size={14} className="wl-pulse" /> : <Sparkles size={14} />}
              <span>{loading ? '生成中…' : '15 秒速览'}</span>
            </button>
          </form>

          <div className="wl-concept-quick-terms">
            <span style={{ fontSize: '0.76rem', color: 'var(--ink-3)' }}>好奇试试：</span>
            {POPULAR_CONCEPT_TERMS.map((t) => (
              <button
                key={t}
                type="button"
                className="wl-concept-chip"
                disabled={loading}
                onClick={() => void runGenerate(t)}
              >
                {t}
              </button>
            ))}
          </div>

          {error && (
            <div
              role="alert"
              className="wl-card"
              style={{
                padding: '10px 14px',
                background: 'var(--err-soft)',
                borderColor: 'var(--err-border)',
                color: 'var(--err)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
                fontSize: '0.86rem',
              }}
            >
              <span>{error}</span>
              {!ready && onOpenSettings && (
                <button
                  type="button"
                  className="wl-btn wl-btn-soft wl-btn-xs"
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                >
                  去 30 秒免费配置
                </button>
              )}
            </div>
          )}

          {loading && !card && (
            <div className="wl-card" style={{ padding: '28px 20px', textAlign: 'center', color: 'var(--ink-2)' }}>
              <Loader2 size={20} color="var(--accent)" className="wl-pulse" />
              <p style={{ margin: '10px 0 0', fontSize: '0.9rem' }}>
                正在用三句白话与一张结构图拆解「{termInput}」…
              </p>
            </div>
          )}

          {card && (
            <article className="wl-card wl-concept-result">
              <div className="wl-concept-result-head">
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <h3 style={{ margin: 0, fontSize: '1.18rem' }}>{card.term}</h3>
                    <span className="wl-tag accent">{card.domain}</span>
                  </div>
                  <p style={{ margin: '4px 0 0', fontSize: '0.88rem', color: 'var(--ink-2)' }}>
                    <MathInline text={card.tagline} />
                  </p>
                </div>
                <button
                  type="button"
                  className={`wl-btn wl-btn-xs ${isSaved ? 'wl-btn-ok is-saved-pop' : 'wl-btn-ghost'}`}
                  onClick={handleSaveModel}
                >
                  {isSaved ? <BookmarkCheck size={13} /> : <Bookmark size={13} />}
                  <span>{isSaved ? '已收入模型库' : '收藏到模型库'}</span>
                </button>
              </div>

              <div className="wl-concept-three-lines">
                {card.threeLines.map((line, idx) => (
                  <div key={idx} className="wl-concept-line-item">
                    <span className="wl-quickstart-num">0{idx + 1}</span>
                    <span>
                      <MathInline text={line} />
                    </span>
                  </div>
                ))}
              </div>

              {safeCardSvg && (
                <div
                  className="wl-svg-stage wl-concept-svg-box"
                  role="img"
                  aria-label={`${card.term} 结构图`}
                  dangerouslySetInnerHTML={{ __html: safeCardSvg }}
                />
              )}

              {card.prerequisites.length > 0 && (
                <div className="wl-concept-prereqs">
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--ink-3)' }}>
                    理解它只需先懂这 {card.prerequisites.length} 个前置概念（点一下继续速览）：
                  </div>
                  <div className="wl-concept-prereq-grid">
                    {card.prerequisites.map((p) => (
                      <button
                        key={p.name}
                        type="button"
                        className="wl-concept-prereq-btn"
                        disabled={loading}
                        onClick={() => void runGenerate(p.name)}
                      >
                        <strong>{p.name}</strong>
                        <span>{p.brief}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {onExpandToExplore && (
                <div className="wl-concept-actions">
                  <button
                    type="button"
                    className="wl-btn wl-btn-primary wl-btn-sm"
                    onClick={() => {
                      onClose();
                      onExpandToExplore(card.term, 'roadmap');
                    }}
                  >
                    <Network size={14} />
                    <span>展开为系统学习路线</span>
                    <ArrowRight size={13} />
                  </button>
                  <button
                    type="button"
                    className="wl-btn wl-btn-soft wl-btn-sm"
                    onClick={() => {
                      onClose();
                      onExpandToExplore(card.term, 'concept');
                    }}
                  >
                    <Compass size={14} />
                    <span>进入概念漫游深聊</span>
                  </button>
                </div>
              )}
            </article>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
