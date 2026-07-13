export const PRACTICE_MASTERY_LABELS = Object.freeze({
  review_due: 'Cần ôn lại',
  weak: 'Đang yếu',
  mastered: 'Đã vững',
  learning: 'Đang học',
  unseen: 'Chưa luyện',
})

export const PRACTICE_SELECTION_LABELS = Object.freeze({
  review_due: 'Cần ôn lại',
  weak: 'Câu từng trả lời sai',
  unseen: 'Câu chưa luyện',
  learning: 'Đang học',
  mastered: 'Đã vững',
})

export function practiceMasteryLabel(status) {
  return PRACTICE_MASTERY_LABELS[status] || PRACTICE_MASTERY_LABELS.unseen
}

export function practiceSelectionLabel(reason) {
  return PRACTICE_SELECTION_LABELS[reason] || PRACTICE_SELECTION_LABELS.learning
}

export const PRACTICE_GOAL_LABELS = Object.freeze({ vocabulary: 'Ôn từ vựng', pattern: 'Luyện mẫu câu', dialogue: 'Luyện hội thoại', review: 'Ôn tập tổng hợp' })
