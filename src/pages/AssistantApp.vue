<template>
  <div class="assistant-page h-full flex flex-col">
    <NavBar
      title="政大 AI 助手"
      icon="mingcute:chat-3-line"
      :switch-to="{ to: site.links.schedule, label: '切換到選課助理' }"
      new-chat-hint="開始新對話（會清空這次的對話）"
      @delete="startNewChat"
    />

    <main
      id="main"
      class="grow flex flex-col"
      :class="history.length === 0 ? 'is-empty overflow-auto' : 'overflow-hidden'"
    >
      <!-- 對話中:訊息清單 -->
      <!--
        relative 不能拿掉:裡面的 sr-only 文字是絕對定位,捲動區沒有定位基準時,它們會算到整個頁面上,
        把頁面撐得比視窗高。
      -->
      <div v-if="history.length" ref="scrollBox"
        class="thread-scroll relative grow overflow-auto"
        @scroll="follow.onScroll"
        @wheel.passive="follow.noteUserInput"
        @touchmove.passive="follow.noteUserInput"
        @pointerdown="follow.holdPointer"
      >
        <div class="thread">
          <AssistantChat
            v-for="(i, idx) in history"
            :key="idx"
            :ref="(el) => setChatRef(idx, el)"
            :input="i"
            :session-id="sessionId"
            :live="liveOn && liveAvailable"
            :live-available="liveAvailable"
            :logo-shape="logoShape"
            @finish="finishChat"
            @error="finishErrorChat"
            @canstop="(v) => onCanStop(idx, v)"
            @requery="requeryLive"
            @retry="ask"
            :busy="chatting"
            @ask="ask"
          />
        </div>
      </div>

      <!--
        輸入區:還沒開始對話時置中(聚焦在「問」這件事),開始後固定在底部。
        兩種狀態用同一個輸入框,外觀與操作一致。
      -->
      <!-- 還沒開始對話:淺藍色帶,輸入框往上疊在它的下緣,整組垂直置中 -->
      <section v-if="history.length === 0" class="assistant-hero" aria-labelledby="assistant-title">
        <p class="empty-eyebrow">政大 AI 助手</p>
        <h1 id="assistant-title" class="empty-title">問我政大生活的任何問題</h1>
      </section>

      <div class="composer-area">
        <h1 v-if="history.length" class="sr-only">政大 AI 助手</h1>

        <!-- 服務還沒部署(或暫時停機):先講清楚,不要讓每一題都以連線中斷收場 -->
        <div v-if="serviceState === 'offline'" class="ui-alert ui-alert-info service-offline" role="status">
          <Icon icon="mingcute:information-line" class="h-5 w-5" aria-hidden="true" />
          <div class="flex flex-col gap-2 grow">
            <p class="font-medium">服務尚未上線</p>
            <p>政大 AI 助手還在準備中，目前沒辦法提問。可以先用選課助理查課、排課表。</p>
            <div class="flex flex-wrap gap-2">
              <button type="button" class="btn btn-sm" :disabled="rechecking" @click="recheck">
                <span v-if="rechecking" class="loading loading-spinner loading-xs" aria-hidden="true"></span>
                重新檢查
              </button>
              <SiteLink :to="site.links.schedule" class="btn btn-sm btn-primary">前往選課助理</SiteLink>
            </div>
          </div>
        </div>

        <form class="composer" @submit.prevent="chat">
          <label for="assistant-question" class="sr-only">問政大 AI 助手</label>
          <!-- 生成中還是可以打字準備下一句,只是「送出」要等這輪結束——
               同一個 session_id/LangGraph thread 一次只能跑一輪。 -->
          <input
            id="assistant-question"
            v-model="input"
            type="text"
            class="composer-input"
            :placeholder="history.length === 0 ? `例如：${sampleQuestion}` : '接著輸入你的問題…'"
            @keydown.tab="fillSample"
            enterkeyhint="send"
            autocomplete="off"
            :disabled="serviceState === 'offline'"
          />
          <div class="composer-row">
            <LiveSwitch v-model="liveOn" :disabled="!liveAvailable" />
            <span class="grow" />
            <!-- 停止鈕由這裡自己畫(不用 Teleport),狀態由子元件的 canstop 事件更新,
                 按下時透過 ref 呼叫子元件 defineExpose 出來的 stop()。 -->
            <button
              v-if="chatting && canStopIdx !== null"
              type="button"
              class="btn"
              @click="stopActive"
            >
              <Icon icon="mingcute:stop-circle-line" class="h-5 w-5" aria-hidden="true" />
              停止生成
            </button>
            <button
              class="btn btn-primary btn-square"
              type="submit"
              :disabled="chatting || !canAsk"
              :aria-label="submitLabel"
              :title="submitLabel"
            >
              <span v-if="chatting" class="loading loading-spinner loading-sm" aria-hidden="true"></span>
              <Icon v-else icon="mingcute:arrow-up-line" class="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </form>
        <p v-if="serviceState !== 'offline'" class="composer-hint">回答可能出錯，重要事項請以學校公告為準。</p>
        <SessionLogNotice v-if="serviceState !== 'offline'" />

        <!-- 範例問題:不知道從何問起時,點一下就送出(辨識優於回憶) -->
        <section v-if="history.length === 0 && serviceState !== 'offline'" class="examples" aria-label="範例問題">
          <ul class="flex flex-wrap justify-center gap-2">
            <li v-for="q in examples" :key="q">
              <button type="button" class="btn btn-sm example-chip" :disabled="!canAsk" @click="ask(q)">
                <Icon icon="mingcute:arrow-right-up-line" class="h-4 w-4" aria-hidden="true" />
                {{ q }}
              </button>
            </li>
          </ul>
        </section>
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, onActivated, ref } from "vue";
import { Icon } from "@iconify/vue";
import NavBar from "../components/NavBar.vue";
import SessionLogNotice from "../components/SessionLogNotice.vue";
import SiteLink from "../components/SiteLink.vue";
import { site } from "../site";
import AssistantChat from "../components/AssistantChat.vue";
import LiveSwitch from "../components/LiveSwitch.vue";
import { useSession } from "../composables/useSession";
import { useAssistantPrefs } from "../composables/useAssistantPrefs";
import { useConfirm } from "../composables/useConfirm";
import { useAssistantAvailability } from "../composables/useAssistantAvailability";
import { questionToSend } from "../utils/questionToSend";
import { useFollowBottom } from "../composables/useFollowBottom";

const scrollBox = ref<HTMLDivElement | null>(null);

// 回答進行中跟著往下捲;使用者往上滑就停,滑回底部才恢復(規則見 useFollowBottom)
const follow = useFollowBottom(scrollBox);

const chatting = ref(false);
const input = ref("");

// 只在首頁、框裡沒有字的時候攔下 Tab。其他情況照常移到下一個按鈕,中文選字中也不攔
const fillSample = (event: KeyboardEvent) => {
  if (history.value.length || input.value || event.isComposing) return;
  if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
  event.preventDefault();
  input.value = sampleQuestion;
};
// 輸入框空白首頁的提示句,按 Tab 會原樣填進去,所以和範例按鈕共用同一個字串
const sampleQuestion = "目前政治大學的校長是誰？";
const examples = ["最近有什麼公告？", sampleQuestion, "怎麼申請休學？"];
const history = ref<string[]>([]);

// 「查現場」開關(預設開、記在 localStorage)與網站標誌形狀(先用圓形,?logo=square 可切換)
const { liveOn, logoShape } = useAssistantPrefs();
// 服務狀態與查現場總開關都來自 GET /assistant-api/config(見 useAssistantAvailability)。
// 沒有回 JSON 就是服務還沒上線:頁面說明清楚、不能送出。
// 後端總開關(LIVE_FETCH=off)關著時查現場開關灰掉;這題實際有沒有查現場以串流開頭的 meta 事件為準。
const { state: serviceState, liveAvailable, check: checkService, ensureChecked } = useAssistantAvailability();
const canAsk = computed(() => serviceState.value === "online");
const submitLabel = computed(() => {
  if (serviceState.value === "offline") return "服務尚未上線";
  if (serviceState.value === "checking") return "正在確認服務狀態";
  return chatting.value ? "回答完成後才能送出" : "送出問題";
});
const rechecking = ref(false);
const recheck = async () => {
  rechecking.value = true;
  try {
    await checkService();
  } finally {
    rechecking.value = false;
  }
};
// 第一次顯示與之後每次切回這頁(KeepAlive)都會觸發;已經確認上線就不再問
onActivated(() => {
  void ensureChecked();
});

// 獨立於排課系統的 session namespace,避免兩邊的 LangGraph thread 互相污染
const { sessionId, resetSession } = useSession("assistant");
const { confirm } = useConfirm();

// 停止鈕:哪個 history 索引「現在可以被停止」,以及對應元件實例的參照——
// 子元件用 canstop 事件通報狀態變化,按下停止鈕時透過這裡存的實例呼叫
// 它 defineExpose 出來的 stop()。同一時間理論上只會有最新那筆是 true。
type StoppableRef = { stop: () => void };
const chatRefs: Record<number, StoppableRef | null> = {};
const canStopIdx = ref<number | null>(null);
const setChatRef = (idx: number, el: unknown) => {
  chatRefs[idx] = el as StoppableRef | null;
};
const onCanStop = (idx: number, value: boolean) => {
  if (value) canStopIdx.value = idx;
  else if (canStopIdx.value === idx) canStopIdx.value = null;
};
const stopActive = () => {
  const idx = canStopIdx.value;
  if (idx !== null) chatRefs[idx]?.stop();
};

// 回答進行中也能按:清掉 history 會卸載 AssistantChat、關掉串流(useChat 的 onUnmounted),
// 卸載時不會再呼叫 finishChat,所以這裡自己解鎖輸入框、停掉自動捲動、收掉停止鈕。
// 後端的對話脈絡換掉就回不來,有對話時先確認。
const startNewChat = async () => {
  if (history.value.length) {
    const ok = await confirm({
      title: "開始新對話？",
      body: "目前的對話會清空，清空後無法復原。",
      confirmText: "清空並開始",
      danger: true,
    });
    if (!ok) return;
  }
  history.value = [];
  follow.reset();
  chatting.value = false;
  canStopIdx.value = null;
  resetSession();
};

/** 送出一個問題(輸入框、「重試」都走這裡)。生成中不能送第二輪。 */
/** 回傳有沒有真的送出:沒送出時(服務確認中、未上線、上一題還在回答)呼叫端不能清掉使用者打的字。 */
const ask = (question: string): boolean => {
  const q = questionToSend(question, { chatting: chatting.value, online: canAsk.value });
  if (q === null) return false;
  history.value.push(q);
  chatting.value = true;
  follow.followNew();
  return true;
};

const chat = () => {
  // 生成中輸入框仍可打字,但不能真的送出第二輪——同一個 session_id 一次
  // 只能跑一個 LangGraph thread。確定送出了才清空輸入框,打好的字等這輪結束就能送。
  if (ask(input.value)) input.value = "";
};

// 關閉現場的答案旁邊的「改用查現場重新查詢」:打開開關、把同一個問題再問一次
const requeryLive = (question: string) => {
  if (chatting.value) return;
  liveOn.value = true;
  ask(question);
};

const finishChat = () => {
  follow.stop();
  chatting.value = false;
};

const finishErrorChat = () => {
  follow.stop();
  chatting.value = false;
};
</script>

<style scoped>
/*
 * 查詢過程的字級。一題要等一兩分鐘,這段時間主要看的就是這些字,14px 太小。
 * 15px 不在 tokens.js 的固定字級裡,所以只在這一頁定義,不改全站設定。
 */
.assistant-page {
  --progress-text: 15px;
  --progress-note: var(--text-sm);
}
/* 捲軸兩側都留位置,訊息欄的中線才會和下面的輸入框一致 */
.thread-scroll {
  scrollbar-gutter: stable both-edges;
}
.thread {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
  max-width: 52rem;
  margin: 0 auto;
  padding: var(--space-6) var(--space-4);
}
.composer-area {
  flex: none;
  width: 100%;
  max-width: 52rem;
  margin: 0 auto;
  padding: var(--space-2) var(--space-4) var(--space-4);
}
.service-offline {
  margin-bottom: var(--space-3);
  font-size: var(--progress-text, var(--text-sm));
}
/* ---- 還沒開始對話:淺藍標題帶 + 疊上來的輸入框,整組垂直置中 ---- */
main.is-empty {
  /* safe:視窗太矮時改從上面排起,標題才不會被切掉而捲不到 */
  background-color: var(--color-gray-50);
}
/*
 * 色帶從頂端延伸到輸入框上緣。剩下的高度由色帶和下方的空白平分,整組就在中間。
 * 兩者都只長不縮,視窗太矮時不會有東西被擠掉,照樣捲得到。
 */
main.is-empty::after {
  content: "";
  flex: 1 0 0;
}
.assistant-hero {
  display: flex;
  flex: 1 0 auto;
  flex-direction: column;
  justify-content: flex-end;
  padding: var(--space-8) var(--space-4) calc(var(--space-16) + var(--space-4));
  background:
    radial-gradient(
      60% 90% at 90% 0%,
      color-mix(in srgb, var(--color-primary-500) 16%, transparent),
      transparent 70%
    ),
    linear-gradient(to bottom, var(--color-primary-surface-strong), var(--color-gray-50));
  color: var(--color-primary-text);
  text-align: center;
}
.is-empty .composer-area {
  max-width: 40rem;
  margin-top: calc(-1 * var(--space-16));
  padding-bottom: var(--space-8);
}
.empty-eyebrow {
  color: var(--color-primary-text);
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
}
.empty-title {
  margin-top: var(--space-2);
  font-size: var(--text-3xl);
  font-weight: var(--weight-bold);
  text-wrap: balance;
}
@media (min-width: 768px) {
  .empty-title {
    font-size: var(--text-4xl);
  }
}
.examples {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  margin-top: var(--space-8);
}
.example-chip {
  font-size: var(--progress-text);
  border-radius: var(--radius-full);
  color: var(--color-primary-text);
}
.composer {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-3) var(--space-2) var(--space-4);
  border: 1px solid var(--color-gray-600);
  border-radius: var(--radius-lg);
  background-color: var(--color-gray-0);
  box-shadow: var(--shadow-md);
}
/* 整張輸入卡片一起顯示焦點(輸入框本身沒有框線,焦點框畫在外層) */
.composer:focus-within {
  border-color: var(--color-primary-600);
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}
.composer-input {
  width: 100%;
  min-height: var(--control-h);
  border: 0;
  background: transparent;
  color: var(--color-gray-900);
  font-size: var(--text-lg);
}
.composer-input:focus-visible {
  outline: none;
}
@media (max-width: 767px), (pointer: coarse) {
  .composer-input {
    min-height: var(--control-h-touch);
  }
}
.composer-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.composer-hint {
  padding: var(--space-2) var(--space-1) 0;
  color: var(--color-gray-600);
  font-size: var(--text-xs);
}
.is-empty .composer-hint {
  text-align: center;
}
</style>
