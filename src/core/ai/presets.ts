import { AppSettings } from '../types';
import { isMobileNative } from '../platform';
import { MOBILE_DEFAULT_APPEARANCE } from '../theme/themes';

export interface ApiPreset {
  id: string;
  name: string;
  badge?: string;
  isFree?: boolean;
  domestic?: boolean;
  supportsOAuthPkce?: boolean;
  consoleUrl?: string;
  consoleLabel?: string;
  freeQuota?: string;
  freeSteps?: string[];
  baseUrl: string;
  defaultModel: string;
  models: string[];
  supportsVision?: boolean;
  hint: string;
}

export const MAIN_API_PRESETS: ApiPreset[] = [
  {
    id: 'deepseek',
    name: 'DeepSeek 官方',
    badge: '速度最快 · 首选推荐',
    isFree: false,
    domestic: true,
    consoleUrl: 'https://platform.deepseek.com/api_keys',
    consoleLabel: '前往 DeepSeek 控制台',
    freeQuota: '生成速度极快且按量计费极便宜（1 元约可讲上百道题），逻辑推理与中文板书质量极佳',
    freeSteps: [
      '打开 DeepSeek 开放平台登录后，在「API keys」中创建新密钥并复制。',
      '纯文本极强、响应最快；传试卷照片时可搭配免费智谱 GLM-4V-Flash 或本地离线 OCR。',
    ],
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    supportsVision: false,
    hint: '速度最快 · 首选推荐！逻辑严谨、中文讲解自然、生成极快。纯文本模型，传图片试卷会自动启用视觉渠道或本地离线 OCR。',
  },
  {
    id: 'zhipu',
    name: '智谱清言 BigModel',
    badge: '永久免费 · 零门槛',
    isFree: true,
    domestic: true,
    consoleUrl: 'https://bigmodel.cn/usercenter/proj-mgmt/apikeys',
    consoleLabel: '前往智谱领免费 Key',
    freeQuota: 'GLM-4-Flash 文本 & GLM-4V-Flash 识图均长期免费，国内直连无需代理',
    freeSteps: [
      '点击「前往智谱领免费 Key」打开官网，用手机号或微信快捷登录。',
      '在「API 密钥」页点击「添加新的 API Key」，起个名字如「舒芊」。',
      '复制生成的密钥回到舒芊，软件会自动识别并提示一键填入（免费模型已默认选好 glm-4-flash）。',
    ],
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-4-flash',
    models: ['glm-4-flash', 'glm-4-flash-250414', 'glm-4.5-flash', 'glm-4-plus'],
    supportsVision: false,
    hint: '零成本免费首选！glm-4-flash 长期永久免费，国内直连；还可复用同一个 Key 开启免费的 glm-4v-flash 识图。',
  },
  {
    id: 'modelscope',
    name: '魔搭社区 ModelScope',
    badge: '每日 2000 次免费',
    isFree: true,
    domestic: true,
    consoleUrl: 'https://modelscope.cn/my/myaccesstoken',
    consoleLabel: '前往魔搭领免费 Token',
    freeQuota: '每日 2000 次免费推理调用（含 Qwen2.5-72B / DeepSeek-V3 等大模型），国内直连',
    freeSteps: [
      '点击「前往魔搭领免费 Token」，用阿里云 / 手机号登录后绑定阿里云账号（免费）。',
      '在「访问令牌」页面点击「新建访问令牌」，复制生成的 ms-... Token。',
      '切回舒芊点击一键填入，即可免费使用 Qwen2.5-72B / DeepSeek-V3 强力模型。',
    ],
    baseUrl: 'https://api-inference.modelscope.cn/v1',
    defaultModel: 'Qwen/Qwen2.5-72B-Instruct',
    models: [
      'Qwen/Qwen2.5-72B-Instruct',
      'Qwen/Qwen3-32B',
      'deepseek-ai/DeepSeek-V3',
      'deepseek-ai/DeepSeek-R1',
      'Qwen/Qwen2.5-Coder-32B-Instruct',
    ],
    supportsVision: false,
    hint: '阿里魔搭官方免费推理接口，每天赠送 2000 次免费额度，可白嫖 72B/DeepSeek-V3 级旗舰模型，非常适合重度伴学。',
  },
  {
    id: 'siliconflow',
    name: '硅基流动 SiliconFlow',
    badge: '免费开源模型 + 赠额',
    isFree: true,
    domestic: true,
    consoleUrl: 'https://cloud.siliconflow.cn/account/ak',
    consoleLabel: '前往硅基流动领免费 Key',
    freeQuota: 'Qwen2.5-7B / GLM-4-9B 等开源模型长期免费，新注册另送体验金',
    freeSteps: [
      '点击「前往硅基流动领免费 Key」，手机号验证码快速登录。',
      '在左侧「API 密钥」中点击「新建 API 密钥」并复制 sk-...。',
      '回到舒芊一键填入，默认选用的 Qwen2.5-7B-Instruct 免费稳定可用。',
    ],
    baseUrl: 'https://api.siliconflow.cn/v1',
    defaultModel: 'Qwen/Qwen2.5-7B-Instruct',
    models: [
      'Qwen/Qwen2.5-7B-Instruct',
      'Qwen/Qwen3-8B',
      'THUDM/GLM-4-9B-Chat',
      'deepseek-ai/DeepSeek-V3',
      'deepseek-ai/DeepSeek-R1',
    ],
    supportsVision: false,
    hint: '国内直连极速节点，Qwen2.5-7B / GLM-4-9B 免费无限次调用，且新用户常赠送体验额度可体验 DeepSeek-V3。',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter 全球聚合',
    badge: '全球多模型聚合 · 免费路由',
    isFree: true,
    domestic: false,
    supportsOAuthPkce: false,
    consoleUrl: 'https://openrouter.ai/keys',
    consoleLabel: '打开 OpenRouter 获取 Key',
    freeQuota: '提供免费模型额度；推荐默认 openrouter/free 自动路由当前在线免费模型',
    freeSteps: [
      '点击下方按钮打开 OpenRouter 密钥页面并登录（支持 Google / GitHub 登录）。',
      '点击 Create API Key 生成密钥（以 sk-or-v1- 开头），复制并粘贴到上方 API Key 输入框。',
      '默认模型 openrouter/free 会自动分配当前在线免费模型（也可手动挑选其他 :free 模型）。',
    ],
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openrouter/free',
    models: [
      'openrouter/free',
      'meta-llama/llama-3.3-70b-instruct:free',
      'qwen/qwen-2.5-72b-instruct:free',
      'deepseek/deepseek-chat-v3-0324:free',
    ],
    supportsVision: true,
    hint: '聚合全球主流模型接口，默认 openrouter/free 会自动路由至当前可用的免费模型（省去模型下线报错），适合海外网络环境下多模型对比。',
  },
  {
    id: 'gemini',
    name: 'Google Gemini (免费层)',
    badge: '免费额度 + 识图强',
    isFree: true,
    domestic: false,
    consoleUrl: 'https://aistudio.google.com/apikey',
    consoleLabel: '前往 AI Studio 领 Key',
    freeQuota: 'Google AI Studio 提供免费调用额度，同时支持高清识图与深度讲题',
    freeSteps: [
      '打开 Google AI Studio，点击「Create API key」即可免费生成 AIza... 或 AQ... 密钥。',
      '同时具备文本教学与数学公式识图能力（需网络可访问 Google）；若高峰遇 503 拥堵，可切换 gemini-3.6-flash 或 gemini-3.5-flash-lite。',
    ],
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-3.8-flash',
    models: ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'],
    supportsVision: true,
    hint: '同时支持深度教学与高精度试卷图片识题，Google AI Studio 附带免费额度。默认使用 gemini-3.8-flash；若高峰期排队拥堵 (503)，可点选 gemini-3.6-flash 或极速的 gemini-3.5-flash-lite。',
  },
  {
    id: 'custom',
    name: '自定义 / 本地 Ollama',
    badge: '任意兼容接口',
    isFree: true,
    domestic: true,
    baseUrl: 'http://127.0.0.1:11434/v1',
    defaultModel: 'qwen2.5:7b',
    models: ['qwen3:8b', 'qwen2.5:7b', 'deepseek-r1:8b'],
    supportsVision: false,
    hint: '支持任意兼容 OpenAI `/chat/completions` 格式的公益站、中转 API 或本机零费用 Ollama（如 http://127.0.0.1:11434/v1，密钥可留空）。',
  },
];

export const VISION_API_PRESETS: ApiPreset[] = [
  {
    id: 'zhipu-vision',
    name: '智谱 GLM-4V-Flash',
    badge: '永久免费识图',
    isFree: true,
    domestic: true,
    consoleUrl: 'https://bigmodel.cn/usercenter/proj-mgmt/apikeys',
    consoleLabel: '前往智谱领免费 Key',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-4v-flash',
    models: ['glm-4v-flash', 'glm-4.1v-thinking-flash', 'glm-4v-plus'],
    supportsVision: true,
    hint: '免费视觉模型！若主力老师也用智谱，可直接复用同一个免费 Key，实现零成本「识图 + 讲题」。',
  },
  {
    id: 'siliconflow-vision',
    name: '硅基流动 Qwen-VL',
    badge: '公式识图强',
    isFree: false,
    domestic: true,
    consoleUrl: 'https://cloud.siliconflow.cn/account/ak',
    consoleLabel: '前往硅基流动控制台',
    baseUrl: 'https://api.siliconflow.cn/v1',
    defaultModel: 'Qwen/Qwen2.5-VL-72B-Instruct',
    models: [
      'Qwen/Qwen2.5-VL-72B-Instruct',
      'Qwen/Qwen2.5-VL-32B-Instruct',
      'Qwen/Qwen2.5-VL-7B-Instruct',
    ],
    supportsVision: true,
    hint: '中文试卷排版与数学 LaTeX 公式识别准确度极高。',
  },
  {
    id: 'gemini-vision',
    name: 'Google Gemini 视觉',
    badge: '免费层 · 高精度',
    isFree: true,
    domestic: false,
    consoleUrl: 'https://aistudio.google.com/apikey',
    consoleLabel: '前往 AI Studio',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-3.8-flash',
    models: ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'],
    supportsVision: true,
    hint: '擅长手写笔记、复杂图表和整页 PDF 扫描件识题。',
  },
  {
    id: 'custom-vision',
    name: '自定义多模态视觉 API',
    baseUrl: '',
    defaultModel: 'gpt-4o-mini',
    models: [],
    supportsVision: true,
    hint: '填写任意支持 image_url 输入的 OpenAI 兼容视觉接口。',
  },
];

/**
 * Heuristically detects whether a clipboard string looks like an API key
 * for one of ShuQian's supported free/commercial providers.
 */
export function detectClipboardApiKey(raw: string): { key: string; hintProvider?: string } | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length < 18 || trimmed.length > 260 || /\s/.test(trimmed)) return null;
  if (/^sk-or-v1-[A-Za-z0-9_-]{20,}$/.test(trimmed)) {
    return { key: trimmed, hintProvider: 'openrouter' };
  }
  if (/^ms-[A-Za-z0-9_-]{20,}$/.test(trimmed)) {
    return { key: trimmed, hintProvider: 'modelscope' };
  }
  if (/^(?:AIza|AQ\.)[A-Za-z0-9._-]{25,}$/.test(trimmed)) {
    return { key: trimmed, hintProvider: 'gemini' };
  }
  if (/^[a-f0-9]{32}\.[A-Za-z0-9_-]{12,}$/.test(trimmed)) {
    return { key: trimmed, hintProvider: 'zhipu' };
  }
  if (/^sk-[A-Za-z0-9_-]{20,}$/.test(trimmed)) {
    return { key: trimmed };
  }
  return null;
}

export function createDefaultSettings(mobileOverride?: boolean): AppSettings {
  const useMobileDefaults = typeof mobileOverride === 'boolean' ? mobileOverride : isMobileNative();
  return {
    mainProvider: {
      presetId: 'deepseek',
      name: 'DeepSeek 官方',
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: '',
      model: 'deepseek-chat',
      temperature: 0.45,
    },
    visionProvider: {
      enabled: false,
      sameAsMain: false,
      presetId: 'zhipu-vision',
      name: '智谱 GLM-4V-Flash',
      baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
      apiKey: '',
      model: 'glm-4v-flash',
    },
    ocrMode: 'auto',
    studentProfile: {
      name: '同学',
      stage: '高中',
      pacePreference: 'gentle',
    },
    showOriginalImageByDefault: false,
    appearance: {
      ...MOBILE_DEFAULT_APPEARANCE,
      language: 'zh-CN',
      customColors: MOBILE_DEFAULT_APPEARANCE.customColors
        ? { ...MOBILE_DEFAULT_APPEARANCE.customColors }
        : {
            paper: '#F6EFE4',
            sheet: '#FFFCF6',
            accent: '#B4603E',
          },
    },
    speech: {
      provider: useMobileDefaults ? 'system' : 'local-neural',
      langMode: 'auto',
      rate: 0.7,
      volume: 0.9,
      furiganaPosition: 'inline',
      showInlineSpeakButtons: false,
      kokoroSid: 48,
      supertonicSid: 1,
      cloudProtocol: 'azure',
      azureRegion: 'eastus',
      azureKey: '',
      azureVoices: {
        'zh-CN': 'zh-CN-XiaoxiaoNeural',
        'ja-JP': 'ja-JP-NanamiNeural',
        'en-US': 'en-US-AriaNeural',
        'ko-KR': 'ko-KR-SunHiNeural',
        'ru-RU': 'ru-RU-SvetlanaNeural',
      },
      ttsBaseUrl: 'https://api.siliconflow.cn/v1',
      ttsApiKey: '',
      ttsModel: 'FunAudioLLM/CosyVoice2-0.5B',
      ttsVoice: 'FunAudioLLM/CosyVoice2-0.5B:anna',
      geminiTtsKey: '',
      geminiTtsVoice: 'Kore',
      enableDiskCache: true,
      preferredVoices: {},
    },
    memory: {
      enabled: true,
    },
    academicVerification: {
      enabled: true,
    },
    teachingDepth: 'auto',
    studyReview: {
      milestoneEvery: 4,
    },
  };
}
