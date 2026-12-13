<template>
  <section>
    <div class="filters">
      <select v-model="assistant" class="select select-bordered select-sm" aria-label="助手別">
        <option value="">全部助手</option>
        <option value="course">選課助理</option>
        <option value="game">AI 助手</option>
      </select>
      <select v-model="day" class="select select-bordered select-sm" aria-label="日期">
        <option value="">全部日期</option>
        <option v-for="d in days" :key="d" :value="d">{{ d }}</option>
      </select>
      <button type="button" class="btn btn-sm" :disabled="loading" @click="load">重新整理</button>
      <span class="text-sm opacity-70">{{ items.length }} 個 session<template v-if="enabled === false">（紀錄目前關閉）</template></span>
    </div>
    <p v-if="error" class="text-error text-sm">{{ error }}</p>
    <div class="overflow-x-auto">
      <table class="table table-sm">
        <thead>
          <tr><th>時間</th><th>助手</th><th>輪數</th><th>第一個問題</th><th>總耗時</th></tr>
        </thead>
        <tbody>
          <tr v-for="r in items" :key="r.assistant + r.session" class="hover cursor-pointer" @click="emit('open', r)">
            <td class="whitespace-nowrap">{{ fmtTime(r.started) }}</td>
            <td class="whitespace-nowrap">{{ ASSISTANT_LABEL[r.assistant] }}</td>
            <td>{{ r.turns }}</td>
            <td>
              {{ r.first_question }}
              <span v-if="r.personal" class="badge badge-sm badge-warning">含個人資料</span>
            </td>
            <td class="whitespace-nowrap">{{ fmtSec(r.total_ms) }}</td>
          </tr>
          <tr v-if="!loading && items.length === 0"><td colspan="5" class="opacity-70">沒有紀錄。</td></tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { adminFetch, AdminError, ASSISTANT_LABEL, fmtSec, fmtTime, type SessionRow } from "./adminApi";

const emit = defineEmits<{ (e: "open", row: SessionRow): void; (e: "auth", message: string): void }>();
const assistant = ref("");
const day = ref("");
const days = ref<string[]>([]);
const items = ref<SessionRow[]>([]);
const enabled = ref<boolean | null>(null);
const loading = ref(false);
const error = ref("");

async function load() {
  loading.value = true;
  error.value = "";
  const q = new URLSearchParams();
  if (assistant.value) q.set("assistant", assistant.value);
  if (day.value) q.set("date", day.value);
  try {
    const body = await adminFetch<{ items: SessionRow[]; days: string[]; enabled: boolean }>(`/api/admin/sessions?${q}`);
    items.value = body.items;
    days.value = body.days;
    enabled.value = body.enabled;
  } catch (e) {
    if (e instanceof AdminError && (e.status === 403 || e.status === 429)) emit("auth", e.message);
    else error.value = e instanceof Error ? e.message : "讀取失敗。";
  } finally {
    loading.value = false;
  }
}

watch([assistant, day], load);
onMounted(load);
</script>

<style scoped>
.filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.75rem;
}
</style>
