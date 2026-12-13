import { ref } from "vue";

/**
 * 專題展留言板(展後整個移除:components/guestbook/、這支檔案、三個頁面各幾行)。
 *
 * 後端 GET/POST /api/guestbook 在 GUESTBOOK=off 時回 404;前端不另設建置期開關,
 * 啟動時探測一次:404 或連不上就整個 UI 不顯示。
 * 純邏輯(長度限制、回應分類)與狀態分開寫,測試不需要瀏覽器。
 */

export const NICK_MAX = 12;
export const TEXT_MAX = 60;
export const POLL_MS = 10_000;
const LIST_MAX = 50;
const API = "/api/guestbook";

export type GuestbookItem = { id: string; nick: string; text: string; ts: number };

/** 以字元(不是 UTF-16 單位)為單位裁切,避免把表情符號切成兩半 */
function clampChars(s: string, max: number): string {
  const chars = Array.from(s);
  return chars.length > max ? chars.slice(0, max).join("") : s;
}

/** 暱稱:換行與連續空白併成一個空格、去頭尾、最多 12 字 */
export function clampNick(s: string): string {
  return clampChars(s.replace(/\s+/g, " ").trim(), NICK_MAX);
}

/** 留言:同上,最多 60 字(輸入中不 trim,避免打字時空格被吃掉) */
export function clampText(s: string): string {
  return clampChars(s.replace(/\s+/g, " "), TEXT_MAX);
}

export function charCount(s: string): number {
  return Array.from(s).length;
}

/** 送出前檢查;回傳錯誤訊息,沒問題回 null */
export function validateText(text: string): string | null {
  const t = text.trim();
  if (!t) return "請輸入留言內容。";
  if (charCount(t) > TEXT_MAX) return `留言最多 ${TEXT_MAX} 字。`;
  return null;
}

export const displayNick = (nick: string): string => nick.trim() || "訪客";

// 零寬字元、bidi 控制字元(Cf)與控制碼(Cc);後端也會擋,這裡是第二道
const INVISIBLE = /[\p{Cf}\p{Cc}]/gu;
const stripInvisible = (s: string): string => s.replace(INVISIBLE, "");

/** 後端回來的資料不信任:欄位型別不對的略過、id 重複的只留第一則、文字去掉不可見控制字元後再裁一次 */
export function parseItems(data: unknown): GuestbookItem[] {
  const raw = (data as { items?: unknown } | null)?.items;
  if (!Array.isArray(raw)) return [];
  const out: GuestbookItem[] = [];
  const seen = new Set<string>();
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const { id, nick, text, ts } = r as Record<string, unknown>;
    if ((typeof id !== "string" && typeof id !== "number") || typeof text !== "string") continue;
    const key = String(id);
    const clean = stripInvisible(text).trim();
    if (!clean || seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: key,
      nick: typeof nick === "string" ? clampChars(stripInvisible(nick).trim(), NICK_MAX) : "",
      text: clampChars(clean, TEXT_MAX),
      ts: typeof ts === "number" ? ts : 0,
    });
    if (out.length >= LIST_MAX) break;
  }
  return out;
}

export type ListResult =
  | { kind: "ok"; items: GuestbookItem[] }
  | { kind: "disabled" }
  | { kind: "error" };

export type FetchLike = (url: string, init?: RequestInit) => Promise<Pick<Response, "ok" | "status" | "json">>;

const TIMEOUT_MS = 5000;
const timeoutSignal = (): AbortSignal | undefined =>
  typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
    ? AbortSignal.timeout(TIMEOUT_MS)
    : undefined;

export async function fetchList(doFetch: FetchLike = (u, i) => fetch(u, i)): Promise<ListResult> {
  try {
    const res = await doFetch(API, { headers: { Accept: "application/json" }, signal: timeoutSignal() });
    if (res.status === 404) return { kind: "disabled" };
    if (!res.ok) return { kind: "error" };
    return { kind: "ok", items: parseItems(await res.json().catch(() => null)) };
  } catch {
    return { kind: "error" };
  }
}

export type SubmitResult =
  | { kind: "ok" }
  | { kind: "rejected"; message: string }
  | { kind: "disabled" };

const MSG_BLOCKED = "這則留言無法顯示。";
const MSG_LIMITED = "留言太頻繁，請稍後再試。";
const MSG_FAILED = "送出失敗，請稍後再試。";

/** 後端的 detail 只有是字串才顯示;pydantic 的 422 是陣列,不能直接給使用者看 */
async function detailOf(res: Pick<Response, "json">): Promise<string | null> {
  const data = (await res.json().catch(() => null)) as { detail?: unknown } | null;
  return typeof data?.detail === "string" && data.detail ? data.detail : null;
}

export async function submitComment(
  nick: string,
  text: string,
  sessionId: string,
  doFetch: FetchLike = (u, i) => fetch(u, i)
): Promise<SubmitResult> {
  const invalid = validateText(text);
  if (invalid) return { kind: "rejected", message: invalid };
  try {
    const res = await doFetch(API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nick: clampNick(nick), text: clampText(text).trim(), session_id: sessionId }),
      signal: timeoutSignal(),
    });
    if (res.status === 404) return { kind: "disabled" };
    if (res.ok) return { kind: "ok" };
    const detail = await detailOf(res);
    if (res.status === 400) return { kind: "rejected", message: detail ?? MSG_BLOCKED };
    if (res.status === 429) return { kind: "rejected", message: detail ?? MSG_LIMITED };
    return { kind: "rejected", message: detail ?? MSG_FAILED };
  } catch {
    return { kind: "rejected", message: MSG_FAILED };
  }
}

// ---- 共用狀態(整個 app 一份) ----
const enabled = ref(false);
const items = ref<GuestbookItem[]>([]);
let closed = false; // 後端回過 404:功能關閉,之後不再打 API
let inflight = false;
let seq = 0;
let probing: Promise<void> | null = null;

/** 下一次輪詢的等待時間:10 秒上下 20% 的抖動,避免很多分頁同時打 */
export function nextDelay(rand: () => number = Math.random): number {
  return Math.round(POLL_MS * (0.8 + 0.4 * rand()));
}

/**
 * 抓一次最新留言並套用:ok 更新清單;404 關閉並鎖死;error 不動狀態。
 * 輪詢時上一次還沒回來就跳過(force 例外,例如剛送出留言);序號較舊的回應丟掉。
 */
async function load(force: boolean): Promise<ListResult | null> {
  if (closed || (inflight && !force)) return null;
  const mine = ++seq;
  inflight = true;
  try {
    const r = await fetchList();
    if (mine !== seq) return r; // 已有更新的請求,這份回應過期了
    if (r.kind === "ok") {
      enabled.value = true;
      items.value = r.items;
    } else if (r.kind === "disabled") {
      closed = true;
      enabled.value = false;
      items.value = [];
    }
    return r;
  } finally {
    if (mine === seq) inflight = false;
  }
}

export const refresh = (force = false): Promise<unknown> => load(force);

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** 第一次探測:404 一律終止;連不上(非 404)退避重試,仍失敗才當作關閉 */
async function probe(backoffMs: number[] = [1000, 2000]): Promise<void> {
  for (let i = 0; ; i++) {
    const r = await load(true);
    if (!r || r.kind !== "error") return;
    if (i >= backoffMs.length) {
      enabled.value = false;
      return;
    }
    await sleep(backoffMs[i]);
  }
}

export function useGuestbook() {
  const ensureProbed = (): Promise<void> => (probing ??= probe());
  return { enabled, items, ensureProbed, refresh };
}
