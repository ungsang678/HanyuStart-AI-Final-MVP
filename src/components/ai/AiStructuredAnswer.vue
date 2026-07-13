<script setup>
import { computed } from 'vue'

const props = defineProps({
  answer: {
    type: Object,
    required: true,
  },
})

const cards = computed(() => props.answer.cards || props.answer.items || [])
const examples = computed(() => props.answer.examples || [])
const dialogue = computed(() => props.answer.dialogue || [])
const tips = computed(() => props.answer.tips || [])
const steps = computed(() => props.answer.steps || [])
const correction = computed(() => props.answer.correction || null)
const intro = computed(() => props.answer.intro || props.answer.summaryVi || '')


function getExampleKey(example, index) {
  return `${example.hanzi || example.zh || example.pinyin || example.vi || example.meaningVi || index}-${index}`
}

function getDialogueKey(line, index) {
  return `${line.speaker || ''}-${line.hanzi || line.zh || ''}-${line.pinyin || ''}-${index}`
}
</script>

<template>
  <div class="ai-structured-answer">
    <p v-if="answer.typeLabel" class="ai-answer-kicker">{{ answer.typeLabel }}</p>
    <h2 v-if="answer.title">{{ answer.title }}</h2>
    <p v-if="intro">{{ intro }}</p>

    <p v-if="answer.directAnswer" class="ai-answer-direct">{{ answer.directAnswer }}</p>
    <p v-if="answer.naturalChinese" class="ai-answer-natural">
      <strong>{{ answer.naturalChinese }}</strong>
    </p>
    <p v-if="answer.pinyin" class="ai-answer-pinyin">{{ answer.pinyin }}</p>

    <ul v-if="answer.explanation && answer.explanation.length" class="ai-explanation-list">
      <li v-for="(item, idx) in answer.explanation" :key="idx">{{ item }}</li>
    </ul>

    <div v-if="answer.vocabulary && answer.vocabulary.length" class="ai-vocabulary-list">
      <article v-for="(word, idx) in answer.vocabulary" :key="idx" class="ai-answer-row">
        <strong>{{ word.hanzi }}</strong>
        <span v-if="word.pinyin">{{ word.pinyin }}</span>
        <p v-if="word.meaningVi">{{ word.meaningVi }}</p>
      </article>
    </div>

    <div v-if="cards.length" class="ai-answer-list">
      <article v-for="card in cards" :key="`${card.label}-${card.value}`" class="ai-answer-row">
        <span v-if="card.label">{{ card.label }}</span>
        <strong v-if="card.value">{{ card.value }}</strong>
        <p v-if="card.detail">{{ card.detail }}</p>
        <small v-if="card.noteVi">{{ card.noteVi }}</small>
      </article>
    </div>

    <div v-if="examples.length" class="ai-example-list">
      <article v-for="(example, index) in examples" :key="getExampleKey(example, index)" class="ai-answer-row">
        <strong v-if="example.hanzi || example.zh">{{ example.hanzi || example.zh }}</strong>
        <span v-if="example.pinyin">{{ example.pinyin }}</span>
        <p v-if="example.meaningVi || example.vi">{{ example.meaningVi || example.vi }}</p>
      </article>
    </div>

    <div v-if="dialogue.length" class="ai-dialogue-list">
      <article v-for="(line, index) in dialogue" :key="getDialogueKey(line, index)" class="ai-dialogue-line">
        <span>{{ line.speaker || index + 1 }}</span>
        <div>
          <strong v-if="line.hanzi || line.zh">{{ line.hanzi || line.zh }}</strong>
          <small v-if="line.pinyin">{{ line.pinyin }}</small>
          <p v-if="line.meaningVi || line.vi">{{ line.meaningVi || line.vi }}</p>
        </div>
      </article>
    </div>

    <div v-if="correction" class="ai-correction-block">
      <p v-if="correction.originalHanzi">
        <span>Câu gốc</span>
        <strong>{{ correction.originalHanzi }}</strong>
      </p>
      <p v-if="correction.correctedHanzi">
        <span>Câu đúng</span>
        <strong>{{ correction.correctedHanzi }}</strong>
      </p>
      <small v-if="correction.pinyin">{{ correction.pinyin }}</small>
      <p v-if="correction.explanationVi">{{ correction.explanationVi }}</p>
    </div>

    <ol v-if="steps.length" class="ai-step-list">
      <li v-for="step in steps" :key="`${step.titleVi}-${step.detailVi}`">
        <strong v-if="step.titleVi">{{ step.titleVi }}</strong>
        <span v-if="step.detailVi">{{ step.detailVi }}</span>
      </li>
    </ol>

    <ul v-if="tips.length" class="ai-tip-list">
      <li v-for="tip in tips" :key="tip">{{ tip }}</li>
    </ul>

    <p v-if="answer.sourceLabel" class="ai-source-label">{{ answer.sourceLabel }}</p>
    <span v-if="answer.aiDraft" class="ai-draft-badge">AI gợi ý · Chờ duyệt</span>
    <p v-if="answer.followUp" class="ai-follow-up">{{ answer.followUp }}</p>
  </div>
</template>

