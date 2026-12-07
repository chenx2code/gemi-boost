<div align="center">
  <img src="https://raw.githubusercontent.com/chenx2code/gemi-boost/master/icons/icon128.png" width="100" alt="GemiBoost Logo" />
  <h1>GemiBoost</h1>
  <p><b>Google Gemini 對話目錄、Markdown 下載與 Obsidian 匯出</b></p>
  <p><a href="README.md">English</a> · <a href="README_zh.md">简体中文</a> · 繁體中文 · <a href="README_ja.md">日本語</a> · <a href="README_ko.md">한국어</a></p>
  <p>
    <a href="https://chromewebstore.google.com/detail/apnjhdjmlcocophebheeobmbccblnmke"><img src="https://badgen.net/chrome-web-store/v/apnjhdjmlcocophebheeobmbccblnmke?icon=chrome" alt="Chrome Web Store Version" /></a>
    <a href="https://microsoftedge.microsoft.com/addons/detail/mbkfokmdjdchlhfdlflkhljlocdidahp"><img src="https://badgen.net/edge-addons/v/mbkfokmdjdchlhfdlflkhljlocdidahp?icon=https%3A%2F%2Fapi.iconify.design%2Fbi%2Fbrowser-edge.svg%3Fcolor%3Dwhite" alt="Microsoft Edge Add-ons Version" /></a>
    <a href="https://github.com/chenx2code/gemi-boost/releases"><img src="https://img.shields.io/github/v/release/chenx2code/gemi-boost?label=Release" alt="Latest Release" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPLv3-blue.svg" alt="License: GPL v3" /></a>
  </p>
</div>

---

**GemiBoost** 是專為 Google Gemini（`gemini.google.com`）設計的瀏覽器擴充功能，相容於 Google Chrome、Microsoft Edge 及其他 Chromium 核心瀏覽器。它提供長對話側邊欄目錄導覽、完整對話紀錄同步、結構化 Markdown 下載、Obsidian 一鍵匯出以及背景回覆通知等功能，全面提升對話整理、知識管理與日常工作流程體驗。

---

## 功能特色

### 1. 長對話目錄與快速導覽

在對話右側提供可隨時收合的 Material Design 3 側邊欄大綱目錄（自動配合 Gemini 淺色與深色主題），免去在冗長多輪對話中反覆捲動翻找提問的困擾。

* **側邊欄目錄面板：** 點選頂部工具列的清單圖示即可展開側邊欄，依時間順序列出帶序號的使用者提問摘要預覽，並支援捲動閱讀時的即時醒目提示追蹤。
* **智慧附件標示：** 自動辨識並以彩色圖示與標籤標示各類附件，包含可還原原始檔名的圖片（`[PNG]`、`[IMG]`）、PDF（`[PDF]`）、程式碼檔案與匯入的 GitHub 儲存庫（`[GitHub]`、`[Code]`、`[PY]` 等）、試算表與文件（`[CSV]`、`[MD]`、`[DOC]`）、資料夾（`[Folder]`）、音訊／影片（`[Audio]`、`[Video]`）、壓縮檔（`[ZIP]`）、Ask Gemini 引用文字（`[Quote]`）以及一般檔案（`[File]`）。
* **流暢捲動與穩定定位：** 點選任一目錄項目即可平滑捲動至對應對話或附件——即使較早的對話輪次尚未載入至 DOM 也能流暢前往——並帶有醒目提示回饋，確保畫面穩定停在目標位置。
* **完整對話紀錄同步與快取：** 點選目錄標頭的同步圖示，即可自動載入長對話中所有較早的虛擬化歷史輪次（再次點選可取消），並依 Google 帳戶於本機快取目錄，下次造訪時立即還原。

---

### 2. Markdown 下載

一鍵將完整對話匯出為結構清晰、排版工整的 `.md` 檔案，完整保留程式碼區塊、表格、LaTeX 數學公式與附件資訊。

* **一鍵下載：** 點選目錄標頭的下載圖示，自動同步較早的對話紀錄（同時保留目前的閱讀位置），並直接下載以對話標題命名的 Markdown 檔案。
* **標題層級自動降階：** 為避免 AI 回覆中的多層標題打亂 Typora、VS Code 或 Obsidian 的大綱結構，會自動將回覆內的標題調整為第三層（`###`）以下，同時嚴格保留程式碼區塊內的 `#` 註解不被誤改。
* **彈性匯出偏好設定：** 可於擴充功能設定視窗中自由開啟或關閉以下匯出項目：
  * **提問序號**（例如 `## 1. 使用者提問`）
  * **對話連結**（原始對話連結）
  * **帳戶電子郵件**（目前的 Google 帳戶電子郵件）
* **精簡的附件與圖片排版：** 同一則提問中包含多張圖片或檔案附件時，會自動歸類整理，讓匯出文件保持清爽易讀。

---

### 3. Obsidian 一鍵匯出

透過官方 Obsidian URI 協定將目前對話直接寫入本機 Obsidian 保管庫（Vault），省去手動複製貼上與建立筆記的繁瑣步驟。

* **官方 URI 協定整合：** 使用 `obsidian://new` 協定搭配官方剪貼簿暫存傳遞機制（Obsidian 1.7.2+），無須第三方外掛即可將完整對話穩定寫入本機 Obsidian 桌面版應用程式，防止內容被截斷。
* **自訂筆記標題與目標資料夾：** 匯出時可自由指定筆記標題與存放路徑（例如 `Gemini` 或 `Work/AI`），尚未建立的多層子資料夾會由 Obsidian 自動建立。
* **最近使用的資料夾：** 自動記錄近期使用過的目標資料夾，點選標籤即可快速帶入欄位。
* **預設資料夾與直接匯出：** 於匯出視窗中勾選「**設為預設資料夾且不再詢問**」（或於設定視窗中關閉「**匯出前詢問目標資料夾**」），往後點選按鈕即可直接匯出，無須再次確認。
* **指定保管庫（Vault）：** 可於設定中指定目標保管庫名稱；保留空白時建立於目前開啟的保管庫。

---

### 4. 智慧背景回覆通知

等待長篇回覆或深度推理任務時，可放心切換至其他分頁處理工作，模型完成回覆後即自動發送背景通知提醒。

* **回覆完成通知：** 模型完成整段回覆後發送系統原生通知，點選通知即可直接切換並聚焦回對應的瀏覽器視窗與分頁。
* **智慧勿擾機制：** 僅在分頁處於隱藏或非使用狀態（例如切換至其他分頁、最小化視窗或在無近期互動的其他視窗作業）時才會觸發，正在瀏覽頁面時絕不會跳出通知打擾。
* **對話標題辨識：** 通知內容會顯示目前的對話標題，同時開啟多個分頁工作時也能一目了然。

---

### 5. 個人化設定中心

點選瀏覽器工具列中的擴充功能圖示即可開啟設定視窗，所有變更皆會即時自動儲存（內建英文、簡體中文、繁體中文、日文與韓文介面）。

* **匯出偏好設定：** 自由開啟或關閉對話連結、帳戶電子郵件與提問序號。
* **通知設定：** 隨時開啟或關閉背景回覆通知。
* **Obsidian 設定：** 切換是否在匯出前詢問目標資料夾、設定預設資料夾與保管庫（Vault）名稱。

---

## 安裝方式

本擴充功能官方支援 **Google Chrome** 與 **Microsoft Edge**，並相容其他主流 Chromium 核心瀏覽器（如 Brave、Arc 等）。

### 方法一：從官方應用程式商店安裝（推薦）

最便利的安裝方式，無須開啟開發人員模式，並支援隨商店**於背景自動更新**：

* **Google Chrome：** 前往 [Chrome 線上應用程式商店](https://chromewebstore.google.com/detail/apnjhdjmlcocophebheeobmbccblnmke)，點選 **「加到 Chrome」**（Add to Chrome）。
* **Microsoft Edge：** 前往 [Microsoft Edge 附加元件](https://microsoftedge.microsoft.com/addons/detail/mbkfokmdjdchlhfdlflkhljlocdidahp)，點選 **「取得」**（Get）。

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

* **為什麼在很長的對話中匯出或同步需要稍候片刻？**
  Google Gemini 會對長對話中較早的輪次進行虛擬化處理，初始僅載入近期的訊息。點選匯出或同步按鈕時，GemiBoost 會自動向上捲動載入全部歷史輪次，並將同步後的目錄快取於本機，讓後續操作能快速完成。

* **點選「匯出至 Obsidian」後沒有開啟應用程式？**
  一鍵匯出功能須在本機預先安裝 **Obsidian 桌面版應用程式（v1.7.2 以上版本）**。首次使用時，瀏覽器可能會跳出是否允許開啟 `obsidian://` 協定的確認視窗，點選「開啟 Obsidian」或「允許」即可。

* **瀏覽器相容性說明：**
  官方支援 **Google Chrome** 與 **Microsoft Edge**（同時相容多數其他 Chromium 核心瀏覽器，如 Brave、Arc）；尚未對 Firefox、Safari 等非 Chromium 瀏覽器提供官方支援。

* **Google Gemini 介面改版影響：**
  本擴充功能仰賴 Google Gemini 目前的前端 DOM 結構與網路回應。若 Google 官方進行大幅度介面改版，可能會影響部分按鈕位置或目錄解析。如遇此情況，歡迎提出 Issue，我們會盡快修復並更新。

---

## 授權條款

本專案的原始碼採用 [GNU General Public License v3.0 (GPL-3.0)](LICENSE) 釋出。

**GemiBoost** 名稱、Logo 及 `icons/` 視覺資產皆**保留所有權利**，不包含於 GPL-3.0 授權範圍內；散布衍生作品時請替換為您自己的名稱與圖示（詳見 [`icons/LICENSE`](icons/LICENSE)）。
