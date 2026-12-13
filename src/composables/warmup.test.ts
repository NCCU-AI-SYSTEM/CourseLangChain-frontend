/**
 * 開頁預熱:後端接受了才記下,忙碌、節流、失敗都留到下次再試,任何失敗都不丟例外。
 *
 * pnpm test 會跑;單獨跑:pnpm exec tsx src/composables/warmup.test.ts
 */
import { isWarmed, warmBrain } from "./warmup";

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

let unhandled = 0;
// 專案沒有 @types/node:經 globalThis 取 process
(globalThis as any).process?.on("unhandledRejection", () => void unhandled++);

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

console.log("[後端接受了才記下]");
{
  const s = memoryStorage();
  const calls: unknown[] = [];
  await warmBrain("a", async (url, body) => (calls.push([url, body]), "accepted"), s);
  await warmBrain("a", async (url, body) => (calls.push([url, body]), "accepted"), s);
  check(calls.length === 1, "同一個 session 只送一次");
  check(JSON.stringify(calls[0]) === JSON.stringify(["/api/warmup", { session_id: "a" }]), "POST /api/warmup 帶 session_id");
  check(isWarmed(s, "a"), "accepted 記下");
  await warmBrain("b", async () => "already", s);
  check(isWarmed(s, "b"), "already 也記下");
  for (const status of ["busy", "throttled", "error", null]) {
    await warmBrain("c", async () => status, s);
    check(!isWarmed(s, "c"), `${status} 不記,下次再試`);
  }
  await warmBrain("", async () => "accepted", s);
  check(!isWarmed(s, ""), "沒有 session id 不送");
}

console.log("[同一個 session 送出中不重送]");
{
  const s = memoryStorage();
  let n = 0;
  let release: (v: string) => void = () => undefined;
  const slow = () => (n++, new Promise<string>((r) => (release = r)));
  const first = warmBrain("d", slow, s);
  await warmBrain("d", slow, s);
  release("accepted");
  await first;
  check(n === 1 && isWarmed(s, "d"), "送出中的第二次略過");
}

console.log("[失敗不丟例外]");
{
  const s = memoryStorage();
  let threw = false;
  try {
    await warmBrain("e", () => Promise.reject(new Error("502")), s);
    await warmBrain("f", () => {
      throw new Error("no fetch");
    }, s);
  } catch {
    threw = true;
  }
  await new Promise((r) => setTimeout(r, 0));
  check(!threw && unhandled === 0, "非同步與同步的失敗都接住");
  check(!isWarmed(s, "e") && !isWarmed(s, "f"), "失敗不記");
}

console.log(`\n結果:${pass} passed, ${fail} failed`);
if (fail) throw new Error(`${fail} 項失敗`);
