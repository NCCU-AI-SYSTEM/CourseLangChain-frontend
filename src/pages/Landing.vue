<template>
  <div class="h-full flex flex-col overflow-auto">
    <NavBar title="政大小幫手" :show-new-chat="false" />

    <main id="main" class="flex-1">
      <!-- 主視覺:接在導覽列下面的淺藍漸層,入口卡片往上疊在它的下緣 -->
      <section class="landing-hero" aria-labelledby="hero-title">
        <div class="max-w-container mx-auto px-4">
          <p class="hero-eyebrow">給政大學生的選課與校園小幫手</p>
          <h1 id="hero-title" class="hero-title">你想做什麼？</h1>
          <p class="hero-sub">選一個助理開始：排課表、查選課資訊，或問政大生活的大小事。</p>
        </div>
        <GuestbookWall />
      </section>

      <!-- 兩個入口是平行的選擇,所以兩張卡片同等份量;整張卡片都能點。
           卡片上方是該助理的展示圖(圖片與文字都在 src/config/landingEntries.ts) -->
      <div class="max-w-container mx-auto px-4 pb-16 entries">
        <ul class="grid grid-cols-1 md:grid-cols-2 gap-6">
          <li v-for="(e, i) in landingEntries" :key="e.link">
            <!-- 後端還沒上線的入口畫成不能點的卡片(div),上線後自動變回連結。
                 連結可能是另一個子網域(course.、docs.),所以用 SiteLink 而不是 router-link -->
            <component
              :is="isOpen(e) ? SiteLink : 'div'"
              v-bind="isOpen(e) ? { to: site.links[e.link] } : {}"
              class="entry-card"
              :class="{ 'is-disabled': !isOpen(e) }"
            >
              <div class="entry-media">
                <img
                  :src="e.image.src"
                  :alt="e.image.alt"
                  width="1600"
                  height="1000"
                  :loading="i === 0 ? 'eager' : 'lazy'"
                  decoding="async"
                  class="entry-img"
                />
              </div>
              <div class="entry-body">
                <div class="flex items-center gap-3">
                  <span class="ui-icon-chip" aria-hidden="true">
                    <Icon :icon="e.icon" class="h-5 w-5" />
                  </span>
                  <h2 class="text-xl font-bold grow">{{ e.title }}</h2>
                  <span v-if="badgeOf(e)" class="badge badge-primary">{{ badgeOf(e) }}</span>
                </div>
                <p class="text-gray-600">{{ e.desc }}</p>
                <span class="entry-cta">
                  {{ ctaOf(e) }}
                  <Icon v-if="isOpen(e)" icon="mingcute:arrow-right-line" class="h-5 w-5 entry-arrow" aria-hidden="true" />
                </span>
              </div>
            </component>
          </li>
        </ul>
      </div>
    </main>

    <GuestbookButton />

    <footer class="site-footer">
      <div class="max-w-container mx-auto px-4 py-6 flex flex-col sm:flex-row gap-2 sm:items-center sm:justify-between">
        <span class="footer-brand">政大小幫手</span>
        <span class="text-sm text-gray-600">課程與校園資訊僅供參考，請以學校公告為準。</span>
      </div>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { onActivated } from "vue";
import { Icon } from "@iconify/vue";
import NavBar from "../components/NavBar.vue";
import SiteLink from "../components/SiteLink.vue";
import GuestbookButton from "../components/guestbook/GuestbookButton.vue";
import GuestbookWall from "../components/guestbook/GuestbookWall.vue";
import { site } from "../site";
import { landingEntries } from "../config/landingEntries";
import type { LandingEntry } from "../config/landingEntries";
import { useAssistantAvailability } from "../composables/useAssistantAvailability";

const { state: assistantState, ensureChecked } = useAssistantAvailability();
// App.vue 用 KeepAlive:第一次顯示與之後每次回到首頁都會觸發 onActivated。
// 還沒確認上線就再問一次,服務部署好之後不必關掉分頁也能看到入口打開。
onActivated(() => {
  void ensureChecked();
});

const isOpen = (e: LandingEntry) => !e.requires || assistantState.value === "online";
const badgeOf = (e: LandingEntry) => (e.requires && assistantState.value === "offline" ? "即將推出" : e.badge);
const ctaOf = (e: LandingEntry) => {
  if (isOpen(e)) return e.cta;
  return assistantState.value === "checking" ? "確認服務中…" : "尚未開放";
};
</script>

<style scoped>
/* ---- 主視覺(class 不叫 .hero:daisyUI 有同名元件,會把內容置中) ----
   淺藍漸層 + 右上一團很淡的光暈,往下淡出到頁面底色(底部不能有色,不然會看到接縫);字用政大藍。 */
.landing-hero {
  position: relative; /* 留言彈幕層鋪在這裡 */
  padding: var(--space-12) 0 calc(var(--space-16) + var(--space-12));
  background:
    radial-gradient(
      60% 90% at 90% 0%,
      color-mix(in srgb, var(--color-primary-500) 16%, transparent),
      transparent 70%
    ),
    linear-gradient(to bottom, var(--color-primary-surface-strong), var(--color-gray-50));
  color: var(--color-primary-text);
}
.hero-eyebrow {
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
}
.hero-title {
  margin-top: var(--space-2);
  font-size: var(--text-3xl);
  font-weight: var(--weight-bold);
}
.hero-sub {
  max-width: var(--reading-max);
  margin-top: var(--space-3);
  color: var(--color-gray-600);
}
@media (min-width: 640px) {
  .landing-hero {
    padding-top: var(--space-16);
  }
  .hero-title {
    font-size: var(--text-4xl);
  }
}

/* ---- 入口卡片:往上疊在漸層下緣;上方展示圖,下方文字 ---- */
.entries {
  position: relative; /* hero 變成定位元素後,入口卡片要自己疊在它上面 */
  margin-top: calc(-1 * (var(--space-16) + var(--space-8)));
}
.entry-card {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
  border: 1px solid var(--color-primary-line);
  border-radius: var(--radius-lg);
  background-color: var(--color-gray-0);
  color: inherit;
  text-decoration: none;
  box-shadow: var(--shadow-md);
  transition:
    box-shadow var(--duration-base) var(--ease-out),
    transform var(--duration-base) var(--ease-out);
}
.entry-card:hover {
  box-shadow: var(--shadow-lg);
  transform: translateY(calc(-1 * var(--space-1)));
}
/* 展示圖包在一圈白邊裡,像一張放在卡片上的截圖 */
.entry-media {
  padding: var(--space-3) var(--space-3) 0;
}
.entry-img {
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 16 / 10;
  object-fit: cover;
  border: 1px solid var(--color-primary-line);
  border-radius: var(--radius-md);
  background-color: var(--color-primary-surface);
}
.entry-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-6);
}
.entry-cta {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  margin-top: auto;
  padding-top: var(--space-2);
  color: var(--color-primary-text);
  font-weight: var(--weight-medium);
}
.entry-arrow {
  transition: transform var(--duration-fast) var(--ease-out);
}
.entry-card:hover .entry-cta {
  text-decoration: underline;
  text-underline-offset: 2px;
}
.entry-card:hover .entry-arrow {
  transform: translateX(var(--space-1));
}
/* 還不能用的入口:不浮起、不加底線,文字退成灰色 */
.entry-card.is-disabled {
  cursor: default;
}
.entry-card.is-disabled:hover {
  box-shadow: var(--shadow-md);
  transform: none;
}
.entry-card.is-disabled .entry-img {
  opacity: 0.6;
}
.entry-card.is-disabled .entry-cta {
  color: var(--color-gray-600);
  text-decoration: none;
}

/* ---- 頁尾 ---- */
.site-footer {
  flex: none;
  border-top: 1px solid var(--color-primary-line);
  background-color: var(--color-primary-surface);
}
.footer-brand {
  color: var(--color-primary-text);
  font-weight: var(--weight-bold);
}
</style>
