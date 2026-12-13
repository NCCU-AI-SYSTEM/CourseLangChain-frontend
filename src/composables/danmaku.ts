import type { GuestbookItem } from "./useGuestbook";

/**
 * 彈幕排程的純邏輯(留言板,展後隨 components/guestbook/ 一起移除)。
 * 所有彈幕同一個速度,所以只要「前一則的尾端離開右緣、再空出一段間距」之後才放下一則,同一軌就不會重疊。
 */

/** 每則橫越畫面約 14–20 秒:畫面越寬越慢,速度(px/秒)在同一個畫面寬度下固定 */
export function crossSeconds(layerW: number): number {
  return Math.min(20, Math.max(14, layerW / 70));
}
export function speedFor(layerW: number): number {
  return layerW / crossSeconds(layerW);
}
/** 從右緣外飛到完全離開左緣的秒數 */
export function flightSeconds(layerW: number, itemW: number): number {
  return (layerW + itemW) / speedFor(layerW);
}
/** 尾端離開右緣、再空出 gap 之後,同一軌才能放下一則(毫秒) */
export function trackBusyMs(layerW: number, itemW: number, gap: number): number {
  return ((itemW + gap) / speedFor(layerW)) * 1000;
}
/** 已經空出來的軌道編號;全滿回空陣列(那就等,不硬塞) */
export function freeTracks(freeAt: number[], now: number): number[] {
  return freeAt.flatMap((t, i) => (t <= now ? [i] : []));
}

/**
 * 待播佇列:新留言優先(最新的最先),播完一輪就循環重播最近的留言,沒有新留言時也不會空白。
 * 不改傳進來的陣列。
 */
export class DanmakuQueue {
  private fresh: GuestbookItem[] = [];
  private seen = new Set<string>();
  private all: GuestbookItem[] = [];
  private cursor = 0;

  /** items 是後端給的最新 50 則(新到舊)。沒看過的排到待播最前面;第一次全部都算新的。 */
  update(items: GuestbookItem[]): void {
    const added = items.filter((m) => !this.seen.has(m.id));
    for (const m of added) this.seen.add(m.id);
    this.fresh = [...added, ...this.fresh].slice(0, 50);
    this.all = items;
    if (this.cursor >= items.length) this.cursor = 0;
  }
  get hasFresh(): boolean {
    return this.fresh.length > 0;
  }
  /** 下一則要播的;沒有任何留言回 null */
  next(): GuestbookItem | null {
    const f = this.fresh[0];
    if (f) {
      this.fresh = this.fresh.slice(1);
      return f;
    }
    if (!this.all.length) return null;
    const m = this.all[this.cursor % this.all.length];
    this.cursor = (this.cursor + 1) % this.all.length;
    return m;
  }
}
