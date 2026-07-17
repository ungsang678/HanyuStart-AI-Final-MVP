<script setup>
import { computed } from 'vue'
import { BookOpenCheck, CircleAlert, GraduationCap, Volume2 } from 'lucide-vue-next'

const props = defineProps({ answer: { type: Object, required: true } })
const emit = defineEmits(['practice'])

const sourceLabels = {
  official_firestore: 'Nội dung đã duyệt',
  bundled_knowledge: 'Nội dung đã duyệt',
  pending_draft: 'AI gợi ý — Chưa kiểm duyệt',
  cloudflare_workers_ai: 'AI gợi ý — Chưa kiểm duyệt',
  safe_fallback: 'Câu trả lời giới hạn',
  none: 'Không tìm thấy dữ liệu phù hợp',
}

const wordTypeLabels = Object.freeze({
  noun: 'Danh từ',
  verb: 'Động từ',
  adjective: 'Tính từ',
  adverb: 'Trạng từ',
  phrase: 'Cụm từ',
  other: 'Khác',
})

const learnerSafeValidationStatuses = new Set([
  'valid',
  'not_applicable',
])

const findCard = (label) => (props.answer.cards || []).find((card) => card.label === label)?.value || ''
const vocabulary = computed(() => props.answer.data?.vocabulary || props.answer.data?.draft || {})
const grammar = computed(() => props.answer.data?.grammarPattern || {})
const isVocabulary = computed(() => ['vocabulary', 'hanzi'].includes(props.answer.type))
const isTranslation = computed(() => props.answer.type === 'translation')
const isGrammar = computed(() => props.answer.type === 'grammar')
const trustLabel = computed(() => sourceLabels[props.answer.source] || 'Không tìm thấy dữ liệu phù hợp')
const isAiSuggestion = computed(() => ['pending_draft', 'cloudflare_workers_ai'].includes(props.answer.source))
const hanzi = computed(() => vocabulary.value.hanzi || vocabulary.value.char || findCard('Hanzi') || findCard('Chữ Hán'))
const pinyin = computed(() => vocabulary.value.pinyin || findCard('Pinyin'))
const meaning = computed(() => vocabulary.value.meaningVi || vocabulary.value.meaning || findCard('Nghĩa tiếng Việt') || findCard('Nghĩa'))
const examples = computed(() => props.answer.examples || vocabulary.value.examples || [])
const originalText = computed(() => findCard('Câu gốc') || props.answer.data?.sourceText || '')
const translatedText = computed(() => findCard('Bản dịch') || props.answer.data?.translated || props.answer.naturalChinese || props.answer.directAnswer || '')
const grammarStructure = computed(() => grammar.value.structure || grammar.value.pattern || findCard('Mẫu câu'))
const wordTypeLabel = computed(() => {
  const value = String(
    vocabulary.value.wordType
    || vocabulary.value.partOfSpeech
    || 'other',
  ).trim()
  const normalized = value.toLowerCase()

  return wordTypeLabels[normalized]
    || Object.values(wordTypeLabels).find((label) => label === value)
    || wordTypeLabels.other
})
const learnerValid = computed(() => {
  const validationStatus = props.answer.validation?.status

  return Boolean(
    props.answer.ok
    && !props.answer.clarificationRequired
    && !props.answer.clarification
    && ![
      'rejected',
      'timeout',
      'rate_limited',
      'offline',
      'error',
    ].includes(props.answer.status)
    && (
      !validationStatus
      || learnerSafeValidationStatuses.has(validationStatus)
    ),
  )
})
const canUseTts = computed(() => Boolean(
  learnerValid.value
  && hanzi.value
  && typeof globalThis.speechSynthesis?.speak === 'function'
  && typeof globalThis.SpeechSynthesisUtterance === 'function',
))

function pronounce() {
  const text = hanzi.value
  if (!canUseTts.value) return
  globalThis.speechSynthesis.cancel()
  const utterance = new globalThis.SpeechSynthesisUtterance(text)
  utterance.lang = 'zh-CN'
  globalThis.speechSynthesis.speak(utterance)
}
</script>

<template>
  <article
    class="panda-result-card"
    :class="`panda-result-card--${answer.status}`"
    data-testid="panda-result"
  >
    <header class="panda-result-card__header">
      <div>
        <p class="panda-result-card__eyebrow">Kết quả tra cứu</p>
        <h2>{{ answer.title }}</h2>
      </div>
      <span class="panda-result-card__trust">
        <BookOpenCheck v-if="answer.ok" :size="15" aria-hidden="true" />
        <CircleAlert v-else :size="15" aria-hidden="true" />
        {{ trustLabel }}
      </span>
    </header>

    <section v-if="isVocabulary" class="panda-result-card__vocabulary">
      <div class="panda-result-card__word">
        <strong>{{ hanzi || answer.title }}</strong>
        <div>
          <span>{{ pinyin }}</span>
          <button v-if="canUseTts" type="button" aria-label="Phát âm tiếng Trung" data-testid="panda-tts" @click="pronounce"><Volume2 :size="18" aria-hidden="true" /></button>
        </div>
      </div>
      <div class="panda-result-card__details">
        <p><span>Nghĩa</span><strong>{{ meaning || answer.answer }}</strong></p>
        <p><span>Từ loại</span><strong>{{ wordTypeLabel }}</strong></p>
      </div>
    </section>

    <section v-else-if="isTranslation" class="panda-result-card__translation">
      <p><span>Câu gốc</span><strong>{{ originalText || answer.meta?.candidate || 'Câu bạn đã nhập' }}</strong></p>
      <p><span>Câu dịch</span><strong>{{ translatedText || answer.answer }}</strong></p>
      <p v-if="answer.pinyin"><span>Pinyin</span><em>{{ answer.pinyin }}</em></p>
    </section>

    <section v-else-if="isGrammar" class="panda-result-card__grammar">
      <p><span>Cấu trúc</span><strong>{{ grammarStructure }}</strong></p>
      <p><span>Ý nghĩa</span><strong>{{ grammar.value.meaningVi || findCard('Ý nghĩa') }}</strong></p>
      <p v-if="grammar.value.explanationVi || findCard('Giải thích')"><span>Giải thích</span>{{ grammar.value.explanationVi || findCard('Giải thích') }}</p>
      <p v-if="grammar.value.commonMistakesVi?.length"><span>Lỗi thường gặp</span>{{ grammar.value.commonMistakesVi.join(' ') }}</p>
    </section>

    <section v-if="examples.length" class="panda-result-card__examples">
      <h3>Ví dụ</h3>
      <article v-for="(example, index) in examples" :key="`${example.zh || example.hanzi}-${index}`">
        <strong>{{ example.zh || example.hanzi }}</strong>
        <span v-if="example.pinyin">{{ example.pinyin }}</span>
        <p>{{ example.vi || example.meaningVi }}</p>
      </article>
    </section>

    <p v-if="isAiSuggestion" class="panda-result-card__review-note">Kết quả này do AI gợi ý và chưa được giáo viên kiểm duyệt.</p>

    <section v-if="answer.tips?.length" class="panda-result-card__tips">
      <h3>Lưu ý học</h3>
      <ul><li v-for="tip in answer.tips" :key="tip">{{ tip }}</li></ul>
    </section>

    <p v-if="!isVocabulary && !isTranslation && !isGrammar" class="panda-result-card__answer">{{ answer.answer || answer.intro }}</p>
    <button v-if="isGrammar && answer.ok" class="panda-result-card__practice" type="button" @click="emit('practice')"><GraduationCap :size="17" aria-hidden="true" /> Luyện mẫu câu này</button>
  </article>
</template>

<style scoped>
.panda-result-card { display: grid; gap: 16px; min-width: 0; border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: rgba(255,253,248,.98); padding: 16px; box-shadow: var(--shadow-card); }
.panda-result-card--fallback, .panda-result-card--rejected { border-color: rgba(180,35,24,.25); }
.panda-result-card__header { display: flex; flex-wrap: wrap; align-items: start; justify-content: space-between; gap: 10px; }
.panda-result-card__eyebrow, .panda-result-card h2, .panda-result-card h3, .panda-result-card p { margin: 0; }
.panda-result-card__eyebrow { color: #1E63B6; font-size: .78rem; font-weight: 900; }
.panda-result-card h2 { color: var(--color-ink); font-size: 1.15rem; line-height: 1.3; overflow-wrap: anywhere; }
.panda-result-card__trust { display: inline-flex; align-items: center; gap: 5px; border-radius: var(--radius-pill); background: rgba(75,170,116,.12); color: #23714B; padding: 5px 8px; font-size: .75rem; font-weight: 850; }
.panda-result-card__vocabulary { display: grid; grid-template-columns: minmax(0,1fr) minmax(180px,.72fr); gap: 16px; }
.panda-result-card__word { display: grid; align-content: start; gap: 6px; }
.panda-result-card__word > strong { color: var(--color-ink); font-size: clamp(2rem,9vw,3.4rem); line-height: 1; overflow-wrap: anywhere; }
.panda-result-card__word div { display: flex; align-items: center; gap: 7px; color: #1E63B6; font-size: 1rem; font-weight: 800; }
.panda-result-card__word button { display: inline-grid; width: 36px; height: 36px; place-items: center; border: 1px solid var(--color-border); border-radius: 50%; background: var(--color-surface); color: #1E63B6; cursor: pointer; }
.panda-result-card__details, .panda-result-card__translation, .panda-result-card__grammar { display: grid; gap: 10px; }
.panda-result-card__details p, .panda-result-card__translation p, .panda-result-card__grammar p { display: grid; gap: 3px; min-width: 0; border-left: 3px solid rgba(30,99,182,.24); padding-left: 10px; line-height: 1.5; overflow-wrap: anywhere; }
.panda-result-card__details span, .panda-result-card__translation span, .panda-result-card__grammar span { color: var(--color-muted); font-size: .76rem; font-weight: 800; }
.panda-result-card__examples, .panda-result-card__tips { display: grid; gap: 8px; }
.panda-result-card h3 { color: var(--color-ink); font-size: .92rem; }
.panda-result-card__examples article { display: grid; gap: 3px; border-radius: var(--radius-md); background: rgba(235,244,255,.54); padding: 10px; }
.panda-result-card__examples strong { color: var(--color-ink); font-size: 1rem; overflow-wrap: anywhere; }
.panda-result-card__examples span, .panda-result-card__examples p { color: var(--color-muted); line-height: 1.45; overflow-wrap: anywhere; }
.panda-result-card__tips ul { display: grid; gap: 5px; margin: 0; padding-left: 20px; color: var(--color-muted); line-height: 1.45; }
.panda-result-card__review-note { margin: 0; border: 1px solid rgba(216,168,76,.36); border-radius: var(--radius-sm); background: rgba(255,244,204,.56); color: #765114; padding: 10px 12px; line-height: 1.45; }
.panda-result-card__answer { color: var(--color-ink); line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
.panda-result-card__practice { display: inline-flex; width: fit-content; min-height: 44px; align-items: center; gap: 7px; border: 1px solid #1E63B6; border-radius: var(--radius-md); background: #1E63B6; color: #fff; padding: 10px 14px; font: inherit; font-weight: 850; cursor: pointer; }
@media (max-width: 560px) { .panda-result-card__vocabulary { grid-template-columns: 1fr; } .panda-result-card__practice { width: 100%; justify-content: center; } }
</style>
