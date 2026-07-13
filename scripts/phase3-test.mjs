import { askHanyuPanda } from '../src/services/ai/hanyu-panda/panda-router-service.js'

const tests = [
  ['1', 'đậu hũ tiếng trung là gì'],
  ['2', 'dau hu tieng trung la gi'],
  ['3', 'đậu hũ chiên tiếng Trung là gì'],
  ['4', 'tôi thích ăn đậu hũ chiên'],
  ['5', '我喜欢an dau hu chien'],
  ['6', 'bánh tráng nướng tiếng Trung là gì'],
  ['7', 'tiếng Trung là gì'],
  ['8', '汉语 nghĩa là gì'],
  ['9', 'Giải thích từ 你好'],
]

for (const [label, q] of tests) {
  console.log('=== Test ' + label + ': ' + q + ' ===')
  try {
    const r = await askHanyuPanda({ message: q })
    console.log('ok:', r.ok)
    console.log('type:', r.type)
    console.log('title:', r.title)
    console.log('source:', r.source)
    console.log('confidence:', r.confidence)
    console.log('intro:', r.intro)
    console.log('answer:', (r.answer || '').slice(0, 300))
    if (r.naturalChinese) console.log('naturalChinese:', r.naturalChinese)
    if (r.directAnswer) console.log('directAnswer:', r.directAnswer)
    if (r.cards && r.cards.length) console.log('cards:', JSON.stringify(r.cards))
    if (r.data && r.data.vocabulary) console.log('vocabData:', r.data.vocabulary.hanzi, r.data.vocabulary.meaningVi)
    console.log('fallbackUsed:', r.fallbackUsed)
    console.log('shouldLogGap:', r.shouldLogGap)
    console.log('gapReason:', r.gapReason)
  } catch (e) {
    console.log('ERROR:', e.message)
  }
  console.log('')
}
