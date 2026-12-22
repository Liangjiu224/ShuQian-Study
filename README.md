<div align="center">

<img src="./public/icon.png" alt="舒芊 ShuQian" width="88" height="88" />

# 舒芊 · ShuQian

**面向中文学习者的跨平台 AI 视觉苏格拉底伴学软件**

支持 Windows 桌面端（Electron）与 Android 移动端（Capacitor），采用「留白书院」与「经典手账」双风格设计，把零散提问变成步进拆解、图解对照与长期记忆沉淀。

<p>
  <a href="https://github.com/Liangjiu224/ShuQian-Study/releases/latest">
    <img src="https://img.shields.io/github/v/release/Liangjiu224/ShuQian-Study?style=flat-square&label=%E6%9C%80%E6%96%B0%E7%89%88%E6%9C%AC&color=B86B43" alt="最新版本" />
  </a>
  <a href="https://github.com/Liangjiu224/ShuQian-Study/releases">
    <img src="https://img.shields.io/github/downloads/Liangjiu224/ShuQian-Study/total?style=flat-square&label=%E7%B4%AF%E8%AE%A1%E4%B8%8B%E8%BD%BD&color=5B7A67" alt="累计下载" />
  </a>
  <img src="https://img.shields.io/badge/%E6%94%AF%E6%8C%81%E5%B9%B3%E5%8F%B0-Windows%20%7C%20Android-5C6B73?style=flat-square" alt="支持平台" />
  <a href="./LICENSE">
    <img src="https://img.shields.io/github/license/Liangjiu224/ShuQian-Study?style=flat-square&label=%E5%BC%80%E6%BA%90%E5%8D%8F%E8%AE%AE&color=6E655E" alt="MIT 开源协议" />
  </a>
</p>

<p>
  <a href="#下载与安装">下载与安装</a> ·
  <a href="#界面一览">界面一览</a> ·
  <a href="#它怎么帮你学">学习闭环</a> ·
  <a href="#核心特性">核心特性</a> ·
  <a href="#本地开发与构建">本地构建</a> ·
  <a href="#写在最后">写在最后</a>
</p>

</div>

---

## 下载与安装

普通用户无需配置开发环境，直接从 [**Releases 页面**](https://github.com/Liangjiu224/ShuQian-Study/releases/latest) 下载当前 **v3.3.2** 安装包即可使用：

| 平台 | 安装包文件 | 说明 | 直达下载 |
| :--- | :--- | :--- | :--- |
| **Windows 桌面版** | `ShuQian-Setup-3.3.2.exe` | 原生 WPF 单文件安装程序，支持自选路径与标准卸载 | [下载 Windows 版](https://github.com/Liangjiu224/ShuQian-Study/releases/download/v3.3.2/ShuQian-Setup-3.3.2.exe) |
| **Android 手机版** | `ShuQian-3.3.2-android.apk` | 正式签名 APK，适配竖屏手势、拍照单题裁剪与局域网 Wi-Fi 扫码同步 | [下载 Android 版](https://github.com/Liangjiu224/ShuQian-Study/releases/download/v3.3.2/ShuQian-3.3.2-android.apk) |

> [!TIP]
> **隐私与模型密钥说明**：软件本身不包含任何内置 API 密钥。首次打开后，在「设置 → AI 与语音」填入你自己的 API Key 即可（兼容 DeepSeek、智谱清言免费模型 `glm-4-flash`、硅基流动、魔搭、Gemini、OpenRouter 以及本地 Ollama）。桌面端采用操作系统级 `safeStorage` 加密存储本地密钥，所有学习记录仅保存在本地设备中，导出跨设备备份时也会自动剥离密钥。

---

## 界面一览

### 桌面端（Windows）

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="./docs/screenshots/desktop-01-home.png" alt="主书桌总览" width="100%" />
      <br />
      <strong>主书桌总览</strong>：集中展示今日待温习提醒、3 分钟每日抽查入口、错题讲义与各资料册掌握进度。
    </td>
    <td width="50%" valign="top">
      <img src="./docs/screenshots/desktop-02-study-room.png" alt="苏格拉底伴学室" width="100%" />
      <br />
      <strong>苏格拉底伴学室</strong>：左栏锁定原题与前置知识点，中栏步进 SVG 白板拆解，右栏随时划词追问与随堂小测。
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="./docs/screenshots/desktop-03-explore.png" alt="自由探索与来源考据" width="100%" />
      <br />
      <strong>自由探索 · 概念漫游</strong>：足迹树串联概念脉络，内嵌图解，右侧划词附带学术来源考据与多平台核验。
    </td>
    <td width="50%" valign="top">
      <img src="./docs/screenshots/desktop-04-chat-dark.png" alt="舒芊对话（深海蓝鲸夜间主题）" width="100%" />
      <br />
      <strong>舒芊对话（夜间主题）</strong>：支持多文档与图片共读、结合学习记忆回答、流式「顺着问」追问胶囊及一键转入自由探索。
    </td>
  </tr>
</table>

### v3.2 ~ v3.3 进阶亮点（知识地图 · 整卷综合验收 · 记忆抽查 · 动态画卷）

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="./docs/screenshots/desktop-09-knowledge-map.png" alt="全局知识地图" width="100%" />
      <br />
      <strong>全局知识地图（焕新版）</strong>：支持多领域筛选、细节视图滚轮缩放与「智能归类整理」，点击任意节点直达对应探索主题。
    </td>
    <td width="50%" valign="top">
      <img src="./docs/screenshots/desktop-13-paper-exam.png" alt="整卷综合验收" width="100%" />
      <br />
      <strong>整卷综合验收</strong>：学完一整份试卷后自动生成关联原卷的全卷交错综合考题，检验真实迁移与巩固效果。
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="./docs/screenshots/desktop-05-memory.png" alt="舒芊学习记忆库与每日抽查" width="100%" />
      <br />
      <strong>学习记忆库与每日抽查</strong>：静默记录掌握度、追踪实战强化次数，支持 3 分钟每日抽查、原地纠错与一键「回到原题 ↗」。
    </td>
    <td width="50%" valign="top">
      <img src="./docs/screenshots/desktop-07-themes.png" alt="外观与氛围设置（仲夏月野动态画卷）" width="100%" />
      <br />
      <strong>外观与动态画卷</strong>：经典手账与清爽留白双风格、8 套日/夜动态画卷主题、磨砂透光微调与自定义壁纸智能配色。
    </td>
  </tr>
</table>

<details>
<summary><strong>展开查看更多桌面细节（15 秒概念卡 · 局域网同步 · 单题裁剪 · 多平台接口）</strong></summary>
<br />
<table>
  <tr>
    <td width="50%" valign="top">
      <img src="./docs/screenshots/desktop-10-concept-card.png" alt="新词 15 秒概念卡" width="100%" />
      <br />
      <strong>新词 15 秒概念卡</strong>：用「三句白话 + 结构图 + 前置铺垫」快速拆解陌生术语，随时转入深度探索。
    </td>
    <td width="50%" valign="top">
      <img src="./docs/screenshots/desktop-11-lan-sync.png" alt="局域网 Wi-Fi 双端同步" width="100%" />
      <br />
      <strong>局域网 Wi-Fi 双端同步</strong>：100% 本地内网直连扫码合并电脑与手机数据，零云端中转、密钥同步默认关闭。
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="./docs/screenshots/desktop-12-question-crop.png" alt="拍照单题手动框选裁剪" width="100%" />
      <br />
      <strong>拍照单题手动裁剪</strong>：上传试卷照片后自由框选单道题精准识别，节省 Token 并减少干扰。
    </td>
    <td width="50%" valign="top">
      <img src="./docs/screenshots/desktop-08-api-settings.png" alt="AI 与语音接口配置" width="100%" />
      <br />
      <strong>多平台独立存 Key</strong>：主流平台与本地 Ollama 分开记忆密钥，支持一键连通性测试与识题通道选择。
    </td>
  </tr>
</table>
</details>

### 移动端（Android）

移动端保留完整五栏导航与分层返回手势，内置 8 套日/夜动态画卷主题，并支持**自定义背景壁纸与半透明磨砂卡片调节**：

<table>
  <tr>
    <td width="33%" align="center" valign="top">
      <img src="./docs/screenshots/mobile-01-home.jpg" alt="移动端书桌主页" width="100%" />
      <br />
      <sub><strong>书桌主页</strong> · 资料进度、错题讲义与今日待温习</sub>
    </td>
    <td width="33%" align="center" valign="top">
      <img src="./docs/screenshots/mobile-02-study-room.jpg" alt="移动端苏格拉底伴学室" width="100%" />
      <br />
      <sub><strong>苏格拉底伴学室</strong> · 锁定原题、公式白板与快捷追问胶囊</sub>
    </td>
    <td width="33%" align="center" valign="top">
      <img src="./docs/screenshots/mobile-03-explore.jpg" alt="移动端自由探索" width="100%" />
      <br />
      <sub><strong>自由探索</strong> · 四大模式与全局知识地图入口</sub>
    </td>
  </tr>
  <tr>
    <td width="33%" align="center" valign="top">
      <img src="./docs/screenshots/mobile-04-explore-reading.jpg" alt="移动端伴学精读与自定义壁纸" width="100%" />
      <br />
      <sub><strong>伴学精读（自定义壁纸）</strong> · 多色高亮、来源考据与侧栏追问</sub>
    </td>
    <td width="33%" align="center" valign="top">
      <img src="./docs/screenshots/mobile-05-chat.jpg" alt="移动端舒芊对话" width="100%" />
      <br />
      <sub><strong>舒芊对话</strong> · 多文档与截图随口共析</sub>
    </td>
    <td width="33%" align="center" valign="top">
      <img src="./docs/screenshots/mobile-06-memory.jpg" alt="移动端学习记忆库" width="100%" />
      <br />
      <sub><strong>学习记忆库</strong> · 静默追踪已掌握与易错知识点</sub>
    </td>
  </tr>
</table>

---

## 它怎么帮你学

相比传统聊天窗口一次甩出大段晦涩长文，舒芊把「从零学懂一件事」拆成可交互、有记忆、能回溯的学习闭环：

```mermaid
flowchart LR
  A["书桌收录资料<br/>试卷照片 / PDF / DOCX / 代码"] --> B["后台切题与整卷体检<br/>题型结构 · 难度 · 建议顺序"]
  B --> C["苏格拉底伴学室<br/>学前摸底 · 步进白板 · 划词追问"]
  D["自由探索 / 舒芊对话<br/>系统路线 · 概念漫游 · 多文档共读"] --> C
  C --> E["费曼复述与变式检验<br/>对照画模型 · 标出误区与漏项"]
  E --> F["学习记忆库 & 思维模型本<br/>自动记熟/易错 · 一键回跳原题"]
  F -. "下次讲题按记忆自动跳步或重讲" .-> C
  F -. "结合记忆回答 / 转入自由探索" .-> D
```

---

## 核心特性

1. **五栏清晰架构、快捷键与全库检索**：按「**书桌 | 自由探索 | 对话 | 思维模型 | 设置**」组织完整学习流程；桌面端支持 `Ctrl/Cmd + K` 全局搜索与伴学室快捷键（`←/→` 翻步、`Esc`、`/`），移动端支持分层返回手势、4 胶囊伴学工具栏与紧凑单行输入舱。
2. **多格式收录、单题裁剪与错题聚合讲义（书桌）**：支持批量上传试卷照片、PDF、Word（`.docx`）、代码与纯文本，拍照/传图支持**手动框选单题裁剪**；视觉大模型优先、本地离线 OCR（`tesseract.js`）兜底，后台自动切题并生成整卷体检报告，并可跨资料一键聚合薄弱错题导出 Markdown 或 A4 可打印讲义。
3. **原题锁定 + 步进白板 + 阶段复盘与整卷综合验收（伴学室）**：讲题时原题固定对照并高亮当前条件；先做简短摸底以匹配起点，每回合微步推进配可翻页 SVG 图解，遇陌生词随时划选弹出侧栏小卡；支持**阶段穿插小复盘**与学完后的**全卷交错综合验收**，真正检验迁移掌握度。
4. **自由探索（自适应共创路线 · 概念漫游 · 15 秒概念卡 · 全局知识地图）**：围绕任意陌生主题经 3～4 轮自适应摸底生成系统学习路线、自由漫游足迹树或 **15 秒新词概念卡**，支持网页链接抓取正文共读与学术来源考据；新版**全局知识地图**支持「智能归类整理」、领域筛选与滚轮细节缩放。
5. **舒芊对话（多文档/多图/网页共读 + 顺着问）**：支持同时上传多份文档、图片或网页文章协同提问，流式输出结束后自动给出「顺着问」追问胶囊；支持可见学习记忆胶囊（支持原地纠错与重讲）与纯聊切换，聊到值得深挖的主题可一键转入自由探索。
6. **费曼复述补漏、3 分钟每日抽查与局域网扫码同步**：费曼复述对照画模型并提供精准补漏闭环，思维模型库内置 **SM-2 记忆曲线温习打卡** 与 **3 分钟每日抽查**，学习记忆支持防静默覆盖锁定、撤销提示与一键回跳原题；支持干净 Markdown 导出、跨设备 `.json` 备份及 **100% 本地局域网 Wi-Fi 扫码双向同步**。
7. **安全加固与高度可定制的护眼界面**：桌面端采用 `safeStorage` 操作系统级密钥加密、SVG 安全消毒与 SSRF 防护；设置页支持 5 分区实时搜索与 30 秒免费/本地模型新手引导；提供经典手账 / 清爽留白双布局、8 套日/夜动态画卷主题、圆形扩散流畅切换、8 款护眼字体及自定义壁纸与线性磨砂透光微调。

---

## 本地开发与构建

<details>
<summary><strong>展开查看开发环境、测试验证与双端打包命令</strong></summary>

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
# 若需正式签名，请预先通过环境变量配置：
# SHUQIAN_KEYSTORE_PATH / SHUQIAN_KEYSTORE_PASS / SHUQIAN_KEY_ALIAS / SHUQIAN_KEY_PASS
npm run build:android
```

</details>

---

## 写在最后

用过传统 AI 聊天软件学东西的人可能都有同感：想靠它由浅入深地学些新东西，是有点吃力的。AI 不清楚你原本对概念掌握了多少，除非你每次都给它写很详细的提示词，否则它通常会直接生成一大篇内容宽泛的长难文。尤其在 AI 快速发展的当下，信息密度越来越高，隔三差五就有新词冒出来，想借着传统对话软件从零到有地搞明白一件事，阻力其实是不小的。

当初动念头想做「舒芊」，一来是想试着解决一下这个痛点，二来也是希望能借助 AI 工具帮正在读高中的妹妹辅导学习——毕竟她的高中成绩一直有点……你懂的（）

一边用一边改，折腾到最后感觉好像效果还不错？那就发布一下罢。如果刚好也能帮到你，那就更好了。

---

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源。
