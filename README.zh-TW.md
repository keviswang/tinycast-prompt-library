# Tinycast 提示詞庫

[English](README.md)

在 Mac 上收集常用提示詞。用快捷鍵叫出 **Search Prompts**，輸入幾個字，在右側預覽 Markdown，按 Return 就能貼回原本的輸入框。

搜尋會同時比對標題、內文及標籤。例如輸入 `review 中文`，就能找到標籤有 `review`、內文包含「中文」的提示詞。右上角可以按標籤篩選。收藏會置頂，接著是最近使用的提示詞，尚未使用的則依標題排列。

## 安裝

1. 下載 [tinycast-prompt-library.zip](https://github.com/keviswang/tinycast-prompt-library/releases/latest/download/tinycast-prompt-library.zip) 並解壓縮。安裝資料夾內應有 `package.json`、`search-prompts.js` 和 `assets/`。
2. 在 [Tinycast](https://tinycast.dev/docs/extensions/installing/) 開啟 **Settings → Extensions**，啟用擴充功能，選擇 **Install → Add from folder**，再選取剛才解壓縮的資料夾。
3. 為 **Search Prompts** 設定全域快捷鍵，例如 `⌘ ⇧ P`。若要直接貼上，請在 macOS 授予 Tinycast「輔助使用」權限。
4. 第一次開啟時，按 Return 新增提示詞，或按 `⌘ K` 選擇 **Import Prompts** 匯入備份。

安裝預先建置的 ZIP 不需要 Node.js。GitHub 自動產生的 Source code 壓縮檔需要自行建置。更新前先匯出備份，再從新資料夾重新安裝。解除安裝會刪除本機提示詞庫。

## 快捷鍵

| 快捷鍵 | 功能 |
| --- | --- |
| Return | 貼上選取的提示詞 |
| ⌘ Return | 複製提示詞 |
| ⌘ N | 新增 |
| ⌘ E | 編輯 |
| ⌘ D | 加入或取消收藏 |
| ⌃ X | 確認後刪除 |
| ⌘ K | 開啟操作選單，可匯入或匯出 |

標籤可用中文或英文逗號分隔。複製與貼上會保留原文、換行和 `{clipboard}` 等字樣。預覽會跳脫獨立成行的圖片語法，避免自動載入外部圖片。使用次數依複製和貼上操作計算，即使目標程式拒絕貼上也會計入。

## 手動同步到 GitHub Gist

同步是選用功能。第一次同步前，建議先用 **Export Library** 留一份本機備份。

1. 在每台 Mac 安裝 [GitHub CLI](https://cli.github.com/)，執行 `gh auth login --hostname github.com --scopes gist`，登入同一個帳號。已登入但缺少權限時，可執行 `gh auth refresh -h github.com -s gist`。
2. 在有提示詞的 Mac 開啟 **Search Prompts → ⌘ K → Sync with GitHub Gist**。第一次建立時留空 **Gist ID**，選 **Review Sync**，確認帳號和兩邊的增刪修改數量，再按 **Sync**。
3. 同步成功後再次開啟同步畫面，就能選取並複製 **Gist ID**。在另一台 Mac 的相同欄位貼上這串 ID，按 **Review Sync** 核對後同步。請勿貼整條網址。清空欄位會建立另一份 Gist。
4. 以後每次要交換更新時，再執行一次同步。請先在修改端完成同步，再到另一台同步，避免兩台同時寫入。若上傳時網路中斷，先到 GitHub 檢查結果再重試。

只接受自己帳號下的 Secret Gist。同步檔 `tinycast-prompt-library.json` 上限為 1 MB，包含 ID、標題、內文、標籤和收藏。使用次數及最近使用時間留在各台 Mac。擴充功能透過 GitHub CLI 驗證，只在本機額外記住最近的 Gist ID 和各筆資料的雜湊值。

第一次連接會依 ID 合併兩邊的資料。後續同步會套用單邊修改和刪除。兩邊都修改同一筆時，會保留雲端版本，並為本機版本加上 `(local copy)`。一邊刪除、另一邊修改時會保留修改。若只想新增資料、不想同步刪除，請用 **Import Prompts**。

**知道 [Secret Gist](https://docs.github.com/en/get-started/writing-on-github/editing-and-sharing-content-with-gists/creating-gists) 網址的人都能讀取內容和歷史版本。** 刪掉提示詞後，舊版本仍可能保留原文。請勿同步密碼、金鑰或敏感資料。

## 備份與分享

- **Export Library** 會在你選的資料夾建立帶時間戳記的 JSON 檔。
- **Import Prompts** 只會加入新的 ID，已存在的 ID 會略過。若檔案內的 ID 重複或任一筆格式錯誤，整份檔案都不會匯入。匯入檔和合併後的提示詞庫各有 10 MiB 上限。
- 每筆提示詞要有唯一的字串 `id`、標題 `title` 和內文 `body`。可選欄位有 `tags`、`favorite`、`uses` 和 `lastUsed`。可參考[範例 JSON](README.md#backups-and-sharing)。

提示詞存放在 Tinycast 的本機 LocalStorage，無須登入或串接 AI 服務。[Tinycast 的內建備份](https://tinycast.dev/docs/reference/backup/)不包含擴充功能資料。匯出檔以明文保存全部提示詞和使用紀錄，分享前請檢查內容。複製的文字也可能留在剪貼簿歷史中。

## 從原始碼建置

準備 Node.js 24、npm 和 macOS 內建的 `zip`，在專案根目錄執行以下指令。

```sh
npm ci --ignore-scripts
npm run package
```

這會執行型別檢查、單元測試和建置，產生 `dist/tinycast-prompt-library.zip`。開發時可執行 `npm run build`，再從 Tinycast 載入 `dist/tinycast-prompt-library/`。若 Tinycast 安裝在 `/Applications`，可執行 `npm run test:runtime`，使用實際的 JavaScript 執行環境與模擬的系統介面測試。

## 參與貢獻

[回報問題](https://github.com/keviswang/tinycast-prompt-library/issues/new)時，請提供 macOS 和 Tinycast 版本、重現步驟、預期結果與實際結果。請使用虛構的提示詞，避免在公開的 Issue 或 Pull Request 中貼出 Token、Gist 網址或提示詞庫備份。

提交 Pull Request 前，請為改動的行為補上測試並執行 `npm run check`。若修改介面，也請說明在 Tinycast 中測試過哪些操作。

[MIT 授權](LICENSE)
