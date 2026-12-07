# 接手前端改版，AI 助手未上線時顯示即將推出

- 狀態：已採用
- 日期：2026/12/07

## 背景

改版 PR #7 加了首頁、政大 AI 助手頁與一套設計規格，沒有審查就合併。AI 助手的後端還不存在。

## 考慮過的選項

PR #7 列了兩個做法：

- (a) 把 AI 助手入口藏起來或標成即將推出，選課助理的新介面先用。
- (b) 先把助手服務接上。

## 決定

- 合併後補審，另開 PR 修正（#8）。
- 採 (a)。前端依 `GET /assistant-api/config` 判斷助手是否可用：只有 2xx、JSON、且 `live_available` 是布林值才算。不可用時入口標即將推出、不能點。助手接上後前端不用改。
- 拿掉首頁對估算志願序的宣傳，後端還沒有那兩條路由。
- 課號檢查接受含英文字母的課號。
- 正式建置不在瀏覽器 console 印出提問與回答（#9），避免公用電腦看得到。

## 功能上的後果

- 助手後端接上之前，入口一直是即將推出。
- 沒有處理：localStorage 讀取規則的收緊（改嚴可能丟掉已存資料）、全形英數課號、DESIGN.md 不在 repo。

## 相關連結

- [#7](https://github.com/NCCU-AI-SYSTEM/CourseLangChain-frontend/pull/7)、[#8](https://github.com/NCCU-AI-SYSTEM/CourseLangChain-frontend/pull/8)、[#9](https://github.com/NCCU-AI-SYSTEM/CourseLangChain-frontend/pull/9)
