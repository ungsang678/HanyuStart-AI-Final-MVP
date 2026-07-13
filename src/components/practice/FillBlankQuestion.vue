<script setup>
import AppInput from '../ui/AppInput.vue'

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
      <strong>{{ question.promptDisplayText || question.promptHanzi }}</strong>
    </div>

    <AppInput
      :id="`${question.id}-answer`"
      label="Câu trả lời"
      :model-value="selectedAnswer"
      placeholder="Nhập phần còn thiếu"
      @update:model-value="emit('update:selectedAnswer', $event)"
    />
  </div>
</template>
