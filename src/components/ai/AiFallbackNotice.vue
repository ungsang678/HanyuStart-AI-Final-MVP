<script setup>
import { ShieldCheck } from 'lucide-vue-next'

defineProps({
  messages: {
    type: Array,
    required: true,
  },
})
</script>

<template>
  <aside class="ai-fallback-notice">
    <ShieldCheck :size="22" aria-hidden="true" />
    <div>
      <h2>Phạm vi Hanyu Panda</h2>
      <p v-for="message in messages" :key="message">{{ message }}</p>
    </div>
  </aside>
</template>
