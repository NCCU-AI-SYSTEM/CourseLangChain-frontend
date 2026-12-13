<template>
  <section>
    <div class="detail-head">
      <button type="button" class="btn btn-sm" @click="emit('back')">← 回列表</button>
      <span class="font-bold">{{ ASSISTANT_LABEL[row.assistant] }}</span>
      <span class="text-sm opacity-70">{{ fmtTime(row.started) }} · {{ row.turns }} 輪 · session {{ row.session }}</span>
    </div>
    <p v-if="error" class="text-error text-sm">{{ error }}</p>
    <p v-if="loading" class="text-sm opacity-70">讀取中…</p>

    <article v-for="(t, i) in turns" :key="i" class="turn">
      <div class="turn-meta text-xs opacity-70">
        第 {{ i + 1 }} 輪 · {{ fmtTime(t.ts) }} · 耗時 {{ fmtSec(t.total_ms) }}
        <template v-if="t.queue_wait_sec"> · 排隊 {{ t.queue_wait_sec }} 秒（最多前面 {{ t.queue_max_ahead ?? 0 }} 人）</template>
        <template v-if="t.live != null"> · {{ t.live ? "查官網" : "資料庫" }}</template>
        <template v-if="t.request_id"> · request {{ t.request_id }}</template>
      </div>
      <div class="bubble question">{{ t.question }}</div>

      <ul v-if="t.progress?.length" class="turn-progress text-sm">
        <li v-for="(p, j) in t.progress" :key="j">{{ p }}</li>
      </ul>

      <div v-for="(s, j) in t.search ?? []" :key="'s' + j" class="funnel text-sm">
        <div v-if="s.conditions.length">條件：<span v-for="(c, k) in s.conditions" :key="k" class="badge badge-sm mr-1">{{ c.label }}／{{ c.text }}</span></div>
        <div v-if="s.funnel.length">篩選：<template v-for="(f, k) in s.funnel" :key="k"><span v-if="k"> → </span>{{ f.text }} {{ f.left }}</template></div>
        <div v-if="s.relaxed.length">放寬：<template v-for="(r, k) in s.relaxed" :key="k"><span v-if="k">、</span>{{ r.label }} {{ r.left }}</template></div>
        <div v-if="s.rank">排序：{{ s.rank }}<template v-if="s.shown != null">（列出 {{ s.shown }} 門）</template></div>
      </div>

      <div v-if="t.courses?.length" class="overflow-x-auto">
        <table class="table table-xs">
          <thead><tr><th>課號</th><th>課名</th><th>老師</th><th>時間</th><th>學分</th></tr></thead>
          <tbody>
            <tr v-for="c in t.courses" :key="c.course_id">
              <td>{{ c.course_id }}</td><td>{{ c.name }}</td><td>{{ c.teacher }}</td><td>{{ c.time }}</td><td>{{ c.credits }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-if="t.plans?.length" class="text-sm">
        排課方案：
        <div v-for="(p, j) in t.plans" :key="'p' + j">方案 {{ j + 1 }}：{{ (p.course_ids ?? []).join("、") }}</div>
      </div>

      <div class="bubble answer">
        <span v-if="t.personal" class="badge badge-sm badge-warning mb-1">含個人資料（{{ (t.personal_flags ?? []).map((f) => FLAG_LABEL[f] ?? f).join("、") }}）</span>
        <p v-if="t.error" class="text-error text-sm">錯誤碼：{{ t.error }}</p>
        <VueMarkdown v-if="t.answer" :source="t.answer" :options="markdownOptions" :plugins="markdownPlugins" class="answer-markdown" />
        <p v-else class="text-sm opacity-70">（沒有答案{{ t.completed === false ? "，使用者可能中途離開" : "" }}）</p>
        <p v-if="t.validation" class="text-xs opacity-70">驗證：{{ t.validation.message }}</p>
      </div>

      <ul v-if="t.sources?.length" class="text-xs sources">
        <li v-for="(s, j) in t.sources" :key="j">
          <a v-if="safeUrl(s.url)" :href="s.url" target="_blank" rel="noopener noreferrer nofollow">{{ s.title || s.url }}</a>
          <span v-else>{{ s.title }}</span>
          <span class="opacity-60"> {{ s.host }}</span>
        </li>
      </ul>
    </article>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue";
import VueMarkdown from "vue-markdown-render";
import type MarkdownIt from "markdown-it";
import { adminFetch, AdminError, ASSISTANT_LABEL, fmtSec, fmtTime, type SessionRow, type Turn } from "./adminApi";

const props = defineProps<{ row: SessionRow }>();
const emit = defineEmits<{ (e: "back"): void; (e: "auth", message: string): void }>();

// 紀錄的內容來自訪客與模型,一律當不可信:不收原始 HTML、不載入圖片、連結只開 http(s)
const markdownOptions = { html: false, linkify: false };
const FLAG_LABEL: Record<string, string> = { transcript: "成績單", moodle: "Moodle", client: "前端標記" };
const safeUrl = (u: string) => /^https?:\/\//i.test(u);
const markdownPlugins = [
  (md: MarkdownIt) => {
    md.disable("image");
    const validate = md.validateLink.bind(md);
    md.validateLink = (url: string) => validate(url) && /^(https?:\/\/|#|\/(?![\/\\]))/i.test(url.trim());
    const render = md.renderer.rules.link_open ?? ((tokens, idx, opts, _env, self) => self.renderToken(tokens, idx, opts));
    md.renderer.rules.link_open = (tokens, idx, opts, env, self) => {
      tokens[idx].attrSet("target", "_blank");
      tokens[idx].attrSet("rel", "noopener noreferrer nofollow");
      return render(tokens, idx, opts, env, self);
    };
  },
];

const turns = ref<Turn[]>([]);
const loading = ref(false);
const error = ref("");

onMounted(async () => {
  loading.value = true;
  try {
    const q = new URLSearchParams({ date: props.row.day });
    const body = await adminFetch<{ turns: Turn[] }>(`/api/admin/sessions/${encodeURIComponent(props.row.assistant)}/${encodeURIComponent(props.row.session)}?${q}`);
    turns.value = body.turns;
  } catch (e) {
    if (e instanceof AdminError && e.status === 403) emit("auth", e.message);
    else error.value = e instanceof Error ? e.message : "讀取失敗。";
  } finally {
    loading.value = false;
  }
});
</script>

<style scoped>
.detail-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
  margin-bottom: 1rem;
}
.turn {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.75rem 0;
  border-bottom: 1px solid var(--color-base-300, #ddd);
}
.bubble {
  padding: 0.5rem 0.75rem;
  border-radius: 0.75rem;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.bubble.question {
  align-self: flex-end;
  max-width: 80%;
  background: var(--color-primary, #335);
  color: var(--color-primary-content, #fff);
}
.bubble.answer {
  white-space: normal;
  background: var(--color-base-200, #f3f3f3);
}
.turn-progress {
  padding-left: 1.25rem;
  list-style: disc;
  opacity: 0.8;
}
.funnel {
  padding: 0.5rem;
  border-left: 3px solid var(--color-base-300, #ccc);
}
.sources {
  padding-left: 1.25rem;
  list-style: disc;
}
</style>
