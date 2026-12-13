<template>
  <div class="h-full flex flex-col">
    <NavBar
      title="政大選課助理"
      :switch-to="assistantState === 'online' ? { to: site.links.assistant, label: '切換到 AI 助手' } : undefined"
      new-chat-hint="開始新對話（會清空這次的對話、成績單與 Moodle 連結；課表與志願序保留）"
      @delete="startNewChat"
    >
      <template #actions>
        <!-- Moodle 入口放在導覽列而不是 Intro:Intro 只在對話還沒開始時顯示,
             但助理是在對話中要求使用者登入的,入口必須一直找得到。 -->
        <button type="button" class="btn btn-ghost" @click="openHelp">
          <Icon icon="mingcute:question-line" class="h-5 w-5" aria-hidden="true" />
          使用說明
        </button>
        <MoodleLogin />
      </template>
    </NavBar>

    <main id="main" class="grow flex flex-col md:flex-row gap-4 p-2 md:p-4 overflow-hidden">
      <h1 class="sr-only">政大選課助理</h1>

      <!-- 手機上「對話」與「我的課表」一次只顯示一個(底部分頁切換);md 以上並排 -->
      <section
        id="panel-chat"
        aria-label="對話"
        class="chat-col"
        :class="mobileTab === 'chat' ? 'flex' : 'hidden md:flex'"
      >
        <div ref="scrollBox" class="grow overflow-auto"
          @scroll="follow.onScroll"
          @wheel.passive="follow.noteUserInput"
          @touchmove.passive="follow.noteUserInput"
          @pointerdown="follow.holdPointer"
        >
          <div class="thread">
            <Chat
              v-for="(i, idx) in history"
              :key="idx"
              :input="i"
              :session-id="sessionId"
              @finish="finishChat"
              @error="finishErrorChat"
              @retry="ask"
            />
            <Intro v-if="history.length == 0" @click="ask" />
          </div>
        </div>

        <div class="composer-wrap">
          <!-- 「停止生成」由進行中的 Chat 透過 Teleport 放進這裡 -->
          <div id="StopGeneration" class="stop-slot"></div>
          <form class="composer" @submit.prevent="chat">
            <label for="schedule-question" class="sr-only">問選課助理</label>
            <!-- 生成中也可以先打下一題,只是要等這輪結束才能送出(跟 AI 助手頁一致) -->
            <input
              id="schedule-question"
              ref="inputEl"
              v-model="input"
              type="text"
              class="input grow"
              placeholder="輸入問題，例如：星期三下午有什麼 AI 相關的課？"
              enterkeyhint="send"
              autocomplete="off"
            />
            <button
              class="btn btn-primary btn-square"
              type="submit"
              :disabled="chatting"
              :aria-label="chatting ? '回答完成後才能送出' : '送出問題'"
              :title="chatting ? '回答完成後才能送出' : '送出問題'"
            >
              <span v-if="chatting" class="loading loading-spinner loading-sm" aria-hidden="true"></span>
              <Icon v-else icon="mingcute:send-plane-fill" class="h-5 w-5" aria-hidden="true" />
            </button>
          </form>
          <UsageNotes />
          <SessionLogNotice />
        </div>
      </section>

      <SchedulePanel
        id="panel-schedule"
        :class="mobileTab === 'schedule' ? '' : 'hidden md:flex'"
        @suggest="suggestQuestion"
      />
    </main>

    <!-- 手機的底部分頁:主要畫面只有兩個,放在拇指按得到的地方 -->
    <nav class="mobile-tabs md:hidden" aria-label="切換畫面">
      <div role="tablist" class="mobile-tabs-inner">
        <button
          v-for="t in tabs"
          :key="t.value"
          type="button"
          role="tab"
          class="mobile-tab"
          :aria-selected="mobileTab === t.value"
          :aria-controls="t.controls"
          @click="mobileTab = t.value"
        >
          <Icon :icon="mobileTab === t.value ? t.iconOn : t.icon" class="h-6 w-6" aria-hidden="true" />
          <span>{{ t.label }}</span>
          <span v-if="t.value === 'schedule' && courses.length" class="badge badge-primary">{{ courses.length }} 門</span>
        </button>
      </div>
    </nav>

    <!-- 全頁共用的彈出視窗:任何地方點課名、按「使用說明」都開這兩個 -->
    <CourseDetail />
    <HelpGuide />
  </div>
</template>

<script setup lang="ts">
import { nextTick, onActivated, ref, watch } from "vue";
import Chat from "../components/Chat.vue";
import NavBar from "../components/NavBar.vue";
import { site } from "../site";
import MoodleLogin from "../components/MoodleLogin.vue";
import { Icon } from "@iconify/vue";
import Intro from "../components/Intro.vue";
import UsageNotes from "../components/UsageNotes.vue";
import SessionLogNotice from "../components/SessionLogNotice.vue";
import SchedulePanel from "../components/SchedulePanel.vue";
import CourseDetail from "../components/CourseDetail.vue";
import HelpGuide from "../components/HelpGuide.vue";
import { useSession } from "../composables/useSession";
import { useSchedule } from "../composables/useSchedule";
import { useProfile } from "../composables/useProfile";
import { useMoodle } from "../composables/useMoodle";
import { usePreference } from "../composables/usePreference";
import { useHelpGuide } from "../composables/useHelpGuide";
import { useConfirm } from "../composables/useConfirm";
import { useAssistantAvailability } from "../composables/useAssistantAvailability";
import { useFollowBottom } from "../composables/useFollowBottom";
import { warmBrain } from "../composables/warmup";

const scrollBox = ref<HTMLDivElement | null>(null);
const inputEl = ref<HTMLInputElement | null>(null);

const mobileTab = ref<"chat" | "schedule">("chat");
const tabs = [
  { value: "chat", label: "對話", icon: "mingcute:chat-3-line", iconOn: "mingcute:chat-3-fill", controls: "panel-chat" },
  { value: "schedule", label: "我的課表", icon: "mingcute:calendar-2-line", iconOn: "mingcute:calendar-2-fill", controls: "panel-schedule" },
] as const;

// 回答進行中跟著往下捲;使用者往上滑就停,滑回底部才恢復(規則見 useFollowBottom)
const follow = useFollowBottom(scrollBox);
// 手機版切回對話分頁時,訊息區剛從 display: none 回來,捲動位置被歸零
watch(mobileTab, (tab) => {
  if (tab === "chat") void nextTick(follow.restore);
});
const chatting = ref(false);
const input = ref("");
const history = ref<string[]>([]);

// sessionId 會隨每則提問送到後端當 thread_id,多輪對話才接得起來。
// 用 "schedule" namespace:AI 助手是另一個後端,兩邊各自一條 thread。
const { sessionId, resetSession } = useSession("schedule");
const { open: openHelp } = useHelpGuide();
const {
  courses,
  refresh: refreshSchedule,
  reconcile: reconcileSchedule,
  resetLocal: resetScheduleLocal,
  lastMessage: scheduleMessage,
  syncOnLoad: syncSchedule,
  ensureRestored: ensureScheduleRestored,
} = useSchedule();
const { profile, resetLocal: resetProfileLocal } = useProfile();
const { entries: preferenceEntries } = usePreference();
const { status: moodle, logout: logoutMoodle, resetLocal: resetMoodleLocal } = useMoodle();
const { confirm } = useConfirm();

// 導覽列的「切換到 AI 助手」只在那邊的後端上線時顯示,跟首頁的入口卡片一致。
// KeepAlive 下第一次顯示與之後每次切回來都會觸發;已經確認上線就不再問。
const { state: assistantState, ensureChecked: ensureAssistantChecked } = useAssistantAvailability();
onActivated(() => {
  void ensureAssistantChecked();
  // 模型閒置會被卸載,第一題要多等十幾秒:進頁面就先請後端叫醒它(每個 session 一次)
  void warmBrain(sessionId.value);
});

/**
 * 清空畫面時一併換掉 session,否則後端仍記得剛剛被清掉的那段對話。
 * 成績單掛在 session 上,換 id 等於移除,本地狀態跟著清。
 * 課表與志願序存在這台裝置的瀏覽器裡,不跟著對話走:換了 session 之後把保存的課表
 * 套回新 session(要清掉它們請用課表面板的「清除我在這台裝置的資料」)。
 * Moodle 帳密同樣掛在 session 上,而且**必須在換 id 之前**登出 —— 換了 id 就再也
 * 叫不動舊 session 的登出,那組密碼會留在後端記憶體裡直到程序重啟。
 * 回答進行中也能按:清掉 history 會卸載 Chat、關掉串流(useChat 的 onUnmounted),
 * 但卸載時不會再呼叫 finishChat,所以這裡自己解鎖輸入框、停掉自動捲動。
 *
 * 對話、成績單與 Moodle 連結清掉就沒辦法復原(後端的 session 換掉就回不去了),
 * 所以有這些東西會被清掉時先確認。課表與志願序不受影響,不必為了它們確認。
 */
const startNewChat = async () => {
  const hasSomething =
    history.value.length > 0 || profile.value.has_profile || moodle.value.connected;
  if (hasSomething) {
    const ok = await confirm({
      title: "開始新對話？",
      body: "這次的對話、成績單與 Moodle 連結會清空，清空後無法復原。課表與志願序會保留在這台裝置。",
      confirmText: "清空並開始",
      danger: true,
    });
    if (!ok) return;
  }
  history.value = [];
  follow.reset();
  chatting.value = false;
  logoutMoodle(sessionId.value); // 不等回應:畫面不該卡在這一步
  resetMoodleLocal(); // 立刻把「已連結」拿掉;不能等 logout 的 Promise,那時 id 已經換了
  resetSession();
  resetScheduleLocal();
  resetProfileLocal();
  mobileTab.value = "chat";
  // 新對話不清課表與志願序,按下去課表面板沒有變化,使用者可能以為助理不該再知道課表。講一次。
  void syncSchedule().then(() => {
    if (scheduleMessage.value) return; // 還原時已經有話要說(例如連不上後端)
    if (courses.value.length || preferenceEntries.value.length) {
      scheduleMessage.value =
        "已開新對話。課表與志願序保留在這台裝置，助理看得到課表；要清掉請按課表面板最下方的「清除我在這台裝置的資料」。";
    }
  });
};

/** 送出前最多等這麼久讓課表套回後端;等不到就照常送出,助理只是看不到課表。 */
const RESTORE_WAIT_MS = 5_000;

/** 送出一個問題(輸入框、首頁範例、「重試」都走這裡)。 */
const ask = async (question: string) => {
  const q = question.trim();
  if (!q || chatting.value) return;
  chatting.value = true;
  mobileTab.value = "chat";
  // 後端重啟過的話 agent 會看到一張空課表;送出前先把這台裝置保存的套回去。
  // 課表佇列裡若有請求卡住,不能讓提問一起卡住,最多等 RESTORE_WAIT_MS。
  const session = sessionId.value;
  await Promise.race([
    ensureScheduleRestored().catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, RESTORE_WAIT_MS)),
  ]);
  // 等待期間按了「新對話」:這個問題屬於上一段對話,不送
  if (sessionId.value !== session) return;
  history.value.push(q);
  follow.followNew();
};

const chat = () => {
  if (chatting.value || !input.value.trim()) return;
  const q = input.value;
  input.value = "";
  ask(q);
};

/** 課表空空的時候,面板上的「請助理幫我排課」:把範例問題放進輸入框,讓使用者自己決定要不要送。 */
const suggestQuestion = async (question: string) => {
  input.value = question;
  mobileTab.value = "chat";
  await nextTick();
  inputEl.value?.focus();
};

const finishChat = (message: ChatMessage) => {
  follow.stop();
  chatting.value = false;
  if (message.ended === "complete") {
    // 助理可能在這輪用 my_schedule_tool 改過課表(包括清空),以後端為準寫回瀏覽器
    refreshSchedule().catch(() => undefined);
  } else {
    // 連線中斷可能是後端重啟:新程序的空課表不能蓋掉保存的那份,先檢查、必要時套回
    reconcileSchedule().catch(() => undefined);
  }
};

const finishErrorChat = () => {
  follow.stop();
  chatting.value = false;
};
</script>

<style scoped>
.chat-col {
  flex-direction: column;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.thread {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
  max-width: 48rem;
  margin: 0 auto;
  padding: var(--space-4) var(--space-2);
}
.composer-wrap {
  position: relative;
  width: 100%;
  max-width: 48rem;
  margin: 0 auto;
  padding: var(--space-2) var(--space-2) 0;
}
.stop-slot {
  position: absolute;
  bottom: 100%;
  left: 0;
  right: 0;
  display: flex;
  justify-content: center;
  padding-bottom: var(--space-2);
  pointer-events: none;
}
.stop-slot :deep(.btn) {
  pointer-events: auto;
  box-shadow: var(--shadow-md);
}
.composer {
  display: flex;
  gap: var(--space-2);
}

.mobile-tabs {
  flex: none;
  border-top: 1px solid var(--color-gray-200);
  background-color: var(--color-gray-0);
  padding-bottom: env(safe-area-inset-bottom);
}
.mobile-tabs-inner {
  display: flex;
}
.mobile-tab {
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  min-height: var(--space-16);
  color: var(--color-gray-600);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
}
.mobile-tab[aria-selected="true"] {
  color: var(--color-primary-text);
}
/* 選中的分頁上緣一條政大藍 */
.mobile-tab[aria-selected="true"]::before {
  content: "";
  position: absolute;
  top: 0;
  left: 25%;
  right: 25%;
  height: var(--space-1);
  border-radius: 0 0 var(--radius-sm) var(--radius-sm);
  background-color: var(--color-primary-600);
}
.mobile-tab .badge {
  position: absolute;
  top: var(--space-1);
  left: calc(50% + var(--space-3));
}
</style>
