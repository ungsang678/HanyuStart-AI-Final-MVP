<script setup>
import { RouterLink } from 'vue-router'

defineProps({
  usages: {
    type: Array,
    required: true,
  },
})
</script>

<template>
  <div class="image-usage-list">
    <p v-if="usages.length === 0" class="mock-ui-note">
      Anh nay chua duoc dung trong noi dung nao.
    </p>
    <template v-else>
      <article v-for="usage in usages" :key="usage.id" class="image-usage-card">
        <div>
          <strong>{{ usage.title || usage.targetTitle }}</strong>
          <span>{{ usage.entityType || usage.targetType }} · {{ usage.fieldPath }}</span>
        </div>
        <RouterLink :to="usage.route">Open reference</RouterLink>
      </article>
    </template>
  </div>
</template>
