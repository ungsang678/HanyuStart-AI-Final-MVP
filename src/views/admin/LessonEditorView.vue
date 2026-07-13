<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import AdminPageHeader from '../../components/admin/AdminPageHeader.vue'
import ImagePicker from '../../components/image/ImagePicker.vue'
import AppButton from '../../components/ui/AppButton.vue'
import AppModal from '../../components/ui/AppModal.vue'
import { LEARNING_LEVELS, LEARNING_STATUSES, QUESTION_SKILL_TYPES, QUESTION_TYPES, QUESTION_USAGE } from '../../constants/learning'
import { useToast } from '../../composables/useToast'
import { useAdminCmsStore } from '../../stores/admin-cms.store'

const tabs = [
  'Basic Info',
  'Vocabulary',
  'Sentence Patterns',
  'Dialogues',
  'Practice/Quiz Questions',
  'Images',
  'Preview',
]

const route = useRoute()
const router = useRouter()
const toast = useToast()
const adminCmsStore = useAdminCmsStore()

const activeTab = ref(tabs[0])
const notice = ref('')
const itemModalOpen = ref(false)
const editingItem = ref(null)
const pendingDelete = ref(null)
const itemNotice = ref('')

const isNew = computed(() => route.path.endsWith('/new'))
const lessonId = computed(() => (isNew.value ? '' : String(route.params.lessonId || '')))
const currentLessonId = computed(() => adminCmsStore.currentLesson?.id || lessonId.value)
const hasPersistedLesson = computed(() => Boolean(currentLessonId.value))

const lessonForm = reactive({
  topicId: '',
  titleVi: '',
  titleHanzi: '',
  pinyin: '',
  descriptionVi: '',
  summaryVi: '',
  level: LEARNING_LEVELS.BEGINNER,
  status: LEARNING_STATUSES.DRAFT,
  sortOrder: 0,
  estimatedMinutes: 10,
  tags: '',
  objectives: '',
  coverImageSource: null,
})

const itemDraft = reactive({
  hanzi: '',
  pinyin: '',
  meaningVi: '',
  wordType: 'word',
  exampleHanzi: '',
  examplePinyin: '',
  exampleMeaningVi: '',
  patternHanzi: '',
  patternPinyin: '',
  explanationVi: '',
  speaker: 'A',
  speakerLabelVi: '',
  lineHanzi: '',
  linePinyin: '',
  lineMeaningVi: '',
  type: QUESTION_TYPES.MULTIPLE_CHOICE,
  skillType: QUESTION_SKILL_TYPES.VOCABULARY,
  usage: [QUESTION_USAGE.PRACTICE],
  promptVi: '',
  promptHanzi: '',
  promptPinyin: '',
  optionsText: '',
  correctAnswerText: '',
  imageSource: null,
  sortOrder: 0,
})

const contentItems = computed(() => {
  if (activeTab.value === 'Vocabulary') return adminCmsStore.currentLessonContent.vocabularies
  if (activeTab.value === 'Sentence Patterns') return adminCmsStore.currentLessonContent.sentencePatterns
  if (activeTab.value === 'Dialogues') return adminCmsStore.currentLessonContent.dialogues
  if (activeTab.value === 'Practice/Quiz Questions') return adminCmsStore.currentLessonContent.practiceQuestions
  return []
})

const canManageContent = computed(() => [
  'Vocabulary',
  'Sentence Patterns',
  'Dialogues',
  'Practice/Quiz Questions',
].includes(activeTab.value))

const modalTitle = computed(() => `${editingItem.value ? 'Edit' : 'Add'} ${activeTab.value}`)

function hydrateLessonForm(lesson) {
  Object.assign(lessonForm, {
    topicId: lesson?.topicId || adminCmsStore.topics[0]?.id || '',
    titleVi: lesson?.titleVi || '',
    titleHanzi: lesson?.titleHanzi || '',
    pinyin: lesson?.pinyin || '',
    descriptionVi: lesson?.descriptionVi || '',
    summaryVi: lesson?.summaryVi || '',
    level: lesson?.level || LEARNING_LEVELS.BEGINNER,
    status: lesson?.contentStatus || lesson?.status || LEARNING_STATUSES.DRAFT,
    sortOrder: lesson?.sortOrder || adminCmsStore.lessons.length + 1,
    estimatedMinutes: lesson?.estimatedMinutes || 10,
    tags: Array.isArray(lesson?.tags) ? lesson.tags.join(', ') : '',
    objectives: Array.isArray(lesson?.objectives) ? lesson.objectives.join('\n') : '',
    coverImageSource: lesson?.coverImageSource || null,
  })
}

async function loadPage() {
  notice.value = ''
  try {
    await Promise.all([
      adminCmsStore.fetchTopics({ includeArchived: true }),
      adminCmsStore.fetchLessons({ includeArchived: true }),
    ])

    if (isNew.value) {
      adminCmsStore.clearCurrentLesson()
      hydrateLessonForm(null)
    } else {
      await adminCmsStore.fetchLessonContent(lessonId.value)
      hydrateLessonForm(adminCmsStore.currentLesson)
    }
  } catch (error) {
    toast.error('Khong tai duoc editor', error.message)
  }
}

async function saveLesson() {
  notice.value = ''

  try {
    const lesson = await adminCmsStore.saveLesson(currentLessonId.value, lessonForm)
    notice.value = 'Da luu Basic Info vao Firestore.'
    toast.success('Da luu lesson', lesson.titleVi)

    if (isNew.value) {
      await router.replace(`/admin/lessons/${lesson.id}/edit`)
    }
  } catch (error) {
    notice.value = error.message
    toast.error('Khong luu duoc lesson', error.message)
  }
}

function resetItemDraft() {
  Object.assign(itemDraft, {
    hanzi: '',
    pinyin: '',
    meaningVi: '',
    wordType: 'word',
    exampleHanzi: '',
    examplePinyin: '',
    exampleMeaningVi: '',
    patternHanzi: '',
    patternPinyin: '',
    explanationVi: '',
    speaker: 'A',
    speakerLabelVi: '',
    lineHanzi: '',
    linePinyin: '',
    lineMeaningVi: '',
    type: QUESTION_TYPES.MULTIPLE_CHOICE,
    skillType: QUESTION_SKILL_TYPES.VOCABULARY,
    usage: [QUESTION_USAGE.PRACTICE],
    promptVi: '',
    promptHanzi: '',
    promptPinyin: '',
    optionsText: '',
    correctAnswerText: '',
    imageSource: null,
    sortOrder: contentItems.value.length + 1,
  })
  itemNotice.value = ''
}

function openCreateItem() {
  if (!hasPersistedLesson.value) {
    toast.warning('Can luu Basic Info truoc', 'Hay tao lesson truoc khi them noi dung.')
    return
  }
  editingItem.value = null
  resetItemDraft()
  itemModalOpen.value = true
}

function examplesFromDraft() {
  if (!itemDraft.exampleHanzi && !itemDraft.examplePinyin && !itemDraft.exampleMeaningVi) return []
  return [{
    hanzi: itemDraft.exampleHanzi,
    pinyin: itemDraft.examplePinyin,
    meaningVi: itemDraft.exampleMeaningVi,
  }]
}

function textToLines(value) {
  return String(value || '')
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function openEditItem(item) {
  editingItem.value = item
  resetItemDraft()

  if (activeTab.value === 'Vocabulary') {
    Object.assign(itemDraft, {
      hanzi: item.hanzi,
      pinyin: item.pinyin,
      meaningVi: item.meaningVi,
      wordType: item.wordType || 'word',
      exampleHanzi: item.examples?.[0]?.hanzi || item.exampleHanzi || '',
      examplePinyin: item.examples?.[0]?.pinyin || item.examplePinyin || '',
      exampleMeaningVi: item.examples?.[0]?.meaningVi || item.exampleMeaningVi || '',
      imageSource: item.imageSource,
      sortOrder: item.sortOrder,
    })
  } else if (activeTab.value === 'Sentence Patterns') {
    Object.assign(itemDraft, {
      patternHanzi: item.patternHanzi,
      patternPinyin: item.patternPinyin,
      meaningVi: item.meaningVi,
      explanationVi: item.explanationVi,
      exampleHanzi: item.examples?.[0]?.hanzi || '',
      examplePinyin: item.examples?.[0]?.pinyin || '',
      exampleMeaningVi: item.examples?.[0]?.meaningVi || '',
      sortOrder: item.sortOrder,
    })
  } else if (activeTab.value === 'Dialogues') {
    Object.assign(itemDraft, {
      speaker: item.speaker,
      speakerLabelVi: item.speakerLabelVi,
      lineHanzi: item.lineHanzi,
      linePinyin: item.linePinyin,
      lineMeaningVi: item.lineMeaningVi,
      sortOrder: item.sortOrder,
    })
  } else {
    Object.assign(itemDraft, {
      type: item.type,
      skillType: item.skillType,
      usage: item.usage,
      promptVi: item.promptVi,
      promptHanzi: item.promptHanzi,
      promptPinyin: item.promptPinyin,
      optionsText: Array.isArray(item.options) ? item.options.join('\n') : '',
      correctAnswerText: Array.isArray(item.correctAnswer) ? item.correctAnswer.join('\n') : item.correctAnswer || '',
      explanationVi: item.explanationVi,
      imageSource: item.imageSource,
      sortOrder: item.sortOrder,
    })
  }

  itemModalOpen.value = true
}

function payloadForActiveTab() {
  if (activeTab.value === 'Vocabulary') {
    return {
      hanzi: itemDraft.hanzi,
      pinyin: itemDraft.pinyin,
      meaningVi: itemDraft.meaningVi,
      wordType: itemDraft.wordType,
      examples: examplesFromDraft(),
      imageSource: itemDraft.imageSource,
      sortOrder: itemDraft.sortOrder,
    }
  }

  if (activeTab.value === 'Sentence Patterns') {
    return {
      patternHanzi: itemDraft.patternHanzi,
      patternPinyin: itemDraft.patternPinyin,
      meaningVi: itemDraft.meaningVi,
      explanationVi: itemDraft.explanationVi,
      examples: examplesFromDraft(),
      sortOrder: itemDraft.sortOrder,
    }
  }

  if (activeTab.value === 'Dialogues') {
    return {
      speaker: itemDraft.speaker,
      speakerLabelVi: itemDraft.speakerLabelVi,
      lineHanzi: itemDraft.lineHanzi,
      linePinyin: itemDraft.linePinyin,
      lineMeaningVi: itemDraft.lineMeaningVi,
      sortOrder: itemDraft.sortOrder,
    }
  }

  return {
    type: itemDraft.type,
    skillType: itemDraft.skillType,
    usage: itemDraft.usage,
    promptVi: itemDraft.promptVi,
    promptHanzi: itemDraft.promptHanzi,
    promptPinyin: itemDraft.promptPinyin,
    options: textToLines(itemDraft.optionsText),
    correctAnswer: itemDraft.type === QUESTION_TYPES.SENTENCE_ORDER
      ? textToLines(itemDraft.correctAnswerText)
      : itemDraft.correctAnswerText.trim(),
    explanationVi: itemDraft.explanationVi,
    imageSource: itemDraft.imageSource,
    sortOrder: itemDraft.sortOrder,
  }
}

async function saveItem() {
  itemNotice.value = ''
  const id = editingItem.value?.id || ''

  try {
    if (activeTab.value === 'Vocabulary') {
      await adminCmsStore.saveVocabulary(currentLessonId.value, id, payloadForActiveTab())
    } else if (activeTab.value === 'Sentence Patterns') {
      await adminCmsStore.saveSentencePattern(currentLessonId.value, id, payloadForActiveTab())
    } else if (activeTab.value === 'Dialogues') {
      await adminCmsStore.saveDialogue(currentLessonId.value, id, payloadForActiveTab())
    } else {
      await adminCmsStore.savePracticeQuestion(currentLessonId.value, id, payloadForActiveTab())
    }

    toast.success('Da luu noi dung', activeTab.value)
    itemModalOpen.value = false
  } catch (error) {
    itemNotice.value = error.message
    toast.error('Khong luu duoc noi dung', error.message)
  }
}

function requestDeleteItem(item) {
  pendingDelete.value = {
    item,
    tab: activeTab.value,
  }
}

async function confirmDeleteItem() {
  if (!pendingDelete.value) return

  const { item, tab } = pendingDelete.value
  try {
    if (tab === 'Vocabulary') await adminCmsStore.deleteVocabulary(currentLessonId.value, item.id)
    else if (tab === 'Sentence Patterns') await adminCmsStore.deleteSentencePattern(currentLessonId.value, item.id)
    else if (tab === 'Dialogues') await adminCmsStore.deleteDialogue(currentLessonId.value, item.id)
    else await adminCmsStore.deletePracticeQuestion(currentLessonId.value, item.id)

    pendingDelete.value = null
    toast.success('Da xoa item', tab)
  } catch (error) {
    toast.error('Khong xoa duoc item', error.message)
  }
}

async function validateForPublish() {
  if (!hasPersistedLesson.value) return
  const result = await adminCmsStore.validateCurrentLessonForPublish(currentLessonId.value)
  notice.value = result.valid ? 'Lesson du dieu kien publish.' : result.errors.join(' ')
}

watch(lessonId, loadPage)
onMounted(loadPage)
</script>

<template>
  <section class="admin-page">
    <AdminPageHeader
      :title="isNew ? 'New lesson' : `Edit ${lessonForm.titleVi || currentLessonId}`"
      description="Service-backed lesson editor for basic info, content blocks, media and preview validation."
    />

    <div class="admin-editor-tabs">
      <button
        v-for="tab in tabs"
        :key="tab"
        type="button"
        :class="{ 'is-active': activeTab === tab }"
        @click="activeTab = tab"
      >
        {{ tab }}
      </button>
    </div>

    <section class="admin-editor-card">
      <div class="admin-editor-card__head">
        <h2>{{ activeTab }}</h2>
        <AppButton v-if="canManageContent" type="button" size="sm" @click="openCreateItem">Add item</AppButton>
      </div>

      <div v-if="activeTab === 'Basic Info'" class="admin-editor-grid">
        <label class="admin-field">
          <span>Topic</span>
          <select v-model="lessonForm.topicId">
            <option value="">Choose topic</option>
            <option v-for="topic in adminCmsStore.topics" :key="topic.id" :value="topic.id">{{ topic.titleVi }}</option>
          </select>
        </label>
        <label class="admin-field">
          <span>Vietnamese title</span>
          <input v-model="lessonForm.titleVi" type="text" />
        </label>
        <label class="admin-field">
          <span>Hanzi title</span>
          <input v-model="lessonForm.titleHanzi" type="text" />
        </label>
        <label class="admin-field">
          <span>Pinyin</span>
          <input v-model="lessonForm.pinyin" type="text" />
        </label>
        <label class="admin-field">
          <span>Description</span>
          <textarea v-model="lessonForm.descriptionVi" rows="3"></textarea>
        </label>
        <label class="admin-field">
          <span>Summary</span>
          <textarea v-model="lessonForm.summaryVi" rows="3"></textarea>
        </label>
        <label class="admin-field">
          <span>Estimated minutes</span>
          <input v-model.number="lessonForm.estimatedMinutes" type="number" min="0" />
        </label>
        <label class="admin-field">
          <span>Sort order</span>
          <input v-model.number="lessonForm.sortOrder" type="number" min="0" />
        </label>
        <label class="admin-field">
          <span>Tags</span>
          <input v-model="lessonForm.tags" type="text" placeholder="family, beginner" />
        </label>
        <label class="admin-field">
          <span>Objectives</span>
          <textarea v-model="lessonForm.objectives" rows="3" placeholder="One objective per line"></textarea>
        </label>
        <div class="admin-field">
          <span>Cover image</span>
          <ImagePicker v-model="lessonForm.coverImageSource" variant="card" />
        </div>
      </div>

      <div v-else-if="activeTab === 'Images'" class="admin-editor-grid">
        <div class="admin-field">
          <span>Lesson cover image</span>
          <ImagePicker v-model="lessonForm.coverImageSource" variant="card" />
        </div>
        <article class="admin-panel">
          <h2>Image reference only</h2>
          <p>Firestore stores imageSource metadata, not dataUrl/base64 image payload.</p>
        </article>
      </div>

      <div v-else-if="activeTab === 'Preview'" class="admin-card-grid">
        <article class="admin-panel">
          <h2>{{ lessonForm.titleVi || 'Unsaved lesson' }}</h2>
          <p>{{ lessonForm.titleHanzi }} · {{ lessonForm.pinyin }}</p>
          <p>{{ lessonForm.summaryVi || lessonForm.descriptionVi }}</p>
          <p>{{ adminCmsStore.currentLessonContent.vocabularies.length }} vocab · {{ adminCmsStore.currentLessonContent.practiceQuestions.length }} questions</p>
          <div class="admin-row-actions">
            <AppButton type="button" variant="secondary" @click="validateForPublish">Validate publish</AppButton>
            <AppButton v-if="hasPersistedLesson" :to="`/admin/lessons/${currentLessonId}/preview`" variant="secondary">
              Open preview
            </AppButton>
          </div>
        </article>
        <article v-if="adminCmsStore.publishValidation" class="admin-panel">
          <h2>Publish checklist</h2>
          <p>{{ adminCmsStore.publishValidation.valid ? 'Ready to publish.' : 'Needs fixes before publish.' }}</p>
          <ul>
            <li v-for="error in adminCmsStore.publishValidation.errors" :key="error">{{ error }}</li>
          </ul>
        </article>
      </div>

      <div v-else class="admin-card-grid">
        <article v-for="item in contentItems" :key="item.id" class="admin-panel">
          <h2 v-if="activeTab === 'Vocabulary'">{{ item.hanzi }} · {{ item.pinyin }}</h2>
          <h2 v-else-if="activeTab === 'Sentence Patterns'">{{ item.patternHanzi }}</h2>
          <h2 v-else-if="activeTab === 'Dialogues'">{{ item.speaker }} · {{ item.lineHanzi }}</h2>
          <h2 v-else>{{ item.promptVi }}</h2>
          <p v-if="activeTab === 'Vocabulary'">{{ item.meaningVi }}</p>
          <p v-else-if="activeTab === 'Sentence Patterns'">{{ item.meaningVi }}</p>
          <p v-else-if="activeTab === 'Dialogues'">{{ item.lineMeaningVi }}</p>
          <p v-else>{{ item.type }} · {{ item.usage.join(', ') }}</p>
          <small>Sort: {{ item.sortOrder }}</small>
          <div class="admin-row-actions">
            <button type="button" @click="openEditItem(item)">Edit</button>
            <button type="button" @click="requestDeleteItem(item)">Delete</button>
          </div>
        </article>
      </div>

      <div class="admin-row-actions">
        <AppButton type="button" :disabled="adminCmsStore.isSaving" @click="saveLesson">
          {{ adminCmsStore.isSaving ? 'Saving...' : 'Save Basic Info' }}
        </AppButton>
        <AppButton v-if="hasPersistedLesson" :to="`/admin/lessons/${currentLessonId}/preview`" variant="secondary">
          Preview
        </AppButton>
      </div>
      <p v-if="notice" class="admin-action-note" role="status">{{ notice }}</p>
    </section>

    <AppModal :open="itemModalOpen" :title="modalTitle" description="Saved directly to Firestore." @close="itemModalOpen = false">
      <div class="admin-form-stack">
        <template v-if="activeTab === 'Vocabulary'">
          <label class="admin-field"><span>Hanzi</span><input v-model="itemDraft.hanzi" type="text" /></label>
          <label class="admin-field"><span>Pinyin</span><input v-model="itemDraft.pinyin" type="text" /></label>
          <label class="admin-field"><span>Meaning VI</span><input v-model="itemDraft.meaningVi" type="text" /></label>
          <label class="admin-field"><span>Word type</span><input v-model="itemDraft.wordType" type="text" /></label>
          <label class="admin-field"><span>Example Hanzi</span><input v-model="itemDraft.exampleHanzi" type="text" /></label>
          <label class="admin-field"><span>Example pinyin</span><input v-model="itemDraft.examplePinyin" type="text" /></label>
          <label class="admin-field"><span>Example meaning</span><input v-model="itemDraft.exampleMeaningVi" type="text" /></label>
          <div class="admin-field"><span>Image</span><ImagePicker v-model="itemDraft.imageSource" variant="card" /></div>
        </template>

        <template v-else-if="activeTab === 'Sentence Patterns'">
          <label class="admin-field"><span>Pattern Hanzi</span><input v-model="itemDraft.patternHanzi" type="text" /></label>
          <label class="admin-field"><span>Pattern pinyin</span><input v-model="itemDraft.patternPinyin" type="text" /></label>
          <label class="admin-field"><span>Meaning VI</span><input v-model="itemDraft.meaningVi" type="text" /></label>
          <label class="admin-field"><span>Explanation VI</span><textarea v-model="itemDraft.explanationVi" rows="3"></textarea></label>
          <label class="admin-field"><span>Example Hanzi</span><input v-model="itemDraft.exampleHanzi" type="text" /></label>
          <label class="admin-field"><span>Example pinyin</span><input v-model="itemDraft.examplePinyin" type="text" /></label>
          <label class="admin-field"><span>Example meaning</span><input v-model="itemDraft.exampleMeaningVi" type="text" /></label>
        </template>

        <template v-else-if="activeTab === 'Dialogues'">
          <label class="admin-field"><span>Speaker</span><input v-model="itemDraft.speaker" type="text" /></label>
          <label class="admin-field"><span>Speaker label VI</span><input v-model="itemDraft.speakerLabelVi" type="text" /></label>
          <label class="admin-field"><span>Line Hanzi</span><input v-model="itemDraft.lineHanzi" type="text" /></label>
          <label class="admin-field"><span>Line pinyin</span><input v-model="itemDraft.linePinyin" type="text" /></label>
          <label class="admin-field"><span>Line meaning VI</span><input v-model="itemDraft.lineMeaningVi" type="text" /></label>
        </template>

        <template v-else>
          <label class="admin-field">
            <span>Type</span>
            <select v-model="itemDraft.type">
              <option value="multiple_choice">multiple_choice</option>
              <option value="fill_blank">fill_blank</option>
              <option value="sentence_order">sentence_order</option>
              <option value="listening_choice">listening_choice</option>
            </select>
          </label>
          <label class="admin-field">
            <span>Skill type</span>
            <select v-model="itemDraft.skillType">
              <option value="vocabulary">vocabulary</option>
              <option value="pattern">pattern</option>
              <option value="dialogue">dialogue</option>
              <option value="listening">listening</option>
              <option value="reading">reading</option>
            </select>
          </label>
          <div class="admin-field">
            <span>Usage</span>
            <label><input v-model="itemDraft.usage" type="checkbox" value="practice" /> practice</label>
            <label><input v-model="itemDraft.usage" type="checkbox" value="quiz" /> quiz</label>
          </div>
          <label class="admin-field"><span>Prompt VI</span><textarea v-model="itemDraft.promptVi" rows="3"></textarea></label>
          <label class="admin-field"><span>Prompt Hanzi</span><input v-model="itemDraft.promptHanzi" type="text" /></label>
          <label class="admin-field"><span>Prompt pinyin</span><input v-model="itemDraft.promptPinyin" type="text" /></label>
          <label class="admin-field"><span>Options, one per line</span><textarea v-model="itemDraft.optionsText" rows="4"></textarea></label>
          <label class="admin-field"><span>Correct answer</span><textarea v-model="itemDraft.correctAnswerText" rows="3"></textarea></label>
          <label class="admin-field"><span>Explanation VI</span><textarea v-model="itemDraft.explanationVi" rows="3"></textarea></label>
          <div class="admin-field"><span>Question image</span><ImagePicker v-model="itemDraft.imageSource" variant="card" /></div>
        </template>

        <label class="admin-field">
          <span>Sort order</span>
          <input v-model.number="itemDraft.sortOrder" type="number" min="0" />
        </label>
        <p v-if="itemNotice" class="admin-action-note admin-action-note--error" role="status">{{ itemNotice }}</p>
      </div>

      <template #footer>
        <AppButton type="button" variant="secondary" @click="itemModalOpen = false">Cancel</AppButton>
        <AppButton type="button" :disabled="adminCmsStore.isSaving" @click="saveItem">Save item</AppButton>
      </template>
    </AppModal>

    <AppModal
      :open="Boolean(pendingDelete)"
      :title="pendingDelete ? `Delete ${pendingDelete.tab} item?` : 'Delete item?'"
      description="This removes the subcollection document and recalculates counts."
      @close="pendingDelete = null"
    >
      <template #footer>
        <AppButton type="button" variant="secondary" @click="pendingDelete = null">Cancel</AppButton>
        <AppButton type="button" @click="confirmDeleteItem">Delete</AppButton>
      </template>
    </AppModal>
  </section>
</template>
