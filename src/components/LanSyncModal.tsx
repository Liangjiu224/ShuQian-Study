import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import DOMPurify from 'dompurify';
import { SpringPillBg } from './SpringPillBg';
import { registerBackLayer } from '../core/navigation/back-stack';
import { isDesktopElectron } from '../core/platform';
import {
  createDatabaseBackupJson,
  MergeStats,
  parseDatabaseBackup,
} from '../core/store/backup';
import {
  decodeQrFromImageData,
  decodeQrFromImageFile,
  generateLanSyncQrSvg,
  LanSyncDeltaStats,
  performLanTwoWaySync,
} from '../core/store/lan-sync';
import {
  getLastLanSyncHostMerged,
  setLanSyncHostOptions,
  subscribeLanSyncHostMerged,
} from '../core/store/lan-sync-state';
import { useStore } from '../core/store/store';
import { useAnimatedPresence } from './useAnimatedPresence';
import {
  Camera,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Image as ImageIcon,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Wifi,
  X,
} from './ShuQianIcons';

export interface LanSyncModalProps {
  open: boolean;
  onClose: () => void;
}

interface LanServerStatusState {
  running: boolean;
  port: number;
  token: string;
  urls: string[];
  primaryUrl: string;
  expiresAt: number;
  lastSyncedAt?: number;
  syncCount: number;
}

function formatCountdown(msRemaining: number): string {
  const sec = Math.max(0, Math.floor(msRemaining / 1000));
  const mm = String(Math.floor(sec / 60)).padStart(2, '0');
  const ss = String(sec % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function extractHostLabel(urlStr: string): string {
  try {
    const u = new URL(urlStr);
    return `${u.hostname}${u.port ? `:${u.port}` : ''}`;
  } catch {
    return urlStr;
  }
}

export const LanSyncModal: React.FC<LanSyncModalProps> = ({ open, onClose }) => {
  const { db, importBackupData } = useStore();
  const desktopCapable = isDesktopElectron() && Boolean(window.warmlamp?.lanSyncStart);

  const [mode, setMode] = useState<'host' | 'client'>(() => (desktopCapable ? 'host' : 'client'));
  const [includeApiKeys, setIncludeApiKeys] = useState(false);
  const [importSettings, setImportSettings] = useState(true);

  // Desktop host state
  const [serverStarting, setServerStarting] = useState(false);
  const [serverStatus, setServerStatus] = useState<LanServerStatusState | null>(null);
  const [selectedUrlIdx, setSelectedUrlIdx] = useState(0);
  const [qrSvg, setQrSvg] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [hostError, setHostError] = useState('');
  const [hostMergedInfo, setHostMergedInfo] = useState<{
    at: number;
    stats: MergeStats;
  } | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  // Client connect / scan state
  const [manualInput, setManualInput] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [clientError, setClientError] = useState('');
  const [clientResult, setClientResult] = useState<{
    hostLabel: string;
    stats: MergeStats;
    delta: LanSyncDeltaStats;
    pushedBack: boolean;
  } | null>(null);

  // Camera viewfinder scanner state
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [photoDecoding, setPhotoDecoding] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scanCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const scanLoopRef = useRef<number | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const includeApiKeysRef = useRef(includeApiKeys);
  includeApiKeysRef.current = includeApiKeys;
  const importSettingsRef = useRef(importSettings);
  importSettingsRef.current = importSettings;

  // Lifecycle & epoch guards so closing/switching tabs while getUserMedia resolves never leaks camera hardware
  const mountedRef = useRef(true);
  const openRef = useRef(open);
  openRef.current = open;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const cameraEpochRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setLanSyncHostOptions({ importSettings, includeApiKeys });
  }, [importSettings, includeApiKeys]);

  // Sync current URL from selected IP index
  const activeUrl = useMemo(() => {
    if (!serverStatus?.running || !serverStatus.urls.length) return '';
    return serverStatus.urls[selectedUrlIdx] || serverStatus.primaryUrl || serverStatus.urls[0];
  }, [serverStatus, selectedUrlIdx]);

  // Register back-layer for Android hardware back / Esc
  useEffect(() => {
    if (!open) return;
    return registerBackLayer(() => {
      onClose();
    });
  }, [open, onClose]);

  // Check existing server status when opened on Desktop
  useEffect(() => {
    if (!open || !desktopCapable || !window.warmlamp?.lanSyncStatus) return;
    let alive = true;
    window.warmlamp
      .lanSyncStatus()
      .then((st) => {
        if (!alive) return;
        if (st && st.running) {
          setServerStatus(st);
          setSelectedUrlIdx(0);
        } else {
          setServerStatus(null);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [open, desktopCapable]);

  // Listen for peer merges published by the top-level App listener (works even if modal was temporarily closed)
  useEffect(() => {
    if (!open || !desktopCapable) return;
    const latest = getLastLanSyncHostMerged();
    if (latest && serverStatus?.running && (!hostMergedInfo || latest.at > hostMergedInfo.at)) {
      setHostMergedInfo(latest);
    }
    return subscribeLanSyncHostMerged((rec) => {
      if (!mountedRef.current) return;
      setHostMergedInfo(rec);
      setServerStatus((prev) =>
        prev ? { ...prev, lastSyncedAt: rec.at, syncCount: prev.syncCount + 1 } : prev
      );
    });
  }, [open, desktopCapable, serverStatus?.running, hostMergedInfo]);

  // Generate QR SVG whenever activeUrl changes
  useEffect(() => {
    if (!activeUrl) {
      setQrSvg('');
      return;
    }
    let alive = true;
    generateLanSyncQrSvg(activeUrl)
      .then((rawSvg) => {
        if (!alive) return;
        const safe = DOMPurify.sanitize(rawSvg, { USE_PROFILES: { svg: true, svgFilters: true } });
        setQrSvg(safe);
      })
      .catch(() => {
        if (alive) setQrSvg('');
      });
    return () => {
      alive = false;
    };
  }, [activeUrl]);

  // Countdown tick while server is running
  useEffect(() => {
    if (!open || !serverStatus?.running) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setNowTick(now);
      if (serverStatus.expiresAt && now >= serverStatus.expiresAt) {
        setServerStatus(null);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, serverStatus]);

  // Stop camera stream cleanly & invalidate any in-flight getUserMedia or scan loop
  const stopCamera = () => {
    cameraEpochRef.current += 1;
    if (scanLoopRef.current !== null) {
      window.clearTimeout(scanLoopRef.current);
      scanLoopRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      mediaStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (mountedRef.current) {
      setCameraOpen(false);
    }
  };

  useEffect(() => {
    if (!open || mode !== 'client') {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [open, mode]);

  const handleStartHost = async () => {
    if (!window.warmlamp?.lanSyncStart) return;
    setServerStarting(true);
    setHostError('');
    setHostMergedInfo(null);
    try {
      const backupJson = createDatabaseBackupJson(db, { includeApiKeys });
      const res = await window.warmlamp.lanSyncStart({
        backupJson,
        ttlMs: 10 * 60 * 1000,
      });
      if (!res.ok || !res.status) {
        setHostError(res.error || '启动局域网同步口失败');
      } else {
        setServerStatus(res.status);
        setSelectedUrlIdx(0);
        setNowTick(Date.now());
      }
    } catch (err) {
      setHostError((err as Error)?.message || '启动局域网同步口失败');
    } finally {
      setServerStarting(false);
    }
  };

  const handleStopHost = async () => {
    if (!window.warmlamp?.lanSyncStop) return;
    try {
      await window.warmlamp.lanSyncStop();
    } catch {
      // ignore
    }
    setServerStatus(null);
    setQrSvg('');
  };

  const handleCopyUrl = async () => {
    if (!activeUrl) return;
    try {
      await navigator.clipboard.writeText(activeUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleRunClientSync = async (targetOverride?: string) => {
    const rawTarget = (targetOverride ?? manualInput).trim();
    setClientError('');
    setClientResult(null);
    setSyncing(true);
    try {
      const res = await performLanTwoWaySync({
        rawTarget,
        currentDb: db,
        includeApiKeys,
        importSettings,
      });
      if (!res.ok) {
        setClientError(res.error);
        return;
      }
      // `res.mergedDb` already merged incoming with local while respecting API key privacy
      importBackupData(res.mergedDb, {
        mode: 'replace',
        importSettings: true,
        importApiKeys: true,
      });
      setClientResult({
        hostLabel: res.hostLabel,
        stats: res.stats,
        delta: res.delta,
        pushedBack: res.pushedBack,
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleStartCameraScan = async () => {
    stopCamera();
    const epoch = cameraEpochRef.current;
    setCameraError('');
    setClientError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('当前环境不支持实时调用摄像头，可使用下方「拍照/选图识码」或粘贴同步链接。');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });

      // Abort immediately if modal closed, mode changed, or user canceled while getUserMedia was pending
      if (
        !mountedRef.current ||
        !openRef.current ||
        modeRef.current !== 'client' ||
        cameraEpochRef.current !== epoch
      ) {
        for (const track of stream.getTracks()) {
          try {
            track.stop();
          } catch {
            // ignore
          }
        }
        return;
      }

      mediaStreamRef.current = stream;
      setCameraOpen(true);

      // Wait a tick for <video> to mount
      window.setTimeout(async () => {
        if (
          !mountedRef.current ||
          !openRef.current ||
          modeRef.current !== 'client' ||
          cameraEpochRef.current !== epoch
        ) {
          stopCamera();
          return;
        }
        const video = videoRef.current;
        if (!video || !mediaStreamRef.current) return;
        video.srcObject = stream;
        try {
          await video.play();
        } catch {
          // autoplay policy fallback
        }

        const win = window as Window & {
          BarcodeDetector?: new (opts?: { formats?: string[] }) => {
            detect: (src: CanvasImageSource) => Promise<Array<{ rawValue?: string }>>;
          };
        };
        const detector =
          typeof win.BarcodeDetector === 'function'
            ? (() => {
                try {
                  return new win.BarcodeDetector({ formats: ['qr_code'] });
                } catch {
                  return null;
                }
              })()
            : null;

        const scanTick = async () => {
          if (
            !mountedRef.current ||
            !openRef.current ||
            modeRef.current !== 'client' ||
            cameraEpochRef.current !== epoch ||
            !mediaStreamRef.current ||
            !videoRef.current
          ) {
            return;
          }
          const v = videoRef.current;
          if (v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
            try {
              let found: string | null = null;
              if (detector) {
                const codes = await detector.detect(v);
                found = codes?.[0]?.rawValue?.trim() || null;
              }
              if (!found) {
                const canvas = scanCanvasRef.current || document.createElement('canvas');
                scanCanvasRef.current = canvas;
                const scale = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
                canvas.width = Math.max(1, Math.round(v.videoWidth * scale));
                canvas.height = Math.max(1, Math.round(v.videoHeight * scale));
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (ctx) {
                  ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
                  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                  found = await decodeQrFromImageData(imgData.data, canvas.width, canvas.height);
                }
              }
              if (
                !mountedRef.current ||
                !openRef.current ||
                modeRef.current !== 'client' ||
                cameraEpochRef.current !== epoch
              ) {
                return;
              }
              if (found) {
                stopCamera();
                setManualInput(found);
                void handleRunClientSync(found);
                return;
              }
            } catch {
              // keep scanning
            }
          }
          if (
            mountedRef.current &&
            openRef.current &&
            modeRef.current === 'client' &&
            cameraEpochRef.current === epoch
          ) {
            scanLoopRef.current = window.setTimeout(() => {
              void scanTick();
            }, 260);
          }
        };

        void scanTick();
      }, 60);
    } catch {
      if (mountedRef.current) {
        setCameraError('未获得相机权限，可使用下方「拍照/选图识码」或直接粘贴同步链接。');
      }
      stopCamera();
    }
  };

  const handleDecodeQrPhoto = async (file?: File) => {
    if (!file) return;
    setPhotoDecoding(true);
    setClientError('');
    setCameraError('');
    try {
      const decoded = await decodeQrFromImageFile(file);
      if (!decoded) {
        setClientError('未能从图片中识别到同步二维码，请拉近对准二维码重拍，或直接复制粘贴链接。');
        return;
      }
      setManualInput(decoded);
      await handleRunClientSync(decoded);
    } catch {
      setClientError('读取二维码图片失败，请重试或直接粘贴链接。');
    } finally {
      setPhotoDecoding(false);
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      let text = '';
      if (window.warmlamp?.readClipboardText) {
        text = await window.warmlamp.readClipboardText();
      } else if (navigator.clipboard?.readText) {
        text = await navigator.clipboard.readText();
      }
      if (text.trim()) {
        setManualInput(text.trim());
        setClientError('');
      }
    } catch {
      setClientError('无法读取剪贴板，请在输入框中长按手动粘贴。');
    }
  };

  const modalPresence = useAnimatedPresence(open, '--motion-modal-ms', 260);

  if (!modalPresence.mounted) return null;

  const remainingMs = serverStatus?.expiresAt ? Math.max(0, serverStatus.expiresAt - nowTick) : 0;

  return createPortal(
    <div
      className="wl-modal-backdrop"
      data-motion-state={modalPresence.state}
      role="dialog"
      aria-modal="true"
      aria-label="局域网 Wi-Fi 扫码同步"
      style={{ zIndex: 120 }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="wl-modal wl-lan-sync-modal" style={{ maxWidth: 560, width: '94vw' }}>
        <div className="wl-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Wifi size={18} color="var(--accent)" />
            <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>局域网 Wi-Fi 双端同步</h3>
          </div>
          <button
            type="button"
            className="wl-icon-btn"
            aria-label="关闭同步窗口"
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </div>

        <div className="wl-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 8,
              padding: '9px 12px',
              borderRadius: 10,
              background: 'var(--card-bg-sub)',
              border: '1px solid var(--rule-soft)',
              fontSize: 12.5,
              color: 'var(--ink-2)',
              lineHeight: 1.5,
            }}
          >
            <ShieldCheck size={15} color="var(--ok)" style={{ marginTop: 2 }} />
            <span>
              100% 本地局域网直连，不经过任何云端服务器。同步自动按最新修改时间智能合并书桌、对话、探索、思维模型与学习记忆，双端互不覆盖。
            </span>
          </div>

          <div className="wl-seg-group wl-lan-role-tabs" role="tablist" aria-label="同步角色切换">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'host'}
              className={`wl-seg-btn wl-lan-role-tab ${mode === 'host' ? 'active' : ''}`}
              onClick={() => setMode('host')}
            >
              {mode === 'host' && <SpringPillBg layoutId="wl-seg-lan-role" />}
              <QrCode size={14} />
              <span>电脑端 · 生成同步码</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'client'}
              className={`wl-seg-btn wl-lan-role-tab ${mode === 'client' ? 'active' : ''}`}
              onClick={() => setMode('client')}
            >
              {mode === 'client' && <SpringPillBg layoutId="wl-seg-lan-role" />}
              <Smartphone size={14} />
              <span>手机端 · 扫码连接</span>
            </button>
          </div>

          {mode === 'host' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {!desktopCapable ? (
                <div
                  style={{
                    padding: '16px 14px',
                    borderRadius: 12,
                    background: 'var(--card-bg-sub)',
                    border: '1px dashed var(--rule)',
                    fontSize: 13,
                    color: 'var(--ink-2)',
                    lineHeight: 1.6,
                  }}
                >
                  当前运行在移动端或浏览器环境。请先在 <strong>Windows 电脑端舒芊</strong>「设置 → AI 与语音 → 局域网 Wi-Fi 扫码同步」开启同步码，然后切换到上方「手机端 · 扫码连接」扫描二维码即可完成双向合并。
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 7, fontSize: 12.6, color: 'var(--ink-2)' }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={importSettings}
                        onChange={(e) => setImportSettings(e.target.checked)}
                      />
                      <span>双向同步外观主题与伴学偏好设置</span>
                    </label>
                    <label
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 7,
                        cursor: serverStatus?.running ? 'not-allowed' : 'pointer',
                        opacity: serverStatus?.running ? 0.68 : 1,
                      }}
                    >
                      <input
                        type="checkbox"
                        disabled={Boolean(serverStatus?.running)}
                        checked={includeApiKeys}
                        onChange={(e) => setIncludeApiKeys(e.target.checked)}
                      />
                      <span>
                        同步 API 密钥（仅限受信家庭/个人 Wi-Fi，默认关闭
                        {serverStatus?.running ? ' · 同步口运行中已锁定，停止后可改' : ''}）
                      </span>
                    </label>
                  </div>

                  {!serverStatus?.running ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="wl-btn wl-btn-primary"
                        disabled={serverStarting}
                        onClick={() => void handleStartHost()}
                      >
                        {serverStarting ? <Loader2 size={15} className="wl-spin" /> : <QrCode size={15} />}
                        <span>{serverStarting ? '正在开启局域网同步口…' : '开启临时局域网同步口'}</span>
                      </button>
                      <span style={{ fontSize: 12.2, color: 'var(--ink-3)' }}>
                        单次口令 10 分钟后自动关闭
                      </span>
                    </div>
                  ) : (
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 12,
                        padding: '14px',
                        borderRadius: 14,
                        background: 'var(--card-bg-sub)',
                        border: '1px solid var(--accent-border)',
                      }}
                    >
                      <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
                        <div
                          className="wl-lan-qr-frame"
                          aria-label="局域网同步二维码"
                          style={{
                            width: 176,
                            height: 176,
                            padding: 10,
                            borderRadius: 12,
                            background: '#ffffff',
                            border: '1px solid rgba(31, 26, 21, 0.12)',
                            boxShadow: '0 4px 14px rgba(0, 0, 0, 0.08)',
                            flexShrink: 0,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                          dangerouslySetInnerHTML={{ __html: qrSvg }}
                        />
                        <div style={{ flex: 1, minWidth: 210, display: 'flex', flexDirection: 'column', gap: 8 }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                fontSize: 12.5,
                                fontWeight: 600,
                                color: 'var(--ok)',
                              }}
                            >
                              <Wifi size={14} />
                              <span>同步口已就绪</span>
                            </span>
                            <span
                              style={{
                                fontFamily: 'var(--font-mono)',
                                fontVariantNumeric: 'tabular-nums',
                                fontSize: 12,
                                color: 'var(--ink-3)',
                              }}
                            >
                              剩余 {formatCountdown(remainingMs)}
                            </span>
                          </div>

                          <div style={{ fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.55 }}>
                            请确保手机与电脑连接在<strong>同一个 Wi-Fi</strong>，在手机端舒芊打开「设置 → 局域网 Wi-Fi 同步」扫描左侧二维码。
                          </div>

                          {serverStatus.urls.length > 1 && (
                            <div className="wl-lan-ip-row">
                              <span style={{ fontSize: 11.8, color: 'var(--ink-3)', flexShrink: 0, paddingTop: 3 }}>
                                网卡地址：
                              </span>
                              <div className="wl-lan-ip-chips">
                                {serverStatus.urls.map((u, idx) => (
                                  <button
                                    key={u}
                                    type="button"
                                    className={`wl-lan-ip-chip ${idx === selectedUrlIdx ? 'active' : ''}`}
                                    onClick={() => setSelectedUrlIdx(idx)}
                                  >
                                    {extractHostLabel(u)}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          <div
                            style={{
                              padding: '6px 9px',
                              borderRadius: 8,
                              background: 'var(--sheet)',
                              border: '1px solid var(--rule-soft)',
                              fontFamily: 'var(--font-mono)',
                              fontSize: 11.5,
                              color: 'var(--ink-2)',
                              wordBreak: 'break-all',
                            }}
                          >
                            {activeUrl}
                          </div>

                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="wl-btn wl-btn-soft wl-btn-sm"
                              onClick={() => void handleCopyUrl()}
                            >
                              {copiedUrl ? <Check size={13} /> : <Copy size={13} />}
                              <span>{copiedUrl ? '已复制地址' : '复制同步地址'}</span>
                            </button>
                            <button
                              type="button"
                              className="wl-btn wl-btn-ghost wl-btn-sm"
                              onClick={() => void handleStopHost()}
                            >
                              <span>停止同步口</span>
                            </button>
                          </div>
                        </div>
                      </div>

                      {hostMergedInfo ? (
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            padding: '9px 11px',
                            borderRadius: 10,
                            background: 'var(--sheet)',
                            border: '1px solid var(--ok)',
                            fontSize: 12.6,
                            color: 'var(--ok)',
                            fontWeight: 600,
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          <CheckCircle2 size={15} />
                          <span>
                            已收到手机端双向合并：当前共 {hostMergedInfo.stats.materials} 份书桌、{hostMergedInfo.stats.chats} 组对话、{hostMergedInfo.stats.explorations} 项探索、{hostMergedInfo.stats.models} 条模型、{hostMergedInfo.stats.memories} 条记忆。
                          </span>
                        </div>
                      ) : (
                        <div style={{ fontSize: 12.2, color: 'var(--ink-3)' }}>
                          等待手机扫码连接… 手机合并完成后会自动回传，两端即刻保持一致。
                        </div>
                      )}
                    </div>
                  )}

                  {hostError && (
                    <div style={{ fontSize: 12.5, color: 'var(--err)', fontWeight: 600 }}>{hostError}</div>
                  )}
                </>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {!cameraOpen ? (
                  <button
                    type="button"
                    className="wl-btn wl-btn-primary wl-btn-sm"
                    disabled={syncing}
                    onClick={() => void handleStartCameraScan()}
                  >
                    <Camera size={14} />
                    <span>打开相机扫电脑二维码</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="wl-btn wl-btn-ghost wl-btn-sm"
                    onClick={stopCamera}
                  >
                    <X size={14} />
                    <span>关闭相机预览</span>
                  </button>
                )}

                <button
                  type="button"
                  className="wl-btn wl-btn-soft wl-btn-sm"
                  disabled={syncing || photoDecoding}
                  onClick={() => photoInputRef.current?.click()}
                >
                  {photoDecoding ? <Loader2 size={14} className="wl-spin" /> : <ImageIcon size={14} />}
                  <span>{photoDecoding ? '正在识别二维码…' : '拍照 / 选图识码'}</span>
                </button>
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    void handleDecodeQrPhoto(file);
                  }}
                />
              </div>

              {cameraOpen && (
                <div
                  style={{
                    position: 'relative',
                    width: '100%',
                    borderRadius: 12,
                    overflow: 'hidden',
                    background: '#111',
                    border: '1px solid var(--rule)',
                    aspectRatio: '4 / 3',
                  }}
                >
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      inset: '18% 22%',
                      border: '2px solid rgba(255, 255, 255, 0.85)',
                      borderRadius: 12,
                      boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.34)',
                      pointerEvents: 'none',
                    }}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      bottom: 10,
                      textAlign: 'center',
                      fontSize: 12,
                      color: '#fff',
                      textShadow: '0 1px 4px rgba(0,0,0,0.75)',
                      pointerEvents: 'none',
                    }}
                  >
                    将电脑端二维码置于框内，自动识别并合并
                  </div>
                </div>
              )}

              {cameraError && (
                <div style={{ fontSize: 12.2, color: 'var(--ink-2)', lineHeight: 1.5 }}>{cameraError}</div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-2)' }}>
                  或直接粘贴电脑端局域网同步地址
                </label>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input
                    type="text"
                    className="wl-input"
                    value={manualInput}
                    onChange={(e) => setManualInput(e.target.value)}
                    placeholder="http://192.168.x.x:端口/sync?t=配对口令"
                    style={{ flex: 1, fontFamily: 'var(--font-mono)', fontSize: 12.5 }}
                  />
                  <button
                    type="button"
                    className="wl-btn wl-btn-ghost wl-btn-sm"
                    title="从剪贴板粘贴"
                    onClick={() => void handlePasteFromClipboard()}
                  >
                    <ClipboardPaste size={14} />
                    <span>粘贴</span>
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, color: 'var(--ink-2)' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={importSettings}
                    onChange={(e) => setImportSettings(e.target.checked)}
                  />
                  <span>同步外观主题与伴学设置</span>
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={includeApiKeys}
                    onChange={(e) => setIncludeApiKeys(e.target.checked)}
                  />
                  <span>同步 API 密钥（需电脑端也勾选此项）</span>
                </label>
              </div>

              <div>
                <button
                  type="button"
                  className="wl-btn wl-btn-primary"
                  disabled={syncing || !manualInput.trim()}
                  onClick={() => void handleRunClientSync()}
                >
                  {syncing ? <Loader2 size={15} className="wl-spin" /> : <RefreshCw size={15} />}
                  <span>{syncing ? '正在局域网双向合并…' : '立即连接并双向合并'}</span>
                </button>
              </div>

              {clientError && (
                <div style={{ fontSize: 12.5, color: 'var(--err)', fontWeight: 600, lineHeight: 1.5 }}>
                  {clientError}
                </div>
              )}

              {clientResult && (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    padding: '10px 12px',
                    borderRadius: 11,
                    background: 'var(--card-bg-sub)',
                    border: '1px solid var(--ok)',
                    fontSize: 12.6,
                    color: 'var(--ok)',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                    <CheckCircle2 size={15} />
                    <span>
                      已与 {clientResult.hostLabel} 完成{clientResult.pushedBack ? '双向' : '单向拉取'}智能合并
                    </span>
                  </div>
                  <div style={{ color: 'var(--ink-2)', fontSize: 12.3 }}>
                    本机现有：书桌 {clientResult.stats.materials}（+{clientResult.delta.materials}） · 对话 {clientResult.stats.chats}（+{clientResult.delta.chats}） · 探索 {clientResult.stats.explorations}（+{clientResult.delta.explorations}） · 模型 {clientResult.stats.models}（+{clientResult.delta.models}） · 记忆 {clientResult.stats.memories}（+{clientResult.delta.memories}）
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
