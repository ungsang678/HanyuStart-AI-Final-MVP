<script setup>
import { ref } from 'vue'
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Bot,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Languages,
  MessageCircle,
  PenLine,
} from 'lucide-vue-next'

import AppAssetIcon from '../../components/ui/AppAssetIcon.vue'
import AppBadge from '../../components/ui/AppBadge.vue'
import LessonPreviewCard from '../../components/learning/LessonPreviewCard.vue'
import LessonPreviewModal from '../../components/learning/LessonPreviewModal.vue'
import AppButton from '../../components/ui/AppButton.vue'
import { ASSETS } from '../../constants/assets'
import {
  aiTutorBenefits,
  landingFeatures,
  learningSteps,
  lessonPreviews,
} from '../../mocks/public.mock'

const selectedPreviewLesson = ref(null)

const heroBackgroundStyle = {
  '--hero-bg': `url(${ASSETS.backgrounds.webBanner})`,
  '--hero-mobile-bg': `url(${ASSETS.backgrounds.mobileBanner})`,
}

const aiTutorBackgroundStyle = {
  '--ai-tutor-bg': `url(${ASSETS.backgrounds.aiTutorSection})`,
}

const learningStepIcons = [
  BookOpen,
  Languages,
  MessageCircle,
  PenLine,
  MessageCircle,
  ClipboardCheck,
  BarChart3,
  BookOpen,
  Bot,
]

const learningFlowSteps = learningSteps.map((label, index) => ({
  label,
  icon: learningStepIcons[index] || BookOpen,
}))

const formatStepNumber = (index) => String(index + 1).padStart(2, '0')

function openLessonPreview(lesson) {
  selectedPreviewLesson.value = lesson
}

function closeLessonPreview() {
  selectedPreviewLesson.value = null
}
</script>

<template>
  <section class="landing-hero" :style="heroBackgroundStyle" aria-labelledby="landing-title">
    <div class="landing-hero__copy">
      <AppBadge variant="gold">Dành cho người mới bắt đầu</AppBadge>

      <h1 id="landing-title">Học tiếng Trung cơ bản cùng HanyuStart AI</h1>

      <p>
        Bắt đầu từ pinyin, chữ Hán, từ vựng và mẫu câu giao tiếp đơn giản - có
        Hanyu Panda hỗ trợ ôn tập trong phạm vi người mới.
      </p>

      <div class="landing-hero__actions">
        <AppButton to="/register" size="lg">
          Đăng ký học ngay
          <ArrowRight :size="18" aria-hidden="true" />
        </AppButton>

        <AppButton to="/#learning-path" variant="secondary" size="lg">
          Xem lộ trình học
          <ChevronRight :size="18" aria-hidden="true" />
        </AppButton>
      </div>
    </div>
  </section>

  <section
    id="features"
    class="landing-section landing-section--features"
    aria-labelledby="features-title"
  >
    <div class="landing-section__heading">
      <h2 id="features-title">8 nhóm học tập rõ ràng cho người mới</h2>
      <p>Mỗi nhóm giúp bạn xây nền tảng vững chắc để tự tin giao tiếp hằng ngày.</p>
    </div>

    <div class="feature-overview-grid">
      <article
        v-for="feature in landingFeatures"
        :key="feature.title"
        class="feature-card"
      >
        <AppAssetIcon
          :src="feature.icon"
          :alt="feature.title"
          size="lg"
          variant="white"
          shape="circle"
        />

        <div class="feature-card__body">
          <h3>{{ feature.title }}</h3>
          <p>{{ feature.description }}</p>
        </div>
      </article>
    </div>
  </section>

  <section
    id="learning-path"
    class="landing-section landing-section--path"
    aria-labelledby="path-title"
  >
    <div class="landing-section__heading">
      <h2 id="path-title">Lộ trình học cho người mới bắt đầu</h2>
      <p>Đi từng bước từ dễ đến quen, luyện tập và ứng dụng với Hanyu Panda.</p>
    </div>

    <ol class="learning-flow">
      <li v-for="(step, index) in learningFlowSteps" :key="step.label">
        <span class="learning-flow__number">{{ formatStepNumber(index) }}</span>
        <component
          :is="step.icon"
          class="learning-flow__icon"
          :size="22"
          aria-hidden="true"
        />
        <strong>{{ step.label }}</strong>
      </li>
    </ol>
  </section>

  <section
    id="ai-tutor"
    class="ai-tutor-section"
    :style="aiTutorBackgroundStyle"
    aria-labelledby="ai-tutor-title"
  >
    <div class="ai-tutor-section__copy">
      <h2 id="ai-tutor-title">Hanyu Panda hỗ trợ học tập</h2>

      <p>
        Trợ giảng Hanyu Panda giúp giải thích từ vựng, mẫu câu, tạo ví dụ ngắn và gợi ý
        ôn tập trong phạm vi tiếng Trung cơ bản cho người mới.
      </p>

      <ul class="tutor-support-list">
        <li v-for="item in aiTutorBenefits" :key="item">
          <CheckCircle2 :size="18" aria-hidden="true" />
          <span>{{ item }}</span>
        </li>
      </ul>
    </div>

    <div class="ai-tutor-section__art" aria-hidden="true">
      <img :src="ASSETS.illustrations.mascotPandaTutor" alt="" />
    </div>
  </section>

  <section
    class="landing-section landing-section--lessons"
    aria-labelledby="lesson-preview-title"
  >
    <div class="landing-section__heading">
      <h2 id="lesson-preview-title">Xem trước bài học nhập môn</h2>
    </div>

    <div class="lesson-preview-grid">
      <LessonPreviewCard
        v-for="lesson in lessonPreviews"
        :key="lesson.id"
        :lesson="lesson"
        mode="modal"
        @preview="openLessonPreview"
      />
    </div>
  </section>

  <LessonPreviewModal :lesson="selectedPreviewLesson" @close="closeLessonPreview" />

  <section
    id="start"
    class="landing-cta"
    :style="heroBackgroundStyle"
    aria-labelledby="start-title"
  >
    <div class="landing-cta__copy">
      <h2 id="start-title">Bắt đầu hành trình học tiếng Trung cơ bản ngay hôm nay!</h2>
      <p>Học vui mỗi ngày - tiến bộ từng bước - tự tin giao tiếp.</p>
    </div>

    <AppButton to="/register" size="lg">
      Đăng ký học ngay
      <ArrowRight :size="18" aria-hidden="true" />
    </AppButton>
  </section>
</template>
