import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'

const files = [
  '../src/views/admin/AdminAiUsageView.vue',
  '../src/components/admin/AdminStatusBadge.vue',
  '../src/components/admin/monitoring/AdminMonitoringOverview.vue',
  '../src/components/admin/monitoring/AdminMonitoringAlerts.vue',
  '../src/components/admin/monitoring/AdminMonitoringFunnel.vue',
  '../src/components/admin/monitoring/AdminMonitoringSourcePanel.vue',
  '../src/components/admin/monitoring/AdminMonitoringProviderPanel.vue',
  '../src/components/admin/monitoring/AdminMonitoringActivity.vue',
]

for (const relativePath of files) {
  const url = new URL(relativePath, import.meta.url)
  const source = await readFile(url, 'utf8')
  const filename = basename(url.pathname)
  const { descriptor, errors } = parse(source, { filename })

  if (errors.length) {
    throw new Error(`${filename}: ${errors.map(String).join('\n')}`)
  }

  let bindings = {}
  if (descriptor.scriptSetup || descriptor.script) {
    const script = compileScript(descriptor, { id: filename })
    bindings = script.bindings
  }

  if (descriptor.template) {
    const result = compileTemplate({
      id: filename,
      filename,
      source: descriptor.template.content,
      compilerOptions: { bindingMetadata: bindings },
    })

    if (result.errors.length) {
      throw new Error(`${filename}: ${result.errors.map(String).join('\n')}`)
    }
  }
}

console.log('PASS validate:admin-ai-usage-sfc')
