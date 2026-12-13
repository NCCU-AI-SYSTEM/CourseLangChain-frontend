/**
 * 選課助理回答過程的顯示邏輯(純函式,不碰 Vue,方便測試):
 * 連線階段的句子、後端 progress / search 事件的解析、太久沒有新事件時的等待語、計時。
 *
 * 後端事件格式寫在 CourseLangChain 的 main.py(astream 的 docstring)。
 */

/** 連線階段:按下送出就有字,不等後端 */
export const CONNECT_TEXT = {
  connecting: "正在連線至伺服器…",
  open: "已連上伺服器，等待回應…",
  received: "後端已收到請求，開始處理",
} as const;

export type ProgressStage = "connecting" | "queued" | "received" | "warming" | "thinking" | "note" | "tool" | "tool_done";

const STAGES: ReadonlySet<string> = new Set(["warming", "thinking", "note", "tool", "tool_done"]);

export interface FunnelStep {
  text: string;
  left: number;
}
export interface RelaxedStep {
  label: string;
  left: number;
}
export interface SearchTrace {
  conditions: { label: string; text: string }[];
  funnel: FunnelStep[];
  relaxed: RelaxedStep[];
  rank: string;
  shown: number;
}

/** 思考記錄的一行:一句話,或一次課程檢索的篩選過程 */
export type ThoughtLine =
  | { id: string; kind: "text"; stage: ProgressStage; text: string }
  | { id: string; kind: "search"; search: SearchTrace };

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const count = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : null);

/** 模型自己寫的中間文字(note):是思考過程,不是答案。狀態列加上這個前綴 */
export const NOTE_PREFIX = "思考中：";

/** 狀態列與進度清單顯示的句子:note 加上「思考中：」,其他照原文 */
export const displayText = (stage: ProgressStage, text: string): string => (stage === "note" ? NOTE_PREFIX + text : text);

/** progress 事件 → {stage, text, etaSec};格式不對回 null(不顯示,也不讓串流壞掉) */
export function parseProgress(
  p: any
): { stage: ProgressStage; text: string; etaSec: number | null; course: boolean } | null {
  const text = str(p?.text).trim();
  if (!text || !STAGES.has(p?.stage)) return null;
  return { stage: p.stage as ProgressStage, text, etaSec: count(p?.eta_sec), course: p?.course === true };
}

/** search 事件 → SearchTrace;欄位缺漏的項目略過,整個沒有內容回 null */
export function parseSearch(p: any): SearchTrace | null {
  const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
  const conditions = list(p?.conditions)
    .map((c) => ({ label: str(c?.label), text: str(c?.text) }))
    .filter((c) => c.label && c.text);
  const funnel = list(p?.funnel)
    .map((s) => ({ text: str(s?.text), left: count(s?.left) }))
    .filter((s): s is FunnelStep => !!s.text && s.left !== null);
  const relaxed = list(p?.relaxed)
    .map((s) => ({ label: str(s?.label), left: count(s?.left) }))
    .filter((s): s is RelaxedStep => !!s.label && s.left !== null);
  if (!conditions.length && !funnel.length) return null;
  return { conditions, funnel, relaxed, rank: str(p?.rank), shown: count(p?.shown) ?? 0 };
}

export const formatCount = (n: number): string => n.toLocaleString("en-US");

// --- 排隊 --------------------------------------------------------------------
/** 排過隊、輪到自己時的那一句 */
export const QUEUE_STARTED_TEXT = "輪到你了，開始處理";

export interface QueueInfo {
  /** 前面還有幾人(正在回答的加上排在前面的) */
  ahead: number;
  /** 約幾秒輪到;後端還沒有最近的耗時可算時是 null */
  etaSec: number | null;
  /** 排到了,接下來是平常的進度 */
  started: boolean;
}

/** queue 事件 → QueueInfo;格式不對回 null */
export function parseQueue(p: any): QueueInfo | null {
  const ahead = count(p?.ahead);
  if (ahead === null) return null;
  const eta = count(p?.eta_sec);
  return { ahead, etaSec: eta ? eta : null, started: p?.started === true };
}

/**
 * 預計輪到的時間點(毫秒):只提前、不延後。後端每 15 秒重送一次預估,正在回答的那題超過平均時
 * 新的預估會比剩下的倒數長;畫面不跟著倒退,維持原本的倒數,數完改說快輪到了。
 */
export function queueDeadline(prev: number | null, nowMs: number, etaSec: number | null): number | null {
  if (!etaSec) return prev;
  const next = nowMs + etaSec * 1000;
  return prev === null ? next : Math.min(prev, next);
}

/** 還剩幾秒(無條件進位);沒有預估是 null */
export const queueLeftSec = (deadline: number | null, nowMs: number): number | null =>
  deadline === null ? null : Math.ceil((deadline - nowMs) / 1000);

/** 前面還有 2 人，約 45 秒;10 秒以上取 5 的倍數,數到 0 改說快輪到了;沒有預估說請稍候 */
export function queueText(ahead: number, leftSec: number | null): string {
  const head = `前面還有 ${formatCount(ahead)} 人`;
  if (leftSec === null) return `${head}，請稍候…`;
  if (leftSec <= 0) return `${head}，快輪到你了…`;
  return `${head}，約 ${leftSec < 10 ? leftSec : Math.ceil(leftSec / 5) * 5} 秒`;
}

/** 共 2,813 門 → 星期三 412 門 → 英文授課 37 門 */
export function funnelText(trace: SearchTrace): string {
  return trace.funnel
    .map((s, i) => (i === 0 ? `共 ${formatCount(s.left)} 門` : `${s.text} ${formatCount(s.left)} 門`))
    .join(" → ");
}

/** 依主題「機器學習」排序，列出前 10 門 */
export function rankText(trace: SearchTrace): string {
  if (!trace.shown) return trace.rank ? `${trace.rank}，沒有可列出的課` : "沒有可列出的課";
  return `${trace.rank || "依相關程度排序"}，列出前 ${trace.shown} 門`;
}

/** 放寬了授課語言（放寬後 412 門） */
export function relaxedText(trace: SearchTrace): string {
  if (!trace.relaxed.length) return "";
  return "符合的課太少，依序放寬了" + trace.relaxed.map((s) => `${s.label}（放寬後 ${formatCount(s.left)} 門）`).join("、");
}

// --- 等待語 ------------------------------------------------------------------
/** 多久沒有新事件就開始輪播等待語,以及每句停留多久 */
export const IDLE_AFTER_MS = 6000;
export const ROTATE_MS = 4000;

/** 依目前階段挑句子:只說真的在進行的事(課程工具執行中才說在翻課程資料) */
const WAITING: Record<ProgressStage, string[]> = {
  connecting: ["伺服器還在回應，請稍候…", "連線比平常慢一點，再等一下…"],
  // 排隊中由 waitingFor 用 queueText 顯示人數與秒數,這裡只是備用
  queued: ["正在排隊，請稍候…"],
  received: ["正在準備回答…", "還在準備，請稍候…"],
  // 倒數完不知道是還在載入還是已經在想,兩個都說
  warming: ["模型載入或思考中，請稍候…"],
  thinking: ["模型還在思考…", "這題想得比較久，再等一下…", "還在組織答案的方向…"],
  note: ["模型還在思考…", "這題想得比較久，再等一下…"],
  tool: ["工具還在執行，請稍候…", "還在等資料回來…"],
  tool_done: ["正在看剛拿到的資料…", "模型還在思考…", "這題想得比較久，再等一下…"],
};
const COURSE_TOOL_WAITING = ["正在翻課程手冊…", "還在比對課程資料…", "資料有點多，再等一下…"];

/**
 * 太久沒有新事件時要顯示的句子;還不用輪播時回 ""。
 * 喚醒模型時先倒數,倒數完才輪播。courseTool:執行中的是課程工具(後端 progress 的 course)。
 */
export function waitingText(stage: ProgressStage, idleMs: number, etaSec: number | null = null, courseTool = false): string {
  if (stage === "warming" && etaSec) {
    const left = etaSec - Math.floor(idleMs / 1000);
    if (left > 0) return `正在喚醒模型，大約還要 ${left} 秒…`;
  } else if (idleMs < IDLE_AFTER_MS) {
    return "";
  }
  const lines = stage === "tool" && courseTool ? COURSE_TOOL_WAITING : WAITING[stage];
  const i = Math.floor(Math.max(0, idleMs - IDLE_AFTER_MS) / ROTATE_MS) % lines.length;
  return lines[i];
}

// --- 狀態列選句 ----------------------------------------------------------------
export interface PhaseInput {
  /** 已經開始出答案字 */
  answering: boolean;
  /** 政大 AI 助手:跑到一半的動作區塊(已組好的「動詞：標題」),沒有是 null */
  runningGroup: string | null;
  /** 進度清單最後一行說明(status 或 progress 都會進來),沒有是 null */
  lastNote: string | null;
  statusText: string;
  /** 思考記錄最後一行文字(連線階段的句子也在裡面),沒有是 null */
  lastThought: string | null;
  /** waitingFor 的結果 */
  waiting: string;
}

/** 狀態列那一句 */
export function pickPhase(s: PhaseInput): string {
  if (s.answering) return "正在整理回覆…";
  if (s.runningGroup) return s.runningGroup;
  if (s.waiting) return s.waiting;
  if (s.lastNote) return s.lastNote;
  if (s.statusText) return s.statusText;
  if (s.lastThought) return s.lastThought;
  return "思考中…";
}

export interface WaitingInput {
  /** 收過 progress 事件(新版選課助理後端) */
  hasProgress: boolean;
  /** 收過任何一則訊息(任何後端) */
  gotMessage: boolean;
  stage: ProgressStage;
  idleMs: number;
  etaSec: number | null;
  courseTool: boolean;
  /** 排隊中:前面還有幾人;沒在排隊是 null */
  queueAhead?: number | null;
  /** 排隊中:預計還要幾秒(queueLeftSec);沒有預估是 null */
  queueLeftSec?: number | null;
}

/**
 * 等待語只用在兩種情況:還沒收到任何訊息(連線階段),或後端送 progress。
 * 舊後端與政大 AI 助手的後端(step/status)不輪播,它們的清單自己會動,蓋掉會誤導。
 */
export function waitingFor(w: WaitingInput): string {
  // 排隊中一律顯示人數與倒數,不等 IDLE_AFTER_MS
  if (w.stage === "queued" && w.queueAhead != null) return queueText(w.queueAhead, w.queueLeftSec ?? null);
  if (w.hasProgress) return waitingText(w.stage, w.idleMs, w.etaSec, w.courseTool);
  if (!w.gotMessage && w.stage === "connecting") return waitingText("connecting", w.idleMs);
  return "";
}

// --- 計時 --------------------------------------------------------------------
export interface AnswerTiming {
  /** 送出到收到後端第一個事件(meta) */
  firstEventMs: number | null;
  /** 送出到第一句後端進度(progress 或舊的 status) */
  firstProgressMs: number | null;
  /** 送出到第一個答案字 */
  firstTokenMs: number | null;
  totalMs: number | null;
}

/** 記錄送出後各個時間點;mark 只記第一次 */
export function createTimer(now: () => number) {
  const t0 = now();
  const timing: AnswerTiming = { firstEventMs: null, firstProgressMs: null, firstTokenMs: null, totalMs: null };
  const mark = (key: keyof AnswerTiming) => {
    if (timing[key] === null) timing[key] = Math.round(now() - t0);
  };
  return { timing, mark };
}
