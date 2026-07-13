<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { AlertTriangle, CheckCircle2, RefreshCw, WifiOff } from 'lucide-vue-next'

import {
  getPandaAiOperationalState,
  refreshPandaAiOperationalState,
  subscribePandaAiOperationalState,
} from '../../../services/ai/hanyu-panda/panda-health-service.js'

const healthState = ref(getPandaAiOperationalState().state)
const isChecking = ref(false)
let unsubscribe = null

const labels = {
  checking: 'Đang kiểm tra AI bổ sung',
  ready: 'Kết nối AI sẵn sàng',
  operational: 'AI bổ sung đang hoạt động',
  degraded: 'AI bổ sung đang hạn chế',
  offline: 'AI bổ sung tạm ngắt',
}

const icon = computed(() => {
  if (['ready', 'operational'].includes(healthState.value)) return CheckCircle2
  if (healthState.value === 'checking') return RefreshCw
  if (healthState.value === 'degraded') return AlertTriangle
  return WifiOff
})

async function refreshHealth({ force = false } = {}) {
  if (isChecking.value) return healthState.value
  isChecking.value = true
  try {
    const result = await refreshPandaAiOperationalState({ force })
    healthState.value = result.state
    return result.state
  } finally {
    isChecking.value = false
  }
}

onMounted(() => {
  unsubscribe = subscribePandaAiOperationalState((snapshot) => {
    healthState.value = snapshot.state
  })
  refreshHealth()
})

onUnmounted(() => unsubscribe?.())

defineExpose({ refreshHealth, healthState })
</script>

<template>
  <div
    class="panda-health"
    :class="`panda-health--${healthState}`"
    role="status"
    aria-live="polite"
    title="AI bổ sung chỉ được dùng khi dữ liệu bài học chưa có. Tra cứu chính thức và luyện tập vẫn hoạt động."
  >
    <component :is="icon" :size="16" :class="{ 'panda-health__spin': isChecking }" aria-hidden="true" />
    <span>{{ labels[healthState] }}</span>
    <button
      class="panda-health__retry"
      type="button"
      :disabled="isChecking"
      aria-label="Kiểm tra lại AI bổ sung"
      @click="refreshHealth({ force: true })"
    >
      <RefreshCw :size="14" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
.panda-health { display: inline-flex; min-width: 0; min-height: 36px; align-items: center; gap: 7px; border: 1px solid currentColor; border-radius: var(--radius-pill); padding: 7px 10px; font-size: .78rem; font-weight: 800; line-height: 1.25; }
.panda-health--ready, .panda-health--operational { color: #23714B; background: rgba(75,170,116,.12); }
.panda-health--checking { color: #1E63B6; background: rgba(30,99,182,.1); }
.panda-health--degraded { color: #8A5B10; background: rgba(216,168,76,.15); }
.panda-health--offline { color: #B42318; background: rgba(180,35,24,.1); }
.panda-health__retry { display: inline-grid; width: 24px; height: 24px; place-items: center; border: 0; border-radius: 50%; background: transparent; color: inherit; cursor: pointer; }
.panda-health__retry:disabled { cursor: wait; opacity: .65; }
.panda-health__spin { animation: panda-health-spin 1s linear infinite; }
@media (prefers-reduced-motion: reduce) { .panda-health__spin { animation: none; } }
@keyframes panda-health-spin { to { transform: rotate(360deg); } }
</style>
