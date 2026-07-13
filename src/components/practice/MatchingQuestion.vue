<script setup>
const props = defineProps({
  question: {
    type: Object,
    required: true,
  },
  selectedAnswer: {
    type: Object,
    default: () => ({}),
  },
})

const emit = defineEmits(['update:selectedAnswer'])

function updateMatch(left, value) {
  emit('update:selectedAnswer', {
    ...props.selectedAnswer,
    [left]: value,
  })
}
</script>

<template>
  <div class="question-block">
    <div class="question-block__prompt">
      <p>{{ question.promptVi }}</p>
    </div>

    <div class="matching-list">
      <label v-for="pair in question.options" :key="pair.left" class="matching-row">
        <span>{{ pair.left }}</span>
        <select
          :value="selectedAnswer[pair.left] || ''"
          @change="updateMatch(pair.left, $event.target.value)"
        >
          <option value="">Chọn nghĩa</option>
          <option v-for="choice in pair.choices" :key="choice" :value="choice">
            {{ choice }}
          </option>
        </select>
      </label>
    </div>
  </div>
</template>
