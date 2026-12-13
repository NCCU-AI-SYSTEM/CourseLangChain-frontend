// 前端紀錄端點的欄位與上限(composables/sessionLog.ts)。pnpm test 會跑
import { buildAssistantTurn, logAssistantTurn } from "./sessionLog";

let failed = 0;
const check = (name: string, cond: boolean) => {
  console.log(`${cond ? "✓" : "✗ FAIL"} ${name}`);
  if (!cond) failed++;
};

const body = buildAssistantTurn({
  sessionId: "abc-12345678",
  question: "q".repeat(3000),
  answer: "答案",
  sources: {
    groups: [
      { host: "nccu.edu.tw", items: [{ title: "圖書館", url: "https://nccu.edu.tw/lib" }, { title: "x", url: "javascript:alert(1)" }] },
    ],
  },
  live: true,
  elapsedMs: 1234.6,
});
check("question clipped to 2000", (body.question as string).length === 2000);
check("only http(s) urls kept", (body.sources as { url: string }[])[1].url === "");
check("elapsed rounded", body.elapsed_ms === 1235);
check("only the accepted fields", Object.keys(body).sort().join() === "answer,elapsed_ms,error,live,question,session_id,sources");

const calls: string[] = [];
const fakeFetch = (async (url: string, init?: RequestInit) => {
  calls.push(`${init?.method ?? "GET"} ${url}`);
  return new Response(JSON.stringify({ enabled: true }), { status: 200 });
}) as unknown as typeof fetch;
void (async () => {
await logAssistantTurn({ sessionId: "abc-12345678", question: "幾點關", answer: "22:00" }, fakeFetch);
check("posts after status", calls.join("|") === "GET /api/session-log/status|POST /api/session-log/assistant");

if (failed) throw new Error(`${failed} failed`);
})();
