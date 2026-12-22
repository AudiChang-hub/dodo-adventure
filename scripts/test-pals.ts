// 朋友會長大（T-206 養成設計，家長 2026-12-22 12 題都選推薦）的單元測試。
// 執行：npx tsx scripts/test-pals.ts（npm run verify 的「單元：朋友會長大」）
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { DAY_MAX, GROW_AT, PAL_COLORS, addTogether, grown, menuFor, newborn, palOf, palSeed, personaOf, pickBuddy, readyToGrow, stageFor, tasteOf, whoGrows, yesterdayPal, type Pal, type Pals, type Together } from '../src/lib/pals'
import { FOODS } from '../src/content/pal-foods'
import { STICKER_ART } from '../src/content/sticker-art'
import { EMOJI } from '../src/art/emoji.generated'
import { gestureOf } from '../src/lib/gesture'

let n = 0
const t = (name: string, fn: () => void) => {
  fn()
  n++
  console.log(`ok ${n} ${name}`)
}
const D = (i: number) => `2026-12-${String(i).padStart(2, '0')}`
const many = (p: Pal, day: string, ks: Together[]) => ks.reduce((q, k) => addTogether(q, day, k), p)

t('陪伴幾次是哪個階段：3 次小朋友、再 8 次大朋友', () => {
  assert.deepEqual([...GROW_AT], [3, 11])
  assert.deepEqual([0, 2, 3, 10, 11, 99].map(stageFor), [0, 0, 1, 1, 2, 2])
})

t('一天最多 3 次；上課、照顧同一種一天只算一次，玩可以算好幾次', () => {
  assert.equal(DAY_MAX, 3)
  assert.equal(many(newborn(), D(1), ['play', 'play', 'play', 'play', 'feed']).together, 3)
  assert.equal(many(newborn(), D(1), ['feed', 'feed', 'feed']).together, 1)
  assert.equal(many(newborn(), D(1), ['en', 'math', 'en']).together, 2)
  const p = many(many(newborn(), D(1), ['play', 'play', 'play', 'play']), D(2), ['feed'])
  assert.equal(p.together, 4)
  assert.deepEqual(p.togetherDay, { d: D(2), n: 1, k: ['feed'] })
})

t('睡一覺才長大：當天滿了不長，隔天才看到；一次只長一階', () => {
  const p = many(newborn(), D(1), ['en', 'math', 'play'])
  assert.equal(p.together, 3)
  assert.equal(readyToGrow(p, D(1)), false)
  assert.equal(readyToGrow(p, D(2)), true)
  // 隔天先玩了一下才回首頁：昨天就滿了，照樣長大
  assert.equal(readyToGrow(addTogether(p, D(2), 'play'), D(2)), true)
  // 今天才滿的，今天不長
  const q = addTogether(many(newborn(), D(1), ['en', 'math']), D(2), 'play')
  assert.equal(readyToGrow(q, D(2)), false)
  assert.equal(readyToGrow(q, D(3)), true)
  const g = grown({ together: 50, shownStage: 0 })
  assert.equal(g.shownStage, 1)
  assert.equal(readyToGrow(g, D(9)), true)
  assert.equal(readyToGrow(grown(g), D(9)), false)
  assert.equal(grown(grown(g)).shownStage, 2)
})

t('平板日期調前調後：回到同一天接著算，不會重新給 3 次；中間那天照樣各算各的', () => {
  let p = many(newborn(), D(5), ['en', 'play', 'play', 'play'])
  p = many(p, D(4), ['en', 'feed'])
  assert.equal(p.together, 5)
  for (const d of [5, 4, 5, 4]) p = many(p, D(d), ['en', 'feed', 'play', 'play', 'play'])
  assert.equal(p.together, 6)
  assert.deepEqual([p.days![D(4)].n, p.days![D(5)].n], [3, 3])
  // 只有 togetherDay 的舊資料：那一天的次數也接得上
  const old: Pal = { together: 3, shownStage: 0, togetherDay: { d: D(5), n: 3, k: ['play'] } }
  assert.equal(many(many(old, D(4), ['play']), D(5), ['play']).together, 4)
  // 壞掉的 days 不會整筆不見
  assert.equal(addTogether({ ...old, days: { [D(9)]: 7 } as unknown as Pal['days'] }, D(9), 'play').together, 4)
})

t('每位朋友記最近玩過的 60 天，不會一直變大', () => {
  let p = newborn()
  for (let i = 0; i < 200; i++) p = addTogether(p, new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), 'play')
  assert.equal(p.together, 200)
  assert.equal(Object.keys(p.days!).length, 60)
})

t('長大：同一位同一天叫幾次都只長一階；日期調走再調回來，那一天也不會再長一位', () => {
  const g = grown({ together: 50, shownStage: 0 }, D(5))
  assert.equal(g.shownStage, 1)
  assert.equal(grown(g, D(5)), g)
  assert.equal(grown(g, D(6)).shownStage, 2)
  const all: Pals = { a: { ...g, together: 3 }, b: { together: 12, shownStage: 1 } }
  // 5 號長過 a，調到 6 號長過別人，再調回 5 號：5 號已經長過了
  assert.equal(whoGrows(all, ['a', 'b'], D(5), D(6)), null)
  assert.equal(whoGrows(all, ['a', 'b'], D(7), D(6)), 'b')
})

t('平板日期曾經跑到未來再改回來：長大、陪伴照常，不用等到那一天', () => {
  const p: Pal = { together: 3, shownStage: 0, togetherDay: { d: '2027-12-01', n: 1, k: ['play'] } }
  assert.equal(readyToGrow(p, D(5)), true)
  assert.equal(whoGrows({ a: p }, ['a'], D(5), '2027-12-01'), 'a')
  assert.equal(addTogether(p, D(5), 'play').together, 4)
})

t('不會退步、不會過期：隔很久沒玩，次數和階段都不變', () => {
  const p = grown(many(newborn(), D(1), ['en', 'math', 'play']))
  assert.equal(palOf({ a: p }, 'a').together, 3)
  assert.equal(palOf({ a: p }, 'a').shownStage, 1)
  assert.equal(readyToGrow(p, '2027-06-01'), false)
})

t('一天最多播一位；先是上次的夥伴，再來是陪伴最多的；其他的排到下一天', () => {
  const all: Pals = { a: { together: 3, shownStage: 0 }, b: { together: 12, shownStage: 1 }, c: { together: 5, shownStage: 1 } }
  const ks = ['a', 'b', 'c', 'old']
  assert.equal(whoGrows(all, ks, D(5), null), 'b')
  assert.equal(whoGrows(all, ks, D(5), null, 'a'), 'a')
  assert.equal(whoGrows(all, ks, D(5), D(5)), null)
  assert.equal(whoGrows(all, ks, D(6), D(5)), 'b')
  assert.equal(whoGrows({ ...all, b: grown(all.b) }, ks, D(7), D(6)), 'a')
  assert.equal(whoGrows(all, ['old'], D(5), null), null)
})

t('舊貼紙從小朋友開始，再 8 次變大朋友；一張都不用先寫資料', () => {
  const p = palOf({}, 'old')
  assert.deepEqual(p, { together: 3, shownStage: 1 })
  assert.equal(readyToGrow(p, D(1)), false)
  let q = p
  for (let d = 1; d <= 3; d++) q = many(q, D(d), ['play', 'play', 'play'])
  assert.equal(q.together, 12)
  assert.equal(readyToGrow(q, D(4)), true)
  assert.deepEqual(palOf(null, 'x'), p)
})

t('壞掉的資料用預設補，配件、小角落照留', () => {
  const p = palOf({ a: { together: 'x', shownStage: 9, acc: 'crown' } as unknown as Pal }, 'a')
  assert.equal(p.together, 3)
  assert.equal(p.shownStage, 2)
  assert.equal(p.acc, 'crown')
  assert.deepEqual(palOf({ a: 5 as unknown as Pal }, 'a'), { together: 3, shownStage: 1 })
})

t('今天的夥伴：他選的 → 今天的寶寶 → 上次的 → 最新的；重置過、不見的朋友不算', () => {
  const ks = ['new', 'b', 'c']
  assert.equal(pickBuddy({ date: D(2), id: 'c' }, D(2), 'new', ks), 'c')
  assert.equal(pickBuddy({ date: D(1), id: 'c' }, D(2), 'new', ks), 'new')
  assert.equal(pickBuddy({ date: D(1), id: 'c' }, D(2), undefined, ks), 'c')
  assert.equal(pickBuddy({ date: D(2), id: 'gone' }, D(2), undefined, ks), 'new')
  assert.equal(pickBuddy(null, D(2), undefined, []), null)
})

t('朋友記得昨天：只說昨天的，前天的不說', () => {
  const all: Pals = { a: addTogether(newborn(), D(4), 'feed', 'red-apple'), b: addTogether(newborn(), D(5), 'play', 'drive'), c: addTogether(newborn(), D(5), 'wash') }
  assert.deepEqual(yesterdayPal(all, ['a', 'b', 'c'], D(6)), { id: 'b', k: 'play', x: 'drive' })
  assert.deepEqual(yesterdayPal(all, ['a', 'b', 'c'], D(6), 'c'), { id: 'c', k: 'wash' })
  assert.equal(yesterdayPal(all, ['a'], D(6)), null)
  assert.equal(yesterdayPal(all, ['b'], D(5)), null)
  assert.deepEqual(yesterdayPal({ z: { together: 1, shownStage: 0, last: { d: '2026-12-31', k: 'bed' } } }, ['z'], '2027-01-01'), { id: 'z', k: 'bed' })
})

t('個性：同一個種子永遠一樣；最愛和不喜歡不重複、不含辣椒；顏色、叫聲都用得到', () => {
  const colors = new Set<string>()
  const calls = new Set<number>()
  for (const a of STICKER_ART)
    for (let i = 0; i < 40; i++) {
      const seed = (i * 2654435761 + a.id.length * 97) >>> 0
      const p = personaOf(seed, a.cat)
      assert.deepEqual(p, personaOf(seed, a.cat))
      const all = [...p.loves, ...p.yucks]
      assert.equal(new Set(all).size, 4)
      assert.ok(!all.includes('hot-pepper'))
      colors.add(p.color)
      calls.add(p.call)
    }
  assert.equal(colors.size, PAL_COLORS.length)
  assert.equal(calls.size, 2)
  assert.equal(palSeed('m', 7), 7)
  assert.equal(palSeed('letter:A'), palSeed('letter:A'))
  assert.notEqual(palSeed('letter:A'), palSeed('letter:B'))
})

t('菜單：6 樣不重複，一定有最喜歡的、不喜歡的各一樣；四種反應都會出現', () => {
  const seen = new Set<string>()
  for (let i = 0; i < 300; i++) {
    const p = personaOf(i * 7919, 'dino')
    const m = menuFor(p)
    assert.equal(m.length, 6)
    assert.equal(new Set(m).size, 6)
    const ts = m.map((f) => tasteOf(p, f))
    assert.ok(ts.includes('love') && ts.includes('yuck'))
    ts.forEach((x) => seen.add(x))
  }
  assert.deepEqual([...seen].sort(), ['hot', 'love', 'ok', 'yuck'])
  for (const f of FOODS) assert.ok(EMOJI[f.id], `圖庫沒有 ${f.id}（npm run emoji）`)
})

t('重置學習進度會清掉 pals、buddy；名字不叫 friends', () => {
  const keep = /KEEP_KV = new Set\(\[(.*?)\]\)/.exec(readFileSync('src/lib/reset.ts', 'utf8'))![1]
  const store = readFileSync('src/lib/pals-store.ts', 'utf8')
  const keys = [...store.matchAll(/_KEY = '([^']+)'/g)].map((m) => m[1])
  assert.deepEqual(keys, ['pals', 'buddy', 'pals.grew'])
  for (const k of keys) assert.ok(!keep.includes(`'${k}'`), k)
})

t('長大跟課程分開：課程的進度、難度、熟練都不讀 pals，pals 也不讀它們', () => {
  const src = readFileSync('src/lib/pals.ts', 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, '')
  assert.ok(!/concept|today-plan|stage4|readiness|adaptive/.test(src))
  const files = ['src/lib/concept.ts', ...['english', 'math', 'chinese', 'friend'].flatMap((d) => readdirSync(`src/lessons/${d}`).filter((f) => /plan\.ts$|stage4\.ts$/.test(f)).map((f) => `src/lessons/${d}/${f}`))]
  assert.ok(files.length >= 5)
  for (const f of files) if (existsSync(f)) assert.ok(!/lib\/pals/.test(readFileSync(f, 'utf8')), f)
})

t('學他做：點（手滑一點也算）、來回摸、畫圈（大小、方向、沒收尾都認得）', () => {
  assert.equal(gestureOf([]), 'none')
  assert.equal(gestureOf([{ x: 0, y: 0 }]), 'tap')
  assert.equal(gestureOf([{ x: 0, y: 0 }, { x: 20, y: 18 }]), 'tap')
  const line = Array.from({ length: 40 }, (_, i) => ({ x: Math.abs((i % 20) - 10) * 20, y: i % 3 }))
  assert.equal(gestureOf(line), 'pet')
  assert.equal(gestureOf([{ x: 0, y: 0 }, { x: 200, y: 0 }]), 'pet')
  for (const [r, dir, part] of [[60, 1, 1], [140, -1, 1], [90, 1, 0.85]] as const)
    assert.equal(gestureOf(Array.from({ length: 41 }, (_, i) => ({ x: r * Math.cos((dir * part * i * Math.PI) / 20), y: r * Math.sin((dir * part * i * Math.PI) / 20) }))), 'circle', `${r} ${dir} ${part}`)
})

console.log(`ALL PASS（${n} 項）`)
