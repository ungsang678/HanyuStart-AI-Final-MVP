<script setup>
defineProps({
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
</script>

<template>
  <div class="question-block">
    <div class="question-block__prompt">
      <p>{{ question.promptVi }}</p>
      <strong v-if="question.promptHanzi">{{ question.promptDisplayText || question.promptHanzi }}</strong>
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
