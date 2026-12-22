import React from 'react';
import { KeyRound, Palette, Type, UserRound, Volume2 } from '../ShuQianIcons';
import { SettingsSectionId } from '../../core/types';

export interface SettingsSectionMeta {
  id: SettingsSectionId;
  title: string;
  mobileTitle: string;
  subtitle: string;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number; color?: string }>;
}

export const SETTINGS_SECTIONS: SettingsSectionMeta[] = [
  {
    id: 'appearance',
    title: '外观与氛围',
    mobileTitle: '外观',
    subtitle: '风格方案、8 套日夜主题、磨砂与壁纸配色',
    icon: Palette,
  },
  {
    id: 'typography',
    title: '阅读与排版',
    mobileTitle: '排版',
    subtitle: '8 款字体、字号字重、护眼对比度与版式',
    icon: Type,
  },
  {
    id: 'api',
    title: 'AI 模型与识题',
    mobileTitle: '模型',
    subtitle: '主力模型密钥、30 秒免费引导与试卷识题',
    icon: KeyRound,
  },
  {
    id: 'voice',
    title: '语音朗读',
    mobileTitle: '语音',
    subtitle: '离线神经语音包、云端 TTS 与外语注音',
    icon: Volume2,
  },
  {
    id: 'data',
    title: '伴学与数据',
    mobileTitle: '伴学与数据',
    subtitle: '学习阶段、回顾频率、扫码同步与本地备份',
    icon: UserRound,
  },
];

export interface SettingsSearchItem {
  id: string;
  section: SettingsSectionId;
  title: string;
  keywords: string;
}

export const SETTINGS_SEARCH_INDEX: SettingsSearchItem[] = [
  {
    id: 'ui-layout',
    section: 'appearance',
    title: '界面风格方案',
    keywords: '经典手账 清爽留白 风格 布局 layout classic clean4a',
  },
  {
    id: 'theme-presets',
    section: 'appearance',
    title: '主题画面（日 / 夜 8 款）',
    keywords: '主题 日间 夜读 书院植物手账 海盐奶油晴空 森光书窗 小王子 宇宙星空 深海蓝鲸 仲夏月野 恢复默认 theme',
  },
  {
    id: 'frosted-glass',
    section: 'appearance',
    title: '全局磨砂玻璃',
    keywords: '磨砂 玻璃 轻雾 柔砂 关闭 毛玻璃 景深 frosted glass blur',
  },
  {
    id: 'opacity-motion',
    section: 'appearance',
    title: '卡片透光度与背景显色',
    keywords: '透光 透明 卡片透光度 背景显色度 动态画卷 静态画面 背景形态 动效 枝叶 蓝鲸',
  },
  {
    id: 'custom-wallpaper',
    section: 'appearance',
    title: '自定义壁纸裁剪与智能配色',
    keywords: '壁纸 自定义 裁切 裁剪 上传图片 智能配色 调色盘 个人主题 预设 wallpaper custom',
  },
  {
    id: 'font-family',
    section: 'typography',
    title: '字体选择（8 款实时预览）',
    keywords: '字体 霞鹜文楷 思源宋体 思源黑体 微软雅黑 仿宋 幼圆 等线 系统默认 font',
  },
  {
    id: 'font-scale-weight',
    section: 'typography',
    title: '字号与字重',
    keywords: '字号 大小 标准 舒适 宽松 大字 字重 粗细 纤细 常规 适中 偏粗 300 400 500 600',
  },
  {
    id: 'text-contrast',
    section: 'typography',
    title: '护眼对比度',
    keywords: '对比度 护眼 柔和 标准清晰 高对比 极锐 contrast',
  },
  {
    id: 'card-geometry',
    section: 'typography',
    title: '边角、边框与内容宽度',
    keywords: '边角 圆角 方角 边框 细边 清晰描边 手账浓边 内容宽度 宽松 铺满',
  },
  {
    id: 'transition-explore-hints',
    section: 'typography',
    title: '界面与切页动效及探索灵感示例',
    keywords: '界面 切页 渐入 动效 动画 抽屉 弹窗 侧栏 原题 时长 280ms 480ms 680ms 轻快 柔和 慢涌 探索灵感 推荐词 隐藏',
  },
  {
    id: 'quick-start-clipboard',
    section: 'api',
    title: '30 秒免费模型引导与剪贴板识别',
    keywords: '免费 引导 30秒 示例题 剪贴板 粘贴 key',
  },
  {
    id: 'main-provider',
    section: 'api',
    title: '主力伴学 API 与密钥测通',
    keywords: 'api key base url model 主力模型 deepseek 智谱 glm 魔搭 硅基流动 ollama openai 测试连接 保存',
  },
  {
    id: 'vision-ocr',
    section: 'api',
    title: '试卷图片识题通道（OCR / 视觉模型）',
    keywords: '识题 识图 ocr 视觉 模型 拍照 试卷 glm-4v gemini 本地离线 双通道',
  },
  {
    id: 'voice-studio',
    section: 'voice',
    title: '语音朗读与外语双轨配置',
    keywords: '语音 朗读 tts 语速 音量 离线 语音包 sherpa kokoro supertonic azure openai gemini 外语 注音 假名 缓存',
  },
  {
    id: 'student-profile-depth',
    section: 'data',
    title: '学习档案与讲解节奏深度',
    keywords: '称呼 学习阶段 初中 高中 大学 考研 自学 讲解节奏 科普深度 自动 深讲 小步 学术考据 维基',
  },
  {
    id: 'study-review-frequency',
    section: 'data',
    title: '书桌阶段回顾频率',
    keywords: '阶段回顾 回顾频率 穿插小测 巩固 每3题 每4题 每5题 关闭提醒 书桌',
  },
  {
    id: 'lan-sync-backup',
    section: 'data',
    title: '局域网扫码同步与备份恢复',
    keywords: '同步 局域网 wifi 二维码 扫码 手机 备份 导出 导入 合并 恢复 json 数据目录 文件夹',
  },
  {
    id: 'version-update',
    section: 'data',
    title: '版本与更新检查',
    keywords: '版本 更新 检查更新 github releases v3',
  },
];

export interface SettingsSearchResult {
  queryNormalized: string;
  matchingSections: SettingsSectionId[];
  sectionMatchCounts: Record<SettingsSectionId, number>;
  matchedItems: SettingsSearchItem[];
  firstSection: SettingsSectionId | null;
}

export function filterSettingsSearch(query: string): SettingsSearchResult {
  const queryNormalized = query.trim().toLowerCase();
  const emptyCounts: Record<SettingsSectionId, number> = {
    appearance: 0,
    typography: 0,
    api: 0,
    voice: 0,
    data: 0,
  };
  if (!queryNormalized) {
    return {
      queryNormalized: '',
      matchingSections: SETTINGS_SECTIONS.map((s) => s.id),
      sectionMatchCounts: emptyCounts,
      matchedItems: [],
      firstSection: null,
    };
  }
  const tokens = queryNormalized.split(/\s+/).filter(Boolean);
  const matchedItems = SETTINGS_SEARCH_INDEX.filter((item) => {
    const haystack = `${item.title} ${item.keywords}`.toLowerCase();
    return tokens.every((tok) => haystack.includes(tok));
  });

  const sectionMatchCounts: Record<SettingsSectionId, number> = { ...emptyCounts };
  for (const item of matchedItems) {
    sectionMatchCounts[item.section] += 1;
  }

  const matchingSections = SETTINGS_SECTIONS.map((s) => s.id).filter(
    (id) => sectionMatchCounts[id] > 0
  );

  return {
    queryNormalized,
    matchingSections,
    sectionMatchCounts,
    matchedItems,
    firstSection: matchingSections[0] ?? null,
  };
}

export function resolveSectionOnSearch(
  currentSection: SettingsSectionId,
  query: string
): SettingsSectionId {
  const res = filterSettingsSearch(query);
  if (!res.queryNormalized || !res.firstSection) return currentSection;
  if (res.sectionMatchCounts[currentSection] > 0) return currentSection;
  return res.firstSection;
}

export async function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('无法读取所选图片文件'));
    reader.readAsDataURL(file);
  });
}

export function isHexDark(hex: string): boolean {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return false;
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.36;
}

function toHexByte(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
}

function rgbTupleToHex(r: number, g: number, b: number): string {
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`.toUpperCase();
}

/**
 * Extracts a harmonious 5-color custom theme palette (paper, sheet, accent, ink, border)
 * directly from an uploaded local wallpaper image via a tiny offscreen canvas.
 */
export async function extractPaletteFromImage(dataUrl: string): Promise<{
  paper: string;
  sheet: string;
  accent: string;
  ink: string;
  border: string;
} | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const size = 36;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;

        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let count = 0;
        let bestAccent: [number, number, number] = [180, 96, 62];
        let bestAccentScore = -1;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          rSum += r;
          gSum += g;
          bSum += b;
          count++;
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
          const sat = max === 0 ? 0 : (max - min) / max;
          const lumScore = 1 - Math.abs(lum - 0.52) * 1.4;
          const score = sat * Math.max(0.2, lumScore);
          if (score > bestAccentScore && max - min > 26) {
            bestAccentScore = score;
            bestAccent = [r, g, b];
          }
        }

        const avgR = rSum / Math.max(1, count);
        const avgG = gSum / Math.max(1, count);
        const avgB = bSum / Math.max(1, count);
        const avgLum = (0.2126 * avgR + 0.7152 * avgG + 0.0722 * avgB) / 255;
        const isDarkPhoto = avgLum < 0.46;

        const mix = (a: [number, number, number], b: [number, number, number], w: number): [number, number, number] => [
          a[0] + (b[0] - a[0]) * w,
          a[1] + (b[1] - a[1]) * w,
          a[2] + (b[2] - a[2]) * w,
        ];

        const paperRgb = isDarkPhoto
          ? mix([avgR, avgG, avgB], [16, 22, 34], 0.58)
          : mix([avgR, avgG, avgB], [249, 245, 238], 0.72);
        const sheetRgb = isDarkPhoto
          ? mix(paperRgb, [36, 46, 66], 0.42)
          : mix(paperRgb, [255, 253, 249], 0.75);
        const accentRgb = isDarkPhoto
          ? mix(bestAccent, [248, 222, 152], 0.28)
          : mix(bestAccent, [92, 62, 42], 0.16);
        const inkRgb: [number, number, number] = isDarkPhoto ? [240, 244, 251] : [42, 38, 35];
        const borderRgb = isDarkPhoto
          ? mix(accentRgb, [206, 218, 240], 0.45)
          : mix(accentRgb, [120, 108, 96], 0.48);

        resolve({
          paper: rgbTupleToHex(...paperRgb),
          sheet: rgbTupleToHex(...sheetRgb),
          accent: rgbTupleToHex(...accentRgb),
          ink: rgbTupleToHex(...inkRgb),
          border: rgbTupleToHex(...borderRgb),
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}
