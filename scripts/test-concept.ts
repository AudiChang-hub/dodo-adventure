// 新的熟練（src/lib/concept.ts、src/lib/forms.ts，T-173 A1）的單元測試：用假的作答紀錄斷言每個概念的狀態。
// 執行：npx tsx scripts/test-concept.ts（npm run verify 的「單元：新的熟練（試算）」）
// 驗收（設計稿 2-2 節、第七節「怎麼驗證」）：同一天 20 題、只有一種玩法、沒有做出來、沒隔 2 天、沒聽完就點、2 選 1、遊戲角、
// 數數（每一下都對）都不算熟練；全部做到才熟練；只差一項是快會了；舊規則熟練過的當快會了；家長「他會」算一種玩法、「還不會」只看之後。
import assert from 'node:assert/strict'
import type { Attempt } from '../src/lib/db'
import { collect, conceptReport, conceptState, countable, WINDOW, NEED, type ConceptView } from '../src/lib/concept'
import { FORMS, conceptOf, formOf, needsMake } from '../src/lib/forms'

let seq = 0
/** 一題：哪一天、哪個遊戲、哪個技能、第一次對不對 */
function q(date: string, game: string, skill: string, ok = true, extra: Partial<Attempt> = {}): Attempt {
  seq++
  const station = game.startsWith('lesson-en') ? 'english' : game.startsWith('zh-') ? 'mandarin' : 'math'
  const make = FORMS[game]?.kind === 'make'
  return {
    id: `a${seq}`,
    ts: Date.parse(`${date}T10:00:00`) + seq,
    date,
    sessionId: 's',
    station,
    game,
    itemId: skill,
    skill,
    phase: 'quiz',
    level: 1,
    options: make ? ['0', '1', '2', '3', '4', '5'] : ['0', '1', '2'],
    answer: '0',
    taps: [],
    firstTryCorrect: ok,
    attempts: ok ? 1 : 2,
    responseMs: 1500,
    hintUsed: false,
    heard: true,
    synced: 0,
    ...extra,
  } as Attempt
}
const state = (xs: Attempt[], concept: string, old = false): ConceptView => {
  const { evidence, touched } = collect(xs)
  return conceptState(concept, evidence.get(concept) ?? [], touched.get(concept) ?? [], old)
}

// 1. 玩法表：每個遊戲 id 對到玩法、種類；遊戲角、數數、沒列的不算
{
  assert.equal(formOf({ game: 'lesson-en-bubbles', station: 'english' })?.kind, 'choose')
  assert.equal(formOf({ game: 'm-give', station: 'math' })?.kind, 'make')
  assert.equal(formOf({ game: 'm-train', station: 'math' })?.kind, 'make')
  assert.equal(formOf({ game: 'm-count', station: 'math' }), null)
  assert.equal(formOf({ game: 'maze', station: 'logic' }), null)
  assert.equal(formOf({ game: 'lesson-en', station: 'logic' }), null)
  // 找數字的卡片、氣球同一個 id：換皮不算換玩法；數完問、小複習的有幾個是同一種
  assert.equal(FORMS['m-count-many']?.id, FORMS['m-match']?.id)
  assert.equal(conceptOf({ game: 'm-give', station: 'math', skill: 'give:3', level: 1 }), 'qty:3')
  assert.equal(conceptOf({ game: 'm-count-many', station: 'math', skill: 'count:3', level: 1 }), 'qty:3')
  assert.equal(conceptOf({ game: 'm-find', station: 'math', skill: 'num:3', level: 1 }), 'num:3')
  assert.equal(conceptOf({ game: 'lesson-en', station: 'english', skill: 'letter:C', level: 1 }), 'letter:C')
  assert.equal(conceptOf({ game: 'lesson-en', station: 'english', skill: 'letter:c', level: 1 }), null)
  assert.equal(conceptOf({ game: 'zh-glyph', station: 'mandarin', skill: 'zhglyph:豬', level: 3 }), 'zhsame:3')
  assert.equal(needsMake('letter:C'), true)
  assert.equal(needsMake('qty:3'), true)
  assert.equal(needsMake('num:3'), false)
  assert.equal(needsMake('zhsame:2'), false)
  console.log('ok 1 玩法表：點選、做出來、不算的（數數、遊戲角、小寫）')
}

// 2. 能算的：沒聽完、一起做、手指著、2 選 1、挑戰題都不算
{
  assert.equal(countable(q('2026-12-01', 'm-find', 'num:3')), true)
  assert.equal(countable(q('2026-12-01', 'm-find', 'num:3', true, { heard: false })), false)
  assert.equal(countable(q('2026-12-01', 'm-find', 'num:3', true, { phase: 'guided' })), false)
  assert.equal(countable(q('2026-12-01', 'm-find', 'num:3', true, { metrics: { led: 1 } })), false)
  assert.equal(countable(q('2026-12-01', 'm-find', 'num:3', true, { options: ['3', '4'] })), false)
  assert.equal(countable(q('2026-12-01', 'm-compare', 'compare:more', true, { metrics: { challenge: 1 } })), false)
  // 字母題的陪襯「同一個字母的另一種寫法」不算選項（choicesOf）
  assert.equal(countable(q('2026-12-01', 'lesson-en', 'letter:C', true, { options: ['C', 'C:little', 'D'] })), false)
  // 做出來的不看選項數
  assert.equal(countable(q('2026-12-01', 'm-give', 'give:3', true, { options: [] })), true)
  console.log('ok 2 能算的作答：聽完、自己做、3 選 1 以上、不是挑戰題')
}

// 3. 同一天 20 題全對、一種玩法：不算熟練（練習中）
{
  const xs = Array.from({ length: 20 }, () => q('2026-12-01', 'm-find', 'num:3'))
  const v = state(xs, 'num:3')
  assert.equal(v.state, 'practice')
  assert.equal(v.recent, WINDOW)
  assert.equal(v.days, 1)
  assert.ok(v.lacks.some((x) => x.includes('天')))
  assert.ok(v.lacks.some((x) => x.includes('玩法')))
  console.log('ok 3 同一天答對 20 次、一種玩法：練習中')
}

const spread = (game: string, skill: string, dates: string[]) => dates.map((d) => q(d, game, skill))

// 4. 數字的樣子：2 種玩法、3 天、隔 2 天、6 次對 6 次 → 熟練（不用做出來）
{
  // 找數字（卡片／氣球）＋數字翻翻牌在下一批才有，這裡用假的第二種玩法測規則：直接塞 form
  const xs = spread('m-find', 'num:2', ['2026-12-01', '2026-12-02', '2026-12-02', '2026-12-05', '2026-12-05', '2026-12-06'])
  const { evidence, touched } = collect(xs)
  const ev = evidence.get('num:2')!
  ev[0] = { ...ev[0], form: { id: 'm-flip', kind: 'choose', name: '翻翻牌' } }
  const v = conceptState('num:2', ev, touched.get('num:2')!)
  assert.equal(v.state, 'mastered', v.lacks.join('；'))
  assert.equal(v.retained, true)
  console.log('ok 4 數字的樣子：兩種玩法、3 天、隔 2 天再對 → 熟練')
}

// 5. 數量：一樣的條件，但沒有做出來 → 只差一項 → 快會了；加一次拿給波波 → 熟練
{
  const base = [...spread('m-count-many', 'count:3', ['2026-12-01', '2026-12-02', '2026-12-05']), ...spread('m-match', 'count:3', ['2026-12-05', '2026-12-06'])]
  // 數完問和小複習是同一種玩法：只有 1 種，還差玩法、做出來
  const a = state([...base, q('2026-12-06', 'm-match', 'count:3')], 'qty:3')
  assert.equal(a.state, 'practice')
  assert.equal(a.made, false)
  const b = state([...base, q('2026-12-06', 'm-give', 'give:3')], 'qty:3')
  assert.equal(b.state, 'mastered', b.lacks.join('；'))
  // 拿給波波記成一起做（手示範過）：不算做出來
  const c = state([...base, q('2026-12-06', 'm-give', 'give:3', true, { phase: 'guided', metrics: { shown: 1 } })], 'qty:3')
  assert.notEqual(c.state, 'mastered')
  console.log('ok 5 數量要做出來：拿給波波自己做的才算')
}

// 6. 最近 6 次只對 4 次：不算；對 5 次可以
{
  const days = ['2026-12-01', '2026-12-02', '2026-12-05', '2026-12-06', '2026-12-06', '2026-12-07']
  const mk = (wrong: number) => days.map((d, i) => q(d, i % 2 ? 'm-give' : 'm-match', i % 2 ? 'give:4' : 'count:4', i >= wrong))
  assert.equal(NEED, 5)
  assert.equal(state(mk(2), 'qty:4').state === 'mastered', false)
  assert.equal(state(mk(1), 'qty:4').state, 'mastered')
  console.log('ok 6 最近 6 次至少對 5 次')
}

// 7. 沒有隔 2 天：每天都有練（隔 1 天）→ 只差這一項 → 快會了
{
  const xs = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'].map((d, i) => q(d, i % 2 ? 'm-give' : 'm-match', i % 2 ? 'give:5' : 'count:5'))
  const v = state(xs, 'qty:5')
  assert.equal(v.retained, false)
  assert.equal(v.state, 'almost')
  assert.equal(v.lacks.length, 1)
  // 中間有一天只上了教學卡（碰過）：隔天再對也不算「隔 2 天」
  const ys = [q('2026-12-01', 'm-give', 'give:5'), q('2026-12-03', 'm-give', 'give:5', true, { phase: 'teach' }), q('2026-12-04', 'm-match', 'count:5')]
  assert.equal(state(ys, 'qty:5').retained, false)
  console.log('ok 7 沒有隔 2 天再答對：快會了；中間碰過（教學卡）不算隔')
}

// 8. 見過：只有教學卡、一起做、沒聽完的；沒上過：什麼都沒有
{
  const xs = [q('2026-12-01', 'lesson-en', 'letter:D', true, { phase: 'teach' }), q('2026-12-01', 'lesson-en', 'letter:D', true, { heard: false })]
  assert.equal(state(xs, 'letter:D').state, 'seen')
  assert.equal(state([], 'letter:D').state, 'none')
  console.log('ok 8 見過、還沒上過')
}

// 9. 舊規則熟練過（readiness.mastery）：當快會了（家長 2026-12-14 決定）
{
  const v = state([q('2026-12-01', 'lesson-en', 'letter:E')], 'letter:E', true)
  assert.equal(v.state, 'almost')
  assert.equal(v.old, true)
  // 舊的沒熟練過、證據不夠：練習中
  assert.equal(state([q('2026-12-01', 'lesson-en', 'letter:E')], 'letter:E').state, 'practice')
  // 舊規則熟練過、但一筆新證據都沒有（2 選 1 的舊紀錄）：還是快會了
  assert.equal(conceptState('letter:E', [], [q('2026-12-01', 'lesson-en', 'letter:E')], true).state, 'almost')
  console.log('ok 9 舊的熟練當快會了')
}

// 10. ⑥ 家裡也會：家長 12/14 取消。家長按「他會」不算證據（字母還是要等迷宮、積木框）；「還不會」照舊只看那之後的作答
{
  const looks = ['lesson-en', 'lesson-en-bubbles', 'lesson-en-feed']
  const xs = ['2026-12-01', '2026-12-02', '2026-12-05', '2026-12-05', '2026-12-06', '2026-12-06'].map((d, i) => q(d, looks[i % 3], 'letter:F'))
  const r = conceptReport(xs, { 'letter:F': { ok: true, at: Date.parse('2026-12-06T20:00:00') } })
  const F = r.find((x) => x.id === 'letters')!.items.find((x) => x.concept === 'letter:F')!
  assert.equal(F.state, 'almost', '他會不算做出來')
  assert.equal(F.made, false)
  // 還不會：之前的作答都不算 → 這之後沒有作答 → 見過都不是（沒碰過）
  const at = Date.parse('2026-12-07T00:00:00')
  const g = conceptReport(xs.map((a) => ({ ...a, skill: 'letter:G' })), { 'letter:G': { ok: false, at } })
  const G = g.find((x) => x.id === 'letters')!.items.find((x) => x.concept === 'letter:G')!
  assert.equal(G.state, 'none')
  console.log('ok 10 家長的他會不算證據（⑥ 家長 12/14 取消）；還不會只看之後')
}

// 11. 家長區的報表：一定列 A～H、數量 1～5、數字 1～5、找字第 2～3 級；其他的有作答才列；遊戲角不算
{
  const xs = [q('2026-12-01', 'lesson-en', 'letter:T'), q('2026-12-01', 'm-give', 'give:6'), q('2026-12-01', 'maze', 'letter:Q', true, { station: 'logic' })]
  const r = conceptReport(xs)
  const ids = (id: string) => r.find((g) => g.id === id)!.items.map((x) => x.concept)
  assert.deepEqual(ids('letters'), [...'ABCDEFGHT'].map((L) => `letter:${L}`))
  assert.deepEqual(ids('qty'), [1, 2, 3, 4, 5, 6].map((n) => `qty:${n}`))
  assert.deepEqual(ids('num'), [1, 2, 3, 4, 5].map((n) => `num:${n}`))
  assert.deepEqual(ids('zhsame'), ['zhsame:2', 'zhsame:3'])
  console.log('ok 11 家長區列哪些概念')
}

// 12. 孩子端照舊：新熟練只有家長區讀（A1 試算，不接管）
{
  const fs = await import('node:fs')
  const path = await import('node:path')
  const hits: string[] = []
  const walk = (d: string) => {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, f.name)
      if (f.isDirectory()) walk(p)
      else if (/\.tsx?$/.test(f.name) && /from '[./]*\/?(lib\/)?concept'|lib\/concept'/.test(fs.readFileSync(p, 'utf8'))) hits.push(p.replace(/\\/g, '/'))
    }
  }
  const { fileURLToPath } = await import('node:url')
  walk(fileURLToPath(new URL('../src', import.meta.url)))
  assert.deepEqual(
    hits.map((p) => p.slice(p.indexOf('src/'))).sort(),
    // T-174 A2：數學小主題用新熟練挑「最不熟的詞」、決定什麼時候開下一組詞（設計稿第五之二節）；開 6、進度、4 歲的門照舊不讀
    // T-174 A3：下課前亮「今天剛學會的」（lib/just-mastered.ts）只顯示、不決定開放和進度
    // T-174 A3：英文課今天的字母從學校字母裡挑還沒熟練的（設計稿第三節；字母的開放、4 歲的門照舊不讀）
    // T-203：家長區「朋友圖鑑」列每位朋友帶來的字母、數字熟練了沒（FriendDex.tsx、friend-dex-rows.ts），只有 Parent.tsx 用，不影響孩子端的開放和進度
    ['src/lessons/english/today-plan.ts', 'src/lessons/math/topic-plan.ts', 'src/lib/just-mastered.ts', 'src/screens/parent/ConceptTrial.tsx', 'src/screens/parent/FriendDex.tsx', 'src/screens/parent/friend-dex-rows.ts'],
  )
  console.log('ok 12 只有家長區和數學小主題的出題讀新熟練，孩子端的開放和進度照舊')
}

console.log('ALL PASS')
