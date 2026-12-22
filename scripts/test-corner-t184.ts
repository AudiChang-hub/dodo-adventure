// T-184（T-181 設計稿第二節 G1～G4、5-3 S2）的單元測試。
// 執行：npx tsx scripts/test-corner-t184.ts（npm run verify 的「單元：遊戲角入口與純玩、敲恐龍蛋」）
// 驗收：
// - G1：T-203 起認識完今天的新朋友，遊戲角就開；每堂的下課道別（Play time!、晚安）跟著三扇課門的首頁一起拿掉。
// - G2：遊戲角的迷宮只出一般的（沒有數字、字母）、翻翻牌只出圖的牌組；課裡的程式和輪流記錄照舊；積木自由蓋蓋完不數。
// - G3：選單卡片同一天一樣、隔天換；新的遊戲第一次出現才指。
// - G4：迷宮先選小、大；小迷宮不動等級，大迷宮照舊升級。
// - S2：蛋裡 3 張、至少 2 張恐龍／車子／動物、主角不重複、蓋著的那一張在裡面；先稱讚的台詞（叫 buddy、不放名字）；
//   收下後直接收起來（不再等「下一步」的箭頭），「再看別的」拿掉。蛋現在只在貼紙卡集滿時出來（ui/Celebrate.tsx）。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import '../src/content/lines'
import { hasLine, line } from '../src/content/lines'
import { playGate } from '../src/lib/play-gate'
import type { LessonRun } from '../src/lib/readiness'
import { cornerLook, dayPick, MAZE_CARD_GOALS, MAZE_CARD_LOOKS, MEMORY_CARD_PICS } from '../src/games/logic/day-look'
import { CORNER_GAMES, newCornerGame } from '../src/games/logic/pick-grid'
import { CORNER_MAZE_MODE, MAZE_MAX, SMALL_MAZE, afterMaze, afterSmallMaze, asksSize, makeMaze, normalizeMaze, sizedLevel, type MazeLevel } from '../src/games/maze/plan'
import { CORNER_MEMORY_DECK, faceOf, memoryRound, normalizeMemory, type MemoryLevel } from '../src/games/memory/plan'
import { EGG_FAVS, EGG_OPTIONS, FAV_CATS, eggOptions } from '../src/lib/sticker-pick'
import { STICKER_ART } from '../src/content/sticker-art'
import { FOSSIL_DINOS } from '../src/games/fossil/plan'
import { BACK_STYLES } from '../src/games/memory/backs'

let n = 0
const ok = (name: string, fn: () => void) => {
  fn()
  n++
  console.log(`ok ${n} - ${name}`)
}
const src = (p: string) => readFileSync(p, 'utf8')
/** 亂數（固定種子，結果每次一樣） */
const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0
  return seed / 4294967296
}

const DAY = '2026-12-16'
const run = (subject: LessonRun['subject'], date = DAY, done = true): LessonRun => ({ subject, date, start: 1, ...(done ? { done: 2 } : {}) })

// ── G1 ───────────────────────────────────────────────

ok('G1（T-203 改）：門檻是認識完今天的新朋友（英文、數學），今天先打開、一直開著照舊', () => {
  assert.equal(playGate([run('english'), run('chinese')], null, 'after', DAY).open, false)
  assert.equal(playGate([run('english'), run('math')], null, 'after', DAY).why, 'done')
  assert.equal(playGate([], { date: DAY }, 'after', DAY).why, 'today')
  assert.equal(playGate([], null, 'always', DAY).why, 'always')
})
ok('G1（T-203 改）：每堂的下課道別拿掉了：上完直接回朋友卡或首頁，台詞也不在了', () => {
  const ls = src('src/lessons/LessonScreen.tsx')
  assert.doesNotMatch(ls, /StickerPicker|LessonPlay|setEnd/)
  assert.match(ls, /via \? \{ name: 'friend-card', key: via \} : \{ name: 'home' \}/)
  for (const k of ['bye.play.dodo', 'bye.night.dodo', 'bye.ask.dodo', 'bye.leave.dodo']) assert.equal(hasLine(k), false, k)
})

// ── G2 ───────────────────────────────────────────────

ok('G2：遊戲角的迷宮只出一般的，每一級都沒有數字石頭、字母', () => {
  assert.equal(CORNER_MAZE_MODE, 'plain')
  for (let lv = 1; lv <= MAZE_MAX; lv++) {
    const m = makeMaze(lv as MazeLevel, {}, rng(lv), { mode: CORNER_MAZE_MODE })
    assert.equal(m.mode, 'plain')
    assert.ok(!m.labels || m.labels.length === 0, `第 ${lv} 級沒有字`)
  }
  const mz = src('src/games/maze/Maze.tsx')
  assert.match(mz, /mode: CORNER_MAZE_MODE/)
  assert.doesNotMatch(mz, /mode: p\.mode/)
  assert.doesNotMatch(mz, /loadMazeLinks/)
})
ok('G2：數字小路、字母迷宮的程式照舊（輪流記錄、出得來）', () => {
  const s = normalizeMaze({ level: 5, mode: 'numbers' })
  assert.equal(s.mode, 'numbers')
  assert.ok((makeMaze(5, {}, rng(3), { mode: 'numbers', numMax: 5 }).labels ?? []).length > 0)
  assert.ok((makeMaze(5, {}, rng(4), { mode: 'letters' }).labels ?? []).length > 0)
})
ok('G2：遊戲角的翻翻牌只出圖的牌組，牌面都是圖', () => {
  assert.equal(CORNER_MEMORY_DECK, 'pics')
  const s = normalizeMemory({ deck: 'letters' })
  for (let lv = 1; lv <= 5; lv++) {
    const r = memoryRound(lv as MemoryLevel, s, rng(lv), { deck: CORNER_MEMORY_DECK })
    assert.equal(r.deck, 'pics')
    assert.ok(r.cards.every((c) => faceOf(c).kind === 'pic'))
  }
  const mm = src('src/games/memory/Memory.tsx')
  assert.match(mm, /deck: CORNER_MEMORY_DECK/)
  assert.doesNotMatch(mm, /deck: p\.deck/)
  // 字母、數字牌組的程式照舊
  assert.ok(memoryRound(3, s, rng(1), { deck: 'letters' }).cards.some((c) => faceOf(c).kind === 'letter'))
})
ok('G2：積木自由蓋蓋完不數（T-185 已拿掉，確認沒有接回去）', () => {
  const free = src('src/games/blocks/Free.tsx')
  assert.doesNotMatch(free, /from '\.\/count'/)
  assert.doesNotMatch(free, /countTap/)
})

// ── G3 ───────────────────────────────────────────────

ok('G3：同一天一樣、連著兩天不一樣、一段時間每一種都輪得到', () => {
  for (const k of [2, 3, 7, 8, 9]) {
    const seen = new Set<number>()
    let prev = -1
    for (let d = 1; d <= 40; d++) {
      const day = `2027-01-${String(((d - 1) % 28) + 1).padStart(2, '0')}`
      const i = dayPick(day, 'x', k)
      assert.equal(i, dayPick(day, 'x', k))
      assert.ok(i >= 0 && i < k)
      if (d <= 28 && prev >= 0) assert.notEqual(i, prev, `${day}（${k} 種）跟前一天一樣`)
      prev = i
      seen.add(i)
    }
    assert.equal(seen.size, k)
  }
})
ok('G3：選單卡片今天的樣子都在範圍內，隔天卡片會換', () => {
  const a = cornerLook('2026-12-16', BACK_STYLES, FOSSIL_DINOS.length)
  const b = cornerLook('2026-12-17', BACK_STYLES, FOSSIL_DINOS.length)
  for (const L of [a, b]) {
    assert.ok(MAZE_CARD_LOOKS.includes(L.maze.look))
    assert.ok((MAZE_CARD_GOALS as readonly string[]).includes(L.maze.goal))
    assert.ok((MEMORY_CARD_PICS as readonly string[]).includes(L.memory.pic))
    assert.ok(L.memory.back >= 0 && L.memory.back < BACK_STYLES)
    assert.ok(L.fossil >= 0 && L.fossil < FOSSIL_DINOS.length)
  }
  assert.notDeepEqual(a, b)
  assert.deepEqual(a, cornerLook('2026-12-16', BACK_STYLES, FOSSIL_DINOS.length))
})
ok('G3：新的遊戲第一次出現才指（第一次跑、都看過了都不指）', () => {
  assert.equal(newCornerGame(null), null)
  assert.equal(newCornerGame([...CORNER_GAMES]), null)
  // T-205：現在的新遊戲是畫路開車、消防車；挖化石、迷宮是以前就有的，輪回來不說 Something new!
  assert.equal(newCornerGame(['maze', 'memory', 'blocks', 'fossil']), 'drive')
  assert.equal(newCornerGame(['maze', 'memory', 'blocks']), 'drive')
  assert.match(line('lg.pick.new').text, /Something new!/)
})
ok('G3：積木卡是上次自由蓋的作品，沒有作品用原本的圖', () => {
  const idx = src('src/games/logic/index.tsx')
  assert.match(idx, /d\.game === 'blocks-free'/)
  assert.match(idx, /lastBuild \? <img/)
})

// ── G4 ───────────────────────────────────────────────

ok('G4：迷宮等級比小迷宮大兩級以上才先問大小；小迷宮是第 4 級（等級更小用自己的）', () => {
  assert.equal(SMALL_MAZE, 4)
  for (let lv = 1; lv <= MAZE_MAX; lv++) assert.equal(asksSize(lv as MazeLevel), lv >= 6)
  assert.equal(sizedLevel(10, true), 4)
  assert.equal(sizedLevel(3, true), 3)
  assert.equal(sizedLevel(10, false), 10)
})
ok('G4：小迷宮走完不動等級（順利也不升、不順也不降），大迷宮順利照舊升一級', () => {
  const s = normalizeMaze({ level: 8, recent: [{ date: DAY, ok: true }] })
  const m = makeMaze(4, {}, rng(9), { mode: 'plain' })
  const small = afterSmallMaze(s, m, { date: DAY, ok: true, counted: true, smooth: true })
  assert.equal(small.level, 8)
  assert.deepEqual(small.recent, s.recent)
  assert.ok(small.sigs.includes(m.sig))
  const bad = afterSmallMaze(normalizeMaze({ level: 8, recent: Array.from({ length: 6 }, () => ({ date: DAY, ok: false })) }), m, { date: DAY, ok: false, counted: true })
  assert.equal(bad.level, 8)
  assert.equal(afterMaze(s, m, { date: DAY, ok: true, counted: true, smooth: true }).level, 9)
})
ok('G4：大小兩扇門只有圖、一出來就點得動（不等說完）', () => {
  const mz = src('src/games/maze/Maze.tsx')
  assert.match(mz, /function MazeSize/)
  assert.match(mz, /<MazeSizeArt big=/)
  // 讀到進度才放門（用 state，不是只改 ref：改 ref 不會重畫，門出不來）
  assert.match(mz, /const asking = loaded && !maze && size === null/)
  assert.match(line('mz.size').text, /Small or big\?/)
})

// ── S2 ───────────────────────────────────────────────

const catOf = new Map(STICKER_ART.map((a) => [a.id, a.cat]))
ok('S2：蛋裡 3 張、主角不重複、至少 2 張是恐龍／車子／動物（1000 次）', () => {
  assert.equal(EGG_OPTIONS, 3)
  const r = rng(42)
  const hist: string[][] = [[], ['sun', 'moon', 'cloud'], STICKER_ART.filter((a) => a.cat === 'fruit').map((a) => a.id)]
  for (let i = 0; i < 1000; i++) {
    const b = eggOptions(hist[i % hist.length], undefined, r)
    assert.equal(b.length, 3)
    assert.equal(new Set(b.map((x) => x.art)).size, 3)
    assert.ok(b.filter((x) => FAV_CATS.includes(catOf.get(x.art)!)).length >= EGG_FAVS)
  }
})
ok('S2：集滿卡片時蓋著的那一張一定在蛋裡（不是最愛的類型也一樣，另外 2 張補最愛的）', () => {
  const r = rng(7)
  const odd = STICKER_ART.find((a) => !FAV_CATS.includes(a.cat))!
  for (let i = 0; i < 200; i++) {
    const b = eggOptions([], { art: odd.id, seed: 5 }, r)
    assert.ok(b.some((x) => x.art === odd.id && x.seed === 5))
    assert.equal(b.filter((x) => FAV_CATS.includes(catOf.get(x.art)!)).length, 2)
  }
})
ok('S2：敲蛋以前先稱讚他做到了：英文、叫 buddy、豆豆說', () => {
  const l = line('stk.did.any')
  assert.equal(l.speaker, 'dodo')
  assert.match(l.text, /buddy!$/)
  assert.doesNotMatch(l.text, /[一-鿿]/)
  assert.ok(hasLine('stk.egg.tap') && hasLine('stk.egg.open'))
})
ok('S2：挑貼紙改成敲蛋：收下後直接收起來，不再等「下一步」箭頭；「再看別的」拿掉', () => {
  const pk = src('src/ui/StickerPicker.tsx')
  assert.doesNotMatch(pk, /nextStep/)
  assert.doesNotMatch(pk, /再看別的貼紙/)
  assert.match(pk, /const EGG_TAPS = 3/)
  // 連敲三下每一下都算（不被當成同一下按壓）
  assert.match(pk, /knock, ANSWER_TAP\)/)
  assert.match(pk, /eggPick\(/)
  assert.match(pk, /aria-label="等一下再選"/)
  assert.match(pk, /say\('stk\.did\.any'/)
})

console.log(`ALL PASS（${n} 項）`)
