<div align="center">
  <img src="https://raw.githubusercontent.com/chenx2code/gemi-boost/master/icons/icon128.png" width="100" alt="GemiBoost Logo" />
  <h1>GemiBoost</h1>
  <p><b>Table of Contents for Google Gemini</b></p>
  <p><a href="LICENSE"><img src="https://img.shields.io/badge/License-GPLv3-blue.svg" alt="License: GPL v3" /></a></p>
  <p>English · <a href="README_zh.md">简体中文</a></p>
</div>

---

**GemiBoost** is a Chrome extension designed to enhance your experience on Google Gemini Web (`gemini.google.com`).

## Features

- **Dynamic Table of Contents (TOC)**: Automatically generates a sidebar indexing all your questions in a long conversation.
- **Smooth Navigation**: Click any item in the TOC to instantly scroll to that part of the chat.
- **Export to Markdown**: Export entire chat conversations into clean, formatted Markdown (`.md`) files with a single click, preserving code blocks, syntax highlighting, LaTeX math formulas, and tables.
- **One-Click Export to Obsidian**: Export conversations straight into your local Obsidian vault without any third-party plugins, using the official Obsidian protocol and clipboard transit without URL length limits.
- **Smart Background Desktop Notifications**: Sends a native desktop notification when Gemini finishes generating a response. Uses smart "do-not-disturb" detection so notifications only trigger when you are away from the tab, and clicking the notification jumps directly back to the conversation.

## Installation

Since this extension is not yet on the Chrome Web Store, you can install it manually using one of the methods below:

### Method 1: Install from Release (Recommended)
1. Go to the [Releases](../../releases) page.
2. Download the latest `gemi-boost-vX.X.X.zip` file.
3. Extract the zip file to a folder on your computer.
4. Open Google Chrome and navigate to `chrome://extensions/`.
5. Enable **"Developer mode"** in the top right corner.
6. Click **"Load unpacked"** and select the extracted folder.
7. Open [Gemini](https://gemini.google.com/) and start chatting!

### Method 2: Install from Source
1. Download or clone this repository.
2. Open Google Chrome and navigate to `chrome://extensions/`.
3. Enable **"Developer mode"** in the top right corner.
4. Click **"Load unpacked"** and select the `gemi-boost` folder.
5. Open [Gemini](https://gemini.google.com/) and start chatting!

## License

The source code of this project is licensed under the [GNU General Public License v3.0 (GPL-3.0)](LICENSE).

**Brand & Visual Assets Exception:** The **GemiBoost** name, logo, and all design assets under `icons/` are **All Rights Reserved** (see [`icons/LICENSE`](icons/LICENSE)). They may not be used in publicly distributed forks, derivative projects, or store listings without prior permission; please replace them with your own branding when distributing derivative works.
