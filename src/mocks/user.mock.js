import { ASSETS } from '../constants/assets.js'

export const currentUser = {
  fullName: 'Học viên Demo',
  email: 'learner@example.com',
  role: 'user',
  status: 'active',
  avatarSource: {
    type: 'static',
    staticPath: ASSETS.placeholders.avatar,
    fallbackPath: ASSETS.placeholders.avatar,
    alt: 'Ảnh đại diện học viên',
  },
  learningGoal: 'Giao tiếp tiếng Trung cơ bản trong 3 tháng',
  dailyStudyTime: '20 phút mỗi ngày',
  pronunciationConfidence: 'Đang luyện nền tảng',
}

export const userStats = {
  streakDays: 7,
  learnedWords: 84,
  lastQuizScore: 86,
  todayLessons: 2,
}
