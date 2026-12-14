// T-174 A2：數學課今天的小主題（src/lessons/math/topic-plan.ts）——出題、解鎖順序、作答紀錄的玩法和概念、台詞都有
import assert from 'node:assert/strict'
import '../src/content/lines'
import { hasLine } from '../src/content/registry'
import { KINDS, POS_FIRST, SHAPES, TOPICS, TOPIC_GAME, playKinds, posWords, sizeWords, topicOptions, topicQ, topicStates, type States, type TopicQ } from '../src/lessons/math/topic-plan'
import { FORMS, conceptOfSkill, needsMake } from '../src/lib/forms'
import { countable } from '../src/lib/concept'
import type { Attempt } from '../src/lib/db'
import { justMastered, masteredOf } from '../src/lib/just-mastered'
import { GIVE_PLAYS } from '../src/lessons/math/plays'

/** 每一種題目會念到的台詞 key */
function keysOf(q: TopicQ): string[] {
  switch (q.kind) {
    case 'boat':
      return []
    case 'tower':
      return [`ma.kw.${q.ask}`, `ma.tower.${q.ask}`, `ma.tower.ok.${q.ask}`]
    case 'trainlen':
      return [`ma.kw.${q.word}`, `ma.trainlen.${q.word}`, `ma.trainlen.ok.${q.word}`]
    case 'place': {
      const tree = q.spots.includes('front')
      const k = (w: string) => (tree && w === 'on' ? `${w}.tree` : w)
      return [`ma.kw.${q.word}`, `ma.place.${k(q.word)}`, ...q.spots.map((w) => `ma.is.${k(w)}`)]
    }
    case 'where': {
      const tree = q.options.includes('front')
      const k = (w: string) => (tree && w === 'on' ? `${w}.tree` : w)
      return [`ma.kw.${q.word}`, `ma.where.${k(q.word)}`, ...q.options.map((w) => `ma.is.${k(w)}`)]
    }
    case 'sort':
      return [`ma.kw.${q.word}`, `ma.sort.${q.word}`, 'ma.pick.done']
    case 'tapsize':
      return [`ma.kw.${q.word}`, `ma.tap.${q.word}`, ...q.options.map((w) => `ma.this.${w}`)]
    case 'pickshape':
      return [`ma.kw.${q.word}`, `ma.pick.${q.word}`, 'ma.pick.done']
    case 'tapshape':
      return [`ma.kw.${q.word}`, `ma.tap.${q.word}`, ...q.options.map((w) => `ma.shape.${w}`)]
  }
}

const all = (s: string, cs: readonly string[]): States => Object.fromEntries(cs.map((c) => [c, s])) as States

function main() {
  const reg = { has: hasLine }
  const asks = ['more', 'less', 'same'] as const
  // 1. 每個主題 × 兩種玩法 × 各種狀態：題目合理、點選的 3 選 1、台詞都有
  const stateSets: States[] = [
    {},
    all('mastered', POS_FIRST.map((w) => `pos:${w}`)),
    all('almost', ['size:big', 'size:small']),
    all('almost', ['size:big', 'size:small', 'len:long', 'len:short']),
  ]
  const seen = new Set<string>()
  for (let run = 0; run < 200; run++)
    for (const topic of TOPICS)
      for (const kind of KINDS)
        for (const ask of asks)
          for (const st of stateSets) {
            const q = topicQ(topic, kind, ask, st)
            seen.add(q.kind)
            assert.equal(q.topic, topic)
            const form = FORMS[TOPIC_GAME[q.kind]]
            assert.ok(form, `${q.kind} 的 game 要在 forms.ts`)
            assert.equal(conceptOfSkill(q.concept), q.concept, `${q.concept} 是概念`)
            assert.ok(needsMake(q.concept), `${q.concept} 要做出來才算熟練`)
            const opts = topicOptions(q)
            if (q.kind === 'boat') assert.equal(opts.length, 2, '船是 2 選 1，只當練習')
            else assert.ok(opts.length >= 3, `${q.kind} 選項 ${opts.length} 個（要 ≥ 3 才算證據）`)
            if (form!.kind === 'choose' && 'options' in q) {
              assert.equal(q.options.length, 3, '點選一律 3 選 1')
              assert.equal(q.options.filter((o) => o === q.word).length, 1, '答案剛好一個')
            }
            if (q.kind === 'sort') assert.equal(q.items.filter((o) => o === q.word).length, 2, '要撿的 2 個')
            if (q.kind === 'pickshape') {
              assert.equal(q.items.length, 6)
              assert.equal(q.items.filter((o) => o === q.word).length, 2)
            }
            if (q.kind === 'tower') {
              assert.ok(q.base >= 2 && q.base <= 4, '波波的塔 2～4 塊')
            }
            for (const k of keysOf(q)) assert.ok(reg.has(k), `缺台詞 ${k}`)
          }
  assert.deepEqual([...seen].sort(), Object.keys(TOPIC_GAME).sort(), '每一種玩法都出得到')
  console.log('ok 1 四個主題 × 點選／做出來：題目合理、點選 3 選 1、玩法和概念有標、台詞都有')

  // 2. 解鎖順序：位置先上下裡；三個都熟練才開前後。大小 → 長短 → 高矮，前一組到快會了才開
  assert.deepEqual(posWords({}), ['on', 'under', 'in'])
  assert.deepEqual(posWords(all('almost', POS_FIRST.map((w) => `pos:${w}`))), ['on', 'under', 'in'], '快會了還不開前後')
  assert.deepEqual(posWords(all('mastered', POS_FIRST.map((w) => `pos:${w}`))), ['on', 'under', 'in', 'front', 'behind'])
  assert.deepEqual(sizeWords({}), ['big', 'small'])
  assert.deepEqual(sizeWords({ 'size:big': 'almost' }), ['big', 'small'], '兩個都要快會了')
  assert.deepEqual(sizeWords(all('almost', ['size:big', 'size:small'])), ['big', 'small', 'long', 'short'])
  assert.deepEqual(sizeWords(all('mastered', ['size:big', 'size:small', 'len:long', 'len:short'])), ['big', 'small', 'long', 'short', 'tall', 'low'])
  // 挑最不熟的：剛開的前後一定先出
  for (let run = 0; run < 50; run++) {
    const q = topicQ('pos', 'make', 'more', all('mastered', POS_FIRST.map((w) => `pos:${w}`)))
    assert.ok(q.kind === 'place' && (q.word === 'front' || q.word === 'behind'), '剛開的前後先出')
    assert.ok(q.kind === 'place' && q.spots.includes('front') && q.spots.includes('behind'))
  }
  // 高矮沒有做出來的版本：做出來的那天也出點選
  for (let run = 0; run < 50; run++) {
    const st = { ...all('mastered', ['size:big', 'size:small', 'len:long', 'len:short']) }
    const q = topicQ('size', 'make', 'more', st)
    assert.equal(q.kind, 'tapsize')
  }
  console.log('ok 2 解鎖：位置先上下裡、熟練才開前後；大小 → 長短 → 高矮；挑最不熟的')

  // 3. 形狀不跟顏色或位置綁：同一題形狀的順序會變
  const orders = new Set<string>()
  for (let run = 0; run < 100; run++) {
    const q = topicQ('shape', 'choose', 'more', {})
    if (q.kind === 'tapshape') orders.add(q.options.join(','))
    assert.ok(q.kind === 'tapshape' && SHAPES.every((s) => q.options.includes(s)))
  }
  assert.ok(orders.size > 1, '答案位置要隨機')
  console.log('ok 3 形狀：三種都在、位置隨機')

  // 4. 狀態從作答紀錄算：只看小主題的概念，2 選 1 的船不算證據
  const day = (d: number) => `2026-12-${String(10 + d).padStart(2, '0')}`
  let ts = 1
  const att = (game: string, skill: string, d: number, options: string[], ok = true): Attempt =>
    ({ id: String(ts), ts: ts++, date: day(d), sessionId: 's', station: 'math', game, itemId: skill, skill, phase: 'quiz', level: 1, options, answer: '', taps: [], firstTryCorrect: ok, attempts: 1, responseMs: 1000, hintUsed: false, heard: true }) as Attempt
  const boat = att('m-compare', 'compare:more', 1, ['left', 'right'])
  assert.equal(countable(boat), false, '船 2 選 1 不算')
  const atts: Attempt[] = []
  for (const d of [1, 2, 4, 6, 8, 9]) atts.push(att('m-place', 'pos:under', d, ['on', 'under', 'in']))
  atts.push(att('m-where', 'pos:under', 9, ['0:on', '1:under', '2:in']))
  atts.push(att('m-give', 'give:3', 9, ['0', '1', '2', '3', '4', '5']))
  const st = topicStates(atts)
  assert.equal(st['pos:under'], 'mastered', '放放看 6 次全對、6 天、隔 2 天、兩種玩法（一種做出來）')
  assert.equal(st['qty:3'], undefined, '數量不在小主題裡')
  console.log('ok 4 狀態從作答紀錄算：只看小主題、船不算證據')

  // 5. 玩一玩：數字 1 題（不是船的那一種）＋小主題 1 題；只教了 1、2 只有小主題；沒有小主題照舊
  const tq = topicQ('shape', 'choose', 'more', {})
  assert.deepEqual(playKinds(['compare', 'find'], tq), ['find', 'topic'])
  assert.deepEqual(playKinds(['howmany', 'compare'], tq), ['howmany', 'topic'])
  assert.deepEqual(playKinds(['sub', 'find'], tq), ['sub', 'topic'])
  assert.deepEqual(playKinds(['compare'], tq), ['topic'])
  assert.deepEqual(playKinds(['compare', 'find'], null), ['compare', 'find'])
  console.log('ok 5 玩一玩：數字 1 題＋小主題 1 題；讀不到小主題照原本的兩題')
  // 6. T-174 A3：開場預告今天做出來的玩法、剛學會的數字下課前亮一下（只亮剛變成熟練的，今天的優先）
  for (const p of GIVE_PLAYS) assert.ok(reg.has(`ma.preview.${p}`), `缺開場預告 ${p}`)
  for (let n = 1; n <= 10; n++) assert.ok(reg.has(`ma.know.${n}`))
  const give = (n: number, d: number) => att('m-give', `give:${n}`, d, ['0', '1', '2', '3', '4', '5'])
  const many = (n: number, d: number) => att('m-count-many', `count:${n}`, d, ['2', '3', '4'])
  const five = [1, 2, 4, 6, 8].map((d) => give(4, d))
  const pre = masteredOf(five, ['qty:'])
  assert.equal(pre.size, 0, '還不熟練')
  const post = masteredOf([...five, many(4, 9)], ['qty:'])
  assert.deepEqual([...post], ['qty:4'], '兩種玩法、6 次、隔 2 天：熟練')
  assert.equal(justMastered(pre, post), 'qty:4')
  assert.equal(justMastered(post, post), null, '已經熟練的不再亮')
  assert.equal(justMastered(new Set(), new Set(['qty:2', 'qty:4']), 'qty:4'), 'qty:4', '今天的優先')
  console.log('ok 6 開場預告、剛學會的數字亮一下（只亮剛熟練的、今天的優先）')
  console.log('ALL PASS')
}

main()
