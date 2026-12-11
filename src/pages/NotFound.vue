<template>
  <div class="h-full flex flex-col">
    <NavBar title="政大小幫手" :show-new-chat="false" />
    <main id="main" class="grow flex items-center justify-center p-6">
      <div class="flex flex-col items-center gap-4 text-center max-w-reading">
        <span class="ui-icon-chip not-found-icon" aria-hidden="true">
          <Icon icon="mingcute:compass-line" class="h-8 w-8" />
        </span>
        <h1 class="text-3xl font-bold">找不到這個頁面</h1>
        <p class="text-gray-600">網址可能打錯了，或這個頁面已經不在了。</p>
        <SiteLink :to="site.links.home" class="btn btn-primary mt-2">回首頁</SiteLink>
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
import { Icon } from "@iconify/vue";
import NavBar from "../components/NavBar.vue";
import SiteLink from "../components/SiteLink.vue";
import { site } from "../site";
</script>

<style scoped>
.not-found-icon {
  width: var(--space-16);
  height: var(--space-16);
  border-radius: var(--radius-full);
}
</style>
