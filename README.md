# Google 試算表記帳系統

## 放置位置
把這三個檔案放在同一個資料夾中：

- `index.html`
- `styles.css`
- `app.js`

## 需要先填入的地方
打開 `app.js`，把這兩個值改成你的設定：

- `GOOGLE_CLIENT_ID`
- `SPREADSHEET_ID`

## 你還要做的設定
1. 到 Google Cloud Console 建立 OAuth Client ID，類型選 **Web application**。
2. 把你的網站網址加入 **Authorized JavaScript origins**。
3. 啟用 **Google Sheets API**。
4. 在 OAuth 同意畫面加入測試帳號或發佈設定。
5. 讓你的 Google 帳號對該試算表有編輯權限。

## 怎麼開啟
用本機伺服器開啟，例如：

- VS Code Live Server
- `python -m http.server`
- `npx serve`

不要直接用 `file://` 開啟，OAuth 通常會失敗。

## 試算表欄位對應
這個前端會讀取：

- `欄位表!A2:C`
- `記帳紀錄!A2:K`

如果你的欄位名稱或工作表名稱不同，請同步修改 `app.js` 內的設定。
