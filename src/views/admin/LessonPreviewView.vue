<script setup>
import { computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'

import AdminPageHeader from '../../components/admin/AdminPageHeader.vue'
import DialogueCard from '../../components/learning/DialogueCard.vue'
import SentencePatternCard from '../../components/learning/SentencePatternCard.vue'
import VocabularyList from '../../components/learning/VocabularyList.vue'
import SmartImage from '../../components/image/SmartImage.vue'
import AppButton from '../../components/ui/AppButton.vue'
import { useToast } from '../../composables/useToast'
import { useAdminCmsStore } from '../../stores/admin-cms.store'

const route = useRoute()
const toast = useToast()
const adminCmsStore = useAdminCmsStore()
const lessonId = computed(() => String(route.params.lessonId || ''))
const lesson = computed(() => adminCmsStore.currentLessonContent.lesson)
const validation = computed(() => adminCmsStore.publishValidation)

async function loadPreview() {
  try {
    await adminCmsStore.fetchLessonContent(lessonId.value)
    await adminCmsStore.validateCurrentLessonForPublish(lessonId.value)
  } catch (error) {
    toast.error('Khong tai duoc preview', error.message)
  }
}

async function publishLesson() {
  try {
    const result = await adminCmsStore.validateCurrentLessonForPublish(lessonId.value)
    if (!result.valid) {
      toast.warning('Lesson chua du dieu kien publish', result.errors.join(' '))
      return
    }
    await adminCmsStore.changeLessonStatus(lesson.value, 'publish')
    await loadPreview()
    toast.success('Da publish lesson', lesson.value.titleVi)
  } catch (error) {
    toast.error('Khong publish duoc lesson', error.message)
  }
}

onMounted(loadPreview)
</script>

<template>
  <section class="admin-page">
    <AdminPageHeader
      :title="lesson ? `Preview: ${lesson.titleVi}` : 'Preview lesson'"
      description="Preview loads current Firestore content, including draft or archived data for admin."
    >
      <template #actions>
        <AppButton v-if="lesson" :to="`/admin/lessons/${lesson.id}/edit`" variant="secondary">Back to editor</AppButton>
        <AppButton v-if="lesson && lesson.contentStatus !== 'published'" type="button" @click="publishLesson">
          Publish
        </AppButton>
      </template>
    </AdminPageHeader>

    <p v-if="adminCmsStore.isLoading" class="admin-action-note" role="status">Dang tai preview...</p>
    <p v-else-if="adminCmsStore.error" class="admin-action-note admin-action-note--error" role="alert">
      {{ adminCmsStore.error }}
    </p>

    <template v-if="lesson">
      <p v-if="lesson.contentStatus !== 'published'" class="admin-preview-banner">
        Admin preview: lesson status is {{ lesson.contentStatus }} and is hidden from learner pages.
      </p>

      <section class="lesson-detail-hero">
        <SmartImage :source="lesson.coverImageSource" />
        <div>
          <h1>{{ lesson.titleVi }}</h1>
          <p class="lesson-detail-hero__hanzi">{{ lesson.titleHanzi }} · {{ lesson.pinyin }}</p>
          <p>{{ lesson.descriptionVi || lesson.summaryVi }}</p>
        </div>
      </section>

      <section class="admin-panel">
        <h2>Publish validation</h2>
        <p>{{ validation?.valid ? 'Ready to publish.' : 'Needs fixes before publish.' }}</p>
        <ul v-if="validation && !validation.valid">
          <li v-for="error in validation.errors" :key="error">{{ error }}</li>
        </ul>
      </section>

      <section class="admin-panel">
        <h2>Vocabulary</h2>
        <VocabularyList :vocabularies="adminCmsStore.currentLessonContent.vocabularies" />
      </section>

      <section class="admin-panel">
        <h2>Sentence patterns</h2>
        <div class="pattern-grid">
          <SentencePatternCard
            v-for="pattern in adminCmsStore.currentLessonContent.sentencePatterns"
            :key="pattern.id"
            :pattern="pattern"
          />
        </div>
      </section>

      <section class="admin-panel">
        <h2>Dialogues</h2>
        <DialogueCard :dialogues="adminCmsStore.currentLessonContent.dialogues" />
      </section>

      <section class="admin-panel">
        <h2>Practice / Quiz questions</h2>
        <article
          v-for="question in adminCmsStore.currentLessonContent.practiceQuestions"
          :key="question.id"
          class="admin-activity-item"
        >
          <strong>{{ question.promptVi }}</strong>
          <span>{{ question.type }} · {{ question.usage.join(', ') }}</span>
        </article>
      </section>
    </template>
  </section>
</template>
