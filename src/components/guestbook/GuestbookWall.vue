<template>
  <section v-if="enabled && items.length" class="gb-wall" aria-labelledby="gb-wall-title">
    <div class="gb-head">
      <h2 id="gb-wall-title" class="gb-title">大家的留言</h2>
      <button
        v-if="!reduced"
        type="button"
        class="btn btn-ghost btn-sm"
        :aria-pressed="paused"
        @click="paused = !paused"
      >
        {{ paused ? "播放動畫" : "暫停動畫" }}
      </button>
    </div>

    <!-- 動畫關閉(系統設定 prefers-reduced-motion):靜態清單,最新 10 則 -->
    <ul v-if="reduced" class="gb-static">
      <li v-for="m in items.slice(0, 10)" :key="m.id" class="gb-card">
        <span class="gb-nick">{{ displayNick(m.nick) }}</span>
        <span class="gb-text">{{ m.text }}</span>
      </li>
    </ul>

    <template v-else>
      <!-- 螢幕閱讀器讀這份清單;下面兩層動畫只是視覺 -->
      <ul class="sr-only">
        <li v-for="m in items.slice(0, 10)" :key="m.id">{{ displayNick(m.nick) }}：{{ m.text }}</li>
      </ul>

      <div class="gb-bubbles" :class="{ 'is-paused': paused }" aria-hidden="true">
        <div
          v-for="(b, s) in bubbleSlots"
          :key="s"
          class="gb-bubble"
          :class="`slot-${s}`"
          :style="{ animationDelay: `${s * 3.2}s` }"
          @animationiteration="nextBubble(s)"
        >
          <span class="gb-nick">{{ displayNick(b.nick) }}</span>
          <span class="gb-text">{{ b.text }}</span>
        </div>
      </div>

      <div class="gb-marquee" :class="{ 'is-paused': paused }" aria-hidden="true">
        <div class="gb-track" :style="{ animationDuration: `${duration}s` }" @animationiteration="applyPending">
          <span v-for="(m, i) in loop" :key="i" class="gb-chip">
            <span class="gb-nick">{{ displayNick(m.nick) }}</span>
            {{ m.text }}
          </span>
        </div>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from "vue";
import { useMediaQuery } from "@vueuse/core";
import { POLL_MS, displayNick, useGuestbook } from "../../composables/useGuestbook";
import type { GuestbookItem } from "../../composables/useGuestbook";

const { enabled, items, ensureProbed, refresh } = useGuestbook();

const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
const narrow = useMediaQuery("(max-width: 639px)");
const paused = ref(false);

// ---- 跑馬燈 ----
// 一圈的內容固定在「開始新一圈」那一刻才換成最新的:動畫中途換內容會讓畫面跳一下。
const shown = ref<GuestbookItem[]>([]);
const MIN_CHIPS = 12; // 一圈至少這麼多格,寬螢幕才不會有空白
const SEC_PER_CHIP = 6.5;

const base = computed(() => {
  const src = shown.value;
  if (!src.length) return [];
  const times = Math.ceil(MIN_CHIPS / src.length);
  return Array.from({ length: times }, () => src).flat();
});
const loop = computed(() => [...base.value, ...base.value]); // 動畫走到 -50% 就和起點一模一樣
const duration = computed(() => base.value.length * SEC_PER_CHIP);

function applyPending() {
  shown.value = items.value;
}

// ---- 泡泡 ----
const slotCount = computed(() => Math.min(narrow.value ? 2 : 5, items.value.length));
const offsets = ref<number[]>([0, 0, 0, 0, 0]); // 每個泡泡下一輪輪到第幾則(每輪往後跳 slot 數)

const bubbleSlots = computed(() => {
  const n = items.value.length;
  const k = slotCount.value;
  if (!n) return [];
  return Array.from({ length: k }, (_, s) => items.value[(s + offsets.value[s] * k) % n]);
});

// 泡泡淡出到看不見時換下一則;最新的留言排在最前面,所以最先被看到
function nextBubble(s: number) {
  offsets.value = offsets.value.map((v, i) => (i === s ? v + 1 : v));
}

// ---- 輪詢:頁面看不到時暫停 ----
let timer: ReturnType<typeof setInterval> | null = null;
function tick() {
  if (!document.hidden) void refresh();
}
function onVisible() {
  if (!document.hidden) void refresh();
}
function start() {
  if (timer) return;
  timer = setInterval(tick, POLL_MS);
  document.addEventListener("visibilitychange", onVisible);
}
function stop() {
  if (timer) clearInterval(timer);
  timer = null;
  document.removeEventListener("visibilitychange", onVisible);
}

// 第一次有資料時直接顯示;之後新留言等這一圈走完再換
watch(
  items,
  (v) => {
    if (!shown.value.length || reduced.value) shown.value = v;
  },
  { immediate: true }
);

onMounted(async () => {
  await ensureProbed();
  start();
});
// App.vue 用 KeepAlive:離開首頁時停止輪詢,回來時立刻抓一次
onActivated(() => {
  if (enabled.value) {
    void refresh();
    start();
  }
});
onDeactivated(stop);
onBeforeUnmount(stop);
</script>

<style scoped>
.gb-wall {
  max-width: var(--container-max);
  margin: 0 auto;
  padding: 0 var(--space-4) var(--space-12);
}
.gb-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-3);
}
.gb-title {
  font-size: var(--text-xl);
  font-weight: var(--weight-bold);
  color: var(--color-primary-text);
}
.gb-nick {
  margin-right: var(--space-2);
  color: var(--color-primary-text);
  font-weight: var(--weight-medium);
}
.gb-text {
  overflow-wrap: anywhere;
}

/* ---- 靜態清單 ---- */
.gb-static {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.gb-card {
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-primary-line);
  border-radius: var(--radius-lg);
  background-color: var(--color-gray-0);
  font-size: var(--text-sm);
  overflow-wrap: anywhere;
}

/* ---- 泡泡:只用 opacity 與小幅 translateY,慢慢淡入淡出 ---- */
.gb-bubbles {
  position: relative;
  height: 11.5rem;
  overflow: hidden;
}
.gb-bubble {
  position: absolute;
  margin-top: 0.75rem; /* 往上飄 0.5rem 時不被容器邊界裁掉 */
  max-width: min(15rem, 31%);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-primary-line);
  border-radius: var(--radius-lg);
  background-color: var(--color-primary-surface);
  box-shadow: var(--shadow-sm);
  font-size: var(--text-sm);
  line-height: 1.5;
  opacity: 0;
  animation: gb-float 16s linear infinite backwards;
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.slot-0 { left: 2%;  top: 0; }
.slot-1 { left: 35%; top: 0.75rem; }
.slot-2 { left: 68%; top: 0; }
.slot-3 { left: 18%; top: 5.75rem; }
.slot-4 { left: 52%; top: 5.5rem; }
@keyframes gb-float {
  0%   { opacity: 0; transform: translateY(0.5rem); }
  15%  { opacity: 1; }
  85%  { opacity: 1; }
  100% { opacity: 0; transform: translateY(-0.5rem); }
}
.gb-bubbles.is-paused .gb-bubble,
.gb-marquee.is-paused .gb-track {
  animation-play-state: paused;
}

/* ---- 跑馬燈:單向、等速、很慢 ---- */
.gb-marquee {
  overflow: hidden;
  border-block: 1px solid var(--color-primary-line);
  background-color: var(--color-gray-0);
  mask-image: linear-gradient(to right, transparent, #000 4%, #000 96%, transparent);
}
.gb-track {
  display: flex;
  width: max-content;
  padding: var(--space-3) 0;
  animation: gb-scroll linear infinite;
}
.gb-marquee:hover .gb-track,
.gb-marquee:focus-within .gb-track {
  animation-play-state: paused;
}
.gb-chip {
  flex: none;
  max-width: 24rem;
  margin-right: var(--space-8);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--text-base);
}
@keyframes gb-scroll {
  to { transform: translateX(-50%); }
}

@media (max-width: 639px) {
  .gb-bubbles {
    height: 10.25rem;
  }
  .gb-bubble {
    max-width: 78%;
    -webkit-line-clamp: 3;
  }
  .slot-0 { left: 2%;  top: 0; }
  .slot-1 { left: 20%; top: 4.75rem; }
}
</style>
