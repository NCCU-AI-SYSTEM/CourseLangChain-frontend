/**
 * Chat.vue 答案卡片的模板測試:把 Chat.vue 的 <template> 拿出來,用各種串流狀態實際渲染(SSR),
 * 檢查畫面上出現哪些區塊。script 不執行(它一掛載就開 EventSource),狀態直接餵給模板。
 *
 * 起因:validation 說明曾經插在 v-if / v-else-if 鏈的中間,「這一題沒有產生回答」改接到它後面,
 * 生成中、純文字答案、按停止之後都多出這一行。build 與純函式測試都抓不到,所以測渲染結果。
 *
 * pnpm test 會跑;單獨跑:pnpm exec tsx src/components/Chat.test.ts
 */
import { createSSRApp, defineComponent, h } from "vue";
import { parse } from "vue/compiler-sfc";
import { renderToString } from "vue/server-renderer";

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

// 專案沒有 @types/node(見 useTimetableLayout.test.ts 的說明),非字面值的 specifier 讓型別是 any。
const fsSpecifier: string = "node:fs";
const { readFileSync } = await import(fsSpecifier);
const source: string = readFileSync(new URL("./Chat.vue", import.meta.url), "utf8");
const template = parse(source).descriptor.template?.content ?? "";
if (!template) throw new Error("Chat.vue 沒有 <template>");

/** 模板會讀到的狀態;各情境只覆寫需要的欄位。 */
const baseState = () => ({
  input: "星期三下午有什麼課?",
  output: "",
  finished: false,
  aborted: false,
  outputError: false,
  errorMessage: "",
  errorDetail: "",
  requestId: null as string | null,
  validationNote: "",
  draft: "",
  candidates: [] as unknown[],
  plans: [] as unknown[],
  canStop: false,
  copied: false,
  phase: "思考中…",
  startedAtText: "10:00:00",
  elapsedText: "3s",
  markdownPlugins: [],
  draftMarkdownPlugins: [],
  thoughts: [] as unknown[],
  lastThoughtText: null as string | null,
});
type State = ReturnType<typeof baseState>;

const NO_ANSWER = "這一題沒有產生回答";

async function render(overrides: Partial<State>): Promise<string> {
  const state = { ...baseState(), ...overrides };
  const app = createSSRApp({
    template,
    setup: () => ({
      ...state,
      emits: () => undefined,
      close: () => undefined,
      copyRequestId: () => undefined,
      shortRequestId: (id: string) => id.slice(0, 8),
    }),
  });
  // 子元件換成簡單的替身,只留下看得出「有沒有畫」的標記
  app.component("Icon", { render: () => null });
  app.component(
    "VueMarkdown",
    defineComponent({
      props: { source: String, plugins: Array },
      setup: (p) => () => h("div", { class: "md-stub" }, p.source),
    })
  );
  app.component("CourseCandidates", { render: () => h("div", { class: "candidates-stub" }) });
  app.component("SchedulePlans", { render: () => h("div", { class: "plans-stub" }) });
  app.component("ThinkingLog", { props: ["lines", "running", "answering"], render: () => h("div", { class: "thinking-stub" }) });
  return renderToString(app, {});
}

console.log("[沒有產生回答:只在答完而且什麼都沒有時出現]");
check(!(await render({})).includes(NO_ANSWER), "生成中、還沒有字");
check(!(await render({ output: "有三門課" })).includes(NO_ANSWER), "生成中、已經有字");
check(!(await render({ output: "課綱如下", finished: true })).includes(NO_ANSWER), "答完的純文字答案");
check(!(await render({ finished: true, aborted: true })).includes(NO_ANSWER), "按停止之後");
check(!(await render({ finished: true, errorMessage: "連線中斷" })).includes(NO_ANSWER), "出錯");
check(!(await render({ finished: true, candidates: [{}] })).includes(NO_ANSWER), "只有候選課");
check(!(await render({ finished: true, plans: [{}] })).includes(NO_ANSWER), "只有排課方案");
check((await render({ finished: true })).includes(NO_ANSWER), "答完但完全沒有內容:要提示");

console.log("[validation 說明]");
{
  const html = await render({ output: "已更正的答案", finished: true, validationNote: "部分課程資訊已依課程資料庫更正。" });
  check(html.includes("部分課程資訊已依課程資料庫更正。"), "顯示說明");
  check(html.includes("md-stub"), "答案照常顯示");
  check(!html.includes(NO_ANSWER), "不會帶出沒有產生回答");
}
{
  const html = await render({ output: "答案", finished: true, validationNote: "說明", candidates: [{}] });
  check(html.includes("說明") && html.includes("candidates-stub"), "跟候選課一起顯示");
}
check(!(await render({ output: "答案", finished: true })).includes("ui-alert-info"), "沒有說明就不畫");
{
  const html = await render({ output: "", finished: true, validationNote: "<b>x</b>" });
  check(html.includes("&lt;b&gt;x&lt;/b&gt;") && !html.includes("<b>x</b>"), "說明是純文字,標籤會被跳脫");
}

console.log("[答案草稿]");
{
  const html = await render({ draft: "以下是課程:\n| 機器學習 | 三234 |\n" });
  check(html.includes("answer-draft") && html.includes("機器學習"), "生成中:草稿顯示");
  check(html.includes("核對課程資料中"), "標示核對中");
  check(!html.includes("ui-skeleton") && !html.includes(NO_ANSWER), "有草稿時不畫骨架、不提示沒有回答");
}
{
  const html = await render({ draft: "草稿內容\n", output: "最終答案", finished: true });
  check(!html.includes("answer-draft") && html.includes("最終答案"), "最終答案到了:只顯示最終答案");
}
{
  const html = await render({ draft: "草稿內容\n", finished: true, aborted: true });
  check(html.includes("已停止生成") && html.includes("草稿內容"), "按停止:草稿留著");
  check(html.includes("沒有核對完") && !html.includes(NO_ANSWER), "標成沒有核對完");
}
check(!(await render({ output: "答案", finished: true })).includes("answer-draft"), "沒有草稿就不畫");

console.log("[其他狀態照舊]");
check((await render({})).includes("ui-skeleton"), "生成中還沒有字:骨架");
check((await render({ finished: true, aborted: true })).includes("已停止生成"), "停止:已停止生成");
check((await render({ finished: true, errorMessage: "連線中斷,無法取得回覆。" })).includes("ui-alert-danger"), "出錯:錯誤區塊");

console.log("[回答過程]");
check((await render({})).includes("thinking-stub"), "生成中:有思考記錄");
check((await render({ output: "答案", finished: true })).includes("thinking-stub"), "答完:思考記錄還在(收合由元件決定)");

console.log(`\n結果:${pass} passed, ${fail} failed`);
if (fail) throw new Error(`${fail} 項失敗`);
