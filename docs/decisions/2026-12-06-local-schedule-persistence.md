# 課表與志願序存在瀏覽器

- 狀態：已採用
- 日期：2026/12/06

## 背景

後端不存個人資料，課表只是每個分頁 session 在記憶體裡的副本。關分頁或後端重啟後課表就消失。

## 考慮過的選項

- 做登入並在後端保存：這次不做。
- 存在使用者瀏覽器的 localStorage，新 session 用 `/api/schedule/apply` 套回後端。採用。

## 決定

- 課表存課號、課名、學期；志願序從 sessionStorage 改到 localStorage。key 用帶版本號的固定前綴（見 `src/utils/persisted.ts`）。
- 只有串流正常結束時才以後端課表為準；斷線或套回失敗時走對照流程，避免空課表蓋掉保存的課表。
- 套不回去的課（停開、換學期、同名、衝堂）移到暫時保留區，記原因，可以再試或移除。
- 多分頁用 storage event 同步；提供清除本機資料的按鈕。成績單不存瀏覽器。
- 新對話不再清掉課表和志願序。

## 理由與依據

- 第一輪獨立審查找到 1 個 HIGH、5 個 MEDIUM、6 個 LOW。HIGH 是對話中後端重啟時，重新整理課表拿到空清單並寫回，保存的課表被清掉，其他分頁也跟著清空；接正式後端實測可重現（審查報告 2026/12/06）。
- 經過四輪審查後合併；tsx 單元測試 238 項通過，Playwright 端到端涵蓋新分頁、模擬重啟、停開課、壞資料、多分頁、清除、無痕與封鎖網站資料（[#3](https://github.com/NCCU-AI-SYSTEM/CourseLangChain-frontend/pull/3)）。

## 後果與風險

- 資料只在單一裝置與單一網域，換裝置或換網域看不到（見 [子網域路由](2026-12-07-subdomain-routing.md)）。
- 瀏覽器在收到第一個位元組前被重設時，Chrome 會自動重送 `/api/ask`，問題會在空課表上重跑。要靠後端回傳程序啟動識別碼解決，草案在 `docs/backend-instance-id-draft.md`，尚未實作。
- 清除只對當下開著的分頁有效。

## 相關連結

- [#3](https://github.com/NCCU-AI-SYSTEM/CourseLangChain-frontend/pull/3)
