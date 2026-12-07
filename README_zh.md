<div align="center">
  <img src="https://raw.githubusercontent.com/chenx2code/gemi-boost/master/icons/icon128.png" width="100" alt="GemiBoost Logo" />
  <h1>GemiBoost</h1>
  <p><b>Google Gemini 对话目录、Markdown 下载与 Obsidian 导出</b></p>
  <p><a href="README.md">English</a> · 简体中文 · <a href="README_zh-TW.md">繁體中文</a> · <a href="README_ja.md">日本語</a> · <a href="README_ko.md">한국어</a></p>
  <p>
    <a href="https://chromewebstore.google.com/detail/apnjhdjmlcocophebheeobmbccblnmke"><img src="https://badgen.net/chrome-web-store/v/apnjhdjmlcocophebheeobmbccblnmke?icon=chrome" alt="Chrome Web Store Version" /></a>
    <a href="https://microsoftedge.microsoft.com/addons/detail/mbkfokmdjdchlhfdlflkhljlocdidahp"><img src="https://badgen.net/edge-addons/v/mbkfokmdjdchlhfdlflkhljlocdidahp?icon=https%3A%2F%2Fapi.iconify.design%2Fbi%2Fbrowser-edge.svg%3Fcolor%3Dwhite" alt="Microsoft Edge Add-ons Version" /></a>
    <a href="https://github.com/chenx2code/gemi-boost/releases"><img src="https://img.shields.io/github/v/release/chenx2code/gemi-boost?label=Release" alt="Latest Release" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPLv3-blue.svg" alt="License: GPL v3" /></a>
  </p>
</div>

---

**GemiBoost** 是一款专为 Google Gemini（`gemini.google.com`）设计的浏览器扩展，兼容 Google Chrome、Microsoft Edge 及其他 Chromium 内核浏览器。它提供长对话侧边栏目录导航、完整对话历史同步、结构化 Markdown 下载、Obsidian 一键导出以及后台回复提醒等功能，显著提升对话管理、内容沉淀与日常交互体验。

---

## 功能特性

### 1. 长对话目录与快速定位

在对话右侧提供可随时收起的 Material Design 3 侧边栏大纲目录（自动适配 Gemini 浅色与深色主题），解决多轮长会话中来回滚动翻找 prompt 的痛点。

* **侧边栏目录面板：** 点击顶部工具栏列表按钮展开侧边栏，按时间顺序列出带序号的用户提问摘要预览，并支持阅读时的实时滚动高亮追踪。
* **智能附件标识：** 自动精准识别并以彩色图标与标签标记各种附件类型，包括可还原原始文件名的图片（`[PNG]`、`[IMG]`）、PDF（`[PDF]`）、代码文件与导入的 GitHub 仓库（`[GitHub]`、`[Code]`、`[PY]` 等）、表格与文档（`[CSV]`、`[MD]`、`[DOC]`）、文件夹（`[Folder]`）、音频/视频（`[Audio]`、`[Video]`）、压缩包（`[ZIP]`）、Ask Gemini 引用文本（`[Quote]`）以及通用文件（`[File]`）。
* **平滑巡航与稳着陆定位：** 点击目录项即可平滑滚动至对应对话轮次或附件——即使更早的对话轮次尚未加载到 DOM 中也能流畅跳转——并带有高亮视觉反馈，确保精准着陆。
* **完整对话历史同步与缓存：** 点击目录顶部的同步按钮，可自动加载长对话中所有更早的虚拟化历史轮次（再次点击可随时取消），并按 Google 账号本地缓存目录，下次访问即刻还原。

---

### 2. Markdown 下载

一键将长对话转录为结构清晰、排版规范的 `.md` 文件，完整支持代码块、表格、LaTeX 数学公式与附件信息。

* **一键下载：** 点击目录顶部的下载按钮，自动同步更早的对话历史（同时保留当前阅读位置），并直接下载以对话标题命名的 Markdown 文件。
* **大纲层级智能平移：** 为防止 AI 生成的多级标题破坏 Typora、VS Code 或 Obsidian 的大纲树，AI 回答中的各级标题自动降级至三级（`###`）及以下，代码块注释严格保持原样。
* **灵活可配置选项：** 可在设置面板自由开关以下导出字段：
  * 提问序号（如 `## 1. 用户提问`）
  * 对话原网页链接
  * 当前 Google 账号邮箱
* **紧凑附件与多图排版：** 对话中包含的多张图片或文件附件按轮次紧凑归类排版，清晰美观。

---

### 3. Obsidian 一键导出

直接通过官方 Obsidian URI 协议将当前对话无缝写入本地 Obsidian 知识库，免去手动复制粘贴与创建文件的繁琐步骤。

* **官方 URI 协议直连：** 采用 `obsidian://new` 协议搭配官方剪贴板快速通道（Obsidian 1.7.2+），无需第三方插件即可将完整对话稳定写入本地 Obsidian 客户端，彻底防截断。
* **自定义笔记标题与目标文件夹：** 导出时可自由修改笔记标题并输入存放路径（如 `Gemini` 或 `Work/AI`），自动创建不存在的多级目录。
* **快捷历史标签：** 自动记录最近使用的文件夹，点击标签即可一秒填入。
* **默认路径与直接导出：** 支持在弹窗中勾选“**设为默认文件夹且不再提醒**”（或在设置面板中关闭“**导出前询问目标文件夹**”），后续点击按钮即可直接导出，无需再次确认。
* **指定 Vault 仓库：** 支持在设置中指定目标 Vault 仓库名称，留空则默认写入当前活动的 Vault。

---

### 4. 智能后台回复提醒

在生成长文本或深度思考内容时放心切换标签页，AI 生成完毕后自动接收后台回复提醒。

* **生成完成提醒：** 当模型完成整段回复后发送系统桌面通知，点击提醒可直接聚焦并切换回对应的浏览器窗口与标签页。
* **智能离开检测：** 仅在标签页处于隐藏或非活动状态（如切换至其他标签页、最小化窗口或在无近期交互的其他窗口工作）时才会触发，正视页面时绝不弹窗打扰。
* **会话标题感知：** 提醒卡片包含当前对话的标题，多开任务时一目了然。

---

### 5. 个性化设置中心

点击浏览器工具栏中的扩展图标，即可呼出设置面板，所有配置实时自动生效（原生支持英文、简体中文、繁体中文、日文与韩文界面）。

* **导出偏好控制：** 自由开关对话链接、账号邮箱与提问序号。
* **后台回复提醒开关：** 随时开启或关闭生成完成后的后台回复提醒。
* **Obsidian 行为配置：** 切换是否在导出前询问目标文件夹、设定默认目标文件夹及 Obsidian Vault 仓库名称。

---

## 安装方法

本扩展官方支持 **Google Chrome** 与 **Microsoft Edge**，同时兼容其他主流 Chromium 内核浏览器（如 Brave、Arc 等）。

### 方法一：从官方应用商店安装（推荐）

最便捷的安装方式，无需开启开发者模式，且后续支持跟随商店**自动静默更新**：

* **Google Chrome：** 前往 [Chrome 网上应用店](https://chromewebstore.google.com/detail/apnjhdjmlcocophebheeobmbccblnmke)，点击 **“添加至 Chrome”** (Add to Chrome)。
* **Microsoft Edge：** 前往 [Microsoft Edge 外接程序商店](https://microsoftedge.microsoft.com/addons/detail/mbkfokmdjdchlhfdlflkhljlocdidahp)，点击 **“获取”** (Get)。

安装完成后，在浏览器工具栏中点击拼图图标（扩展程序），找到 **Google Gemini 对话目录...** 并点击图钉固定，方便随时查看状态与配置。

---

### 方法二：从 Release 离线安装（无法访问商店时）

如果网络环境无法直接访问官方应用商店，可下载离线包手动安装：

1. **下载 ZIP 压缩包：**
   访问本项目的 [Releases 页面](https://github.com/chenx2code/gemi-boost/releases)，找到最新版本并下载 `gemi-boost-vX.X.X.zip`。
2. **解压文件：**
   将下载的 `.zip` 文件解压到一个固定的本地文件夹中（请勿解压后移动或删除该文件夹）。
3. **在浏览器中加载扩展：**
   * 打开 Chrome（`chrome://extensions/`）或 Edge（`edge://extensions/`）。
   * 打开页面中的 **“开发者模式 (Developer mode)”** 开关。
   * 点击 **“加载已解压的扩展程序 (Load unpacked)”** 按钮。
   * 在弹出的文件选择器中，选中刚解压出的文件夹（确保该目录下直接包含 `manifest.json`）。
4. **固定到工具栏：**
   点击浏览器右上角的拼图图标（扩展程序），找到 **Google Gemini 对话目录...** 并点击图钉，将其固定在浏览器工具栏以便随时打开设置。

---

### 方法三：从源码加载（开发者）

1. **克隆仓库：**
   ```bash
   git clone https://github.com/chenx2code/gemi-boost.git
   ```
2. **加载扩展：**
   参照“方法二”中的步骤 3，在 `chrome://extensions/`（或 `edge://extensions/`）中选择克隆下来的项目根目录即可。

---

## 常见问题与说明

* **为什么在很长的对话中导出或同步需要等待片刻？**
  Google Gemini 会对长对话中更早的轮次做虚拟化处理，初始仅渲染最近的消息。点击导出或同步按钮时，GemiBoost 会自动向上滚动以加载全部历史轮次，并将同步后的目录缓存到本地，后续操作即可快速响应。

* **点击“导出至 Obsidian”后没有唤起软件？**
  一键导出功能依赖本机已安装的 **Obsidian 桌面版客户端（v1.7.2 及以上版本）**。如果是首次使用，浏览器可能会弹出是否允许打开 `obsidian://` 协议的系统授权提示，点击“允许”即可。

* **浏览器兼容性说明：**
  官方支持 **Google Chrome** 与 **Microsoft Edge**（同时兼容大多数其他 Chromium 内核浏览器，如 Brave、Arc）；暂未对 Firefox、Safari 等非 Chromium 浏览器提供官方适配。

* **Google Gemini 界面变动风险：**
  本扩展依赖 Google Gemini 当前的前端 DOM 结构与网络响应。如果 Google 官方进行了重大界面改版，可能会导致部分按钮位置或目录解析失效。遇此情况欢迎提交 Issue，我们将第一时间跟进更新。

---

## 许可证

本项目的源代码基于 [GNU General Public License v3.0 (GPL-3.0)](LICENSE) 协议开源。

**GemiBoost** 名称、Logo 及 `icons/` 资产**保留所有权利**，不包含在 GPL-3.0 授权范围内——分发衍生作品时请予以替换（详见 [`icons/LICENSE`](icons/LICENSE)）。
