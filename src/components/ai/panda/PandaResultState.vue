<script setup>
import { computed } from 'vue'
import {
  CircleAlert,
  RefreshCw,
  Search,
  WifiOff,
} from 'lucide-vue-next'

const props = defineProps({
  kind: {
    type: String,
    default: 'no_data',
  },
  answer: {
    type: Object,
    default: null,
  },
})

const emit = defineEmits([
  'retry',
  'search',
  'check-ai',
  'select-option',
])

const normalizedKind = computed(() => (
  props.kind === 'verification'
    ? 'rejected'
    : props.kind
))

const stateContent = Object.freeze({
  clarify: {
    title: 'Panda cần bạn chọn đúng nghĩa',
    message: 'Cụm không dấu có thể tương ứng với nhiều từ khác nhau. Hãy chọn phương án có dấu phù hợp.',
    action: 'Tra từ khác',
  },
  rejected: {
    title: 'Kết quả chưa đủ tin cậy',
    message: 'AI đã phản hồi nhưng kết quả không vượt qua kiểm tra chất lượng nên Panda không hiển thị dữ liệu thô.',
    action: 'Thử lại',
  },
  timeout: {
    title: 'Panda chưa phản hồi kịp',
    message: 'Panda chưa phản hồi kịp. Hãy thử lại.',
    action: 'Thử lại',
  },
  rate_limited: {
    title: 'AI bổ sung đang bận',
    message: 'Hệ thống đang nhận nhiều yêu cầu. Hãy chờ một lúc rồi thử lại.',
    action: 'Thử lại',
  },
  authentication: {
    title: 'Phiên đăng nhập cần được xác minh lại',
    message: 'Vui lòng đăng nhập lại hoặc xác minh tài khoản rồi thử lại.',
    action: 'Thử lại',
  },
  offline: {
    title: 'Không kết nối được AI bổ sung',
    message: 'Dữ liệu bài học đã duyệt vẫn hoạt động. Bạn có thể kiểm tra lại kết nối AI hoặc tra một từ khác.',
    action: 'Kiểm tra lại AI',
  },
  pending_review: {
    title: 'Gợi ý đang chờ kiểm duyệt',
    message: 'AI đã tạo gợi ý nhưng chưa có đủ bằng chứng để hiển thị như đáp án đúng cho người học.',
    action: 'Tra từ khác',
  },
  error: {
    title: 'Hanyu Panda chưa thể trả lời',
    message: 'Đã xảy ra lỗi trong quá trình xử lý. Hãy thử lại sau ít phút.',
    action: 'Thử lại',
  },
  no_data: {
    title: 'Chưa có trong dữ liệu học',
    message: 'Hãy thử nhập một từ hoặc cụm từ ngắn hơn để Panda tra cứu chính xác hơn.',
    action: 'Tra từ khác',
  },
})

const retryAfterSeconds = computed(() => {
  const value = Number(
    props.answer?.retryAfterSeconds
    || props.answer?.meta?.retryAfterSeconds
    || props.answer?.error?.retryAfterSeconds,
  )

  return Number.isFinite(value) && value > 0
    ? Math.min(3_600, Math.ceil(value))
    : null
})

const content = computed(() => {
  const base = stateContent[normalizedKind.value]
    || stateContent.no_data

  if (normalizedKind.value === 'rate_limited' && retryAfterSeconds.value) {
    return {
      ...base,
      message: `AI bổ sung đang bận. Hãy thử lại sau ${retryAfterSeconds.value} giây.`,
    }
  }

  if (
    normalizedKind.value === 'authentication'
    && props.answer?.error?.code === 'email_not_verified'
  ) {
    return {
      ...base,
      message: 'Tài khoản cần xác minh email trước khi dùng AI bổ sung.',
    }
  }

  return base
})

const Icon = computed(() => (
  normalizedKind.value === 'offline'
    ? WifiOff
    : CircleAlert
))

const clarificationOptions = computed(() => {
  const source = props.answer?.clarification?.options
    || props.answer?.data?.clarification?.options
    || []

  const seen = new Set()

  return source
    .map((option = {}) => ({
      ...option,
      id: String(
        option.id
        || `${option.query || option.meaningVi || ''}|${option.hanzi || ''}`,
      ),
      query: String(
        option.query
        || option.meaningVi
        || option.label
        || '',
      ).trim(),
      label: String(
        option.label
        || option.meaningVi
        || option.query
        || option.hanzi
        || 'Lựa chọn',
      ).trim(),
      hanzi: String(option.hanzi || '').trim(),
      pinyin: String(option.pinyin || '').trim(),
    }))
    .filter((option) => {
      if (!option.query || seen.has(option.id)) return false
      seen.add(option.id)
      return true
    })
})

const showSecondarySearch = computed(() => (
  [
    'rejected',
    'timeout',
    'rate_limited',
    'error',
  ].includes(normalizedKind.value)
))

function runPrimaryAction() {
  if (normalizedKind.value === 'offline') {
    emit('check-ai')
    return
  }

  if (
    normalizedKind.value === 'no_data'
    || normalizedKind.value === 'clarify'
    || normalizedKind.value === 'pending_review'
  ) {
    emit('search')
    return
  }

  emit('retry')
}
</script>

<template>
  <section
    class="panda-result-state"
    :class="`panda-result-state--${normalizedKind}`"
    data-testid="panda-result"
    role="status"
    aria-live="polite"
  >
    <component
      :is="Icon"
      class="panda-result-state__icon"
      :size="24"
      aria-hidden="true"
    />

    <div class="panda-result-state__content">
      <h2>{{ content.title }}</h2>
      <p>{{ content.message }}</p>
    </div>

    <div
      v-if="normalizedKind === 'clarify' && clarificationOptions.length"
      class="panda-result-state__options"
      aria-label="Các nghĩa có thể chọn"
    >
      <button
        v-for="option in clarificationOptions"
        :key="option.id"
        type="button"
        class="panda-result-state__option"
        data-testid="panda-clarification-option"
        @click="emit('select-option', option)"
      >
        <strong>{{ option.label }}</strong>
        <span v-if="option.hanzi">{{ option.hanzi }}</span>
        <em v-if="option.pinyin">{{ option.pinyin }}</em>
      </button>
    </div>

    <div class="panda-result-state__actions">
      <button
        type="button"
        @click="runPrimaryAction"
      >
        <RefreshCw
          v-if="![
            'no_data',
            'clarify',
            'pending_review',
          ].includes(normalizedKind)"
          :size="17"
          aria-hidden="true"
        />
        <Search
          v-else
          :size="17"
          aria-hidden="true"
        />
        {{ content.action }}
      </button>

      <button
        v-if="showSecondarySearch"
        type="button"
        @click="emit('search')"
      >
        <Search :size="17" aria-hidden="true" />
        Tra từ khác
      </button>
    </div>
  </section>
</template>

<style scoped>
.panda-result-state {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 12px;
  align-items: start;
  min-width: 0;
  border: 1px solid rgba(30, 99, 182, .24);
  border-radius: var(--radius-lg);
  background: rgba(248, 251, 255, .96);
  padding: 16px;
}

.panda-result-state--rejected,
.panda-result-state--error,
.panda-result-state--authentication,
.panda-result-state--timeout {
  border-color: rgba(180, 35, 24, .26);
  background: rgba(255, 248, 247, .96);
}

.panda-result-state--rate_limited,
.panda-result-state--pending_review {
  border-color: rgba(216, 168, 76, .42);
  background: rgba(255, 251, 235, .96);
}

.panda-result-state--clarify {
  border-color: rgba(30, 99, 182, .34);
  background: rgba(244, 249, 255, .98);
}

.panda-result-state--offline {
  border-color: rgba(180, 35, 24, .26);
  background: rgba(255, 248, 247, .96);
}

.panda-result-state__icon {
  color: #1E63B6;
}

.panda-result-state--rejected .panda-result-state__icon,
.panda-result-state--error .panda-result-state__icon,
.panda-result-state--authentication .panda-result-state__icon,
.panda-result-state--timeout .panda-result-state__icon,
.panda-result-state--offline .panda-result-state__icon {
  color: #B42318;
}

.panda-result-state__content {
  display: grid;
  gap: 5px;
  min-width: 0;
}

.panda-result-state__content h2,
.panda-result-state__content p {
  margin: 0;
  overflow-wrap: anywhere;
}

.panda-result-state__content h2 {
  color: var(--color-ink);
  font-size: clamp(1.05rem, 2.2vw, 1.3rem);
  line-height: 1.3;
}

.panda-result-state__content p {
  color: var(--color-muted);
  line-height: 1.55;
}

.panda-result-state__options {
  grid-column: 2;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr));
  gap: 9px;
  min-width: 0;
}

.panda-result-state__option {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 2px 8px;
  align-items: center;
  min-width: 0;
  min-height: 50px;
  border: 1px solid rgba(30, 99, 182, .34);
  border-radius: var(--radius-md);
  background: #fff;
  color: #1E63B6;
  padding: 10px 12px;
  text-align: left;
  cursor: pointer;
}

.panda-result-state__option strong,
.panda-result-state__option span,
.panda-result-state__option em {
  min-width: 0;
  overflow-wrap: anywhere;
}

.panda-result-state__option strong {
  color: var(--color-ink);
}

.panda-result-state__option span {
  color: #1E63B6;
  font-size: 1.05rem;
  font-weight: 850;
}

.panda-result-state__option em {
  grid-column: 1 / -1;
  color: var(--color-muted);
  font-size: .82rem;
  font-style: normal;
}

.panda-result-state__option:hover,
.panda-result-state__option:focus-visible {
  border-color: #1E63B6;
  box-shadow: 0 0 0 3px rgba(30, 99, 182, .10);
  outline: 0;
}

.panda-result-state__actions {
  grid-column: 2;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.panda-result-state__actions button {
  display: inline-flex;
  min-height: 44px;
  align-items: center;
  justify-content: center;
  gap: 7px;
  border: 1px solid #1E63B6;
  border-radius: var(--radius-md);
  background: #fff;
  color: #1E63B6;
  padding: 9px 13px;
  font: inherit;
  font-weight: 800;
  cursor: pointer;
}

.panda-result-state--rejected .panda-result-state__actions button,
.panda-result-state--error .panda-result-state__actions button,
.panda-result-state--authentication .panda-result-state__actions button,
.panda-result-state--timeout .panda-result-state__actions button,
.panda-result-state--offline .panda-result-state__actions button {
  border-color: #B42318;
  color: #B42318;
}

@media (max-width: 560px) {
  .panda-result-state {
    grid-template-columns: 1fr;
  }

  .panda-result-state__options,
  .panda-result-state__actions {
    grid-column: auto;
  }

  .panda-result-state__actions button {
    flex: 1 1 100%;
  }
}
</style>
