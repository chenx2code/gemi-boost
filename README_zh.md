<div align="center">
  <img src="https://raw.githubusercontent.com/chenx2code/gemi-boost/master/icons/icon128.png" width="100" alt="GemiBoost Logo" />
  <h1>GemiBoost</h1>
  <p><b>Google Gemini 对话目录、Markdown / ZIP 下载与 Obsidian 导出</b></p>
  <p><a href="README.md">English</a> · 简体中文 · <a href="README_zh-TW.md">繁體中文</a> · <a href="README_ja.md">日本語</a> · <a href="README_ko.md">한국어</a></p>
  <p>
    <a href="https://chromewebstore.google.com/detail/apnjhdjmlcocophebheeobmbccblnmke?utm_source=github&utm_medium=referral&utm_campaign=readme_zh_cn"><img src="https://badgen.net/chrome-web-store/v/apnjhdjmlcocophebheeobmbccblnmke?icon=chrome" alt="Chrome Web Store Version" /></a>
    <a href="https://microsoftedge.microsoft.com/addons/detail/mbkfokmdjdchlhfdlflkhljlocdidahp"><img src="https://badgen.net/edge-addons/v/mbkfokmdjdchlhfdlflkhljlocdidahp?icon=https%3A%2F%2Fapi.iconify.design%2Fbi%2Fbrowser-edge.svg%3Fcolor%3Dwhite" alt="Microsoft Edge Add-ons Version" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPLv3-blue.svg" alt="License: GPL v3" /></a>
    <a href="PRIVACY.md"><img src="https://img.shields.io/badge/Privacy-Local--Only-green.svg" alt="Privacy Policy" /></a>
  </p>
</div>
---

**GemiBoost** 是一款专为 Google Gemini（`gemini.google.com`）设计的浏览器扩展，兼容 Google Chrome、Microsoft Edge 及其他 Chromium 内核浏览器。它提供长对话侧边栏目录导航、完整对话历史同步、含上传文件、Gemini 生成图/音视频与 Canvas 的 Markdown / ZIP 完整下载、Obsidian 一键导出（直接保存至本地仓库与专用 ZIP），以及后台回复提醒等功能。

---

## 功能特性

### 1. 长对话目录与快速定位

在对话右侧提供可随时收起的 Material Design 3 侧边栏大纲目录（自动适配 Gemini 浅色与深色主题），解决多轮长会话中来回滚动翻找 prompt 的痛点。

* **侧边栏目录面板：** 点击顶部工具栏列表按钮展开侧边栏，按时间顺序列出带序号的用户提问摘要预览，并支持阅读时的实时滚动高亮追踪。
* **智能附件标识：** 自动以彩色图标与标签区分各类附件，涵盖图片（自动还原原文件名）、PDF、代码与 GitHub 仓库、表格文档、文件夹、音视频、压缩包及引用文本等。
* **平滑巡航与稳着陆定位：** 点击目录项即可平滑滚动至对应对话轮次或附件——即使更早的对话轮次尚未加载到 DOM 中也能流畅跳转——并带有高亮视觉反馈，确保精准着陆。
* **完整对话历史同步与缓存：** 点击目录顶部的同步按钮，可自动加载长对话中所有更早的虚拟化历史轮次（再次点击可随时取消），并按 Google 账号本地缓存目录，下次访问即刻还原。
* **引用直达原文：** 点击追问中已发送的引用卡片，即可平滑跳回之前回复里的精确原文位置并给予柔和蓝色高亮提示；完整支持 LaTeX 数学公式、跨段落引用，以及长对话中更早未加载轮次的自动向上检索。

---

### 2. Markdown 与 ZIP 完整下载（含图文、文件与 Canvas）

支持下载纯 `.md` 文件，或将对话连同**你上传的文件、Gemini 生成的图片/音视频及 Canvas**一并打包为 `.zip` 保存至本地，完整支持代码块、表格与 LaTeX 数学公式。

* **一键打包下载：** 点击目录顶部的下载按钮，自动同步更早的对话历史（同时保留当前阅读位置）。默认已开启**「打包附件 (ZIP)」**（可在扩展设置中关闭），会自动将上传文件（图片、PDF、文档、代码等）、Gemini 生成的图片/音视频与 Canvas（`.md` 与 `.html` 均作为独立文件归档至 `assets/`；常规 ZIP 下载在正文中以链接引用，Obsidian 导出中文档型 `.md` 以嵌入语法引用）一并打包为 `<对话标题>.zip`；纯文本对话自动跳过打包，直接下载单个 `.md`。
* **按需授权保存图片：** 音视频、非图片类上传文件与 Canvas 零额外权限即可本地打包；Gemini 生成图及部分 Google 托管的上传图片只需在扩展设置**「打包附件 (ZIP)」**下点击一次**「允许」**即可一并保存至本地，不再依赖临时外链（未授权时仍可正常下载，图片保留外部链接）。
* **标题层级自动整理：** 为防止 AI 生成的多级标题破坏 Typora、VS Code 或 Obsidian 的大纲树，AI 回答中的各级标题自动降级至三级（`###`）及以下，不会误改代码块内的 `#` 注释。
* **灵活可配置选项：** 可在设置面板自由开关提问序号（如 `## 1. <提问内容>`）、对话原网页链接、当前 Google 账号邮箱以及附件打包开关；多张图片或文件附件按轮次紧凑归类排版。
* **清晰边界（本地保存 vs 保留外链）：** 单个文件上限 **80 MB**、单次下载或导出总计上限 **400 MB**（超出部分自动跳过并保留提示或原链接，防止浏览器内存溢出）；Google Drive、Docs、Sheets、Slides 等云端文件保留原始链接引用。

---

### 3. Obsidian 一键导出（直接保存至仓库 & 专用 ZIP）

支持纯文本快速写入，也支持将完整对话连同**你上传的文件、Gemini 生成的图片/音视频与 Canvas**一并归档到你的 Obsidian 知识库。

* **三种无缝导出方式：**
  * **直接保存至本地仓库（推荐）：** 绑定一次本地 Obsidian 仓库目录后，直接将 `<笔记>.md` 与 `./assets/<笔记>/` 写入目标文件夹，完成后可一键点击**「在 Obsidian 中打开」**；已绑定本地目录时，纯文本对话也会直接保存到仓库。
  * **Obsidian 专用 ZIP（解压即用）：** 专为 macOS iCloud 仓库、系统受限目录或不支持直接保存至本地目录的浏览器设计。常规 ZIP 会套一层 `<对话标题>/` 文件夹，而 Obsidian 专用 ZIP 解压后直接拖入目标笔记文件夹即可，无需手动整理层级，效果与直接保存到仓库完全一致（无附件且未绑定本地目录时会跳过单文件 ZIP，直接走 `obsidian://new`）。
  * **`obsidian://` URI 纯文本直连：** 未勾选附件且未绑定本地目录时（或附件模式下无附件且未绑定本地目录时），通过官方 `obsidian://new` 剪贴板通道（Obsidian 1.7.2+）零配置秒开笔记，并可在设置中指定目标仓库名称（留空则写入当前活动仓库）。
* **重复导出策略（更新 vs 副本）：** 所有 Obsidian 导出均会在 YAML Frontmatter 中记录 `chat_id`；直接保存至本地仓库时，再次导出到同一目录可据此自动识别是否同一对话——支持选择**「更新」**（原地全量覆写 `<笔记>.md` 为最新进度；如已在笔记中添加手写批注、自定义标签或双链，建议改选**「副本」**或修改标题）或**「副本」**（自动生成 ` (2)`、` (3)` 保留历史快照）；不同对话恰好同名时自动存为副本，防止误覆盖。
* **自定义标题、目录与静默导出：** 导出窗口支持自定义笔记标题、目标文件夹（如 `Gemini` 或 `Work/AI`）与最近目录快捷标签；勾选**「记住设置，下次不再询问」**（或在设置面板中关闭**「每次导出前询问」**）即可一键静默导出。
* **内置导出指南：** 扩展设置「Obsidian 设置」旁提供 `?` 帮助按钮，写入受限时提示条也自带**「了解更多」**，无需联网即可随时查阅目录结构、权限说明与常见排查。

---

### 4. 智能后台回复提醒

在生成长文本或深度思考内容时放心切换标签页，AI 生成完毕后自动接收后台回复提醒。

* **生成完成提醒：** 当模型完成整段回复后发送系统桌面通知，点击提醒可直接聚焦并切换回对应的浏览器窗口与标签页。
* **智能离开检测：** 仅在标签页处于隐藏或非活动状态（如切换至其他标签页、最小化窗口或在无近期交互的其他窗口工作）时才会触发，正在浏览当前对话时绝不打扰。
* **显示对话标题：** 提醒卡片包含当前对话的标题，多开任务时一目了然。

---

### 5. 个性化设置中心

点击浏览器工具栏中的扩展图标，即可呼出设置面板，所有配置实时自动生效（原生支持英文、简体中文、繁体中文、日文与韩文界面）。

* **导出偏好控制：** 自由开关对话链接、账号邮箱、提问序号与**「打包附件 (ZIP)」**（默认开启），并按需授予 Google 托管图片的本地下载权限。
* **后台回复提醒开关：** 随时开启或关闭生成完成后的后台回复提醒。
* **Obsidian 行为配置：** 切换**「每次导出前询问」**与**「导出附件」**、设定默认笔记文件夹、管理本地仓库绑定或切换 Obsidian ZIP 模式、在 URI 模式下指定目标仓库名称（留空则写入当前活动仓库）、设置**「已有笔记时」**（更新 / 副本）默认策略，并可通过 `?` 图标随时打开内置导出指南。

---

## 安装方法

本扩展官方支持 **Google Chrome** 与 **Microsoft Edge**，同时兼容其他主流 Chromium 内核浏览器（如 Brave、Arc 等）。

### 方法一：从官方应用商店安装（推荐）

最便捷的安装方式，无需开启开发者模式，且后续支持跟随商店**自动静默更新**：

* **Google Chrome：** 前往 [Chrome 网上应用店](https://chromewebstore.google.com/detail/apnjhdjmlcocophebheeobmbccblnmke?utm_source=github&utm_medium=referral&utm_campaign=readme_zh_cn)，点击 **“添加至 Chrome”** (Add to Chrome)。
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

* **为什么在很长的对话中下载、导出或同步需要等待片刻？**
  Google Gemini 会对长对话中更早的轮次做虚拟化处理，初始仅渲染最近的消息。点击下载、导出或同步按钮时，GemiBoost 会自动向上滚动以加载全部历史轮次，并将同步后的目录缓存到本地，后续操作即可快速响应。

* **macOS iCloud 仓库或系统受限目录无法直接写入怎么办？**
  Chromium 内核浏览器的安全策略会禁止扩展直接写入 iCloud Drive 或系统目录。无需迁移仓库，在提示条选择**「本次下载 ZIP」**或**「以后默认用 ZIP」**，将 Obsidian 专用 ZIP 解压后直接拖入笔记文件夹即可达到与直接保存到仓库一致的效果。

* **为什么部分图片、超大文件或 Google Drive 文件没有被一并打包下载？**
  请先确认已在扩展设置**「打包附件 (ZIP)」**下方点击**「允许」**；单个附件超过 **80 MB** 或单次总计超过 **400 MB** 时会自动跳过并保留提示/链接；Google Drive、Docs、Sheets、Slides 属于云端协作资源，仅保留原链接。

* **`.html` 格式的 Canvas 在 Obsidian 里看不到或无法预览？**
  请在 Obsidian 打开**设置 → 文件与链接**，开启**「检测所有类型文件」**；如需在 Obsidian 标签页内直接预览交互网页，可搭配社区插件 **Local Web Page Viewer**。

* **点击“导出至 Obsidian”或“在 Obsidian 中打开”没有唤起软件？**
  请确认本机已安装 **Obsidian 桌面版客户端（v1.7.2 及以上）**、浏览器未拦截 `obsidian://` 协议提示，且使用本地仓库保存模式时该仓库文件夹至少已在 Obsidian 中打开过一次。

* **浏览器兼容性说明：**
  官方支持 **Google Chrome** 与 **Microsoft Edge**（同时兼容大多数其他 Chromium 内核浏览器，如 Brave、Arc）；暂未对 Firefox、Safari 等非 Chromium 浏览器提供官方适配。

* **Google Gemini 界面变动风险：**
  本扩展依赖 Google Gemini 当前的前端 DOM 结构与网络响应。如果 Google 官方进行了重大界面改版，可能会导致部分按钮位置或目录解析失效。遇此情况欢迎提交 Issue，我们将第一时间跟进更新。

---

## 许可证

本项目的源代码基于 [GNU General Public License v3.0 (GPL-3.0)](LICENSE) 协议开源。

**GemiBoost** 名称、Logo 及 `icons/` 资产**保留所有权利**，不包含在 GPL-3.0 授权范围内——分发衍生作品时请予以替换（详见 [`icons/LICENSE`](icons/LICENSE)）。
