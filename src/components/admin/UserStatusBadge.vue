<script setup>
import AdminStatusBadge from './AdminStatusBadge.vue'

defineProps({
  status: {
    type: String,
    required: true,
  },
})
</script>

<template>
  <AdminStatusBadge :status="status" />
</template>
