// 字母、數字筆順的單元測試（T-153 起；T-183 2026-12-15 字母改一筆畫）。
// 字母的標準（筆數、每筆從哪裡開始、往哪裡寫）T-183 起在 scripts/test-letter-strokes.ts（家長拿去對學校的表 docs/T-183-字母筆順.md）；
// 這裡留：英文課描字板用的大寫、小寫跟 GLYPHS、LOWER 一致而且在描字板裡，數字 0～9 照台灣國小課本。
// 每一筆檢查：起點在字的哪一區（上中下 × 左中右，用整個字的範圍切三等分）、一開始往哪個方向寫。
// 執行：npx tsx scripts/test-stroke-order.ts（失敗就 exit 1）
import assert from 'node:assert/strict'
import { GLYPHS } from '../src/games/draw/glyphs'
import { LESSON_LETTERS, LOWER, onLines } from '../src/lessons/english/data'
import { check, endOf, pts, startOf, type S } from './stroke-geom'

let n = 0
const ok = (name: string) => console.log(`ok ${++n} ${name}`)

// ── 英文課描字用的都跟著變（四線格的大寫、塗字母、小寫）────────────────────
for (const x of LESSON_LETTERS) {
  assert.equal(x.upper, GLYPHS[x.L])
  assert.equal(x.upperLined.length, GLYPHS[x.L].length, `${x.L} 四線格版的筆數`)
  assert.deepEqual(x.upperLined, onLines(x.L, GLYPHS[x.L]))
  assert.equal(x.lower, LOWER[x.l])
  for (const d of [...x.upperLined, ...x.lower]) {
    for (const p of pts(d)) assert.ok(p.x >= 0 && p.x <= 100 && p.y >= 0 && p.y <= 140, `${x.L}${x.l} 超出 100 × 140：${d}`)
    assert.ok(Math.hypot(endOf(d).x - startOf(d).x, endOf(d).y - startOf(d).y) > 0 || pts(d).length > 2, `${x.L}${x.l} 有一筆長度是 0：${d}`)
  }
}
ok('英文課的四線格大寫、小寫：筆數跟 GLYPHS、LOWER 一樣，座標在描字板裡')

// ── 數字（家長 2026-11-16：數字也改）：台灣國小課本常見的寫法 ──────────────────
// 1 一筆直線、4 兩筆（開口）、5 兩筆（直下來接肚子，最後補上面的橫）、7 一筆（沒有橫槓）、8 一筆從右上開始
const DIGITS: Record<string, S[]> = {
  '0': [['TC', 'dl']],
  '1': [['TC', 'd']],
  '2': [['TL', 'ur']],
  '3': [['TL', 'ur']],
  '4': [['TC', 'dl'], ['TC', 'd']],
  '5': [['TL', 'd'], ['TL', 'r']],
  '6': [['TR', 'ul']],
  '7': [['TL', 'r']],
  '8': [['TR', 'ul', 'TR']],
  '9': [[['TR', 'MR'], 'ul']],
}
{
  const bad = Object.entries(DIGITS).map(([d, std]) => check(d, GLYPHS[d], std)).filter(Boolean)
  assert.deepEqual(bad, [], `數字筆順不對：\n${bad.join('\n')}`)
}
ok('數字 0～9：筆數、每筆的起點和方向照台灣課本（5 兩筆、最後寫上面的橫；8 從右上開始）')

console.log('ALL PASS')
