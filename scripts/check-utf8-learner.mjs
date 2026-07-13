import assert from 'node:assert/strict'
import {
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
} from 'node:fs'
import { extname, join } from 'node:path'

const roots = [
  'src/views/app',
  'src/components/ai/panda',
  'src/components/practice',
  'src/components/quiz',
  'src/components/learning',
  'src/components/navigation',
  'src/components/feedback',
  'src/components/ui',
  'src/services/learning',
  'src/constants',
]
const allowedExtensions = new Set(['.vue', '.js', '.json', '.css'])
const mojibake = /ChÃ|Ã|Â|�|Luy[?]n|c[?]u|[?]iểm|Nh[?]/

function collect(path, output = []) {
  if (!existsSync(path)) return output
  if (statSync(path).isFile()) {
    if (allowedExtensions.has(extname(path))) output.push(path)
    return output
  }
  for (const name of readdirSync(path)) collect(join(path, name), output)
  return output
}

const files = [...new Set(roots.flatMap((root) => collect(root)))]
assert.ok(files.length > 20, 'learner UTF-8 scanner must cover the active component graph')
for (const path of files) {
  const text = readFileSync(path, 'utf8')
  assert.equal(mojibake.test(text), false, path + ': learner-facing mojibake found')
}
assert.equal(mojibake.test('Luy?n c?u'), true, 'scanner self-test detects question-mark corruption')
assert.equal(mojibake.test('Đã luyện 5 câu'), false, 'scanner self-test allows valid Vietnamese')
assert.match(readFileSync('index.html', 'utf8'), /<meta\s+charset=["']UTF-8["']/i, 'HTML declares UTF-8')

const aggregate = files.map((path) => readFileSync(path, 'utf8')).join('\n')
for (const label of [
  'Tra cứu và giải thích tiếng Trung',
  'Điểm Quiz tốt nhất',
  'Ôn từ vựng',
  'Luyện mẫu câu',
  'Luyện hội thoại',
  'Ôn tập tổng hợp',
  'Cần ôn lại',
  'Đang yếu',
  'Đã vững',
  'Đang học',
  'Chưa luyện',
  'Chính xác',
  'Chưa chính xác',
  'Đang lưu kết quả',
  'Câu tiếp theo',
  'Luyện lượt mới',
  'Quay lại bài học',
  'Mẹo học hôm nay',
]) {
  assert.ok(aggregate.includes(label), 'Missing learner label: ' + label)
}

console.log('PASS check:utf8-learner (' + files.length + ' active files)')
