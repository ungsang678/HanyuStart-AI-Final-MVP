<script setup>
import { RefreshCw } from 'lucide-vue-next'

defineProps({ isRefreshing: Boolean })
const emit = defineEmits(['refresh'])
</script>

<template>
  <header class="panda-page-header">
    <div class="panda-page-header__brand">
      <img src="/assets/icons/ai/ai-tutor-watercolor.png" alt="" aria-hidden="true">
      <div>
        <p>Hanyu Panda</p>
        <h1>Tra cứu và giải thích tiếng Trung</h1>
      </div>
    </div>
    <div class="panda-page-header__actions">
      <slot name="health" />
      <button class="panda-page-header__refresh" type="button" :disabled="isRefreshing" @click="emit('refresh')">
        <RefreshCw :size="17" :class="{ 'panda-page-header__spin': isRefreshing }" aria-hidden="true" />
        Làm mới
      </button>
    </div>
  </header>
</template>

<style scoped>
.panda-page-header { display: flex; min-width: 0; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 14px; border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: rgba(255,253,248,.96); padding: 14px; box-shadow: var(--shadow-card); }
.panda-page-header__brand, .panda-page-header__actions { display: flex; min-width: 0; align-items: center; gap: 10px; }
.panda-page-header__brand img { width: 48px; height: 48px; flex: 0 0 auto; border-radius: 50%; object-fit: cover; }
.panda-page-header__brand p, .panda-page-header__brand h1 { margin: 0; overflow-wrap: anywhere; }
.panda-page-header__brand p { color: #1E63B6; font-size: .78rem; font-weight: 900; }
.panda-page-header__brand h1 { color: var(--color-ink); font-size: clamp(1rem, 4vw, 1.35rem); line-height: 1.25; }
.panda-page-header__actions { flex-wrap: wrap; justify-content: flex-end; }
.panda-page-header__refresh { display: inline-flex; min-height: 44px; align-items: center; justify-content: center; gap: 7px; border: 1px solid var(--color-border); border-radius: var(--radius-pill); background: var(--color-surface); color: var(--color-ink); padding: 9px 13px; font: inherit; font-weight: 850; cursor: pointer; }
.panda-page-header__refresh:disabled { cursor: wait; opacity: .65; }
.panda-page-header__spin { animation: panda-page-refresh-spin 1s linear infinite; }
@keyframes panda-page-refresh-spin { to { transform: rotate(360deg); } }
@media (max-width: 520px) { .panda-page-header__actions { width: 100%; justify-content: space-between; } .panda-page-header__refresh { flex: 1 0 auto; } }
</style>
