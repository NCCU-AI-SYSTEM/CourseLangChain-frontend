<template>
  <main class="admin">
    <header class="admin-head">
      <h1 class="text-xl font-bold">後台</h1>
      <nav v-if="authed" class="tabs tabs-boxed">
        <button type="button" class="tab" :class="{ 'tab-active': tab === 'sessions' }" @click="tab = 'sessions'">對話紀錄</button>
        <button type="button" class="tab" :class="{ 'tab-active': tab === 'guestbook' }" @click="tab = 'guestbook'">留言管理</button>
      </nav>
      <button v-if="authed" type="button" class="btn btn-sm" @click="logout">登出</button>
    </header>

    <form v-if="!authed" class="login" @submit.prevent="login">
      <label for="admin-token" class="text-sm">ADMIN_TOKEN</label>
      <input id="admin-token" v-model="tokenInput" type="password" class="input input-bordered" autocomplete="off" />
      <button type="submit" class="btn btn-primary" :disabled="!tokenInput.trim()">進入</button>
      <p v-if="error" class="text-error text-sm">{{ error }}</p>
    </form>

    <template v-else>
      <SessionDetail v-if="tab === 'sessions' && selected" :row="selected" @back="selected = null" @auth="onAuthError" />
      <SessionList v-else-if="tab === 'sessions'" @open="selected = $event" @auth="onAuthError" />
      <GuestbookAdmin v-else @auth="onAuthError" />
    </template>
  </main>
</template>

<script setup lang="ts">
import { ref } from "vue";
import SessionList from "./SessionList.vue";
import SessionDetail from "./SessionDetail.vue";
import GuestbookAdmin from "./GuestbookAdmin.vue";
import { adminFetch, AdminError, clearToken, getToken, setToken, type SessionRow } from "./adminApi";

const tab = ref<"sessions" | "guestbook">("sessions");
const authed = ref(!!getToken());
const tokenInput = ref("");
const error = ref("");
const selected = ref<SessionRow | null>(null);

async function login() {
  error.value = "";
  setToken(tokenInput.value.trim());
  try {
    await adminFetch("/api/admin/sessions?date=1970-01-01");
    authed.value = true;
    tokenInput.value = "";
  } catch (e) {
    clearToken();
    error.value = e instanceof AdminError ? e.message : "連不上後端。";
  }
}

function logout() {
  clearToken();
  authed.value = false;
  selected.value = null;
}

function onAuthError(message: string) {
  logout();
  error.value = message;
}
</script>

<style scoped>
.admin {
  max-width: 72rem;
  margin: 0 auto;
  padding: var(--space-4, 1rem);
}
.admin-head {
  display: flex;
  align-items: center;
  gap: 1rem;
  margin-bottom: 1rem;
}
.admin-head nav {
  flex: 1;
}
.login {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  max-width: 24rem;
}
</style>
