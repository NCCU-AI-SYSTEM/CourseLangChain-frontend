# 依主機名稱分流到選課助理與 AI 助手

- 狀態：提議中。[#10](https://github.com/NCCU-AI-SYSTEM/CourseLangChain-frontend/pull/10) 在 2026/12/07 寫這份紀錄時尚未合併，也沒有部署。
- 日期：2026/12/07

## 背景

對外網址開通後，希望選課助理與 AI 助手各有自己的子網域（`course.<base>`、`docs.<base>`），主網域顯示首頁。

## 考慮過的選項

- 建置時用環境變數指定網域。
- 前端從目前的 `location.hostname` 推出 base。PR #10 採這個：同一個映像放到任何網域都能用，原始碼與部署端都不用寫網域。

反向代理端的早期版本是主網域轉址到 `course.`、`docs.` 回 503。

## 決定（PR #10 目前的內容）

| 主機名稱 | `/` | 舊路徑 |
|---|---|---|
| `<base>`、localhost、IP | 首頁 | `/schedule`、`/assistant` 照舊 |
| `course.<base>` | 選課助理 | `/schedule` 導到 `/`；`/assistant` 換到 `docs.<base>` |
| `docs.<base>` | AI 助手 | `/assistant` 導到 `/`；`/schedule` 換到 `course.<base>` |

子網域頁面的 logo 與回首頁連結連回主網域，兩個助理之間的切換連到對方子網域。

## 理由與依據

- PR 說明記錄 `pnpm test` 14/14、`pnpm build` 通過，本機用 `localhost`、`course.localhost`、`docs.localhost` 實測符合上表。
- 部署後在三個正式網域逐一檢查的項目還沒勾。
- 反向代理端把三個名稱改成直接轉發同一個上游的設定是否已套用，未驗證。

## 後果與風險

- 主網域自己看不出子網域有沒有設定好。
- localStorage 依 origin 分開。`course.<base>` 的 origin 不變，舊資料還在；主網域的 `/schedule` 和 `course.` 的課表不共用。深淺色設定各網域各自記。

## 相關連結

- [#10](https://github.com/NCCU-AI-SYSTEM/CourseLangChain-frontend/pull/10)
- [對外入口](https://github.com/NCCU-AI-SYSTEM/CourseLangChain-all/blob/main/docs/decisions/2026-12-07-public-entry-reverse-tunnel.md)
