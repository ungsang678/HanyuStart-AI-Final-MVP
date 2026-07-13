<script setup>
defineProps({
  questions: {
    type: Array,
    required: true,
  },
  answers: {
    type: Array,
    required: true,
  },
})

function answerFor(questionId, answers) {
  return answers.find((answer) => answer.questionId === questionId)
}
</script>

<template>
  <div class="answer-explanation-list">
    <article v-for="question in questions" :key="question.id" class="answer-explanation">
      <div>
        <span
          class="answer-explanation__status"
          :class="{ 'answer-explanation__status--correct': answerFor(question.id, answers)?.isCorrect }"
        >
          {{ answerFor(question.id, answers)?.isCorrect ? 'Đúng' : 'Cần ôn' }}
        </span>
        <h3>{{ question.promptVi }}</h3>
        <p v-if="question.promptHanzi">{{ question.promptDisplayText || question.promptHanzi }}</p>
      </div>

      <p>Bạn chọn: <strong>{{ answerFor(question.id, answers)?.selectedAnswerText || answerFor(question.id, answers)?.selectedAnswer }}</strong></p>
      <p>Đáp án đúng: <strong>{{ answerFor(question.id, answers)?.correctAnswerText || question.correctAnswer }}</strong></p>
      <small>{{ question.explanationVi }}</small>
    </article>
  </div>
</template>
