import React, { useEffect, useRef, useState } from 'react';
import { SpringPillBg } from '../SpringPillBg';
import { openSafeExternalUrl } from '../../core/ai/safe-links';
import { getDict } from '../../core/i18n/translations';
import { getDataLocationLabel, isDesktopElectron } from '../../core/platform';
import {
  createDatabaseBackupJson,
  MergeStats,
  parseDatabaseBackup,
  triggerFileDownload,
} from '../../core/store/backup';
import { useStore } from '../../core/store/store';
import { normalizeAppearance } from '../../core/theme/themes';
import {
  StudentProfile,
  StudyReviewMilestoneEvery,
  WarmLampDatabase,
} from '../../core/types';
import { ReleaseUpdateInfo, SHUQIAN_RELEASES_PAGE_URL } from '../../core/update-check';
import { LanSyncModal } from '../LanSyncModal';
import {
  Download,
  ExternalLink,
  FolderCog,
  FolderOpen,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  UserRound,
} from '../ShuQianIcons';

interface DataAndStudySettingsSectionProps {
  appVersion: string;
  updateInfo: ReleaseUpdateInfo | null;
  checkingUpdate: boolean;
  updateStatusMsg: string;
  onManualCheckUpdate: () => Promise<void>;
}

const REVIEW_MILESTONE_OPTIONS: Array<{
  value: StudyReviewMilestoneEvery;
  label: string;
}> = [
  { value: 3, label: '每 3 题' },
  { value: 4, label: '每 4 题（推荐）' },
  { value: 5, label: '每 5 题' },
  { value: 0, label: '关闭提醒' },
];

export const DataAndStudySettingsSection: React.FC<DataAndStudySettingsSectionProps> = ({
  appVersion,
  updateInfo,
  checkingUpdate,
  updateStatusMsg,
  onManualCheckUpdate,
}) => {
  const { db, updateSettings, importBackupData } = useStore();
  const { studentProfile, appearance } = db.settings;
  const effAppearance = normalizeAppearance(appearance);
  const t = getDict(effAppearance.language);

  const [dataPath, setDataPath] = useState('');
  const [dataDirMsg, setDataDirMsg] = useState('');
  const [backupIncludeKeys, setBackupIncludeKeys] = useState(false);
  const [backupPending, setBackupPending] = useState<{
    filename: string;
    data: WarmLampDatabase;
    exportedAt?: number;
    includesApiKeys?: boolean;
    importSettings: boolean;
    importApiKeys: boolean;
  } | null>(null);
  const [backupMsg, setBackupMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmReplacePending, setConfirmReplacePending] = useState(false);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const [lanSyncOpen, setLanSyncOpen] = useState(false);

  useEffect(() => {
    getDataLocationLabel()
      .then(setDataPath)
      .catch(() => {});
  }, []);

  const handleExportBackup = () => {
    const json = createDatabaseBackupJson(db, { includeApiKeys: backupIncludeKeys });
    const stamp = new Date().toISOString().slice(0, 10);
    const filename = `ShuQian-Backup-${stamp}.json`;
    triggerFileDownload(filename, json, 'application/json;charset=utf-8');
    setBackupMsg({
      ok: true,
      text: `已导出完整备份「${filename}」（${backupIncludeKeys ? '含 API 密钥' : '已安全剔除密钥'}），可在手机端或另一台电脑导入合并。`,
    });
  };

  const handleBackupFileSelected = async (file: File | null | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseDatabaseBackup(text);
      if (!parsed.ok) {
        setBackupMsg({ ok: false, text: parsed.error });
        setBackupPending(null);
        return;
      }
      setBackupPending({
        filename: file.name,
        data: parsed.data,
        exportedAt: parsed.exportedAt,
        includesApiKeys: parsed.includesApiKeys,
        importSettings: false,
        importApiKeys: false,
      });
      setConfirmReplacePending(false);
      setBackupMsg(null);
    } catch {
      setBackupMsg({ ok: false, text: '读取备份文件失败，请重试。' });
    }
  };

  const handleApplyBackupImport = (mode: 'merge' | 'replace') => {
    if (!backupPending) return;
    const stats: MergeStats = importBackupData(backupPending.data, {
      mode,
      importSettings: backupPending.importSettings,
      importApiKeys: backupPending.importApiKeys,
    });
    setBackupPending(null);
    setConfirmReplacePending(false);
    setBackupMsg({
      ok: true,
      text: `${mode === 'merge' ? '已智能合并双端记录' : '已按备份恢复数据'}：书桌 ${stats.materials} 份 · 对话 ${stats.chats} 组 · 探索 ${stats.explorations} 项 · 模型 ${stats.models} 条 · 记忆 ${stats.memories} 条。`,
    });
  };

  const handleChooseDataDir = async () => {
    setDataDirMsg('');
    if (!window.warmlamp?.chooseDataDir) return;
    const res = await window.warmlamp.chooseDataDir();
    if (res.canceled) return;
    if (res.ok && res.path) {
      setDataPath(res.path);
      setDataDirMsg('已切换数据目录并同步当前学习记录。');
    } else if (res.error) {
      setDataDirMsg(res.error);
    }
  };

  const milestoneEvery: StudyReviewMilestoneEvery =
    db.settings.studyReview?.milestoneEvery === 0 ||
    db.settings.studyReview?.milestoneEvery === 3 ||
    db.settings.studyReview?.milestoneEvery === 4 ||
    db.settings.studyReview?.milestoneEvery === 5
      ? db.settings.studyReview.milestoneEvery
      : 4;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* 1. Student Profile, Teaching Pace & Desk Review Cadence */}
      <section
        className="wl-card wl-settings-card"
        style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 15 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <UserRound size={18} color="var(--ok)" />
          <strong style={{ fontSize: 16 }}>伴学档案与学习节奏</strong>
        </div>

        <div className="wl-settings-fields" style={{ gap: 12 }}>
          <div>
            <label
              htmlFor="wl-set-student-name"
              style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}
            >
              你的称呼
            </label>
            <input
              id="wl-set-student-name"
              className="wl-input"
              value={studentProfile.name}
              onChange={({ target: { value } }) =>
                updateSettings((prev) => ({
                  ...prev,
                  studentProfile: { ...prev.studentProfile, name: value },
                }))
              }
            />
          </div>
          <div>
            <label
              htmlFor="wl-set-student-stage"
              style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}
            >
              当前学习阶段（决定讲解深浅与比喻风格）
            </label>
            <select
              id="wl-set-student-stage"
              className="wl-select"
              value={studentProfile.stage}
              onChange={({ target: { value } }) =>
                updateSettings((prev) => ({
                  ...prev,
                  studentProfile: {
                    ...prev.studentProfile,
                    stage: value as StudentProfile['stage'],
                  },
                }))
              }
            >
              {(['初中', '高中', '大学', '考研/考证', '自学/通用'] as const).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            padding: '12px 14px',
            borderRadius: 12,
            background: 'var(--card-bg-sub)',
            border: '1px solid var(--rule-soft)',
          }}
        >
          <div className="wl-setting-seg-row" style={{ justifyContent: 'space-between', width: '100%' }}>
            <strong style={{ fontSize: 14 }}>讲解节奏与科普深度</strong>
            <div className="wl-seg-group wl-seg-wrap" data-seg-cols="3" role="group" aria-label="讲解节奏与科普深度">
              {(
                [
                  { id: 'auto', label: '按场景自动' },
                  { id: 'deep', label: '全部科普深讲' },
                  { id: 'compact', label: '全部小步互动' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`wl-seg-btn ${(db.settings.teachingDepth || 'auto') === opt.id ? 'active' : ''}`}
                  style={{ padding: '4px 10px', fontSize: 12.5 }}
                  onClick={() =>
                    updateSettings((prev) => ({
                      ...prev,
                      teachingDepth: opt.id,
                    }))
                  }
                >
                  {(db.settings.teachingDepth || 'auto') === opt.id && (
                    <SpringPillBg layoutId="wl-seg-study-depth" />
                  )}
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.5 }}>
            默认「按场景自动」：书桌刷题保持精炼高效、直击得分点；自由探索默认切换到「深度科普漫游」，先连贯讲透概念渊源与典故，讲完后附带顺势引导问答与多候选选项帮记忆，不半路打断思路（自由探索顶部栏也可随时一键切换）。
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            padding: '12px 14px',
            borderRadius: 12,
            background: 'var(--card-bg-sub)',
            border: '1px solid var(--rule-soft)',
          }}
        >
          <div className="wl-setting-seg-row" style={{ justifyContent: 'space-between', width: '100%' }}>
            <strong style={{ fontSize: 14 }}>书桌阶段回顾频率</strong>
            <div className="wl-seg-group wl-seg-wrap" data-seg-cols="2" role="group" aria-label="书桌阶段回顾频率">
              {REVIEW_MILESTONE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`wl-seg-btn ${milestoneEvery === opt.value ? 'active' : ''}`}
                  style={{ padding: '4px 10px', fontSize: 12.5 }}
                  onClick={() =>
                    updateSettings((prev) => ({
                      ...prev,
                      studyReview: { milestoneEvery: opt.value },
                    }))
                  }
                >
                  {milestoneEvery === opt.value && (
                    <SpringPillBg layoutId="wl-seg-study-cadence" />
                  )}
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.5 }}>
            在书桌伴学室每连续掌握设定题数后，温和弹出一次可随时跳过的「1 分钟阶段巩固小测」，穿插辨析近期易混考点。
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            padding: '12px 14px',
            borderRadius: 12,
            background: 'var(--card-bg-sub)',
            border: '1px solid var(--rule-soft)',
          }}
        >
          <label style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={db.settings.academicVerification?.enabled !== false}
              onChange={({ target: { checked } }) =>
                updateSettings((prev) => ({
                  ...prev,
                  academicVerification: { enabled: checked },
                }))
              }
            />
            <ShieldCheck size={16} color="var(--ok)" />
            <span>学术来源考据与联网交叉核验（推荐开启）</span>
          </label>
          <div style={{ fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.5, paddingLeft: 24 }}>
            讲题或自由探索涉及具体理论、定律、经典实验与人物时，舒芊会自动附上可折叠来源考据卡，并通过 OpenAlex 学术库与中文维基百科一键交叉核验，降低 AI 幻觉风险。
          </div>
        </div>
      </section>

      {/* 2. LAN Sync, Backup Export/Import & Data Directory */}
      <section
        className="wl-card wl-settings-card"
        style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 14 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <QrCode size={18} color="var(--accent)" />
          <strong style={{ fontSize: 16 }}>跨端同步、备份与本地数据存储</strong>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            padding: '13px 14px',
            borderRadius: 12,
            background: 'var(--card-bg-sub)',
            border: '1px solid var(--rule)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 14 }}>跨设备数据备份与智能合并（电脑 ↔ 手机）</strong>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--ink-2)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={backupIncludeKeys}
                onChange={(e) => setBackupIncludeKeys(e.target.checked)}
              />
              <span>导出时包含 API 密钥</span>
            </label>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="wl-btn wl-btn-primary wl-btn-sm"
              onClick={() => setLanSyncOpen(true)}
            >
              <QrCode size={14} />
              <span>局域网 Wi-Fi 扫码同步</span>
            </button>
            <button type="button" className="wl-btn wl-btn-soft wl-btn-sm" onClick={handleExportBackup}>
              <Download size={14} />
              <span>导出完整备份 (.json)</span>
            </button>
            <button
              type="button"
              className="wl-btn wl-btn-ghost wl-btn-sm"
              onClick={() => backupInputRef.current?.click()}
            >
              <UploadCloud size={14} />
              <span>导入备份合并 / 恢复</span>
            </button>
            <input
              ref={backupInputRef}
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              onChange={(e) => {
                void handleBackupFileSelected(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </div>

          {backupPending && (
            <div
              style={{
                padding: '11px 12px',
                borderRadius: 11,
                background: 'var(--sheet)',
                border: '1.5px solid var(--accent-border)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ fontSize: 12.8, fontWeight: 600 }}>
                准备导入「{backupPending.filename}」：含书桌{' '}
                <span className="wl-mono-num">{backupPending.data.materials.length}</span> 份、对话{' '}
                <span className="wl-mono-num">{(backupPending.data.chats || []).length}</span> 组、探索{' '}
                <span className="wl-mono-num">{backupPending.data.explorations.length}</span> 项、模型{' '}
                <span className="wl-mono-num">{backupPending.data.mentalModels.length}</span> 条、记忆{' '}
                <span className="wl-mono-num">{(backupPending.data.learnerMemories || []).length}</span> 条
              </div>
              <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12.5, color: 'var(--ink-2)' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={backupPending.importSettings}
                    onChange={(e) =>
                      setBackupPending((p) => (p ? { ...p, importSettings: e.target.checked } : p))
                    }
                  />
                  <span>同步外观与伴学设置</span>
                </label>
                {backupPending.includesApiKeys && (
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={backupPending.importApiKeys}
                      onChange={(e) =>
                        setBackupPending((p) => (p ? { ...p, importApiKeys: e.target.checked } : p))
                      }
                    />
                    <span>覆盖导入其中的 API 密钥</span>
                  </label>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="wl-btn wl-btn-primary wl-btn-sm"
                  onClick={() => handleApplyBackupImport('merge')}
                >
                  智能合并到当前设备（推荐）
                </button>
                {!confirmReplacePending ? (
                  <button
                    type="button"
                    className="wl-btn wl-btn-ghost wl-btn-sm"
                    onClick={() => setConfirmReplacePending(true)}
                  >
                    全量覆盖恢复
                  </button>
                ) : (
                  <button
                    type="button"
                    className="wl-btn wl-btn-sm"
                    style={{ background: 'var(--err)', color: '#fff', borderColor: 'transparent' }}
                    onClick={() => handleApplyBackupImport('replace')}
                  >
                    确认覆盖当前全部学习记录（不可撤销）
                  </button>
                )}
                <button
                  type="button"
                  className="wl-btn wl-btn-ghost wl-btn-sm"
                  onClick={() => {
                    setBackupPending(null);
                    setConfirmReplacePending(false);
                  }}
                >
                  取消
                </button>
              </div>
            </div>
          )}

          {backupMsg && (
            <div style={{ fontSize: 12.5, fontWeight: 600, color: backupMsg.ok ? 'var(--ok)' : 'var(--err)' }}>
              {backupMsg.text}
            </div>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '12px 14px',
            borderRadius: 12,
            background: 'var(--card-bg-sub)',
            border: '1px solid var(--rule-soft)',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ fontSize: 13, color: 'var(--ink-2)' }}>
            <Sparkles size={13} style={{ display: 'inline', marginRight: 5 }} />
            {t.dataLocationPrefix}
            <code style={{ fontSize: 12.5 }}>{dataPath || 'Local Storage'}</code>
          </div>
          {isDesktopElectron() && window.warmlamp && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {window.warmlamp.chooseDataDir && (
                <button
                  type="button"
                  className="wl-btn wl-btn-soft wl-btn-sm"
                  onClick={() => void handleChooseDataDir()}
                >
                  <FolderCog size={14} />
                  <span>{t.changeDataDirBtn}</span>
                </button>
              )}
              <button
                type="button"
                className="wl-btn wl-btn-ghost wl-btn-sm"
                onClick={() => window.warmlamp?.openDataFolder()}
              >
                <FolderOpen size={14} />
                <span>{t.openDataDirBtn}</span>
              </button>
            </div>
          )}
        </div>
        {dataDirMsg && (
          <div style={{ fontSize: 12.5, color: 'var(--ok)', fontWeight: 600 }}>{dataDirMsg}</div>
        )}
      </section>

      {/* 3. Gentle GitHub Releases Update Check */}
      <section className="wl-card wl-settings-card wl-version-card" style={{ padding: '16px 20px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 14 }}>版本与更新检查</strong>
            <span className="wl-version-badge wl-mono-num">v{appVersion}</span>
            {updateInfo?.hasUpdate && (
              <span className="wl-version-new-pill wl-mono-num">
                可更新至 v{updateInfo.latestVersion}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="wl-btn wl-btn-soft wl-btn-sm"
              disabled={checkingUpdate}
              onClick={() => void onManualCheckUpdate()}
            >
              {checkingUpdate ? <Loader2 size={13} className="wl-spin" /> : <RefreshCw size={13} />}
              <span>{checkingUpdate ? '正在检查…' : '检查更新'}</span>
            </button>
            <button
              type="button"
              className="wl-btn wl-btn-ghost wl-btn-sm"
              onClick={() => openSafeExternalUrl(updateInfo?.releaseUrl || SHUQIAN_RELEASES_PAGE_URL)}
            >
              <ExternalLink size={13} />
              <span>GitHub Releases</span>
            </button>
          </div>
        </div>
        <div style={{ fontSize: 12.4, color: 'var(--ink-2)', lineHeight: 1.55 }}>
          {updateStatusMsg ? (
            <span>{updateStatusMsg}</span>
          ) : updateInfo?.hasUpdate ? (
            <span>
              检测到新版本 <strong className="wl-mono-num">v{updateInfo.latestVersion}</strong>
              {updateInfo.releaseNotes
                ? `：${updateInfo.releaseNotes}`
                : '，可按需前往 GitHub Releases 下载安装包。'}
            </span>
          ) : (
            <span>启动时每 12 小时静默核对一次 GitHub Releases，无弹窗打扰；离线环境下完全静默。</span>
          )}
        </div>
      </section>

      <LanSyncModal open={lanSyncOpen} onClose={() => setLanSyncOpen(false)} />
    </div>
  );
};
