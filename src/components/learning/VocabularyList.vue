<script setup>
import VocabularyCard from './VocabularyCard.vue'

defineProps({
  vocabularies: {
    type: Array,
    required: true,
  },
})
</script>

<template>
  <div class="vocabulary-list">
    <VocabularyCard
      v-for="vocabulary in vocabularies"
      :key="vocabulary.id || vocabulary.hanzi"
      :vocabulary="vocabulary"
    />
  </div>
</template>