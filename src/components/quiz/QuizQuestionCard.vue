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
  <article class="quiz-question-card" data-testid="quiz-question-card">
    <div>
      <p>{{ question.promptVi }}</p>
      <template v-if="question.type === 'listening_choice'">
        <PronunciationButton
          :text="speakText"
          :label="speakText ? `Phát âm ${speakText}` : 'Phát âm'"
          variant="button"
          size="md"
          :disabled="!speakText"
          debug-label="quiz-listening-choice"
        />
        <p v-if="!speakText" class="ui-note">Câu này chưa có nội dung tiếng Trung để phát âm.</p>
      </template>
      <strong v-else-if="question.promptHanzi">{{ question.promptDisplayText || question.promptHanzi }}</strong>
    </div>

    <div class="answer-grid">
      <button
        v-for="option in question.options"
        :key="option"
        class="answer-option"
        data-testid="quiz-answer-option"
        :class="{ 'answer-option--selected': selectedAnswer === option }"
        type="button"
        @click="emit('update:selectedAnswer', option)"
      >
        {{ option }}
      </button>
    </div>
  </article>
</template>
