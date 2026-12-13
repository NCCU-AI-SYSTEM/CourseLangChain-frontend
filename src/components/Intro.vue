<template>
  <div class="flex flex-col gap-8 py-4">
    <!-- 開頭的淺藍橫幅:跟首頁主視覺同一套樣子 -->
    <div class="intro-banner">
      <p class="text-sm font-medium banner-eyebrow">政大選課助理</p>
      <h2 class="text-2xl sm:text-3xl font-bold">想找什麼課？</h2>
      <p class="banner-sub max-w-reading">
        用說的就能找課、看課綱、排出不衝堂的課表，還能估算志願序要排第幾才選得上。
      </p>
    </div>

    <section aria-label="範例問題">
      <ul class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <li v-for="f in visibleFeatures" :key="f.title">
          <button type="button" class="ui-card ui-card-link example" @click="emits('click', f.example)">
            <span class="ui-icon-chip" aria-hidden="true">
              <Icon :icon="f.icon" class="h-5 w-5" />
            </span>
            <span class="min-w-0 grow">
              <span class="block font-medium">{{ f.title }}</span>
              <span class="block text-sm text-gray-600 mt-1">「{{ f.example }}」</span>
            </span>
            <Icon icon="mingcute:arrow-right-up-line" class="h-5 w-5 shrink-0 text-primary-text" aria-hidden="true" />
          </button>
        </li>
      </ul>
    </section>

    <!-- 展場示範題:後端開了示範題快取才有;按鈕文字就是快取的題目原文 -->
    <section v-if="extras.length" aria-label="更多示範題">
      <p class="text-sm font-medium mb-2">也可以試試</p>
      <ul class="flex flex-wrap gap-2">
        <li v-for="q in extras" :key="q">
          <button type="button" class="ui-card ui-card-link demo-chip" @click="emits('click', q)">{{ q }}</button>
        </li>
      </ul>
    </section>

    <TranscriptUpload />
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { Icon } from "@iconify/vue";
import TranscriptUpload from "./TranscriptUpload.vue";
import { useMoodle } from "../composables/useMoodle";
import { extraQuestions, useDemoQuestions } from "../composables/useDemoQuestions";

/**
 * 對話還沒開始時的首頁:說明能做什麼、給可以直接點的範例。
 * 範例的事件名稱(click)沿用原本的介面,ScheduleApp 收到後直接當成提問送出。
 */
const emits = defineEmits<{
  (e: "click", content: string): void;
}>();

const { status: moodle } = useMoodle();

const features = [
  { icon: "mingcute:search-line", title: "找課", example: "星期三下午有什麼 AI 相關的課？" },
  { icon: "mingcute:calendar-2-line", title: "排課表", example: "幫我排 15 學分的課，避開星期五" },
  { icon: "mingcute:document-line", title: "看課程細節", example: "統計學的評分方式是什麼？" },
  { icon: "mingcute:list-ordered-line", title: "志願序要排第幾", example: "羽球初級 二12 要排第幾才選得上？" },
  { icon: "mingcute:book-5-line", title: "Moodle 課業", example: "我這週有哪些作業還沒交？", moodle: true },
];


const { questions: demoQuestions } = useDemoQuestions();
// 範例卡片已經有的題目不重複
const extras = computed(() => extraQuestions(demoQuestions.value, features.map((f) => f.example)));

// Moodle 範例只在後端有啟用時才出現:不給使用者一個問了只會得到「無法使用」的範例
const visibleFeatures = computed(() =>
  features.filter((f) => !f.moodle || moodle.value.enabled)
);
</script>

<style scoped>
.intro-banner {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-6);
  border: 1px solid var(--color-primary-line);
  border-radius: var(--radius-lg);
  background:
    radial-gradient(
      60% 90% at 100% 0%,
      color-mix(in srgb, var(--color-primary-500) 16%, transparent),
      transparent 70%
    ),
    linear-gradient(135deg, var(--color-primary-surface-strong), var(--color-primary-surface));
  color: var(--color-primary-text);
}
.banner-sub {
  color: var(--color-gray-600);
}
@media (min-width: 640px) {
  .intro-banner {
    padding: var(--space-8);
  }
}
.example {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  width: 100%;
  height: 100%;
  padding: var(--space-4);
  text-align: left;
}
.demo-chip {
  padding: var(--space-2) var(--space-3);
  font-size: 0.875rem;
  text-align: left;
}
</style>
