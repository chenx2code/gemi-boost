<div align="center">
  <img src="https://raw.githubusercontent.com/chenx2code/gemi-boost/master/icons/icon128.png" width="100" alt="GemiBoost Logo" />
  <h1>GemiBoost</h1>
  <p><b>Google Gemini 對話目錄、Markdown / ZIP 下載與 Obsidian 匯出</b></p>
  <p><a href="README.md">English</a> · <a href="README_zh.md">简体中文</a> · 繁體中文 · <a href="README_ja.md">日本語</a> · <a href="README_ko.md">한국어</a></p>
  <p>
    <a href="https://chromewebstore.google.com/detail/apnjhdjmlcocophebheeobmbccblnmke?utm_source=github&utm_medium=referral&utm_campaign=readme_zh_tw"><img src="https://badgen.net/chrome-web-store/v/apnjhdjmlcocophebheeobmbccblnmke?icon=chrome" alt="Chrome Web Store Version" /></a>
    <a href="https://microsoftedge.microsoft.com/addons/detail/mbkfokmdjdchlhfdlflkhljlocdidahp"><img src="https://badgen.net/edge-addons/v/mbkfokmdjdchlhfdlflkhljlocdidahp?icon=https%3A%2F%2Fapi.iconify.design%2Fbi%2Fbrowser-edge.svg%3Fcolor%3Dwhite" alt="Microsoft Edge Add-ons Version" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPLv3-blue.svg" alt="License: GPL v3" /></a>
    <a href="PRIVACY.md"><img src="https://img.shields.io/badge/Privacy-Local--Only-green.svg" alt="Privacy Policy" /></a>
  </p>
</div>

---

**GemiBoost** 是專為 Google Gemini（`gemini.google.com`）設計的瀏覽器擴充功能，相容於 Google Chrome、Microsoft Edge 及其他 Chromium 核心瀏覽器。它提供長對話側邊欄目錄導覽、完整對話紀錄同步、含上傳檔案、Gemini 生成圖片／影音與 Canvas 的 Markdown / ZIP 完整下載、Obsidian 一鍵匯出（直接儲存至本機保管庫與專用 ZIP），以及背景回覆通知等功能。

---

## 功能特色

### 1. 長對話目錄與快速導覽

在對話右側提供可隨時收合的 Material Design 3 側邊欄大綱目錄（自動配合 Gemini 淺色與深色主題），免去在冗長多輪對話中反覆捲動翻找提問的困擾。

* **側邊欄目錄面板：** 點選頂部工具列的清單圖示即可展開側邊欄，依時間順序列出帶序號的使用者提問摘要預覽，並支援捲動閱讀時的即時醒目提示追蹤。
* **智慧附件標示：** 自動以彩色圖示與標籤區分各類附件，涵蓋圖片（自動還原原始檔名）、PDF、程式碼與 GitHub 儲存庫、試算表與文件、資料夾、影音、壓縮檔及引用文字等。
* **流暢捲動與穩定定位：** 點選任一目錄項目即可平滑捲動至對應對話或附件——即使較早的對話輪次尚未載入至 DOM 也能流暢前往——並帶有醒目提示回饋，確保畫面穩定停在目標位置。
* **完整對話紀錄同步與快取：** 點選目錄標頭的同步圖示，即可自動載入長對話中所有較早的虛擬化歷史輪次（再次點選可取消），並依 Google 帳戶於本機快取目錄，下次造訪時立即還原。
* **引用直達原文：** 點選追問中已送出的引用卡片，即可平滑捲動回先前回覆裡的精確原文位置並以柔和藍色醒目提示；完整支援 LaTeX 數學公式、跨段落引用，以及長對話中較早未載入輪次的自動向上檢索。

---

### 2. Markdown 與 ZIP 完整下載（含圖文、檔案與 Canvas）

支援下載純 `.md` 檔案，或將對話連同**你上傳的檔案、Gemini 生成的圖片／影音及 Canvas** 一併打包為 `.zip` 儲存至本機，完整保留程式碼區塊、表格與 LaTeX 數學公式。

* **一鍵打包下載：** 點選目錄標頭的下載圖示，自動同步較早的對話紀錄（同時保留目前的閱讀位置）。預設已開啟「**打包附件 (ZIP)**」（可於擴充功能設定中關閉），會自動將上傳檔案（圖片、PDF、文件、程式碼等）、Gemini 生成的圖片／影音與 Canvas（`.md` 與 `.html` 皆作為獨立檔案歸檔至 `assets/`；一般 ZIP 下載在內文中以連結參照，Obsidian 匯出中文件型 `.md` 以嵌入語法參照）一併打包為 `<對話標題>.zip`；純文字對話會自動略過打包，直接下載單一 `.md` 檔案。
* **視需要授權儲存圖片：** 影音、非圖片類上傳檔案與 Canvas 無須額外權限即可本機打包；Gemini 生成圖片及部分由 Google 代管的上傳圖片只需在擴充功能設定「**打包附件 (ZIP)**」下方點選一次「**允許**」即可一併儲存至本機，不再依賴暫時性外部連結（未授權時仍可正常下載，圖片保留外部連結）。
* **標題層級自動整理：** 為避免 AI 回覆中的多層標題打亂 Typora、VS Code 或 Obsidian 的大綱結構，會自動將回覆內的標題調整為第三層（`###`）以下，不會誤改程式碼區塊內的 `#` 註解。
* **彈性可設定選項：** 可於設定視窗自由開啟或關閉提問序號（例如 `## 1. <提問內容>`）、對話原連結、目前 Google 帳戶電子郵件以及附件打包開關；多張圖片或檔案附件會依輪次精簡歸類排版。
* **清晰邊界（本機儲存 vs 保留外部連結）：** 單一檔案上限 **80 MB**、單次下載或匯出累計上限 **400 MB**（超出項目會自動略過並保留說明或原連結，避免瀏覽器記憶體溢位）；Google 雲端硬碟、Docs、Sheets、Slides 等雲端檔案保留原始連結參照。

---

### 3. Obsidian 一鍵匯出（直接儲存至保管庫 & 專用 ZIP）

支援純文字快速寫入，也支援將完整對話連同**你上傳的檔案、Gemini 生成的圖片／影音及 Canvas** 一併歸檔至你的 Obsidian 保管庫。

* **三種無縫匯出方式：**
  * **直接儲存至本機保管庫（推薦）：** 綁定一次本機 Obsidian 保管庫資料夾後，直接將 `<筆記>.md` 與 `./assets/<筆記>/` 寫入目標資料夾，完成後可一鍵點選「**在 Obsidian 中開啟**」；已綁定本機資料夾時，純文字對話也會直接儲存至保管庫。
  * **Obsidian 專用 ZIP（解壓即用）：** 專為 macOS iCloud 保管庫、系統受限目錄或不支援直接儲存至本機資料夾的瀏覽器設計。一般 ZIP 會多包一層 `<對話標題>/` 資料夾，而 Obsidian 專用 ZIP 解壓縮後直接拖入目標筆記資料夾即可，無須手動整理層級，效果與直接儲存至保管庫完全一致（無附件且未綁定本機資料夾時會略過單檔 ZIP，直接改走 `obsidian://new`）。
  * **`obsidian://` URI 純文字直連：** 未勾選「**包含附件**」且未綁定本機資料夾時（或附件模式下無附件且未綁定本機資料夾時），透過官方 `obsidian://new` 剪貼簿通道（Obsidian 1.7.2+）零設定開啟筆記，並可於設定中指定目標保管庫名稱（保留空白則寫入目前開啟的保管庫）。
* **重複匯出策略（更新 vs 副本）：** 所有 Obsidian 匯出皆會在 YAML Frontmatter 中記錄 `chat_id`；直接儲存至本機保管庫時，再次匯出至同一資料夾可據此自動判斷是否為同一對話——可選擇「**更新**」（原地完整覆寫 `<筆記>.md` 為最新進度；若已在筆記中新增手寫註記、自訂標籤或雙向連結，建議改選「**副本**」或修改標題）或「**副本**」（自動附加 ` (2)`、` (3)` 保留舊版快照）；不同對話恰巧同名時會自動存為副本，防止誤覆寫。
* **自訂標題、資料夾與靜默匯出：** 匯出視窗支援自訂筆記標題、目標資料夾（例如 `Gemini` 或 `Work/AI`）與最近使用資料夾標籤；勾選「**記住設定，下次不再詢問**」（或於設定視窗關閉「**每次匯出前詢問**」）即可一鍵靜默匯出。
* **內建匯出指南：** 擴充功能設定「Obsidian 設定」旁提供 `?` 說明按鈕，寫入受限時提示條也附帶「**瞭解更多**」，無須連線即可隨時查閱目錄結構、權限說明與常見排查。

---

### 4. 智慧背景回覆通知

等待長篇回覆或深度推理任務時，可放心切換至其他分頁處理工作，模型完成回覆後即自動發送背景通知提醒。

* **回覆完成通知：** 模型完成整段回覆後發送系統原生通知，點選通知即可直接切換並聚焦回對應的瀏覽器視窗與分頁。
* **智慧勿擾機制：** 僅在分頁處於隱藏或非使用狀態（例如切換至其他分頁、最小化視窗或在無近期互動的其他視窗作業）時才會觸發，正在瀏覽目前對話時絕不會打擾。
* **顯示對話標題：** 通知內容會顯示目前的對話標題，同時開啟多個分頁工作時也能一目了然。

---

### 5. 個人化設定中心

點選瀏覽器工具列中的擴充功能圖示即可開啟設定視窗，所有變更皆會即時自動儲存（內建英文、簡體中文、繁體中文、日文與韓文介面）。

* **匯出偏好設定：** 自由開啟或關閉對話連結、帳戶電子郵件、提問序號與「**打包附件 (ZIP)**」（預設開啟），並可視需要授予 Google 代管圖片的本機下載權限。
* **通知設定：** 隨時開啟或關閉背景回覆通知。
* **Obsidian 設定：** 切換「**每次匯出前詢問**」與「**匯出附件**」、設定預設筆記資料夾、管理本機保管庫綁定或切換 Obsidian ZIP 模式、於 URI 模式指定目標保管庫名稱（保留空白則寫入目前開啟的保管庫）、設定「**已有筆記時**」（更新 / 副本）預設策略，並可透過 `?` 圖示隨時開啟內建匯出指南。

---

## 安裝方式

本擴充功能官方支援 **Google Chrome** 與 **Microsoft Edge**，並相容其他主流 Chromium 核心瀏覽器（如 Brave、Arc 等）。

### 方法一：從官方應用程式商店安裝（推薦）

最便利的安裝方式，無須開啟開發人員模式，並支援隨商店**於背景自動更新**：

* **Google Chrome：** 前往 [Chrome 線上應用程式商店](https://chromewebstore.google.com/detail/apnjhdjmlcocophebheeobmbccblnmke?utm_source=github&utm_medium=referral&utm_campaign=readme_zh_tw)，點選「**加到 Chrome**」（Add to Chrome）。
* **Microsoft Edge：** 前往 [Microsoft Edge 附加元件](https://microsoftedge.microsoft.com/addons/detail/mbkfokmdjdchlhfdlflkhljlocdidahp)，點選「**取得**」（Get）。

安裝完成後，點選瀏覽器工具列右上角的拼圖圖示（擴充功能），找到 **Google Gemini 對話目錄...** 並將其釘選至工具列，方便隨時檢視狀態與調整設定。

---

### 方法二：從 Release 離線安裝（無法存取商店時）

若網路環境無法存取官方商店，或偏好手動管理版本，可下載離線壓縮檔安裝：

1. **下載 ZIP 壓縮檔：**
   前往本專案的 [Releases 頁面](https://github.com/chenx2code/gemi-boost/releases)，找到最新版本並下載 `gemi-boost-vX.X.X.zip`。
2. **解壓縮檔案：**
   將下載的 `.zip` 檔案解壓縮至本機的固定資料夾中（安裝後請勿移動或刪除該資料夾）。
3. **於瀏覽器中載入擴充功能：**
   * 開啟 Chrome（`chrome://extensions/`）或 Edge（`edge://extensions/`）。
   * 開啟「**開發人員模式**」（Developer mode）開關（Chrome 位於右上角，Edge 位於左側欄）。
   * 點選「**載入未封裝項目**」（Load unpacked；Microsoft Edge 介面顯示為「載入解壓縮」）按鈕。
   * 於檔案選取視窗中，選取剛解壓縮的資料夾（確認該資料夾內直接包含 `manifest.json`）。
4. **釘選至工具列：**
   點選瀏覽器右上角的拼圖圖示（擴充功能），找到 **Google Gemini 對話目錄...** 並按下釘選圖示，將其固定於工具列以便隨時開啟設定。

---

### 方法三：從原始碼載入（開發者）

1. **Clone 專案儲存庫：**
   ```bash
   git clone https://github.com/chenx2code/gemi-boost.git
   ```
2. **載入擴充功能：**
   參照「方法二」的步驟 3，於 `chrome://extensions/`（或 `edge://extensions/`）選取 Clone 下來的專案根目錄即可。

---

## 常見問題與已知限制

* **為什麼在很長的對話中下載、匯出或同步需要稍候片刻？**
  Google Gemini 會對長對話中較早的輪次進行虛擬化處理，初始僅載入近期的訊息。點選下載、匯出或同步按鈕時，GemiBoost 會自動向上捲動載入全部歷史輪次，並將同步後的目錄快取於本機，讓後續操作能快速完成。

* **macOS iCloud 保管庫或系統受限目錄無法直接寫入怎麼辦？**
  Chromium 核心瀏覽器的安全原則會禁止擴充功能直接寫入 iCloud 雲碟或系統目錄。無須搬移保管庫，於提示條選擇「**本次下載 ZIP**」或「**以後預設用 ZIP**」，將 Obsidian 專用 ZIP 解壓縮後直接拖入筆記資料夾即可達到與直接儲存至保管庫一致的效果。

* **為什麼部分圖片、大型檔案或 Google 雲端硬碟檔案沒有一併打包下載？**
  請先確認已在擴充功能設定「**打包附件 (ZIP)**」下方點選「**允許**」；單一附件超過 **80 MB** 或單次總計超過 **400 MB** 時會自動略過並保留說明／連結；Google 雲端硬碟、Docs、Sheets、Slides 屬於雲端協作資源，僅保留原連結。

* **`.html` 格式的 Canvas 在 Obsidian 裡看不到或無法預覽？**
  請在 Obsidian 開啟**設定 → 檔案與連結**，啟用「**偵測所有的副檔名**」；若想直接在 Obsidian 分頁內預覽互動網頁，可搭配社群外掛 **Local Web Page Viewer**。

* **點選「匯出至 Obsidian」或「在 Obsidian 中開啟」沒有開啟應用程式？**
  請確認本機已安裝 **Obsidian 桌面版應用程式（v1.7.2 以上）**、瀏覽器未封鎖 `obsidian://` 協定提示，且使用本機保管庫儲存模式時該保管庫資料夾至少已在 Obsidian 中開啟過一次。

* **瀏覽器相容性說明：**
  官方支援 **Google Chrome** 與 **Microsoft Edge**（同時相容多數其他 Chromium 核心瀏覽器，如 Brave、Arc）；尚未對 Firefox、Safari 等非 Chromium 瀏覽器提供官方支援。

* **Google Gemini 介面改版影響：**
  本擴充功能仰賴 Google Gemini 目前的前端 DOM 結構與網路回應。若 Google 官方進行大幅度介面改版，可能會影響部分按鈕位置或目錄解析。如遇此情況，歡迎提出 Issue，我們會盡快修復並更新。

---

## 授權條款

本專案的原始碼採用 [GNU General Public License v3.0 (GPL-3.0)](LICENSE) 釋出。

**GemiBoost** 名稱、Logo 及 `icons/` 視覺資產皆**保留所有權利**，不包含於 GPL-3.0 授權範圍內；散布衍生作品時請替換為您自己的名稱與圖示（詳見 [`icons/LICENSE`](icons/LICENSE)）。
