<script setup>
import { BookOpen, Dumbbell } from 'lucide-vue-next'

const props = defineProps({ modelValue: { type: String, default: 'lookup' } })
const emit = defineEmits(['update:modelValue'])
const modes = [
  { id: 'lookup', label: 'Tra cứu & Giải thích', icon: BookOpen },
  { id: 'practice', label: 'Luyện tập theo bài', icon: Dumbbell },
]

function selectMode(id) { emit('update:modelValue', id) }
function onKeydown(event) {
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return
  event.preventDefault()
  const currentIndex = modes.findIndex((mode) => mode.id === props.modelValue)
  const nextIndex = event.key === 'ArrowRight'
    ? (currentIndex + 1) % modes.length
    : (currentIndex - 1 + modes.length) % modes.length
  const next = modes[nextIndex]
  selectMode(next.id)
  requestAnimationFrame(() => document.getElementById(`panda-mode-${next.id}`)?.focus())
}
</script>

<template>
  <div class="panda-mode-switch" role="tablist" aria-label="Chức năng Hanyu Panda" @keydown="onKeydown">
    <button
      v-for="mode in modes"
      :id="`panda-mode-${mode.id}`"
      :key="mode.id"
      class="panda-mode-switch__tab"
      :class="{ 'panda-mode-switch__tab--active': modelValue === mode.id }"
      type="button"
      role="tab"
      :aria-selected="modelValue === mode.id"
      :aria-controls="`panda-panel-${mode.id}`"
      :tabindex="modelValue === mode.id ? 0 : -1"
      @click="selectMode(mode.id)"
    >
      <component :is="mode.icon" :size="18" aria-hidden="true" />
      <span>{{ mode.label }}</span>
    </button>
  </div>
</template>

<style scoped>
.panda-mode-switch { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; border: 1px solid var(--color-border); border-radius: var(--radius-pill); background: rgba(235,244,255,.56); padding: 4px; }
.panda-mode-switch__tab { display: inline-flex; min-width: 0; min-height: 44px; align-items: center; justify-content: center; gap: 8px; border: 1px solid transparent; border-radius: var(--radius-pill); background: transparent; color: var(--color-muted); padding: 8px 12px; font: inherit; font-size: .88rem; font-weight: 850; line-height: 1.25; cursor: pointer; }
.panda-mode-switch__tab--active { border-color: rgba(30,99,182,.35); background: #fff; color: #1E63B6; box-shadow: 0 3px 10px rgba(30,99,182,.1); }
.panda-mode-switch__tab:focus-visible { outline: 3px solid rgba(111,168,214,.35); outline-offset: 2px; }
@media (max-width: 430px) { .panda-mode-switch__tab { gap: 5px; padding-inline: 8px; font-size: .78rem; } }
</style>
