import { storeToRefs } from 'pinia'

import { useAiTutorStore } from '../stores/ai-tutor.store'

export function useAiTutor() {
  const aiTutorStore = useAiTutorStore()
  const refs = storeToRefs(aiTutorStore)

  return {
    ...refs,
    requestPanda: aiTutorStore.requestPanda,
    cancelPendingRequest: aiTutorStore.cancelPendingRequest,
    clearError: aiTutorStore.clearError,
  }
}
