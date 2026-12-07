# 接手前端改版，AI 助手未上線時顯示即將推出

- 狀態：已採用
- 日期：2026/12/07

## 背景

協作者的改版 PR [#7](https://github.com/NCCU-AI-SYSTEM/CourseLangChain-frontend/pull/7) 加了首頁、政大 AI 助手頁與一套設計規格，在沒有審查的情況下合併。PR 說明列的三件合併前事項（解衝突、正式環境沒有 AI 助手後端、gateway 的 CSP）和測試清單都沒有勾。

## 考慮過的選項

PR #7 列了兩個做法：

- (a) 把 AI 助手入口藏起來或標成即將推出，選課助理的新介面先上線。
- (b) 先在部署 repo 加上助手服務與 `/assistant-api/` 路由。

## 決定

- 合併後補審，另開 PR 修正，修完才部署。
- 採 (a) 的方向。前端依 `GET /assistant-api/config` 判斷是否上線：只有 2xx、JSON、且 `live_available` 是布林值才算。未上線時入口標即將推出、不能點。
- 部署端的 gateway 對 `/assistant-api/` 回固定的 503 JSON。助手服務交付後改成轉發，前端不用改。
- 順手拿掉首頁對估算志願序的宣傳，後端還沒有那兩條路由。

## 理由與依據

- 補審結果是 0 個 CRITICAL、1 個 HIGH、3 個 MEDIUM。HIGH：`/assistant-api/ask` 落到 SPA fallback 回 200 的 HTML，入口可以點但每一題都連線中斷（前端改版審查 2026/12/07）。
- MEDIUM 之一是新增的課號檢查只收純數字，擋掉 115-1 的 133 門含英文字母的課。
- 修正 PR 再審一次，找到 1 個 HIGH（答案核對說明插進條件鏈，幾乎每則純文字答案下面都出現沒有產生回答）、1 個 MEDIUM、5 個 LOW；修完 `pnpm test` 12/12 個測試檔通過（[#8](https://github.com/NCCU-AI-SYSTEM/CourseLangChain-frontend/pull/8)）。
- 上線驗證時發現正式版在瀏覽器 console 印出提問與回答，用公用電腦看得到，[#9](https://github.com/NCCU-AI-SYSTEM/CourseLangChain-frontend/pull/9) 拿掉，並在正式建置時移除 `console.log`、`info`、`debug`。

## 後果與風險

- 2026/12/07 19:29 上線，20:55 套用 #9。
- AI 助手的後端尚未部署，入口一直是即將推出。
- 沒有處理：localStorage 讀取規則的收緊（改嚴可能丟掉已存資料）、全形英數課號、DESIGN.md 不在 repo。

## 相關連結

- [#7](https://github.com/NCCU-AI-SYSTEM/CourseLangChain-frontend/pull/7)、[#8](https://github.com/NCCU-AI-SYSTEM/CourseLangChain-frontend/pull/8)、[#9](https://github.com/NCCU-AI-SYSTEM/CourseLangChain-frontend/pull/9)
- [CourseLangChain-all #9](https://github.com/NCCU-AI-SYSTEM/CourseLangChain-all/pull/9)
