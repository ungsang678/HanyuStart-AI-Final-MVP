<script setup>
import { computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'

import LessonEditorHeader from '../../components/admin/lesson-editor/LessonEditorHeader.vue'
import DialogueCard from '../../components/learning/DialogueCard.vue'
import SentencePatternCard from '../../components/learning/SentencePatternCard.vue'
import VocabularyList from '../../components/learning/VocabularyList.vue'
import SmartImage from '../../components/image/SmartImage.vue'
import AppButton from '../../components/ui/AppButton.vue'
import {
  QUESTION_SKILL_TYPE_LABELS,
  QUESTION_TYPE_LABELS,
  QUESTION_USAGE_LABELS,
} from '../../constants/learning'
import { useToast } from '../../composables/useToast'
import { useAdminCmsStore } from '../../stores/admin-cms.store'

const route = useRoute()
const toast = useToast()
const adminCmsStore = useAdminCmsStore()
const lessonId = computed(() => String(route.params.lessonId || ''))
const lesson = computed(() => adminCmsStore.currentLessonContent.lesson)
const validation = computed(() => adminCmsStore.publishValidation)

const statusLabels = {
  draft: 'Bản nháp',
  published: 'Đã xuất bản',
  archived: 'Đã lưu trữ',
}

async function loadPreview() {
  try {
    await adminCmsStore.fetchLessonContent(lessonId.value)
    await adminCmsStore.validateCurrentLessonForPublish(lessonId.value)
  } catch (error) {
    toast.error('Không tải được bản xem trước', error.message)
  }
}

async function publishLesson() {
  try {
    const result = await adminCmsStore.validateCurrentLessonForPublish(lessonId.value)
    if (!result.valid) {
      toast.warning('Bài học chưa đủ điều kiện xuất bản', result.errors.join(' '))
      return
    }

    await adminCmsStore.changeLessonStatus(lesson.value, 'publish')
    await loadPreview()
    toast.success('Đã xuất bản bài học', lesson.value.titleVi)
  } catch (error) {
    toast.error('Không xuất bản được bài học', error.message)
  }
}

function answerText(question) {
  if (Array.isArray(question.correctAnswer)) return question.correctAnswer.join(' ')
  return question.correctAnswer || 'Chưa thiết lập'
}

onMounted(loadPreview)
</script>

<template>
  <section class="admin-page lesson-preview-page">
    <LessonEditorHeader
      :title="lesson ? `Xem trước: ${lesson.titleVi}` : 'Xem trước bài học'"
      description="Hiển thị dữ liệu Firestore hiện tại, kể cả bài học đang ở trạng thái nháp hoặc lưu trữ."
    >
      <template #actions>
        <AppButton v-if="lesson" :to="`/admin/lessons/${lesson.id}/edit`" variant="secondary">
          Quay lại chỉnh sửa
        </AppButton>
        <AppButton
          v-if="lesson && lesson.contentStatus !== 'published'"
          type="button"
          @click="publishLesson"
        >
          Xuất bản bài học
        </AppButton>
      </template>
    </LessonEditorHeader>

    <p v-if="adminCmsStore.isLoading" class="admin-action-note" role="status">
      Đang tải bản xem trước...
    </p>
    <p v-else-if="adminCmsStore.error" class="admin-action-note admin-action-note--error" role="alert">
      {{ adminCmsStore.error }}
    </p>

    <template v-if="lesson">
      <p v-if="lesson.contentStatus !== 'published'" class="admin-preview-banner">
        Đây là bản xem trước dành cho quản trị viên. Trạng thái hiện tại:
        <strong>{{ statusLabels[lesson.contentStatus] || lesson.contentStatus }}</strong>.
        Người học chưa thể truy cập bài học này.
      </p>

      <section class="lesson-detail-hero">
        <SmartImage :source="lesson.coverImageSource" />
        <div>
          <h1>{{ lesson.titleVi }}</h1>
          <p class="lesson-detail-hero__hanzi">{{ lesson.titleHanzi }} · {{ lesson.pinyin }}</p>
          <p>{{ lesson.descriptionVi || lesson.summaryVi }}</p>
        </div>
      </section>

      <section class="admin-panel lesson-preview-validation">
        <div>
          <h2>Kiểm tra điều kiện xuất bản</h2>
          <p>{{ validation?.valid
            ? 'Bài học đã đáp ứng các điều kiện dữ liệu tối thiểu.'
            : 'Bài học còn nội dung cần bổ sung trước khi xuất bản.' }}</p>
        </div>
        <span :class="{ 'is-valid': validation?.valid }">
          {{ validation?.valid ? 'Sẵn sàng' : 'Cần bổ sung' }}
        </span>
        <ul v-if="validation && !validation.valid">
          <li v-for="error in validation.errors" :key="error">{{ error }}</li>
        </ul>
      </section>

      <section class="admin-panel">
        <h2>Từ vựng</h2>
        <VocabularyList :vocabularies="adminCmsStore.currentLessonContent.vocabularies" />
      </section>

      <section class="admin-panel">
        <h2>Mẫu câu</h2>
        <div class="pattern-grid">
          <SentencePatternCard
            v-for="pattern in adminCmsStore.currentLessonContent.sentencePatterns"
            :key="pattern.id"
            :pattern="pattern"
          />
        </div>
      </section>

      <section class="admin-panel">
        <h2>Hội thoại</h2>
        <DialogueCard :dialogues="adminCmsStore.currentLessonContent.dialogues" />
      </section>

      <section class="admin-panel">
        <h2>Câu hỏi luyện tập &amp; Quiz</h2>
        <div class="lesson-preview-question-list">
          <article
            v-for="question in adminCmsStore.currentLessonContent.practiceQuestions"
            :key="question.id"
            class="lesson-preview-question"
          >
            <div>
              <strong>{{ question.promptVi }}</strong>
              <p v-if="question.promptHanzi || question.promptPinyin">
                {{ question.promptHanzi }}
                <span v-if="question.promptPinyin">[{{ question.promptPinyin }}]</span>
              </p>
            </div>

            <div class="lesson-preview-question__badges">
              <span>{{ QUESTION_TYPE_LABELS[question.type] || question.type }}</span>
              <span>{{ QUESTION_SKILL_TYPE_LABELS[question.skillType] || question.skillType }}</span>
              <span v-for="usage in question.usage" :key="usage">
                {{ QUESTION_USAGE_LABELS[usage] || usage }}
              </span>
            </div>

            <small>Đáp án: {{ answerText(question) }}</small>
          </article>
        </div>
      </section>
    </template>
  </section>
</template>

<style scoped>
.lesson-preview-page {
  display: grid;
  gap: 18px;
}

.lesson-preview-validation {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: start;
  gap: 12px 18px;
}

.lesson-preview-validation h2,
.lesson-preview-validation p {
  margin: 0;
}

.lesson-preview-validation p {
  margin-top: 6px;
  color: #687c90;
}

.lesson-preview-validation > span {
  padding: 7px 10px;
  border-radius: 999px;
  background: #fff1df;
  color: #925e1b;
  font-size: 0.78rem;
  font-weight: 800;
}

.lesson-preview-validation > span.is-valid {
  background: #e9f8f1;
  color: #2c7352;
}

.lesson-preview-validation ul {
  grid-column: 1 / -1;
  margin: 4px 0 0;
}

.lesson-preview-question-list {
  display: grid;
  gap: 10px;
}

.lesson-preview-question {
  display: grid;
  gap: 9px;
  padding: 15px;
  border: 1px solid #d5e6f5;
  border-radius: 14px;
  background: #fff;
}

.lesson-preview-question p {
  margin: 6px 0 0;
  color: #4e667d;
}

.lesson-preview-question p span {
  color: #728293;
}

.lesson-preview-question__badges {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}

.lesson-preview-question__badges span {
  padding: 5px 8px;
  border-radius: 999px;
  background: #eef4fa;
  color: #42617d;
  font-size: 0.74rem;
  font-weight: 700;
}

.lesson-preview-question small {
  color: #718294;
}

@media (max-width: 680px) {
  .lesson-preview-validation {
    grid-template-columns: 1fr;
  }

  .lesson-preview-validation > span {
    justify-self: start;
  }

  .lesson-preview-validation ul {
    grid-column: 1;
  }
}
</style>
