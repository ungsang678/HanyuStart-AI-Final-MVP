<script setup>
import { storeToRefs } from 'pinia'

import { useToastStore } from '../../stores/toast.store'
import AppToastItem from './AppToastItem.vue'

const toastStore = useToastStore()
const { items } = storeToRefs(toastStore)
</script>

<template>
  <TransitionGroup
    name="toast-list"
    tag="div"
    class="app-toast-host"
    aria-live="polite"
    aria-relevant="additions removals"
  >
    <AppToastItem
      v-for="toast in items"
      :key="toast.id"
      :toast="toast"
      @dismiss="toastStore.dismiss"
    />
  </TransitionGroup>
</template>