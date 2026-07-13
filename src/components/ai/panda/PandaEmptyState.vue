<script setup>
import { BookOpenCheck } from 'lucide-vue-next'

defineProps({
  title: { type: String, default: 'Sẵn sàng tra cứu' },
  message: { type: String, default: 'Nhập từ, cụm từ hoặc câu tiếng Trung ngắn để Panda tìm trong dữ liệu học.' },
})
</script>

<template>
  <section class="panda-empty-state">
    <BookOpenCheck :size="28" aria-hidden="true" />
    <div>
      <h2>{{ title }}</h2>
      <p>{{ message }}</p>
    </div>
  </section>
</template>

<style scoped>
.panda-empty-state { display: grid; grid-template-columns: auto minmax(0,1fr); gap: 12px; align-items: start; border: 1px dashed rgba(30,99,182,.3); border-radius: var(--radius-md); background: linear-gradient(135deg,rgba(235,244,255,.7),rgba(255,253,248,.9)); color: #1E63B6; padding: 16px; }
.panda-empty-state h2, .panda-empty-state p { margin: 0; }
.panda-empty-state h2 { color: var(--color-ink); font-size: 1rem; }
.panda-empty-state p { margin-top: 4px; color: var(--color-muted); line-height: 1.5; overflow-wrap: anywhere; }
</style>
