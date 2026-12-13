<template>
  <template v-if="enabled">
    <button type="button" class="gb-fab btn btn-primary" aria-label="留言給我們" @click="open = true">
      <Icon icon="mingcute:message-3-line" class="h-5 w-5" aria-hidden="true" />
      <span>留言<span class="gb-long">給我們</span></span>
    </button>
    <GuestbookDialog :open="open" @close="open = false" />
  </template>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue";
import { Icon } from "@iconify/vue";
import GuestbookDialog from "./GuestbookDialog.vue";
import { useGuestbook } from "../../composables/useGuestbook";

const { enabled, ensureProbed } = useGuestbook();
const open = ref(false);
onMounted(() => void ensureProbed());
</script>

<style scoped>
/* 右下浮動;只放在首頁,不會壓到任何聊天輸入框 */
.gb-fab {
  position: fixed;
  right: var(--space-4);
  bottom: calc(var(--space-4) + env(safe-area-inset-bottom));
  z-index: 40;
  box-shadow: var(--shadow-lg);
}
/* 手機:縮小成圖示加兩個字,不蓋住入口卡片右下角 */
@media (max-width: 639px) {
  .gb-fab {
    min-height: 2.25rem;
    height: 2.25rem;
    padding: 0 var(--space-3);
    font-size: var(--text-sm);
  }
  .gb-long {
    display: none;
  }
}
</style>
