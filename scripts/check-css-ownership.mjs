import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const globalCss = ['src/styles/tokens.css', 'src/styles/layout.css', 'src/styles/components.css', 'src/styles/learning.css', 'src/styles/admin.css']
  .map((path) => ({ path, content: readFileSync(path, 'utf8') }))

for (const file of globalCss) {
  assert.doesNotMatch(file.content, /\.panda-[\w-]+/, `${file.path}: Panda feature selector must be scoped`)
}

const learningCss = globalCss.find((file) => file.path.endsWith('learning.css')).content
assert.doesNotMatch(learningCss, /\.ai-chat-|\.ai-panda-|\.ai-structured-answer/, 'learning.css: legacy Panda selectors remain active')

const pandaFiles = [
  'AiHealthStatus.vue', 'PandaEmptyState.vue', 'PandaLookupPanel.vue', 'PandaModeSwitch.vue',
  'PandaPageHeader.vue', 'PandaPracticePanel.vue', 'PandaResultCard.vue',
]
for (const name of pandaFiles) {
  const content = readFileSync(`src/components/ai/panda/${name}`, 'utf8')
  assert.doesNotMatch(content, /!important/, `${name}: !important is not allowed`)
}

const changedComponentsCss = execFileSync('git', ['diff', '--', 'src/styles/components.css'], { encoding: 'utf8' })
assert.doesNotMatch(changedComponentsCss, /^[-+].*notification-(bell|popover)/m, 'Notification selectors are out of Phase 2B.1 scope')

console.log('PASS check:css-ownership')
