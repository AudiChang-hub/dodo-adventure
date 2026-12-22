// 兩個分頁同時開，存檔合在一起（T-207，src/lib/tab-merge.ts）。執行：npx tsx scripts/test-tab-merge.ts
import assert from 'node:assert/strict'
import { DAY_MAX, addTogether, grown, newborn, palOf, type Pal, type Pals, type Together } from '../src/lib/pals'
;(globalThis as unknown as { window: unknown }).window = { addEventListener() {}, removeEventListener() {} }
const { mergeAchieve, mergePals } = await import('../src/lib/tab-merge')
const { CARD_GOAL, stickerMilestone } = await import('../src/lib/achievements')
type Store = import('../src/lib/achievements').Store

let n = 0
const t = (name: string, fn: () => void) => {
  fn()
  n++
  console.log(`ok ${n} ${name}`)
}
const D = '2026-12-22'
const E = '2026-12-23'
const add = (all: Pals, id: string, day: string, ...ks: Together[]): Pals => ({ ...all, [id]: ks.reduce((p, k) => addTogether(p, day, k, k === 'feed' ? 'apple' : undefined), palOf(all, id)) })
const clone = <T>(x: T): T => structuredClone(x)

const why = (round = 0) => ({ round, learn: 0, fix: 0, level: 0 })
const sticker = (id: string, ts = 1) => stickerMilestone({ art: 'lion', seed: 3 }, why(), { id, ts, date: D })
function store(): Store {
  return { v: 2, log: [sticker('s1'), sticker('s2', 2)], best: { park: 2 }, fixes: 1, seen: ['s1'], card: { stars: 2, why: why(2), feature: { art: 't-rex', seed: 1 } }, picks: [{ ts: 5, why: why(5), feature: { art: 'bus', seed: 9 } }], since: 0 }
}

t('只有一個分頁：原封不動，寫進去的就是記憶體的那一份', () => {
  const base: Pals = { a: newborn() }
  const mine = add(base, 'a', D, 'en')
  assert.equal(mergePals(base, mine, clone(base)), mine)
  const s = store()
  const m = { ...s, seen: ['x'] }
  assert.equal(mergeAchieve(s, m, clone(s)), m)
})

t('兩邊陪不同的朋友、各孵一位：都在', () => {
  const base: Pals = { a: newborn(), b: newborn() }
  const mine = { ...add(base, 'a', D, 'en'), c: newborn() }
  const disk = clone({ ...add(base, 'b', D, 'play', 'play'), d: newborn() })
  const out = mergePals(base, mine, disk)
  assert.deepEqual(Object.keys(out).sort(), ['a', 'b', 'c', 'd'])
  assert.equal(out.a.together, 1)
  assert.equal(out.b.together, 2)
})

t('同一位：玩加起來，一天最多 3 次；餵、上課一天還是一次', () => {
  const base: Pals = { a: addTogether(newborn(), '2026-12-21', 'play') }
  const go = (x: Together[], y: Together[]) => mergePals(base, add(base, 'a', D, ...x), clone(add(base, 'a', D, ...y))).a
  assert.equal(go(['play'], ['play']).together, 3)
  assert.equal(go(['feed'], ['feed']).together, 2)
  assert.equal(go(['en', 'play'], ['en', 'math']).together, 4)
  const full = go(['play', 'play'], ['play', 'play'])
  assert.equal(full.together, 1 + DAY_MAX)
  assert.deepEqual(full.togetherDay, { d: D, n: 3, k: ['play'] })
  assert.deepEqual(full.days?.[D], { n: 3, k: ['play'] })
  assert.deepEqual(full.days?.['2026-12-21'], { n: 1, k: ['play'] })
  // 滿了以後再陪也不會多
  assert.equal(addTogether(full, D, 'move').together, 4)
})

t('以前的貼紙（沒有養成紀錄，從 3 次開始）：兩邊各陪一次是 5 次，不是 8 次', () => {
  assert.equal(mergePals({}, add({}, 'old', D, 'play'), add({}, 'old', D, 'play')).old.together, 5)
})

t('過了午夜的分頁：兩天各算各的，今天的排最後', () => {
  const base: Pals = { a: newborn() }
  const out = mergePals(base, add(base, 'a', D, 'play', 'play', 'play'), clone(add(base, 'a', E, 'play', 'feed'))).a
  assert.equal(out.together, 5)
  assert.equal(out.days?.[D].n, 3)
  assert.equal(out.days?.[E].n, 2)
})

t('長大、配件、小角落：兩邊各改一樣，都留著；階段不退', () => {
  const big: Pal = { ...newborn(), together: 11, shownStage: 1 }
  const base: Pals = { a: big }
  const mine: Pals = { a: { ...big, acc: 'crown' } }
  const disk: Pals = { a: { ...grown(big, D), corner: { bed: 1, quilt: 0, lamp: 2, toy: 0 } } }
  const out = mergePals(base, mine, disk).a
  assert.equal(out.shownStage, 2)
  assert.deepEqual(out.grownOn, [D])
  assert.equal(out.acc, 'crown')
  assert.deepEqual(out.corner, { bed: 1, quilt: 0, lamp: 2, toy: 0 })
  // 反過來：這個分頁長大了，另一個分頁挑了配件
  const back = mergePals(base, disk, mine).a
  assert.equal(back.shownStage, 2)
  assert.equal(back.acc, 'crown')
})

t('誰先寫都一樣；合過再合一次不會變多', () => {
  const base: Pals = { a: newborn(), b: newborn() }
  const x = add(add(base, 'a', D, 'en', 'play'), 'b', D, 'bed')
  const y = add(add(base, 'a', D, 'play'), 'b', D, 'bed', 'wash')
  const [p, q] = [mergePals(base, x, clone(y)), mergePals(base, y, clone(x))]
  for (const k of ['a', 'b']) assert.equal(p[k].together, q[k].together)
  assert.equal(p.a.together, 3)
  assert.equal(p.b.together, 2)
  assert.equal(mergePals(p, p, clone(p)), p)
})

t('圖鑑：兩邊各孵一位、各點過一張，都在，舊的一張不少；同一位不會變兩位', () => {
  const s = store()
  const out = mergeAchieve(s, { ...s, log: [...s.log, sticker('new', 9)], seen: ['s1', 's2'] }, clone({ ...s, log: [...s.log, sticker('b', 8), sticker('new', 9)], best: { park: 4 }, fixes: 2 }))
  assert.deepEqual(out.log.map((m) => m.id), ['s1', 's2', 'b', 'new'])
  assert.deepEqual(out.seen, ['s1', 's2'])
  assert.equal(out.best.park, 4)
  assert.equal(out.fixes, 2)
  assert.deepEqual(Object.keys(out).sort(), Object.keys(s).sort())
})

t('貼紙卡：兩邊各多幾顆加起來，加到滿多一張待選；挑走的不會回來', () => {
  const s = store()
  const card = (stars: number) => ({ ...s.card, stars, why: why(stars) })
  assert.equal(mergeAchieve(s, { ...s, card: card(3) }, clone({ ...s, card: card(3) })).card.stars, 4)
  const full = mergeAchieve(s, { ...s, card: card(4) }, clone({ ...s, card: card(4) }))
  assert.equal(full.card.stars, 6 - CARD_GOAL)
  assert.equal(full.picks.length, 2)
  const took = mergeAchieve(s, { ...s, picks: [], log: [...s.log, sticker('got', 7)] }, clone({ ...s, seen: ['s1', 's2'] }))
  assert.equal(took.picks.length, 0)
  assert.equal(took.log.length, 3)
  assert.equal(took.card.stars, 2)
})

console.log(`ALL PASS（${n} 項）`)
