<div align="center">
  <img src="https://raw.githubusercontent.com/chenx2code/gemi-boost/master/icons/icon128.png" width="100" alt="GemiBoost Logo" />
  <h1>GemiBoost</h1>
  <p><b>Google Gemini 网页版目录导航与功能增强插件</b></p>
  <p><a href="LICENSE"><img src="https://img.shields.io/badge/License-GPLv3-blue.svg" alt="License: GPL v3" /></a></p>
  <p><a href="README.md">English</a> · 简体中文</p>
</div>

---

**GemiBoost** 是一款 Chrome 扩展程序，旨在增强Google Gemini网页版 (`gemini.google.com`) 的使用体验。

## 功能特性

- **动态目录 (TOC)**：自动生成侧边栏，为长对话中的所有提问建立索引。
- **平滑导航**：点击目录中的任何项目即可瞬间滚动到聊天中的相应位置。
- **导出为 Markdown**：一键导出完整对话为结构清晰的标准 Markdown (`.md`) 文件，原生保留代码高亮语言、LaTeX 数学公式与表格。
- **一键导出至 Obsidian**：无需在 Obsidian 中安装任何第三方插件，基于官方 1.7.2+ 协议与剪贴板通道秒级直达，突破长度限制完整保存超长对话。
- **智能后台桌面通知**：当 Gemini 完成回复生成时自动发送系统桌面通知。具备智能防打扰机制，仅在标签页处于后台或离开页面时提醒，点击通知即可一键切回当前对话。

## 安装说明

由于此扩展程序尚未发布到 Chrome Web Store，您可以通过以下方式手动安装：

### 方法一：下载 Release 压缩包安装（推荐）
1. 前往项目的 [Releases](../../releases) 页面。
2. 下载最新版本的 `gemi-boost-vX.X.X.zip` 压缩包。
3. 将下载的 zip 文件解压到您电脑上的一个文件夹中。
4. 打开 Google Chrome 浏览器并前往 `chrome://extensions/`。
5. 在右上角启用 **“开发者模式”**。
6. 点击 **“加载已解压的扩展程序”** 并选择刚刚解压的文件夹。
7. 打开 [Gemini](https://gemini.google.com/) 开始聊天！

### 方法二：通过源码安装
1. 下载或克隆此代码库。
2. 打开 Google Chrome 浏览器并前往 `chrome://extensions/`。
3. 在右上角启用 **“开发者模式”**。
4. 点击 **“加载已解压的扩展程序”** 并选择 `gemi-boost` 源码文件夹。
5. 打开 [Gemini](https://gemini.google.com/) 开始聊天！

## 开源协议

本项目的源代码基于 [GNU General Public License v3.0 (GPL-3.0)](LICENSE) 协议开源。

**品牌与视觉资产保留权利声明：** **GemiBoost** 品牌名称、Logo 以及 `icons/` 目录下的所有图标与设计资产**保留所有权利（All Rights Reserved）**，不包含在 GPL-3.0 授权范围内（详见 [`icons/LICENSE`](icons/LICENSE)）。未经事先书面许可，不得在公开发布的分支（Fork）、衍生作品或应用商店上架项目中使用；如基于 GPL-3.0 分发修改版或衍生版本，请替换为自己的名称与图标。
