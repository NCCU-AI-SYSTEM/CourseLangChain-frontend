/**
 * 後台 API(後端 /api/admin/...、/api/guestbook/...)。token 只放 header X-Admin-Token,
 * 存 sessionStorage(關分頁就消失),不放網址。
 */
import { getStorage, safeGet, safeRemove, safeSet } from "../../utils/safeStorage";

const TOKEN_KEY = "admin-token";
const storage = getStorage("session");

export const getToken = () => safeGet(storage, TOKEN_KEY) ?? "";
export const setToken = (t: string) => safeSet(storage, TOKEN_KEY, t);
export const clearToken = () => safeRemove(storage, TOKEN_KEY);

export class AdminError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const MESSAGES: Record<number, string> = {
  403: "token 不對，請重新輸入。",
  404: "找不到資料（功能可能沒有開）。",
  429: "嘗試次數過多，請稍後再試。",
  503: "後端的紀錄目錄沒有設定。",
};

export async function adminFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { ...(init.headers || {}), "X-Admin-Token": getToken() },
    cache: "no-store",
  });
  if (!res.ok) throw new AdminError(res.status, MESSAGES[res.status] ?? `讀取失敗（${res.status}）。`);
  return (await res.json()) as T;
}

export type Assistant = "course" | "game";
export const ASSISTANT_LABEL: Record<Assistant, string> = { course: "選課助理", game: "AI 助手" };

export interface SessionRow {
  assistant: Assistant;
  session: string;
  day: string;
  turns: number;
  first_question: string;
  started: number;
  last: number;
  total_ms: number;
  personal: boolean;
}

export interface CourseCard {
  course_id: string;
  name?: string;
  teacher?: string;
  time?: string;
  credits?: string;
}

export interface SearchStep {
  conditions: { label?: string; text?: string }[];
  funnel: { text?: string; left?: number }[];
  relaxed: { label?: string; left?: number }[];
  rank?: string;
  shown?: number;
}

export interface Turn {
  assistant: Assistant;
  ts: number;
  question: string;
  answer: string | null;
  personal: boolean;
  personal_flags?: string[];
  progress?: string[];
  search?: SearchStep[];
  courses?: CourseCard[];
  plans?: { course_ids?: string[]; [k: string]: unknown }[];
  validation?: { status?: string; message?: string } | null;
  queue_wait_sec?: number | null;
  queue_max_ahead?: number | null;
  sources?: { title: string; url: string; host: string }[];
  live?: boolean | null;
  total_ms?: number | null;
  error?: string | null;
  completed?: boolean;
  request_id?: string | null;
}

export interface GuestbookItem {
  id: number | string;
  nick: string;
  text: string;
  ts: number;
  hidden: boolean;
}

export const fmtTime = (epochSec: number) =>
  epochSec ? new Date(epochSec * 1000).toLocaleString("zh-TW", { hour12: false }) : "—";
export const fmtSec = (ms?: number | null) => (ms == null ? "—" : `${(ms / 1000).toFixed(1)} 秒`);
