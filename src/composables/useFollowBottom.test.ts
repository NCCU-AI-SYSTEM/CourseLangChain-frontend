/**
 * useFollowBottom.ts 的 nextFollow:回答進行中要不要跟著底部。
 * pnpm test 會跑;單獨跑:pnpm exec tsx src/composables/useFollowBottom.test.ts
 */
import { nextFollow, type ScrollState } from "./useFollowBottom";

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

const base: ScrollState = { follow: true, byUser: false, top: 1000, lastTop: 1000, fromBottom: 0 };

// 觸控板輕滑:只往上 10px,離底部遠小於舊版的 80px 門檻,也要停止跟隨
check(!nextFollow({ ...base, byUser: true, top: 990, fromBottom: 10 }), "使用者往上滑 10px 就停止跟隨");
check(!nextFollow({ ...base, byUser: true, top: 400, fromBottom: 600 }), "使用者往上滑很遠停止跟隨");
check(!nextFollow({ ...base, follow: false, top: 500, lastTop: 500, fromBottom: 500 }), "已停止跟隨、新內容長出來,仍不跟");
check(nextFollow({ ...base, follow: false, byUser: true, top: 1200, lastTop: 1100, fromBottom: 10 }), "使用者自己滑回底部附近,恢復跟隨");
check(!nextFollow({ ...base, follow: false, byUser: true, top: 1100, lastTop: 1000, fromBottom: 100 }), "往下滑但還沒到底,維持不跟");
// 進度清單收合、內容變短,瀏覽器把 scrollTop 往上夾:不是使用者操作,不能停止跟隨
check(nextFollow({ ...base, top: 700, fromBottom: 0 }), "內容變短造成的上移不算使用者");
check(nextFollow({ ...base, top: 700, fromBottom: 300 }), "非使用者造成的上移,維持跟隨");
check(nextFollow({ ...base, byUser: true, top: 990, fromBottom: 0 }), "上移但仍貼底(被夾住)不停止");
check(nextFollow({ ...base, top: 1500, lastTop: 1000, fromBottom: 0 }), "程式捲到底,維持跟隨");

console.log(`\n結果:${pass} passed, ${fail} failed`);
if (fail) throw new Error(`${fail} 項失敗`);
