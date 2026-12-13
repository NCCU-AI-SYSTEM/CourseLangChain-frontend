/**
 * useGuestbook.ts 的純邏輯:長度限制、送出前檢查、後端回應分類。不需要瀏覽器。
 * pnpm test 會跑;單獨跑:pnpm exec tsx src/composables/useGuestbook.test.ts
 */
import {
  NICK_MAX,
  TEXT_MAX,
  clampNick,
  clampText,
  displayNick,
  fetchList,
  nextDelay,
  parseItems,
  submitComment,
  validateText,
} from "./useGuestbook";
import type { FetchLike } from "./useGuestbook";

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

const reply = (status: number, body: unknown = {}): FetchLike => async () => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});
const throws: FetchLike = async () => {
  throw new Error("offline");
};

// 長度:以字元計,表情符號不被切開
check(Array.from(clampNick("一二三四五六七八九十十一十二十三")).length === NICK_MAX, "暱稱最多 12 字");
check(clampText("字".repeat(100)).length === TEXT_MAX, "留言最多 60 字");
check(clampText("😀".repeat(70)) === "😀".repeat(TEXT_MAX), "表情符號以字元計,不切成兩半");
check(clampNick("  小\n明  ") === "小 明", "暱稱換行與空白併成一個空格並去頭尾");
check(clampText("a\n\nb") === "a b", "留言換行併成空格");
check(displayNick("  ") === "訪客" && displayNick("阿明") === "阿明", "空暱稱顯示訪客");

// 送出前檢查
check(validateText("   ") !== null, "空白留言不能送出");
check(validateText("你好") === null, "一般留言通過");
check(validateText("字".repeat(61)) !== null, "超過 60 字不能送出");

// parseItems:後端資料不信任
const parsed = parseItems({
  items: [
    { id: "a", nick: "甲", text: "好玩", ts: 1 },
    { id: 2, nick: 5, text: "數字 id", ts: "x" },
    { id: "c", text: "" },
    { nick: "無 id", text: "x" },
    null,
    { id: "d", nick: "乙", text: "<img src=x onerror=alert(1)>" },
  ],
});
check(parsed.length === 3, "略過沒有 id 或沒有文字的項目");
check(parsed[1].id === "2" && parsed[1].nick === "" && parsed[1].ts === 0, "型別不對的欄位退回預設值");
check(parsed[2].text === "<img src=x onerror=alert(1)>", "文字原樣保留(顯示端只用文字插值)");
check(parseItems(null).length === 0 && parseItems({ items: "x" }).length === 0, "格式不對回空清單");
check(parseItems({ items: Array.from({ length: 80 }, (_, i) => ({ id: `${i}`, text: "x" })) }).length === 50, "最多 50 則");

// 去重、不可見控制字元
const dedup = parseItems({
  items: [
    { id: "1", text: "第一則" },
    { id: "1", text: "同 id 重複" },
    { id: "2", text: "\u200b\u202e\u200d" },
    { id: "3", nick: "\u200b乙\u202e", text: "你\u200b好\u0007" },
  ],
});
check(dedup.length === 2 && dedup[0].text === "第一則", "同 id 只留第一則");
check(dedup[1].text === "你好" && dedup[1].nick === "乙", "零寬、bidi 與控制碼被清掉");
check(!dedup.some((m) => m.id === "2"), "清掉後為空的留言被丟掉");

// 輪詢間隔:10 秒 ±20%
check(nextDelay(() => 0) === 8000 && nextDelay(() => 1) === 12000 && nextDelay(() => 0.5) === 10000, "輪詢間隔 10 秒 ±20%");

async function main() {
  // 404 = 功能關閉;連不上、5xx 是 error
  check((await fetchList(reply(404))).kind === "disabled", "GET 404 視為功能關閉");
  check((await fetchList(reply(500))).kind === "error", "GET 500 是 error");
  check((await fetchList(throws)).kind === "error", "連不上是 error");
  const ok = await fetchList(reply(200, { items: [{ id: "1", text: "嗨" }] }));
  check(ok.kind === "ok" && ok.items.length === 1, "GET 200 回清單");

  // POST
  let sent = "";
  const spy: FetchLike = async (_u, init) => {
    sent = String(init?.body);
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };
  check((await submitComment("  小明  ", " 你好 ", "sid", spy)).kind === "ok", "送出成功");
  const body = JSON.parse(sent);
  check(body.nick === "小明" && body.text === "你好" && body.session_id === "sid", "送出內容已整理並帶 session_id");
  check((await submitComment("", "   ", "sid", spy)).kind === "rejected", "空留言不打後端");

  const blocked = await submitComment("", "x", "sid", reply(400, { detail: "這則留言無法顯示" }));
  check(blocked.kind === "rejected" && blocked.message === "這則留言無法顯示", "400 顯示後端的 detail");
  const limited = await submitComment("", "x", "sid", reply(429, { detail: "請 30 秒後再留言" }));
  check(limited.kind === "rejected" && limited.message === "請 30 秒後再留言", "429 顯示後端的 detail");
  const limited2 = await submitComment("", "x", "sid", reply(429, null));
  check(limited2.kind === "rejected" && limited2.message.includes("頻繁"), "429 沒有 detail 時用預設訊息");
  const arr = await submitComment("", "x", "sid", reply(422, { detail: [{ loc: ["body", "text"], msg: "too long" }] }));
  check(arr.kind === "rejected" && arr.message === "送出失敗，請稍後再試。", "422 的 detail 是陣列時不顯示,用預設訊息");
  const busy = await submitComment("", "x", "sid", reply(503, { detail: "服務忙碌中" }));
  check(busy.kind === "rejected" && busy.message === "服務忙碌中", "503 字串 detail 照顯示");
  check((await submitComment("", "x", "sid", reply(404))).kind === "disabled", "POST 404 視為功能關閉");
  check((await submitComment("", "x", "sid", throws)).kind === "rejected", "連不上顯示失敗訊息");

  console.log(`\n結果:${pass} passed, ${fail} failed`);
  if (fail) throw new Error(`${fail} 項失敗`);
}
main();
