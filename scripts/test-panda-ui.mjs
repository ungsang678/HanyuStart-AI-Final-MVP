import assert from 'node:assert/strict'
import {
  existsSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'

import { chromium } from 'playwright'
import { createServer } from 'vite'

const host = '127.0.0.1'
const port = 5175
const harnessPath = 'panda-ui-harness.html'
const viewports = [
  [360, 800],
  [390, 844],
  [768, 1024],
  [1024, 768],
  [1440, 900],
]

const viewSource = readFileSync(
  'src/views/app/AiTutorView.vue',
  'utf8',
)
const panelSource = readFileSync(
  'src/components/ai/panda/PandaLookupPanel.vue',
  'utf8',
)
const stateSource = readFileSync(
  'src/components/ai/panda/PandaResultState.vue',
  'utf8',
)

assert.doesNotMatch(
  viewSource,
  /PandaModeSwitch|PandaPracticePanel|activeMode|role="tab"/,
  'active Panda view must be lookup-only',
)
assert.match(
  viewSource,
  /PandaLookupPanel/,
  'active Panda view renders lookup panel',
)
assert.doesNotMatch(
  viewSource,
  /Chat m?i|ai-chat-messages|AiMessageBubble/,
  'active Panda view must not render chat UI',
)
assert.doesNotMatch(
  viewSource,
  /lookupRequestToken/,
  'view must not own a competing request token',
)
assert.doesNotMatch(
  viewSource,
  /const\s+lookupResult\s*=\s*ref/,
  'view must not duplicate the Pinia result',
)
assert.doesNotMatch(
  viewSource,
  /!query\s*\|\|\s*isSending\.value/,
  'loading must not block a replacement query',
)
assert.match(
  viewSource,
  /\bresult\b/,
  'view must read result directly from the store composable',
)
assert.match(
  viewSource,
  /@cancel="cancelLookup"/,
  'lookup panel cancel event must be wired',
)
assert.match(
  viewSource,
  /@select-option="selectClarificationOption"/,
  'clarification selection must be wired',
)
assert.doesNotMatch(
  panelSource,
  /:disabled="isLoading"/,
  'loading must not disable the input or examples',
)
assert.match(
  panelSource,
  /'cancel'/,
  'lookup panel must emit cancel',
)
assert.match(
  stateSource,
  /'select-option'/,
  'result state must emit clarification selections',
)
assert.match(
  stateSource,
  /clarify/,
  'result state must implement clarify rendering',
)

const harness = String.raw`<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<div id="app"></div>
<script type="module">
  import '/src/styles/tokens.css'
  import '/src/styles/base.css'
  import '/src/styles/layout.css'
  import '/src/styles/components.css'
  import '/src/styles/learning.css'

  import { createApp, h, ref } from 'vue'
  import { createPinia } from 'pinia'
  import {
    createMemoryHistory,
    createRouter,
  } from 'vue-router'

  import PandaPageHeader from '/src/components/ai/panda/PandaPageHeader.vue'
  import AiHealthStatus from '/src/components/ai/panda/AiHealthStatus.vue'
  import PandaLookupPanel from '/src/components/ai/panda/PandaLookupPanel.vue'
  import PandaResultCard from '/src/components/ai/panda/PandaResultCard.vue'
  import PandaResultState from '/src/components/ai/panda/PandaResultState.vue'
  import UserMenu from '/src/components/navigation/UserMenu.vue'
  import UserBottomNav from '/src/components/navigation/UserBottomNav.vue'

  const answer = {
    ok: true,
    type: 'vocabulary',
    status: 'success',
    source: 'official_firestore',
    validation: { status: 'not_applicable' },
    title: 'Từ vựng: 茶',
    data: {
      vocabulary: {
        hanzi: '茶',
        pinyin: 'chá',
        meaningVi: 'trà',
        wordType: 'Danh từ',
      },
    },
    examples: [{
      zh: '我喜欢喝茶。',
      pinyin: 'Wǒ xǐhuan hē chá.',
      vi: 'Tôi thích uống trà.',
    }],
  }

  const clarify = {
    ok: false,
    status: 'clarify',
    clarification: {
      options: [
        {
          id: 'strawberry',
          query: 'dâu tây',
          label: 'dâu tây',
          hanzi: '草莓',
          pinyin: 'cǎoméi',
        },
        {
          id: 'pain',
          query: 'đau tay',
          label: 'đau tay',
          hanzi: '手疼',
          pinyin: 'shǒu téng',
        },
      ],
    },
  }

  const App = {
    setup() {
      const query = ref('dau tay')
      const cancelled = ref(0)
      const selected = ref('')

      return () => h('div', { class: 'learning-layout' }, [
        h('main', { class: 'learning-layout__main' }, [
          h('section', { class: 'learner-page' }, [
            h('div', { style: 'display:flex;justify-content:flex-end' }, [
              h(UserMenu),
            ]),
            h(PandaPageHeader, null, {
              health: () => h(AiHealthStatus),
            }),
            h(PandaLookupPanel, {
              modelValue: query.value,
              isLoading: true,
              requestState: 'searching_official',
              'onUpdate:modelValue': (value) => { query.value = value },
              onCancel: () => { cancelled.value += 1 },
            }),
            h(PandaResultState, {
              kind: 'clarify',
              answer: clarify,
              onSelectOption: (option) => {
                selected.value = option.query
                query.value = option.query
              },
            }),
            h(PandaResultCard, { answer }),
            h('output', { id: 'ui-events' }, JSON.stringify({
              cancelled: cancelled.value,
              selected: selected.value,
              query: query.value,
            })),
            h('div', {
              'data-testid': 'bottom-sentinel',
              style: 'height:1px',
            }),
          ]),
        ]),
        h(UserBottomNav),
      ])
    },
  }

  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/app/ai', component: { render: () => null } },
      { path: '/app/home', component: { render: () => null } },
      { path: '/app/lessons', component: { render: () => null } },
      { path: '/app/profile', component: { render: () => null } },
      { path: '/admin', component: { render: () => null } },
      { path: '/login', component: { render: () => null } },
    ],
  })

  const app = createApp(App)
  app.use(createPinia())
  app.use(router)
  await router.push('/app/ai')
  await router.isReady()
  app.mount('#app')
</script>`

async function run() {
  let server
  let browser

  try {
    writeFileSync(harnessPath, harness)

    server = await createServer({
      root: process.cwd(),
      logLevel: 'error',
      server: {
        host,
        port,
        strictPort: true,
      },
    })

    await server.listen()
    const base = `http://${host}:${port}`
    const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || null
    browser = await chromium.launch({
      headless: true,
      ...(executablePath ? {
        executablePath,
        args: [
          '--no-sandbox',
          '--disable-dev-shm-usage',
          '--no-proxy-server',
        ],
      } : {}),
    })

    for (const [width, height] of viewports) {
      const context = await browser.newContext({
        viewport: { width, height },
      })
      const page = await context.newPage()
      const errors = []
      let healthCalls = 0
      let vocabularyCalls = 0

      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text())
      })
      page.on('pageerror', (error) => {
        errors.push(error.message || String(error))
      })

      await context.route('**/health', (route) => {
        healthCalls += 1
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            status: 'healthy',
            bindingConfigured: true,
          }),
        })
      })

      await context.route('**/vocabulary', (route) => {
        vocabularyCalls += 1
        return route.abort()
      })

      await page.goto(
        `${base}/${harnessPath}`,
        { waitUntil: 'networkidle' },
      )

      assert.ok((await page.locator('#app').innerHTML()).trim())
      assert.equal(await page.locator('[role="tab"]').count(), 0)
      assert.equal(await page.locator('.panda-practice').count(), 0)
      assert.equal(await page.locator('.panda-page-header h1').count(), 1)

      await page.waitForSelector('.panda-health--ready')
      assert.ok(healthCalls >= 1)
      assert.equal(vocabularyCalls, 0)

      const input = page.getByLabel(
        'Nhập từ, cụm từ hoặc câu tiếng Trung / tiếng Việt',
      )
      assert.equal(await input.isDisabled(), false)
      assert.equal(
        await page.getByRole('button', {
          name: 'Dừng yêu cầu hiện tại',
        }).isVisible(),
        true,
      )

      const clarifyState = page.locator('.panda-result-state--clarify')
      assert.equal(
        await clarifyState.locator('.panda-result-state__option').count(),
        2,
      )

      await clarifyState.getByRole('button', {
        name: /dâu tây.*草莓.*cǎoméi/u,
      }).click()

      let events = JSON.parse(await page.locator('#ui-events').innerText())
      assert.equal(events.selected, 'dâu tây')
      assert.equal(events.query, 'dâu tây')

      await page.getByRole('button', {
        name: 'Dừng yêu cầu hiện tại',
      }).click()

      events = JSON.parse(await page.locator('#ui-events').innerText())
      assert.equal(events.cancelled, 1)

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      )
      assert.equal(overflow, false)

      await page.locator('.user-menu__trigger').click()
      if (width <= 760) {
        await page.waitForSelector('.user-menu__dropdown--sheet')
        await page.keyboard.press('Escape')
        await page.waitForSelector(
          '.user-menu__dropdown--sheet',
          { state: 'detached' },
        )
      } else {
        await page.keyboard.press('Escape')
      }

      assert.deepEqual(errors, [])
      await context.close()
    }

    console.log(
      `PASS test:panda-ui (lookup-only, ${viewports.length} viewports, port ${port})`,
    )
  } finally {
    if (browser) await browser.close()
    if (server) await server.close()
    if (existsSync(harnessPath)) rmSync(harnessPath)
  }
}

run().catch((error) => {
  console.error(error.stack || error)
  process.exitCode = 1
})
