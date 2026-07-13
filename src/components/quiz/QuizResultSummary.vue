<script setup>
import AppProgressBar from '../ui/AppProgressBar.vue'

defineProps({
  attempt: {
    type: Object,
    required: true,
  },
  summary: { type: Object, required: true },
  bestScore: { type: Number, default: 0 },
})
</script>

<template>
  <article class="quiz-result-summary" data-testid="quiz-result" :data-attempt-id="attempt.id">
    <div>
      <p class="app-eyebrow">Kết quả quiz</p>
      <h1>{{ attempt.score }} điểm</h1>
      <p>{{ summary.title }}</p>
    </div>

    <AppProgressBar :value="attempt.score" label="Điểm số" />

    <div class="quiz-result-summary__stats">
      <span><strong>{{ attempt.correctCount }}</strong> đúng</span>
      <span><strong>{{ attempt.incorrectCount }}</strong> cần ôn</span>
      <span><strong>{{ attempt.totalQuestions }}</strong> câu</span>
      <span><strong>{{ bestScore }}</strong> điểm tốt nhất</span>
    </div>

    <p>{{ summary.recommendation }}</p>
  </article>
</template>
