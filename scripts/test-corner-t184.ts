// T-184（T-181 設計稿第二節 G1～G4、5-3 S2）的單元測試。
// 執行：npx tsx scripts/test-corner-t184.ts（npm run verify 的「單元：遊戲角入口與純玩、敲恐龍蛋」）
// 驗收：
// - G1：三堂都上完的那一堂才改說 Play time!（第一、二堂照舊晚安；別天的不算；門檻 playGate 照舊）；下課畫面接上遊戲角。
// - G2：遊戲角的迷宮只出一般的（沒有數字、字母）、翻翻牌只出圖的牌組；課裡的程式和輪流記錄照舊；積木自由蓋蓋完不數。
// - G3：選單卡片同一天一樣、隔天換；新的遊戲第一次出現才指。
// - G4：迷宮先選小、大；小迷宮不動等級，大迷宮照舊升級。
// - S2：蛋裡 3 張、至少 2 張恐龍／車子／動物、主角不重複、蓋著的那一張在裡面；說他做了什麼的台詞（叫 buddy、不放名字）；
//   收下後直接到下課畫面（不再等「下一步」的箭頭），「再看別的」拿掉。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import '../src/content/lines'
import { hasLine, line } from '../src/content/lines'
import { endsLessons, playGate } from '../src/lib/play-gate'
import type { LessonRun } from '../src/lib/readiness'
import { cornerLook, dayPick, MAZE_CARD_GOALS, MAZE_CARD_LOOKS, MEMORY_CARD_PICS } from '../src/games/logic/day-look'
import { CORNER_GAMES, newCornerGame } from '../src/games/logic/pick-grid'
import { CORNER_MAZE_MODE, MAZE_MAX, SMALL_MAZE, afterMaze, afterSmallMaze, asksSize, makeMaze, normalizeMaze, sizedLevel, type MazeLevel } from '../src/games/maze/plan'
import { CORNER_MEMORY_DECK, faceOf, memoryRound, normalizeMemory, type MemoryLevel } from '../src/games/memory/plan'
import { EGG_FAVS, EGG_OPTIONS, FAV_CATS, eggOptions } from '../src/lib/sticker-pick'
import { STICKER_ART } from '../src/content/sticker-art'
import { DID_ANY, DID_ZH, didKey, didLetterKey, didNumberKey } from '../src/lessons/did-line'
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

ok('G1：今天第一堂、第二堂上完照舊晚安（不是最後一堂）', () => {
  assert.equal(endsLessons([], 'english', DAY), false)
  assert.equal(endsLessons([run('english')], 'chinese', DAY), false)
  assert.equal(endsLessons([run('english'), run('english')], 'math', DAY), false)
})
ok('G1：另外兩科今天上完了，這一堂就是最後一堂（任何順序）', () => {
  assert.equal(endsLessons([run('english'), run('chinese')], 'math', DAY), true)
  assert.equal(endsLessons([run('math'), run('chinese')], 'english', DAY), true)
  assert.equal(endsLessons([run('english'), run('math')], 'chinese', DAY), true)
})
ok('G1：別天的、中途離開的不算；三堂都上完後再上一堂也接遊戲角（遊戲角已經開了）', () => {
  assert.equal(endsLessons([run('english', '2026-12-15'), run('chinese', '2026-12-15')], 'math', DAY), false)
  assert.equal(endsLessons([run('english'), run('chinese', DAY, false)], 'math', DAY), false)
  assert.equal(endsLessons([run('english'), run('chinese'), run('math')], 'english', DAY), true)
})
ok('G1：門檻照舊（playGate 只看三堂上完、今天先打開、一直開著）', () => {
  assert.equal(playGate([run('english'), run('chinese')], null, 'after', DAY).open, false)
  assert.equal(playGate([run('english'), run('chinese'), run('math')], null, 'after', DAY).why, 'done')
  assert.equal(playGate([], { date: DAY }, 'after', DAY).why, 'today')
  assert.equal(playGate([], null, 'always', DAY).why, 'always')
})
ok('G1：Play time 的台詞（豆豆、波波；莫莫不出聲）叫 buddy', () => {
  for (const h of ['dodo', 'bobo']) {
    assert.match(line(`bye.play.${h}`).text, /Play time, buddy!/)
    assert.equal(line(`bye.play.${h}`).speaker, h)
  }
  assert.equal(hasLine('bye.play.momo'), false)
})
ok('G1：下課畫面接上：最後一堂 LessonBye 拿到 play、點大門去遊戲選單；時間到照舊晚安', () => {
  const ls = src('src/lessons/LessonScreen.tsx')
  assert.match(ls, /play=\{lastOne\.current\}/)
  assert.match(ls, /go\(\{ name: 'logic' \}\)/)
  const lb = src('src/lessons/LessonBye.tsx')
  assert.match(lb, /if \(play && !timeUp\) return <LessonPlay/)
  assert.match(lb, /return <LessonNight/)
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
  assert.equal(newCornerGame(['maze', 'memory', 'blocks']), 'fossil')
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
ok('S2：恐龍說他這堂做了什麼：英文今天的字母、數學今天的數字、中文讀故事，讀不到說通用的', () => {
  assert.equal(didKey('english', { letter: 'B' }), didLetterKey('B'))
  assert.equal(didKey('english', {}), DID_ANY)
  assert.equal(didKey('english', { letter: 'b' }), DID_ANY)
  assert.equal(didKey('math', { n: 3 }), didNumberKey(3))
  assert.equal(didKey('math', { n: 0 }), DID_ANY)
  assert.equal(didKey('math', { n: 11 }), DID_ANY)
  assert.equal(didKey('chinese'), DID_ZH)
  assert.match(line(didLetterKey('B')).text, /^You traced B, buddy!$/)
  assert.match(line(didNumberKey(3)).text, /^You learned number three, buddy!$/)
})
ok('S2：說他做了什麼的台詞全部有、英文、叫 buddy、豆豆說', () => {
  const keys = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(didLetterKey).concat(Array.from({ length: 10 }, (_, i) => didNumberKey(i + 1)), [DID_ZH, DID_ANY])
  for (const k of keys) {
    const l = line(k)
    assert.equal(l.speaker, 'dodo')
    assert.match(l.text, /buddy!$/)
    assert.doesNotMatch(l.text, /[一-鿿]/)
  }
  assert.ok(hasLine('stk.egg.tap') && hasLine('stk.egg.open'))
})
ok('S2：挑貼紙改成敲蛋：收下後直接去下課畫面，不再等「下一步」箭頭；「再看別的」拿掉', () => {
  const pk = src('src/ui/StickerPicker.tsx')
  assert.doesNotMatch(pk, /nextStep/)
  assert.doesNotMatch(pk, /再看別的貼紙/)
  assert.match(pk, /const EGG_TAPS = 3/)
  // 連敲三下每一下都算（不被當成同一下按壓）
  assert.match(pk, /knock, ANSWER_TAP\)/)
  assert.match(pk, /eggPick\(/)
  assert.match(pk, /aria-label="等一下再選"/)
  const ls = src('src/lessons/LessonScreen.tsx')
  assert.match(ls, /did=\{did\}/)
  // 收下後是 setEnd('bye')，最後一堂的 LessonBye 是 play（G1）
  assert.match(ls, /setEnd\('bye'\)/)
})

console.log(`ALL PASS（${n} 項）`)
