<template>
  <template v-if="enabled">
    <button type="button" class="gb-fab btn btn-primary" @click="open = true">
      <Icon icon="mingcute:message-3-line" class="h-5 w-5" aria-hidden="true" />
      留言給我們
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
</style>
