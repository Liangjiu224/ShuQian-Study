# 舒芊 · ShuQian（暖灯伴学 WarmLamp）

面向学生与终身学习者的**跨平台 AI 视觉苏格拉底伴学软件**，采用留白书院 8px 栅格设计，支持 Windows 桌面端（Electron）与 Android 移动端（Capacitor）。

## 下载与使用

普通用户无需配置开发环境，直接前往本仓库的 [**Releases**](https://github.com/Liangjiu224/ShuQian-Study/releases) 页面下载最新 **v3.1.1** 安装包即可：

- **Windows 桌面版**：`ShuQian-Setup-3.1.1.exe`（原生 WPF 单文件安装程序）
- **Android 手机版**：`ShuQian-3.1.1-android.apk`（正式签名 APK）

> **隐私与密钥说明**：软件本身不包含任何内置 API 密钥。首次使用时，请在应用「设置」中填入你自己的模型 API Key（如 DeepSeek、硅基流动、智谱清言、Gemini 或本地 Ollama 等 OpenAI 兼容服务）；所有密钥与学习数据均仅保存在你的本地设备中，跨设备备份导出时也会自动剥离本地密钥。

## 界面预览

### 1. 主书桌与资料收录
留白书院风格的暖色调学习书桌，支持一次性收录多张试卷照片、PDF、Word、代码或纯文本，以等宽数字直观展示学习进度与思维模型本。

![主书桌与资料收录](./docs/screenshots/01-home.png)

### 2. 整卷体检报告
自动识题切分并输出「整卷体检报告」，梳理题型结构、审题策略、难度分布与学习建议，支持 AI 引导与期末速通两种模式。

![整卷体检报告](./docs/screenshots/02-material-diagnostic.png)

### 3. 苏格拉底讲题伴学室（原题对照 + 步进白板 + 划词并行追问）
左侧固定原题并随步骤高亮对应条件，中间以可翻页的步进 SVG 白板逐微步推进，右侧可随时划词弹出独立概念小卡而不打断主线思路。

![苏格拉底讲题伴学室](./docs/screenshots/03-study-room.png)

### 4. 思维模型与学习记忆库
将学通的解题框架与思维图解沉淀进「思维模型库」，支持一键回跳原题或探索微课，并结合记忆曲线随时检索与温习。

![思维模型与学习记忆库](./docs/screenshots/04-thinking-models.png)

## 核心特性

1. **五栏清晰架构与全库检索**：按「**书桌 | 自由探索 | 对话 | 思维模型 | 设置**」组织完整学习闭环；桌面端支持 `Ctrl/Cmd + K` 全局搜索资料、题目、探索微课、对话与思维模型，移动端内置分层返回手势。
2. **资料收录与后台整卷体检（书桌）**：支持上传试卷照片（PNG/JPG/WebP）、PDF（电子版与扫描版）、Word（`.docx`）、源码或纯文本；视觉大模型优先 + 本地免费离线 OCR（`tesseract.js`）兜底，后台自动切题并生成整卷体检报告。
3. **苏格拉底伴学室（原题锁定 + 步进白板 + 划词追问）**：讲题时原题固定对照、随步骤高亮对应条件；学前摸底自动匹配教法，每回合微步推进并配可翻页 SVG 白板，任意词句均可划词在侧栏展开独立概念小卡。
4. **自由探索（概念漫游 · 实例研学 · 系统学习路线）**：突破单题框架，围绕任意主题生成横向系统学习路线图或开放概念漫游，支持来源考据与侧栏追问。
5. **舒芊对话（多文档/多图融合 + 顺着问）**：支持在对话中同时上传多份文档（PDF/DOCX/代码）与图片协同提问，流式回答结束自动生成「顺着问」追问胶囊；支持「结合学习记忆 / 纯聊」切换，并可随时将深度问题一键转入自由探索。
6. **费曼复述、Markdown 导出与跨设备备份**：遮住原解析用自己的话做费曼复述，AI 绘制「你讲的模型 vs 修正模型」沉淀进思维模型库；支持将题目、探索、对话与模型导出为干净的 Markdown 笔记，并提供跨设备 `.json` 备份与智能合并。
7. **留白书院 8 套日/夜主题与双端适配**：完整保留 8 套日/夜背景主题（含手机竖版壁纸、透光与显色度自定义、字体字重调节），全站采用统一自绘单色线性 SVG 图标；兼容 DeepSeek、硅基流动、智谱清言、Gemini、OpenRouter 及本地 Ollama。

## 本地开发与构建

前置要求：Node.js 20+（构建 Android 安装包另需 JDK 21 与 Android SDK）。

```powershell
# 安装依赖
npm install

# 启动 Web 开发服务器
npm run dev

# 运行类型检查与单元测试
npm run typecheck
npm run test

# 构建前端与 Electron 桌面版，并启动桌面应用
npm run build
npm run start

# 一键构建 Windows 单文件安装程序 (输出至 release/ShuQian-Setup-<version>.exe)
npm run build:installer

# 同步前端产物并构建 Android Release APK (输出至 release/ShuQian-<version>-android.apk)
# 若需正式签名，请预先通过环境变量配置 SHUQIAN_KEYSTORE_PATH / SHUQIAN_KEYSTORE_PASS / SHUQIAN_KEY_ALIAS / SHUQIAN_KEY_PASS
npm run build:android
```

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源。
