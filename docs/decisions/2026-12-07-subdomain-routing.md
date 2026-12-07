# 依主機名稱分流到選課助理與 AI 助手

- 狀態：提議中（#10 寫這份紀錄時尚未合併）
- 日期：2026/12/07

## 背景

希望選課助理與 AI 助手各有自己的子網域（`course.<base>`、`docs.<base>`），主網域顯示首頁。

## 考慮過的選項

- 建置時用環境變數指定網域。
- 前端從目前的 `location.hostname` 推出 base，同一個映像放到任何網域都能用，原始碼不用寫網域。

## 決定

#10 目前採第二種：

| 主機名稱 | `/` | 舊路徑 |
|---|---|---|
| `<base>`、localhost、IP | 首頁 | `/schedule`、`/assistant` 照舊 |
| `course.<base>` | 選課助理 | `/schedule` 導到 `/`；`/assistant` 換到 `docs.<base>` |
| `docs.<base>` | AI 助手 | `/assistant` 導到 `/`；`/schedule` 換到 `course.<base>` |

子網域頁面的 logo 與回首頁連結連回主網域，兩個助理之間的切換連到對方子網域。

## 功能上的後果

- 主網域自己看不出子網域有沒有設定好。
- localStorage 依 origin 分開，主網域的 `/schedule` 和 `course.<base>` 的課表不共用；深淺色設定各自記。

## 相關連結

- [#10](https://github.com/NCCU-AI-SYSTEM/CourseLangChain-frontend/pull/10)
