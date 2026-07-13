<script setup>
import { computed } from 'vue'
import { LoaderCircle, Search } from 'lucide-vue-next'

const props = defineProps({
  modelValue: { type: String, default: '' },
  isLoading: Boolean,
  requestState: { type: String, default: 'idle' },
  requestKind: { type: String, default: 'lookup' },
  error: { type: String, default: '' },
})

const emit = defineEmits(['update:modelValue', 'submit', 'example'])
const examples = ['trà', '今天', '我喜欢喝茶 nghĩa là gì', 'mẫu câu 我想 + động từ']

const loadingLabel = computed(() => {
  if (props.requestKind === 'translation') return 'Đang dịch câu…'

  return {
    validating: 'Đang kiểm tra yêu cầu…',
    searching_official: 'Đang tra trong dữ liệu bài học…',
    searching_local: 'Đang tra trong nội dung đã duyệt…',
    checking_pending_draft: 'Đang kiểm tra gợi ý đang chờ duyệt…',
    calling_external_ai: 'Đang nhờ AI bổ sung…',
    validating_ai_result: 'Đang kiểm tra chất lượng kết quả…',
  }[props.requestState] || 'Đang tra cứu…'
})

const buttonLabel = computed(() => {
  if (!props.isLoading) return 'Tra cứu'
  return props.requestKind === 'translation' ? 'Đang dịch…' : 'Đang tra…'
})
</script>

<template>
  <section id="panda-panel-lookup" class="panda-lookup">
    <div class="panda-lookup__intro">
      <h2>Tra cứu &amp; giải thích</h2>
      <p>Panda tự nhận diện từ vựng, câu dịch hoặc mẫu câu; kết quả ưu tiên nội dung bài học đã xuất bản.</p>
    </div>
    <form class="panda-lookup__form" @submit.prevent="emit('submit')">
      <label class="panda-lookup__label" for="panda-lookup-input">Nhập từ, cụm từ hoặc câu tiếng Trung / tiếng Việt</label>
      <div class="panda-lookup__field">
        <input
          id="panda-lookup-input"
          :value="modelValue"
          :disabled="isLoading"
          :aria-busy="isLoading ? 'true' : 'false'"
          aria-describedby="panda-lookup-progress"
          autocomplete="off"
          placeholder="Ví dụ: trà, 今天, tôi thích uống trà..."
          @input="emit('update:modelValue', $event.target.value)"
        >
        <button type="submit" :disabled="!modelValue.trim() || isLoading">
          <LoaderCircle v-if="isLoading" class="panda-lookup__spin" :size="18" aria-hidden="true" />
          <Search v-else :size="18" aria-hidden="true" />
          {{ buttonLabel }}
        </button>
      </div>
    </form>
    <div class="panda-lookup__examples" aria-label="Ví dụ tra cứu">
      <span>Ví dụ:</span>
      <button v-for="example in examples" :key="example" type="button" :disabled="isLoading" @click="emit('example', example)">{{ example }}</button>
    </div>
    <section
      v-if="isLoading"
      id="panda-lookup-progress"
      class="panda-lookup__progress"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <LoaderCircle class="panda-lookup__spin" :size="20" aria-hidden="true" />
      <div>
        <strong>{{ loadingLabel }}</strong>
        <p>Vui lòng chờ một chút, Panda sẽ chỉ hiển thị kết quả đã được kiểm tra.</p>
      </div>
      <div class="panda-lookup__skeleton" aria-hidden="true"><i /><i /><i /></div>
    </section>
    <p v-if="error" class="panda-lookup__error" role="alert">{{ error }}</p>
  </section>
</template>

<style scoped>
.panda-lookup { display: grid; gap: 14px; }
.panda-lookup__intro h2, .panda-lookup__intro p { margin: 0; }
.panda-lookup__intro h2 { color: var(--color-ink); font-size: 1.1rem; }
.panda-lookup__intro p { margin-top: 4px; color: var(--color-muted); line-height: 1.5; }
.panda-lookup__form { display: grid; gap: 7px; }
.panda-lookup__label { color: var(--color-ink); font-size: .84rem; font-weight: 850; }
.panda-lookup__field { display: grid; grid-template-columns: minmax(0,1fr) auto; gap: 8px; }
.panda-lookup__field input { width: 100%; min-width: 0; min-height: 46px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: #fff; color: var(--color-text); padding: 10px 12px; font: inherit; }
.panda-lookup__field input:focus { border-color: #1E63B6; box-shadow: 0 0 0 3px rgba(30,99,182,.12); outline: 0; }
.panda-lookup__field input:disabled { background: rgba(235,244,255,.45); cursor: wait; }
.panda-lookup__field button { display: inline-flex; min-height: 46px; align-items: center; justify-content: center; gap: 7px; border: 1px solid #1E63B6; border-radius: var(--radius-md); background: #1E63B6; color: #fff; padding: 10px 16px; font: inherit; font-weight: 850; cursor: pointer; }
.panda-lookup__field button:disabled, .panda-lookup__examples button:disabled { cursor: not-allowed; opacity: .6; }
.panda-lookup__examples { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; color: var(--color-muted); font-size: .8rem; }
.panda-lookup__examples button { min-height: 32px; border: 1px solid var(--color-border); border-radius: var(--radius-pill); background: var(--color-surface); color: #1E63B6; padding: 5px 9px; font: inherit; font-size: inherit; font-weight: 750; cursor: pointer; }
.panda-lookup__progress { display: grid; grid-template-columns: auto minmax(0,1fr); gap: 10px; align-items: start; border: 1px solid rgba(30,99,182,.25); border-radius: var(--radius-md); background: rgba(235,244,255,.54); color: #1E63B6; padding: 13px; }
.panda-lookup__progress strong, .panda-lookup__progress p { display: block; margin: 0; overflow-wrap: anywhere; }
.panda-lookup__progress strong { color: var(--color-ink); }
.panda-lookup__progress p { margin-top: 3px; color: var(--color-muted); font-size: .84rem; line-height: 1.45; }
.panda-lookup__skeleton { grid-column: 1 / -1; display: grid; gap: 7px; }
.panda-lookup__skeleton i { display: block; height: 9px; border-radius: var(--radius-pill); background: linear-gradient(90deg, rgba(30,99,182,.10), rgba(30,99,182,.24), rgba(30,99,182,.10)); background-size: 200% 100%; animation: panda-lookup-shimmer 1.3s linear infinite; }
.panda-lookup__skeleton i:nth-child(2) { width: 82%; }
.panda-lookup__skeleton i:nth-child(3) { width: 58%; }
.panda-lookup__error { margin: 0; border-radius: var(--radius-sm); background: rgba(180,35,24,.08); color: #B42318; padding: 9px 11px; line-height: 1.4; }
.panda-lookup__spin { animation: panda-lookup-spin 1s linear infinite; }
@media (prefers-reduced-motion: reduce) { .panda-lookup__spin, .panda-lookup__skeleton i { animation: none; } }
@keyframes panda-lookup-spin { to { transform: rotate(360deg); } }
@keyframes panda-lookup-shimmer { to { background-position: -200% 0; } }
@media (max-width: 480px) { .panda-lookup__field { grid-template-columns: 1fr; } .panda-lookup__field button { width: 100%; } }
</style>
