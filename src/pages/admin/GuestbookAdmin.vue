<template>
  <section>
    <div class="flex items-center gap-2 mb-3">
      <button type="button" class="btn btn-sm" :disabled="loading" @click="load">重新整理</button>
      <span class="text-sm opacity-70">{{ items.length }} 則留言</span>
    </div>
    <p v-if="error" class="text-error text-sm">{{ error }}</p>
    <table class="table table-sm">
      <thead><tr><th>時間</th><th>暱稱</th><th>內容</th><th>狀態</th><th></th></tr></thead>
      <tbody>
        <tr v-for="m in items" :key="m.id" :class="{ 'opacity-50': m.hidden }">
          <td class="whitespace-nowrap">{{ fmtTime(m.ts) }}</td>
          <td>{{ m.nick }}</td>
          <td class="message">{{ m.text }}</td>
          <td class="whitespace-nowrap">{{ m.hidden ? "已隱藏" : "顯示中" }}</td>
          <td>
            <button type="button" class="btn btn-xs" :disabled="busy === m.id" @click="toggle(m)">
              {{ m.hidden ? "取消隱藏" : "隱藏" }}
            </button>
          </td>
        </tr>
        <tr v-if="!loading && items.length === 0"><td colspan="5" class="opacity-70">沒有留言。</td></tr>
      </tbody>
    </table>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue";
import { adminFetch, AdminError, fmtTime, type GuestbookItem } from "./adminApi";

const emit = defineEmits<{ (e: "auth", message: string): void }>();
const items = ref<GuestbookItem[]>([]);
const loading = ref(false);
const busy = ref<GuestbookItem["id"] | null>(null);
const error = ref("");

function fail(e: unknown) {
  if (e instanceof AdminError && (e.status === 403 || e.status === 429)) emit("auth", e.message);
  else if (e instanceof AdminError && e.status === 404) error.value = "留言板沒有開，或找不到這則留言。";
  else error.value = e instanceof Error ? e.message : "讀取失敗。";
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    items.value = (await adminFetch<{ items: GuestbookItem[] }>("/api/guestbook/admin?limit=200")).items;
  } catch (e) {
    fail(e);
  } finally {
    loading.value = false;
  }
}

async function toggle(m: GuestbookItem) {
  busy.value = m.id;
  try {
    const action = m.hidden ? "unhide" : "hide";
    const r = await adminFetch<{ id: GuestbookItem["id"]; hidden: boolean }>(
      `/api/guestbook/${encodeURIComponent(String(m.id))}/${action}`,
      { method: "POST" },
    );
    items.value = items.value.map((x) => (x.id === m.id ? { ...x, hidden: r.hidden } : x));
  } catch (e) {
    fail(e);
  } finally {
    busy.value = null;
  }
}

onMounted(load);
</script>

<style scoped>
.message {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
