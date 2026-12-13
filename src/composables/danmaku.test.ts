/** 彈幕排程的純邏輯。pnpm test 會跑;單獨跑:pnpm exec tsx src/composables/danmaku.test.ts */
import { DanmakuQueue, crossSeconds, flightSeconds, freeTracks, speedFor, trackBusyMs } from "./danmaku";
import type { GuestbookItem } from "./useGuestbook";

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
const m = (id: string): GuestbookItem => ({ id, nick: "", text: id, ts: 0 });

check(crossSeconds(390) === 14 && crossSeconds(1280) > 14 && crossSeconds(5000) === 20, "橫越時間限制在 14–20 秒");
check(Math.abs(flightSeconds(1000, 0) - crossSeconds(1000)) < 1e-9, "寬度為 0 的彈幕飛行時間等於橫越時間");
// 同一速度:前一則尾端離開右緣再空出間距後,後一則不會追上
const w = 1000;
const lead = 300;
const gap = 40;
const v = speedFor(w);
const startB = trackBusyMs(w, lead, gap) / 1000;
check(startB * v >= lead + gap - 1e-6, "下一則出發時,前一則的尾端已離右緣至少一個間距");
check(freeTracks([0, 5000, 1000], 1000).join() === "0,2", "只回已空出的軌道");
check(freeTracks([5000, 6000], 1000).length === 0, "全滿回空陣列(等,不硬塞)");

const q = new DanmakuQueue();
check(q.next() === null, "沒有留言時回 null");
q.update([m("3"), m("2"), m("1")]);
check(q.next()?.id === "3" && q.next()?.id === "2" && q.next()?.id === "1", "第一次依新到舊播一輪");
check(q.hasFresh === false, "播完沒有待播新留言");
check(q.next()?.id === "3" && q.next()?.id === "2", "沒有新留言時循環重播最近的");
q.update([m("5"), m("4"), m("3"), m("2"), m("1")]);
check(q.next()?.id === "5" && q.next()?.id === "4", "新留言插隊,最新優先");
check(q.next()?.id !== "5", "插隊的新留言只播一次,接著回到循環");
q.update([m("5"), m("4"), m("3"), m("2"), m("1")]);
check(q.hasFresh === false, "同一批留言再來不算新的");

console.log(`\n結果:${pass} passed, ${fail} failed`);
if (fail) throw new Error(`${fail} 項失敗`);
