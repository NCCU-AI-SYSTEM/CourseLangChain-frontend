<template>
  <div v-if="lines.length" class="thinking-log">
    <button type="button" class="tl-head" :aria-expanded="isOpen" @click="toggle">
      <Icon icon="mingcute:right-line" class="tl-chev" :class="{ 'is-open': isOpen }" aria-hidden="true" />
      <span>回答過程</span>
      <span class="tl-count">{{ lines.length }} 步</span>
    </button>

    <ol v-if="isOpen" class="tl-lines">
      <li v-for="(line, i) in lines" :key="line.id" class="tl-line" :class="{ 'is-current': running && i === lines.length - 1 }">
        <span class="tl-dot" aria-hidden="true"></span>
        <!-- note 是模型自己寫的中間文字:標成思考中,看得出不是最終答案 -->
        <p v-if="line.kind === 'text'" class="tl-text" :class="{ 'is-note': line.stage === 'note' }">
          <span v-if="line.stage === 'note'" class="tl-tag">思考中</span>{{ line.text }}
        </p>

        <div v-else class="tl-search">
          <p class="tl-text">課程檢索的篩選過程</p>
          <p v-if="line.search.conditions.length" class="tl-conds">
            <span v-for="(c, j) in line.search.conditions" :key="j" class="tl-cond">{{ c.label }}：{{ c.text }}</span>
          </p>
          <p v-if="line.search.funnel.length" class="tl-funnel">
            <template v-for="(s, j) in line.search.funnel" :key="j">
              <Icon v-if="j" icon="mingcute:arrow-right-line" class="tl-arrow" aria-hidden="true" />
              <span class="tl-step">
                {{ j ? s.text : "共" }} <strong>{{ formatCount(s.left) }}</strong> 門
              </span>
            </template>
          </p>
          <p v-if="line.search.relaxed.length" class="tl-relaxed">
            <Icon icon="mingcute:information-line" class="h-4 w-4 flex-none" aria-hidden="true" />
            <span>{{ relaxedText(line.search) }}</span>
          </p>
          <p class="tl-rank">{{ rankText(line.search) }}</p>
          <!-- 螢幕報讀器念這句,不念上面拆開的箭頭 -->
          <p class="sr-only">{{ funnelText(line.search) }}</p>
        </div>
      </li>
    </ol>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { Icon } from "@iconify/vue";
import { formatCount, funnelText, rankText, relaxedText, type ThoughtLine } from "../composables/answerProgress";

/**
 * 選課助理的思考記錄(仿 Claude Code 一步一步列出在做什麼):連線、喚醒模型、思考、呼叫工具、
 * 拿到的結果,以及課程檢索每一關剩幾門。回答出來之前展開,開始出字就自動收合;使用者自己點過就照使用者的。
 */
const props = defineProps<{ lines: ThoughtLine[]; running: boolean; answering: boolean }>();

const userOpen = ref<boolean | null>(null);
const isOpen = computed(() => userOpen.value ?? (props.running && !props.answering));
const toggle = () => {
  userOpen.value = !isOpen.value;
};
</script>

<style scoped>
.thinking-log {
  border-left: var(--space-1) solid var(--color-primary-100);
  border-radius: var(--radius-sm);
  font-size: var(--text-sm);
  color: var(--color-gray-600);
}
.tl-head {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--space-8);
  padding: 0 var(--space-3);
  color: var(--color-gray-600);
}
.tl-head:hover {
  color: var(--color-primary-text);
}
.tl-count {
  color: var(--color-gray-400);
  font-variant-numeric: tabular-nums;
}
.tl-chev {
  width: var(--space-4);
  height: var(--space-4);
  transition: transform var(--duration-fast) var(--ease-out);
}
.tl-chev.is-open {
  transform: rotate(90deg);
}
.tl-lines {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
  padding: var(--space-1) var(--space-3) var(--space-2);
  list-style: none;
}
.tl-line {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
}
.tl-dot {
  flex: none;
  width: 0.5rem;
  height: 0.5rem;
  margin-top: 0.45rem;
  border-radius: var(--radius-full);
  background-color: var(--color-gray-400);
}
.is-current .tl-dot {
  background-color: var(--color-primary-500);
  animation: tl-pulse 1.2s ease-in-out infinite;
}
.is-current .tl-text {
  color: var(--color-gray-900);
}
@keyframes tl-pulse {
  50% {
    opacity: 0.35;
  }
}
@media (prefers-reduced-motion: reduce) {
  .is-current .tl-dot {
    animation: none;
  }
}
.tl-text {
  min-width: 0;
  overflow-wrap: anywhere;
}
.tl-text.is-note {
  font-style: italic;
}
.tl-tag {
  margin-right: var(--space-2);
  padding: 0 var(--space-2);
  border-radius: var(--radius-full);
  background-color: var(--color-primary-50);
  color: var(--color-primary-text);
  font-size: var(--text-xs);
  font-style: normal;
}
.tl-search {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
}
.tl-conds {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}
.tl-cond {
  padding: 0 var(--space-2);
  border: 1px solid var(--color-gray-200);
  border-radius: var(--radius-full);
  background-color: var(--color-gray-50);
  font-size: var(--text-xs);
  line-height: 1.6;
}
.tl-funnel {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-2);
}
.tl-step strong {
  color: var(--color-primary-text);
  font-variant-numeric: tabular-nums;
}
.tl-arrow {
  width: var(--space-4);
  height: var(--space-4);
  color: var(--color-gray-400);
}
.tl-relaxed {
  display: flex;
  align-items: flex-start;
  gap: var(--space-1);
  color: var(--color-gray-900);
}
.tl-relaxed :deep(svg) {
  margin-top: 0.15rem;
  color: var(--color-warning);
}
.tl-rank {
  color: var(--color-gray-600);
}
</style>
