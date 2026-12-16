// 每堂課縮短（T-197，主 repo docs/T-193/方向.md 第四節 T-193D）的單元測試：
// 英文玩一玩 3 題改 2 題、英文和數學的星星挑戰題隔天一次（src/lessons/star-day.ts）；描字的段落不動、教 → 練 → 考的順序不變、
// 挑戰題沒出的那天熟練的計算不受影響；照設計值（方向.md 1-1 的時間表）算一堂的秒數，比改以前短、描字的秒數一樣。
// 執行：npx tsx scripts/test-lesson-short.ts（失敗就 exit 1）
import assert from 'node:assert/strict'
import type { Attempt } from '../src/lib/db'
import { conceptReport } from '../src/lib/concept'
import { chooseStar, dayBefore, starDay, type StarDays } from '../src/lessons/star-day'
import { LESSON_STEPS } from '../src/lessons/english/plan'
import { PLAY_N, flipLetters, playQs, starQ, taughtPool } from '../src/lessons/english/today-plan'
import { playCount } from '../src/lessons/toy/plan'
import { PARTS, countReady, hasStar, skipStar, starQ as mathStarQ, type Lesson } from '../src/lessons/math/plan'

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

// ── 1. 前一天（跨月、跨年、閏年） ──────────────────────────
{
  assert.equal(dayBefore('2026-12-16'), '2026-12-15')
  assert.equal(dayBefore('2026-03-01'), '2026-02-28')
  assert.equal(dayBefore('2028-03-01'), '2028-02-29')
  assert.equal(dayBefore('2027-01-01'), '2026-12-31')
  ok('前一天：跨月、跨年、閏年都對')
}

// ── 2. 挑戰題隔天一次 ─────────────────────────────────────
{
  // 每天都上課：出、不出、出、不出……（兩科各自算）
  for (const subject of ['english', 'math'] as const) {
    let st: StarDays = {}
    const seen: boolean[] = []
    for (const d of days('2026-12-20', 14)) {
      const r = chooseStar(st, subject, d)
      seen.push(r.on)
      st = r.state
      // 同一天再進來（接著上、複習）：跟第一次一樣，紀錄不再變
      const again = chooseStar(st, subject, d)
      assert.equal(again.on, r.on, `${subject} ${d} 同一天再進來要一樣`)
      assert.equal(again.changed, false)
    }
    assert.deepEqual(seen, Array.from({ length: 14 }, (_, i) => i % 2 === 0), `${subject} 每天上課要隔天出`)
    assert.equal(seen.filter(Boolean).length, 7)
  }
  // 隔一天才上課：每次都出（不會因為剛好碰到「不出的那天」就一直沒有）
  {
    let st: StarDays = {}
    for (const d of days('2026-12-20', 20).filter((_, i) => i % 2 === 0)) {
      const r = chooseStar(st, 'math', d)
      assert.equal(r.on, true, `${d} 隔天才上課要出`)
      st = r.state
    }
  }
  // 兩科分開：英文今天出過，不影響數學
  {
    const r = chooseStar({ english: '2026-12-19' }, 'math', '2026-12-20')
    assert.equal(r.on, true)
    assert.equal(chooseStar({ english: '2026-12-19' }, 'english', '2026-12-20').on, false)
  }
  // 沒有紀錄（新帳號、重置）：照出
  assert.equal(starDay(undefined, '2026-12-20'), true)
  ok('挑戰題隔天一次：每天上課出、不出輪流；同一天再進來一樣；隔天才上課每次都出；兩科分開；沒紀錄照出')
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
        assert.ok(!q.stretch && q.skill === `letter:${q.L}`, '玩一玩照舊算熟練（考）')
      }
      if (look === 'flip') {
        assert.equal(cards.length, 3, '翻翻牌照舊翻 3 對')
        assert.ok(qs.every((q) => q.options.every((o) => cards.includes(o.id))))
      }
    }
  }
  // n 給 1：只剩今天的字母（函式本身。用真玩具那一堂 T-198 起照舊 2 題、不疊加少一題，見 scripts/test-toy.ts 的 5b）
  assert.deepEqual(
    playQs('C', ['A', 'H'], pool, [], 'bubbles', rng(1), PLAY_N - 1).qs.map((q) => q.L),
    ['C'],
  )
  // 沒給 n：照舊 3 題（函式本身不變，T-174 A3 的測試照舊）
  assert.equal(playQs('C', ['A', 'H'], pool, [], 'bubbles', rng(1)).qs.length, 3)
  assert.equal(flipLetters('C', ['A', 'H'], pool, []).length, 3)
  ok('英文玩一玩：2 題（今天的字母＋最優先的複習字母）、3 選 1、照舊算熟練；翻翻牌照舊 3 對；n 給 1 只出今天的字母')
}

// ── 4. 數學：沒有挑戰題的那一堂跳過 star，其他段落照舊 ──────────
{
  const star = PARTS.indexOf('star')
  const write = PARTS.indexOf('write')
  assert.ok(star >= 0 && write === star + 1, '挑戰題在寫數字前面')
  const l = (max: number) => ({ max }) as Pick<Lesson, 'max'>
  assert.equal(hasStar(l(5), true), true)
  assert.equal(hasStar(l(5), false), false, '不出的那天沒有')
  assert.equal(hasStar(l(3), true), false, '湊不出 4 選 1 也沒有（以前會停在空白畫面等大箭頭）')
  assert.equal(skipStar(star, false), write, '沒有挑戰題：直接到寫數字')
  assert.equal(skipStar(star, true), star)
  for (let p = 0; p <= PARTS.length; p++) if (p !== star) assert.equal(skipStar(p, false), p, `第 ${p} 段不跳`)
  // 出的那天題目照舊
  const lesson: Lesson = { mode: 'new', n: 4, max: 5, part: 0 }
  assert.ok(mathStarQ(lesson, rng(3)))
  ok('數學：不出挑戰題的那天跳過 star 直接寫數字，其他段落一段都不跳；出的那天題目照舊')
}

// ── 5. 英文：不出的那天做出來直接接寫寫看（index.tsx 的 makeDone 看 star 有沒有） ──
{
  const pool = taughtPool('C', [...'ABCDEFGH'], [])
  assert.ok(starQ('C', pool, [], rng(2)), '出的那天照舊有題目')
  const i = (s: string) => (LESSON_STEPS as readonly string[]).indexOf(s)
  assert.ok(i('make') < i('star') && i('star') < i('write'))
  ok('英文：挑戰題在做出來和寫寫看中間；不出的那天由 makeDone 直接接寫寫看')
}

// ── 6. 描字不縮、教 → 練 → 考的順序不變 ─────────────────────
{
  assert.deepEqual([...LESSON_STEPS], ['meet', 'trace', 'words', 'play', 'make', 'star', 'write'], '英文的段落一段都沒拿掉')
  assert.deepEqual([...PARTS], ['warm', 'count', 'game', 'make', 'star', 'write'], '數學的段落一段都沒拿掉')
  // 教（認字母、數數）在練、考前面；考（玩一玩、小遊戲）每堂都有
  const en = (s: string) => (LESSON_STEPS as readonly string[]).indexOf(s)
  assert.ok(en('meet') < en('trace') && en('trace') < en('play') && en('play') < en('write'))
  const ma = (s: string) => (PARTS as readonly string[]).indexOf(s)
  assert.ok(ma('count') < ma('game') && ma('game') < ma('write'))
  assert.ok(playCount(PLAY_N, true) >= 1, '用真玩具那一堂玩一玩也還有題目（考）')
  ok('描字（英文描大小寫、寫寫看；數學寫數字）一段都沒拿掉；教 → 練 → 考的順序不變，每堂都有考的題目')
}

// ── 7. 熟練的計算：挑戰題沒出的那天不受影響 ──────────────────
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
  // 挑戰題（對、錯都有）只出在一半的日子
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
  ok('熟練的計算：挑戰題出不出、答對答錯，英文字母和數學數量、數字的熟練都一樣')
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
  const enStarDay = en(PLAY_N, true)
  const enOffDay = en(PLAY_N, false)
  const maBefore = ma(true)
  const maOffDay = ma(false)
  assert.ok(enStarDay < enBefore && enOffDay < enStarDay)
  assert.ok(maOffDay < maBefore)
  // 兩天平均（一天有挑戰題、一天沒有）
  const enAvg = (enStarDay + enOffDay) / 2
  const maAvg = (maBefore + maOffDay) / 2
  // 描字的秒數不變（只縮玩一玩和挑戰題）
  const trace = EN.trace + EN.write
  assert.ok(Math.abs(enBefore - enAvg - (EN.playQ * (3 - PLAY_N) + EN.star / 2)) < 1e-9, '省下來的只有玩一玩和挑戰題')
  console.log(`   英文：改以前 ${mmss(enBefore)}；有挑戰題的那天 ${mmss(enStarDay)}、沒有的那天 ${mmss(enOffDay)}（兩天平均 ${mmss(enAvg)}），描字 ${trace} 秒不變`)
  console.log(`   數學：改以前 ${mmss(maBefore)}；沒有挑戰題的那天 ${mmss(maOffDay)}（兩天平均 ${mmss(maAvg)}），描數字 ${MA.write} 秒不變`)
  ok(`照設計值：英文 ${mmss(enBefore)} → ${mmss(enOffDay)}～${mmss(enStarDay)}、數學 ${mmss(maBefore)} → ${mmss(maOffDay)}～${mmss(maBefore)}，都比改以前短，描字秒數不變`)
}

console.log('ALL PASS')
