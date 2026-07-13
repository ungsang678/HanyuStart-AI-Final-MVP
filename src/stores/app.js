import { defineStore } from 'pinia'

export const useAppStore = defineStore('app', {
  state: () => ({
    isBootstrapping: true,
    learner: {
      displayName: 'Learner',
      level: 'HSK 1 Foundation',
      streakDays: 5,
      dailyGoalMinutes: 20,
    },
    dailyProgress: {
      completedMinutes: 12,
      lessonCount: 3,
      practiceCount: 18,
    },
  }),

  getters: {
    dailyGoalPercent: (state) =>
      Math.min(
        100,
        Math.round((state.dailyProgress.completedMinutes / state.learner.dailyGoalMinutes) * 100),
      ),
  },

  actions: {
    finishBootstrapping() {
      this.isBootstrapping = false
    },
  },
})
