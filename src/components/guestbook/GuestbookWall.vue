<template>
  <!--
    彈幕帶:hero 開頭的一條專用區塊(軌道數 × 軌高),在 eyebrow 與標題的上方,彈幕不會進到文字的範圍。
    pointer-events 全關,點不到它;只有右上角的暫停鈕接收點擊。
  -->
  <div v-if="enabled && items.length" ref="layer" class="gb-layer" :class="{ 'is-static': reduced }" :style="{ '--w': `${width}px`, '--dm-size': `${fontPx}px`, '--lane-h': `${laneH}px`, '--lanes': trackCount }">
    <!-- prefers-reduced-motion:不產生任何會動的節點,改成靜態清單 -->
    <ul v-if="reduced" class="gb-static" aria-label="大家的留言">
      <li v-for="m in items.slice(0, 10)" :key="m.id" class="gb-card">
        <span class="gb-nick">{{ displayNick(m.nick) }}</span>
        <span>{{ m.text }}</span>
      </li>
    </ul>

    <template v-else>
      <!-- 螢幕閱讀器讀這份清單;飄動的彈幕只是視覺 -->
      <ul class="sr-only" aria-label="大家的留言">
        <li v-for="m in items.slice(0, 10)" :key="m.id">{{ displayNick(m.nick) }}：{{ m.text }}</li>
      </ul>

      <div class="gb-field" :class="{ 'is-paused': paused }" aria-hidden="true">
        <span
          v-for="f in active"
          :key="f.key"
          class="gb-dm"
          :style="{ top: `calc(${f.track} * var(--lane-h))`, animationDuration: `${f.dur}s` }"
          @animationend="remove(f.key)"
        >
          <span class="gb-nick">{{ f.nick }}</span>{{ f.text }}
        </span>
      </div>

      <button type="button" class="gb-pause btn btn-ghost btn-xs" :class="{ 'btn-active': paused }" :aria-pressed="paused" @click="paused = !paused">
        暫停動畫
      </button>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from "vue";
import { useElementSize, useMediaQuery } from "@vueuse/core";
import { DanmakuQueue, flightSeconds, freeTracks, trackBusyMs } from "../../composables/danmaku";
import { displayNick, nextDelay, useGuestbook } from "../../composables/useGuestbook";

const { enabled, items, ensureProbed, refresh } = useGuestbook();

const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
const narrow = useMediaQuery("(max-width: 639px)");
const paused = ref(false);

const layer = ref<HTMLElement | null>(null);
const { width } = useElementSize(layer);

// 桌面 5 軌、最多同時 8 則、16px;手機 3 軌、4 則、13px
const trackCount = computed(() => (narrow.value ? 3 : 5));
const maxActive = computed(() => (narrow.value ? 4 : 8));
const fontPx = computed(() => (narrow.value ? 13 : 16));
const laneH = computed(() => (narrow.value ? 26 : 28));

const GAP_PX = 48; // 同一軌前後兩則的最小間距
const FRESH_GAP_MS = 1200; // 有新留言時的出場間隔
const REPLAY_GAP_MS = 3200; // 重播舊留言時稍慢
const TICK_MS = 500;

type Flying = { key: number; track: number; nick: string; text: string; dur: number };
const active = ref<Flying[]>([]);
const queue = new DanmakuQueue();
watch(items, (v) => queue.update(v), { immediate: true });

let freeAt: number[] = []; // 每軌「尾端離開右緣再空出間距」的時間點
let lastSpawn = 0;
let nextKey = 1;

// 用 canvas 量字寬,不必先把節點放進頁面再讀 layout
let ctx: CanvasRenderingContext2D | null | undefined;
function textWidth(nick: string, text: string): number {
  if (ctx === undefined) ctx = document.createElement("canvas").getContext("2d");
  const size = fontPx.value;
  if (!ctx) return (nick.length + text.length + 1) * size;
  const family = getComputedStyle(document.body).fontFamily;
  ctx.font = `500 ${size}px ${family}`;
  const n = ctx.measureText(nick).width;
  ctx.font = `400 ${size}px ${family}`;
  return n + 8 + ctx.measureText(text).width + 6; // 暱稱右邊的空隙與文字陰影
}

function remove(key: number) {
  active.value = active.value.filter((f) => f.key !== key);
}

function tick() {
  const w = width.value;
  if (paused.value || document.hidden || reduced.value || !isActive || !w) return;
  if (active.value.length >= maxActive.value) return;
  const now = performance.now();
  if (now - lastSpawn < (queue.hasFresh ? FRESH_GAP_MS : REPLAY_GAP_MS)) return;
  if (freeAt.length !== trackCount.value) freeAt = Array.from({ length: trackCount.value }, (_, i) => freeAt[i] ?? 0);
  const free = freeTracks(freeAt, now);
  if (!free.length) return; // 軌道全滿就等,不硬塞
  const m = queue.next();
  if (!m) return;
  const nick = displayNick(m.nick);
  const itemW = textWidth(nick, m.text);
  const track = free[Math.floor(Math.random() * free.length)];
  freeAt[track] = now + trackBusyMs(w, itemW, GAP_PX);
  lastSpawn = now;
  active.value = [...active.value, { key: nextKey++, track, nick, text: m.text, dur: flightSeconds(w, itemW) }];
}

// 暫停期間彈幕停在原地,恢復時把各軌的時間點往後推同樣的時間
let pausedAt = 0;
watch(paused, (p) => {
  const now = performance.now();
  if (p) {
    pausedAt = now;
  } else if (pausedAt) {
    const d = now - pausedAt;
    freeAt = freeAt.map((t) => t + d);
    lastSpawn += d;
    pausedAt = 0;
  }
});

// ---- 排程與輪詢 ----
// isActive:App.vue 用 KeepAlive,離開首頁後元件還活著,不能繼續排彈幕或輪詢
let isActive = true;
let tickTimer: ReturnType<typeof setInterval> | null = null;
let pollTimer: ReturnType<typeof setTimeout> | null = null;

function schedulePoll() {
  pollTimer = setTimeout(async () => {
    pollTimer = null;
    if (!isActive || !enabled.value) return;
    if (!document.hidden) await refresh();
    if (isActive && enabled.value && !pollTimer) schedulePoll();
  }, nextDelay());
}
function onVisible() {
  if (isActive && enabled.value && !document.hidden) void refresh();
}
function start() {
  if (!isActive || !enabled.value) return;
  if (!tickTimer) tickTimer = setInterval(tick, TICK_MS);
  if (!pollTimer) {
    document.addEventListener("visibilitychange", onVisible);
    schedulePoll();
  }
}
function stop() {
  if (tickTimer) clearInterval(tickTimer);
  if (pollTimer) clearTimeout(pollTimer);
  tickTimer = pollTimer = null;
  document.removeEventListener("visibilitychange", onVisible);
  active.value = [];
  freeAt = [];
}

onMounted(async () => {
  await ensureProbed();
  start(); // 探測結果是關閉、或探測期間已離開首頁,start() 都不會開始
});
onActivated(() => {
  isActive = true;
  if (enabled.value) {
    void refresh();
    start();
  }
});
onDeactivated(() => {
  isActive = false;
  stop();
});
onBeforeUnmount(() => {
  isActive = false;
  stop();
});
</script>

<style scoped>
/* 帶狀區:高度 = 軌數 × 軌高。往上吃掉 hero 的上方 padding(Landing.vue 是 space-12,sm 以上 space-16),
   整體只多出「軌道高度 − 原本的 padding」,版面不會被撐太高 */
.gb-layer {
  position: relative;
  height: calc(var(--lanes) * var(--lane-h));
  margin-top: calc(var(--space-2) - var(--space-12));
  margin-bottom: var(--space-3);
  overflow: hidden;
  pointer-events: none;
}
@media (min-width: 640px) {
  .gb-layer {
    margin-top: calc(var(--space-2) - var(--space-16));
  }
}
.gb-nick {
  margin-right: var(--space-2);
  color: var(--color-primary-text);
  font-weight: var(--weight-medium);
}

/* ---- 彈幕:只動 transform,同一速度從右緣外飛到左緣外 ---- */
.gb-field {
  position: absolute;
  inset: 0;
}
.gb-dm {
  position: absolute;
  left: 100%;
  white-space: nowrap;
  font-size: var(--dm-size);
  line-height: 1.6;
  color: var(--color-gray-900);
  /* 多層底色光暈當描邊:淺色主題是白邊、深色主題是深色邊(gray-0 跟著主題換),兩種都看得清楚 */
  text-shadow:
    0 0 2px var(--color-gray-0),
    0 0 4px var(--color-gray-0),
    1px 1px 2px var(--color-gray-0),
    -1px -1px 2px var(--color-gray-0);
  will-change: transform;
  animation: gb-fly linear forwards;
}
@keyframes gb-fly {
  from {
    transform: translate3d(0, 0, 0);
  }
  to {
    transform: translate3d(calc(-1 * var(--w) - 100%), 0, 0);
  }
}
.gb-field.is-paused .gb-dm {
  animation-play-state: paused;
}

/* 小按鈕放右上角;這是彈幕層裡唯一接收點擊的東西 */
.gb-pause {
  position: absolute;
  top: var(--space-1);
  right: var(--space-2);
  z-index: 1;
  pointer-events: auto;
  color: var(--color-gray-600);
  background-color: color-mix(in srgb, var(--color-gray-0) 75%, transparent);
}

/* ---- 靜態清單(動畫關閉時):同一個位置,不吃 padding、高度由內容決定 ---- */
.gb-layer.is-static {
  height: auto;
  max-width: var(--container-max);
  margin: 0 auto var(--space-4);
  padding: 0 var(--space-4);
  overflow: visible;
  pointer-events: auto;
}
.gb-static {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.gb-card {
  padding: var(--space-1) var(--space-3);
  border: 1px solid var(--color-primary-line);
  border-radius: var(--radius-lg);
  background-color: var(--color-gray-0);
  color: var(--color-gray-900);
  font-size: var(--text-sm);
  overflow-wrap: anywhere;
}
</style>
