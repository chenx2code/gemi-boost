<div align="center">
  <img src="https://raw.githubusercontent.com/chenx2code/gemi-boost/master/icons/icon128.png" width="100" alt="GemiBoost Logo" />
  <h1>GemiBoost</h1>
  <p><b>Chat outline, Markdown / ZIP download, and Obsidian export for Google Gemini</b></p>
  <p>English · <a href="README_zh.md">简体中文</a> · <a href="README_zh-TW.md">繁體中文</a> · <a href="README_ja.md">日本語</a> · <a href="README_ko.md">한국어</a></p>
  <p>
    <a href="https://chromewebstore.google.com/detail/apnjhdjmlcocophebheeobmbccblnmke?utm_source=github&utm_medium=referral&utm_campaign=readme_en"><img src="https://badgen.net/chrome-web-store/v/apnjhdjmlcocophebheeobmbccblnmke?icon=chrome" alt="Chrome Web Store Version" /></a>
    <a href="https://microsoftedge.microsoft.com/addons/detail/mbkfokmdjdchlhfdlflkhljlocdidahp"><img src="https://badgen.net/edge-addons/v/mbkfokmdjdchlhfdlflkhljlocdidahp?icon=https%3A%2F%2Fapi.iconify.design%2Fbi%2Fbrowser-edge.svg%3Fcolor%3Dwhite" alt="Microsoft Edge Add-ons Version" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPLv3-blue.svg" alt="License: GPL v3" /></a>
    <a href="PRIVACY.md"><img src="https://img.shields.io/badge/Privacy-Local--Only-green.svg" alt="Privacy Policy" /></a>
  </p>
</div>

---

**GemiBoost** is a browser extension built for Google Gemini (`gemini.google.com`), compatible with Google Chrome, Microsoft Edge, and other Chromium-based browsers. It delivers a collapsible sidebar outline for long conversation navigation, full chat history sync, complete Markdown / ZIP downloads (including uploaded files, Gemini-generated images, audio/video, and Canvas), 1-click Obsidian export (Save Directly to Vault & Obsidian ZIP), and background completion alerts.

---

## Features

### 1. Conversation Outline and Quick Navigation

A collapsible Material Design 3 sidebar outline (automatically adapting to Gemini's light and dark themes) to eliminate endless scrolling through multi-turn chats.

* **Sidebar Outline Panel:** Click the list icon in the top toolbar to slide out the outline, displaying chronological numbered user prompt previews with live scroll-spy highlighting.
* **Smart Attachment Badges:** Distinguishes attachment types with color-coded icons and tags—covering images (with original filename recovery), PDFs, code files and imported GitHub repositories, spreadsheets and documents, folders, audio/video, archives, and quoted text.
* **Smooth High-Speed Cruise & Stabilization:** Click any outline entry to smoothly scroll to the target turn or attachment—even when earlier turns are not yet loaded in the DOM—with highlight feedback and landing stabilization.
* **Full Chat History Sync & Caching:** Click the sync icon in the outline header to automatically load all earlier virtualized turns in long conversations (or click again to cancel), with local per-account caching for instant outline restoration on return visits.
* **Click-to-Origin Quote Jump:** Click any submitted quote card inside a follow-up prompt to smoothly jump back to the exact original passage in an earlier Gemini reply with temporary highlight feedback—supporting LaTeX math, cross-paragraph selections, and automatic upward loading of earlier virtualized turns.

---

### 2. Markdown & Complete ZIP Download (Media, Files & Canvas)

Download clean `.md` files—or package your conversation alongside **uploaded files, Gemini-generated images, audio/video, and Canvas** into a local `.zip` archive—with full support for code blocks, tables, and LaTeX math.

* **One-Click Bundled Download:** Click the download icon in the outline header to automatically sync earlier history (while preserving your reading position). With **Attachments (ZIP)** enabled by default (toggleable in settings), GemiBoost bundles uploaded files (images, PDFs, documents, code), Gemini-generated images and audio/video, and Canvas artifacts into `<Title>.zip`. Both `.md` and `.html` Canvases are saved as standalone files under `assets/` (referenced as links in regular ZIP downloads, and via embed syntax for `.md` Canvases in Obsidian exports). Text-only conversations automatically skip zipping and download a single `.md` file.
* **On-Demand Image Saving:** Audio/video, non-image uploaded files, and Canvas bundle locally with zero extra permissions. To save Gemini-generated images and Google-hosted uploaded images locally instead of relying on temporary external links, click **Allow** once under **Attachments (ZIP)** in settings (without it, downloads still work with external image links preserved).
* **Automatic Heading Hierarchy:** To keep outline trees clean in Typora, VS Code, and Obsidian, headings inside AI responses are automatically demoted to level 3 (`###`) and below without touching `#` comments inside code blocks.
* **Customizable Fields:** Toggle prompt sequence numbers (e.g. `## 1. <Prompt>`), original chat URL, active Google account email, and attachment bundling in settings. Multiple images or files are grouped cleanly per turn.
* **Clear Boundaries (Saved Locally vs. Linked):** Individual files are capped at **80 MB** and total attachments per download or export at **400 MB** to keep the browser responsive (oversized items are skipped with a notice or original link). Cloud files from Google Drive, Docs, Sheets, and Slides are preserved as original links.

---

### 3. 1-Click Export to Obsidian (Save Directly to Vault & Obsidian ZIP)

Send plain-text notes quickly or archive full conversations—including **uploaded files, Gemini-generated images, audio/video, and Canvas**—straight into your Obsidian Vault.

* **Three Seamless Export Modes:**
  * **Save Directly to Vault (Recommended):** Bind your local Obsidian Vault folder once to save `<Note>.md` and `./assets/<Note>/` directly into your chosen subfolder, with one-click **Open in Obsidian**. When a local folder is bound, plain-text conversations also save directly into your Vault.
  * **Obsidian ZIP (Extract & Drop):** Designed for macOS iCloud Vaults, protected system folders, or browsers without direct folder saving. Unlike regular ZIP downloads (which wrap files inside a `<Title>/` folder), an Obsidian ZIP extracts straight into your target note folder with no manual reorganization needed, producing the exact same layout as saving directly to your Vault. (When a chat has no attachments and no local folder is bound, single-file zipping is skipped and the note transfers via `obsidian://new`.)
  * **`obsidian://` URI (Plain Text):** Used when **Include attachments** is unchecked—or when a chat has no attachments—and no local folder is bound. Sends Markdown via the official `obsidian://new` clipboard route (Obsidian 1.7.2+) with zero setup, and lets you specify a target Vault name in settings (leave blank for the active Vault).
* **Duplicate Policy (Update vs. Copy):** All Obsidian exports record `chat_id` in YAML Frontmatter. When saving directly to a local Vault, re-exporting to the same folder automatically recognizes whether an existing note belongs to the same conversation—choose **Update** (overwrites `<Note>.md` in place) or **Copy** (appends ` (2)`, ` (3)` to keep older snapshots). If you have already added manual notes, custom tags, or `[[backlinks]]` in Obsidian, choose **Copy** or rename the title to avoid overwriting your edits. Different conversations that share the same title are always saved as numbered copies so they never overwrite each other.
* **Custom Title, Folder & Silent Export:** Customize the note title, destination folder (e.g. `Gemini` or `Work/AI`), and recent folder chips in the export dialog. Check **"Remember settings and don't ask again"** (or turn off **"Ask before each export"** in settings) for one-click silent exports.
* **Built-In Export Guide:** Click the `?` icon next to **Obsidian Settings** (or **Learn more** on any fallback notice) to view folder layouts, permissions, and troubleshooting anytime—no internet connection required.

---

### 4. Smart Background Desktop Notifications

Free yourself to switch tabs during long generations. Receive native desktop notifications as soon as the model finishes.

* **Generation Completion Alert:** Sends an OS desktop alert when generation finishes. Clicking the notification focuses the corresponding browser window and tab.
* **Smart Do-Not-Disturb:** Only triggers when the tab is hidden or inactive (e.g. switched tabs, minimized, or working in another window without recent interaction). It never interrupts you while you are viewing the current chat.
* **Conversation Title Display:** Includes the current conversation title so you know which task finished when juggling multiple chats.

---

### 5. Personalization Settings Center

Click the extension icon in your browser toolbar to open the configuration popup with instant auto-saving (localized in English, Simplified Chinese, Traditional Chinese, Japanese, and Korean).

* **Export Preferences:** Toggle conversation link, account email, prompt sequence numbers, and **Attachments (ZIP)** (enabled by default), plus grant on-demand local download access for Google-hosted images.
* **Notification Control:** Toggle background generation completion alerts.
* **Obsidian Settings:** Toggle **Ask before each export** and **Attachments**, configure the default note folder, manage local Vault folder binding or switch to Obsidian ZIP mode, specify a target Vault name for URI mode (leave blank for the active Vault), set the default **When note exists** (`Update` / `Copy`) policy, and open the built-in export guide via `?`.

---

## Installation

This extension officially supports **Google Chrome** and **Microsoft Edge**, and is compatible with other Chromium-based browsers (e.g. Brave, Arc).

### Method 1: Official Extension Stores (Recommended)

The easiest way to install, offering **automatic background updates** without needing Developer Mode:

* **Google Chrome:** Visit the [Chrome Web Store](https://chromewebstore.google.com/detail/apnjhdjmlcocophebheeobmbccblnmke?utm_source=github&utm_medium=referral&utm_campaign=readme_en) and click **"Add to Chrome"**.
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

* **Why does downloading, exporting, or syncing take a moment on long conversations?**
  Google Gemini virtualizes earlier turns in long conversations and only renders recent messages initially. When you download, export, or click Sync, GemiBoost automatically scrolls upward to load all earlier turns and caches the synced outline locally so subsequent actions are fast.

* **What if my macOS iCloud Vault or a protected system folder cannot be saved to directly?**
  Chromium security policies block browser extensions from writing directly into iCloud Drive or protected system folders. There is no need to move your Vault—click **Download ZIP once** or **Always use ZIP** on the notification, then extract the Obsidian ZIP straight into your note folder for the exact same result.

* **Why were some images, large files, or Google Drive files not bundled into the download?**
  Make sure you clicked **Allow** under **Attachments (ZIP)** in GemiBoost settings. Individual files larger than **80 MB** or total attachments exceeding **400 MB** are skipped and kept as notices or links. Cloud files from Google Drive, Docs, Sheets, and Slides are preserved as original links.

* **Why don't `.html` Canvas files show up or preview inside Obsidian?**
  Open Obsidian **Settings → Files and links** and enable **Show all file types**. To preview interactive `.html` pages directly inside an Obsidian tab, install the **Local Web Page Viewer** community plugin.

* **Why does "Export to Obsidian" or "Open in Obsidian" not open Obsidian?**
  Make sure the **Obsidian desktop application (v1.7.2 or later)** is installed, your browser did not block the `obsidian://` protocol prompt, and—when saving directly to a local Vault—the Vault folder has been opened in Obsidian at least once.

* **Browser Compatibility:**
  Officially supports **Google Chrome** and **Microsoft Edge**, and works on most other Chromium-based browsers (e.g. Brave, Arc). Official compatibility for Firefox, Safari, or other non-Chromium browsers is not yet supported.

* **Google Gemini Interface Changes:**
  The extension depends on Google Gemini's DOM structure and network responses. Major UI redesigns by Google may affect button placement or outline parsing. If this occurs, please open an Issue and we will update promptly.

---

## License

The source code of this project is licensed under the [GNU General Public License v3.0 (GPL-3.0)](LICENSE).

The **GemiBoost** name, logo, and `icons/` assets are **All Rights Reserved** and excluded from GPL-3.0—please replace them in distributed derivatives (see [`icons/LICENSE`](icons/LICENSE)).
