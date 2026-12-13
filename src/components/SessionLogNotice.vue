<template>
  <p v-if="enabled" class="session-log-notice">{{ SESSION_LOG_NOTICE }}</p>
</template>

<script setup lang="ts">
import { SESSION_LOG_NOTICE, useSessionLogNotice } from "../composables/sessionLog";

const enabled = useSessionLogNotice();
</script>

<style scoped>
.session-log-notice {
  padding-top: var(--space-1);
  font-size: var(--text-xs);
  color: var(--color-gray-600);
  text-align: center;
}
</style>
