<script setup>
import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-vue-next'

defineProps({
  toast: {
    type: Object,
    required: true,
  },
})

const emit = defineEmits(['dismiss'])

const iconByType = {
  success: CheckCircle2,
  error: AlertCircle,
  warning: TriangleAlert,
  info: Info,
}
</script>

<template>
  <article class="app-toast" :class="`app-toast--${toast.type}`">
    <component :is="iconByType[toast.type] || Info" :size="22" aria-hidden="true" />
    <div>
      <strong>{{ toast.title }}</strong>
      <p v-if="toast.message">{{ toast.message }}</p>
    </div>
    <button type="button" aria-label="Đóng thông báo" @click="emit('dismiss', toast.id)">
      <X :size="18" aria-hidden="true" />
    </button>
  </article>
</template>
