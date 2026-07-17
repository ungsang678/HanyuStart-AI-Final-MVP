<script setup>
import { computed, nextTick, ref } from 'vue'

import AiHealthStatus from '../../components/ai/panda/AiHealthStatus.vue'
import PandaEmptyState from '../../components/ai/panda/PandaEmptyState.vue'
import PandaLookupPanel from '../../components/ai/panda/PandaLookupPanel.vue'
import PandaPageHeader from '../../components/ai/panda/PandaPageHeader.vue'
import PandaResultCard from '../../components/ai/panda/PandaResultCard.vue'
import PandaResultState from '../../components/ai/panda/PandaResultState.vue'
import { useAiTutor } from '../../composables/useAiTutor'

const {
  result,
  isSending,
  requestState,
  requestKind,
  activeDeadlineAt,
  error,
  requestPanda,
  cancelPendingRequest,
  clearError,
} = useAiTutor()

const lookupQuery = ref('')
const isRefreshing = ref(false)
const healthRef = ref(null)

const LEARNER_SAFE_VALIDATION_STATUSES = new Set([
  'valid',
  'not_applicable',
])

const RESULT_CARD_STATUSES = new Set([
  'success',
  'pending_review',
])

const NON_CARD_STATUSES = new Set([
  'clarify',
  'rejected',
  'timeout',
  'rate_limited',
  'offline',
  'fallback',
  'error',
])

const OFFLINE_ERROR_CODES = new Set([
  'network_error',
  'cors_origin_not_allowed',
  'missing_ai_proxy_url',
  'invalid_ai_proxy_url',
  'ai_proxy_url_requires_https',
  'ai_proxy_url_must_be_origin',
  'ai_proxy_url_must_not_include_query_or_hash',
  'ai_proxy_url_localhost_in_production',
])

const AUTHENTICATION_ERROR_CODES = new Set([
  'authentication_required',
  'firebase_token_unavailable',
  'email_not_verified',
  'request_forbidden',
])

function hasStructuredPandaResult(answer) {
  if (!answer?.ok) return false

  if (answer.type === 'vocabulary' || answer.type === 'hanzi') {
    const vocabulary = answer.data?.vocabulary
      || answer.data?.draft
      || {}

    return Boolean(
      vocabulary.hanzi
      && vocabulary.pinyin
      && (
        vocabulary.meaningVi
        || vocabulary.meaning
      ),
    )
  }

  if (answer.type === 'translation') {
    return Boolean(
      answer.data?.translated
      || answer.naturalChinese
      || answer.directAnswer
      || answer.answer,
    )
  }

  if (answer.type === 'grammar') {
    return Boolean(
      answer.data?.grammarPattern?.structure
      || answer.data?.grammarPattern?.pattern
      || answer.cards?.length
      || answer.answer,
    )
  }

  return Boolean(
    answer.answer
    || answer.intro
    || answer.directAnswer
    || answer.naturalChinese,
  )
}

function isLearnerSafeValidation(answer) {
  const validationStatus = answer?.validation?.status

  return !validationStatus
    || LEARNER_SAFE_VALIDATION_STATUSES.has(validationStatus)
}

const canRenderResultCard = computed(() => {
  const answer = result.value

  if (!answer?.ok) return false
  if (answer.clarificationRequired || answer.clarification) return false
  if (NON_CARD_STATUSES.has(answer.status)) return false
  if (answer.status && !RESULT_CARD_STATUSES.has(answer.status)) return false
  if (!isLearnerSafeValidation(answer)) return false

  return hasStructuredPandaResult(answer)
})

const resultStateKind = computed(() => {
  const answer = result.value

  if (!answer || canRenderResultCard.value) return null

  if (answer.status === 'clarify' || answer.clarificationRequired) {
    return 'clarify'
  }

  if (answer.status === 'pending_review') {
    return 'pending_review'
  }

  if (answer.status === 'timeout' || answer.error?.code === 'timeout') {
    return 'timeout'
  }

  if (answer.status === 'rate_limited' || answer.error?.code === 'rate_limited') {
    return 'rate_limited'
  }

  if (AUTHENTICATION_ERROR_CODES.has(answer.error?.code)) {
    return 'authentication'
  }

  if (
    answer.status === 'offline'
    || OFFLINE_ERROR_CODES.has(answer.error?.code)
  ) {
    return 'offline'
  }

  if (
    answer.status === 'rejected'
    || answer.validation?.status === 'rejected'
    || (
      answer.validation?.status
      && !LEARNER_SAFE_VALIDATION_STATUSES.has(answer.validation.status)
      && answer.validation.status !== 'requires_review'
    )
  ) {
    return 'rejected'
  }

  if (answer.validation?.status === 'requires_review') {
    return 'pending_review'
  }

  if (answer.status === 'error') return 'error'

  return 'no_data'
})

async function submitLookup() {
  const query = lookupQuery.value.trim()
  if (!query) return null

  clearError()

  try {
    return await requestPanda(query)
  } catch {
    // The store owns learner-safe error copy and lifecycle state.
    return null
  }
}

function useExample(example) {
  lookupQuery.value = String(example || '').trim()
  void submitLookup()
}

async function selectClarificationOption(option) {
  const selectedQuery = String(
    option?.query
    || option?.meaningVi
    || option?.label
    || '',
  ).trim()

  if (!selectedQuery) return

  lookupQuery.value = selectedQuery
  await submitLookup()
}

function cancelLookup() {
  cancelPendingRequest('manual_cancel')
}

async function focusLookupInput() {
  await nextTick()
  document.getElementById('panda-lookup-input')?.focus()
}

async function retryLookup() {
  if (lookupQuery.value.trim()) {
    await submitLookup()
    return
  }

  await focusLookupInput()
}

async function checkAiAndFocusLookup() {
  await healthRef.value?.refreshHealth({ force: true })
  await focusLookupInput()
}

async function refreshPage() {
  if (isRefreshing.value) return

  isRefreshing.value = true
  cancelPendingRequest('page_refresh')
  lookupQuery.value = ''
  result.value = null
  clearError()

  try {
    await healthRef.value?.refreshHealth({ force: true })
  } finally {
    isRefreshing.value = false
  }
}
</script>

<template>
  <section class="learner-page panda-page">
    <PandaPageHeader
      :is-refreshing="isRefreshing"
      @refresh="refreshPage"
    >
      <template #health>
        <AiHealthStatus ref="healthRef" />
      </template>
    </PandaPageHeader>

    <section
      class="panda-page__content"
      aria-label="Tra cứu và giải thích tiếng Trung"
    >
      <PandaLookupPanel
        v-model="lookupQuery"
        :is-loading="isSending"
        :request-state="requestState"
        :request-kind="requestKind"
        :deadline-at="activeDeadlineAt"
        :error="error"
        @submit="submitLookup"
        @example="useExample"
        @cancel="cancelLookup"
      />

      <PandaResultCard
        v-if="result && !isSending && canRenderResultCard"
        :answer="result"
      />

      <PandaResultState
        v-else-if="result && !isSending && resultStateKind"
        :kind="resultStateKind"
        :answer="result"
        @retry="retryLookup"
        @search="focusLookupInput"
        @check-ai="checkAiAndFocusLookup"
        @select-option="selectClarificationOption"
      />

      <PandaEmptyState v-else-if="!isSending && !result" />
    </section>
  </section>
</template>

<style scoped>
.panda-page {
  display: grid;
  gap: 14px;
  width: min(920px, 100%);
  margin: 0 auto;
  padding-bottom: calc(104px + env(safe-area-inset-bottom));
}

.panda-page__content {
  display: grid;
  gap: 14px;
  min-width: 0;
}

@media (min-width: 960px) {
  .panda-page__content {
    padding-inline: 8px;
  }
}
</style>
