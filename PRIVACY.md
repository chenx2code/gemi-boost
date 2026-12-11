# Privacy Policy for GemiBoost

Last updated: December 8, 2026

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
  - Used strictly to inject content scripts into Google Gemini to render the collapsible conversation navigation outline, inspect Gemini page responses in memory on your device to recover original attachment filenames, scroll-sync earlier virtualized turns, extract conversation text and locally generated artifacts (such as videos, generated files, and Canvas outputs, plus optional page metadata such as the chat URL or active Google account email only when explicitly enabled by the user during export) for local Markdown/ZIP download and 1-click Obsidian export, and detect when prompt generation completes.
  - When exporting to Obsidian, the extension writes the generated Markdown to your local system clipboard and invokes the local `obsidian://` URI protocol so your desktop Obsidian app can create the note directly on your device.
  - All extracted content, bundled files, and metadata remain strictly on your local device (with transient account lookup state cleared immediately after export) and are never logged remotely or transmitted off your device.
  - The extension never accesses any other websites, domains, or tabs beyond what you explicitly authorize.

- **Optional Host Access (`https://*.googleusercontent.com/*`, `https://lh3.google.com/*`)**:
  - Declared as optional host permissions (`optional_host_permissions`) and **never requested automatically**. They are requested only when you explicitly click to allow Google image bundling in the extension settings popup.
  - Used strictly on-device in the extension background worker when you trigger a Markdown/ZIP export, so full-resolution Gemini-generated images hosted on `lh3.googleusercontent.com` (and redirected through Google's `lh3.google.com` image CDN) can be fetched locally into your exported `.zip` archive instead of remaining cookie-dependent external URLs.
  - If not granted, exports continue working normally (videos, generated files, and Canvas artifacts still bundle locally with zero extra permissions, while images remain as external URLs).

- **`storage` Permission**:
  - Used solely with `chrome.storage.local` (with a bounded browser `localStorage` fallback if the extension storage context is unavailable) to store your extension preferences (such as notification toggles, Markdown export options, Obsidian vault and default folder settings, and up to 5 recently used Obsidian folders) and locally cached per-account conversation outlines (including user prompt previews/text and attachment labels) directly on your device for faster restoration.
  - No data is synchronized across devices via cloud accounts (`chrome.storage.sync` is not used) or sent to any external server.

- **`notifications` Permission**:
  - Used to display a native desktop notification when a background prompt generation completes in Google Gemini, alerting you that your response is ready and focusing the corresponding browser window and tab when clicked.

## 4. Data Retention and Deletion
All preferences and cached conversation outlines are stored exclusively on your device. Outline caches are automatically bounded and rotated by an on-device LRU storage limit. You can delete all stored preferences and cached outlines at any time by clearing extension/site storage in your browser or uninstalling the extension.

## 5. Third-Party Sharing
We do not sell, trade, license, or share any user data with third parties.

## 6. Security
Because all processing (generating and caching conversation outlines, compiling Markdown, and transferring notes to your local Obsidian app) occurs entirely within your local browser environment, your data never leaves your computer.

## 7. Changes to This Policy
If we make any changes to this Privacy Policy, the updated version will be posted here with an updated "Last updated" date.

## 8. Contact
If you have any questions or feedback regarding this Privacy Policy or the extension, please open an issue on our GitHub repository:
[https://github.com/chenx2code/gemi-boost/issues](https://github.com/chenx2code/gemi-boost/issues)
