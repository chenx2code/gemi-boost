<div align="center">
  <img src="https://raw.githubusercontent.com/chenx2code/gemi-boost/master/icons/icon128.png" width="100" alt="GemiBoost Logo" />
  <h1>GemiBoost</h1>
  <p><b>Chat outline, Markdown, and Obsidian export for Google Gemini</b></p>
  <p>English · <a href="README_zh.md">简体中文</a> · <a href="README_zh-TW.md">繁體中文</a> · <a href="README_ja.md">日本語</a> · <a href="README_ko.md">한국어</a></p>
  <p>
    <a href="https://chromewebstore.google.com/detail/apnjhdjmlcocophebheeobmbccblnmke"><img src="https://badgen.net/chrome-web-store/v/apnjhdjmlcocophebheeobmbccblnmke?icon=chrome" alt="Chrome Web Store Version" /></a>
    <a href="https://microsoftedge.microsoft.com/addons/detail/mbkfokmdjdchlhfdlflkhljlocdidahp"><img src="https://badgen.net/edge-addons/v/mbkfokmdjdchlhfdlflkhljlocdidahp?icon=https%3A%2F%2Fapi.iconify.design%2Fbi%2Fbrowser-edge.svg%3Fcolor%3Dwhite" alt="Microsoft Edge Add-ons Version" /></a>
    <a href="https://github.com/chenx2code/gemi-boost/releases"><img src="https://img.shields.io/github/v/release/chenx2code/gemi-boost?label=Release" alt="Latest Release" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPLv3-blue.svg" alt="License: GPL v3" /></a>
  </p>
</div>

---

**GemiBoost** is a browser extension built for Google Gemini (`gemini.google.com`), compatible with Google Chrome, Microsoft Edge, and other Chromium-based browsers. It delivers a collapsible sidebar outline for long conversation navigation, full chat history sync, structured Markdown export, seamless 1-click Obsidian sync, and background completion alerts—elevating your conversation archiving, knowledge management, and daily workflows.

---

## Features

### 1. Conversation Outline and Quick Navigation

A collapsible Material Design 3 sidebar outline (automatically adapting to Gemini's light and dark themes) to eliminate endless scrolling through multi-turn chats.

* **Sidebar Outline Panel:** Click the list icon in the top toolbar to slide out the outline, displaying chronological numbered user prompt previews with live scroll-spy highlighting.
* **Intelligent Attachment Badges:** Identifies and displays color-coded icons and tags for attachments—including images with original filename recovery (`[PNG]`, `[IMG]`), PDFs (`[PDF]`), code files and imported GitHub repositories (`[GitHub]`, `[Code]`, `[PY]`, etc.), spreadsheets and documents (`[CSV]`, `[MD]`, `[DOC]`), folders (`[Folder]`), audio/video (`[Audio]`, `[Video]`), archives (`[ZIP]`), Ask Gemini quoted text (`[Quote]`), and generic files (`[File]`).
* **Smooth High-Speed Cruise & Stabilization:** Click any outline entry to smoothly scroll to the target turn or attachment—even when earlier turns are not yet loaded in the DOM—with highlight feedback and landing stabilization.
* **Full Chat History Sync & Caching:** Click the sync icon in the outline header to automatically load all earlier virtualized turns in long conversations (or click again to cancel), with local per-account caching for instant outline restoration on return visits.

---

### 2. Markdown Export

Export full conversations into well-structured, standardized `.md` files with support for code blocks, tables, LaTeX math, and attachment badges.

* **One-Click Download:** Click the download icon in the outline header to automatically sync earlier history (while preserving your reading position) and save a `.md` file named after your conversation title.
* **Smart Heading Demotion:** To avoid polluting outline trees in Typora, VS Code, or Obsidian, headings inside AI responses are dynamically demoted to level 3 (`###`) and below. Comments inside code blocks remain strictly intact.
* **Customizable Export Fields:** Toggle the following items in the extension settings popup:
  * Prompt sequence numbers (e.g. `## 1. User Prompt`)
  * Original chat URL
  * Active Google account email
* **Compact Attachment Grouping:** Prompts containing multiple images or file attachments are grouped and formatted cleanly per round.

---

### 3. 1-Click Export to Obsidian

Directly transfer conversations into your local Obsidian vault via the official Obsidian URI protocol without manual copy-pasting or file creation.

* **Official URI Protocol Dispatch:** Uses `obsidian://new` with the official clipboard transit route (Obsidian 1.7.2+) to send full conversations to the local Obsidian desktop client without third-party plugins or URL truncation.
* **Custom Note Title & Destination Folder:** Specify the note title and any target folder (e.g. `Gemini` or `Work/AI`); non-existent subfolders are automatically created by Obsidian.
* **Quick History Chips:** Automatically remembers recently used folders. Click any chip to fill the input instantly.
* **Default Folder and Direct Export:** Check **"Set as default folder and don't ask again"** in the modal (or turn off **"Ask for folder on export"** in the popup settings) to export directly on subsequent clicks without prompting.
* **Target Vault Selection:** Configure a specific Vault name in settings, or leave blank to write into your currently active Obsidian vault.

---

### 4. Smart Background Desktop Notifications

Free yourself to switch tabs during long generations. Receive native desktop notifications as soon as the model finishes.

* **Generation Completion Alert:** Sends an OS desktop alert when generation finishes. Clicking the notification focuses the corresponding browser window and tab.
* **Smart Do-Not-Disturb:** Only triggers when the tab is hidden or inactive (e.g. switched tabs, minimized, or working in another window without recent interaction). It will never interrupt you while actively viewing the page.
* **Conversation Title Context:** Includes the current conversation title so you know which task finished when juggling multiple chats.

---

### 5. Personalization Settings Center

Click the extension icon in your browser toolbar to open the configuration popup with instant auto-saving (localized in English, Simplified Chinese, Traditional Chinese, Japanese, and Korean).

* **Export Preferences:** Toggle conversation link, account email, and prompt sequence numbers.
* **Notification Control:** Toggle background generation completion alerts.
* **Obsidian Preferences:** Toggle folder prompt before export, configure default destination folder, and specify target Vault name.

---

## Installation

This extension officially supports **Google Chrome** and **Microsoft Edge**, and is compatible with other Chromium-based browsers (e.g. Brave, Arc).

### Method 1: Official Extension Stores (Recommended)

The easiest way to install, offering **automatic background updates** without needing Developer Mode:

* **Google Chrome:** Visit the [Chrome Web Store](https://chromewebstore.google.com/detail/apnjhdjmlcocophebheeobmbccblnmke) and click **"Add to Chrome"**.
* **Microsoft Edge:** Visit [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/mbkfokmdjdchlhfdlflkhljlocdidahp) and click **"Get"**.

After installing, click the Extensions (puzzle piece) icon in your browser toolbar and pin **Chat Outline for Google Gemini...** for quick access.

---

### Method 2: Manual Installation from Release (Offline)

If you cannot access the official extension stores or prefer installing manually:

1. **Download the ZIP Archive:**
   Go to the [Releases page](https://github.com/chenx2code/gemi-boost/releases), locate the latest release, and download `gemi-boost-vX.X.X.zip`.
2. **Extract Files:**
   Extract the downloaded `.zip` file into a permanent local folder (do not delete or move this folder after installing).
3. **Load in Browser:**
   * Open Chrome (`chrome://extensions/`) or Edge (`edge://extensions/`).
   * Enable the **"Developer mode"** toggle.
   * Click the **"Load unpacked"** button.
   * Select the extracted folder containing `manifest.json`.
4. **Pin to Toolbar:**
   Click the puzzle icon (Extensions) in your browser's toolbar, locate **Chat Outline for Google Gemini...**, and click the pin icon to keep settings readily accessible.

---

### Method 3: Load from Source Code (Developers)

1. **Clone the Repository:**
   ```bash
   git clone https://github.com/chenx2code/gemi-boost.git
   ```
2. **Load Extension:**
   Follow step 3 from Method 2 to load the cloned root directory in `chrome://extensions/` (or `edge://extensions/`).

---

## FAQ & Known Limitations

* **Why does exporting or syncing take a moment on long conversations?**
  Google Gemini virtualizes earlier turns in long conversations and only renders recent messages initially. When you export or click Sync, GemiBoost automatically scrolls upward to load all earlier turns and caches the synced outline locally so subsequent actions are fast.

* **Why does "Export to Obsidian" not open Obsidian?**
  1-Click Obsidian export requires the Obsidian desktop application (v1.7.2 or later) installed on your machine. On the first export, your browser may prompt for permission to open the `obsidian://` protocol; click "Allow".

* **Browser Compatibility:**
  Officially supports **Google Chrome** and **Microsoft Edge**, and works on most other Chromium-based browsers (e.g. Brave, Arc). Official compatibility for Firefox, Safari, or other non-Chromium browsers is not yet supported.

* **Google Gemini Interface Changes:**
  The extension depends on Google Gemini's DOM structure and network responses. Major UI redesigns by Google may affect button placement or outline parsing. If this occurs, please open an Issue and we will update promptly.

---

## License

The source code of this project is licensed under the [GNU General Public License v3.0 (GPL-3.0)](LICENSE).

The **GemiBoost** name, logo, and `icons/` assets are **All Rights Reserved** and excluded from GPL-3.0—please replace them in distributed derivatives (see [`icons/LICENSE`](icons/LICENSE)).
