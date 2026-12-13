<template>
  <AppModal :open="open" title="留言給我們" size="sm" @close="emit('close')">
    <div v-if="done" class="gb-done" role="status">
      <p class="gb-done-title">謝謝！你的留言會出現在首頁。</p>
      <button ref="closeBtn" type="button" class="btn btn-primary" @click="emit('close')">關閉</button>
    </div>

    <form v-else class="gb-form" @submit.prevent="submit">
      <label class="gb-field">
        <span class="gb-label">暱稱（選填，最多 {{ NICK_MAX }} 字）</span>
        <input v-model="nick" type="text" class="input input-bordered" autocomplete="off" placeholder="例如：路過的同學" />
      </label>

      <label class="gb-field">
        <span class="gb-label">留言</span>
        <textarea
          v-model="text"
          class="textarea textarea-bordered gb-textarea"
          rows="3"
          required
          aria-describedby="gb-count"
          placeholder="想對我們說的話（最多 60 字）"
        ></textarea>
      </label>
      <p id="gb-count" class="gb-count" :class="{ 'is-full': count >= TEXT_MAX }">已輸入 {{ count }} / {{ TEXT_MAX }} 字</p>

      <p v-if="error" class="gb-error" role="alert">{{ error }}</p>

      <div class="gb-actions">
        <button type="button" class="btn btn-ghost" @click="emit('close')">取消</button>
        <button type="submit" class="btn btn-primary" :disabled="sending || !text.trim()">
          <span v-if="sending" class="loading loading-spinner loading-sm" aria-hidden="true"></span>
          送出
        </button>
      </div>
    </form>
  </AppModal>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import AppModal from "../AppModal.vue";
import { useSession } from "../../composables/useSession";
import {
  NICK_MAX,
  TEXT_MAX,
  charCount,
  clampNick,
  clampText,
  submitComment,
  useGuestbook,
} from "../../composables/useGuestbook";

const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ (e: "close"): void }>();

const { sessionId } = useSession("assistant");
const { refresh } = useGuestbook();

const nick = ref("");
const text = ref("");
const error = ref("");
const sending = ref(false);
const done = ref(false);
const closeBtn = ref<HTMLButtonElement | null>(null);
const count = computed(() => charCount(text.value));

// 輸入時就裁到上限(以字元計,不切開表情符號)
watch(nick, (v) => {
  const c = Array.from(v).slice(0, NICK_MAX).join("");
  if (c !== v) nick.value = c;
});
watch(text, (v) => {
  const c = clampText(v);
  if (c !== v) text.value = c;
});

// 每次重新打開都是空白表單
watch(
  () => props.open,
  (o) => {
    if (!o) return;
    done.value = false;
    error.value = "";
    nick.value = "";
    text.value = "";
  }
);

async function submit() {
  if (sending.value) return;
  sending.value = true;
  error.value = "";
  const r = await submitComment(clampNick(nick.value), text.value, sessionId.value);
  sending.value = false;
  if (r.kind === "ok") {
    done.value = true;
    void refresh(true);
    // 送出鈕隨表單消失,焦點要接到成功畫面的關閉鈕,不然鍵盤與讀屏使用者會掉出對話框
    await nextTick();
    closeBtn.value?.focus();
  } else if (r.kind === "disabled") {
    error.value = "留言板已經關閉。";
  } else {
    error.value = r.message;
  }
}
</script>

<style scoped>
.gb-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.gb-field {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
.gb-label {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  font-size: var(--text-sm);
  color: var(--color-gray-600);
}
.gb-count {
  margin-top: calc(-1 * var(--space-2));
  text-align: right;
  font-size: var(--text-sm);
  color: var(--color-gray-600);
}
.gb-count.is-full {
  color: var(--color-warning);
}
.gb-textarea {
  resize: vertical;
  min-height: 5.5rem;
}
.gb-error {
  color: var(--color-danger);
  font-size: var(--text-sm);
}
.gb-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
}
.gb-done {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-4);
}
.gb-done-title {
  font-size: var(--text-lg);
  font-weight: var(--weight-medium);
}
</style>
