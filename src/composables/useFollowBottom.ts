import { nextTick, onActivated, onBeforeUnmount, onMounted, type Ref } from "vue";

/**
 * 回答進行中,訊息區要不要跟著往下捲。選課助理與 AI 助手共用。
 *
 * 判斷看的是使用者有沒有往上滑,不是「離底部多遠」:
 * - 用距離判斷(例如離底部 80px 內就捲)時,觸控板輕滑一下還在範圍內,會被立刻拉回底部。
 * - 新內容一次長很多時,用距離判斷會以為使用者走開了而不再跟。
 * 畫面自己也會往上移(答案開始出字時進度清單收合,內容變短),所以只有使用者正在操作捲動時的上移才算數。
 * 只捲訊息區本身,不用 scrollIntoView:它會連外層一起捲,外層是 overflow: hidden,使用者捲不回來。
 */

// 滾輪放開後瀏覽器的平滑捲動還會持續一小段,這段時間內的捲動仍算使用者的
export const INPUT_WINDOW_MS = 600;
// 使用者自己滑回離底部這麼近,就恢復跟隨
export const REJOIN_PX = 24;

export interface ScrollState {
  follow: boolean;
  byUser: boolean;
  top: number;
  lastTop: number;
  fromBottom: number;
}

/** 一次捲動事件之後,還要不要跟著底部。 */
export function nextFollow(s: ScrollState): boolean {
  if (s.byUser && s.top < s.lastTop && s.fromBottom > 1) return false;
  if (s.fromBottom < REJOIN_PX) return true;
  return s.follow;
}

export function useFollowBottom(scrollBox: Ref<HTMLElement | null>, intervalMs = 300) {
  let follow = true;
  let lastTop = 0;
  let lastInput = -Infinity;
  let pointerHeld = false; // 拖著捲軸的期間
  let timer: ReturnType<typeof setInterval> | undefined;
  let releasePointer: (() => void) | undefined;

  const noteUserInput = () => {
    lastInput = performance.now();
  };

  const holdPointer = () => {
    releasePointer?.();
    pointerHeld = true;
    noteUserInput();
    const release = () => {
      pointerHeld = false;
      noteUserInput();
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      releasePointer = undefined;
    };
    releasePointer = release;
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
  };

  const onScroll = () => {
    const el = scrollBox.value;
    if (!el) return;
    follow = nextFollow({
      follow,
      byUser: pointerHeld || performance.now() - lastInput < INPUT_WINDOW_MS,
      top: el.scrollTop,
      lastTop,
      fromBottom: el.scrollHeight - el.scrollTop - el.clientHeight,
    });
    lastTop = el.scrollTop;
  };

  const scrollToBottom = () => {
    const el = scrollBox.value;
    if (el) el.scrollTop = el.scrollHeight;
  };

  const start = () => {
    clearInterval(timer);
    timer = setInterval(() => {
      if (follow) scrollToBottom();
    }, intervalMs);
  };

  /** 送出新問題:剛送出的問題一定要看得到,然後開始跟隨。 */
  const followNew = () => {
    follow = true;
    nextTick(scrollToBottom);
    start();
  };

  /** 這一輪結束:停掉定時捲動,最後再捲一次,讓答案下方才出現的按鈕看得到。 */
  const stop = () => {
    clearInterval(timer);
    nextTick(() => {
      if (follow) scrollToBottom();
    });
  };

  /** 清空對話。 */
  const reset = () => {
    clearInterval(timer);
    follow = true;
    lastTop = 0;
  };

  /**
   * 訊息區重新顯示時呼叫:切到另一頁再回來(KeepAlive)或手機版從別的分頁切回對話(display: none),
   * 瀏覽器會把捲動位置歸零。正在跟隨就回到底部,否則回到原本看的地方。
   */
  const restore = () => {
    const el = scrollBox.value;
    if (!el) return;
    if (follow) scrollToBottom();
    else el.scrollTop = lastTop;
  };

  // PageUp、方向鍵、Home 的 keydown 不一定落在訊息區上:訊息區沒有焦點時,瀏覽器捲的是
  // 最後點過的捲動區,事件目標卻是 body。所以在 window 上聽。
  onMounted(() => window.addEventListener("keydown", noteUserInput));
  onActivated(restore);
  onBeforeUnmount(() => {
    clearInterval(timer);
    window.removeEventListener("keydown", noteUserInput);
    releasePointer?.();
  });

  return { onScroll, noteUserInput, holdPointer, followNew, stop, reset, restore };
}
