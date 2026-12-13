# 舒芊 · ShuQian（暖灯伴学 WarmLamp）

面向学生群体的**简约治愈暖色调 AI 视觉苏格拉底伴学软件**，支持 Windows 桌面端（Electron）与 Android 移动端（Capacitor）。

## 下载与使用

普通用户无需配置开发环境，直接前往本仓库的 [**Releases**](https://github.com/Liangjiu224/ShuQian-Study/releases) 页面下载最新安装包即可：

- **Windows 桌面版**：`ShuQian-Setup-2.9.0.exe`（原生 WPF 单文件安装程序）
- **Android 手机版**：`ShuQian-2.9.0-android.apk`

> **隐私与密钥说明**：软件本身不包含任何内置 API 密钥。首次使用时，请在应用「设置」中填入你自己的模型 API Key（或配置本地 Ollama），所有密钥与学习数据均仅保存在你的本地设备中。

## 界面预览

### 1. 主书桌与资料收录
简约治愈的暖色调学习书桌，支持一次性收录多张试卷照片、PDF、Word 或纯文本，并直观展示学习进度与思维模型本。

![主书桌与资料收录](./docs/screenshots/01-home.png)

### 2. 整卷体检报告
自动识题切分并输出「整卷体检报告」，梳理题型结构、审题策略、难度分布与学习建议，支持 AI 引导与期末速通两种模式。

![整卷体检报告](./docs/screenshots/02-material-diagnostic.png)

### 3. 苏格拉底讲题伴学室（原题对照 + 步进白板 + 划词并行追问）
左侧固定原题并随步骤鹅黄高亮对应条件，中间以可翻页的步进 SVG 白板逐微步推进，右侧可随时划词弹出独立概念小卡而不打断主线思路。

![苏格拉底讲题伴学室](./docs/screenshots/03-study-room.png)

### 4. 思维模型与学习记忆库
将学通的解题框架与思维图解沉淀进「思维模型库」，结合记忆曲线随时检索与温习。

![思维模型与学习记忆库](./docs/screenshots/04-thinking-models.png)

## 核心特性

1. **资料收录与后台整卷评估**：支持上传试卷照片（PNG/JPG/WebP）、PDF（电子版与扫描版）、Word（`.docx`）或直接粘贴文本；后台自动识题切分并输出「整卷体检报告」（知识点图谱、题型口诀、难度与建议顺序）。
2. **双通道兼容 DeepSeek 与免费公益 API**：内置 DeepSeek、硅基流动、智谱清言（免费 `glm-4-flash` / `glm-4v-flash`）、OpenRouter、Gemini 与任意 OpenAI 兼容公益中转站预设；图片试卷支持**视觉大模型优先 + 本地免费离线 OCR (`tesseract.js`) 兜底**。
3. **原题锁定 + 15 秒学前摸底**：讲题时原题始终固定对照、随步骤自动鹅黄高亮对应条件；开讲前先点选摸底，自动匹配「零基础启蒙 / 概念→应用架桥 / 卡点突破」教法。
4. **反长难微步推进 + 边讲边画 + 划词并行追问**：每回合只推进一个微动作并配可翻页的步进 SVG 白板；任意词句均可鼠标划选在右侧弹出独立概念小卡，不打断主线解题节奏。
5. **学后检验与记忆巩固**：遮住原解析用自己的话做「费曼复述」，AI 画出「你讲的模型（误区标红、漏项虚线）」vs「修正模型」，收藏进「思维模型库」并按记忆曲线提醒温习；支持现场生成「举一反三变式微测」。
6. **简约治愈现代风 Windows 安装器**：原生 WPF 单文件安装包，支持自由选择安装路径、快捷方式选项、平滑进度与标准 Windows 卸载注册。

## 本地开发与构建

前置要求：Node.js 20+（构建 Android 安装包另需 JDK 与 Android SDK）。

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
npm run build:android
```

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源。
