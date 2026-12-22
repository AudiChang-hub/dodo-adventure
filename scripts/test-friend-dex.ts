// 恐龍朋友圖鑑（T-203，T-202 規劃方案 A，家長 2026-12-22 選定）的單元測試。
// 執行：npx tsx scripts/test-friend-dex.ts（npm run verify 的「單元：恐龍朋友圖鑑」）
// 驗收（規劃第四節「界線」、第五節家長的 8 題）：
// - 蛋每天一定來、一天一顆、不累積、不看表現；朋友就是今天的代表字（恐龍、車子、動物優先）。
// - 認識的段落只往前走；印章做到哪蓋到哪、不重複、壞掉的資料不會讓卡片壞掉。
// - 遊戲角：認識完（英文、數學各上完）就開；家長的今天先打開、一直開著照舊。
// - 只有一個首頁（家長 2026-12-22：一次上線，不做切回舊首頁的開關）。
// - 舊朋友的複習間隔 1、3、7 天；朋友卡的小遊戲每位朋友每天一組、出題正確（答案唯一、在選項裡）、中班才加難。
// - 台詞：全部有登記、一句 ≤ 6 個字、不出現集滿、還差、明天見不到這類話。
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { ASK_KEY, DAYS_KEY, FRIEND_GATE, REVIEW_GAPS, SEGS, STAMP_KEY, TODAY_KEY, addStamp, advance, eggFor, favFriend, friendWord, metToday, reviewDue, stampOf, type FriendToday, type Stamps } from '../src/lib/friend-dex'
import { playGate } from '../src/lib/play-gate'
import { DEFAULTS, migrateSettings } from '../src/lib/settings'
import { FAV_CATS } from '../src/lib/sticker-pick'
import { STICKER_ART, artOf } from '../src/content/sticker-art'
import { CARD_GAMES, GAME_POOL, cardGames, flipDeck, flipPairs, friendPool, hideRound, orderRound, reviewOptions, seeded, shadowRound, sortRight, sortRound, zhRound, ZH_GROUPS } from '../src/lib/friend-games'
import { letterOf } from '../src/lessons/english/abc'
import { EMOJI } from '../src/art/emoji.generated'
import { TONES } from '../src/content/sticker-tones.generated'
import type { LessonRun } from '../src/lib/readiness'
import { friendRows } from '../src/screens/parent/friend-dex-rows'
import type { ConceptView } from '../src/lib/concept'
import '../src/content/lines'
import { hasLine, line } from '../src/content/registry'

let n = 0
const t = (name: string, fn: () => void) => {
  fn()
  n++
  console.log(`ok ${n} - ${name}`)
}
const D = '2026-12-22'
const words = (s: string) => s.replace(/\|/g, ' ').split(/\s+/).filter(Boolean).length

// ── 今天的朋友 ───────────────────────────────────────────
t('學校的字母 A～H 每個都挑得到朋友，朋友就是那個字母的代表字（圖庫裡有、最愛類型優先）', () => {
  for (const L of 'ABCDEFGH') {
    const x = letterOf(L)
    const w = friendWord(x.words)
    assert.ok(w, `${L} 挑不到朋友`)
    assert.ok(x.words.some((y) => y.w === w!.w), `${L} 的朋友不是它的代表字`)
    assert.ok(artOf(w!.icon), `${L} 的朋友 ${w!.icon} 不在圖庫`)
  }
  // C 是 car（不是 cat、cow）：car 是車子、在最前面
  assert.equal(friendWord(letterOf('C').words)!.w, 'car')
  // A 的 apple 是水果、ambulance 是車子：選車子
  assert.equal(friendWord(letterOf('A').words)!.w, 'ambulance')
})
t('26 個字母：挑得到就是自己的代表字；挑不到（J、N、Q、V…）是 null，改挑最愛類型的朋友', () => {
  let none = 0
  for (const L of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    const w = friendWord(letterOf(L).words)
    if (!w) none++
    else assert.ok(letterOf(L).words.some((y) => y.w === w.w))
  }
  assert.ok(none > 0 && none < 10)
  for (let i = 0; i < 200; i++) assert.ok(FAV_CATS.includes(artOf(favFriend())!.cat))
})
t('圖庫新加的主角都有圖、顏色、念名字的台詞（不刪、不改舊的 id）', () => {
  for (const a of STICKER_ART) {
    assert.ok(EMOJI[a.id], `${a.id} 沒有圖`)
    assert.ok(TONES[a.id], `${a.id} 沒有顏色（npm run emoji）`)
    assert.ok(hasLine(`stk.art.${a.id}`), `${a.id} 沒有念名字的台詞`)
  }
  assert.equal(STICKER_ART[0].id, 't-rex')
  assert.equal(new Set(STICKER_ART.map((a) => a.id)).size, STICKER_ART.length)
})

// ── 每天的蛋 ─────────────────────────────────────────────
const egg = (o: Partial<FriendToday> = {}): FriendToday => ({ date: D, art: 'automobile', seed: 1, L: 'C', word: 'car', seg: 'egg', ...o })
t('蛋每天一定來：今天沒有蛋就有一顆新的（不看答對幾題、不看有沒有上完）', () => {
  const e = eggFor(null, D, () => ({ art: 'bus', seed: 2, L: 'B', word: 'bus' }))
  assert.equal(e.date, D)
  assert.equal(e.seg, 'egg')
})
t('同一天照舊同一顆（孵了就是孵了，不會再一顆）', () => {
  const saved = egg({ id: 'm1', seg: 'math' })
  assert.equal(eggFor(saved, D, () => ({ art: 'bus', seed: 2, L: 'B', word: 'bus' })), saved)
})
t('換一天就是新的一顆：昨天沒孵的不留、不累積（一天一顆）', () => {
  const y = egg({ date: '2026-12-21' })
  const e = eggFor(y, D, () => ({ art: 'bus', seed: 2, L: 'B', word: 'bus' }))
  assert.equal(e.art, 'bus')
  assert.equal(e.seg, 'egg')
  assert.equal(e.id, undefined)
})
t('平板日期調走再調回來：拿回那一天的同一顆（孵過的還是同一位）；沒去過的日子照樣有蛋，不會卡住', () => {
  const make = () => ({ art: 'bus', seed: 2, L: 'B', word: 'bus' })
  const mine = egg({ id: 'm1', seg: 'math' })
  const y = egg({ date: '2026-12-21', id: 'm0', seg: 'done' })
  const days = { [D]: mine, '2026-12-21': y }
  assert.equal(eggFor(y, D, make, days), mine)
  assert.equal(eggFor(mine, '2026-12-21', make, days), y)
  // 曾經跑到未來：今天照樣有蛋
  assert.equal(eggFor(egg({ date: '2027-12-01', id: 'mf', seg: 'done' }), '2026-12-23', make, days).seg, 'egg')
  // 壞掉的紀錄不用
  assert.equal(eggFor(null, D, make, { [D]: { date: D } as FriendToday }).art, 'bus')
  assert.equal(DAYS_KEY, 'friend.days')
})
t('認識的段落只往前走（同一天回來不重新上、不重新蓋）', () => {
  assert.deepEqual(SEGS, ['egg', 'en', 'math', 'stamp', 'done'])
  const m = egg({ seg: 'math' })
  assert.equal(advance(m, 'en'), m)
  assert.equal(advance(m, 'stamp').seg, 'stamp')
})

// ── 印章 ─────────────────────────────────────────────────
t('印章做到哪蓋到哪、同一個不重複蓋、不改原本的', () => {
  const a: Stamps = {}
  const b = addStamp(a, 'k', 'L', 'C')
  assert.deepEqual(a, {})
  const c = addStamp(b, 'k', 'n', 3)
  assert.equal(addStamp(c, 'k', 'L', 'C'), c)
  assert.deepEqual(stampOf(c, 'k'), { L: ['C'], n: [3], g: [] })
  assert.deepEqual(stampOf(c, 'other'), { L: [], n: [], g: [] })
})
t('壞掉的印章資料不會讓朋友卡壞掉（只留看得懂的）', () => {
  const bad = { k: { L: ['C', 'cc', 3, null], n: ['3', 2, 99], g: 'x' } } as unknown as Stamps
  assert.deepEqual(stampOf(bad, 'k'), { L: ['C'], n: [2], g: [] })
  assert.deepEqual(stampOf(null, 'k'), { L: [], n: [], g: [] })
})
t('kv 的名字固定（同步、重置用）', () => {
  assert.deepEqual([TODAY_KEY, STAMP_KEY, ASK_KEY], ['friend.today', 'friend.stamps', 'friend.asks'])
})

// ── 遊戲角的門檻 ─────────────────────────────────────────
const run = (subject: LessonRun['subject'], day = D, done = true): LessonRun => ({ subject, date: day, start: 1, ...(done ? { done: 2 } : {}) })
t('朋友圖鑑首頁：英文、數學兩段今天各上完就開（中文共讀不算在門檻裡）', () => {
  assert.deepEqual(FRIEND_GATE, ['english', 'math'])
  assert.equal(metToday([run('english'), run('math')], D), true)
  assert.equal(playGate([run('english'), run('math')], null, 'after', D).open, true)
  assert.equal(playGate([run('english'), run('math')], null, 'after', D).why, 'done')
})
t('只上完英文、只有開始沒上完、昨天的都不開', () => {
  assert.equal(playGate([run('english')], null, 'after', D).open, false)
  assert.equal(playGate([run('english'), run('math', D, false)], null, 'after', D).open, false)
  assert.equal(playGate([run('english', '2026-12-21'), run('math', '2026-12-21')], null, 'after', D).open, false)
  assert.equal(metToday([run('english'), run('math', D, false)], D), false)
})
t('家長的「今天先打開」「一直開著」照舊', () => {
  assert.equal(playGate([], { date: D }, 'after', D).why, 'today')
  assert.equal(playGate([], null, 'always', D).why, 'always')
})
t('只有一個首頁：沒有切回舊首頁的設定，三扇課門的畫面不在了；舊存檔多出來的 homeStyle 不影響讀設定', () => {
  assert.equal('homeStyle' in DEFAULTS, false)
  assert.equal(migrateSettings({ homeStyle: 'classic', freePlay: 'after', defaultsV: 5 } as never).s.freePlay, 'after')
  for (const f of ['src/screens/Home.tsx', 'src/lessons/LessonBye.tsx', 'src/screens/StickerBook.tsx']) assert.ok(!existsSync(f), `${f} 還在`)
  assert.doesNotMatch(readFileSync('src/App.tsx', 'utf8'), /homeStyle|classic/)
})

// ── 舊朋友出來複習 ───────────────────────────────────────
t('複習的間隔：蓋過字母的朋友隔 1、3、7 天出來問（累加），問過了同一天不再問；沒有字母的不問', () => {
  assert.deepEqual([...REVIEW_GAPS], [1, 3, 7])
  const st = { L: ['C'], n: [], g: [] }
  assert.equal(reviewDue(st, D, D, 0), false)
  assert.equal(reviewDue(st, D, '2026-12-23', 0), true)
  assert.equal(reviewDue(st, D, '2026-12-23', 1), false)
  assert.equal(reviewDue(st, D, '2026-12-26', 1), true)
  assert.equal(reviewDue(st, D, '2027-01-01', 2), false)
  assert.equal(reviewDue(st, D, '2027-01-02', 2), true)
  assert.equal(reviewDue({ ...st, asked: '2026-12-26' }, D, '2026-12-26', 1), false)
  assert.equal(reviewDue({ L: [], n: [3], g: [] }, D, '2027-02-01', 0), false)
})
t('複習的選項：3 個字母、有答案、不重複', () => {
  for (let i = 0; i < 100; i++) {
    const o = reviewOptions('C', ['A', 'B', 'C'])
    assert.equal(o.length, 3)
    assert.ok(o.includes('C'))
    assert.equal(new Set(o).size, 3)
  }
})

// ── 朋友卡的小遊戲 ───────────────────────────────────────
t('朋友卡上 3 個小遊戲：同一位朋友同一天一樣、換一天會換；中文 4 歲內容開了才多詞的組合', () => {
  assert.deepEqual([...GAME_POOL], ['flip', 'sort', 'hide', 'order', 'shadow'])
  const a = cardGames('k1', D)
  assert.equal(a.length, CARD_GAMES)
  assert.deepEqual(cardGames('k1', D), a)
  assert.ok(a.every((g) => GAME_POOL.includes(g)))
  const days = new Set(Array.from({ length: 10 }, (_, i) => cardGames('k1', `2026-12-${10 + i}`).join()))
  assert.ok(days.size > 1)
  assert.equal(cardGames('k1', D, true).at(-1), 'zh-word')
})
const POOL = friendPool(['t-rex', 'bus', 'lion', 'rocket', 'sauropod', 'police-car', 'penguin', 'tractor'], 8)
t('小遊戲的圖用他的朋友；不夠就用圖庫的恐龍、車子、動物補', () => {
  assert.deepEqual(POOL.slice(0, 3), ['t-rex', 'bus', 'lion'])
  const few = friendPool(['t-rex'], 8, seeded(3))
  assert.equal(few.length, 8)
  assert.ok(few.slice(1).every((a) => FAV_CATS.includes(artOf(a)!.cat)))
})
t('翻翻牌：小班 3 對、中班 4 對，每張剛好兩張，一定有這位朋友', () => {
  assert.equal(flipPairs(false), 3)
  assert.equal(flipPairs(true), 4)
  for (const s4 of [false, true]) {
    const d = flipDeck('lion', POOL, flipPairs(s4), seeded(9))
    assert.equal(d.length, flipPairs(s4) * 2)
    assert.ok(d.includes('lion'))
    for (const x of new Set(d)) assert.equal(d.filter((y) => y === x).length, 2)
  }
})
t('分組：兩種類型各一半、紅藍各半；中班規則換成顏色（同一個東西換規則就換籃子）', () => {
  for (let i = 0; i < 50; i++) {
    const r = sortRound(POOL, i % 2 === 1, seeded(i + 1))
    const per = i % 2 ? 4 : 3
    assert.equal(r.items.length, per * 2)
    for (const c of r.cats) assert.equal(r.items.filter((x) => x.cat === c).length, per)
    assert.ok(r.items.every((x) => artOf(x.art)!.cat === x.cat))
    assert.equal(r.then, i % 2 ? 'color' : null)
    if (i % 2) {
      assert.ok(r.items.some((x) => x.color === 'red') && r.items.some((x) => x.color === 'blue'))
      // 有東西換了規則要換籃子：種類的籃子和顏色的籃子不是同一套
      assert.ok(r.items.some((x) => sortRight(x, 'cat', r.cats[0]) && sortRight(x, 'color', 'blue')))
    }
  }
})
t('誰躲起來了：小班 3 個、中班 4 個；答案在選項裡、只有一個（其他選項都沒出現過）', () => {
  for (let i = 0; i < 50; i++) {
    const r = hideRound('lion', POOL, i % 2 === 1, seeded(i + 7))
    assert.equal(r.shown.length, i % 2 ? 4 : 3)
    assert.ok(r.shown.includes(r.hidden))
    assert.ok(r.options.includes(r.hidden))
    assert.equal(r.options.filter((o) => r.shown.includes(o)).length, 1)
  }
})
t('排隊：小班 ABAB、中班 AAB；接下來那一個照規律、在選項裡', () => {
  for (const s4 of [false, true]) {
    const r = orderRound('lion', POOL, s4, seeded(11))
    const seq = [...r.row, r.answer]
    const unit = s4 ? 3 : 2
    assert.equal(r.kind, s4 ? 'AAB' : 'AB')
    seq.forEach((x, i) => assert.equal(x, seq[i % unit]))
    assert.ok(r.options.includes(r.answer))
    assert.equal(new Set(r.options).size, 2)
  }
})
t('影子：答案是這位朋友、在選項裡、不重複；別的盡量是不同類型', () => {
  for (let i = 0; i < 30; i++) {
    const r = shadowRound('lion', POOL, i % 2 === 1, seeded(i + 3))
    assert.equal(r.options.length, i % 2 ? 4 : 3)
    assert.ok(r.options.includes('lion'))
    assert.equal(new Set(r.options).size, r.options.length)
    assert.ok(r.options.filter((o) => o !== 'lion').every((o) => artOf(o)!.cat !== 'animal'))
  }
})
t('詞的組合：三張圖、兩張有一樣的字、第三張跟它們沒有一樣的字；圖都在', () => {
  for (const g of ZH_GROUPS) for (const w of g.words) assert.ok(EMOJI[w.icon], `${w.zh} 的圖 ${w.icon} 不在`)
  for (let i = 0; i < 200; i++) {
    const r = zhRound(seeded(i + 1))
    assert.equal(r.cards.length, 3)
    const [a, b] = r.answer
    assert.ok(r.cards[a].zh.includes(r.ch) && r.cards[b].zh.includes(r.ch))
    const c = r.cards.find((_, j) => j !== a && j !== b)!
    assert.ok(![...c.zh].some((ch) => r.cards[a].zh.includes(ch) || r.cards[b].zh.includes(ch)), `${c.zh} 跟答案有一樣的字`)
  }
})

// ── 台詞 ─────────────────────────────────────────────────
const KEYS = [
  'fd.home.hello', 'fd.egg.hi', 'fd.hatch', 'fd.meet.go', 'fd.meet.again', 'fd.corner.first', 'fd.sleep.ask', 'fd.card.hi', 'fd.read', 'fd.done',
  'fd.flip.hi', 'fd.flip.same', 'fd.sort.hi', 'fd.sort.rule', 'fd.sort.yes', 'fd.sort.no', 'fd.hide.eyes', 'fd.hide.who', 'fd.hide.yes',
  'fd.order.hi', 'fd.order.yes', 'fd.shadow.hi', 'fd.shadow.yes', 'fd.try', 'fd.play.done', 'fd.review.yes', 'fd.review.look',
  ...[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].flatMap((L) => [`fd.stamp.L.${L}`, `fd.review.${L}`]),
  ...Array.from({ length: 10 }, (_, i) => `fd.stamp.n.${i + 1}`),
]
t('台詞全部有登記、英文、一句 ≤ 6 個字、不念名字（叫 buddy）', () => {
  for (const k of KEYS) {
    assert.ok(hasLine(k), `${k} 沒有登記`)
    const s = line(k).text
    assert.ok(!/[\u4e00-\u9fff]/.test(s), `${k} 有中文`)
    for (const part of s.split('||')) assert.ok(words(part) <= 6, `${k} 太長：${s}`)
  }
})
t('不說集滿、還差幾個、明天見不到、不要走（規劃界線、準則 FB-6）', () => {
  for (const k of KEYS) assert.ok(!/collect|more to go|left|miss you|don't go|tomorrow|all of/i.test(line(k).text), `${k}：${line(k).text}`)
})

// ── 家長區的朋友圖鑑頁 ───────────────────────────────────
t('家長區朋友圖鑑：每位朋友帶的字母、數字照新的熟練規則；今天剛孵還沒蓋章的也列；最新的在上面', () => {
  const v = (concept: string, state: ConceptView['state']) => ({ concept, state }) as ConceptView
  const rows = friendRows(
    { a: { L: ['C'], n: [3], g: ['flip'] }, b: { L: ['A'], n: [], g: [] } },
    { a: '2026-12-21', b: '2026-12-20', c: D },
    [v('letter:C', 'mastered'), v('qty:3', 'almost'), v('num:3', 'practice')],
    { b: 2 },
    'c',
  )
  assert.deepEqual(rows.map((r) => r.key), ['c', 'a', 'b'])
  assert.deepEqual(rows[0], { key: 'c', date: D, letters: [], nums: [], games: 0, asks: 0 })
  assert.deepEqual(rows[1].letters, [{ L: 'C', state: 'mastered' }])
  assert.deepEqual(rows[1].nums, [{ n: 3, qty: 'almost', num: 'practice' }])
  assert.equal(rows[1].games, 1)
  assert.deepEqual(rows[2].letters, [{ L: 'A', state: 'none' }])
  assert.equal(rows[2].asks, 2)
  assert.deepEqual(friendRows({}, {}, [], {}), [])
})

console.log(`\n${n} 項全部通過 ALL PASS`)
