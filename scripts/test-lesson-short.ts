// 每堂課縮短（T-197，主 repo docs/T-193/方向.md 第四節 T-193D）的單元測試：
// 英文玩一玩 3 題改 2 題；描字的段落不動、教 → 練 → 考的順序不變；照設計值（方向.md 1-1 的時間表）算一堂的秒數，
// 比改以前短、描字的秒數一樣。星星挑戰題（T-197 是隔天一次）T-203 整個拿掉，以前的作答照舊不影響熟練。
// 執行：npx tsx scripts/test-lesson-short.ts（失敗就 exit 1）
import assert from 'node:assert/strict'
import type { Attempt } from '../src/lib/db'
import { conceptReport } from '../src/lib/concept'
import { LESSON_STEPS } from '../src/lessons/english/plan'
import { PLAY_N, flipLetters, playQs, taughtPool } from '../src/lessons/english/today-plan'
import { PARTS, countReady } from '../src/lessons/math/plan'

let n = 0
const ok = (name: string) => console.log(`ok ${++n} ${name}`)

function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}
/** 從 d 起連續 k 天 */
const days = (d: string, k: number) => {
  const out = [d]
  for (let i = 1; i < k; i++) {
    const [y, m, x] = out[i - 1].split('-').map(Number)
    const t = new Date(y, m - 1, x + 1)
    out.push(`${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`)
  }
  return out
}

// ── 3. 英文玩一玩 2 題（今天的字母＋最優先的複習字母），翻翻牌照舊 3 對 ─────
{
  assert.equal(PLAY_N, 2)
  const pool = taughtPool('C', [...'ABCDEFGH'], [])
  for (const look of ['bubbles', 'feed', 'flip'] as const) {
    for (let seed = 1; seed <= 20; seed++) {
      const { qs, cards } = playQs('C', ['A', 'H'], pool, [], look, rng(seed), PLAY_N)
      assert.equal(qs.length, 2, `${look}：2 題`)
      assert.deepEqual(
        qs.map((q) => q.L),
        ['C', 'A'],
        '今天的字母先、再來是最優先的複習字母',
      )
      for (const q of qs) {
        assert.equal(q.options.length, 3, '照舊 3 選 1')
        assert.ok(q.options.some((o) => o.id === q.answer))
        assert.ok(q.skill === `letter:${q.L}`, '玩一玩照舊算熟練（考）')
      }
      if (look === 'flip') {
        assert.equal(cards.length, 3, '翻翻牌照舊翻 3 對')
        assert.ok(qs.every((q) => q.options.every((o) => cards.includes(o.id))))
      }
    }
  }
  // n 給 1：只剩今天的字母（函式本身）
  assert.deepEqual(
    playQs('C', ['A', 'H'], pool, [], 'bubbles', rng(1), PLAY_N - 1).qs.map((q) => q.L),
    ['C'],
  )
  // 沒給 n：照舊 3 題（函式本身不變，T-174 A3 的測試照舊）
  assert.equal(playQs('C', ['A', 'H'], pool, [], 'bubbles', rng(1)).qs.length, 3)
  assert.equal(flipLetters('C', ['A', 'H'], pool, []).length, 3)
  ok('英文玩一玩：2 題（今天的字母＋最優先的複習字母）、3 選 1、照舊算熟練；翻翻牌照舊 3 對；n 給 1 只出今天的字母')
}

// ── 6. 描字不縮、教 → 練 → 考的順序不變 ─────────────────────
{
  assert.deepEqual([...LESSON_STEPS], ['meet', 'trace', 'words', 'play', 'make', 'write'], '英文只拿掉星星挑戰題')
  assert.deepEqual([...PARTS], ['warm', 'count', 'game', 'make', 'write'], '數學只拿掉星星挑戰題')
  // 教（認字母、數數）在練、考前面；考（玩一玩、小遊戲）每堂都有
  const en = (s: string) => (LESSON_STEPS as readonly string[]).indexOf(s)
  assert.ok(en('meet') < en('trace') && en('trace') < en('play') && en('play') < en('write'))
  const ma = (s: string) => (PARTS as readonly string[]).indexOf(s)
  assert.ok(ma('count') < ma('game') && ma('game') < ma('write'))
  ok('描字（英文描大小寫、寫寫看；數學寫數字）一段都沒拿掉；教 → 練 → 考的順序不變，每堂都有考的題目')
}

// ── 7. 熟練的計算：以前的挑戰題作答不影響 ──────────────────
{
  let seq = 0
  const at = (date: string, game: string, skill: string, extra: Partial<Attempt> = {}): Attempt =>
    ({
      id: `a${++seq}`,
      ts: Date.parse(`${date}T10:00:00`) + seq,
      date,
      sessionId: 's',
      station: game.startsWith('m-') ? 'math' : 'english',
      game,
      itemId: skill,
      skill,
      phase: 'quiz',
      level: 1,
      options: ['0', '1', '2'],
      answer: '0',
      taps: [],
      firstTryCorrect: true,
      attempts: 1,
      responseMs: 1500,
      hintUsed: false,
      heard: true,
      synced: 0,
      ...extra,
    }) as Attempt
  const base = days('2026-12-01', 10).flatMap((d) => [
    at(d, 'lesson-en-bubbles', 'letter:C'),
    at(d, 'en-maze', 'letter:C'),
    at(d, 'm-find', 'num:4'),
    at(d, 'm-give', 'give:4', { options: ['0', '1', '2', '3', '4', '5'] }),
  ])
  // 以前的挑戰題（對、錯都有）
  const stars = days('2026-12-01', 10)
    .filter((_, i) => i % 2 === 0)
    .flatMap((d, i) => [
      at(d, 'en-star', 'stretch:letter:C', { firstTryCorrect: i % 2 === 0, stretch: true } as Partial<Attempt>),
      at(d, 'm-star-find', 'stretch:num:4', { firstTryCorrect: i % 2 === 1, metrics: { stretch: 1 } }),
    ])
  const view = (xs: Attempt[]) => JSON.stringify(conceptReport(xs).map((g) => g.items.map((v) => [v.concept, v.state])))
  assert.equal(view([...base, ...stars]), view(base), '有沒有挑戰題的作答，熟練一樣')
  const firm = (xs: Attempt[]) => {
    const r = countReady(xs)
    return [r.ready, r.recent, r.right, r.days]
  }
  assert.deepEqual(firm([...base, ...stars]), firm(base), '數學 1～5 熟練（countReady）一樣')
  ok('熟練的計算：有沒有以前的挑戰題作答、答對答錯，英文字母和數學數量、數字的熟練都一樣')
}

// ── 8. 照設計值算一堂的秒數 ───────────────────────────────
// 設計值：主 repo docs/T-193/方向.md 1-1「照孩子的角度，走一遍今天晚上」的時間表（12/16 的版本）。
// 英文：打招呼＋認字母 30、描大小寫 75、兩個代表字 40、玩一玩 3 題 50（一題約 17）、做出來 50、挑戰題 20、寫寫看 60；
// 數學（表上約 4～5 分）：開場 10、玩著數數 35、數數 35、玩一玩 2 題 40（一題 20）、做出來 50、挑戰題 20、描數字 2 次 90。
// 不含泡泡派對、說晚安（驗收條件「不含說晚安」）。
{
  const EN = { meet: 30, trace: 75, words: 40, playQ: 50 / 3, make: 50, star: 20, write: 60 }
  const MA = { open: 10, warm: 35, count: 35, gameQ: 20, make: 50, star: 20, write: 90 }
  const en = (q: number, star: boolean) => EN.meet + EN.trace + EN.words + q * EN.playQ + EN.make + (star ? EN.star : 0) + EN.write
  const ma = (star: boolean) => MA.open + MA.warm + MA.count + 2 * MA.gameQ + MA.make + (star ? MA.star : 0) + MA.write
  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`
  const enBefore = en(3, true)
  const enNow = en(PLAY_N, false)
  const maBefore = ma(true)
  const maNow = ma(false)
  assert.ok(enNow < enBefore && maNow < maBefore)
  // 描字的秒數不變（只縮玩一玩、拿掉挑戰題）
  const trace = EN.trace + EN.write
  assert.ok(Math.abs(enBefore - enNow - (EN.playQ * (3 - PLAY_N) + EN.star)) < 1e-9, '省下來的只有玩一玩和挑戰題')
  assert.equal(maBefore - maNow, MA.star, '數學省下來的只有挑戰題')
  ok(`照設計值：英文 ${mmss(enBefore)} → ${mmss(enNow)}（描字 ${trace} 秒不變）、數學 ${mmss(maBefore)} → ${mmss(maNow)}（描數字 ${MA.write} 秒不變）`)
}

console.log('ALL PASS')
