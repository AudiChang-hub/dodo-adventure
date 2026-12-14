// 中文課 T-174 A3（設計稿第四節、2-4、2-5）：找一樣的字的三種玩法（字卡、翻翻牌、迷宮）輪流、星星挑戰題、課本的字，都不出聲。
// 測的是純函式（src/lessons/chinese/play.ts、steps.ts、book.ts）和原始碼：玩法輪流、翻翻牌的牌只用課文的字而且成對、
// 迷宮一定有路而且路上只有一樣的字、okSlips 跟遊戲角一樣、作答紀錄的 game／skill／options、不影響升級和 4 歲的門、不出聲。
// 執行：npx tsx scripts/test-zh-a3.ts
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { Attempt } from '../src/lib/db'
import { chooseVariety, type VarietyState } from '../src/lib/variety'
import { choicesOf } from '../src/lib/heard'
import { okSlips, PAIRS, type MemoryLevel } from '../src/games/memory/plan'
import { ZH_TEXTS, longOf, plain, type ZhText } from '../src/lessons/chinese/data'
import { FAR, GLYPH_GAME, GLYPH_START, NEAR_MAX, afterGlyph, glyphQuestion, glyphSim, hasGlyph, type GlyphLevel, type GlyphQuestion, type GlyphState } from '../src/lessons/chinese/match'
import { BOOK_MAX, parseBook } from '../src/lessons/chinese/book'
import {
  FLIP_GAME,
  MAZE_GAME,
  MAZE_OK_WRONGS,
  PLAY_VARIETY,
  STAR_GAME,
  ZH_PLAYS,
  bookUsable,
  flipAttempt,
  flipBoard,
  flipFirst,
  flipOkSlips,
  gateAttempts,
  glyphSaves,
  mazeAttempt,
  mazeBoard,
  mazeNext,
  mazeTap,
  neighbors,
  starAttempt,
  starQuestion,
  type MazeBoard,
} from '../src/lessons/chinese/play'
import { stepsOf, type Step, type StepOpts } from '../src/lessons/chinese/steps'
import { glyph4Ready, longReady } from '../src/lessons/chinese/stage4'

/** 固定的亂數（同一個 seed 每次一樣） */
const rng = (seed: number) => {
  let x = seed >>> 0 || 1
  return () => ((x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 2 ** 32)
}
const textChars = (t: ZhText) => new Set(plain(t.lines.join('')))
const D = (i: number) => new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10)
const LEARNED: GlyphState = { level: 3, recent: [], demos: 3, learned: true }

/** 一堂課（舊篇、新篇、小複習都有）；p 是第幾篇開始 */
function lesson(k: number, g: GlyphState, seed: number, opts?: StepOpts, long = false): Step[] {
  const N = ZH_TEXTS.length
  const t = ZH_TEXTS[k % N]
  const old = ZH_TEXTS[(k + 3) % N]
  const review = [ZH_TEXTS[(k + 5) % N]]
  return stepsOf({ t, n: 1 + (k % 3), old, review }, new Set(ZH_TEXTS.slice(0, k % N).map((x) => x.day)), g, rng(seed), long ? { long: true, glyph4: 0, demo4: false } : undefined, opts)
}
const glyphs = (ss: Step[]) => ss.filter((s): s is Extract<Step, { k: 'glyph' }> => s.k === 'glyph')

function main() {
  // ── 1. 玩法輪流（lib/variety.ts）：連續兩天不一樣、每 3 天三種各一次、同一天再進來沿用 ─────────
  {
    assert.deepEqual([...ZH_PLAYS], ['card', 'flip', 'maze'])
    let st: VarietyState = {}
    const days: string[] = []
    const r = rng(7)
    for (let d = 0; d < 30; d++) {
      const a = chooseVariety(st, PLAY_VARIETY, ZH_PLAYS, D(d), r)
      const again = chooseVariety(a.state, PLAY_VARIETY, ZH_PLAYS, D(d), r)
      assert.equal(again.kind, a.kind, `${D(d)} 同一天再進來沿用`)
      assert.equal(again.changed, false)
      st = a.state
      days.push(a.kind)
    }
    for (let d = 1; d < days.length; d++) assert.notEqual(days[d], days[d - 1], `第 ${d} 天跟前一天一樣（${days[d]}）`)
    for (let d = 2; d < days.length; d++) assert.equal(new Set(days.slice(d - 2, d + 1)).size, 3, `第 ${d - 2}～${d} 天沒有三種各一次：${days.slice(d - 2, d + 1)}`)
    console.log(`ok 1 玩法輪流：30 天 ${days.map((k) => k[0]).join('')}（c 字卡、f 翻翻牌、m 迷宮），連續兩天不一樣、每 3 天各一次、同一天沿用`)
  }

  // ── 2. 沒給玩法（字卡）、沒填課本的字：排出來跟以前一模一樣 ─────────────────
  {
    for (let k = 0; k < 40; k++)
      for (const g of [GLYPH_START, LEARNED, { ...LEARNED, level: 2 as GlyphLevel }]) {
        const before = lesson(k, { ...g, learned: false }, k)
        assert.deepEqual(lesson(k, { ...g, learned: false }, k, { play: 'card', book: [] }), before, `第 ${k} 堂：字卡、沒填課本的字要跟以前一樣`)
        assert.ok(!before.some((s) => s.k === 'star'), '還沒學會字卡（learned false）沒有星星題')
        assert.ok(glyphs(before).every((s) => !s.play), '字卡沒有 play')
      }
    console.log('ok 2 字卡、沒填課本的字：一堂的每一步跟以前一模一樣（舊的單元測試照舊）')
  }

  // ── 3. 翻翻牌、迷宮換掉的是舊篇、新篇的找一樣的字；小複習、字卡示範、4 選 1 不換；第一次玩手先示範 ─────────
  {
    let n = 0
    for (const play of ['flip', 'maze'] as const)
      for (let k = 0; k < 60; k++) {
        const card = lesson(k, LEARNED, k, { play: 'card' })
        const ss = lesson(k, LEARNED, k, { play })
        const cg = glyphs(card)
        const gs = glyphs(ss)
        assert.equal(gs.length, cg.length, '找一樣的字的題數不變')
        gs.forEach((s, i) => {
          assert.deepEqual(s.q, cg[i].q, '題目（要找的字、選項、級數）跟字卡一樣，只換玩法')
          if (s.part === 'review') assert.ok(!s.play, '小複習那一題照舊字卡')
          else {
            assert.equal(s.play?.kind, play, `${s.part} 的找一樣的字換成 ${play}`)
            n++
          }
        })
        const conv = gs.filter((s) => s.play)
        assert.ok(conv.every((s, i) => s.demo === (i === 0)), '沒玩過：第一次換的那一題手先示範')
        const seen = lesson(k, LEARNED, k, { play, seen: { [play]: true } })
        assert.ok(glyphs(seen).every((s) => !s.demo), '玩過了：不再示範')
      }
    // 字卡要先示範的那一題（最初幾堂）不換；4 歲的 4 選 1 不換
    for (let k = 0; k < 30; k++) {
      const fresh = glyphs(lesson(k, GLYPH_START, k, { play: 'flip' }))
      assert.ok(fresh[0] && !fresh[0].play && fresh[0].demo, '最初幾堂：第一題找字照舊字卡、手示範')
      const s4 = stepsOf({ t: ZH_TEXTS[k], n: 1, old: ZH_TEXTS[k + 3], review: [] }, new Set(), { ...LEARNED, level: 4 }, rng(k), { long: false, glyph4: 9, demo4: false }, { play: 'maze' })
      for (const s of glyphs(s4)) if (s.q.level === 4) assert.ok(!s.play, '4 選 1（4 歲的門）照舊字卡')
    }
    console.log(`ok 3 翻翻牌、迷宮：換掉舊篇、新篇的找一樣的字（${n} 題），題目不變；小複習、字卡示範、4 選 1 照舊；沒玩過第一題手先示範`)
  }

  // ── 4. 翻翻牌的牌：只用課文的字、每個字剛好兩張、4～6 張、跟選項一樣 ─────────────
  {
    let boards = 0
    for (const long of [false, true])
      for (let k = 0; k < ZH_TEXTS.length; k++)
        for (const g of [{ ...LEARNED, level: 1 as GlyphLevel }, { ...LEARNED, level: 2 as GlyphLevel }, LEARNED]) {
          for (const s of glyphs(lesson(k, g, k + 11, { play: 'flip' }, long))) {
            if (s.play?.kind !== 'flip') continue
            boards++
            const b = s.play
            const where = `第 ${s.t.day} 篇${long && s.part === 'old' ? '（加長版）' : ''} ${s.part}`
            const text = textChars(s.t)
            assert.deepEqual(b.chars, s.q.options, `${where}：牌面的字就是這一題的選項`)
            assert.equal(b.chars[0], s.q.char)
            assert.equal(b.cards.length, b.chars.length * 2, `${where}：每個字兩張`)
            assert.ok(b.cards.length >= 4 && b.cards.length <= 6, `${where}：${b.cards.length} 張`)
            assert.equal(b.cards.length, s.q.level === 1 ? 4 : 6, `${where}：第 ${s.q.level} 級 ${b.cards.length} 張`)
            for (const c of b.chars) {
              assert.equal(b.cards.filter((x) => x === c).length, 2, `${where}：「${c}」不是剛好兩張`)
              assert.ok(text.has(c), `${where}：「${c}」不在這一篇課文裡（沒教就考）`)
              assert.ok(hasGlyph(c), `${where}：「${c}」沒有字形`)
            }
            assert.equal(new Set(b.chars).size, b.chars.length, `${where}：牌面的字重複`)
          }
        }
    assert.ok(boards > 500, `翻翻牌出得夠多（${boards}）`)
    console.log(`ok 4 翻翻牌：${boards} 副牌都只用當篇（加長版）課文的字、每個字剛好兩張、第 1 級 4 張、第 2、3 級 6 張`)
  }

  // ── 5. 迷宮：一定有路、路上只有一樣的字、只有一條路、干擾字都在課文裡 ─────────────
  {
    let boards = 0
    const check = (b: MazeBoard, q: GlyphQuestion, text: Set<string>, where: string) => {
      const { cols, rows, cells, path } = b
      assert.ok(cols >= 3 && cols <= 4 && rows >= 3 && rows <= 4, `${where}：${cols}×${rows}`)
      assert.equal(cells.length, cols * rows)
      assert.equal(path[0], 0, `${where}：起點在左上`)
      assert.equal(path[path.length - 1], cols * rows - 1, `${where}：終點在右下（一定有路）`)
      assert.equal(new Set(path).size, path.length, `${where}：路走回頭`)
      for (let i = 1; i < path.length; i++) assert.ok(neighbors(path[i - 1], cols, rows).includes(path[i]), `${where}：路斷了`)
      cells.forEach((c, i) => {
        if (path.includes(i)) assert.equal(c, q.char, `${where}：路上第 ${i} 格不是要找的字`)
        else assert.notEqual(c, q.char, `${where}：路外面第 ${i} 格也是要找的字（多一條路）`)
        assert.ok(text.has(c), `${where}：「${c}」不在這一篇課文裡`)
      })
      // 只有一條路：路上每一格只碰到前一格、後一格
      path.forEach((p, i) => {
        const on = neighbors(p, cols, rows).filter((m) => path.includes(m))
        assert.ok(on.every((m) => m === path[i - 1] || m === path[i + 1]), `${where}：路上有捷徑`)
      })
      assert.deepEqual([...b.chars].sort(), [...new Set(cells)].sort(), `${where}：迷宮裡出現的字`)
      assert.deepEqual(new Set(b.chars), new Set(q.options), `${where}：迷宮裡的字就是這一題的選項（干擾字都出現）`)
      assert.ok(q.level === 1 || b.chars.length >= 3, `${where}：第 ${q.level} 級迷宮裡的字只有 ${b.chars.length} 個`)
      // 照著路點：每一步都是 go，最後是 goal；旁邊不一樣的字是 wrong；不在旁邊的是 far；走過的是 been
      const been = [path[0]]
      for (let i = 1; i < path.length; i++) {
        const at = path[i - 1]
        assert.equal(mazeNext(b, at), path[i])
        for (const m of neighbors(at, cols, rows)) if (!been.includes(m) && m !== path[i]) assert.equal(mazeTap(b, at, been, m), 'wrong', `${where}：旁邊不一樣的字要晃一下`)
        const far = cells.findIndex((_, j) => j !== at && !been.includes(j) && !neighbors(at, cols, rows).includes(j))
        if (far >= 0) assert.equal(mazeTap(b, at, been, far), 'far')
        assert.equal(mazeTap(b, at, been, path[0]), 'been')
        assert.equal(mazeTap(b, at, been, path[i]), i === path.length - 1 ? 'goal' : 'go')
        been.push(path[i])
      }
    }
    for (let seed = 1; seed <= 3; seed++)
      for (let k = 0; k < ZH_TEXTS.length; k++)
        for (const g of [{ ...LEARNED, level: 1 as GlyphLevel }, { ...LEARNED, level: 2 as GlyphLevel }, LEARNED])
          for (const s of glyphs(lesson(k, g, k * 7 + seed, { play: 'maze' }, seed === 2))) {
            if (s.play?.kind !== 'maze') continue
            boards++
            check(s.play, s.q, textChars(s.t), `第 ${s.t.day} 篇 ${s.part} 第 ${s.q.level} 級 seed ${seed}`)
          }
    // 直接出：每一級、很多亂數
    const t = ZH_TEXTS[0]
    for (const lv of [1, 2, 3] as GlyphLevel[])
      for (let seed = 1; seed <= 200; seed++) {
        const q = glyphQuestion(t, 1, lv, rng(seed))!
        const b = mazeBoard(q, rng(seed * 31))
        boards++
        check(b, q, textChars(t), `第 1 篇 第 ${lv} 級 seed ${seed}`)
        assert.deepEqual([b.cols, b.rows], lv === 1 ? [3, 3] : lv === 2 ? [4, 3] : [4, 4])
      }
    console.log(`ok 5 迷宮：${boards} 個都有路（左上到右下）、路上只有要找的字、路外面沒有、只有一條路、字都在課文裡；照著路點走得到旗子`)
  }

  // ── 6. 第一次就對：翻翻牌跟遊戲角的 okSlips 一樣；迷宮容許失手 1 次 ─────────────
  {
    for (const lv of [1, 2, 3, 4, 5] as MemoryLevel[]) assert.equal(flipOkSlips(PAIRS[lv]), okSlips(lv), `${PAIRS[lv]} 對：跟遊戲角 okSlips 一樣`)
    assert.equal(flipOkSlips(2), 1)
    assert.equal(flipOkSlips(3), 1)
    assert.equal(flipFirst(3, 0, false), true)
    assert.equal(flipFirst(3, 1, false), true, '明明翻過還翻錯 1 次：還算')
    assert.equal(flipFirst(3, 2, false), false, '2 次：不算')
    assert.equal(flipFirst(2, 0, true), false, '手指著另一半帶他翻：不算')
    assert.equal(MAZE_OK_WRONGS, 1)
    console.log('ok 6 第一次就對：翻翻牌記得的失誤 ≤ 1（2、3 對；跟遊戲角 okSlips 同一個算法）、手帶過不算；迷宮點錯 ≤ 1')
  }

  // ── 7. 作答紀錄：game、skill、level、options（幾選幾）、一起練 ─────────────
  {
    const t = ZH_TEXTS[0]
    const q = glyphQuestion(t, 1, 3, rng(3))!
    const fb = flipBoard(q, rng(4))
    const base = { t, q, board: fb, slips: 0, flips: 6, turns: 3, taps: [{ pick: '0:x', ms: 900 }], ms: 9000, demo: false, led: false, shown: false, hinted: false }
    const f = flipAttempt(base)
    assert.equal(f.game, FLIP_GAME)
    assert.equal(f.game, 'zh-flip')
    assert.equal(f.station, 'mandarin')
    assert.equal(f.skill, `zhglyph:${q.char}`, '技能跟字卡一樣')
    assert.equal(f.level, q.level, 'level 是現在的找一樣的字級數')
    assert.deepEqual(f.options, fb.chars, 'options 是牌面的字')
    assert.ok(choicesOf({ skill: f.skill, options: f.options }) >= 3, '第 3 級：3 選 1 以上')
    assert.equal(f.phase, 'quiz')
    assert.equal(f.firstTryCorrect, true)
    assert.equal(flipAttempt({ ...base, slips: 2 }).firstTryCorrect, false)
    for (const k of ['demo', 'led', 'shown'] as const) {
      const g = flipAttempt({ ...base, [k]: true })
      assert.equal(g.phase, 'guided', `翻翻牌 ${k}：記成一起練`)
      assert.equal(g.metrics?.[k], 1)
    }
    const mb = mazeBoard(q, rng(5))
    const mbase = { t, q, board: mb, wrongs: 0, taps: [{ pick: '1:x', ms: 800 }], ms: 7000, demo: false, led: false, shown: false }
    const m = mazeAttempt(mbase)
    assert.equal(m.game, MAZE_GAME)
    assert.equal(m.game, 'zh-maze')
    assert.equal(m.skill, `zhglyph:${q.char}`)
    assert.equal(m.level, q.level)
    assert.deepEqual(m.options, mb.chars, 'options 是迷宮裡出現的字')
    assert.ok(m.options.length >= 3)
    assert.equal(m.phase, 'quiz')
    assert.equal(m.firstTryCorrect, true)
    assert.equal(mazeAttempt({ ...mbase, wrongs: 1 }).firstTryCorrect, true, '點錯 1 次還算')
    assert.equal(mazeAttempt({ ...mbase, wrongs: 2 }).firstTryCorrect, false)
    for (const k of ['demo', 'led', 'shown'] as const) assert.equal(mazeAttempt({ ...mbase, [k]: true }).phase, 'guided', `迷宮 ${k}：記成一起練`)
    // 第 1 級（2 選 1）：牌面、迷宮只有 2 個字，跟字卡的 2 選 1 一樣只當練習
    const q1 = glyphQuestion(t, 1, 1, rng(3))!
    assert.equal(flipAttempt({ ...base, q: q1, board: flipBoard(q1) }).options.length, 2)
    // 星星挑戰題：zh-star、stretch:zhglyph:、metrics.stretch
    const card = { station: 'mandarin' as const, game: GLYPH_GAME, itemId: `${t.day}:${q.char}`, skill: `zhglyph:${q.char}`, level: 3, phase: 'quiz' as const, options: q.options, answer: q.char, taps: [], firstTryCorrect: false, attempts: 2, responseMs: 1000, hintUsed: true }
    const s = starAttempt(card)
    assert.equal(s.game, STAR_GAME)
    assert.equal(s.game, 'zh-star')
    assert.equal(s.skill, `stretch:zhglyph:${q.char}`)
    assert.equal(s.metrics?.stretch, 1)
    assert.equal(card.game, 'zh-glyph', '原本那一筆不被改')
    console.log('ok 7 作答紀錄：zh-flip、zh-maze 技能 zhglyph:<字>、level 是現在的級數、options 是牌面／迷宮裡的字（第 2、3 級 3 個）、示範手帶記 guided；星星題 zh-star、stretch:zhglyph:')
  }

  // ── 8. 不影響升級（match.ts 的 afterGlyph 只吃字卡）、不影響 4 歲的門 ─────────────
  {
    const ss = lesson(5, LEARNED, 5, { play: 'flip' })
    for (const s of ss) {
      if (s.k === 'glyph') assert.equal(glyphSaves(s), !s.play, '只有字卡叫 saveGlyph')
      if (s.k === 'star') assert.equal(glyphSaves(s), false, '星星題不升降級')
    }
    // 原始碼：翻翻牌、迷宮不碰 saveGlyph／afterGlyph；Lesson 的字卡用 glyphSaves 決定
    for (const f of ['ZhFlip.tsx', 'ZhMaze.tsx', 'play.ts']) {
      const src = readFileSync(`src/lessons/chinese/${f}`, 'utf8')
      assert.ok(!/saveGlyph|afterGlyph|GLYPH_KEY|zhLesson:glyph/.test(src.replace(/\/\/.*$|\/\*[\s\S]*?\*\/|^\s*\*.*$/gm, '')), `${f} 不能動找字的級數`)
    }
    const lessonSrc = readFileSync('src/lessons/chinese/Lesson.tsx', 'utf8')
    assert.ok(/glyphSaves\(s\)\s*&&\s*saveGlyph/.test(lessonSrc), 'Lesson.tsx 的字卡用 glyphSaves 決定要不要升降級')
    assert.equal((lessonSrc.match(/saveGlyph\(/g) ?? []).length, 1, 'Lesson.tsx 只有字卡那一個地方叫 saveGlyph')
    // match.ts 的升級規則照舊（8 題 7 對、3 天）
    let g: GlyphState = { level: 2, recent: [], demos: 3, learned: true }
    for (let i = 0; i < 8; i++) g = afterGlyph(g, { date: D(i % 3), first: true, demo: false, led: false })
    assert.equal(g.level, 3, '字卡 8 題全對、分 3 天：升一級（規則照舊）')
    // 4 歲的門：翻翻牌、迷宮的 zhglyph: 作答不算（gateAttempts）
    let seq = 0
    const row = (game: string, skill: string, d: number, level = 3): Attempt => {
      seq++
      const w = skill.split(':')[1]
      return { id: `a${seq}`, ts: Date.UTC(2026, 11, 1 + d) + seq, date: D(d), sessionId: 's', station: 'mandarin', game, itemId: `1:${w}`, skill, phase: 'quiz', level, options: [w, 'x', 'y'], answer: w, taps: [], firstTryCorrect: true, attempts: 1, responseMs: 900, hintUsed: false, synced: 0 }
    }
    const firm = (game: string) => [0, 1, 2, 5, 6].flatMap((d) => ['狗', '碗'].map((c) => row(game, `zhglyph:${c}`, d)))
    assert.equal(glyph4Ready(firm(GLYPH_GAME)).ok, true, '字卡第 3 級熟練：門的條件成立（對照）')
    for (const game of [FLIP_GAME, MAZE_GAME]) {
      const rows = firm(game)
      assert.equal(glyph4Ready(rows).ok, true, `${game}：不篩的話也會成立（證明 gateAttempts 有作用）`)
      assert.equal(gateAttempts(rows).length, 0, `${game}：門讀的作答裡沒有`)
      assert.equal(glyph4Ready(gateAttempts(rows)).ok, false, `${game}：不能讓 4 選 1 的門開`)
      const texts = [0, 1, 2, 5, 6].flatMap((d) => ['狗', '碗', '貓', '魚'].map((w) => row('zh-lesson', `zhtext:${w}`, d, 1)))
      assert.equal(longReady(gateAttempts([...texts, ...rows])).ok, false, `${game}：不能算成「找一樣的字到第 3 級」`)
    }
    const mixed = [...firm(GLYPH_GAME), ...firm(FLIP_GAME), row('zh-lesson', 'zhtext:狗', 1)]
    assert.equal(gateAttempts(mixed).length, firm(GLYPH_GAME).length + 1, '字卡、選圖照舊留著')
    const progressSrc = readFileSync('src/lessons/chinese/progress.ts', 'utf8')
    assert.ok(/return gateAttempts\(await db\.attempts/.test(progressSrc), 'progress.ts 的 zhAttempts 要經過 gateAttempts')
    console.log('ok 8 不影響升級：只有字卡叫 saveGlyph（match.ts 規則照舊）；翻翻牌、迷宮的作答不算進 4 歲的門（加長版、4 選 1）')
  }

  // ── 9. 星星挑戰題：有一點像的字、放在新篇的找一樣的字後面、字卡學會了才有 ─────────────
  {
    let n = 0
    let none = 0
    for (const t of ZH_TEXTS)
      for (let run = 1; run <= 3; run++) {
        for (const lv of [1, 2, 3, 4]) {
          const q = starQuestion(t, run, lv, rng(run * 13 + lv))
          if (!q) {
            none++
            continue
          }
          n++
          const where = `第 ${t.day} 篇 第 ${run} 次 第 ${lv} 級`
          const text = textChars(t)
          assert.equal(q.options.length, 3, `${where}：3 選 1（不出 4 歲的 4 選 1）`)
          assert.equal(new Set(q.options).size, 3)
          assert.equal(q.options[0], q.char)
          assert.equal(q.level, 3)
          const sims = q.options.slice(1).map((d) => {
            assert.ok(text.has(d), `${where}：「${d}」不在課文裡`)
            return glyphSim(q.char, d)!
          })
          assert.ok(sims.every((x) => x <= NEAR_MAX), `${where}：有只差一點點的字`)
          assert.ok(sims.some((x) => x >= FAR), `${where}：要有一個有一點像的字`)
          if (lv >= 3) assert.ok(sims.every((x) => x >= FAR), `${where}：已經第 3 級，兩個都有一點像（比他難一點）`)
        }
      }
    assert.ok(n > none * 2, `出得了的要多（${n}／${none}）`)
    let stars = 0
    for (let k = 0; k < 60; k++)
      for (const play of ['card', 'flip', 'maze'] as const) {
        const ss = lesson(k, LEARNED, k, { play })
        const at = ss.findIndex((s) => s.k === 'star')
        if (at < 0) continue
        stars++
        assert.equal(ss.filter((s) => s.k === 'star').length, 1, '一堂一題')
        assert.equal(ss[at - 1].k, 'glyph', '放在找一樣的字後面')
        assert.equal(ss[at - 1].part, 'new', '新篇的找一樣的字後面')
        assert.equal(ss[at].part, 'new')
        assert.ok(!lesson(k, { ...LEARNED, learned: false }, k, { play }).some((s) => s.k === 'star'), '字卡還沒自己答對過：沒有星星題')
      }
    assert.ok(stars > 100, `星星題出得夠多（${stars}）`)
    console.log(`ok 9 星星挑戰題：${n} 題都是 3 選 1、有一點像（第 3 級以上兩個都有一點像），出不了 ${none} 題；一堂一題、放在新篇找一樣的字後面`)
  }

  // ── 10. 課本的字：整理輸入、沒字形的略過、找一樣的字優先用 ─────────────
  {
    assert.deepEqual(parseBook('大 小,大abc山水火木口日月'), ['大', '小', '山', '水', '火', '木', '口', '日'], '只留國字、去重複、最多 8 個')
    assert.equal(BOOK_MAX, 8)
    assert.deepEqual(parseBook(undefined), [])
    assert.deepEqual(parseBook(['山', '山', '水']), ['山', '水'])
    const all = Object.keys(JSON.parse(readFileSync('src/lessons/chinese/glyphs.generated.json', 'utf8')) as Record<string, string>)
    const has = all.filter((c) => /[一-鿿]/.test(c)).slice(0, 3)
    const no = ['龘', '靐'].filter((c) => !all.includes(c))
    assert.ok(no.length > 0)
    assert.deepEqual(bookUsable([...has, ...no].join('')), has, '沒有字形資料的略過')
    let used = 0
    for (let k = 0; k < 60; k++) {
      const book = [...new Set(plain(ZH_TEXTS[(k + 40) % ZH_TEXTS.length].lines.join('')))].filter(hasGlyph).slice(0, 4)
      for (const play of ['card', 'flip', 'maze'] as const) {
        const ss = lesson(k, LEARNED, k, { play, book })
        for (const s of glyphs(ss)) {
          if (book.includes(s.q.char)) used++
          else assert.fail(`第 ${s.t.day} 篇 ${s.part}：填了課本的字（${book.join('')}），要找的字卻是「${s.q.char}」`)
          const text = textChars(s.t)
          for (const d of s.q.options.slice(1)) assert.ok(text.has(d) && d !== s.q.char, `干擾字「${d}」照舊從這一篇課文挑`)
          if (s.play?.kind === 'flip') assert.ok(s.play.chars.includes(s.q.char))
          if (s.play?.kind === 'maze') assert.ok(s.play.path.every((i) => (s.play as MazeBoard).cells[i] === s.q.char))
        }
      }
    }
    assert.ok(used > 100, `課本的字有用到（${used}）`)
    // 一堂裡的課本的字輪流用（不會每題都同一個）
    const two = ['山', '水'].filter(hasGlyph)
    if (two.length === 2) {
      const chars = glyphs(lesson(3, LEARNED, 3, { book: two })).map((s) => s.q.char)
      assert.ok(new Set(chars).size === Math.min(2, chars.length), `課本的字輪流：${chars.join('')}`)
    }
    // 設定頁：只在 SettingsPanel 加一張卡；設定有 zhBook 欄位
    assert.ok(/<ZhBookCard onChanged=\{onChanged\} \/>/.test(readFileSync('src/screens/parent/SettingsPanel.tsx', 'utf8')), 'SettingsPanel 有「這週課本的字」')
    assert.ok(/zhBook\?: string\[\]/.test(readFileSync('src/lib/settings.ts', 'utf8')))
    assert.ok(/bookUsable\(getSettings\(\)\.zhBook\)/.test(readFileSync('src/lessons/chinese/Lesson.tsx', 'utf8')), 'Lesson.tsx 把課本的字交給 stepsOf')
    console.log(`ok 10 課本的字：只留國字、去重複、最多 8 個；沒有字形的略過；填了就優先當要找的字（${used} 題），干擾字照舊從課文挑、一堂裡輪流`)
  }

  // ── 11. 不出聲：翻翻牌、迷宮、星星題沒有任何台詞、語音 ─────────────
  {
    const files = ['ZhFlip.tsx', 'ZhMaze.tsx', 'play.ts', 'book.ts', 'Glyph.tsx', 'Lesson.tsx', 'steps.ts']
    for (const f of files) {
      const src = readFileSync(`src/lessons/chinese/${f}`, 'utf8')
      for (const re of [/\bsay\s*\(/, /\bsayClip\b/, /\bspeak\b/, /speechSynthesis/, /zhClip/, /audio\//, /content\/lines/, /\bimport\s*\{[^}]*\bsay\b[^}]*\}\s*from\s*'\.\.\/\.\.\/lib\/audio'/, /listen\.first/, /useListenGate/]) assert.ok(!re.test(src), `${f}：${re}（中文課不出聲）`)
    }
    for (const f of ['ZhFlip.tsx', 'ZhMaze.tsx']) {
      const src = readFileSync(`src/lessons/chinese/${f}`, 'utf8')
      assert.ok(/sfx\.star\(\)/.test(src), `${f}：開始時只有一聲輕的音效`)
      assert.ok(!/['"`](?:zh|mm|ma|en|teach|listen)\.[a-z]/.test(src), `${f}：有台詞 key`)
    }
    const hints = readFileSync('src/lessons/chinese/Lesson.tsx', 'utf8')
    assert.ok(/翻翻牌[^']*不用念/.test(hints) && /小迷宮[^']*一模一樣[^']*不用念/.test(hints) && /星星題[^']*一模一樣的字，不用念/.test(hints), '陪玩小字告訴大人「找一模一樣的字，不用念」')
    console.log('ok 11 不出聲：翻翻牌、迷宮、星星題沒有 say、台詞 key、平板語音、聽完才算；開始只有一聲輕的音效；陪玩小字寫「不用念」')
  }

  console.log('ALL PASS')
}

main()
