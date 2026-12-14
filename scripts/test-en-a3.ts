// 英文課 A3 新骨架（T-174 A3，主 repo docs/T-173-課程好玩與真的懂-設計稿.md 第三節）的單元測試：
// 今天的字母（學校的字母沒熟練的輪流、都熟練了照原本的順序）、複習字母、骨架順序、舊進度換算、玩一玩 3 選 1、
// 字母迷宮撿字母判對、積木框只出直線字母、挑戰題不算熟練、台詞都有。
// 執行：npx tsx scripts/test-en-a3.ts（失敗就 exit 1）
import assert from 'node:assert/strict'
import '../src/content/lines'
import { hasLine } from '../src/content/registry'
import type { Attempt } from '../src/lib/db'
import { countable, type ConceptState } from '../src/lib/concept'
import { choicesOf } from '../src/lib/heard'
import { SCHOOL_DEFAULT, schoolLettersOf } from '../src/lib/settings'
import { LOOKALIKE } from '../src/content/letters'
import { ORDER } from '../src/lessons/english/data'
import {
  LESSON_STEPS,
  PV,
  doneRecord,
  lessonGood,
  planFor,
  playLearned,
  resumeStage,
  startedRecord,
  todayL,
  type EnglishProgress,
} from '../src/lessons/english/plan'
import {
  FLIP_GAME,
  FRAME_BARS,
  FRAME_H,
  FRAME_W,
  MAKE_GAME,
  PLAY_LOOKS,
  STAR_GAME,
  STRAIGHT,
  chooseToday,
  flipLetters,
  frameLetters,
  knowWall,
  learnedOf,
  letterStates,
  makeKind,
  newlyKnown,
  others,
  pickReviews,
  playQs,
  previewLines,
  starQ,
  taughtPool,
  type LetterCtx,
} from '../src/lessons/english/today-plan'
import { MAZE_OTHERS, MAZE_SIZES, MAZE_TARGETS, cleanRun, letterMaze, mazeOptions, nearestLeft, neededCells, nextLevel, route, stepOn, targetsOf } from '../src/lessons/english/letter-maze'
import { linked } from '../src/games/maze/plan'

let n = 0
const ok = (name: string) => console.log(`ok ${++n} ${name}`)

/** 固定的亂數（同一個 seed 每次一樣） */
function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}
const like = (a: string, b: string) => (LOOKALIKE[a] ?? '').includes(b) || (LOOKALIKE[b] ?? '').includes(a)
const ctxOf = (states: Record<string, ConceptState> = {}, last: Record<string, string> = {}, school = [...'ABCDEFGH']): LetterCtx => ({ school, states, last })

// ── 1. 學校的字母（家長設定） ──────────────────────────────
{
  assert.deepEqual(schoolLettersOf({}), [...SCHOOL_DEFAULT])
  assert.deepEqual(schoolLettersOf({ schoolLetters: 'hca a!' }), ['A', 'C', 'H'])
  assert.deepEqual(schoolLettersOf({ schoolLetters: '' }), [])
  ok('學校的字母：沒設是 A～H；照 A～Z 排、不重複、略過壞字元；全部關掉是空的')
}

// ── 2. 今天的字母 ────────────────────────────────────────
{
  const d = '2026-12-15'
  // 舊的進度上到 T（idx 19），昨天上完、好：原本的順序會往下走到 U，但學校的字母還沒熟練，先上學校的
  const old: EnglishProgress = { idx: 19, seq: ORDER, date: '2026-12-14', done: true, good: true }
  const last = { A: '2026-12-10', B: '2026-12-01', C: '2026-12-12', D: '2026-11-20', E: '2026-12-13', F: '2026-12-11', G: '2026-12-09', H: '2026-12-08' }
  const pl = chooseToday(planFor(old, d), old, ctxOf({ D: 'mastered' }, last), d)
  assert.equal(pl.L, 'B', '沒熟練的裡面最久沒碰的（D 熟練了不算）')
  assert.equal(pl.school, true)
  assert.equal(pl.idx, 20, '原本的順序照舊往下走（昨天是原本的順序那一天）')
  // 從來沒碰過的最先；一樣就照 A～Z
  assert.equal(chooseToday(planFor(old, d), old, ctxOf({}, { A: '2026-12-01' }), d).L, 'B')
  assert.equal(chooseToday(planFor(null, d, ORDER), null, ctxOf(), d).L, 'A', '新帳號：A')
  // 學校的字母都熟練了：照原本的順序
  const all = Object.fromEntries([...'ABCDEFGH'].map((L) => [L, 'mastered' as ConceptState]))
  const seqDay = chooseToday(planFor(old, d), old, ctxOf(all, last), d)
  assert.equal(seqDay.L, 'U')
  assert.equal(seqDay.school, false)
  // 家長把學校的字母都關掉：照原本的順序
  assert.equal(chooseToday(planFor(old, d), old, ctxOf({}, {}, []), d).L, 'U')
  ok('今天的字母：學校的字母沒熟練的輪流（最久沒碰的先、熟練的跳過）；都熟練了或家長關掉，照原本的順序')

  // 學校的字母輪流的那一天上完、好：隔天原本的順序不往下走（idx 留在 20），換另一個學校的字母
  const sch = doneRecord({ ...pl, reviews: ['C', 'G'], mz: 1 }, true, null, d)
  assert.equal(sch.L, 'B')
  assert.equal(sch.idx, 20)
  const d2 = '2026-12-16'
  const next = chooseToday(planFor(sch, d2), sch, ctxOf({ D: 'mastered' }, { ...last, B: d }), d2)
  assert.equal(next.idx, 20, '學校的字母那幾天 idx 不往下走')
  assert.equal(next.L, 'H', '剛上過的 B 變成最近碰的，換最久沒碰的 H')
  assert.equal(next.mz, 1, '迷宮大小跨天留著')
  // 都熟練以後：從 idx 20（U）接著上
  assert.equal(todayL(chooseToday(planFor(sch, d2), sch, ctxOf(all, last), d2)), 'U')
  // 錯很多：隔天重上同一個學校的字母（說 Look! B is back!）
  const bad = doneRecord({ ...pl }, false, null, d)
  const again = chooseToday(planFor(bad, d2), bad, ctxOf({}, last), d2)
  assert.equal(again.L, 'B')
  assert.equal(again.repeat, true)
  assert.equal(again.idx, 20)
  // 同一天再進來：照存著的字母（不會因為狀態變了換字母）
  const started = startedRecord({ ...pl, reviews: ['C', 'G'] }, null, d)!
  assert.equal(started.L, 'B')
  assert.deepEqual(started.reviews, ['C', 'G'])
  assert.equal(started.pv, PV)
  const back = chooseToday(planFor(started, d), started, ctxOf(all, last), d)
  assert.equal(back.L, 'B')
  assert.deepEqual(back.reviews, ['C', 'G'])
  ok('學校的字母那幾天原本的順序不往下走、都熟練了從原本的地方接著上；錯很多重上同一個；同一天回來字母和複習字母照舊')

  // 字母遊戲時間的學過的字母：學校的字母輪流的日子 seq[idx] 還沒上過，不算
  assert.deepEqual(playLearned({ L: 'B', idx: 3, seq: ORDER }), ['A', 'B', 'C'])
  assert.deepEqual(playLearned({ L: 'H', idx: 3, seq: ORDER }), ['A', 'B', 'C', 'H'])
  assert.deepEqual(playLearned({ idx: 3, seq: ORDER }), ['A', 'B', 'C', 'D'])
  ok('字母遊戲時間：學過的字母＝原本的順序上過的＋今天的字母')
}

// ── 3. 複習字母 ──────────────────────────────────────────
{
  const st: Record<string, ConceptState> = { A: 'mastered', B: 'practice', C: 'almost', D: 'seen', E: 'practice', F: 'almost', G: 'none', H: 'none' }
  const rv = pickReviews('A', ctxOf(st, { C: '2026-12-10', F: '2026-12-01' }), [])
  assert.deepEqual(rv, ['F', 'C'], '快會了的先、最久沒碰的先')
  assert.deepEqual(pickReviews('C', ctxOf(st), []), ['F', 'B'], '快會了 F → 練習中 B（不挑今天的 C）')
  // 不挑長得像今天的字母的（E 的時候不帶 F、B）
  const e = pickReviews('E', ctxOf(st), [])
  assert.ok(!e.includes('F') && !e.includes('B') && !e.includes('E'), `E 的複習 ${e}`)
  assert.equal(e.length, 2)
  // 學校以外的字母：App 裡碰過的才拿來複習
  assert.deepEqual(pickReviews('A', ctxOf({ T: 'almost' }, {}, ['A']), ['S', 'T']), ['T'])
  for (const L of 'ABCDEFGH') assert.equal(pickReviews(L, ctxOf(), []).length, 2, `${L} 要有 2 個複習字母`)
  ok('複習字母：學校的字母裡快會了、練習中的先，2 個，不挑今天的、不挑長得像的')
}

// ── 4. 骨架順序 ──────────────────────────────────────────
{
  assert.deepEqual([...LESSON_STEPS], ['meet', 'trace', 'words', 'play', 'make', 'star', 'write'])
  assert.ok(LESSON_STEPS.indexOf('trace') < LESSON_STEPS.indexOf('play') && LESSON_STEPS.at(-1) === 'write', '描字、寫寫看都在（家長要求不縮），寫寫看在最後')
  assert.deepEqual(previewLines('flip', 'maze'), ['en.preview.cards', 'en.preview.maze'])
  assert.deepEqual(previewLines('bubbles', 'frame'), ['en.preview.blocks'])
  assert.deepEqual(previewLines('feed', 'maze'), ['en.preview.maze'])
  ok('骨架：認字母（打招呼＋玩法預告）→ 描字 → 單字 → 玩一玩 → 做出來 → 星星挑戰題 → 寫寫看')
}

// ── 5. 舊進度換算 ────────────────────────────────────────
{
  const d = '2026-12-15'
  // 舊的（沒有 pv）：meet、trace、words 照舊；寫寫看（單字做完了）、選擇題都從玩一玩接著上，舊的答案不帶
  assert.deepEqual(resumeStage({ stage: 'trace', round: 1 }), { stage: 'trace', round: 1, same: true })
  assert.deepEqual(resumeStage({ stage: 'words' }), { stage: 'words', round: 0, same: true })
  assert.deepEqual(resumeStage({ stage: 'write', round: 0 }), { stage: 'play', round: 0, same: false })
  assert.deepEqual(resumeStage({ stage: 'quiz' as never, round: 2 }), { stage: 'play', round: 0, same: false })
  assert.deepEqual(resumeStage({ stage: 'end' }), { stage: 'end', round: 0, same: true })
  // 新的（pv 2）照名字
  assert.deepEqual(resumeStage({ stage: 'make', round: 0, pv: PV }), { stage: 'make', round: 0, same: true })
  assert.deepEqual(resumeStage({ stage: 'write', round: 0, pv: PV }), { stage: 'write', round: 0, same: true })
  assert.equal(resumeStage({ stage: 'nope' as never, pv: PV }), null)
  const answers = [{ kind: 'big' as const, first: true, heard: true }]
  const oldQuiz = planFor({ idx: 4, seq: ORDER, date: d, done: false, good: false, stage: 'quiz' as never, round: 1, answers }, d)
  assert.deepEqual(oldQuiz.resume, { stage: 'play', round: 0 })
  const newPlay = planFor({ idx: 4, seq: ORDER, date: d, done: false, good: false, stage: 'play', round: 1, answers, pv: PV, L: 'B', rs: [] }, d)
  assert.deepEqual(newPlay.resume, { stage: 'play', round: 1, answers })
  assert.equal(newPlay.L, 'B')
  // 舊的進度沒有 L：今天的字母是 seq[idx]（字母迷宮、陪玩小字照舊讀得到）
  assert.equal(todayL(planFor({ idx: 4, seq: ORDER, date: d, done: false, good: false }, d)), 'E')
  // 舊進度的欄位都留著（只加不刪）
  const rec = startedRecord(oldQuiz, null, d)!
  for (const k of ['idx', 'seq', 'date', 'done', 'good', 'stage', 'round'] as const) assert.ok(k in rec, `少了 ${k}`)
  assert.equal(rec.stage, 'play')
  assert.equal(rec.pv, PV)
  // 上完以後同一天回來：回到晚安道別（T-122 照舊）
  assert.deepEqual(planFor(doneRecord(oldQuiz, true, null, d), d).resume, { stage: 'end', round: 0 })
  // 玩一玩的結果留著（上完時算隔天重不重上），挑戰題不算
  assert.equal(lessonGood([{ kind: 'big', first: false }, { kind: 'big', first: true }, { kind: 'big', first: true }]), true)
  const withRs = planFor({ idx: 4, seq: ORDER, date: d, done: false, good: false, stage: 'star', round: 0, pv: PV, rs: answers }, d)
  assert.deepEqual(withRs.rs, answers)
  assert.deepEqual(startedRecord(withRs, null, d)!.rs, answers)
  ok('舊進度：T-147 的段落換到新骨架（寫寫看、選擇題 → 玩一玩），新的照名字；欄位只加不刪；玩一玩的結果跨段落留著')
}

// ── 6. 玩一玩：3 題、3 選 1、只用教過的字母 ───────────────
{
  let qsN = 0
  for (let seed = 1; seed <= 40; seed++) {
    const r = rng(seed)
    for (const L of 'ABCDEFGH') {
      const learned = learnedOf(seed % 20, ORDER).filter((x) => x !== L)
      const school = [...'ABCDEFGH']
      const pool = taughtPool(L, school, learned)
      const reviews = pickReviews(L, ctxOf(), learned)
      for (const look of PLAY_LOOKS) {
        const { qs, cards } = playQs(L, reviews, pool, learned, look, r)
        assert.equal(qs.length, 3, `${L} ${look}：3 題`)
        assert.equal(qs[0].L, L, '今天的字母先')
        assert.deepEqual(qs.slice(1).map((q) => q.L), reviews)
        for (const q of qs) {
          qsN++
          const ids = q.options.map((o) => o.id)
          assert.equal(new Set(ids).size, 3, `${q.L}：3 個不一樣的字母 ${ids}`)
          assert.ok(ids.includes(q.answer))
          assert.ok(ids.every((c) => pool.includes(c)), `${ids} 有還沒教的`)
          assert.equal(q.skill, `letter:${q.L}`)
          assert.equal(choicesOf({ skill: q.skill, options: ids }), 3, '新熟練算得到（3 選 1）')
          assert.deepEqual(q.prompt, [look === 'flip' ? `en.tap.${q.L}` : `ph.${q.L.toLowerCase()}.big`])
          if (look === 'flip') assert.deepEqual([...ids].sort(), [...cards].sort(), '翻翻牌：選項就是翻開的那 3 個字母')
          else assert.ok(ids.filter((c) => c !== q.answer).every((c) => !like(c, q.answer)), `${q.answer} 的干擾選項 ${ids} 有長得像的`)
          for (const k of [...q.prompt, ...q.yes]) assert.ok(hasLine(k), `沒有台詞 ${k}`)
        }
      }
    }
  }
  assert.equal(flipLetters('A', ['B', 'C'], [...'ABCDEFGH'], []).length, 3)
  assert.equal(flipLetters('A', [], [...'ABCDEFGH'], [], rng(3)).length, 3, '複習字母不夠：用教過的補到 3 對')
  ok(`玩一玩：今天的字母 1 題＋複習字母 2 題，每題 3 個不一樣、教過的字母（泡泡、餵豆豆不放長得像的；翻翻牌用翻開的 3 個），共 ${qsN} 題`)
  assert.deepEqual([...PLAY_LOOKS], ['bubbles', 'feed', 'flip'])
  assert.equal(FLIP_GAME, 'en-flip')
  ok('玩一玩三種輪流：泡泡、餵豆豆、翻翻牌（翻翻牌記 en-flip）')
}

// ── 7. 字母迷宮 ──────────────────────────────────────────
{
  let made = 0
  for (let lv = 0; lv < MAZE_SIZES.length; lv++) {
    for (let seed = 1; seed <= 60; seed++) {
      const m = letterMaze('C', ['A', 'D', 'H'], lv, rng(seed * 7 + lv))
      made++
      const [cols, rows] = MAZE_SIZES[lv]
      assert.equal(m.cols, cols)
      assert.equal(m.rows, rows)
      assert.ok(cols * rows >= 9 && cols <= 5 && rows <= 4, '小尺寸 3×3～5×4')
      const goals = targetsOf(m)
      const bad = m.cells.filter((c) => c.L !== 'C')
      assert.equal(goals.length, MAZE_TARGETS[lv])
      assert.equal(bad.length, MAZE_OTHERS[lv], `第 ${lv} 級 seed ${seed}：別的字母 ${bad.length} 個`)
      assert.ok(!m.cells.some((c) => c.cell === m.start), '起點上沒有字母')
      assert.equal(new Set(m.cells.map((c) => c.cell)).size, m.cells.length, '一格一個')
      // 別的字母不在必經的路上：從起點到每一個要撿的都不會踩到
      const need = neededCells(m, goals)
      for (const b of bad) assert.ok(!need.has(b.cell), `別的字母 ${b.L} 在必經的路上`)
      // 照最短的路走、一路撿：撿得完、沒踩錯（繞路不算錯）
      let at = m.start
      let run = { got: [] as number[], wrong: [] as number[] }
      for (const g of goals) {
        for (const c of route(m, at, g)) {
          assert.ok(linked(m, at, c), '不穿牆')
          at = c
          run = stepOn(m, run, c).run
        }
      }
      assert.ok(cleanRun(m, run), '照路走撿得完、沒撿錯')
      assert.equal(mazeOptions(m).length, m.cells.length)
      assert.ok(mazeOptions(m).length >= 3)
    }
  }
  // 判對：撿到、踩到別的（同一格只記一次）、全部撿完
  const m = letterMaze('C', ['A', 'D'], 0, rng(5))
  const [g1, g2] = targetsOf(m)
  const b = m.cells.find((c) => c.L !== 'C')!.cell
  let run = { got: [] as number[], wrong: [] as number[] }
  let r = stepOn(m, run, g1)
  assert.deepEqual(r.r, { kind: 'got', cell: g1, done: false })
  run = r.run
  assert.equal(nearestLeft(m, run, g1), g2)
  r = stepOn(m, run, b)
  assert.deepEqual(r.r, { kind: 'wrong', cell: b, again: false })
  run = r.run
  r = stepOn(m, run, b)
  assert.deepEqual(r.r, { kind: 'wrong', cell: b, again: true })
  assert.equal(r.run.wrong.length, 1, '同一個別的字母只記一次錯')
  r = stepOn(m, run, g2)
  assert.equal(r.r.kind === 'got' && r.r.done, true, '撿完')
  assert.equal(cleanRun(m, r.run), false, '撿錯過就不是第一次就對')
  assert.equal(stepOn(m, r.run, g1).r.kind, 'none', '撿過的不再撿')
  // 大小：乾淨大一級、撿錯小一級、手帶的不動；0～3
  assert.equal(nextLevel(0, true, false), 1)
  assert.equal(nextLevel(3, true, false), 3)
  assert.equal(nextLevel(2, false, false), 1)
  assert.equal(nextLevel(0, false, false), 0)
  assert.equal(nextLevel(2, true, true), 2)
  assert.equal(MAKE_GAME.maze, 'en-maze')
  ok(`字母迷宮：3×3～5×4、別的字母不在必經的路上、照路走撿得完；撿到、撿錯（只記一次）、撿完的判斷；大小升降（出了 ${made} 個）`)
  // 干擾字母：教過的、不像今天的字母
  for (const L of 'ABCDEFGH') {
    const os = others(L, [...'ABCDEFGH'], [], 3, rng(9))
    assert.equal(os.length, 3)
    assert.ok(os.every((c) => c !== L && !like(c, L)), `${L} 的別的字母 ${os}`)
  }
  ok('字母迷宮裡別的字母：教過的、不是今天的、不像今天的')
}

// ── 8. 積木框：只有直線的字母 ─────────────────────────────
{
  const school = [...'ABCDEFGH']
  for (const L of 'ABCDG') assert.equal(frameLetters(L, school), null, `${L} 不是直線的字母：用字母迷宮`)
  for (const L of 'EFH') {
    for (let seed = 1; seed < 20; seed++) {
      const f = frameLetters(L, school, rng(seed))!
      assert.ok(f, `${L} 要出得了積木框`)
      assert.deepEqual([...f].sort(), ['E', 'F', 'H'], 'A～H 裡的直線字母就是 E、F、H')
      assert.ok(f.every((c) => STRAIGHT.includes(c)))
    }
  }
  // 教過的直線字母不夠 3 個：用字母迷宮
  assert.equal(frameLetters('E', [...'ABCDE']), null)
  assert.equal(makeKind(null, 'frame'), 'maze')
  assert.equal(makeKind(['E', 'F', 'H'], 'frame'), 'frame')
  for (const L of STRAIGHT) {
    const bars = FRAME_BARS[L]
    assert.ok(bars && bars.length >= 2 && bars.length <= 4, `${L} 的積木 ${bars?.length} 條`)
    for (const b of bars) assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= FRAME_W && b.y + b.h <= FRAME_H, `${L} 的積木超出框`)
    for (const k of [`en.build.${L}`, `en.here.${L}`, `en.pop.${L.toLowerCase()}`]) assert.ok(hasLine(k), `沒有台詞 ${k}`)
  }
  assert.equal(MAKE_GAME.frame, 'en-frame')
  ok('積木框：只出直線的字母（A～H 是 E、F、H），三個框都是直線字母；教過的不夠就用字母迷宮；每條積木在框裡')
}

// ── 9. 星星挑戰題：不算熟練 ───────────────────────────────
{
  const kinds = new Set<string>()
  for (let seed = 1; seed <= 40; seed++)
    for (const L of 'ABCDEFGH') {
      const q = starQ(L, [...'ABCDEFGH'], [], rng(seed))!
      assert.ok(q, `${L} 要有挑戰題`)
      assert.ok(q.skill.startsWith('stretch:'), q.skill)
      assert.equal(q.game, STAR_GAME)
      assert.equal(q.stretch, true)
      assert.deepEqual(q.miss, ['en.star.miss'])
      const ids = q.options.map((o) => o.id)
      assert.ok(ids.includes(L) && new Set(ids).size === ids.length)
      kinds.add(q.cue === 'little' ? 'case' : 'four')
      if (q.cue === 'little') {
        assert.equal(ids.length, 3)
        assert.deepEqual(q.prompt, [`en.find.big.${L}`])
      } else assert.equal(ids.length, 4)
      for (const k of [...q.prompt, ...q.yes, ...(q.miss ?? [])]) assert.ok(hasLine(k), `沒有台詞 ${k}`)
    }
  assert.deepEqual([...kinds].sort(), ['case', 'four'], '小寫找大寫、4 選 1 兩種都會出')
  assert.equal(starQ('A', ['A', 'B'], []), null, '湊不出 3 選 1：沒有挑戰題')
  // 作答紀錄：metrics.stretch 不算新熟練的證據
  const a = { phase: 'quiz', options: ['C', 'A', 'D', 'H'], skill: 'stretch:letter:C', heard: true, metrics: { stretch: 1 }, game: 'en-star', station: 'english' } as unknown as Attempt
  assert.equal(countable(a), false)
  assert.equal(countable({ ...a, game: 'lesson-en-bubbles', skill: 'letter:C' }), false, '就算記在算的玩法裡，有 stretch 也不算')
  for (const k of ['en.star', 'en.star.miss']) assert.ok(hasLine(k))
  ok('星星挑戰題：小寫找大寫（3 選 1）、4 選 1；skill stretch:、game en-star、metrics.stretch，不算新熟練；答錯 Tricky! Let’s look together.')
}

// ── 10. 小驚喜、讀狀態 ────────────────────────────────────
{
  assert.equal(newlyKnown(['C', 'A', 'D'], { C: 'almost', A: 'mastered' }, { C: 'mastered', A: 'mastered', D: 'practice' }), 'C')
  assert.equal(newlyKnown(['C', 'A'], { C: 'mastered', A: 'mastered' }, { C: 'mastered', A: 'mastered' }), null, '本來就熟練的不算')
  assert.equal(newlyKnown(['D'], {}, { D: 'practice' }), null)
  const wall = knowWall('T', [...'ABCDEFGH'])
  assert.ok(wall.includes('T') && wall.length <= 8)
  assert.deepEqual(knowWall('C', [...'ABCDEFGH']), [...'ABCDEFGH'])
  for (const L of ORDER) assert.ok(hasLine(`en.know.${L}`), `沒有台詞 en.know.${L}`)
  // 狀態從作答紀錄算：碰過的是 seen 以上，沒碰過的是 none；最後一次碰的日子
  const att = (date: string, skill: string, phase: 'teach' | 'quiz' = 'quiz') =>
    ({ id: date + skill, ts: Date.parse(`${date}T10:00:00`), date, sessionId: 's', station: 'english', game: 'lesson-en', itemId: skill, skill, phase, level: 1, options: [], answer: '', taps: [], firstTryCorrect: true, attempts: 0, responseMs: 1, hintUsed: false, synced: 0 }) as unknown as Attempt
  const { states, last } = letterStates([att('2026-12-01', 'letter:C', 'teach'), att('2026-12-03', 'letter:C', 'teach'), att('2026-12-02', 'letter:A', 'teach')])
  assert.equal(states.C, 'seen')
  assert.equal(states.B, 'none')
  assert.deepEqual(last, { C: '2026-12-03', A: '2026-12-02' })
  ok('小驚喜：只有這一堂剛變成熟練的字母亮起來（本來就熟練的不算）；狀態、最後一次碰的日子從作答紀錄算')
}

// ── 11. 台詞 ────────────────────────────────────────────
{
  const keys = [
    'en.preview.maze',
    'en.preview.cards',
    'en.preview.blocks',
    'en.star',
    'en.star.miss',
    'listen.first.dodo',
    'en.abc.flip',
    ...[...ORDER].flatMap((L) => [`en.tap.${L}`, `en.maze.go.${L}`, `en.maze.not.${L}`, `en.maze.done.${L}`, `en.know.${L}`, `en.find.big.${L}`, `en.pop.${L.toLowerCase()}`]),
    ...[...STRAIGHT].flatMap((L) => [`en.build.${L}`, `en.here.${L}`]),
  ]
  for (const k of keys) assert.ok(hasLine(k), `沒有台詞 ${k}`)
  ok(`台詞：預告、翻翻牌、字母迷宮、積木框、挑戰題、字母牆都有（${keys.length} 句）`)
}

console.log('ALL PASS')
