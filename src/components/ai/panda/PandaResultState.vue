<script setup>
import { computed } from 'vue'
import { CircleAlert, RefreshCw, Search, WifiOff } from 'lucide-vue-next'

const props = defineProps({ kind: { type: String, default: 'verification' } })
const emit = defineEmits(['retry', 'search', 'check-ai'])

const content = computed(() => {
  if (props.kind === 'offline') return {
    title: 'AI bổ sung tạm ngắt',
    message: 'Chưa có trong dữ liệu học và AI bổ sung hiện không khả dụng. Bạn có thể thử lại sau.',
    action: 'Kiểm tra lại AI',
  }
  if (props.kind === 'no_data') return {
    title: 'Không tìm thấy dữ liệu phù hợp',
    message: 'Hãy thử nhập một từ hoặc cụm từ ngắn hơn để Panda tra cứu chính xác hơn.',
    action: 'Tra từ khác',
  }
  return {
    title: 'Chưa thể xác minh kết quả',
    message: 'AI đã phản hồi nhưng kết quả chưa đủ tin cậy để hiển thị.',
    action: 'Thử lại',
  }
})

const Icon = computed(() => props.kind === 'offline' ? WifiOff : CircleAlert)

function runPrimaryAction() {
  if (props.kind === 'offline') emit('check-ai')
  else if (props.kind === 'no_data') emit('search')
  else emit('retry')
}
</script>

<template>
  <section class="panda-result-state" :class="'panda-result-state--' + kind" role="status" aria-live="polite">
    <component :is="Icon" class="panda-result-state__icon" :size="24" aria-hidden="true" />
    <div class="panda-result-state__content">
      <h2>{{ content.title }}</h2>
      <p>{{ content.message }}</p>
    </div>
    <div class="panda-result-state__actions">
      <button type="button" @click="runPrimaryAction">
        <RefreshCw v-if="kind !== 'no_data'" :size="17" aria-hidden="true" />
        <Search v-else :size="17" aria-hidden="true" />
        {{ content.action }}
      </button>
      <button v-if="kind === 'verification'" type="button" @click="emit('search')">
        <Search :size="17" aria-hidden="true" />
        Tra từ khác
      </button>
    </div>
  </section>
</template>

<style scoped>
.panda-result-state { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 12px; align-items: start; border: 1px solid rgba(30, 99, 182, .24); border-radius: var(--radius-lg); background: rgba(248, 251, 255, .96); padding: 16px; }
.panda-result-state--offline { border-color: rgba(180, 35, 24, .26); background: rgba(255, 248, 247, .96); }
.panda-result-state--no_data { border-color: rgba(30, 99, 182, .2); }
.panda-result-state__icon { color: #1E63B6; }
.panda-result-state--offline .panda-result-state__icon { color: #B42318; }
.panda-result-state__content { display: grid; gap: 5px; min-width: 0; }
.panda-result-state__content h2, .panda-result-state__content p { margin: 0; overflow-wrap: anywhere; }
.panda-result-state__content h2 { color: var(--color-ink); font-size: clamp(1.1rem, 2.2vw, 1.35rem); line-height: 1.3; }
.panda-result-state__content p { color: var(--color-muted); line-height: 1.55; }
.panda-result-state__actions { grid-column: 2; display: flex; flex-wrap: wrap; gap: 8px; }
.panda-result-state__actions button { display: inline-flex; min-height: 44px; align-items: center; justify-content: center; gap: 7px; border: 1px solid #1E63B6; border-radius: var(--radius-md); background: #fff; color: #1E63B6; padding: 9px 13px; font: inherit; font-weight: 800; cursor: pointer; }
.panda-result-state--offline .panda-result-state__actions button { border-color: #B42318; color: #B42318; }
@media (max-width: 560px) { .panda-result-state { grid-template-columns: 1fr; } .panda-result-state__actions { grid-column: auto; } .panda-result-state__actions button { flex: 1 1 100%; } }
</style>
