import assert from 'node:assert/strict'

import { askHanyuPanda } from '../src/services/ai/hanyu-panda/panda-router-service.js'

let workerCalls = 0
const originalFetch = globalThis.fetch
globalThis.fetch = async (url) => {
  if (String(url).includes('/vocabulary')) workerCalls += 1
  throw new Error('translation must not call the vocabulary Worker')
}

const cases = [
  { input: 'tôi thích uống trà', direction: 'vi_to_zh', expected: '我喜欢喝茶。', mustInclude: '喝' },
  { input: 'hôm nay tôi đi học', direction: 'vi_to_zh', expected: '今天我去上学。', mustInclude: '今天' },
  { input: 'tôi muốn mua nước', direction: 'vi_to_zh', expected: '我想买水。', mustInclude: '买' },
  { input: 'tôi không thích cà phê', direction: 'vi_to_zh', expected: '我不喜欢咖啡。', mustInclude: '不' },
  { input: '你今天去学校吗？', direction: 'zh_to_vi', expected: 'Bạn hôm nay đi học phải không?', mustInclude: 'phải không' },
  { input: '我想买一杯奶茶。', direction: 'zh_to_vi', expected: 'Tôi muốn mua một cốc trà sữa.', mustInclude: 'một cốc' },
]

try {
  for (const item of cases) {
    const before = workerCalls
    const answer = await askHanyuPanda({
      message: item.input,
      userId: null,
      adapter: { firestoreApi: {} },
    })

    assert.equal(answer.intent, 'translation', `${item.input}: canonical intent`)
    assert.equal(answer.source, 'bundled_knowledge', `${item.input}: deterministic source`)
    assert.equal(answer.status, 'success', `${item.input}: deterministic status`)
    assert.equal(answer.data?.translated, item.expected, `${item.input}: translated text`)
    assert.match(answer.data?.translated || '', new RegExp(item.mustInclude), `${item.input}: preserves required semantic unit`)
    assert.equal(answer.meta.externalAiUsed, false, `${item.input}: external AI metadata`)
    assert.equal(workerCalls - before, 0, `${item.input}: no vocabulary Worker call`)
    assert.equal(answer.draftId, null, `${item.input}: translation does not create a vocabulary draft`)
  }

  const unsupported = await askHanyuPanda({
    message: 'dịch tôi đang xem một bộ phim rất dài',
    userId: null,
    adapter: { firestoreApi: {} },
  })
  assert.equal(unsupported.intent, 'translation', 'explicit unsupported short translation retains translation intent')
  assert.equal(unsupported.status, 'fallback', 'unsupported translation is a safe fallback')
  assert.equal(unsupported.meta.externalAiUsed, false, 'unsupported deterministic translation does not call a vocabulary Worker')
  assert.equal(workerCalls, 0, 'all translation cases make zero vocabulary Worker calls')
} finally {
  globalThis.fetch = originalFetch
}

console.log('PASS test:panda-translation')
