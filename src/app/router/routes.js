import PublicLayout from '../../layouts/PublicLayout.vue'
import LearningLayout from '../../layouts/LearningLayout.vue'
import AdminLayout from '../../layouts/AdminLayout.vue'

import LandingView from '../../views/public/LandingView.vue'
import UnauthorizedView from '../../views/public/UnauthorizedView.vue'
import NotFoundView from '../../views/public/NotFoundView.vue'

import LoginView from '../../views/auth/LoginView.vue'
import AuthActionView from '../../views/auth/AuthActionView.vue'
import ForgotPasswordView from '../../views/auth/ForgotPasswordView.vue'
import RegisterView from '../../views/auth/RegisterView.vue'
import ResetPasswordView from '../../views/auth/ResetPasswordView.vue'

import AiTutorView from '../../views/app/AiTutorView.vue'
import LessonDetailView from '../../views/app/LessonDetailView.vue'
import LessonsView from '../../views/app/LessonsView.vue'
import PracticeView from '../../views/app/PracticeView.vue'
import ProfileView from '../../views/app/ProfileView.vue'
import ProgressView from '../../views/app/ProgressView.vue'
import QuizResultView from '../../views/app/QuizResultView.vue'
import QuizView from '../../views/app/QuizView.vue'
import UserHomeView from '../../views/app/UserHomeView.vue'
import AdminAiUsageView from '../../views/admin/AdminAiUsageView.vue'
import AdminAiDraftsView from '../../views/admin/AdminAiDraftsView.vue'
import AdminDashboardView from '../../views/admin/AdminDashboardView.vue'
import AdminImageDetailView from '../../views/admin/AdminImageDetailView.vue'
import AdminImageEditView from '../../views/admin/AdminImageEditView.vue'
import AdminImageUploadView from '../../views/admin/AdminImageUploadView.vue'
import AdminImageReplaceView from '../../views/admin/AdminImageReplaceView.vue'
import AdminImagesView from '../../views/admin/AdminImagesView.vue'
import AdminImageUsagesView from '../../views/admin/AdminImageUsagesView.vue'
import AdminLessonsView from '../../views/admin/AdminLessonsView.vue'
import AdminLessonEditorView from '../../views/admin/AdminLessonEditorView.vue'
import AdminLessonPreviewView from '../../views/admin/AdminLessonPreviewView.vue'
import AdminTopicsView from '../../views/admin/AdminTopicsView.vue'
import AdminUsersView from '../../views/admin/AdminUsersView.vue'

export const routes = [
  {
    path: '/',
    component: PublicLayout,
    children: [
      {
        path: '',
        name: 'landing',
        component: LandingView,
      },
      {
        path: 'login',
        name: 'login',
        component: LoginView,
        meta: { guestOnly: true },
      },
      {
        path: 'register',
        name: 'register',
        component: RegisterView,
        meta: { guestOnly: true },
      },
      {
        path: 'forgot-password',
        name: 'forgot-password',
        component: ForgotPasswordView,
        meta: { guestOnly: true },
      },
      {
        path: 'auth/action',
        name: 'auth-action',
        component: AuthActionView,
      },
      {
        path: 'reset-password',
        name: 'reset-password',
        component: ResetPasswordView,
      },
      {
        path: 'unauthorized',
        name: 'unauthorized',
        component: UnauthorizedView,
      },
      {
        path: ':pathMatch(.*)*',
        name: 'not-found',
        component: NotFoundView,
      },
    ],
  },
  {
    path: '/app',
    component: LearningLayout,
    meta: { requiresAuth: true },
    children: [
      {
        path: '',
        redirect: '/app/home',
      },
      {
        path: 'home',
        name: 'user-home',
        component: UserHomeView,
      },
      {
        path: 'lessons',
        name: 'lessons',
        component: LessonsView,
      },
      {
        path: 'lessons/:lessonId',
        name: 'lesson-detail',
        component: LessonDetailView,
      },
      {
        path: 'practice/:lessonId',
        name: 'practice',
        component: PracticeView,
      },
      {
        path: 'quiz/:lessonId',
        name: 'quiz',
        component: QuizView,
      },
      {
        path: 'quiz-results/:attemptId',
        name: 'quiz-results',
        component: QuizResultView,
      },
      {
        path: 'progress',
        name: 'progress',
        component: ProgressView,
      },
      {
        path: 'ai',
        name: 'ai-tutor',
        component: AiTutorView,
      },
      {
        path: 'profile',
        name: 'profile',
        component: ProfileView,
      },
    ],
  },
  {
    path: '/admin',
    component: AdminLayout,
    meta: { requiresAuth: true, requiresAdmin: true },
    children: [
      {
        path: '',
        name: 'admin-dashboard',
        component: AdminDashboardView,
      },
      {
        path: 'topics',
        name: 'admin-topics',
        component: AdminTopicsView,
      },
      {
        path: 'lessons',
        name: 'admin-lessons',
        component: AdminLessonsView,
      },
      {
        path: 'lessons/new',
        name: 'admin-lesson-new',
        component: AdminLessonEditorView,
      },
      {
        path: 'lessons/:lessonId/edit',
        name: 'admin-lesson-edit',
        component: AdminLessonEditorView,
      },
      {
        path: 'lessons/:lessonId/preview',
        name: 'admin-lesson-preview',
        component: AdminLessonPreviewView,
      },
      {
        path: 'users',
        name: 'admin-users',
        component: AdminUsersView,
      },
      {
        path: 'ai-usage',
        name: 'admin-ai-usage',
        component: AdminAiUsageView,
      },
      {
        path: 'ai-drafts',
        name: 'admin-ai-drafts',
        component: AdminAiDraftsView,
      },
      {
        path: 'assets',
        redirect: '/admin/images',
      },
      {
        path: 'images',
        name: 'admin-images',
        component: AdminImagesView,
      },
      {
        path: 'images/new',
        name: 'admin-image-new',
        component: AdminImageUploadView,
      },
      {
        path: 'images/:imageId',
        name: 'admin-image-detail',
        component: AdminImageDetailView,
      },
      {
        path: 'images/:imageId/edit',
        name: 'admin-image-edit',
        component: AdminImageEditView,
      },
      {
        path: 'images/:imageId/replace',
        name: 'admin-image-replace',
        component: AdminImageReplaceView,
      },
      {
        path: 'images/:imageId/usages',
        name: 'admin-image-usages',
        component: AdminImageUsagesView,
      },
    ],
  },
]
