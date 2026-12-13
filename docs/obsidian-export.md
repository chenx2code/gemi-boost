# Exporting Gemini Conversations with Attachments to Obsidian

GemiBoost supports two modes when exporting Google Gemini conversations to Obsidian.

---

## 1. Export Modes Compared

| Feature | Plain Text Mode (`obsidian://` URI) | Attachments Mode (Direct Vault Write / Obsidian ZIP) |
| :--- | :--- | :--- |
| **Setup** | Zero folder binding needed | Bind your local Obsidian Vault folder once (or use ZIP fallback) |
| **Output** | Markdown note transferred via clipboard | Markdown note + images, audio, video, files & Canvas HTML/MD |
| **Cross-device / iCloud Vaults** | Works seamlessly via Obsidian app | Use **Obsidian ZIP fallback** if your Vault resides in macOS iCloud |
| **Markdown Format** | YAML Frontmatter (`title`, `chat_id`, `exported_at`, `tags`) + turns | Same YAML Frontmatter + local `./assets/<Note>/` relative embeds |

---

## 2. Output Folder & Attachment Structure

Both Direct Vault Write and Obsidian ZIP exports organize notes cleanly inside your chosen note folder (e.g., `Gemini/`):

```text
<Obsidian Vault>/
└── <Note folder>/
    ├── <Note Title>.md
    └── assets/
        └── <Note Title>/
            ├── turn01_user_img01.png
            ├── turn01_img01.png
            ├── report.pdf
            └── canvas_demo.html
```

* **Collision & In-Place Update Protection**: GemiBoost embeds `chat_id` in the note's YAML Frontmatter. Re-exporting the same Gemini conversation updates `<Note Title>.md` in place; exporting a different conversation with the same title automatically appends ` (2)`, ` (3)` to both the `.md` filename and its `assets/<Note Title> (2)/` directory so attachments never collide.
* **Empty-Attachment Optimization**: If a conversation has no downloadable attachments, Direct Vault Write skips creating an empty `assets/` directory, and Obsidian ZIP fallback transfers the note via `obsidian://new` directly without producing a 1-file ZIP.

---

## 3. macOS iCloud Vaults & Chromium `kBlockAllChildren` Restriction

If your Obsidian Vault is stored inside **macOS iCloud Drive** (`~/Library/Mobile Documents/iCloud~md~obsidian/Documents/`), Chromium-based browsers enforce the `kBlockAllChildren` security policy on the `~/Library` hierarchy and will block `showDirectoryPicker()` from granting write access to that folder.

* **Do NOT move your iCloud Vault solely for browser extensions** if you rely on iCloud Drive sync across iPhone/iPad/Mac.
* Instead, click **"Download ZIP once"** or **"Always use ZIP"** on the fallback toast (or enable ZIP fallback when prompted). GemiBoost packages `<Note Title>.md` and `assets/<Note Title>/` cleanly without an outer wrapper folder so you can extract and drop them straight into your iCloud Vault folder in Finder.
* Obsidian ZIP also acts as a safe recovery path whenever Direct Vault Write encounters write errors such as a moved or deleted Vault folder, denied permissions, insufficient disk space, or locked files. Unlike a generic Markdown ZIP export, an Obsidian ZIP includes Obsidian-ready YAML Frontmatter and uses a flat folderless layout so extracting and dragging it directly into your target note folder produces the exact same result as a normal export.
* You can switch back to Direct Vault Write anytime in the GemiBoost popup (`Connect vault` button) or inside the Obsidian export modal.

---

## 4. Persistent Folder Permissions & Re-binding

* **Chrome 122+ Persistent Permissions**: When you bind a local Vault folder, Chrome remembers read/write permission across browser restarts (or displays a single-click native re-authorization prompt if needed, without making you browse for the directory again).
* **Clearing or Changing Your Vault**: Click **`×`** next to the bound Vault name in the GemiBoost extension popup (or **`Change`** inside the Obsidian export modal) to clear the binding and select a different local Vault on the next export.
* **Google-Hosted Generated Images**: To bundle Gemini-generated images offline, ensure Google image host access (`Allow`) is granted in the GemiBoost popup under **Export Preferences → Attachments (ZIP)**.
