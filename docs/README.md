# CourseLangChain-frontend 文件

> 最後確認：2026/12/06，對照 `origin/main`（`1e7da2b`，PR #4 合併後）；後端對照 CourseLangChain `main`（`4272536`）。
> 文件與程式不一致時，以程式為準，並請更新本文件。

政大選課助理的網頁介面：左邊聊天，右邊是課表面板。

決策紀錄與理由見 [decisions/](decisions/README.md)。

---

## 摘要

學生在這裡用中文提問，看到候選課程、排課方案與課表；查到的課程可以點開看詳細資料、一鍵加入課表。
課程卡片、排課方案的套用按鈕直接使用後端送來的結構化資料，課號不經過語言模型轉述。

| 功能 | 說明 |
|---|---|
| 聊天 | 串流顯示回答、目前在做哪一步與已耗時間、可中途停止 |
| 候選課程卡片 | 查課結果附「加入課表」按鈕；點開看課綱、評量、官方連結 |
| 排課方案 | 每個方案一鍵套用到課表 |
| 課表面板 | 週課表與清單兩種檢視、學分合計、手動輸入課號加課、衝堂自動替換 |
| 志願序清單 | 依課表列出要填的志願序；每門課顯示「第 k 志願，約 X%」的選上機率（只有通識與體育有官方資料）；「建議排序」算出期望選上門數最多的排法，使用者確認後才套用 |
| Moodle 登入、成績單上傳 | 個人化查詢（只存在記憶體，不落地） |
| 保存課表與志願序 | 存在使用者瀏覽器的 localStorage（`nccu-helper:v1:*`），關分頁、後端重啟後自動套回後端；套不回去的課（停開、換學期）先保留在這台裝置，由使用者決定再試或移除；同一台裝置的分頁互相同步；「清除我在這台裝置的資料」一鍵清掉。成績單與 Moodle 密碼不存瀏覽器 |
| 使用說明 | 一頁式操作指引 |

## 在系統中的位置

```mermaid
flowchart LR
    NC["NCCUCourse<br/>課程爬蟲"] -->|"SQLite"| DP["CourseDataPrep<br/>建索引、出資料包"]
    DP -->|"data.sql.gz + contract.yaml"| BE["CourseLangChain<br/>後端與對話 agent"]
    PD["CoursePreferenceData（私有）<br/>志願序資料"] -->|"JSONL"| BE
    MM["nccu-moodle-mcp<br/>Moodle MCP server"] -->|"MCP"| BE
    BE -->|"SSE / REST"| FE["CourseLangChain-frontend<br/>網頁介面"]
    ALL["CourseLangChain-all<br/>部署"] -.->|"submodule"| BE
    ALL -.->|"submodule"| FE
    classDef here fill:#fde68a,stroke:#b45309,stroke-width:2px;
    class FE here;
```

與課程檢索的關係：後端檢索到的候選課程以 SSE 側通道 `{"type": "courses", …}` 送來，
由 `CourseCandidates.vue` 畫成卡片；點開卡片時呼叫 `GET /api/courses/{course_id}` 取詳細資料。
檢索本身的說明見 [CourseLangChain/docs/RETRIEVAL.md](https://github.com/NCCU-AI-SYSTEM/CourseLangChain/blob/main/docs/RETRIEVAL.md)。

---

## 開發者指南

### 啟動

需要 Node.js 20（映像檔用 `node:20.20.2-alpine`）與 pnpm 9。不要用 npm 或 yarn：依賴版本鎖在 `pnpm-lock.yaml`
（lockfileVersion 9.0），pnpm 版本寫在 `package.json` 的 `packageManager`（`pnpm@9.15.9`）。
pnpm 不必另外安裝，用 corepack，它會讀 `packageManager` 用同一版。Node 24 以前內建 corepack；
Node 25 起不再附帶，要先 `npm install -g corepack`：

```sh
corepack enable   # 只要做一次
pnpm install
pnpm dev          # http://localhost:3000，/api 由 Vite 轉給 http://localhost:8000
pnpm build        # 型別檢查（vue-tsc）後輸出到 dist/
pnpm preview      # 在本機預覽 dist/
pnpm test         # 純邏輯測試，見下方測試一節
```

`pnpm install` 說 lockfile 不相容時，先用 `pnpm --version` 確認是 9.15.9，不要刪掉 `pnpm-lock.yaml` 重產。
要升級 pnpm，在同一個 commit 改 `packageManager` 並重產 lockfile（見 `Dockerfile` 開頭的註解）。

正式環境沒有 Node。`Dockerfile` 在 `node:20.20.2-alpine` 裡用 corepack 安裝 `packageManager` 指定的 pnpm、建出 `dist/`，
再交給 `nginx:1.31.10-alpine` 提供靜態檔。本 repo 的 `nginx.conf` 只提供靜態檔並加上 `img-src 'self' data:` 的 CSP，
不轉送 `/api/`；`/api/` 由部署端的 nginx 轉給後端（目前是 CourseLangChain-all 的 `nginx.conf`）。

`docker compose run --rm build_dist` 會在容器裡跑 `pnpm run build` 並寫到本機的 `dist/`。
改了前端要重新 build，nginx 才會拿到新版；`dist/` 若是容器以 root 寫出的，先 `sudo chown -R $USER:$USER dist`。

### 技術棧

Vue 3（`<script setup>`）＋ TypeScript ＋ Vite ＋ Tailwind CSS ＋ daisyUI；
SSE 用 `@vueuse/core` 的 `useEventSource`（瀏覽器原生 EventSource，`Chat.vue`）。
`package.json` 裡的 `@microsoft/fetch-event-source` 目前沒有被使用。

### 目錄

```
src/
  App.vue                  版面：導覽列、聊天、課表面板、課程卡片、使用說明
  components/
    NavBar.vue             新對話、使用說明、Moodle 登入、主題切換
    Intro.vue              首頁引導與範例問題、成績單上傳
    Chat.vue               訊息串流、進度與耗時、停止生成
    CourseCandidates.vue   候選課程卡片（加入課表）
    SchedulePlans.vue      排課方案（一鍵套用）
    SchedulePanel.vue      右側課表面板（週課表 / 清單、加課）
    WeekTimetable.vue      週課表格線
    PreferenceList.vue     志願序清單
    CourseDetail.vue       課程詳細資料（課綱、評量、官方連結）
    HelpGuide.vue          使用說明
    MoodleLogin.vue        Moodle 帳密（只送後端記憶體）
    ClearLocalData.vue     清除這台裝置的資料（頁內確認）
    TranscriptUpload.vue   成績單上傳
    Theme.vue              深淺色主題
    VoiceInput.vue         語音輸入（目前沒有掛載）
  composables/             狀態與邏輯：useChat、useSchedule、useSession、usePreference、
                           useCourseDetail、useHelpGuide、useMoodle、useProfile、usePeriods、
                           useTimetableLayout、useLocalData
  composables/scheduleStore.ts  課表的後端與瀏覽器同步（可注入假 API 測試）
  composables/scheduleApi.ts    課表 API 的型別與 axios 實作（逾時 15 秒）
  utils/persisted.ts       localStorage 的 key、格式驗證與讀寫（課表、志願序）
  utils/safeStorage.ts     storage 讀寫的 try/catch 包裝（無痕、封鎖網站資料）
  utils/courseText.ts      課程卡片的文字處理
```

### 呼叫的後端 API

| API | 用途 |
|---|---|
| `GET /api/ask` | 對話（SSE） |
| `GET /api/terms` | 可選學期 |
| `GET /api/courses/{course_id}` | 課程卡片 |
| `/api/schedule`、`POST /api/schedule/apply` | 課表面板、套用排課方案 |
| `POST /api/preference/chances` | 志願序清單的選上機率（`rank` 是第幾列，不是 33/66/99）；後端 `main` 還沒有，見已知問題 |
| `POST /api/preference/optimize` | 建議排序；同上 |
| `/api/profile` | 成績單 |
| `/api/moodle` | Moodle 登入狀態 |

`VoiceInput.vue` 另外會呼叫 `POST /api/upload`，但這個元件沒有掛載，後端也沒有這個路由。

SSE 的訊息格式：`{"data": "文字"}` 是回答，`{"data": "SPECIAL_END_TOKEN"}` 表示結束；
`{"type": "status" | "courses" | "plans", …}` 是側通道，分別是進度提示、候選課程、排課方案。
第一個事件是 `{"type": "meta", "request_id": …}`；出錯時的事件是 `{"data": 給使用者的訊息, "error": 例外類別, "request_id": …}`。

錯誤編號：出錯時畫面顯示 request id 的前 8 碼，可以複製完整編號，維運用它在 log 與 GlitchTip 找同一個請求。
一般 API 的伺服器錯誤（5xx）由 `src/main.ts` 的 axios 攔截器把編號接在錯誤訊息後面（`src/utils/requestId.ts`）。

### 測試

純邏輯的測試不需要瀏覽器。`pnpm test` 會用 tsx 逐一執行 `src/` 底下所有 `*.test.ts`，任何一支失敗就回非 0：

```sh
pnpm test
pnpm exec tsx src/utils/courseText.test.ts   # 只跑一支
```

### 已知問題

- 對話剛送出、瀏覽器還沒收到任何位元組時連線被重設，Chrome 會自動重送 `/api/ask`；若此時後端剛好重啟，保存的課表可能被空課表蓋掉。要後端提供程序啟動 id 才能補，草案見 [backend-instance-id-draft.md](backend-instance-id-draft.md)。
- 課表面板「再試一次」的復原請求出錯、接著重新讀後端也失敗時，前端只能用最後一次成功的回應推測狀態，畫面可能暫時和後端不一致；被換掉的課會進暫時保留，不會消失，重新整理後會對齊。建議之後改成這時設 `restorePending`，讓下一次 refresh 走 reconcile、動作前先重新對齊（`scheduleStore.ts` 的 `retryHeld`）。
- 志願序清單的選上機率與建議排序呼叫 `/api/preference/chances`、`/api/preference/optimize`，這兩個路由目前只在後端的
  `feat/survival-chances` 分支，後端 `main` 沒有，所以這兩項功能接 `main` 的後端時會失敗。
- 後端剛啟動、模型還沒載入完時提問，會顯示連線中斷，EventSource 事件：error。這是後端還沒就緒，不是前端的問題。
- 排課方案的上課日順序錯誤（例如一三二四），原因在後端 `tools/scheduler.py`：用 `sorted()` 排中文數字，
  得到的是 Unicode 碼位順序，不是星期順序。

## 相關文件

- [後端文件](https://github.com/NCCU-AI-SYSTEM/CourseLangChain/blob/main/docs/README.md)
