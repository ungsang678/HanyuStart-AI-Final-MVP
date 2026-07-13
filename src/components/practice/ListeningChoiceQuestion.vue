<script setup>
import { computed } from 'vue'

import PronunciationButton from '../learning/PronunciationButton.vue'

const props = defineProps({
  question: {
    type: Object,
    required: true,
  },
  selectedAnswer: {
    type: String,
    default: '',
  },
})

const emit = defineEmits(['update:selectedAnswer'])

const speakText = computed(() => (
  props.question.audioTextHanzi
  || props.question.promptHanzi
  || props.question.hanzi
  || props.question.textHanzi
  || ''
))
</script>

<template>
  <div class="question-block">
    <div class="question-block__prompt">
      <p>{{ question.promptVi }}</p>
      <PronunciationButton
        :text="speakText"
        :label="speakText ? `Phát âm ${speakText}` : 'Phát âm'"
        variant="button"
        size="md"
        :disabled="!speakText"
        debug-label="practice-listening-choice"
      />
      <p v-if="!speakText" class="ui-note">Câu này chưa có nội dung tiếng Trung để phát âm.</p>
    </div>

    <div class="answer-grid">
      <button
        v-for="option in question.options"
        :key="option"
        class="answer-option"
        :class="{ 'answer-option--selected': option === selectedAnswer }"
        type="button"
        @click="emit('update:selectedAnswer', option)"
      >
        {{ option }}
      </button>
    </div>
  </div>
</template>
