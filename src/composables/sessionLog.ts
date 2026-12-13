/**
 * 對話紀錄(後端 SESSION_LOG)。
 *
 * - sessionLogEnabled():後端開著才顯示輸入框旁的告知小字;只問一次,失敗當作關閉。
 * - buildAssistantTurn() / logAssistantTurn():AI 助手的後端是合作者的服務,我們拿不到內容,
 *   所以每輪完成後由前端把問題、答案、來源送到 POST /api/session-log/assistant。
 *   後端只收這幾個欄位,字數與筆數上限和後端一致;送不出去就算了,不影響畫面。
 */
import { ref } from "vue";

export const SESSION_LOG_NOTICE = "為改善系統，對話內容會被記錄（不含成績單與 Moodle 資料）。";

const STATUS_URL = "/api/session-log/status";
const ASSISTANT_URL = "/api/session-log/assistant";
const MAX_QUESTION = 2000;
const MAX_ANSWER = 20000;
const MAX_SOURCES = 20;

const enabled = ref(false);
let statusPromise: Promise<boolean> | null = null;

export function sessionLogEnabled(fetcher: typeof fetch = fetch): Promise<boolean> {
  if (!statusPromise) {
    statusPromise = fetcher(STATUS_URL)
      .then((r) => (r.ok ? r.json() : { enabled: false }))
      .then((body) => {
        enabled.value = body?.enabled === true;
        return enabled.value;
      })
      .catch(() => false);
  }
  return statusPromise;
}

/** 告知小字用:元件掛載時呼叫一次 sessionLogEnabled(),之後看這個 ref */
export function useSessionLogNotice() {
  void sessionLogEnabled();
  return enabled;
}

export interface AssistantTurnInput {
  sessionId: string;
  question: string;
  answer: string;
  sources?: { groups: { host: string; items: { title: string; url: string }[] }[] } | null;
  live?: boolean | null;
  error?: boolean;
  elapsedMs?: number | null;
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);
const httpUrl = (u: string) => (/^https?:\/\//i.test(u) && u.length <= 500 ? u : "");

export function buildAssistantTurn(t: AssistantTurnInput) {
  const sources = (t.sources?.groups ?? [])
    .flatMap((g) => g.items.map((i) => ({ title: clip(i.title || "", 300), url: httpUrl(i.url || ""), host: clip(g.host || "", 200) })))
    .slice(0, MAX_SOURCES);
  const body: Record<string, unknown> = {
    session_id: t.sessionId,
    question: clip(t.question, MAX_QUESTION),
    answer: clip(t.answer, MAX_ANSWER),
    sources,
    error: !!t.error,
  };
  if (typeof t.live === "boolean") body.live = t.live;
  if (typeof t.elapsedMs === "number" && t.elapsedMs >= 0) body.elapsed_ms = Math.min(Math.round(t.elapsedMs), 3_600_000);
  return body;
}

export async function logAssistantTurn(t: AssistantTurnInput, fetcher: typeof fetch = fetch): Promise<void> {
  if (!t.question.trim() || !(await sessionLogEnabled(fetcher))) return;
  try {
    await fetcher(ASSISTANT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildAssistantTurn(t)),
      keepalive: true,
    });
  } catch {
    // 紀錄失敗不影響使用
  }
}
