// 遊戲角的鎖（src/lib/play-gate.ts，T-152 P2；T-203 改成認識完今天的新朋友就開）的單元測試。
// 執行：npx tsx scripts/test-play-gate.ts（npm run verify 的「單元：遊戲角的鎖」）
// 驗收：英文、數學兩段今天都上完才開（中文共讀不算）；少一段、只有開始沒有上完（中途離開）、昨天的紀錄都不開；
// 今天先打開只算今天；一直開著；跨過半夜才上完記在開始那一天；設定的預設是認識完才開。
import assert from 'node:assert/strict'
import { playGate } from '../src/lib/play-gate'
import { FRIEND_GATE } from '../src/lib/friend-dex'
import { DEFAULTS, migrateSettings } from '../src/lib/settings'
import { today } from '../src/lib/db'
import type { LessonRun } from '../src/lib/readiness'
import '../src/content/lines'
import { hasLine, line } from '../src/content/registry'

let n = 0
const t = (name: string, fn: () => void) => {
  fn()
  n++
  console.log(`ok ${n} - ${name}`)
}

const D = '2026-11-16'
const Y = '2026-11-15'
const at = (day: string, h: number, m = 0) => {
  const [y, mo, d] = day.split('-').map(Number)
  return new Date(y, mo - 1, d, h, m).getTime()
}
const run = (subject: LessonRun['subject'], day = D, done = true, h = 9): LessonRun => ({
  subject,
  date: day,
  start: at(day, h),
  ...(done ? { done: at(day, h, 4) } : {}),
})
/** 認識完今天的新朋友：英文段、數字段都上完 */
const MET = [run('english'), run('math')]

t('英文、數學今天都上完 → 開（why = done）；中文沒上也開（和大人共讀，不算在門檻裡）', () => {
  assert.deepEqual([...FRIEND_GATE], ['english', 'math'])
  const g = playGate(MET, null, 'after', D)
  assert.equal(g.open, true)
  assert.equal(g.why, 'done')
  assert.deepEqual(g.lit, { english: true, chinese: false, math: true })
})

t('少一段 → 關；只上中文不會開', () => {
  const g = playGate([run('english'), run('chinese')], null, 'after', D)
  assert.equal(g.open, false)
  assert.equal(g.why, undefined)
  assert.deepEqual(g.lit, { english: true, chinese: true, math: false })
  assert.equal(playGate([], null, 'after', D).open, false)
  assert.equal(playGate([run('math')], null, 'after', D).open, false)
  assert.equal(playGate([run('chinese')], null, 'after', D).open, false)
})

t('中途離開不算：只有開始、沒有 done 的那一段不算、不開', () => {
  const g = playGate([run('english'), run('math', D, false)], null, 'after', D)
  assert.equal(g.open, false)
  assert.equal(g.lit.math, false)
})

t('中途離開、同一天回去上完（第二筆有 done）→ 算', () => {
  const g = playGate([run('english'), run('math', D, false, 9), run('math', D, true, 10)], null, 'after', D)
  assert.equal(g.open, true)
  assert.equal(g.lit.math, true)
})

t('同一段上兩次還是一段：兩段要都有', () => {
  const g = playGate([run('english'), run('english', D, true, 10)], null, 'after', D)
  assert.equal(g.open, false)
  assert.equal(g.lit.math, false)
})

t('換日：昨天認識完的，今天是關的', () => {
  const g = playGate(MET.map((r) => ({ ...r, date: Y })), null, 'after', D)
  assert.equal(g.open, false)
  assert.deepEqual(g.lit, { english: false, chinese: false, math: false })
})

t('跨過半夜：23:59 開始、00:01 上完，記在開始那一天（前一天）', () => {
  const late: LessonRun = { subject: 'math', date: Y, start: at(Y, 23, 59), done: at(D, 0, 1) }
  assert.equal(playGate([run('english', Y), late], null, 'after', Y).open, true)
  const g = playGate([run('english'), late], null, 'after', D)
  assert.equal(g.open, false)
  assert.equal(g.lit.math, false)
})

t('今天先打開：日期是今天 → 開（why = today），各段上完了沒照實際的', () => {
  const g = playGate([run('english')], { date: D }, 'after', D)
  assert.equal(g.open, true)
  assert.equal(g.why, 'today')
  assert.deepEqual(g.lit, { english: true, chinese: false, math: false })
})

t('今天先打開：日期是昨天 → 隔天自動失效', () => {
  assert.equal(playGate([], { date: Y }, 'after', D).open, false)
  assert.equal(playGate([], null, 'after', D).open, false)
})

t('一直開著 → 開（why = always），不管有沒有上課', () => {
  const g = playGate([], null, 'always', D)
  assert.equal(g.open, true)
  assert.equal(g.why, 'always')
})

t('why 的順序：一直開著 > 今天先打開 > 上完（只有「因為上完才開」的那天才說 Play corner is open!）', () => {
  assert.equal(playGate(MET, { date: D }, 'always', D).why, 'always')
  assert.equal(playGate(MET, { date: D }, 'after', D).why, 'today')
  assert.equal(playGate(MET, { date: Y }, 'after', D).why, 'done')
})

t('today() 是裝置的當地日期（半夜 12 點換日）', () => {
  assert.equal(today(new Date(2026, 10, 16, 23, 59)), '2026-11-16')
  assert.equal(today(new Date(2026, 10, 17, 0, 0)), '2026-11-17')
})

t('設定（T-170）：預設認識完今天的新朋友才開；舊裝置存著的 always（版本 4 整包存下的預設）升級後改成上鎖；新版家長選的照家長的', () => {
  assert.equal(DEFAULTS.freePlay, 'after')
  assert.equal(playGate([], null, DEFAULTS.freePlay, D).open, false)
  const fp = (s: object) => migrateSettings(s as never).s.freePlay
  assert.equal(fp({}), 'after')
  assert.equal(fp({ freePlay: 'always', defaultsV: 4 }), 'after')
  assert.equal(fp({ freePlay: 'after', defaultsV: 3 }), 'after')
  assert.equal(fp({ defaultsV: 2 }), 'after')
  assert.equal(fp({ freePlay: 'always', defaultsV: 5 }), 'always')
  assert.equal(fp({ freePlay: 'after', defaultsV: 5 }), 'after')
})

t('台詞：鎖住時說先認識新朋友（不說「不行」、不說交換條件）、打開時說 Play corner is open!', () => {
  const first = line('fd.corner.first')
  assert.equal(first.speaker, 'dodo')
  assert.ok(!/not yet|can't|cannot|finish|\bno\b|then play/i.test(first.text), first.text)
  assert.ok(!/[一-鿿]/.test(first.text))
  for (const k of ['home.corner.first', 'home.corner.next.english', 'home.corner.next.chinese', 'home.corner.next.math']) assert.ok(!hasLine(k), `舊首頁的 ${k} 不再用`)
  assert.equal(line('home.corner.open').speaker, 'dodo')
  assert.ok(line('home.corner.open').text.includes('Play corner is open!'))
})

console.log(`ALL PASS（${n} 項）`)
