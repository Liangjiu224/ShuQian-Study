import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  Brain,
  Check,
  Compass,
  FileCode2,
  FileDown,
  FileImage,
  FileText,
  Globe,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Network,
  PanelLeft,
  Paperclip,
  Pencil,
  Pin,
  Plus,
  Sparkles,
  Trash2,
  X,
} from '../components/ShuQianIcons';
import { ApiQuickStartCard } from '../components/ApiQuickStartCard';
import { AutoGrowComposer } from '../components/AutoGrowComposer';
import { MemoryRecallPill } from '../components/MemoryRecallPill';
import { MathMarkdown } from '../components/RichBlock';
import { TurnActionBar } from '../components/TurnActionBar';
import { AnimatedPresenceState, useAnimatedPresence } from '../components/useAnimatedPresence';
import { streamChatCompletion } from '../core/ai/client';
import { exportChatToMarkdown, sanitizeFileName } from '../core/export/markdown-export';
import { extractMaterialContent } from '../core/ingest/extractor';
import { createId } from '../core/ingest/queue';
import { fetchWebArticle } from '../core/ingest/url-reader';
import { useBackLayer } from '../core/navigation/back-stack';
import { buildMemoryContextWithRecall } from '../core/pedagogy/memory';
import { buildQuickChatPrompt, splitQuickChatFollowUps } from '../core/pedagogy/prompts';
import { sortTasksByPinnedAndRecent } from '../core/pedagogy/scroll-policy';
import { triggerFileDownload } from '../core/store/backup';
import { useStore } from '../core/store/store';
import type {
  ExplorationMode,
  ExplorationTopic,
  QuickChatAttachment,
  QuickChatMessage,
  QuickChatSession,
} from '../core/types';

export interface ChatPageProps {
  initialChatId?: string | null;
  onConsumedInitialChatId?: () => void;
  onOpenSettings: () => void;
  onOpenExplore: (topicId: string, mode?: ExplorationMode) => void;
}

const ACCEPTED_CHAT_FILES =
  'image/*,.pdf,.docx,.txt,.md,.markdown,.java,.py,.js,.mjs,.cjs,.ts,.tsx,.jsx,.c,.cpp,.cc,.h,.hpp,.cs,.go,.rs,.html,.htm,.css,.scss,.sql,.json,.xml,.yaml,.yml';

function formatByteLabel(bytes: number): string {
  if (!bytes || bytes < 1024) return `${Math.max(1, bytes)} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatTextLenLabel(sourceType: 'pdf' | 'docx' | 'text', text: string): string {
  const len = (text || '').trim().length;
  const countLabel = len >= 1000 ? `${(len / 1000).toFixed(1)}k 字` : `${len} 字`;
  if (sourceType === 'pdf') return `PDF · ${countLabel}`;
  if (sourceType === 'docx') return `DOCX · ${countLabel}`;
  return `文本 · ${countLabel}`;
}

const MAX_CHAT_FILE_BYTES = 20 * 1024 * 1024;
const MAX_CHAT_IMAGES_PER_MSG = 6;

function isImageUploadFile(file: File): boolean {
  if (file.type.startsWith('image/')) return true;
  const ext = file.name.toLowerCase().split('.').pop() || '';
  return ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'].includes(ext);
}

const STARTER_PROMPTS = [
  { label: '概念白话拆解', text: '我想用通俗例子搞懂这个概念：' },
  { label: '文档要点梳理', text: '我刚传了一份资料，请帮我提炼核心框架并讲清关键难点' },
  { label: '对比与思路梳理', text: '我最近遇到两个容易混的概念，想请你对比讲清它们的区别：' },
];

async function compressChatImage(file: Blob): Promise<string> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.readAsDataURL(file);
  });
  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxSide = 1280;
      const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawUrl);
        return;
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', 0.84));
    };
    img.onerror = () => resolve(rawUrl);
    img.src = rawUrl;
  });
}

function summarizeChatTitle(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '新对话';
  return clean.length > 20 ? `${clean.slice(0, 20)}…` : clean;
}

export const ChatPage: React.FC<ChatPageProps> = ({
  initialChatId,
  onConsumedInitialChatId,
  onOpenSettings,
  onOpenExplore,
}) => {
  const { db, addChat, updateChat, deleteChat, togglePinChat, addExploration } = useStore();
  const chats = useMemo(() => sortTasksByPinnedAndRecent(db.chats || []), [db.chats]);
  const chatsListRef = useRef(db.chats || []);
  chatsListRef.current = db.chats || [];

  const [activeChatId, setActiveChatId] = useState<string | null>(() => {
    if (initialChatId && (db.chats || []).some((c) => c.id === initialChatId)) return initialChatId;
    return sortTasksByPinnedAndRecent(db.chats || [])[0]?.id ?? null;
  });
  const lastConsumedInitialIdRef = useRef<string | null>(initialChatId ?? null);

  useLayoutEffect(() => {
    if (!initialChatId) {
      lastConsumedInitialIdRef.current = null;
      return;
    }
    if (initialChatId !== lastConsumedInitialIdRef.current && (db.chats || []).some((c) => c.id === initialChatId)) {
      lastConsumedInitialIdRef.current = initialChatId;
      setActiveChatId(initialChatId);
      onConsumedInitialChatId?.();
    }
  }, [initialChatId, db.chats, onConsumedInitialChatId]);

  const activeChat: QuickChatSession | undefined = useMemo(
    () => (db.chats || []).find((c) => c.id === activeChatId),
    [db.chats, activeChatId]
  );

  const [draft, setDraft] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<QuickChatAttachment[]>([]);
  const [attachingStatus, setAttachingStatus] = useState('');
  const [urlBarOpen, setUrlBarOpen] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [fetchingUrl, setFetchingUrl] = useState(false);
  const [dismissedFollowUpMsgId, setDismissedFollowUpMsgId] = useState<string | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(() =>
    typeof window === 'undefined' ? true : window.innerWidth > 1080
  );
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [convertMenuOpen, setConvertMenuOpen] = useState(false);
  const [editingChatId, setEditingChatId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [exportNotice, setExportNotice] = useState('');
  const [useMemoryDraft, setUseMemoryDraft] = useState(true);
  const [scrollNav, setScrollNav] = useState({ top: false, bottom: false });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const stickBottomRef = useRef(true);
  const hasMessagesRef = useRef(false);
  hasMessagesRef.current = Boolean(activeChat && activeChat.messages.length > 0);
  const sendingLockRef = useRef(false);
  const chatEpochRef = useRef(0);
  const attachTasksRef = useRef(0);

  useBackLayer(convertMenuOpen, () => setConvertMenuOpen(false), 32);
  useBackLayer(mobileMoreOpen, () => setMobileMoreOpen(false), 30);
  useBackLayer(mobileSidebarOpen, () => setMobileSidebarOpen(false), 22);
  const mobileSidebarPresence = useAnimatedPresence(mobileSidebarOpen, '--motion-sheet-ms', 320);
  const desktopSidebarPresence = useAnimatedPresence(desktopSidebarOpen, '--motion-sheet-ms', 320);
  const mobileMorePresence = useAnimatedPresence(mobileMoreOpen, '--motion-popover-ms', 200);
  const convertMenuPresence = useAnimatedPresence(convertMenuOpen, '--motion-popover-ms', 200);

  useEffect(() => () => abortRef.current?.abort(), []);

  const provider = db.settings.mainProvider;
  const ready =
    Boolean(provider.apiKey.trim()) ||
    provider.baseUrl.includes('127.0.0.1') ||
    provider.baseUrl.includes('localhost');

  const syncScrollNav = () => {
    const el = scrollRef.current;
    if (!el) return;
    const top = el.scrollTop > 180;
    const bottom = el.scrollHeight - el.clientHeight - el.scrollTop > 180;
    setScrollNav((prev) => (prev.top === top && prev.bottom === bottom ? prev : { top, bottom }));
  };

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (!activeChat || activeChat.messages.length === 0) {
      el.scrollTop = 0;
    } else if (stickBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
    syncScrollNav();
  }, [
    activeChat?.id,
    activeChat?.messages.length,
    activeChat?.messages[activeChat.messages.length - 1]?.content,
    activeChat?.messages[activeChat.messages.length - 1]?.followUps?.length,
    streaming,
  ]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (hasMessagesRef.current && stickBottomRef.current) {
        el.scrollTop = el.scrollHeight;
      }
      syncScrollNav();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const effectiveUseMemory = activeChat ? activeChat.useMemory !== false : useMemoryDraft;

  const handleToggleMemory = () => {
    if (activeChat) {
      updateChat(activeChat.id, (curr) => ({ ...curr, useMemory: curr.useMemory === false }));
    } else {
      setUseMemoryDraft((v) => !v);
    }
  };

  const handleNewChat = () => {
    if (streaming || sendingLockRef.current) return;
    chatEpochRef.current += 1;
    setActiveChatId(null);
    setDraft('');
    setPendingAttachments([]);
    setAttachingStatus('');
    setDismissedFollowUpMsgId(null);
    setErrorMsg('');
    setMobileSidebarOpen(false);
  };

  const streamAssistantForSession = async (
    chatId: string,
    historyMessages: QuickChatMessage[],
    assistantMsgId: string,
    useMemoryFlag: boolean
  ) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setStreaming(true);
    setErrorMsg('');
    setDismissedFollowUpMsgId(null);
    stickBottomRef.current = true;

    const latestUserText =
      [...historyMessages].reverse().find((m) => m.role === 'user')?.content || '';
    const { context: memoryContext, recall: memoryRecall } =
      useMemoryFlag && db.settings.memory?.enabled !== false
        ? buildMemoryContextWithRecall(db.learnerMemories, latestUserText)
        : { context: '', recall: undefined };

    if (memoryRecall) {
      updateChat(chatId, (curr) => ({
        ...curr,
        messages: curr.messages.map((m) =>
          m.id === assistantMsgId ? { ...m, memoryRecall } : m
        ),
      }));
    }

    const promptMessages = buildQuickChatPrompt({
      messages: historyMessages,
      profile: db.settings.studentProfile,
      memoryContext,
      useMemory: useMemoryFlag,
      language: db.settings.appearance.language,
    });

    try {
      const fullText = await streamChatCompletion({
        provider,
        messages: promptMessages,
        signal: ctrl.signal,
        plainMarkdown: true,
        onDelta: (acc) => {
          if (ctrl.signal.aborted || abortRef.current !== ctrl) return;
          const { displayMarkdown } = splitQuickChatFollowUps(acc);
          updateChat(chatId, (curr) => ({
            ...curr,
            updatedAt: Date.now(),
            messages: curr.messages.map((m) =>
              m.id === assistantMsgId ? { ...m, content: displayMarkdown, streaming: true, error: undefined } : m
            ),
          }));
        },
      });
      if (ctrl.signal.aborted || abortRef.current !== ctrl) return;
      const { displayMarkdown, followUps } = splitQuickChatFollowUps(fullText);
      updateChat(chatId, (curr) => ({
        ...curr,
        updatedAt: Date.now(),
        messages: curr.messages.map((m) =>
          m.id === assistantMsgId
            ? {
                ...m,
                content: displayMarkdown,
                followUps: followUps.length ? followUps : undefined,
                streaming: false,
                error: undefined,
              }
            : m
        ),
      }));
    } catch (err) {
      const isAbort = (err as Error)?.name === 'AbortError' || ctrl.signal.aborted;
      const msg = isAbort ? '' : (err as Error)?.message || '这次没有收到回复，请重试。';
      if (msg && abortRef.current === ctrl) setErrorMsg(msg);
      updateChat(chatId, (curr) => ({
        ...curr,
        messages: curr.messages.map((m) =>
          m.id === assistantMsgId
            ? {
                ...m,
                streaming: false,
                error: isAbort ? undefined : msg || '请求已中断',
              }
            : m
        ),
      }));
    } finally {
      if (abortRef.current === ctrl) {
        abortRef.current = null;
        setStreaming(false);
      }
    }
  };

  const handleSend = async (overrideText?: string) => {
    const cleanText = (overrideText !== undefined ? overrideText : draft).trim();
    const attachList = overrideText !== undefined ? [] : pendingAttachments;
    if ((!cleanText && attachList.length === 0) || streaming || sendingLockRef.current || !ready || attachTasksRef.current > 0 || attachingStatus) {
      return;
    }

    sendingLockRef.current = true;
    try {
      const now = Date.now();
      const standaloneImgs = attachList
        .filter((a) => a.kind === 'image')
        .flatMap((a) => a.images || [])
        .slice(0, MAX_CHAT_IMAGES_PER_MSG);

      const userMsg: QuickChatMessage = {
        id: createId('qm_u'),
        role: 'user',
        content: cleanText || '请帮我分析附带的文档 / 图片内容。',
        images: standaloneImgs.length > 0 ? standaloneImgs : undefined,
        attachments: attachList.length > 0 ? attachList : undefined,
        createdAt: now,
      };
      const assistantMsg: QuickChatMessage = {
        id: createId('qm_a'),
        role: 'assistant',
        content: '',
        createdAt: now + 1,
        streaming: true,
      };

      if (overrideText === undefined) {
        setDraft('');
        setPendingAttachments([]);
      }

      if (!activeChat) {
        chatEpochRef.current += 1;
        const newChatId = createId('chat');
        const newSession: QuickChatSession = {
          id: newChatId,
          title: summarizeChatTitle(userMsg.attachments?.[0]?.name || userMsg.content),
          messages: [userMsg, assistantMsg],
          useMemory: useMemoryDraft,
          createdAt: now,
          updatedAt: now,
        };
        addChat(newSession);
        setActiveChatId(newChatId);
        await streamAssistantForSession(newChatId, [userMsg], assistantMsg.id, useMemoryDraft);
      } else {
        const latestSession = chatsListRef.current.find((c) => c.id === activeChat.id) || activeChat;
        const nextHistory = [...latestSession.messages, userMsg];
        updateChat(activeChat.id, (curr) => ({
          ...curr,
          title:
            curr.messages.length === 0 || curr.title === '新对话'
              ? summarizeChatTitle(userMsg.attachments?.[0]?.name || userMsg.content)
              : curr.title,
          updatedAt: now,
          messages: [...curr.messages, userMsg, assistantMsg],
        }));
        await streamAssistantForSession(activeChat.id, nextHistory, assistantMsg.id, effectiveUseMemory);
      }
    } finally {
      sendingLockRef.current = false;
    }
  };

  const handleRegenerate = async (msgIdx: number, rephrase = false) => {
    if (!activeChat || streaming || sendingLockRef.current || !ready) return;
    sendingLockRef.current = true;
    try {
      const latestSession = chatsListRef.current.find((c) => c.id === activeChat.id) || activeChat;
      const prefix = latestSession.messages.slice(0, msgIdx);
      const prevUser = [...prefix].reverse().find((m) => m.role === 'user');
      if (!prevUser) return;

      const effectiveHistory: QuickChatMessage[] = rephrase
        ? [
            ...prefix,
            {
              id: createId('qm_u'),
              role: 'user',
              content: '刚刚那点我还想听更通俗的版本：请换一个更接地气的生活比喻，帮我重新讲一遍。',
              createdAt: Date.now(),
            },
          ]
        : prefix;

      const newAiId = createId('qm_a');
      const newAiMsg: QuickChatMessage = {
        id: newAiId,
        role: 'assistant',
        content: '',
        createdAt: Date.now(),
        streaming: true,
      };

      updateChat(activeChat.id, (curr) => ({
        ...curr,
        updatedAt: Date.now(),
        messages: [...(rephrase ? effectiveHistory : curr.messages.slice(0, msgIdx)), newAiMsg],
      }));

      await streamAssistantForSession(activeChat.id, effectiveHistory, newAiId, effectiveUseMemory);
    } finally {
      sendingLockRef.current = false;
    }
  };

  const handleEditUserMessage = (msgIdx: number) => {
    if (!activeChat || streaming) return;
    const target = activeChat.messages[msgIdx];
    if (!target || target.role !== 'user') return;
    setDraft(target.content);
    if (target.attachments && target.attachments.length > 0) {
      setPendingAttachments([...target.attachments]);
    } else if (target.images && target.images.length > 0) {
      setPendingAttachments(
        target.images.map((url, idx) => ({
          id: createId('att'),
          name: `附图 ${idx + 1}.jpg`,
          kind: 'image' as const,
          metaLabel: 'IMG',
          images: [url],
        }))
      );
    } else {
      setPendingAttachments([]);
    }
    updateChat(activeChat.id, (curr) => ({
      ...curr,
      updatedAt: Date.now(),
      messages: curr.messages.slice(0, msgIdx),
    }));
  };

  const handleAttachUrl = async () => {
    const raw = urlInput.trim();
    if (!raw || fetchingUrl || pendingAttachments.length >= 6) return;
    const startEpoch = chatEpochRef.current;
    setErrorMsg('');
    setFetchingUrl(true);
    attachTasksRef.current += 1;
    setAttachingStatus('正在抓取网页文章正文…');
    try {
      const article = await fetchWebArticle(raw);
      if (chatEpochRef.current !== startEpoch) return;
      const kbLabel = article.charCount >= 1000 ? `${(article.charCount / 1000).toFixed(1)}k 字` : `${article.charCount} 字`;
      setPendingAttachments((prev) => [
        ...prev.slice(0, 5),
        {
          id: createId('att'),
          name: article.title,
          kind: 'text',
          metaLabel: `WEB · ${kbLabel}`,
          extractedText: `【网页来源：${article.url}】\n\n${article.text}`,
        },
      ]);
      setUrlInput('');
      setUrlBarOpen(false);
    } catch (err) {
      if (chatEpochRef.current === startEpoch) {
        setErrorMsg((err as Error)?.message || '抓取网页失败，请确认链接可访问或直接粘贴文本。');
      }
    } finally {
      attachTasksRef.current = Math.max(0, attachTasksRef.current - 1);
      setFetchingUrl(false);
      if (attachTasksRef.current === 0) setAttachingStatus('');
    }
  };

  const handleAttachFiles = async (files: FileList | File[] | null) => {
    if (!files || streaming) return;
    const startEpoch = chatEpochRef.current;
    const slots = Math.max(0, 6 - pendingAttachments.length);
    const picked = Array.from(files).slice(0, slots);
    if (picked.length === 0) return;

    setErrorMsg('');
    attachTasksRef.current += 1;
    const results: QuickChatAttachment[] = [];
    try {
      let existingImagesCount = pendingAttachments.reduce((sum, a) => sum + (a.images?.length || 0), 0);
      for (const file of picked) {
        if (chatEpochRef.current !== startEpoch) return;
        if (file.size > MAX_CHAT_FILE_BYTES) {
          setErrorMsg(`「${file.name}」超过单文件 20 MB 上限，已跳过。`);
          continue;
        }
        try {
          if (isImageUploadFile(file)) {
            if (existingImagesCount >= MAX_CHAT_IMAGES_PER_MSG) {
              setErrorMsg(`单条消息最多附带 ${MAX_CHAT_IMAGES_PER_MSG} 张图片，超出部分已忽略。`);
              continue;
            }
            setAttachingStatus(`正在处理图片「${file.name || '截图'}」…`);
            const url = await compressChatImage(file);
            if (chatEpochRef.current !== startEpoch) return;
            existingImagesCount += 1;
            results.push({
              id: createId('att'),
              name: file.name || '粘贴截图.jpg',
              kind: 'image',
              metaLabel: `IMG · ${formatByteLabel(file.size)}`,
              images: [url],
            });
          } else {
            setAttachingStatus(`正在解析「${file.name}」…`);
            const buf = await file.arrayBuffer();
            const out = await extractMaterialContent(
              { name: file.name, mime: file.type, arrayBuffer: buf },
              db.settings,
              (_pct, msg) => {
                if (chatEpochRef.current === startEpoch) setAttachingStatus(msg);
              }
            );
            if (chatEpochRef.current !== startEpoch) return;
            const kind: QuickChatAttachment['kind'] =
              out.sourceType === 'pdf' || out.sourceType === 'docx' ? out.sourceType : 'text';
            const roomForImgs = Math.max(0, MAX_CHAT_IMAGES_PER_MSG - existingImagesCount);
            const clippedImgs = out.images.length && roomForImgs > 0 ? out.images.slice(0, Math.min(3, roomForImgs)) : undefined;
            if (clippedImgs) existingImagesCount += clippedImgs.length;
            results.push({
              id: createId('att'),
              name: file.name,
              kind,
              metaLabel: formatTextLenLabel(kind, out.rawText),
              extractedText: out.rawText,
              images: clippedImgs,
            });
          }
        } catch (err) {
          if (chatEpochRef.current === startEpoch) {
            setErrorMsg((err as Error)?.message || `解析「${file.name}」失败，请确认文件未损坏或加密。`);
          }
        }
      }
      if (chatEpochRef.current === startEpoch && results.length > 0) {
        setPendingAttachments((prev) => [...prev, ...results].slice(0, 6));
      }
    } finally {
      attachTasksRef.current = Math.max(0, attachTasksRef.current - 1);
      if (attachTasksRef.current === 0) setAttachingStatus('');
    }
  };

  const handleExportMarkdown = async () => {
    if (!activeChat || activeChat.messages.length === 0) return;
    const md = exportChatToMarkdown(activeChat);
    const filename = `${sanitizeFileName(activeChat.title || '舒芊对话')}.md`;
    triggerFileDownload(filename, md, 'text/markdown;charset=utf-8');
    try {
      await navigator.clipboard?.writeText(md);
    } catch {
      /* optional clipboard */
    }
    setExportNotice(`已导出 ${filename}`);
    window.setTimeout(() => setExportNotice(''), 2400);
  };

  const handleTransferToExplore = (targetMode: 'concept' | 'roadmap') => {
    if (!activeChat || activeChat.messages.length === 0) return;
    setConvertMenuOpen(false);
    setMobileMoreOpen(false);

    const now = Date.now();
    const firstUser = activeChat.messages.find((m) => m.role === 'user')?.content || activeChat.title;
    const digest = activeChat.messages
      .slice(-4)
      .map((m) => `${m.role === 'user' ? '用户' : '舒芊'}：${m.content.replace(/\s+/g, ' ').slice(0, 180)}`)
      .join('\n');

    const title = activeChat.title && activeChat.title !== '新对话' ? activeChat.title : summarizeChatTitle(firstUser);
    const nodeId = createId('node');
    const topic: ExplorationTopic = {
      id: createId('explore'),
      title,
      domain: '',
      initialGoal: title,
      userNote: `由「对话」讨论深入延伸：\n${digest}`,
      mode: targetMode,
      planningPhase: targetMode === 'roadmap' ? 'co_plan' : 'active',
      stages: [],
      coPlanTurns: [],
      conceptNodes:
        targetMode === 'concept'
          ? [
              {
                id: nodeId,
                title,
                prompt: `${title}（延续此前随问对话上下文进一步深入）`,
                createdAt: now,
                turns: [],
                branches: [],
                extensions: [],
              },
            ]
          : [],
      activeNodeId: targetMode === 'concept' ? nodeId : undefined,
      createdAt: now,
      updatedAt: now,
    };

    addExploration(topic);
    onOpenExplore(topic.id, targetMode);
  };

  const renderSessionSidebar = (isMobileDrawer: boolean, motionState?: AnimatedPresenceState) => (
    <aside
      className={`wl-explore-sidebar wl-chat-sidebar ${isMobileDrawer ? 'is-mobile-open' : ''}`}
      data-motion-state={isMobileDrawer ? motionState : undefined}
      data-desktop-state={!isMobileDrawer ? desktopSidebarPresence.state : undefined}
      data-desktop-mounted={!isMobileDrawer ? (desktopSidebarPresence.mounted ? '1' : '0') : undefined}
      aria-label="历史对话列表"
    >
      <div className="wl-pane-header">
        <strong>对话记录 ({chats.length})</strong>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="wl-btn wl-btn-primary wl-btn-xs"
            disabled={streaming}
            onClick={handleNewChat}
          >
            <Plus size={13} />
            <span>新对话</span>
          </button>
          {isMobileDrawer && (
            <button
              type="button"
              className="wl-win-btn"
              aria-label="收起对话清单"
              onClick={() => setMobileSidebarOpen(false)}
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      <div className="wl-pane-body" style={{ padding: 12, gap: 6 }}>
        {chats.length === 0 ? (
          <div style={{ padding: '18px 10px', textAlign: 'center', fontSize: '0.84rem', color: 'var(--ink-3)', lineHeight: 1.6 }}>
            随口一问都会留在这里，方便随时回看或继续接着聊。
          </div>
        ) : (
          chats.map((chat) => {
            const selected = chat.id === activeChat?.id;
            const editing = editingChatId === chat.id;
            return (
              <div key={chat.id} className={`wl-chat-list-item ${selected ? 'active' : ''}`}>
                {editing ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, width: '100%' }}>
                    <input
                      className="wl-input"
                      style={{ padding: '4px 8px', fontSize: '0.84rem' }}
                      autoFocus
                      value={editingTitle}
                      onChange={(e) => setEditingTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                        if (e.key === 'Enter' && editingTitle.trim()) {
                          updateChat(chat.id, (curr) => ({ ...curr, title: editingTitle.trim() }));
                          setEditingChatId(null);
                        } else if (e.key === 'Escape') {
                          e.stopPropagation();
                          e.preventDefault();
                          setEditingChatId(null);
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="wl-win-btn"
                      aria-label="确认重命名"
                      onClick={() => {
                        if (editingTitle.trim()) {
                          updateChat(chat.id, (curr) => ({ ...curr, title: editingTitle.trim() }));
                        }
                        setEditingChatId(null);
                      }}
                    >
                      <Check size={13} />
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      className="wl-chat-list-main"
                      onClick={() => {
                        if (streaming || sendingLockRef.current) return;
                        chatEpochRef.current += 1;
                        setPendingAttachments([]);
                        setAttachingStatus('');
                        setActiveChatId(chat.id);
                        setErrorMsg('');
                        setMobileSidebarOpen(false);
                      }}
                    >
                      <div className="wl-chat-list-title">
                        {chat.pinned && <Pin size={13} color="var(--accent)" style={{ flexShrink: 0 }} />}
                        <span>{chat.title || '新对话'}</span>
                      </div>
                      <span className="wl-chat-list-meta wl-mono-num">
                        {chat.messages.length} 条消息 · {new Date(chat.updatedAt || chat.createdAt).toLocaleDateString('zh-CN')}
                      </span>
                    </button>
                    <div className="wl-chat-list-actions">
                      <button
                        type="button"
                        className={`wl-icon-hit ${chat.pinned ? 'is-pinned' : ''}`}
                        title={chat.pinned ? '取消置顶' : '置顶对话'}
                        aria-label={chat.pinned ? '取消置顶' : '置顶对话'}
                        onClick={() => togglePinChat(chat.id)}
                      >
                        <Pin size={16} />
                      </button>
                      <button
                        type="button"
                        className="wl-icon-hit"
                        title="重命名"
                        aria-label="重命名对话"
                        onClick={() => {
                          setEditingChatId(chat.id);
                          setEditingTitle(chat.title || '');
                        }}
                      >
                        <Pencil size={16} />
                      </button>
                      <button
                        type="button"
                        className="wl-icon-hit"
                        title="删除对话"
                        aria-label="删除对话"
                        disabled={streaming && selected}
                        onClick={() => {
                          deleteChat(chat.id);
                          if (selected) {
                            chatEpochRef.current += 1;
                            setPendingAttachments([]);
                            setAttachingStatus('');
                            setActiveChatId(null);
                          }
                        }}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );

  return (
    <main className="wl-study-shell">
      <header className="wl-study-topbar">
        <div className="wl-study-topbar-left">
          <button
            type="button"
            className="wl-btn wl-btn-ghost wl-btn-sm wl-desktop-only-btn"
            aria-label={desktopSidebarOpen ? '收起对话记录' : '展开对话记录'}
            onClick={() => setDesktopSidebarOpen((v) => !v)}
          >
            <PanelLeft size={15} />
            <span>{desktopSidebarOpen ? '收起记录' : `对话记录 (${chats.length})`}</span>
          </button>
          <button
            type="button"
            className="wl-btn wl-btn-ghost wl-btn-sm wl-explore-mobile-hist"
            onClick={() => setMobileSidebarOpen((v) => !v)}
          >
            <MessageCircle size={14} />
            <span>记录 ({chats.length})</span>
          </button>
          <strong className="wl-study-topbar-title">
            {activeChat?.title || '和舒芊直接聊聊'}
          </strong>
        </div>

        <div className="wl-study-topbar-actions">
          <button
            type="button"
            className={effectiveUseMemory ? 'wl-btn wl-btn-soft wl-btn-sm' : 'wl-btn wl-btn-ghost wl-btn-sm'}
            onClick={handleToggleMemory}
            title="开启时舒芊会结合你平时学过的概念与基础来答疑；关闭则为完全无背景干扰的纯净对话"
          >
            <Brain size={14} />
            <span>{effectiveUseMemory ? '结合记忆' : '纯聊模式'}</span>
          </button>

          {activeChat && activeChat.messages.length > 0 && (
            <>
              <button
                type="button"
                className="wl-btn wl-btn-ghost wl-btn-sm"
                onClick={() => void handleExportMarkdown()}
                title="导出整段对话为 Markdown 笔记"
              >
                <FileDown size={14} />
                <span>{exportNotice ? '已导出' : '导出笔记'}</span>
              </button>

              <div style={{ position: 'relative' }}>
                <button
                  type="button"
                  className="wl-btn wl-btn-soft wl-btn-sm"
                  aria-expanded={convertMenuOpen}
                  onClick={() => setConvertMenuOpen((v) => !v)}
                  title="聊深了？把这段对话直接转入自由探索继续系统研究"
                >
                  <Compass size={14} />
                  <span>转入自由探索</span>
                </button>
                {convertMenuPresence.mounted && (
                  <div
                    className="wl-chat-convert-menu wl-card"
                    data-motion-state={convertMenuPresence.state}
                    role="menu"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      className="wl-mobile-more-item"
                      onClick={() => handleTransferToExplore('concept')}
                    >
                      <Sparkles size={14} />
                      <span>转为「概念漫游」（深度科普）</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="wl-mobile-more-item"
                      onClick={() => handleTransferToExplore('roadmap')}
                    >
                      <Network size={14} />
                      <span>升级为「系统学习路线」</span>
                    </button>
                  </div>
                )}
              </div>
            </>
          )}

          <button
            type="button"
            className="wl-btn wl-btn-primary wl-btn-sm"
            disabled={streaming}
            onClick={handleNewChat}
          >
            <Plus size={14} />
            <span>新对话</span>
          </button>
        </div>

        <div className="wl-study-topbar-mobile-right">
          <button
            type="button"
            className="wl-btn wl-btn-soft wl-btn-sm"
            disabled={streaming}
            onClick={handleNewChat}
          >
            <Plus size={13} />
            <span>新聊</span>
          </button>
          <button
            type="button"
            className={`wl-win-btn wl-mobile-more-trigger ${mobileMoreOpen ? 'active' : ''}`}
            aria-label="更多对话选项"
            aria-expanded={mobileMoreOpen}
            onClick={() => setMobileMoreOpen((v) => !v)}
          >
            <MoreHorizontal size={17} />
          </button>
        </div>

        {mobileMorePresence.mounted && (
          <>
            <div
              className="wl-mobile-more-backdrop"
              data-motion-state={mobileMorePresence.state}
              aria-hidden="true"
              onClick={() => setMobileMoreOpen(false)}
            />
            <div
              className="wl-mobile-more-menu"
              data-motion-state={mobileMorePresence.state}
              role="menu"
              aria-label="更多对话操作"
            >
              <button
                type="button"
                role="menuitem"
                className="wl-mobile-more-item"
                onClick={() => {
                  handleToggleMemory();
                  setMobileMoreOpen(false);
                }}
              >
                <Brain size={15} />
                <span>{effectiveUseMemory ? '切换为纯聊模式（不带记忆）' : '开启结合学习记忆'}</span>
              </button>
              {activeChat && activeChat.messages.length > 0 && (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    className="wl-mobile-more-item"
                    onClick={() => {
                      setMobileMoreOpen(false);
                      void handleExportMarkdown();
                    }}
                  >
                    <FileDown size={15} />
                    <span>导出 Markdown 笔记</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="wl-mobile-more-item"
                    onClick={() => handleTransferToExplore('concept')}
                  >
                    <Compass size={15} />
                    <span>转入「自由探索 · 概念漫游」</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="wl-mobile-more-item"
                    onClick={() => handleTransferToExplore('roadmap')}
                  >
                    <Network size={15} />
                    <span>升级为「系统学习路线」</span>
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </header>

      <div className={`wl-explore-workspace wl-chat-workspace ${!desktopSidebarOpen ? 'sidebar-hidden' : ''}`}>
        {mobileSidebarPresence.mounted && typeof document !== 'undefined'
          ? createPortal(
              <>
                <div
                  className="wl-mobile-drawer-backdrop"
                  data-motion-state={mobileSidebarPresence.state}
                  aria-hidden="true"
                  onClick={() => setMobileSidebarOpen(false)}
                />
                {renderSessionSidebar(true, mobileSidebarPresence.state)}
              </>,
              document.body
            )
          : renderSessionSidebar(false)}

        <section
          className="wl-teach-pane wl-chat-main"
          aria-label="舒芊对话区"
          onDragOver={(e) => {
            if (e.dataTransfer?.types?.includes('Files')) e.preventDefault();
          }}
          onDrop={(e) => {
            if (e.dataTransfer?.files?.length) {
              e.preventDefault();
              void handleAttachFiles(e.dataTransfer.files);
            }
          }}
        >
          <div className="wl-teach-scroll-host">
            <div
              className="wl-teach-scroll"
              ref={scrollRef}
              onScroll={() => {
                const el = scrollRef.current;
                if (el) {
                  stickBottomRef.current = el.scrollHeight - el.clientHeight - el.scrollTop < 90;
                  syncScrollNav();
                }
              }}
            >
              <div key={activeChat?.id || 'new-chat'} className="wl-teach-inner wl-chat-thread-enter">
                {!ready && (
                  <ApiQuickStartCard variant="compact" onOpenSettings={onOpenSettings} />
                )}

                {(!activeChat || activeChat.messages.length === 0) ? (
                  <div className="wl-chat-empty">
                    <div className="wl-chat-empty-badge">
                      <MessageCircle size={22} color="var(--accent)" />
                    </div>
                    <h2>直接和舒芊聊</h2>
                    <p>
                      支持随口提问，也支持直接上传 PDF、Word (.docx)、代码与多张截图共同分析；讨论深入后可一键转入自由探索。
                    </p>
                    <div className="wl-chat-starters">
                      {STARTER_PROMPTS.map((item) => (
                        <button
                          key={item.label}
                          type="button"
                          className="wl-chat-starter-card"
                          onClick={() => setDraft(item.text)}
                        >
                          <strong>{item.label}</strong>
                          <span>{item.text}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  activeChat.messages.map((msg, idx) => {
                    if (msg.role === 'user') {
                      const docFiles = (msg.attachments || []).filter((a) => a.kind !== 'image');
                      const showImgs =
                        msg.images && msg.images.length > 0
                          ? msg.images
                          : (msg.attachments || []).flatMap((a) => (a.kind === 'image' ? a.images || [] : []));
                      return (
                        <div key={msg.id} className="wl-chat-msg-wrap is-user">
                          <div className="wl-turn-user">
                            {docFiles.length > 0 && (
                              <div className="wl-chat-msg-files">
                                {docFiles.map((att) => (
                                  <span key={att.id} className="wl-chat-attach-chip">
                                    {att.kind === 'text' ? <FileCode2 size={13} /> : <FileText size={13} />}
                                    <span className="wl-chat-attach-name">{att.name}</span>
                                    <span className="wl-chat-attach-meta">{att.metaLabel}</span>
                                  </span>
                                ))}
                              </div>
                            )}
                            {showImgs.length > 0 && (
                              <div className="wl-chat-msg-images">
                                {showImgs.map((src, iIdx) => (
                                  <img key={iIdx} src={src} alt={`附图 ${iIdx + 1}`} />
                                ))}
                              </div>
                            )}
                            <MathMarkdown content={msg.content} />
                          </div>
                          <TurnActionBar
                            role="user"
                            copyText={msg.content}
                            disabled={streaming}
                            onEditResend={() => handleEditUserMessage(idx)}
                          />
                        </div>
                      );
                    }

                    return (
                      <article key={msg.id} className="wl-turn-ai wl-chat-ai-turn">
                        {msg.memoryRecall && (
                          <MemoryRecallPill
                            recall={msg.memoryRecall}
                            reExplainDisabled={streaming || !ready}
                            onReExplainConcept={(concept) =>
                              void handleSend(
                                `关于「${concept}」这块我其实还没完全掌握，请不要跳过，帮我细致展开讲清楚。`
                              )
                            }
                          />
                        )}
                        {msg.streaming && !msg.content ? (
                          <span className="wl-pulse" role="status">
                            正在思索回答…
                          </span>
                        ) : (
                          <MathMarkdown content={splitQuickChatFollowUps(msg.content).displayMarkdown} />
                        )}
                        {msg.error && (
                          <div style={{ color: 'var(--err)', fontSize: '0.86rem' }}>{msg.error}</div>
                        )}
                        {!msg.streaming && (msg.content || msg.error) && (
                          <TurnActionBar
                            role="assistant"
                            copyText={splitQuickChatFollowUps(msg.content).displayMarkdown}
                            disabled={streaming || !ready}
                            onRegenerate={() => void handleRegenerate(idx, false)}
                            onRephrase={() => void handleRegenerate(idx, true)}
                          />
                        )}
                      </article>
                    );
                  })
                )}

                {(() => {
                  const lastMsg = activeChat?.messages?.[activeChat.messages.length - 1];
                  const followUps =
                    !streaming &&
                    lastMsg &&
                    lastMsg.role === 'assistant' &&
                    !lastMsg.streaming &&
                    dismissedFollowUpMsgId !== lastMsg.id &&
                    lastMsg.followUps &&
                    lastMsg.followUps.length > 0
                      ? lastMsg.followUps
                      : [];
                  if (followUps.length === 0) return null;
                  return (
                    <div className="wl-chat-followups" role="group" aria-label="顺着问快捷追问">
                      <span className="wl-chat-followups-label">顺着问</span>
                      <div className="wl-chat-followups-scroll">
                        {followUps.map((q) => (
                          <button
                            key={q}
                            type="button"
                            className="wl-chat-followup-pill"
                            disabled={!ready || streaming}
                            onClick={() => void handleSend(q)}
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="wl-icon-hit wl-chat-followups-close"
                        aria-label="收起本轮追问"
                        title="收起追问建议"
                        onClick={() => lastMsg && setDismissedFollowUpMsgId(lastMsg.id)}
                      >
                        <X size={13} />
                      </button>
                    </div>
                  );
                })()}

                {errorMsg && (
                  <div className="wl-card" role="alert" style={{ padding: '10px 14px', color: 'var(--err)', fontSize: '0.88rem' }}>
                    {errorMsg}
                  </div>
                )}
              </div>
            </div>

            {(scrollNav.top || scrollNav.bottom) && (
              <div className="wl-scroll-jump-stack" aria-label="快捷滚动定位">
                {scrollNav.top && (
                  <button
                    type="button"
                    className="wl-scroll-jump-btn"
                    title="回到顶部"
                    aria-label="回到顶部"
                    onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
                  >
                    <ArrowUp size={15} />
                  </button>
                )}
                {scrollNav.bottom && (
                  <button
                    type="button"
                    className="wl-scroll-jump-btn"
                    title="直达底部"
                    aria-label="直达底部"
                    onClick={() => {
                      const el = scrollRef.current;
                      if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
                    }}
                  >
                    <ArrowDown size={15} />
                  </button>
                )}
              </div>
            )}
          </div>

          <div
            className="wl-composer-wrap"
            onPaste={(e) => {
              const items = e.clipboardData?.items;
              if (!items) return;
              const imgFiles: File[] = [];
              for (const item of items) {
                if (item.kind === 'file' && item.type.startsWith('image/')) {
                  const f = item.getAsFile();
                  if (f) imgFiles.push(f);
                }
              }
              if (imgFiles.length > 0) {
                e.preventDefault();
                void handleAttachFiles(imgFiles);
              }
            }}
          >
            {exportNotice && (
              <div style={{ maxWidth: 'var(--teach-max, 780px)', margin: '0 auto 6px', fontSize: '0.8rem', color: 'var(--ok)', fontWeight: 600 }}>
                {exportNotice}
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_CHAT_FILES}
              multiple
              style={{ display: 'none' }}
              onChange={(e) => {
                void handleAttachFiles(e.target.files);
                e.target.value = '';
              }}
            />

            {urlBarOpen && (
              <form
                className="wl-chat-url-bar"
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleAttachUrl();
                }}
              >
                <Globe size={14} color="var(--accent)" style={{ flexShrink: 0 }} />
                <input
                  type="url"
                  className="wl-chat-url-input"
                  placeholder="粘贴文章或博客链接（https://...）一键抓取正文共读"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  autoFocus
                />
                <button
                  type="submit"
                  className="wl-btn wl-btn-primary wl-btn-xs"
                  disabled={fetchingUrl || !urlInput.trim()}
                >
                  {fetchingUrl ? <Loader2 size={12} className="wl-pulse" /> : null}
                  <span>{fetchingUrl ? '抓取中…' : '抓取'}</span>
                </button>
                <button
                  type="button"
                  className="wl-win-btn"
                  style={{ width: 26, height: 26 }}
                  aria-label="收起网页链接栏"
                  onClick={() => setUrlBarOpen(false)}
                >
                  <X size={13} />
                </button>
              </form>
            )}

            <div className="wl-chat-composer-row">
              <AutoGrowComposer
                enableExpandModal
                value={draft}
                onChange={setDraft}
                onSubmit={() => void handleSend()}
                ariaLabel="和舒芊聊两句"
                placeholder="输入问题，或上传 PDF / Word / 代码 / 截图一起聊…"
                mobilePlaceholder="向舒芊提问，或点左侧附文件…"
                canSend={
                  ready &&
                  !streaming &&
                  !attachingStatus &&
                  (Boolean(draft.trim()) || pendingAttachments.length > 0)
                }
                streaming={streaming}
                onStop={() => abortRef.current?.abort()}
                stopTitle="停止回复"
                sendTitle="发送"
                topSlot={
                  pendingAttachments.length > 0 || attachingStatus ? (
                    <div className="wl-chat-attach-strip">
                      {pendingAttachments.map((att) => (
                        <div key={att.id} className="wl-chat-attach-chip">
                          {att.kind === 'image' && att.images?.[0] ? (
                            <img src={att.images[0]} alt={att.name} className="wl-chat-attach-thumb" />
                          ) : att.kind === 'image' ? (
                            <FileImage size={14} color="var(--accent)" />
                          ) : att.kind === 'text' ? (
                            <FileCode2 size={14} color="var(--accent)" />
                          ) : (
                            <FileText size={14} color="var(--accent)" />
                          )}
                          <span className="wl-chat-attach-name">{att.name}</span>
                          <span className="wl-chat-attach-meta">{att.metaLabel}</span>
                          <button
                            type="button"
                            className="wl-chat-attach-del"
                            aria-label={`移除 ${att.name}`}
                            onClick={() =>
                              setPendingAttachments((prev) => prev.filter((item) => item.id !== att.id))
                            }
                          >
                            <X size={12} />
                          </button>
                        </div>
                      ))}
                      {attachingStatus && (
                        <span className="wl-chat-attach-status">
                          <Loader2 size={13} className="wl-pulse" />
                          <span>{attachingStatus}</span>
                        </span>
                      )}
                    </div>
                  ) : undefined
                }
                bottomLeftSlot={
                  <div className="wl-composer-attach-row">
                    <button
                      type="button"
                      className="wl-composer-attach-btn"
                      disabled={streaming || Boolean(attachingStatus) || pendingAttachments.length >= 6}
                      title={
                        pendingAttachments.length >= 6
                          ? '单次最多附带 6 份文档或图片'
                          : '上传 PDF / Word / 代码 / 文本 / 图片（支持拖拽或 Ctrl+V 粘贴截图）'
                      }
                      aria-label="上传文档或图片"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Paperclip size={16} />
                      <span>上传文档 / 图片</span>
                    </button>
                    <button
                      type="button"
                      className={`wl-composer-attach-btn wl-composer-url-btn ${urlBarOpen ? 'is-active' : ''}`}
                      disabled={streaming || Boolean(attachingStatus) || pendingAttachments.length >= 6}
                      title="粘贴网页或博客链接，一键抓取正文送入对话共读"
                      aria-label="抓取网页文章链接"
                      onClick={() => setUrlBarOpen((v) => !v)}
                    >
                      <Globe size={15} />
                      <span>抓网页</span>
                    </button>
                    <span className="wl-composer-format-hint wl-hide-mobile">
                      PDF · DOCX · CODE · IMG · URL
                    </span>
                  </div>
                }
              />
            </div>
          </div>
        </section>
      </div>
    </main>
  );
};
