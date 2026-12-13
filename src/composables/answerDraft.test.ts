/**
 * 答案草稿:answer_delta 接草稿、answer_retract 清草稿、最終文字取代草稿。
 *
 * pnpm test 會跑;單獨跑:pnpm exec tsx src/composables/answerDraft.test.ts
 */
import { applyDelta, applyRetract, applyText, type AnswerText } from "./answerDraft";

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

const empty: AnswerText = { output: "", draft: "" };
const FINAL = "以下是課程:\n\n| 課名 | 時間 |\n|---|---|\n| 機器學習 | 三234 |\n\n建議先修這門。";

console.log("[草稿]");
{
  let s = applyDelta(empty, "以下是課程:\n\n");
  s = applyDelta(s, "| 課名 | 時間 |\n");
  check(s.draft === "以下是課程:\n\n| 課名 | 時間 |\n" && s.output === "", "delta 依序接在草稿後面,不進 output");
  check(applyDelta(s, undefined) === s && applyDelta(s, 3) === s && applyDelta(s, "") === s, "text 不是非空字串時不變");
  const done = applyText(s, FINAL);
  check(done.output === FINAL && done.draft === "", "最終文字整段取代草稿,不是接在後面");
  check(s.draft !== "" && s.output === "", "原物件不被改動");
}

console.log("[收回]");
{
  const s = applyRetract(applyDelta(empty, "我再查一次。\n"));
  check(s.draft === "" && s.output === "", "retract 清掉草稿");
  check(applyRetract(empty) === empty, "沒有草稿時 retract 不變");
  const after = applyText(applyDelta(s, "| 課名 |\n"), FINAL);
  check(after.output === FINAL, "收回後再來的草稿一樣被最終文字取代");
}

console.log("[沒有草稿:逐 token 串流照舊]");
{
  let s = applyText(empty, "62");
  s = applyText(s, "2");
  s = applyText(s, "75");
  check(s.output === "62275" && s.draft === "", "沒有草稿時文字接在 output 後面");
}

console.log(`\n結果:${pass} passed, ${fail} failed`);
if (fail) throw new Error(`${fail} failed`);
