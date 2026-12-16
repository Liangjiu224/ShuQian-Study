import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Play,
  Sparkles,
  Zap,
} from './ShuQianIcons';
import { completeChatOnce } from '../core/ai/client';
import { MAIN_API_PRESETS, VISION_API_PRESETS } from '../core/ai/presets';
import { openSafeExternalUrl } from '../core/ai/safe-links';
import { useStore } from '../core/store/store';
import type { ProviderConfig } from '../core/types';

export type QuickStartProviderId = 'zhipu' | 'modelscope' | 'siliconflow' | 'ollama';

export interface QuickStartOption {
  id: QuickStartProviderId;
  title: string;
  tag: string;
  desc: string;
  model: string;
  baseUrl: string;
  consoleUrl?: string;
  needsKey: boolean;
  keyHint: string;
}

export const FREE_QUICKSTART_OPTIONS: QuickStartOption[] = [
  {
    id: 'zhipu',
    title: '智谱清言',
    tag: '首选免费',
    desc: 'GLM-4-Flash 文本与 GLM-4V-Flash 识图均免费，国内直连',
    model: 'glm-4-flash',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    consoleUrl: 'https://bigmodel.cn/usercenter/proj-mgmt/apikeys',
    needsKey: true,
    keyHint: '注册登录后在 API Keys 点「添加新的 API Key」复制粘贴即可',
  },
  {
    id: 'modelscope',
    title: '魔搭 ModelScope',
    tag: '每日 2000 次',
    desc: '每日免费调用 Qwen2.5-72B / DeepSeek-V3 等大模型',
    model: 'Qwen/Qwen2.5-72B-Instruct',
    baseUrl: 'https://api-inference.modelscope.cn/v1',
    consoleUrl: 'https://modelscope.cn/my/myaccesstoken',
    needsKey: true,
    keyHint: '绑定阿里云账号后，在访问令牌页新建并复制 SDK Token',
  },
  {
    id: 'siliconflow',
    title: '硅基流动',
    tag: '开源免费',
    desc: 'Qwen2.5-7B / GLM-4-9B 免费使用，响应稳定',
    model: 'Qwen/Qwen2.5-7B-Instruct',
    baseUrl: 'https://api.siliconflow.cn/v1',
    consoleUrl: 'https://cloud.siliconflow.cn/account/ak',
    needsKey: true,
    keyHint: '登录后在「API 密钥」新建一条密钥并粘贴到下方',
  },
  {
    id: 'ollama',
    title: '本机 Ollama',
    tag: '零密钥离线',
    desc: '无需注册和 API Key，直连本机 11434 端口离线模型',
    model: 'qwen2.5:7b',
    baseUrl: 'http://127.0.0.1:11434/v1',
    consoleUrl: 'https://ollama.com/download',
    needsKey: false,
    keyHint: '确保本机已启动 Ollama（如运行过 ollama run qwen2.5:7b）',
  },
];

const SAMPLE_VERIFY_QUESTION = '用两句话通俗解释：为什么冰块会浮在水面上？';

interface ApiQuickStartCardProps {
  variant: 'compact' | 'wizard';
  onOpenSettings?: () => void;
  onAppliedProvider?: (next: ProviderConfig) => void;
}

export const ApiQuickStartCard: React.FC<ApiQuickStartCardProps> = ({
  variant,
  onOpenSettings,
  onAppliedProvider,
}) => {
  const { db, updateSettings } = useStore();
  const [selectedId, setSelectedId] = useState<QuickStartProviderId>('zhipu');
  const [keyInput, setKeyInput] = useState('');
  const [savedTip, setSavedTip] = useState('');
  const [sampleLoading, setSampleLoading] = useState(false);
  const [sampleReply, setSampleReply] = useState<{
    ok: boolean;
    text: string;
    latencyMs?: number;
  } | null>(null);

  const activeProvider = db.settings.mainProvider;
  const activeReady =
    Boolean(activeProvider.apiKey.trim()) ||
    activeProvider.baseUrl.includes('127.0.0.1') ||
    activeProvider.baseUrl.includes('localhost');

  const option = FREE_QUICKSTART_OPTIONS.find((o) => o.id === selectedId) || FREE_QUICKSTART_OPTIONS[0];

  if (variant === 'compact') {
    return (
      <div className="wl-card wl-quickstart-compact" role="region" aria-label="30 秒免费模型上手引导">
        <div className="wl-quickstart-compact-main">
          <div className="wl-quickstart-compact-head">
            <span className="wl-tag ok">30 秒免费上手</span>
            <strong>还没配 AI 接口？三步启用永久免费模型</strong>
          </div>
          <div className="wl-quickstart-mini-steps">
            <span><b className="wl-mono-num">01</b> 选智谱 GLM-4-Flash / 魔搭 / 硅基流动或本机 Ollama</span>
            <span><b className="wl-mono-num">02</b> 粘贴免费密钥（Ollama 免填）</span>
            <span><b className="wl-mono-num">03</b> 一键试发示例题验通</span>
          </div>
        </div>
        {onOpenSettings && (
          <button type="button" className="wl-btn wl-btn-primary wl-btn-sm" onClick={onOpenSettings}>
            <Zap size={14} />
            <span>去 3 步快速配置</span>
          </button>
        )}
      </div>
    );
  }

  const handleSaveQuickStart = () => {
    const trimmedKey = keyInput.trim();
    if (option.needsKey && !trimmedKey) return;

    const presetId = option.id === 'ollama' ? 'custom' : option.id;
    const matchedPreset = MAIN_API_PRESETS.find((p) => p.id === presetId);
    const nextMain: ProviderConfig = {
      presetId,
      name: option.id === 'ollama' ? '本机 Ollama' : matchedPreset?.name || option.title,
      baseUrl: option.baseUrl,
      apiKey: option.needsKey ? trimmedKey : '',
      model: option.model,
      temperature: db.settings.mainProvider.temperature ?? 0.4,
    };

    updateSettings((prev) => {
      const nextSavedMain = {
        ...(prev.savedMainProviders || {}),
        [presetId]: {
          baseUrl: nextMain.baseUrl,
          apiKey: nextMain.apiKey,
          model: nextMain.model,
          temperature: nextMain.temperature,
        },
      };
      // For Zhipu, auto-sync free GLM-4V-Flash vision model if vision isn't configured yet
      const syncZhipuVision = option.id === 'zhipu' && !prev.visionProvider.apiKey.trim();
      const zhipuVisionPreset = VISION_API_PRESETS.find((v) => v.id === 'zhipu-vision');
      const nextVision = syncZhipuVision
        ? {
            ...prev.visionProvider,
            enabled: true,
            sameAsMain: false,
            presetId: 'zhipu-vision',
            name: zhipuVisionPreset?.name || '智谱 GLM-4V-Flash（免费识图）',
            baseUrl: zhipuVisionPreset?.baseUrl || 'https://open.bigmodel.cn/api/paas/v4',
            apiKey: trimmedKey,
            model: zhipuVisionPreset?.defaultModel || 'glm-4v-flash',
          }
        : prev.visionProvider;
      const nextSavedVision = syncZhipuVision
        ? {
            ...(prev.savedVisionProviders || {}),
            'zhipu-vision': {
              baseUrl: nextVision.baseUrl,
              apiKey: nextVision.apiKey,
              model: nextVision.model,
            },
          }
        : prev.savedVisionProviders;

      return {
        ...prev,
        mainProvider: nextMain,
        savedMainProviders: nextSavedMain,
        visionProvider: nextVision,
        savedVisionProviders: nextSavedVision,
      };
    });

    onAppliedProvider?.(nextMain);
    setSavedTip(
      option.id === 'zhipu'
        ? '已启用智谱 GLM-4-Flash（同步开启免费 GLM-4V-Flash 识图），点击下方第 3 步立即验通！'
        : `已启用 ${nextMain.name}（${nextMain.model}），点击下方第 3 步立即验通！`
    );
    setSampleReply(null);
  };

  const handleRunSampleQuestion = async () => {
    if (!activeReady || sampleLoading) return;
    setSampleLoading(true);
    setSampleReply(null);
    const startAt = Date.now();
    try {
      const reply = await completeChatOnce({
        provider: activeProvider,
        maxTokens: 180,
        messages: [
          {
            role: 'system',
            content: '你是温润简洁的学习伙伴「舒芊」，请用两句话清晰直白地回答问题，不要寒暄。',
          },
          { role: 'user', content: SAMPLE_VERIFY_QUESTION },
        ],
      });
      setSampleReply({
        ok: true,
        text: reply.trim() || '连接成功，模型已正常回复。',
        latencyMs: Date.now() - startAt,
      });
    } catch (err) {
      setSampleReply({
        ok: false,
        text: (err as Error)?.message || '试跑失败，请检查密钥或本机服务地址。',
      });
    } finally {
      setSampleLoading(false);
    }
  };

  return (
    <section className="wl-card wl-quickstart-wizard" aria-label="30 秒免费模型上手引导">
      <div className="wl-quickstart-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Sparkles size={17} color="var(--accent)" />
          <strong style={{ fontSize: 15.5 }}>30 秒零门槛免费上手引导</strong>
          <span className="wl-tag ok">无需信用卡 · 国内直连</span>
        </div>
        <span style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>
          优先推荐智谱免费模型，也可一键切本机 Ollama
        </span>
      </div>

      <div className="wl-quickstart-steps">
        {/* Step 01 */}
        <div className="wl-quickstart-step">
          <div className="wl-quickstart-step-title">
            <span className="wl-quickstart-num">01</span>
            <span>选一个免费平台</span>
          </div>
          <div className="wl-quickstart-options">
            {FREE_QUICKSTART_OPTIONS.map((item) => {
              const selected = item.id === selectedId;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`wl-quickstart-opt ${selected ? 'selected' : ''}`}
                  onClick={() => {
                    setSelectedId(item.id);
                    setSavedTip('');
                  }}
                >
                  <div className="wl-quickstart-opt-top">
                    <strong>{item.title}</strong>
                    <span className="wl-tag ok" style={{ fontSize: 10.5, padding: '1px 6px' }}>
                      {item.tag}
                    </span>
                  </div>
                  <span className="wl-quickstart-opt-desc">{item.desc}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 02 */}
        <div className="wl-quickstart-step">
          <div className="wl-quickstart-step-title">
            <span className="wl-quickstart-num">02</span>
            <span>{option.needsKey ? `领取并粘贴 ${option.title} 密钥` : '一键连接本机 Ollama'}</span>
            {option.consoleUrl && (
              <button
                type="button"
                className="wl-btn wl-btn-ghost wl-btn-xs"
                style={{ marginLeft: 'auto' }}
                onClick={() => openSafeExternalUrl(option.consoleUrl!)}
              >
                <span>{option.needsKey ? '打开免费领 Key 页' : '下载 Ollama'}</span>
                <ExternalLink size={12} />
              </button>
            )}
          </div>
          <p className="wl-quickstart-hint">{option.keyHint}</p>
          <div className="wl-quickstart-input-row">
            {option.needsKey ? (
              <input
                type="password"
                className="wl-input"
                style={{ flex: '1 1 240px', padding: '8px 12px', fontSize: 13.5 }}
                placeholder={`在此粘贴 ${option.title} 的 API Key…`}
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
              />
            ) : (
              <div className="wl-quickstart-local-pill">
                <code style={{ fontSize: 12.5 }}>{option.baseUrl}</code>
                <span>·</span>
                <code style={{ fontSize: 12.5 }}>{option.model}</code>
              </div>
            )}
            <button
              type="button"
              className="wl-btn wl-btn-primary wl-btn-sm"
              disabled={option.needsKey && !keyInput.trim()}
              onClick={handleSaveQuickStart}
            >
              <Check size={14} />
              <span>{option.needsKey ? '保存并启用' : '启用本机 Ollama'}</span>
            </button>
          </div>
          {savedTip && (
            <div className="wl-quickstart-saved">
              <CheckCircle2 size={14} />
              <span>{savedTip}</span>
            </div>
          )}
        </div>

        {/* Step 03 */}
        <div className="wl-quickstart-step">
          <div className="wl-quickstart-step-title">
            <span className="wl-quickstart-num">03</span>
            <span>一键发示例题，确认伴学通畅</span>
          </div>
          <div className="wl-quickstart-verify-row">
            <span className="wl-quickstart-sample-q">示例题：「{SAMPLE_VERIFY_QUESTION}」</span>
            <button
              type="button"
              className="wl-btn wl-btn-soft wl-btn-sm"
              disabled={!activeReady || sampleLoading}
              onClick={() => void handleRunSampleQuestion()}
            >
              {sampleLoading ? <Loader2 size={14} className="wl-pulse" /> : <Play size={13} />}
              <span>{sampleLoading ? '正在试发…' : activeReady ? '立即试发验证' : '请先完成第 2 步'}</span>
            </button>
          </div>
          {sampleReply && (
            <div className={`wl-quickstart-reply ${sampleReply.ok ? 'is-ok' : 'is-err'}`} role="status">
              <div className="wl-quickstart-reply-head">
                <strong>{sampleReply.ok ? '已通畅 · 舒芊示例回复' : '连接未通过'}</strong>
                {sampleReply.latencyMs !== undefined && (
                  <span className="wl-mono-num">{sampleReply.latencyMs} ms</span>
                )}
              </div>
              <p>{sampleReply.text}</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
