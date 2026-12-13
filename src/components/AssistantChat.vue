<template>
  <article class="turn" aria-label="一輪問答">
    <div class="turn-user">
      <p class="bubble-user">{{ input }}</p>
    </div>

    <!-- 助手回合:思考區塊固定在答案上方(不用 daisyUI 的 .chat grid,那個 grid 會把
         多行的思考記錄排到旁邊的格子,把答案擠出橫向捲軸)。 -->
    <div class="turn-assistant">
      <span class="turn-avatar" aria-hidden="true">
        <Icon icon="mingcute:chat-3-line" class="h-5 w-5" />
      </span>

      <div class="turn-body">
        <!-- 狀態膠囊:有進度清單時是一顆真的按鈕,點了展開/收合清單 -->
        <component
          :is="timeline.length ? 'button' : 'p'"
          :type="timeline.length ? 'button' : undefined"
          class="thinking-row"
          :class="{ 'is-clickable': timeline.length }"
          :aria-expanded="timeline.length ? logExpanded : undefined"
          :aria-controls="timeline.length ? progressId : undefined"
          @click="timeline.length && toggleLog()"
        >
          <template v-if="finished">
            <Icon
              :icon="errorMessage ? 'mingcute:warning-line' : 'mingcute:check-circle-line'"
              class="h-4 w-4"
              :class="errorMessage ? 'status-failed' : 'status-done'"
              aria-hidden="true"
            />
            <span :title="`發問時間 ${startedAtText}`">{{ finishedText }}</span>
          </template>
          <template v-else>
            <span class="walker-bob" aria-hidden="true">
              <svg class="walker" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                <g class="frame frame-a"><circle cx="12" cy="5" r="2" fill="currentColor" stroke="none" /><path d="M12 8v6" /><path d="M12 9l-4 2" /><path d="M12 9l4 3" /><path d="M12 14l-3 6" /><path d="M12 14l3 5" /></g>
                <g class="frame frame-b"><circle cx="12" cy="5" r="2" fill="currentColor" stroke="none" /><path d="M12 8v6" /><path d="M12 9l-4 3" /><path d="M12 9l4 2" /><path d="M12 14l-4 5" /><path d="M12 14l4 6" /></g>
              </svg>
            </span>
            <span class="thinking-phase" aria-live="polite">{{ phase }}</span>
            <span class="thinking-time">· {{ elapsedText }}</span>
          </template>
          <Icon
            v-if="timeline.length"
            icon="mingcute:down-line"
            class="h-4 w-4 thinking-chevron"
            aria-hidden="true"
          />
          <span v-if="timeline.length" class="sr-only">{{ logExpanded ? "（收合查詢過程）" : "（展開查詢過程）" }}</span>
        </component>

        <!-- 進度清單(仿 Claude 的 Searched the web):時間順序混排說明行與動作區塊,區塊點開是頁面列,
             整列是連結。上面的膠囊本身就是整個清單的收合開關。 -->
        <ProgressList
          v-if="timeline.length && logExpanded"
          :id="progressId"
          :items="timeline"
          :logo-shape="logoShape"
        />

        <!-- 等太久才出現(後端 120/300 秒);開始吐字後就消失 -->
        <p v-if="slowNotice && !finished && output.length === 0" class="ui-alert ui-alert-warning" role="status">
          <Icon icon="mingcute:time-line" class="h-5 w-5" aria-hidden="true" />
          <span>{{ slowNotice }}</span>
        </p>

        <div ref="answerCard" class="answer-card" :class="{ 'is-error': outputError }">
          <div v-if="aborted" class="flex flex-wrap items-center gap-3">
            <p class="text-gray-600">已停止生成。</p>
            <button type="button" class="btn btn-sm btn-ghost turn-action" @click="emits('retry', props.input)">
              <Icon icon="mingcute:refresh-2-line" class="h-4 w-4" aria-hidden="true" />
              重新回答
            </button>
          </div>
          <!-- 還沒有字:用跟答案形狀一樣的骨架 -->
          <div v-else-if="output.length === 0 && !finished && !errorMessage" class="flex flex-col gap-2" aria-hidden="true">
            <span class="ui-skeleton h-4 w-11/12"></span>
            <span class="ui-skeleton h-4 w-9/12"></span>
            <span class="ui-skeleton h-4 w-7/12"></span>
          </div>
          <VueMarkdown
            v-else-if="output.length"
            :source="renderedOutput"
            :options="{ linkify: true }"
            :plugins="markdownPlugins"
            class="answer-markdown"
            @click="openLinksInNewTab"
          />
          <p v-else-if="!errorMessage" class="text-gray-600">這一題沒有產生回答，可以換個問法再試一次。</p>

          <div v-if="errorMessage" class="ui-alert ui-alert-danger mt-3" role="alert">
            <Icon icon="mingcute:warning-line" class="h-5 w-5" aria-hidden="true" />
            <div class="grow min-w-0 flex flex-col gap-2">
              <p>{{ errorMessage }}可以再試一次，或換個問法。</p>
              <div>
                <button type="button" class="btn btn-sm turn-action" @click="emits('retry', props.input)">
                  <Icon icon="mingcute:refresh-2-line" class="h-4 w-4" aria-hidden="true" />
                  重試這一題
                </button>
              </div>
              <details v-if="errorDetail">
                <summary class="cursor-pointer text-xs text-gray-600">回報問題用的詳細資訊</summary>
                <pre class="mt-1 text-xs whitespace-pre-wrap break-all text-gray-600">{{ errorDetail }}</pre>
              </details>
            </div>
          </div>
        </div>

        <!-- 答案下方:來源按鈕(點開是依網站分組的視窗)與「改用查現場重新查詢」 -->
        <div v-if="finished && !outputError && sourceCount > 0">
          <button type="button" class="btn btn-sm sources-btn turn-action" @click="sourcesOpen = true">
            <span class="logo-stack" aria-hidden="true">
              <SiteLogo
                v-for="g in sources!.groups.slice(0, 3)"
                :key="`${g.host} ${g.name}`"
                :host="g.host === 'fixed' ? '' : g.host"
                :name="g.name"
                :shape="logoShape"
              />
            </span>
            看來源（{{ sourceCount }} 筆 · {{ sources!.groups.length }} 個網站）
          </button>
        </div>
        <div v-if="canRequeryLive" class="ui-alert ui-alert-info flex-wrap">
          <Icon icon="mingcute:information-line" class="h-5 w-5" aria-hidden="true" />
          <span class="grow basis-48">
            這題沒有查官網，答案來自資料庫（{{ dateText(meta!.snapshotDate) }}更新），之後官網可能已有變動。
          </span>
          <button type="button" class="btn btn-sm turn-action" @click="emits('requery', props.input)">
            <Icon icon="mingcute:refresh-2-line" class="h-4 w-4" aria-hidden="true" />
            改用「查現場」重新查詢
          </button>
        </div>
      </div>
    </div>

    <!-- 建議的下一個問題:每一個都是完整的問題,點了直接送出 -->
    <section v-if="finished && !outputError && suggestions.length" class="follow-ups" aria-label="想知道更多">
      <h3 class="text-sm text-gray-600">想知道更多，可以查看</h3>
      <ul class="flex flex-wrap gap-2">
        <li v-for="q in suggestions" :key="q">
          <button type="button" class="btn btn-sm follow-up turn-action" :disabled="busy" @click="emits('ask', q)">{{ q }}</button>
        </li>
      </ul>
    </section>

    <SourcesModal
      v-if="sources"
      :sources="sources"
      :open="sourcesOpen"
      :logo-shape="logoShape"
      @close="sourcesOpen = false"
    />
  </article>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { Icon } from "@iconify/vue";
import VueMarkdown from "vue-markdown-render";
import type MarkdownIt from "markdown-it";
import { useChat } from "../composables/useChat";
import { logAssistantTurn } from "../composables/sessionLog";
import { ASSISTANT_ASK_URL } from "../config/assistant";
import ProgressList from "./ProgressList.vue";
import SourcesModal from "./SourcesModal.vue";
import SiteLogo from "./SiteLogo.vue";
import { cjkBold } from "../utils/cjkBold";
import { datedItemMeta } from "../utils/datedItemMeta";
import { collapseDatedLists } from "../utils/collapseDatedLists";
import { dateText } from "../utils/progressStyle";

const props = defineProps<{
  input: string;
  sessionId: string;
  /** 這一題要不要查現場(前端開關);每題在建立時決定,之後切換開關不影響已經送出的題目 */
  live?: boolean;
  /** 後端總開關有沒有開(GET /config);關著就不提供「改用查現場重新查詢」 */
  liveAvailable?: boolean;
  logoShape?: "circle" | "square";
  /** 有另一題正在回答中:建議問題先不能按 */
  busy?: boolean;
}>();
const emits = defineEmits<{
  (e: "finish", message: ChatMessage): void;
  (e: "error"): void;
  (e: "canstop", value: boolean): void;
  (e: "requery", question: string): void;
  (e: "ask", question: string): void;
  (e: "retry", question: string): void;
}>();

const turnStartedAt = Date.now();
const progressId = `progress-${Math.random().toString(36).slice(2, 10)}`;

// 回答裡的 Markdown 圖片一律不渲染(與 Chat.vue 同一條規則)。圖片會被瀏覽器自動載入,網址可以夾帶資料;
// 這個助手讀的是爬下來的校內網頁,任何能編輯網頁的人都寫得進去,比課綱更容易藏著給 AI 的指令。
// 回答用不到圖片;網站標誌(SiteLogo)是元件自己畫的 <img>,不經過 Markdown,不受影響。
const markdownPlugins = [(md: MarkdownIt) => md.disable("image"), cjkBold, datedItemMeta];

const {
  output,
  canStop,
  outputError,
  errorMessage,
  errorDetail,
  aborted,
  finished,
  startedAtText,
  elapsedText,
  phase,
  timeline,
  meta,
  sources,
  suggestions,
  slowNotice,
  close,
} = useChat({
  input: props.input,
  sessionId: props.sessionId,
  endpoint: ASSISTANT_ASK_URL,
  live: props.live,
  onFinish: (message) => {
    // 對話紀錄(後端 SESSION_LOG 開著才送):AI 助手的後端拿不到內容,由這裡送問題、答案、來源
    if (message.output || errorMessage.value) {
      void logAssistantTurn({
        sessionId: props.sessionId,
        question: props.input,
        answer: message.output,
        sources: sources.value,
        live: meta.value?.live ?? null,
        error: !!errorMessage.value,
        elapsedMs: Date.now() - turnStartedAt,
      });
    }
    emits("finish", message);
  },
  onError: () => emits("error"),
});

// 上面膠囊完成後的文字:知道這題實際有沒有查官網(後端的 meta 事件)就說清楚,不知道就只寫耗時
const finishedText = computed(() => {
  if (errorMessage.value) return `沒有完成 · 耗時 ${elapsedText.value}`;
  if (!meta.value) return `耗時 ${elapsedText.value}`;
  return meta.value.live ? `已查詢官網 · 耗時 ${elapsedText.value}` : `未查官網，使用資料庫 · 耗時 ${elapsedText.value}`;
});

// 後端偶爾會寫出 LaTeX 的箭頭($\rightarrow$),這裡換成真正的箭頭字元(純外觀)
const renderedOutput = computed(() => output.value.replace(/\$\\(?:rightarrow|to)\$/g, "→"));

// 答案裡的連結一律開新分頁,不要把正在看的對話換掉
const openLinksInNewTab = (e: MouseEvent) => {
  const a = (e.target as HTMLElement | null)?.closest("a");
  const href = a?.getAttribute("href");
  if (a && href && /^https?:/i.test(href)) {
    e.preventDefault();
    window.open(href, "_blank", "noopener,noreferrer");
  }
};

const sourcesOpen = ref(false);
const sourceCount = computed(() => (sources.value ? sources.value.groups.reduce((n, g) => n + g.items.length, 0) : 0));
// 關閉現場的題目,答案旁邊提供一鍵改用現場重查(後端總開關關著就不提供)
const canRequeryLive = computed(
  () => finished.value && !outputError.value && !!meta.value && meta.value.live === false && props.liveAvailable !== false && meta.value.liveAvailable
);

// 開始吐字後自動收合思考面板(呼應 claude.ai 的 Thinking 面板行為),
// 但使用者手動展開/收合過就不再自動介入,尊重使用者的操作。
const logExpanded = ref(true);
const userToggledLog = ref(false);
const toggleLog = () => {
  logExpanded.value = !logExpanded.value;
  userToggledLog.value = true;
};
watch(output, (val) => {
  if (val.length > 0 && !userToggledLog.value) logExpanded.value = false;
});

// 停止鈕在父層 AssistantApp.vue:這裡只負責 (1) canStop 變動時通知父層要不要顯示停止鈕,
// (2) 把 close 暴露出去讓父層按下時能呼叫。
// 答案寫完(或被停止)之後才收合清單:生成中畫面還會整段重畫
const answerCard = ref<HTMLDivElement | null>(null);
watch(finished, async (done) => {
  if (!done) return;
  await nextTick();
  if (answerCard.value) collapseDatedLists(answerCard.value);
});

watch(canStop, (val) => emits("canstop", val));
defineExpose({ stop: close });
</script>

<style scoped>
/* 模型用反引號框系統名稱,不是程式碼:跟內文一樣顯示 */
.answer-card :deep(.answer-markdown code) {
  padding: 0;
  background: none;
  font-family: inherit;
  font-size: inherit;
}
/* 公告清單收合的按鈕是畫面完成後才加進去的,所以用 :deep */
.answer-card :deep(.more-items) {
  color: var(--color-primary-text);
  font-size: var(--progress-text, var(--text-sm));
}
/* 答案下方要讓人點的按鈕,跟查詢過程的文字一樣大,不要比它小 */
.turn-action {
  font-size: var(--progress-text, var(--text-sm));
}
.follow-ups {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.follow-up {
  border-radius: var(--radius-full);
  color: var(--color-primary-text);
}
/* 外觀與 Chat.vue(選課助理)同一套:同樣的功能用同樣的元件 */
.turn {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.turn-user {
  display: flex;
  justify-content: flex-end;
}
/* 使用者的話用淺藍泡泡、政大藍字,助理的回答用白色卡片:一眼分得出誰說的 */
.bubble-user {
  max-width: 85%;
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-lg) var(--radius-lg) var(--radius-sm) var(--radius-lg);
  background-color: var(--color-primary-surface-strong);
  color: var(--color-primary-text);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
/* 頭像只和狀態列同一行,下面的內容用整個寬度,左右緣和輸入框對齊 */
.turn-assistant {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: start;
  gap: var(--space-2) var(--space-3);
}
.turn-avatar {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: var(--space-8);
  height: var(--space-8);
  border-radius: var(--radius-full);
  background-color: var(--color-primary-surface);
  color: var(--color-primary-text);
}
/* 本身不佔一格,子元素直接排進上面的格線 */
.turn-body {
  display: contents;
}
.turn-body > * {
  grid-column: 1 / -1;
  min-width: 0; /* 讓 markdown 換行,而不是撐開整列出現橫向捲軸 */
}
.turn-body > .thinking-row {
  grid-column: 2;
}

.thinking-row {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  width: fit-content;
  max-width: 100%;
  min-height: var(--space-8);
  padding: var(--space-1) var(--space-3);
  border: 1px solid var(--color-gray-200);
  border-radius: var(--radius-full);
  background-color: var(--color-gray-0);
  color: var(--color-gray-600);
  font-size: var(--progress-text, var(--text-sm));
  text-align: left;
}
.thinking-row.is-clickable:hover {
  background-color: var(--color-primary-surface);
}
@media (max-width: 767px), (pointer: coarse) {
  .thinking-row.is-clickable {
    min-height: var(--control-h-touch);
  }
}
/* 窄螢幕:狀態列固定一行,長文字用「…」收尾,秒數完整留在右邊(完整內容在展開的清單裡) */
@media (max-width: 639px) {
  .thinking-row > * {
    flex: none;
    white-space: nowrap;
  }
  .thinking-row > .thinking-phase {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* 公告清單:日期和單位一行,標題另起一行 */
  .answer-card :deep(.item-meta) {
    display: block;
    color: var(--color-gray-600);
    font-size: var(--text-sm);
  }
}
.status-failed {
  flex: none;
  color: var(--color-danger);
}
.status-done {
  flex: none;
  color: var(--color-success);
}
.thinking-phase {
  color: var(--color-gray-900);
}
.thinking-chevron {
  flex: none;
  transition: transform var(--duration-fast) var(--ease-out);
}
.thinking-row[aria-expanded="true"] .thinking-chevron {
  transform: rotate(180deg);
}

.answer-card {
  min-width: 0;
  padding: var(--space-4);
  border: 1px solid var(--color-gray-200);
  border-radius: var(--radius-sm) var(--radius-lg) var(--radius-lg) var(--radius-lg);
  background-color: var(--color-gray-0);
  box-shadow: var(--shadow-sm);
}
@media (min-width: 768px) {
  .answer-card {
    padding: var(--space-4) var(--space-6);
    font-size: var(--text-lg);
  }
  .bubble-user {
    font-size: var(--text-lg);
  }
}

.logo-stack {
  display: inline-flex;
}
.logo-stack :deep(.site-logo + .site-logo) {
  margin-left: calc(-1 * var(--space-2));
}

/* ---------- 走路圖示:兩幀交替 + 上下輕彈,讀作「正在走動查資料」 ---------- */
.walker {
  width: var(--space-4);
  height: var(--space-4);
  overflow: visible;
}
.walker .frame {
  transform-origin: 12px 21px;
}
.walker .frame-a {
  animation: walk-a 0.7s steps(1) infinite;
}
.walker .frame-b {
  animation: walk-b 0.7s steps(1) infinite;
}
.walker-bob {
  display: inline-flex;
  color: var(--color-primary-text);
  animation: bob 0.7s ease-in-out infinite;
}
@keyframes walk-a {
  0%,
  49% {
    opacity: 1;
  }
  50%,
  100% {
    opacity: 0;
  }
}
@keyframes walk-b {
  0%,
  49% {
    opacity: 0;
  }
  50%,
  100% {
    opacity: 1;
  }
}
@keyframes bob {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-2px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .walker .frame-a {
    animation: none;
    opacity: 1;
  }
  .walker .frame-b {
    animation: none;
    opacity: 0;
  }
  .walker-bob {
    animation: none;
  }
}
</style>
