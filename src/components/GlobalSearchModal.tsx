import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, Brain, BrainCircuit, Compass, MessageCircle, Search, X } from './ShuQianIcons';
import { useBackLayer } from '../core/navigation/back-stack';
import { GlobalSearchKind, GlobalSearchResult, searchWorkspace } from '../core/search/global-search';
import { useStore } from '../core/store/store';

export interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
  onSelectResult: (item: GlobalSearchResult) => void;
}

const FILTER_TABS: Array<{ id: 'all' | GlobalSearchKind; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'chat', label: '对话' },
  { id: 'study', label: '书桌' },
  { id: 'explore', label: '自由探索' },
  { id: 'model', label: '思维模型' },
  { id: 'memory', label: '学习记忆' },
];

function kindIcon(kind: GlobalSearchKind) {
  switch (kind) {
    case 'chat':
      return <MessageCircle size={15} />;
    case 'study':
      return <BookOpen size={15} />;
    case 'explore':
      return <Compass size={15} />;
    case 'model':
      return <BrainCircuit size={15} />;
    case 'memory':
      return <Brain size={15} />;
  }
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  open,
  onClose,
  onSelectResult,
}) => {
  const { db } = useStore();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | GlobalSearchKind>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useBackLayer(open, onClose, 40);

  useEffect(() => {
    if (!open) return;
    setActiveIndex(0);
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 40);
    return () => window.clearTimeout(timer);
  }, [open]);

  const results = useMemo(() => {
    const all = searchWorkspace(db, query, 48);
    return filter === 'all' ? all.slice(0, 24) : all.filter((item) => item.kind === filter).slice(0, 24);
  }, [db, query, filter]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, filter]);

  if (!open || typeof document === 'undefined') return null;

  const choose = (item: GlobalSearchResult | undefined) => {
    if (!item) return;
    onSelectResult(item);
    onClose();
  };

  return createPortal(
    <div
      className="wl-modal-backdrop wl-search-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="全库快捷搜索"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="wl-modal wl-search-modal wl-card" onClick={(e) => e.stopPropagation()}>
        <div className="wl-search-head">
          <Search size={17} color="var(--accent)" />
          <input
            ref={inputRef}
            type="text"
            className="wl-search-input"
            placeholder="搜索对话、书桌题目、自由探索、思维模型或记忆…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => Math.min(Math.max(0, results.length - 1), i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && !e.nativeEvent.isComposing && results[activeIndex]) {
                e.preventDefault();
                choose(results[activeIndex]);
              }
            }}
          />
          {query && (
            <button
              type="button"
              className="wl-search-clear-btn"
              aria-label="清空搜索"
              onClick={() => setQuery('')}
            >
              清空
            </button>
          )}
          <button type="button" className="wl-win-btn" aria-label="关闭搜索" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="wl-search-tabs" role="tablist" aria-label="搜索范围">
          {FILTER_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={filter === t.id}
              className={`wl-seg-btn ${filter === t.id ? 'active' : ''}`}
              onClick={() => setFilter(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="wl-search-list" role="listbox" aria-label="搜索结果">
          {results.length === 0 ? (
            <div className="wl-search-empty">
              {query.trim() ? `没有找到与「${query.trim()}」相关的学习内容。` : '暂无学习记录，输入关键词或开启一次对话吧。'}
            </div>
          ) : (
            results.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={idx === activeIndex}
                className={`wl-search-item ${idx === activeIndex ? 'active' : ''}`}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => choose(item)}
              >
                <span className="wl-search-item-icon">{kindIcon(item.kind)}</span>
                <span className="wl-search-item-body">
                  <span className="wl-search-item-title">{item.title}</span>
                  <span className="wl-search-item-sub">{item.subtitle}</span>
                  {item.snippet && <span className="wl-search-item-snippet">{item.snippet}</span>}
                </span>
              </button>
            ))
          )}
        </div>

        <div className="wl-search-footer">
          <span>↑↓ 切换结果 · Enter 直达对应页面</span>
          <span>Esc 关闭</span>
        </div>
      </div>
    </div>,
    document.body
  );
};
