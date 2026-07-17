import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const files = {
  view: new URL('../src/views/admin/AdminAiUsageView.vue', import.meta.url),
  css: new URL('../src/styles/admin-panda-monitoring.css', import.meta.url),
  activity: new URL('../src/components/admin/monitoring/AdminMonitoringActivity.vue', import.meta.url),
  provider: new URL('../src/components/admin/monitoring/AdminMonitoringProviderPanel.vue', import.meta.url),
}

const [view, css, activity, provider] = await Promise.all(
  Object.values(files).map((file) => readFile(file, 'utf8')),
)

assert.match(view, /import '\.\.\/\.\.\/styles\/admin-panda-monitoring\.css'/)
assert.doesNotMatch(view, /<style\s+scoped>/)
assert.match(view, /activeLoadSequence/)
assert.match(view, /<template #actions>/)
assert.match(view, /AdminMonitoringOverview/)
assert.match(view, /AdminMonitoringActivity/)
assert.match(css, /@media \(max-width: 520px\)/)
assert.match(css, /prefers-reduced-motion/)
assert.match(activity, /dateTimeFormatter/)
assert.match(activity, /<details class="admin-monitoring-activity__details">/)
assert.match(provider, /<details class="admin-monitoring-provider__details">/)

console.log('PASS test:admin-ai-usage-ui')
