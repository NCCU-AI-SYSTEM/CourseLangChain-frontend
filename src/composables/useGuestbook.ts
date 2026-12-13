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

/** 後端回來的資料不信任:欄位型別不對的略過,文字再裁一次 */
export function parseItems(data: unknown): GuestbookItem[] {
  const raw = (data as { items?: unknown } | null)?.items;
  if (!Array.isArray(raw)) return [];
  const out: GuestbookItem[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const { id, nick, text, ts } = r as Record<string, unknown>;
    if ((typeof id !== "string" && typeof id !== "number") || typeof text !== "string" || !text.trim()) continue;
    out.push({
      id: String(id),
      nick: typeof nick === "string" ? clampChars(nick, NICK_MAX) : "",
      text: clampChars(text, TEXT_MAX),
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

export async function fetchList(doFetch: FetchLike = (u, i) => fetch(u, i)): Promise<ListResult> {
  try {
    const res = await doFetch(API, { headers: { Accept: "application/json" } });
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
    });
    if (res.status === 404) return { kind: "disabled" };
    if (res.ok) return { kind: "ok" };
    const detail = await detailOf(res);
    if (res.status === 400) return { kind: "rejected", message: detail ?? MSG_BLOCKED };
    if (res.status === 429) return { kind: "rejected", message: detail ?? MSG_LIMITED };
    if (res.status === 422) return { kind: "rejected", message: "留言內容不符合規定，請檢查字數。" };
    return { kind: "rejected", message: MSG_FAILED };
  } catch {
    return { kind: "rejected", message: MSG_FAILED };
  }
}

// ---- 共用狀態(整個 app 一份) ----
const enabled = ref(false);
const items = ref<GuestbookItem[]>([]);
let probing: Promise<void> | null = null;

/** 抓一次最新留言。第一次是探測:不是 ok 就當功能關閉;之後暫時連不上就保留原狀。 */
export async function refresh(): Promise<void> {
  const r = await fetchList();
  if (r.kind === "ok") {
    enabled.value = true;
    items.value = r.items;
  } else if (r.kind === "disabled" || !enabled.value) {
    enabled.value = false;
    items.value = [];
  }
}

export function useGuestbook() {
  const ensureProbed = (): Promise<void> => (probing ??= refresh());
  return { enabled, items, ensureProbed, refresh };
}
