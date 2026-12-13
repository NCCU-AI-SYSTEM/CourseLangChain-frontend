import { getStorage, safeGet, safeSet, type StorageLike } from "../utils/safeStorage";

/**
 * 進入選課助理頁時請後端預熱 Brain 模型(POST /api/warmup):模型閒置被卸載後,第一題要多等十幾秒載入,
 * 先叫醒它,學生打完字送出時多半已經載好。
 *
 * 後端回 accepted(開始預熱)或 already(這個 session 預熱過)才記在 sessionStorage,之後不再送;
 * busy、throttled、錯誤或連不上時不記,下次回到這個頁面再試。後端另有全域節流。
 * 失敗不提示:預熱只是加速,沒有它一切照常。
 */
const KEY_PREFIX = "nccu-warmup:";
const DONE = new Set(["accepted", "already"]);
const inFlight = new Set<string>();

/** 送出並回傳後端的 status;非 2xx 或格式不對回 null */
export type WarmupPost = (url: string, body: unknown) => Promise<string | null>;

// fetch 而不是 axios:回應只看 status,也不要 axios 攔截器在 5xx 時顯示錯誤編號
const defaultPost: WarmupPost = async (url, body) => {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  return typeof data?.status === "string" ? data.status : null;
};

export function isWarmed(storage: StorageLike | null, sessionId: string): boolean {
  return !!safeGet(storage, KEY_PREFIX + sessionId);
}

export async function warmBrain(
  sessionId: string,
  post: WarmupPost = defaultPost,
  storage: StorageLike | null = getStorage("session")
): Promise<void> {
  if (!sessionId || inFlight.has(sessionId) || isWarmed(storage, sessionId)) return;
  inFlight.add(sessionId);
  try {
    const status = await post("/api/warmup", { session_id: sessionId });
    if (status && DONE.has(status)) safeSet(storage, KEY_PREFIX + sessionId, "1");
  } catch {
    // 連不上、沒有 fetch:不記,下次再試
  } finally {
    inFlight.delete(sessionId);
  }
}
