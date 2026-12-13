/**
 * 示範題:後端 /api/demo 的解析、首頁要多顯示哪幾題。
 *
 * pnpm test 會跑;單獨跑:pnpm exec tsx src/composables/demoQuestions.test.ts
 */
import { extraQuestions, parseDemo } from "./demoQuestions";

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

console.log("[/api/demo]");
check(parseDemo({ enabled: false, questions: ["a"] }).length === 0, "關閉時沒有題目");
check(parseDemo(null).length === 0, "沒有回應時沒有題目");
check(parseDemo({ enabled: true, questions: "a" }).length === 0, "questions 不是陣列時沒有題目");
check(JSON.stringify(parseDemo({ enabled: true, questions: ["有沒有教 Python 的課？", 3, "  ", ""] })) === JSON.stringify(["有沒有教 Python 的課？"]), "只留非空字串，原文不改");

console.log("[首頁多顯示的題目]");
{
  const all = ["星期三下午有什麼 AI 相關的課？", "有沒有英文授課的通識課？", "有沒有教 Python 的課？"];
  const extra = extraQuestions(all, ["星期三下午有什麼 AI 相關的課？", "統計學的評分方式是什麼？"]);
  check(JSON.stringify(extra) === JSON.stringify(["有沒有英文授課的通識課？", "有沒有教 Python 的課？"]), "範例已有的不重複，順序照後端");
  check(extraQuestions([], ["a"]).length === 0, "沒有示範題時什麼都不加");
}

console.log(`\n結果：${pass} passed, ${fail} failed`);
if (fail) throw new Error(`${fail} 項失敗`);
