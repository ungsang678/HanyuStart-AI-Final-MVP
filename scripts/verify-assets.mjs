import { access } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ASSETS } from '../src/constants/assets.js'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))

function flattenAssetPaths(value) {
  if (typeof value === 'string') {
    return [value]
  }

  return Object.values(value).flatMap(flattenAssetPaths)
}

const expectedPaths = [
  '/favicon.png',
  '/assets/brand/logo-app-icon-watercolor.png',
  '/assets/brand/logo-header-horizontal-watercolor.png',
  '/assets/backgrounds/banner-web-watercolor.png',
  '/assets/backgrounds/banner-mobile-watercolor.png',
  '/assets/backgrounds/ai-tutor-section-background-watercolor.png',
  '/assets/illustrations/mascot-panda-tutor-watercolor.png',
  '/assets/illustrations/empty-state-reading-watercolor.png',
  '/assets/illustrations/hanyustart-ai-frontend-foundation-board-16x9.png',
  '/assets/placeholders/placeholder-avatar-watercolor.png',
  '/assets/placeholders/placeholder-image-watercolor.png',
  '/assets/icons/nav/nav-home-watercolor.png',
  '/assets/icons/nav/nav-lessons-watercolor.png',
  '/assets/icons/nav/nav-practice-watercolor.png',
  '/assets/icons/nav/nav-ai-tutor-watercolor.png',
  '/assets/icons/nav/nav-profile-watercolor.png',
  '/assets/icons/learning/learn-hanzi-watercolor.png',
  '/assets/icons/learning/learn-pinyin-watercolor.png',
  '/assets/icons/learning/learn-vocabulary-watercolor.png',
  '/assets/icons/learning/learn-grammar-watercolor.png',
  '/assets/icons/learning/learn-dialogue-watercolor.png',
  '/assets/icons/learning/learn-listening-watercolor.png',
  '/assets/icons/learning/learn-topic-watercolor.png',
  '/assets/icons/learning/learn-lesson-watercolor.png',
  '/assets/icons/practice/practice-choice-watercolor.png',
  '/assets/icons/practice/practice-fill-blank-watercolor.png',
  '/assets/icons/practice/practice-listening-choice-watercolor.png',
  '/assets/icons/practice/practice-sentence-order-watercolor.png',
  '/assets/icons/quiz/quiz-start-watercolor.png',
  '/assets/icons/quiz/quiz-result-watercolor.png',
  '/assets/icons/quiz/quiz-retry-watercolor.png',
  '/assets/icons/ai/ai-tutor-watercolor.png',
  '/assets/icons/ai/ai-explain-vocab-watercolor.png',
  '/assets/icons/ai/ai-correct-sentence-watercolor.png',
  '/assets/icons/ai/ai-create-dialogue-watercolor.png',
  '/assets/icons/ai/ai-review-plan-watercolor.png',
  '/assets/icons/progress/progress-streak-watercolor.png',
  '/assets/icons/image/image-library-watercolor.png',
  '/assets/icons/image/image-upload-watercolor.png',
]

const actualPaths = flattenAssetPaths(ASSETS)
const expectedSet = new Set(expectedPaths)
const actualSet = new Set(actualPaths)

const missingFromAssetMap = expectedPaths.filter((assetPath) => !actualSet.has(assetPath))
const unexpectedAssetMapPaths = actualPaths.filter((assetPath) => !expectedSet.has(assetPath))

const missingFiles = []

for (const assetPath of expectedPaths) {
  const filePath = join(projectRoot, 'public', assetPath)

  try {
    await access(filePath)
  } catch {
    missingFiles.push(assetPath)
  }
}

if (missingFromAssetMap.length > 0 || unexpectedAssetMapPaths.length > 0 || missingFiles.length > 0) {
  if (missingFromAssetMap.length > 0) {
    console.error('Missing from ASSETS:')
    for (const assetPath of missingFromAssetMap) {
      console.error(`- ${assetPath}`)
    }
  }

  if (unexpectedAssetMapPaths.length > 0) {
    console.error('Unexpected ASSETS paths:')
    for (const assetPath of unexpectedAssetMapPaths) {
      console.error(`- ${assetPath}`)
    }
  }

  if (missingFiles.length > 0) {
    console.error('Missing files:')
    for (const assetPath of missingFiles) {
      console.error(`- public${assetPath}`)
    }
  }

  process.exit(1)
}

console.log(`Verified ${expectedPaths.length} HanyuStart AI asset files.`)
