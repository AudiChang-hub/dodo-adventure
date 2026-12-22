// 兩個分頁同時開的存檔（T-207 驗收退回）：重置之後舊分頁不能把舊資料寫回來、寫入失敗再試不重複加、連著存不重複加。
// 用真的 achievements.ts、pals-store.ts、reset.ts，資料庫換成記憶體裡的一份（有交易、可以讓提交失敗）；另一個分頁＝直接改那一份。
// 執行：npx tsx scripts/test-tab-keep.ts
import assert from 'node:assert/strict'
import { AsyncLocalStorage } from 'node:async_hooks'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

/** 舊分頁發現重置過就不再存東西：要從頭來的那一段（舊分頁敲蛋）另外開一個自己跑 */
const PART = process.env.PART ?? 'main'

let reloads = 0
Object.assign(globalThis, {
  window: { addEventListener() {}, removeEventListener() {}, setTimeout, clearTimeout },
  document: { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' },
  location: { reload: () => void reloads++ },
})
process.on('unhandledRejection', (e) => {
  if (!String(e).includes('存不進去')) throw e
})

// ── 記憶體裡的 kv：交易一個接一個；failing 的時候提交都失敗（整個退回去）──
let rows = new Map<string, unknown>()
let failing = false
const inTx = new AsyncLocalStorage<Map<string, unknown>>()
let tail: Promise<unknown> = Promise.resolve()
const tx = <T>(fn: () => T | Promise<T>): Promise<T> => {
  if (inTx.getStore()) return Promise.resolve(fn())
  const run = tail.then(async () => {
    const work = structuredClone(rows)
    const out = await inTx.run(work, async () => fn())
    if (failing) throw new Error('存不進去')
    rows = work
    return out
  })
  // 跟 IndexedDB 一樣：上一個交易的「完成」是一個獨立的事件，等在它後面的程式都跑完，下一個交易才開始
  tail = run.catch(() => {}).then(() => new Promise((r) => setTimeout(r, 0)))
  return run
}
const cur = () => inTx.getStore()!
const kv = {
  get: (k: string) => tx(() => (cur().has(k) ? { key: k, value: structuredClone(cur().get(k)) } : undefined)),
  put: (r: { key: string; value: unknown }) => tx(() => void cur().set(r.key, structuredClone(r.value))),
  bulkDelete: (ks: string[]) => tx(() => ks.forEach((k) => cur().delete(k))),
  toCollection: () => ({ primaryKeys: () => tx(() => [...cur().keys()]) }),
  where: () => ({
    equals: (k: string) => ({
      modify: (fn: (r: { key: string; value: unknown }) => void) =>
        tx(() => {
          if (!cur().has(k)) return 0
          const r = { key: k, value: structuredClone(cur().get(k)) }
          fn(r)
          cur().set(k, structuredClone(r.value))
          return 1
        }),
    }),
  }),
}
const { db, today } = await import('../src/lib/db')
const D = db as unknown as Record<string, unknown>
D.kv = kv
D.transaction = (_m: string, _t: unknown, fn: () => Promise<unknown>) => tx(fn)
for (const t of ['attempts', 'sessions', 'skills', 'levels', 'friends', 'growthLog', 'chapters', 'drawings']) D[t] = { clear: async () => {}, toArray: async () => [] }
const settle = async () => {
  for (let i = 0; i < 5; i++) await tail.then(() => new Promise((r) => setTimeout(r, 0)))
}

const ach = await import('../src/lib/achievements')
const pals = await import('../src/lib/pals-store')
const { wipeLocal } = await import('../src/lib/reset')
const egg = await import('../src/lessons/friend/today')
type FriendToday = import('../src/lib/friend-dex').FriendToday
type Store = import('../src/lib/achievements').Store
type Pals = import('../src/lib/pals').Pals
const saved = () => rows.get('achieve') as Store
const savedPals = () => rows.get('pals') as Pals

let n = 0
const bad: string[] = []
const t = async (name: string, fn: () => Promise<void>, part = 'main') => {
  if (part !== PART) return
  n++
  try {
    await fn()
    console.log(`ok ${n} ${name}`)
  } catch (e) {
    bad.push(name)
    console.log(`not ok ${n} ${name}\n   ${String((e as Error).message).split('\n').slice(0, 12).join('\n   ')}`)
  }
}

const why = { round: 0, learn: 0, fix: 0, level: 0 }
const day = today()
const sticker = (id: string, ts: number) => ({ id, ts, date: '2026-11-01', kind: 'sticker' as const, art: 'lion', seed: 3 + ts, why })
/** 沒有記號的舊存檔：6 張，後 3 張還沒點過；貼紙卡 1 顆星、修好 3 次 */
const OLD = Array.from({ length: 6 }, (_, i) => `old-${i}`)
rows.set('achieve', { v: 2, log: OLD.map((id, i) => sticker(id, i + 1)), best: {}, fixes: 3, seen: OLD.slice(0, 3), card: { stars: 1, why: { ...why, round: 1 }, feature: { art: 't-rex', seed: 1 } }, picks: [], since: 0 })
rows.set('pals', { 'old-0': { together: 5, shownStage: 1 } })
await ach.loadAchievements()
await pals.loadPals()

/** 一題「錯了自己改好」：程式車庫的還會多一次「修好」 */
const fix = () => ach.noteAttempt({ game: 'ph-start', itemId: 'x', skill: 'x', answer: 'x', level: 1, phase: 'quiz', firstTryCorrect: false, attempts: 2, hintUsed: false, metrics: { fixed: 1 } } as never, false)
/** 玩完一關（玩完一顆星＋自己改正一顆星）、修好一次 */
const round = () => {
  ach.beginRound('ph-start')
  fix()
  ach.endRound('ph-start')
}
/** 另一個分頁寫了一次 */
const other = (a: (s: Store) => void, p: (s: Pals) => void = () => {}) => {
  const [s, q] = [structuredClone(saved()), structuredClone(savedPals())]
  a(s)
  p(q)
  rows.set('achieve', s)
  rows.set('pals', q)
}
const total = (s: Store) => s.picks.length * ach.CARD_GOAL + s.card.stars

await t('沒有重置記號的舊存檔照常：點一張、玩一次，貼紙一張不少', async () => {
  ach.markSeen(ach.album().find((s) => s.fresh)!)
  pals.together('old-0', 'play')
  await settle()
  assert.deepEqual(saved().log.map((m) => m.id), OLD)
  assert.equal(saved().seen.length, 4)
  assert.equal(savedPals()['old-0'].together, 6)
  assert.equal(reloads, 0)
})

await t('一個分頁連著存（不等寫完）：星星、修好次數、玩都不重複加', async () => {
  const [s0, f0, p0] = [total(saved()), saved().fixes, savedPals()['old-0'].together]
  for (let i = 0; i < 3; i++) round()
  pals.together('old-0', 'play')
  pals.together('old-0', 'play')
  pals.together('old-1', 'play')
  pals.together('old-1', 'play')
  await settle()
  assert.equal(total(saved()) - s0, 6)
  assert.equal(saved().fixes - f0, 3)
  assert.equal(savedPals()['old-0'].together - p0, 2)
  assert.equal(savedPals()['old-1'].together, 5)
})

for (const k of [1, 2]) {
  await t(`另一個分頁寫過，這個分頁連 ${k} 次存不進去，再存一次：兩邊的星星、修好次數、玩都只加一次`, async () => {
    const id = `old-${k + 1}`
    const [s0, f0] = [total(saved()), saved().fixes]
    other(
      (s) => {
        s.card = { ...s.card, stars: s.card.stars + 1, why: { ...s.card.why, round: s.card.why.round + 1 } }
        s.fixes += 1
      },
      (p) => void (p[id] = { together: 4, shownStage: 1, togetherDay: { d: day, n: 1, k: ['play'] }, days: { [day]: { n: 1, k: ['play'] } } }),
    )
    failing = true
    pals.together(id, 'play')
    for (let i = 0; i < k; i++) {
      round()
      await settle()
    }
    failing = false
    assert.equal(saved().fixes, f0 + 1, '失敗的沒有寫進去')
    ach.markSeen(ach.album().find((s) => s.fresh)!)
    pals.setAcc(id, 'crown')
    await settle()
    assert.equal(saved().fixes - f0, 1 + k, '修好次數')
    assert.equal(total(saved()) - s0, 1 + 2 * k, '星星')
    assert.equal(savedPals()[id].together, 5, '玩')
    assert.equal(ach.cardState().stars, saved().card.stars, '畫面跟存檔一樣')
  })
}

// ── 今天的蛋（friend.today）跟圖鑑對不起來（T-207 複驗退回）──
const todays = () => rows.get('friend.today') as FriendToday
const inDex = (id: string) => saved().log.filter((m) => m.id === id)

await t('平常孵蛋：一顆一位、從寶寶開始；再打開、再孵都是同一位', async () => {
  const x = await egg.hatch(await egg.ensureToday())
  await settle()
  assert.equal(x.id, x.hid)
  assert.equal(inDex(x.id!).length, 1)
  assert.deepEqual(savedPals()[x.id!], { together: 0, shownStage: 0 })
  const all = structuredClone([...rows])
  assert.deepEqual(await egg.ensureToday(), x)
  assert.deepEqual(await egg.hatch(await egg.ensureToday()), x)
  await settle()
  assert.deepEqual([...rows], all, '再打開什麼都不改')
})

await t('孵到一半關掉（圖鑑有、今天的蛋還沒記）：補完，還是同一位', async () => {
  const { id, ...half } = todays()
  rows.set('friend.today', { ...half, seg: 'egg' })
  const x = await egg.ensureToday()
  await settle()
  assert.equal(x.id, id)
  assert.equal(inDex(id!).length, 1)
})

for (const [name, seg, pal] of [
  ['認識到一半', 'math', { together: 2, shownStage: 0, togetherDay: { d: day, n: 2, k: ['en', 'feed'] } }],
  ['認識完了', 'done', { together: 3, shownStage: 0 }],
  ['連養成也沒有', 'en', null],
] as const) {
  await t(`今天的朋友記了「已孵」、圖鑑卻沒有（${name}）：同一顆蛋補回來，不多孵、不重複給陪伴、印章還在`, async () => {
    const id = `lost-${seg}`
    const was = { date: day, art: 'lion', seed: 4321, L: 'C', word: 'lion', hid: id, id, seg }
    const stamps = { [id]: { L: ['C'], n: [3], g: [] } }
    rows.set('friend.today', was)
    rows.set('friend.stamps', stamps)
    if (pal) rows.set('pals', { ...savedPals(), [id]: structuredClone(pal) })
    await pals.loadPals()
    const before = saved().log.length
    const [x] = await Promise.all([egg.ensureToday(), egg.ensureToday()])
    await settle()
    assert.deepEqual(x, was)
    assert.deepEqual(await egg.ensureToday(), was)
    await settle()
    assert.equal(saved().log.length, before + 1)
    const [m] = inDex(id)
    assert.deepEqual([m.kind, m.date, (m as { art: string }).art, (m as { seed: number }).seed], ['sticker', day, 'lion', 4321])
    assert.ok(ach.friendByKey(id), '點得進去：朋友卡找得到牠')
    assert.deepEqual(savedPals()[id], pal ?? { together: 0, shownStage: 0 })
    assert.deepEqual(rows.get('friend.stamps'), stamps)
    assert.deepEqual(todays(), was)
    assert.equal(pals.babyToday(), id)
  })
}

await t('另一個分頁孵的、這個分頁還不知道：打開今天的蛋，還是那一筆，陪伴不多不少', async () => {
  const id = 'other-tab'
  const was = { date: day, art: 'lion', seed: 99, L: 'C', word: 'lion', hid: id, id, seg: 'en' }
  const m = { kind: 'sticker', id, ts: Date.now() - 1000, date: day, art: 'lion', seed: 99, why }
  const pal = { together: 2, shownStage: 0, days: { [day]: { n: 2, k: ['en', 'feed'] } } }
  rows.set('achieve', { ...saved(), log: [...saved().log, m] })
  rows.set('pals', { ...savedPals(), [id]: pal })
  rows.set('friend.today', was)
  assert.deepEqual(await egg.ensureToday(), was)
  await settle()
  assert.deepEqual(inDex(id), [m])
  assert.deepEqual(savedPals()[id], pal)
  assert.deepEqual(pals.getPal(id), pal)
})

await t('隔天換一顆新的蛋；昨天不見的不會補到今天', async () => {
  const old = { ...todays(), date: '2026-01-01', id: 'lost-old', hid: 'lost-old' }
  rows.set('friend.today', old)
  rows.set('friend.days', { '2026-01-01': old })
  const x = await egg.ensureToday()
  await settle()
  assert.equal(x.id, undefined)
  assert.equal(x.seg, 'egg')
  assert.notEqual(x.hid, 'lost-old')
  assert.equal(inDex('lost-old').length, 0)
})

await t(
  '重置後，舊分頁敲蛋：今天的蛋不寫成「已孵」，新的一份原封不動，重新載入',
  async () => {
    const mine = await egg.ensureToday()
    await wipeLocal({ keepDrawings: true })
    const theirs = { date: day, art: 'bus', seed: 7, L: 'B', word: 'bus', hid: 'their-egg', seg: 'egg' }
    rows.set('achieve', { v: 2, log: [], best: {}, fixes: 0, seen: [], card: { stars: 0, why, feature: { art: 'bus', seed: 2 } }, picks: [], since: 5 })
    rows.set('friend.today', theirs)
    rows.set('friend.days', { [day]: theirs })
    const before = structuredClone([...rows])
    await egg.hatch(mine)
    await settle()
    assert.deepEqual([...rows], before)
    assert.ok(reloads > 0, '重新載入')
  },
  'hatch',
)

await t('重置：學習資料清掉、換一個新的記號；家長設定留著', async () => {
  rows.set('settings', { a: 1 })
  await wipeLocal({ keepDrawings: true })
  const mark = rows.get('reset.mark')
  assert.deepEqual([...rows.keys()].sort(), ['reset.mark', 'settings'])
  await wipeLocal({ keepDrawings: true })
  assert.ok(mark && rows.get('reset.mark') && rows.get('reset.mark') !== mark, '每次重置都不一樣')
})

await t('重置後，舊分頁點貼紙、陪朋友：舊貼紙、舊陪伴不會寫回來，新的一份原封不動；舊分頁重新載入', async () => {
  const fresh = { v: 2, log: [sticker('new-1', 9)], best: {}, fixes: 0, seen: [], card: { stars: 0, why, feature: { art: 'bus', seed: 2 } }, picks: [], since: 5 }
  const baby = { 'new-1': { together: 1, shownStage: 0 } }
  rows.set('achieve', fresh)
  rows.set('pals', baby)
  const before = structuredClone([fresh, baby])
  // 舊分頁手上還是舊的：連著做好幾件事都不出錯
  round()
  ach.hatchFriend({ art: 'lion', seed: 9 }, 'old-hatch')
  pals.bornPal('old-hatch')
  pals.together('old-0', 'play')
  await settle()
  pals.together('old-0', 'feed')
  pals.setAcc('old-1', 'crown')
  fix()
  await settle()
  await pals.loadPals()
  await settle()
  assert.deepEqual([saved(), savedPals()], before)
  assert.ok(!ach.album().some((s) => s.key.startsWith('old')), '舊分頁的記憶體也換成新的（不會上傳舊的）')
  assert.ok(!pals.palsForSync()['old-0'], '陪伴也是')
  assert.ok(reloads > 0, '重新載入')
})

if (PART === 'main') {
  const r = spawnSync(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url)], { env: { ...process.env, PART: 'hatch' }, encoding: 'utf8' })
  const out = r.stdout.split('\n').filter((l) => !l.startsWith('ALL PASS'))
  process.stdout.write(out.join('\n').replace(/^(not ok|ok) 1/m, (_x, a) => `${a} ${n + 1}`))
  n++
  if (r.status !== 0) bad.push('舊分頁敲蛋')
  if (r.status !== 0) console.log(r.stderr)
}
if (bad.length) {
  console.log(`\n${bad.length} 項不合格`)
  process.exit(1)
}
console.log(`ALL PASS（${n} 項）`)
process.exit(0)
