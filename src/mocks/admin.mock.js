import { allowedActions } from './ai.mock'
import { lessons, topics } from './lessons.mock'
import { quizAttempts } from './quiz.mock'
import { currentUser } from './user.mock'

export const adminKpis = {
  totalUsers: 128,
  activeLessons: lessons.filter((lesson) => lesson.status !== 'not_started').length,
  draftLessons: lessons.filter((lesson) => lesson.status === 'not_started').length,
  quizAttempts: 842,
  aiCallsToday: 316,
}

export const lessonStatusStats = [
  { label: 'Đã xuất bản', value: 18, tone: 'success' },
  { label: 'Bản nháp', value: 6, tone: 'warning' },
  { label: 'Đã lưu trữ', value: 2, tone: 'neutral' },
]

export const completionStats = [
  { label: '0-25%', value: 22 },
  { label: '26-50%', value: 38 },
  { label: '51-75%', value: 27 },
  { label: '76-100%', value: 41 },
]

export const quizScoreStats = [
  { label: '<60', value: 14 },
  { label: '60-74', value: 28 },
  { label: '75-89', value: 44 },
  { label: '90+', value: 29 },
]

export const aiUsageStats = {
  totalToday: 316,
  failedToday: 7,
  byAction: allowedActions.map((action, index) => ({
    actionId: action.id,
    label: action.title,
    count: [82, 57, 46, 39, 51, 41][index] || 12,
  })),
  byDay: [
    { day: 'T2', count: 180 },
    { day: 'T3', count: 225 },
    { day: 'T4', count: 260 },
    { day: 'T5', count: 214 },
    { day: 'T6', count: 316 },
    { day: 'T7', count: 140 },
    { day: 'CN', count: 98 },
  ],
  logs: [
    {
      id: 'ai-log-001',
      user: 'Học viên Demo',
      action: 'Giải thích từ vựng',
      status: 'success',
      createdAt: '2026-07-05 18:10',
    },
    {
      id: 'ai-log-002',
      user: 'Mai',
      action: 'Tạo hội thoại ngắn',
      status: 'error',
      createdAt: '2026-07-05 17:42',
    },
    {
      id: 'ai-log-003',
      user: 'Admin preview',
      action: 'Gợi ý ôn tập',
      status: 'success',
      createdAt: '2026-07-05 16:58',
    },
  ],
}

export const recentActivities = [
  { id: 'admin-activity-001', title: 'Đã xuất bản bài “Chào hỏi cơ bản”', meta: '2 giờ trước' },
  { id: 'admin-activity-002', title: 'Đã cập nhật metadata ảnh “Greeting cover”', meta: '4 giờ trước' },
  { id: 'admin-activity-003', title: 'Đã xem log AI gần đây', meta: 'Hôm nay' },
]

export const mockUsers = [
  {
    id: 'user-001',
    fullName: currentUser.fullName,
    email: currentUser.email,
    role: 'user',
    status: 'active',
    avatarSource: currentUser.avatarSource,
    lastActiveAt: '2026-07-05',
    lessonsCompleted: 4,
  },
  {
    id: 'user-002',
    fullName: 'Mai',
    email: 'mai@example.com',
    role: 'user',
    status: 'active',
    avatarSource: currentUser.avatarSource,
    lastActiveAt: '2026-07-04',
    lessonsCompleted: 7,
  },
  {
    id: 'user-003',
    fullName: 'Admin Demo',
    email: 'admin@example.com',
    role: 'admin',
    status: 'locked',
    avatarSource: currentUser.avatarSource,
    lastActiveAt: '2026-07-03',
    lessonsCompleted: 0,
  },
]

export const mockTopics = topics.map((topic, index) => ({
  ...topic,
  status: index < 4 ? 'active' : 'inactive',
  lessonCount: lessons.filter((lesson) => lesson.topicId === topic.id).length,
  updatedAt: `2026-07-${String(index + 1).padStart(2, '0')}`,
}))

export const mockAdminLessons = lessons.map((lesson, index) => ({
  ...lesson,
  adminStatus: lesson.status === 'not_started' ? 'draft' : 'published',
  updatedAt: `2026-07-${String(index + 1).padStart(2, '0')}`,
  quizQuestionCount: lesson.id === 'lesson-greetings-basic' ? 6 : 3,
}))

export const mockLessonEditorData = {
  lesson: mockAdminLessons[0],
  tabs: [
    'Thông tin cơ bản',
    'Từ vựng',
    'Mẫu câu',
    'Hội thoại',
    'Câu hỏi luyện tập/quiz',
    'Hình ảnh',
  ],
  quizAttempts,
}

export function getAdminLessonById(lessonId) {
  return mockAdminLessons.find((lesson) => lesson.id === lessonId) || mockAdminLessons[0]
}
