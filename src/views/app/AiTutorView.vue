<script setup>
import { computed, nextTick, ref } from 'vue'

import AiHealthStatus from '../../components/ai/panda/AiHealthStatus.vue'
import PandaEmptyState from '../../components/ai/panda/PandaEmptyState.vue'
import PandaLookupPanel from '../../components/ai/panda/PandaLookupPanel.vue'
import PandaPageHeader from '../../components/ai/panda/PandaPageHeader.vue'
import PandaResultCard from '../../components/ai/panda/PandaResultCard.vue'
import PandaResultState from '../../components/ai/panda/PandaResultState.vue'
import { useAiTutor } from '../../composables/useAiTutor'

const { isSending, requestState, requestKind, error, requestPanda, cancelPendingRequest, clearError } = useAiTutor()

const lookupQuery = ref('')
const lookupResult = ref(null)
const isRefreshing = ref(false)
const healthRef = ref(null)
let lookupRequestToken = 0

function hasStructuredPandaResult(answer) {
  if (!answer?.ok) return false
  if (answer.type === 'vocabulary' || answer.type === 'hanzi') {
    const vocabulary = answer.data?.vocabulary || answer.data?.draft || {}
    return Boolean(vocabulary.hanzi && vocabulary.pinyin && (vocabulary.meaningVi || vocabulary.meaning))
  }
  if (answer.type === 'translation') return Boolean(answer.data?.translated || answer.directAnswer || answer.answer)
  if (answer.type === 'grammar') return Boolean(answer.data?.grammarPattern?.structure || answer.cards?.length)
  return false
}

const hasStructuredLookupResult = computed(() => hasStructuredPandaResult(lookupResult.value))
const lookupFailureKind = computed(() => {
  const answer = lookupResult.value
  if (!answer) return null
  if (answer.status === 'rejected' || (answer.validation?.status && answer.validation.status !== 'valid')) return 'verification'
  if (['offline', 'timeout', 'rate_limited'].includes(answer.status)) return 'offline'
  if (['network_error', 'cors_origin_not_allowed', 'invalid_ai_proxy_url'].includes(answer.error?.code)) return 'offline'
  return 'no_data'
})

async function submitLookup() {
  const query = lookupQuery.value.trim()
  if (!query || isSending.value) return

  const requestToken = ++lookupRequestToken
  clearError()
  lookupResult.value = null

  try {
    const answer = await requestPanda(query)
    if (requestToken === lookupRequestToken && answer) lookupResult.value = answer
  } catch {
    // The store owns the learner-safe error message and request state.
  }
}

function useExample(example) {
  lookupQuery.value = example
  submitLookup()
}

async function focusLookupInput() {
  await nextTick()
  document.getElementById('panda-lookup-input')?.focus()
}

async function retryLookup() {
  if (!isSending.value && lookupQuery.value.trim()) await submitLookup()
}

async function checkAiAndFocusLookup() {
  await healthRef.value?.refreshHealth({ force: true })
  await focusLookupInput()
}

async function refreshPage() {
  if (isRefreshing.value) return
  isRefreshing.value = true
  lookupRequestToken += 1
  cancelPendingRequest()
  lookupQuery.value = ''
  lookupResult.value = null
  clearError()
  await healthRef.value?.refreshHealth({ force: true })
  isRefreshing.value = false
}
</script>

<template>
  <section class="learner-page panda-page">
    <PandaPageHeader :is-refreshing="isRefreshing" @refresh="refreshPage">
      <template #health><AiHealthStatus ref="healthRef" /></template>
    </PandaPageHeader>

    <section class="panda-page__content" aria-label="Tra cứu và giải thích tiếng Trung">
      <PandaLookupPanel
        v-model="lookupQuery"
        :is-loading="isSending"
        :request-state="requestState"
        :request-kind="requestKind"
        :error="error"
        @submit="submitLookup"
        @example="useExample"
      />
      <PandaResultCard v-if="lookupResult && !isSending && hasStructuredLookupResult" :answer="lookupResult" />
      <PandaResultState
        v-else-if="lookupResult && !isSending"
        :kind="lookupFailureKind"
        @retry="retryLookup"
        @search="focusLookupInput"
        @check-ai="checkAiAndFocusLookup"
      />
      <PandaEmptyState v-else-if="!isSending" />
    </section>
  </section>
</template>

<style scoped>
.panda-page { display: grid; gap: 14px; width: min(920px, 100%); margin: 0 auto; padding-bottom: calc(104px + env(safe-area-inset-bottom)); }
.panda-page__content { display: grid; gap: 14px; min-width: 0; }
@media (min-width: 960px) { .panda-page__content { padding-inline: 8px; } }
</style>
