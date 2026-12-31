# Privacy Policy for GemiBoost

Last updated: December 20, 2026

## 1. Introduction
**GemiBoost** (*Chat Outline for Google Gemini: Markdown, Obsidian Export & Notifications*) is committed to protecting your privacy. This extension is designed as a local-first productivity tool for Google Gemini (`https://gemini.google.com/*`). We firmly believe in complete transparency and user privacy.

## 2. Data Collection and Usage
**GemiBoost does NOT collect, store on external servers, sell, or transmit any personal information, sensitive data, browsing history, or user activity.**

Specifically:
- **No Remote Data Collection**: We do not track, collect, or monitor your prompts, AI responses, attachments, model outputs, account details, or personal communications on any server.
- **No Remote Telemetry**: We do not use any external analytics services, telemetry trackers, advertising frameworks, or third-party tracking scripts.
- **No External Servers**: The extension has no external backend server and does not transmit any information off your device.

## 3. Permissions Used and Why
The extension requests only the minimum set of permissions necessary to function:

- **Host Access (`https://gemini.google.com/*`)**:
  - Used strictly to inject content scripts into Google Gemini to render the collapsible conversation navigation outline, inspect Gemini page responses in memory on your device to recover original attachment filenames, scroll-sync earlier virtualized turns, extract conversation text and locally available artifacts (such as audio, videos, generated files, and Canvas outputs, plus optional page metadata such as the chat URL or active Google account email only when explicitly enabled by the user during export) for local Markdown/ZIP download and 1-click Obsidian export, and detect when prompt generation completes.
  - When exporting to Obsidian, the extension supports three local-only paths depending on your settings: (1) saving `<Note>.md` (and `./assets/<Note>/` when attachments exist) directly into a single local Obsidian Vault folder that you explicitly select and authorize via the browser's File System Access API (checking for existing note filenames and reading only the leading frontmatter (up to 2 KB) of matching notes inside the target note folder to detect duplicate `chat_id` (or `source` URL) values for Update vs. Copy), (2) generating a local Obsidian ZIP download in browser memory, or (3) writing the generated Markdown to your local system clipboard and invoking the local `obsidian://` URI protocol so your desktop Obsidian app can create the note directly on your device.
  - All extracted content, bundled files, and metadata remain strictly on your local device (with transient account lookup state cleared immediately after export) and are never logged remotely or transmitted off your device.
  - The extension never accesses any other websites, domains, tabs, or local directories beyond what you explicitly authorize.

- **Optional Host Access (`https://*.googleusercontent.com/*`, `https://lh3.google.com/*`)**:
  - Declared as optional host permissions (`optional_host_permissions`) and **never requested automatically**. They are requested only when you explicitly click **Allow** for Google image saving in the extension settings popup.
  - Used strictly on-device in the extension background worker when you trigger a Markdown/ZIP download or Obsidian export, so full-resolution Gemini-generated images and Google-hosted uploaded images hosted on `*.googleusercontent.com` (and redirected through Google's `lh3.google.com` image CDN) can be saved locally into your `.zip` archive or bound Obsidian Vault instead of remaining cookie-dependent external URLs.
  - If not granted, downloads and exports continue working normally (audio, videos, non-image uploaded files, and Canvas artifacts still bundle locally with zero extra permissions, while images remain as external URLs).

- **Local Folder Access (Browser File System Access API — Optional, User-Initiated)**:
  - Never requested automatically and requires no extra manifest permission. Activated only when you explicitly pick your Obsidian Vault folder through the browser's native folder picker and approve folder access.
  - Access is strictly limited by the browser to the single folder you select. The folder handle is stored exclusively on your device in browser `IndexedDB` for `gemini.google.com` so you do not have to re-pick your Vault on every export, and is never transmitted anywhere.
  - You can revoke or clear this binding at any time by clicking `×` next to the Vault name in GemiBoost settings or revoking **File editing** permission for `gemini.google.com` in your browser's site settings.

- **`storage` Permission**:
  - Used solely with `chrome.storage.local` (with a bounded browser `localStorage` fallback if the extension storage context is unavailable, plus `localStorage` in the built-in offline Obsidian guide page for your display language and light/dark theme preference) to store your extension preferences (such as notification toggles, Markdown/ZIP download options, Obsidian export preferences, duplicate policy, and up to 5 recently used Obsidian folders), locally cached per-account conversation outlines (including user prompt previews/text and attachment labels), and bounded per-account quote-origin anchors (source turn IDs and short surrounding context snippets, capped at 40 chats via on-device LRU) directly on your device for faster restoration and click-to-origin quote navigation.
  - No data is synchronized across devices via cloud accounts (`chrome.storage.sync` is not used) or sent to any external server.

- **`notifications` Permission**:
  - Used to display a native desktop notification when a background prompt generation completes in Google Gemini, alerting you that your response is ready and focusing the corresponding browser window and tab when clicked.

## 4. Data Retention and Deletion
All preferences, cached conversation outlines, quote-origin anchors, and any optional Obsidian folder handle are stored exclusively on your device. Outline and quote-anchor caches are automatically bounded and rotated by on-device LRU storage limits. You can clear your bound Obsidian folder anytime from GemiBoost settings (`×`), or delete all stored preferences, folder handles, cached outlines, and quote anchors by clearing extension storage and `gemini.google.com` site data in your browser or uninstalling the extension.

## 5. Third-Party Sharing
We do not sell, trade, license, or share any user data with third parties.

## 6. Security
Because all processing (generating and caching conversation outlines, compiling Markdown and ZIP archives, saving directly to your user-selected Obsidian folder, or transferring notes to your local Obsidian app) occurs entirely within your local browser environment, your data never leaves your computer.

## 7. Changes to This Policy
If we make any changes to this Privacy Policy, the updated version will be posted here with an updated "Last updated" date.

## 8. Contact
If you have any questions or feedback regarding this Privacy Policy or the extension, please open an issue on our GitHub repository:
[https://github.com/chenx2code/gemi-boost/issues](https://github.com/chenx2code/gemi-boost/issues)
