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

export type ProgressStage = "connecting" | "received" | "warming" | "thinking" | "note" | "tool" | "tool_done";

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

/** progress 事件 → {stage, text, etaSec};格式不對回 null(不顯示,也不讓串流壞掉) */
export function parseProgress(p: any): { stage: ProgressStage; text: string; etaSec: number | null } | null {
  const text = str(p?.text).trim();
  if (!text || !STAGES.has(p?.stage)) return null;
  return { stage: p.stage as ProgressStage, text, etaSec: count(p?.eta_sec) };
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

/** 依目前階段挑句子:只說真的在進行的事(查資料的階段才說在翻課程資料) */
const WAITING: Record<ProgressStage, string[]> = {
  connecting: ["伺服器還在回應，請稍候…", "連線比平常慢一點，再等一下…"],
  received: ["正在準備回答…", "還在準備，請稍候…"],
  warming: ["模型快醒了，再等一下…"],
  thinking: ["模型還在思考…", "這題想得比較久，再等一下…", "還在組織答案的方向…"],
  note: ["模型還在思考…", "這題想得比較久，再等一下…"],
  tool: ["正在翻課程手冊…", "還在比對課程資料…", "資料有點多，再等一下…"],
  tool_done: ["正在看剛拿到的資料…", "模型還在思考…", "這題想得比較久，再等一下…"],
};

/**
 * 太久沒有新事件時要顯示的句子;還不用輪播時回 ""。
 * 喚醒模型時先倒數,倒數完才輪播。
 */
export function waitingText(stage: ProgressStage, idleMs: number, etaSec: number | null = null): string {
  if (stage === "warming" && etaSec) {
    const left = etaSec - Math.floor(idleMs / 1000);
    if (left > 0) return `正在喚醒模型，大約還要 ${left} 秒…`;
  } else if (idleMs < IDLE_AFTER_MS) {
    return "";
  }
  const lines = WAITING[stage];
  const i = Math.floor(Math.max(0, idleMs - IDLE_AFTER_MS) / ROTATE_MS) % lines.length;
  return lines[i];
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
