/**
 * 回答過程的純函式:事件解析、篩選過程的句子、等待語、計時。
 *
 * pnpm test 會跑;單獨跑:pnpm exec tsx src/composables/answerProgress.test.ts
 */
import {
  createTimer,
  displayText,
  funnelText,
  IDLE_AFTER_MS,
  parseProgress,
  parseQueue,
  parseSearch,
  queueDeadline,
  queueLeftSec,
  queueText,
  pickPhase,
  rankText,
  relaxedText,
  ROTATE_MS,
  waitingFor,
  waitingText,
} from "./answerProgress";

let pass = 0;
let fail = 0;
function check(cond: boolean, name: string) {
  if (cond) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.log(`  ✗ ${name}`);
  }
}

console.log("[progress 事件]");
{
  const p = parseProgress({ type: "progress", stage: "warming", text: "正在喚醒模型（約 15 秒）…", eta_sec: 15 });
  check(p?.stage === "warming" && p.etaSec === 15, "warming 帶 eta");
  check(parseProgress({ stage: "tool", text: "準備查詢課程" })?.etaSec === null, "沒有 eta 是 null");
  check(parseProgress({ stage: "secret_stage", text: "x" }) === null, "不認得的 stage 不顯示");
  check(parseProgress({ stage: "tool", text: "  " }) === null, "空字串不顯示");
  check(parseProgress({ stage: "tool", text: 3 }) === null, "text 不是字串不顯示");
  check(parseProgress(null) === null, "null 不會丟例外");
}

console.log("[search 事件]");
const SEARCH = {
  type: "search",
  conditions: [{ label: "星期", text: "星期三" }, { label: "主題", text: "機器學習" }, { label: "", text: "壞的" }],
  funnel: [
    { text: "全部課程", left: 2813 },
    { text: "星期三", left: 412 },
    { text: "英文授課", left: 37 },
    { text: "壞的", left: "x" },
  ],
  relaxed: [],
  rank: "依主題「機器學習」排序",
  shown: 10,
};
{
  const t = parseSearch(SEARCH)!;
  check(t.conditions.length === 2 && t.funnel.length === 3, "格式不對的項目略過");
  check(funnelText(t) === "共 2,813 門 → 星期三 412 門 → 英文授課 37 門", "漏斗句子(千分位)");
  check(rankText(t) === "依主題「機器學習」排序，列出前 10 門", "排序句子");
  check(relaxedText(t) === "", "沒有放寬就不說");
  const relaxed = parseSearch({ ...SEARCH, relaxed: [{ label: "授課語言", left: 412 }] })!;
  check(relaxedText(relaxed) === "符合的課太少，依序放寬了授課語言（放寬後 412 門）", "放寬了哪項");
  check(rankText(parseSearch({ ...SEARCH, shown: 0 })!) === "依主題「機器學習」排序，沒有可列出的課", "一門都沒有");
  check(parseSearch({ type: "search" }) === null, "沒有內容回 null");
  check(parseSearch(undefined) === null, "undefined 不會丟例外");
}

console.log("[等待語]");
check(waitingText("thinking", IDLE_AFTER_MS - 1) === "", "還沒等太久:不輪播");
{
  const a = waitingText("thinking", IDLE_AFTER_MS);
  const b = waitingText("thinking", IDLE_AFTER_MS + ROTATE_MS);
  check(a !== "" && b !== "" && a !== b, "等太久:每隔一段時間換一句");
}
check(waitingText("tool", IDLE_AFTER_MS, null, true).includes("課程"), "課程工具執行中才說在翻課程資料");
check(!waitingText("tool", IDLE_AFTER_MS, null, false).includes("課程"), "其他工具(Moodle 等)用中性句");
check(parseProgress({ stage: "tool", text: "x", course: true })?.course === true, "progress 的 course 旗標");
check(!waitingText("thinking", IDLE_AFTER_MS).includes("課程手冊"), "思考階段不說在翻課程手冊");
check(waitingText("warming", 0, 15) === "正在喚醒模型，大約還要 15 秒…", "喚醒模型:倒數");
check(waitingText("warming", 5200, 15) === "正在喚醒模型，大約還要 10 秒…", "喚醒模型:倒數到 10 秒");
check(waitingText("warming", 16000, 15) === "模型載入或思考中，請稍候…", "倒數完:不宣稱是哪一種");
check(waitingText("connecting", IDLE_AFTER_MS).startsWith("伺服器"), "連線階段的等待語");

console.log("[狀態列選句:三種後端]");
{
  const base = { answering: false, runningGroup: null, lastNote: null, statusText: "", lastThought: null, waiting: "" };
  const w = { hasProgress: false, gotMessage: false, stage: "connecting" as const, idleMs: 0, etaSec: null, courseTool: false };
  // 送出後還沒有任何訊息
  check(pickPhase({ ...base, lastThought: "正在連線至伺服器…" }) === "正在連線至伺服器…", "連線中:顯示連線句");
  check(waitingFor({ ...w, idleMs: IDLE_AFTER_MS }).startsWith("伺服器"), "連線太久:輪播連線等待語");
  // 新版選課助理:progress
  const tool = { ...w, hasProgress: true, gotMessage: true, stage: "tool" as const, courseTool: true };
  check(waitingFor({ ...tool, idleMs: 1000 }) === "", "新後端:剛有進度不輪播");
  check(pickPhase({ ...base, lastNote: "準備查詢課程…", waiting: waitingFor({ ...tool, idleMs: IDLE_AFTER_MS }) }) === "正在翻課程手冊…",
    "新後端:太久沒事件就輪播");
  // 舊版選課助理:只有 meta 與 status
  const old = { ...w, gotMessage: true, stage: "received" as const, idleMs: 60000 };
  check(waitingFor(old) === "", "舊後端:不輪播");
  check(pickPhase({ ...base, lastNote: "正在查詢課程…", statusText: "正在查詢課程…" }) === "正在查詢課程…", "舊後端:顯示 status 句");
  // 政大 AI 助手:step/status,meta 晚到或沒來,stage 停在 connecting
  check(waitingFor({ ...w, gotMessage: true, idleMs: 60000 }) === "", "AI 助手:收過訊息後就不輪播連線等待語(meta 沒來也一樣)");
  check(pickPhase({ ...base, runningGroup: "搜尋資料庫：獎學金", waiting: "x" }) === "搜尋資料庫：獎學金", "AI 助手:跑到一半的區塊優先");
  check(pickPhase({ ...base, answering: true, waiting: "x" }) === "正在整理回覆…", "出字之後:整理回覆");
}

console.log("[思考中]");
check(displayText("note", "我先查星期三的課。") === "思考中：我先查星期三的課。", "note 加上思考中");
check(displayText("tool", "正在找機器學習相關的課…") === "正在找機器學習相關的課…", "其他句子照原文");

console.log("[計時]");
{
  let now = 1000;
  const { timing, mark } = createTimer(() => now);
  now = 1120;
  mark("firstEventMs");
  now = 1500;
  mark("firstEventMs");
  mark("firstProgressMs");
  now = 9000;
  mark("firstTokenMs");
  check(timing.firstEventMs === 120, "只記第一次");
  check(timing.firstProgressMs === 500 && timing.firstTokenMs === 8000, "各時間點相對送出");
  check(timing.totalMs === null, "還沒結束是 null");
}

console.log("[排隊]");
{
  const q = parseQueue({ type: "queue", ahead: 2, eta_sec: 45 });
  check(q?.ahead === 2 && q.etaSec === 45 && !q.started, "排隊中帶人數與秒數");
  check(parseQueue({ type: "queue", ahead: 1 })?.etaSec === null, "沒有 eta 是 null");
  check(parseQueue({ type: "queue", ahead: 0, started: true })?.started === true, "輪到了");
  check(parseQueue({ type: "queue", ahead: "2" }) === null, "人數不是數字不顯示");
  check(queueText(2, 45) === "前面還有 2 人，約 45 秒", "人數與秒數");
  check(queueText(1, null) === "前面還有 1 人，請稍候…", "沒有秒數");
  check(queueText(1, 38) === "前面還有 1 人，約 40 秒", "10 秒以上取 5 的倍數");
  check(queueText(1, 7) === "前面還有 1 人，約 7 秒", "10 秒以下照實");
  check(queueText(1, 0) === "前面還有 1 人，快輪到你了…" && queueText(1, -3) === "前面還有 1 人，快輪到你了…", "數到 0 改說快輪到了");
  // 只減不增:第一次 30 秒;15 秒後重送 20 秒(比剩下的 15 秒長)不倒退;再重送 5 秒就提前
  let due = queueDeadline(null, 0, 30);
  check(queueLeftSec(due, 15000) === 15, "倒數");
  due = queueDeadline(due, 15000, 20);
  check(queueLeftSec(due, 15000) === 15, "新預估較長時不倒退");
  due = queueDeadline(due, 16000, 5);
  check(queueLeftSec(due, 16000) === 5, "新預估較短時提前");
  check(queueDeadline(due, 17000, null) === due, "沒有預估時維持原本的倒數");
  check(queueLeftSec(null, 0) === null, "從沒有預估是 null");
  check(queueLeftSec(queueDeadline(null, 0, 10), 12000)! <= 0, "超過時間不會變回正數");
  const base = { hasProgress: false, gotMessage: true, idleMs: 0, etaSec: null, courseTool: false };
  check(waitingFor({ ...base, stage: "queued", queueAhead: 3, queueLeftSec: 30 }) === "前面還有 3 人，約 30 秒", "排隊中狀態列馬上顯示，不等閒置");
  check(waitingFor({ ...base, stage: "received", queueAhead: null }) === "", "輪到之後回到原本的邏輯");
}

console.log(`\n結果:${pass} passed, ${fail} failed`);
if (fail) throw new Error(`${fail} 項失敗`);
