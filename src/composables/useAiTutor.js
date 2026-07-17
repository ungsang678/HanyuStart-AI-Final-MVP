import {
  getCurrentInstance,
  onBeforeUnmount,
} from 'vue'
import { storeToRefs } from 'pinia'

import { useAiTutorStore } from '../stores/ai-tutor.store'

export function useAiTutor() {
  const aiTutorStore = useAiTutorStore()
  const refs = storeToRefs(aiTutorStore)

  if (getCurrentInstance()) {
    onBeforeUnmount(() => {
      aiTutorStore.cancelPendingRequest(
        'component_unmounted',
      )
    })
  }

  return {
    ...refs,
    requestPanda: (...args) =>
      aiTutorStore.requestPanda(...args),
    cancelPendingRequest: (reason) =>
      aiTutorStore.cancelPendingRequest(reason),
    clearError: () =>
      aiTutorStore.clearError(),
  }
}
