<script setup>
const props = defineProps({
  question: {
    type: Object,
    required: true,
  },
  selectedAnswer: {
    type: Array,
    default: () => [],
  },
})

const emit = defineEmits(['update:selectedAnswer'])

function addToken(token) {
  emit('update:selectedAnswer', [...props.selectedAnswer, token])
}

function clearAnswer() {
  emit('update:selectedAnswer', [])
}
</script>

<template>
  <div class="question-block">
    <div class="question-block__prompt">
      <p>{{ question.promptVi }}</p>
      <strong>{{ question.promptDisplayText || question.promptHanzi }}</strong>
    </div>

    <div class="sentence-order">
      <div class="sentence-order__answer" aria-label="Câu đã sắp xếp">
        <span v-if="selectedAnswer.length === 0">Chọn từng mảnh câu bên dưới</span>
        <strong v-else>{{ selectedAnswer.join('') }}</strong>
      </div>

      <div class="answer-grid">
        <button
          v-for="(token, index) in question.options"
          :key="`${token}-${index}`"
          class="answer-option"
          type="button"
          @click="addToken(token)"
        >
          {{ token }}
        </button>
      </div>

      <button class="text-action" type="button" @click="clearAnswer">Xóa lựa chọn</button>
    </div>
  </div>
</template>
