// 首頁三個入口的課（T-210，src/lessons/free/rules.ts）的單元測試。
// 執行：npx tsx scripts/test-free-lessons.ts（npm run verify 的「單元：首頁三個入口」）
// 驗收：同一天英文連進 27 次、數字 6 次、中文 5 次都照輪；換輪不會馬上又是剛剛那個；家長挑的篇當天第一次先上；玩法每次換；
// 入口的課不算今天的朋友上完、不開遊戲角；從入口先上過課，今天朋友的字母不變；新的存檔重置時會清掉。
import assert from 'node:assert/strict'
import { FREE_KEY, FREE_LOG_KEY, freeMathLesson, nextInRound, nextText, numberPool, openNumbers, otherWorlds, pendingPick, reviewOf, varyEach, type ParentPick, type Round, type Vary, type ZhRound } from '../src/lessons/free/rules'
import { ZH_ORDER } from '../src/lessons/chinese/free'
import { ORDER } from '../src/lessons/english/data'
import { chooseToday } from '../src/lessons/english/today-plan'
import { freePlan, planFor } from '../src/lessons/english/plan'
import { countHowMany, countRounds, giveRounds, reviewQs } from '../src/lessons/math/plan'
import { GIVE_PLAYS } from '../src/lessons/math/plays'
import { WORLDS } from '../src/lib/today-world'
import { playGate } from '../src/lib/play-gate'
import { LESSON_LOG_KEY } from '../src/lib/lesson-log'
import { readiness, type LessonRun } from '../src/lib/readiness'

// reset.ts 一載入就看網址、掛事件
Object.assign(globalThis, {
  window: { addEventListener() {}, removeEventListener() {}, setTimeout, clearTimeout },
  document: { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' },
  location: { hash: '', search: '' },
})
const { KEEP_KV } = await import('../src/lib/reset')

let n = 0
const t = (name: string, fn: () => void) => {
  fn()
  n++
  console.log(`ok ${n} - ${name}`)
}
const D = '2026-12-23'
/** 固定的亂數：每一種種子都試 */
const rng = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
function walk<T>(pool: readonly T[], times: number, seed: number, avoid?: T, start?: Round<T>) {
  const rnd = rng(seed)
  let r = start
  return Array.from({ length: times }, () => {
    const x = nextInRound(pool, r, avoid, rnd)
    r = x.round
    return x.pick
  })
}

t('英文同一天連進 27 次：前 26 個都不同，第 27 個不是剛剛那個（200 種亂數）', () => {
  for (let s = 1; s <= 200; s++) {
    const xs = walk([...ORDER], 27, s)
    assert.equal(new Set(xs.slice(0, 26)).size, 26)
    assert.notEqual(xs[26], xs[25])
  }
})
t('數字連進 6 次：前 5 個都不同，第 6 個不是剛剛那個；還沒熟練不出 6～10，熟練了 10 個輪', () => {
  assert.deepEqual(numberPool(false), [1, 2, 3, 4, 5])
  assert.deepEqual(numberPool(true), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  for (let s = 1; s <= 200; s++) {
    const xs = walk(numberPool(false), 6, s)
    assert.equal(new Set(xs.slice(0, 5)).size, 5)
    assert.notEqual(xs[5], xs[4])
    assert.equal(new Set(walk(numberPool(true), 10, s)).size, 10)
  }
})
t('輪到一半熟練了：這一輪接著上沒上過的 6～10', () => {
  const xs = walk(numberPool(true), 7, 3, undefined, { seen: [1, 2, 3], last: 3 })
  assert.deepEqual([...xs].sort((a, b) => a - b), [4, 5, 6, 7, 8, 9, 10])
})
t('今天朋友的字母排到這一輪最後，還是輪得到', () => {
  for (let s = 1; s <= 50; s++) assert.equal(walk([...ORDER], 26, s, 'C')[25], 'C')
})
t('只有一個可以挑、存檔是空的也不會壞', () => {
  assert.deepEqual(walk(['x'], 3, 1), ['x', 'x', 'x'])
})
t('數學課：從頭上，選項只用教過的數字，不超過 10', () => {
  assert.deepEqual(freeMathLesson(2, 4), { mode: 'review', n: 2, max: 4, part: 0 })
  assert.deepEqual(freeMathLesson(5, 1), { mode: 'review', n: 5, max: 5, part: 0 })
  assert.equal(freeMathLesson(3, 99).max, 10)
})
t('全新的孩子連進數字入口（T-211）：從 1 開始一個一個開，題目、選項只有上過的和這一堂的；都上過才隨便輪', () => {
  for (let s = 1; s <= 200; s++) {
    const rnd = rng(s)
    const seen = new Set<number>()
    let r: Round<number> | undefined
    let top = 0
    const xs = Array.from({ length: 8 }, () => {
      const x = nextInRound(openNumbers(false, 0, top), r, undefined, rnd)
      r = x.round
      top = Math.max(top, x.pick)
      seen.add(x.pick)
      const l = freeMathLesson(x.pick, top)
      const asked = [l.n, ...countRounds(l).flatMap((c) => [c.n, ...(countHowMany(l, c.n) ?? [])]), ...giveRounds(l).map((g) => g.n), ...reviewQs(l).flatMap((q) => [q.n, ...q.options])]
      for (const k of asked) assert.ok(seen.has(k), `第 ${seen.size} 堂（數字 ${l.n}）考到沒教過的 ${k}`)
      return x.pick
    })
    assert.deepEqual(xs.slice(0, 5), [1, 2, 3, 4, 5])
    xs.forEach((x, i) => i && assert.notEqual(x, xs[i - 1]))
  }
})
t('上過數學的孩子可以挑的數字照舊：1～5 都有，熟練了到 10，不看入口上過哪些', () => {
  for (let taught = 1; taught <= 10; taught++)
    for (const top of [0, 3, 10])
      for (const firm of [false, true]) assert.deepEqual(openNumbers(firm, taught, top), numberPool(firm))
})

const zhWalk = (times: number, done: number[], start: number, pick: ParentPick = null, z?: ZhRound) =>
  Array.from({ length: times }, () => {
    const x = nextText(ZH_ORDER, z, new Set(done), start, pick, D)
    z = x.z
    return x.day
  })
t('中文 180 篇；連進 5 次都不同，從還沒上過的下一篇接著（中途離開也算用掉）', () => {
  assert.equal(ZH_ORDER.length, 180)
  assert.deepEqual(zhWalk(5, [1, 2, 3], 4), [4, 5, 6, 7, 8])
  assert.deepEqual(zhWalk(3, [1, 2, 3, 5], 4), [4, 6, 7])
})
t('中文每天的排課那一篇上過了，也不會再上一次；到最後一篇從頭找沒上過的', () => {
  assert.deepEqual(zhWalk(2, [1, 2, 3], 3), [4, 5])
  assert.deepEqual(zhWalk(3, [], 179), [179, 180, 1])
})
t('中文 180 篇都上過才重來，換輪不會馬上又是剛剛那一篇', () => {
  const xs = zhWalk(361, [], 1)
  assert.equal(new Set(xs.slice(0, 180)).size, 180)
  assert.equal(new Set(xs.slice(180, 360)).size, 180)
  xs.forEach((x, i) => i && assert.notEqual(x, xs[i - 1]))
  // 舊存檔已經全部上過
  assert.equal(new Set(zhWalk(180, [...ZH_ORDER], 1)).size, 180)
})
t('家長挑的篇：當天第一次進去先上，之後回到原本的順序；昨天挑的不算；同一天再挑一次再上', () => {
  const pick = { date: D, day: 50, at: 1 }
  assert.deepEqual(zhWalk(4, [1, 2, 3], 4, pick), [50, 4, 5, 6])
  assert.deepEqual(zhWalk(2, [1, 2, 3], 4, { ...pick, date: '2026-12-22' }), [4, 5])
  assert.equal(zhWalk(1, [50], 4, pick)[0], 50, '上過的篇也可以挑')
  const once = nextText(ZH_ORDER, undefined, new Set(), 4, pick, D).z
  assert.equal(pendingPick(ZH_ORDER, once, pick, D), null)
  assert.equal(pendingPick(ZH_ORDER, once, { ...pick, at: 2 }, D), 50)
  // 舊版存的沒有 at
  assert.deepEqual(zhWalk(2, [], 4, { date: D, day: 50 }), [50, 4])
})
t('結尾小複習：前 1 次、前 7 次上完的，不出這一篇', () => {
  assert.deepEqual(reviewOf([1, 2, 3, 4, 5, 6, 7], 8, [1, 7]), [7, 1])
  assert.deepEqual(reviewOf([3], 3, [1, 7]), [])
})

t('玩法每次進來換一種：連兩次一定不同，一輪都用過才重複；接著每天的課剛用過的', () => {
  let v: Vary = {}
  const xs = Array.from({ length: 30 }, (_, i) => {
    const r = varyEach(v, 'math.give', GIVE_PLAYS, [GIVE_PLAYS[0]], rng(i + 1))
    v = r.vary
    return r.kind
  })
  assert.notEqual(xs[0], GIVE_PLAYS[0])
  xs.forEach((x, i) => i && assert.notEqual(x, xs[i - 1]))
  assert.equal(new Set(xs.slice(0, GIVE_PLAYS.length)).size, GIVE_PLAYS.length)
  assert.ok(v['math.give'].length <= 12)
})
t('數的東西每次換：下一個世界跟剛剛那個沒有一樣的東西，每個世界都有得挑', () => {
  for (const w of WORLDS) {
    const ids = otherWorlds(WORLDS, w.id)
    assert.ok(ids.length >= 2, w.id)
    for (const id of ids) assert.ok(!WORLDS.find((x) => x.id === id)!.things.some((x) => w.things.includes(x)))
  }
})

t('今天的朋友：從入口先上過別的字母，朋友的字母還是孵蛋時那個；已經開始的照存檔', () => {
  const ctx = { school: ['A', 'B', 'C', 'S'], states: {}, last: { C: D } }
  const pl = chooseToday(planFor(null, D), null, ctx, D, 'C')
  assert.equal(pl.L, 'C')
  const on = { ...planFor(null, D), date: D, L: 'S', stage: 'trace' } as unknown as Parameters<typeof chooseToday>[1]
  assert.equal(chooseToday(planFor(on, D), on, ctx, D, 'C').L, 'S')
})
t('入口的英文課：上挑到的字母、從頭上，不是複習', () => {
  const p = freePlan(null, { L: 'Q', mz: 2 }, D)
  assert.equal(p.L, 'Q')
  assert.equal(p.review, false)
  assert.equal(p.repeat, false)
  assert.equal(p.mz, 2)
})

t('入口的課記在自己的存檔：跟今天的朋友、遊戲角看的不是同一份，重置時一起清掉', () => {
  assert.notEqual(FREE_LOG_KEY, LESSON_LOG_KEY)
  assert.ok(!KEEP_KV.has(FREE_KEY) && !KEEP_KV.has(FREE_LOG_KEY))
  // 只有入口的課：lesson.log 是空的，遊戲角關著
  assert.equal(playGate([], null, 'after', D).open, false)
})
t('下一步準備度：入口中途離開不算警訊，每天的課照算', () => {
  const run = (free: boolean, done: boolean, i: number): LessonRun => ({ subject: 'english', date: D, start: i, ...(done ? { done: i + 1 } : {}), ...(free ? { free: 1 as const } : {}) })
  const of = (runs: LessonRun[]) => Object.fromEntries(readiness({ attempts: [], runs, observation: null, today: D }).items.map((x) => [x.id, x]))
  const free = of([0, 1, 2, 3, 4].map((i) => run(true, false, i)))
  assert.ok(free['NEXT-6'].ok)
  assert.match(free['NEXT-4'].detail, /中途離開 0%/)
  assert.ok(!of([0, 1, 2, 3, 4].map((i) => run(false, false, i)))['NEXT-6'].ok)
})

console.log('ALL PASS')
