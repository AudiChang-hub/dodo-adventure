// 遊戲角的拼圖、迷宮（T-156，src/games/puzzle、src/games/maze）的單元測試。
// 執行：npx tsx scripts/test-puzzle-maze.ts（npm run verify 的「單元：拼圖、迷宮」）
// 驗收：圖庫 ≥ 10 張、擺法沒問題；連續開 200 次，新的一張不在最近 5 張裡；托盤順序不跟板子一樣；
// 迷宮每一級出 300 個：一定走得到終點、大小對、路夠長、岔路不超過上限、不跟最近 5 個一樣、主題和終點的東西不跟上一次一樣；
// 手指拖過去／點格子的走法（walkTo）不會穿牆；升降級照邏輯遊戲同一套；台詞都有。
// T-158（迷宮加難度到 4～5 歲）：10 級、越高越大、路越長、岔路和轉彎越多；第 9 級鑰匙、第 10 級星星一定走得到、要繞進岔路才拿得到；
// 照提示走一定拿完再到終點；順利走完直接升一級、「難一點」往上跳一級、示範只在新玩法第一次。
// T-171（家長 2026-12-14）：第 11、12 級格子不再變大（10×7）、星星 4、5 顆；數字小路、字母迷宮跟一般的輪流出：
// 數字照數學課教到哪（至少 5、最多 10）、照順序踩才算、照提示走步數 = 最短；字母只用 A～H、今天英文課的字母一定在；東西越高級越多藏在岔路裡。
// T-180（家長 2026-12-15）：一般的迷宮輪流出不同外形（愛心、魚、房子、恐龍、圓、車子、雲，方形也在裡面）：每種外形有出的每一級各 200 個，
// 走得通、起點終點在形狀裡、形狀外面沒有路、格子不比方形小、路長岔路轉彎和收完東西再到終點的總步數跟方形差不多；數字小路、字母迷宮不套外形。
import assert from 'node:assert/strict'
import { problemsOf } from '../src/art/storybook/layout'
import { GRID, OK_WRONGS, PUZZLE_MAX, PUZZLE_PICS, RECENT_PICS, afterPuzzle, normalizePuzzle, picOf, pickPic, puzzleRound, puzzleSkill, themeOf, trayOrder, type PuzzleLevel } from '../src/games/puzzle/plan'
import { emptyCells } from '../src/games/puzzle/coverage'
import { freeProblems } from '../src/games/puzzle/coverage-free'
import { HAND_PICS } from '../src/games/puzzle/pics-hand'
import { FREE_PICS } from '../src/games/puzzle/pics-free'
import { geometry } from '../src/games/puzzle/geometry'
import { savedL } from '../src/lessons/english/plan'
import {
  DETOUR,
  DONE_RING,
  ANIMALS,
  GOALS,
  GOAL_IDS,
  ITEM_OFF,
  MAZE_LEVELS,
  MAZE_MAX,
  RECENT_MAZES,
  SMOOTH_BASE_MS,
  SMOOTH_STEP_MS,
  STAR_COUNT,
  THEMES,
  THEME_IDS,
  WALKERS,
  afterMaze,
  bestTour,
  choicesOf,
  decoFor,
  distances,
  fitsLevel,
  doneStack,
  harderMaze,
  linked,
  makeMaze,
  mazeOk,
  mazeSkill,
  mazeSmooth,
  needsDemo,
  nextStep,
  nextToward,
  normalizeMaze,
  offPath,
  readyFor,
  shortest,
  turnsOf,
  walkTo,
  BIG_LEVEL,
  LETTER_CAP,
  MAZE_LETTERS,
  MAZE_MODES,
  NUM_CAP,
  NUM_MIN,
  NUM_TOP,
  canTake,
  findPlan,
  nextInOrder,
  nextMode,
  numMaxOf,
  orderLen,
  pickLetters,
  SHAPE_LEVELS,
  SHAPE_ORDER,
  maskOf,
  nextShape,
  shapeFits,
  shapeFor,
  shapeGrid,
  step,
  type MazeLevel,
} from '../src/games/maze/plan'
import { EDGE, OUTLINE, TABLET_PLAY, boardLayout, insideShape, padOf, placeShape, tabletCell } from '../src/games/maze/shapes'
import { MASTER_OF } from '../src/games/logic/sort-plan'
import { logicSkillLabel, logicSummary, LOGIC_GAME_NAME } from '../src/games/logic/report'
import '../src/content/lines'
import { hasLine, line } from '../src/content/registry'
import { segments } from '../src/content/lines'
import { clipName } from '../src/lib/clip'
import { EMOJI } from '../src/art/emoji.generated'
import { ITEMS } from '../src/art/storybook/meta'
import { existsSync } from 'node:fs'
import { picLineKey } from '../src/games/puzzle/lines'
import { findKey, gotKey, letterKey, numFindKey, numKey } from '../src/games/maze/lines'
import { EMOJI } from '../src/art/emoji.generated'

function seeded(seed: number) {
  let s = seed >>> 0 || 1
  return () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return ((s >>> 0) % 1_000_000) / 1_000_000
  }
}

function main() {
  // ── 拼圖 ──
  {
    // T-159：圖庫至少 200 張（家長 2026-11-16：圖太少）
    assert.ok(PUZZLE_PICS.length >= 200, `圖庫至少 200 張，現在 ${PUZZLE_PICS.length}`)
    assert.equal(new Set(PUZZLE_PICS.map((p) => p.id)).size, PUZZLE_PICS.length, '圖的 id 不重複')
    for (const p of PUZZLE_PICS) {
      assert.ok(p.en.split(/\s+/).length <= 6, `${p.id} 的句子 ≤ 6 個字：${p.en}`)
      assert.ok(!!p.art !== !!p.free, `${p.id} 只有一種畫法（手排的 art 或組合圖的 free）`)
      if (p.art) {
        const r = problemsOf(p.art)
        assert.deepEqual(r.blocking, [], `${p.id} 的擺法：${r.blocking.join('；')}`)
        // 角色庫沒有的東西用專案已經在用的 Fluent Emoji（emoji.generated.ts 裡要有）
        for (const c of r.newChars) assert.ok(EMOJI[c], `${p.id} 的 ${c} 不在角色庫、也不在 emoji.generated.ts`)
        // T-159：切成 3×3（還有 2×2、3×2）每一片都有東西，不會整片只有天空或草地
        for (const [c, r] of [[3, 3], [3, 2], [2, 2]]) assert.deepEqual(emptyCells(p.art, c, r), [], `${p.id} 切成 ${c}×${r} 有空的片`)
      } else {
        const f = p.free!
        for (const it of f.items) assert.ok(ITEMS[it.who] || EMOJI[it.who], `${p.id} 的 ${it.who} 不在角色庫、也不在 emoji.generated.ts`)
        // 組合圖：切成 3×3、3×2、2×2 每一片都有東西，只有背景的兩片不能一樣（像素層級的檢查在 scripts/gen-puzzle-pics.mjs 產生時做）
        for (const [c, r] of [[3, 3], [3, 2], [2, 2]]) assert.deepEqual(freeProblems(f, c, r), [], `${p.id} 切成 ${c}×${r}`)
      }
    }
    // T-159 第二版（PM 退件：一成不變）：組合圖至少 8 種版型，沒有一種超過組合圖的 1/5
    const kinds = new Map<string, number>()
    for (const p of FREE_PICS) kinds.set(p.free!.kind, (kinds.get(p.free!.kind) ?? 0) + 1)
    assert.ok(kinds.size >= 8, `組合圖的版型 ${kinds.size} 種`)
    for (const [k, n] of kinds) assert.ok(n <= FREE_PICS.length / 5, `版型 ${k} 有 ${n} 張，太多`)
    console.log(`ok 1 圖庫 ${PUZZLE_PICS.length} 張（手排 ${HAND_PICS.length}、組合圖 ${FREE_PICS.length} 張 ${kinds.size} 種版型），擺法都沒問題，切成 3×3 每一片都有東西`)
  }
  {
    const rnd = seeded(7)
    let recent: string[] = []
    for (let i = 0; i < 500; i++) {
      const p = pickPic(recent, rnd)
      assert.ok(!recent.slice(-RECENT_PICS).includes(p.id), `第 ${i} 張 ${p.id} 跟最近 ${RECENT_PICS} 張重複`)
      // 同一個主題（場景）不連續出現
      const prev = picOf(recent[recent.length - 1] ?? '')
      if (prev) assert.notEqual(themeOf(p), themeOf(prev), `第 ${i} 張 ${p.id} 跟上一張 ${prev.id} 同一個主題`)
      recent = [...recent, p.id].slice(-RECENT_PICS)
    }
    // 圖庫的每一張都輪得到
    const seen = new Set<string>()
    recent = []
    for (let i = 0; i < 4000; i++) {
      const p = pickPic(recent, rnd)
      seen.add(p.id)
      recent = [...recent, p.id].slice(-RECENT_PICS)
    }
    assert.equal(seen.size, PUZZLE_PICS.length, '每一張都輪得到')
    console.log(`ok 2 連續 500 張：新的一張不在最近 ${RECENT_PICS} 張裡、不跟上一張同一個主題；每一張都輪得到`)
  }
  {
    for (let lv = 1; lv <= PUZZLE_MAX; lv++) {
      for (let k = 0; k < 200; k++) {
        const r = puzzleRound(lv as PuzzleLevel, [], seeded(k + 1))
        const n = GRID[lv as PuzzleLevel].cols * GRID[lv as PuzzleLevel].rows
        assert.equal(r.tray.length, n)
        assert.deepEqual([...r.tray].sort((a, b) => a - b), Array.from({ length: n }, (_, i) => i), '托盤剛好每一片一次')
        assert.ok(r.tray.every((x, i) => x !== i), `每一片都不在跟拼盤一樣的位置：${r.tray}`)
        assert.equal(r.spread.length, n)
        assert.ok(r.spread.every((p) => Math.abs(p.dx) <= 1 && Math.abs(p.dy) <= 1), '散開在 -1～1')
      }
    }
    // 亂數一直給一樣的（最壞的情況）：還是每一片都不在原位
    for (const n of [4, 6, 9]) assert.ok(trayOrder(n, () => 0).every((x, i) => x !== i), `trayOrder(${n}) 保險`)
    assert.deepEqual(trayOrder(2, () => 0), [1, 0])
    assert.equal(puzzleSkill(1), 'puzzle:4')
    assert.equal(puzzleSkill(2), 'puzzle:6')
    assert.equal(puzzleSkill(3), 'puzzle:9')
    assert.deepEqual(GRID[3], { cols: 3, rows: 3 })
    // 3×3 九片：托盤的位置在作答區裡、片不疊在一起、不蓋到拼盤和參考圖；每一片都有它自己的一格，九格放滿就是整張圖
    // 作答區：平板橫向 1200×786（扣掉上面一排和手腕區），也看小一點的筆電、手機橫向
    for (const [w, h] of [[1200, 640], [1100, 600], [800, 380]]) {
      const r = puzzleRound(3, [], seeded(w))
      const g = geometry(w, h, 3, 3, r.spread)!
      const cw = g.pw * g.s
      const ch = g.ph * g.s
      for (const [k, p] of g.tray.entries()) {
        assert.ok(p.x - cw / 2 >= 0 && p.x + cw / 2 <= w && p.y - ch / 2 >= 0 && p.y + ch / 2 <= h, `${w}×${h} 托盤第 ${k} 格超出作答區`)
        assert.ok(p.x - cw / 2 >= g.board.x + g.board.w, `${w}×${h} 托盤第 ${k} 格蓋到拼盤`)
        assert.ok(p.y - ch / 2 >= g.ref.y + g.ref.h, `${w}×${h} 托盤第 ${k} 格蓋到參考圖`)
        for (const [j, q] of g.tray.entries()) if (j > k) assert.ok(Math.abs(p.x - q.x) >= cw || Math.abs(p.y - q.y) >= ch, `${w}×${h} 托盤第 ${k}、${j} 格疊在一起`)
      }
      if (w === 1200) assert.ok(ch >= 90 && g.ph >= 110, `平板上 3×3 的片要好拖：托盤裡 ${Math.round(ch)} px 高、拼盤上 ${Math.round(g.ph)} px 高`)
      const board = Array<number | null>(9).fill(null)
      for (const piece of r.tray) {
        assert.equal(board[piece], null, `第 ${piece} 片的位置已經有片了`)
        board[piece] = piece
      }
      assert.deepEqual(board, [0, 1, 2, 3, 4, 5, 6, 7, 8], '九片都放得進去，放滿就是整張圖')
    }
    console.log('ok 3 片數：2×2 四片、3×2 六片、3×3 九片；托盤打散、每片一次、每一片都不在跟拼盤一樣的位置；3×3 托盤放得下、九片都放得進去')
  }
  {
    // 升降級（T-172，家長 2026-12-14：升級改慢、要手幫忙的也算不順）：跟其他邏輯遊戲一樣，最近 8 張 7 張順利、分在 3 天才升；
    // 最近 6 張 ≤ 3 張順利退一級。順利：放錯 ≤ 1 次、沒有手帶著放、不是發呆時手指的
    type R = { wrongs: number; shown: boolean; led: boolean; counted: boolean }
    const q = (wrongs: number): R => ({ wrongs, shown: false, led: false, counted: true })
    const dayOf = (i: number) => `2026-11-${String(10 + (i % 15)).padStart(2, '0')}`
    const run = (s: ReturnType<typeof normalizePuzzle>, rs: R[], date: (i: number) => string) => rs.reduce((x, r, i) => afterPuzzle(x, { pic: PUZZLE_PICS[i % PUZZLE_PICS.length].id, date: date(i), ...r }), s)
    const eight = Array.from({ length: 8 }, (_, i) => i)
    // 重現（2026-12-14 匯出資料）：11/16 第一天就拼了 17 張 4 片，順利一張就升 6 片、再一張就 9 片
    let s = run(normalizePuzzle(null), eight.map(() => q(0)), () => '2026-11-16')
    assert.equal(s.level, 1, '同一天拼得再順也不升（以前一張就升）')
    s = run(normalizePuzzle(null), eight.map((i) => q(i === 2 ? 3 : OK_WRONGS)), dayOf)
    assert.equal(s.level, 2, '8 張 7 張順利、分在 3 天：升到 6 片')
    s = run(s, eight.map(() => q(0)), dayOf)
    assert.equal(s.level, PUZZLE_MAX, '再 8 張：9 片是最難的')
    s = run(s, eight.map(() => q(0)), dayOf)
    assert.equal(s.level, PUZZLE_MAX)
    assert.ok(s.pics.length <= RECENT_PICS)
    // 不算順利的：放錯 2 次（對的位置亮起來了）、手帶著放、發呆時手指的
    for (const r of [q(2), { wrongs: 0, shown: true, led: false, counted: false }, { wrongs: 0, shown: false, led: true, counted: false }])
      assert.deepEqual(afterPuzzle(normalizePuzzle({ level: 2 }), { pic: 'park', date: dayOf(0), ...r }).recent, [{ date: dayOf(0), ok: false }], `不順：${JSON.stringify(r)}`)
    // 示範那一張、順順拼完的：不記
    assert.deepEqual(afterPuzzle(normalizePuzzle({ level: 2 }), { pic: 'park', date: dayOf(0), wrongs: 0, shown: false, led: false, counted: false }).recent, [])
    // 重現：升到 6 片後 11/23～11/25 每天一張都要提示，一直沒退
    let u = normalizePuzzle({ level: 2 })
    const hard: R[] = [{ wrongs: 4, shown: true, led: false, counted: false }, q(3), q(3), q(3)]
    u = run(u, hard, (i) => ['2026-11-17', '2026-11-23', '2026-11-24', '2026-11-25'][i])
    assert.equal(u.level, 2, '4 張還不夠判斷')
    u = run(u, [q(3), q(3)], () => '2026-11-26')
    assert.equal(u.level, 1, '第 6 張不順就退回 4 片（手帶著的那一張也算）')
    // 已經有的進度不用重設：舊的 6 片進度照舊
    assert.equal(normalizePuzzle({ level: 2, recent: [{ date: dayOf(0), ok: true }], taught: [1, 2], pics: ['park'] }).level, 2)
    // 一直放錯：退一級（9 片 → 6 片 → 4 片）
    u = run(normalizePuzzle({ level: 3 }), Array.from({ length: 6 }, () => q(4)), dayOf)
    assert.equal(u.level, 2, '最近 6 張 ≤ 3 張對：退一級')
    u = run(u, Array.from({ length: 6 }, () => q(4)), dayOf)
    assert.equal(u.level, 1)
    // 壞掉的資料
    assert.deepEqual(normalizePuzzle({ level: 9, pics: [1, 'sea'], recent: 'x' }), { level: PUZZLE_MAX, recent: [], taught: [], pics: ['sea'] })
    console.log('ok 4 拼圖升降級（T-172）：最近 8 張 7 張順利、分 3 天才升；手帶著放、發呆時手指的也算不順；一直不順退一級；舊進度照舊、壞資料補預設')
  }

  // ── 迷宮 ──
  {
    for (let lv = 1; lv <= MAZE_MAX; lv++) {
      const L = MAZE_LEVELS[lv as MazeLevel]
      const rnd = seeded(100 + lv)
      let sigs: string[] = []
      let last: { theme?: string; goal?: string } = {}
      for (let k = 0; k < 300; k++) {
        const m = makeMaze(lv as MazeLevel, { sigs, ...last }, rnd)
        assert.equal(m.cols, L.cols)
        assert.equal(m.rows, L.rows)
        assert.ok(lv <= 5 ? m.cols <= 5 && m.rows <= 5 : m.cols <= 10 && m.rows <= 7, '第 1～5 級最大 5×5、最高 10×7')
        if (lv > BIG_LEVEL) assert.ok(m.cols === MAZE_LEVELS[BIG_LEVEL].cols && m.rows === MAZE_LEVELS[BIG_LEVEL].rows, '第 10 級以上不再放大格子')
        assert.equal(m.mode, 'plain')
        assert.ok(m.cols >= m.rows, '橫的平板：欄 ≥ 列')
        // 每一格都走得到（完美迷宮），終點一定走得到
        const dist = distances(m, m.start)
        assert.ok(dist.every((d) => d >= 0), '每一格都走得到')
        assert.ok(dist[m.goal] > 0, '終點走得到、不是起點')
        // 通的路兩邊一致（a 通 b ⇔ b 通 a）
        for (let c = 0; c < m.cols * m.rows; c++) for (let c2 = 0; c2 < m.cols * m.rows; c2++) assert.equal(linked(m, c, c2), linked(m, c2, c))
        // 完美迷宮：通道數 = 格子數 − 1（沒有環，岔路少）
        const edges = m.links.reduce((a, b) => a + [1, 2, 4, 8].filter((x) => b & x).length, 0) / 2
        assert.equal(edges, m.cols * m.rows - 1)
        assert.deepEqual(m.path, shortest(m, m.start, m.goal))
        assert.ok(m.path.length >= L.minLen, `路至少 ${L.minLen} 格`)
        assert.ok(choicesOf(m.links, m.path) <= L.choices, `第 ${lv} 級岔路 ≤ ${L.choices}`)
        assert.ok(choicesOf(m.links, m.path) >= (L.minChoices ?? 0), `第 ${lv} 級岔路 ≥ ${L.minChoices}（${choicesOf(m.links, m.path)}）`)
        assert.ok(turnsOf(m.cols, m.rows, m.path) >= (L.minTurns ?? 0), `第 ${lv} 級轉彎 ≥ ${L.minTurns}（${turnsOf(m.cols, m.rows, m.path)}）`)
        assert.ok(fitsLevel(lv as MazeLevel, m))
        // 鑰匙、星星（只有第 9、10 級）：個數對、不在起點終點、不在主要的路上（要繞進岔路）、一定走得到；最短的走法 = 拿完再到終點
        assert.equal(m.extra, L.extra, `第 ${lv} 級的玩法`)
        assert.equal(m.items.length, L.extra === 'key' ? 1 : L.extra === 'stars' ? (L.stars ?? STAR_COUNT) : 0, `第 ${lv} 級東西的個數`)
        assert.equal(new Set(m.items).size, m.items.length, '東西不放在同一格')
        const { off } = offPath(m, m.path)
        for (const c of m.items) {
          assert.ok(c !== m.start && c !== m.goal, '東西不在起點、終點')
          assert.ok(dist[c] > 0, '東西走得到')
          assert.ok(off[c] >= ITEM_OFF, `東西離主要的路 ≥ ${ITEM_OFF} 格（${off[c]}）`)
        }
        assert.equal(m.tour, m.items.length ? bestTour(m, m.start, m.items, m.goal).len : m.path.length - 1)
        if (m.items.length) assert.ok(m.tour >= m.path.length - 1 + 2 * ITEM_OFF, '拿東西要多繞')
        assert.ok(!sigs.slice(-RECENT_MAZES).includes(m.sig), '不跟最近 5 個一樣')
        if (last.theme) assert.notEqual(m.theme, last.theme, '主題不跟上一次一樣')
        if (last.goal) assert.notEqual(m.goalId, last.goal, '終點的東西不跟上一次一樣')
        assert.ok(THEME_IDS.includes(m.theme) && GOAL_IDS.includes(m.goalId))
        assert.ok(THEMES[m.theme].goals.includes(m.goalId), '終點的東西對得上主題')
        assert.ok(WALKERS.includes(m.dino))
        sigs = [...sigs, m.sig].slice(-RECENT_MAZES)
        last = { theme: m.theme, goal: m.goalId }
      }
    }
    console.log('ok 5 迷宮每一級 300 個：走得到、大小對、路夠長、岔路和轉彎在範圍內、鑰匙星星走得到要繞路、不跟最近 5 個一樣、主題和吃的跟上一次不同')
  }
  {
    // 越高越難：格子不變少、路越來越長、岔路上限不變少；最高 2 級才有鑰匙、星星；平板上一格 ≥ 70px（作答區約 1200×558，右邊留 240）
    const lvs = Array.from({ length: MAZE_MAX }, (_, i) => MAZE_LEVELS[(i + 1) as MazeLevel])
    for (let i = 1; i < lvs.length; i++) {
      assert.ok(lvs[i].cols * lvs[i].rows >= lvs[i - 1].cols * lvs[i - 1].rows, `第 ${i + 1} 級格子不比上一級少`)
      assert.ok((lvs[i].extra === 'stars' ? (lvs[i].stars ?? STAR_COUNT) : 0) >= (lvs[i - 1].extra === 'stars' ? (lvs[i - 1].stars ?? STAR_COUNT) : 0), `第 ${i + 1} 級星星不比上一級少`)
      assert.ok(lvs[i].minLen > lvs[i - 1].minLen, `第 ${i + 1} 級路比上一級長`)
      assert.ok(lvs[i].choices >= lvs[i - 1].choices, `第 ${i + 1} 級岔路上限不比上一級少`)
      assert.ok((lvs[i].minChoices ?? 0) >= (lvs[i - 1].minChoices ?? 0) && (lvs[i].minTurns ?? 0) >= (lvs[i - 1].minTurns ?? 0))
    }
    assert.deepEqual(
      lvs.map((l) => l.extra ?? null),
      [null, null, null, null, null, null, null, null, 'key', 'stars', 'stars', 'stars'],
    )
    assert.equal(MAZE_MAX, 12)
    assert.deepEqual([MAZE_LEVELS[11].stars, MAZE_LEVELS[12].stars], [4, 5])
    const top = MAZE_LEVELS[MAZE_MAX]
    assert.ok((558 - 20) / (top.rows + 0.24) >= 70 && (1200 - 240 - 16) / (top.cols + 0.24) >= 70, '最高級一格 ≥ 70px')
    console.log(`ok 11 越高越難（最高 ${top.cols}×${top.rows}、路 ≥ ${top.minLen} 格、岔路 ${top.minChoices}～${top.choices}、轉彎 ≥ ${top.minTurns}），第 9 級鑰匙、第 10～12 級星星 3～5 顆、第 10 級以上不再變大`)
  }
  {
    // 起點、終點會換（不是每次都在角落）
    const rnd = seeded(5)
    const starts = new Set<number>()
    const goals = new Set<number>()
    for (let k = 0; k < 200; k++) {
      const m = makeMaze(1, {}, rnd)
      starts.add(m.start)
      goals.add(m.goal)
    }
    assert.ok(starts.size >= 6 && goals.size >= 6, `起點 ${starts.size} 種、終點 ${goals.size} 種`)
    console.log(`ok 6 起點、終點都會換（3×3：起點 ${starts.size} 種、終點 ${goals.size} 種）`)
  }
  {
    // walkTo：只沿著通的路走，不穿牆
    for (let lv = 1; lv <= MAZE_MAX; lv++) {
      const m = makeMaze(lv as MazeLevel, {}, seeded(40 + lv))
      const n = m.cols * m.rows
      for (let a = 0; a < n; a++)
        for (let b = 0; b < n; b++) {
          const w = walkTo(m, a, b)
          let c = a
          for (const x of w) {
            assert.ok(linked(m, c, x), `${a}→${b} 穿牆（${c}→${x}）`)
            c = x
          }
          if (w.length) assert.equal(c, b, '走到手指指的那一格')
          if (linked(m, a, b)) assert.deepEqual(w, [b], '相鄰相通：走一步')
        }
      // 照提示一直走：先拿完鑰匙、星星，再到終點，步數剛好是最短的
      let at = m.start
      let got: number[] = []
      let steps = 0
      while (!(at === m.goal && readyFor(m, got)) && steps <= 4 * n) {
        at = nextStep(m, at, got)
        steps++
        if (m.items.includes(at) && !got.includes(at)) got = [...got, at]
      }
      assert.equal(at, m.goal, '照提示走得到終點')
      assert.ok(readyFor(m, got), '照提示走：鑰匙、星星都拿到了')
      assert.equal(steps, m.tour, '照提示走的步數 = 最短的')
      assert.equal(nextStep(m, m.goal, m.items), -1)
      assert.equal(nextToward(m, m.goal), -1)
    }
    console.log('ok 7 拖著走、點格子：只沿著通的路走、不穿牆；照提示一定走得到終點')
  }
  {
    assert.equal(mazeSkill(1), 'maze:3x3')
    assert.equal(mazeSkill(5), 'maze:5x5')
    assert.equal(mazeSkill(10), 'maze:10x7')
    assert.ok(mazeOk({ steps: 6, shortest: 4, led: false }))
    assert.ok(!mazeOk({ steps: 4 + DETOUR + 1, shortest: 4, led: false }), '繞太遠不算第一次就對')
    assert.ok(!mazeOk({ steps: 4, shortest: 4, led: true }), '靠提示的不算')
    const days = ['2026-11-16', '2026-11-17', '2026-11-18']
    let s = normalizeMaze(null)
    const m = makeMaze(1, {}, seeded(9))
    for (let i = 0; i < MASTER_OF; i++) s = afterMaze(s, m, { date: days[i % 3], ok: true, counted: true })
    assert.equal(s.level, 2, '8 個都順、分 3 天：升一級')
    assert.equal(s.theme, m.theme)
    assert.ok(s.sigs.includes(m.sig))
    let t = normalizeMaze({ level: 3 })
    for (let i = 0; i < 6; i++) t = afterMaze(t, m, { date: days[0], ok: false, counted: true })
    assert.equal(t.level, 2, '一直繞遠、靠提示：退一級')
    assert.equal(normalizeMaze({ level: 99 }).level, MAZE_MAX)
    console.log('ok 8 迷宮升降級：順利走完 8 個分 3 天升一級、一直靠提示退一級')
  }
  {
    // T-158 升級加快：自己走、第一次就對、沒有走很久 → 直接升一級；靠提示、走很久、示範的照原本的規則；已經有的進度照用
    const m = makeMaze(1, {}, seeded(11))
    const d = '2026-11-16'
    assert.ok(mazeSmooth({ ok: true, ms: SMOOTH_BASE_MS + SMOOTH_STEP_MS * 4, shortest: 4 }))
    assert.ok(!mazeSmooth({ ok: true, ms: SMOOTH_BASE_MS + SMOOTH_STEP_MS * 4 + 1, shortest: 4 }), '走很久不算順利')
    assert.ok(!mazeSmooth({ ok: false, ms: 1000, shortest: 4 }), '靠提示、繞遠不算順利')
    let s = normalizeMaze({ level: 3, recent: [{ date: d, ok: false }], taught: [1, 2, 3], sigs: [] })
    s = afterMaze(s, m, { date: d, ok: true, counted: true, smooth: true })
    assert.equal(s.level, 4, '順利走完一個：直接升一級')
    assert.deepEqual(s.recent, [], '升級後這一級重新算')
    s = afterMaze(s, m, { date: d, ok: true, counted: true, smooth: false })
    assert.equal(s.level, 4, '第一次就對但走很久：照原本的規則（還不升）')
    s = afterMaze(s, m, { date: d, ok: true, counted: false, smooth: true })
    assert.equal(s.level, 4, '示範、一起做的不算')
    let top = normalizeMaze({ level: MAZE_MAX })
    top = afterMaze(top, m, { date: d, ok: true, counted: true, smooth: true })
    assert.equal(top.level, MAZE_MAX, '最高級不再升')
    // 一路順利：9 個就從第 1 級到最高級
    let run = normalizeMaze(null)
    for (let i = 0; i < MAZE_MAX - 1; i++) run = afterMaze(run, m, { date: d, ok: true, counted: true, smooth: true })
    assert.equal(run.level, MAZE_MAX)
    // 「難一點」：往上跳一級、最高不超過
    assert.equal(harderMaze(normalizeMaze({ level: 5 })).level, 6)
    assert.equal(harderMaze(normalizeMaze({ level: MAZE_MAX })).level, MAZE_MAX)
    // 第一次就對：大迷宮可以多繞幾步
    assert.ok(mazeOk({ steps: 20 + 4, shortest: 20, led: false, detour: MAZE_LEVELS[6].detour }))
    assert.ok(!mazeOk({ steps: 20 + 4, shortest: 20, led: false }), '沒給 detour：照 DETOUR')
    // 示範：一般的迷宮教過一次就好，鑰匙、星星第一次各一次
    assert.ok(needsDemo([], 1))
    assert.ok(!needsDemo([1], 6), '教過一般的：第 6 級不再示範')
    assert.ok(needsDemo([1, 2, 3], 9), '鑰匙第一次：示範')
    assert.ok(!needsDemo([1, 9], 9))
    assert.ok(needsDemo([1, 9], 10), '星星第一次：示範')
    console.log('ok 12 順利走完直接升一級（走很久、靠提示照原本的規則）、「難一點」往上跳一級、示範只在新玩法第一次')
  }

  {
    // T-158（家長：圖片太少）：主題 ≥ 10 種、終點的東西 ≥ 20 種、角色有恐龍也有小動物；圖示都是 App 已經有的 Fluent Emoji
    assert.ok(THEME_IDS.length >= 10, `主題 ${THEME_IDS.length} 種`)
    assert.ok(GOAL_IDS.length >= 20, `終點 ${GOAL_IDS.length} 種`)
    assert.ok(Object.keys(ANIMALS).length >= 4 && WALKERS.length >= 7, '角色：三隻恐龍加小動物')
    for (const g of GOAL_IDS) {
      assert.ok(EMOJI[GOALS[g].icon], `終點 ${g} 的圖示 ${GOALS[g].icon} 是 App 已經有的`)
      assert.ok(THEME_IDS.some((t) => THEMES[t].goals.includes(g)), `終點 ${g} 至少在一個主題裡會出現`)
      assert.ok(GOALS[g].find.split(/\s+/).length <= 6 && GOALS[g].got.split(/\s+/).length <= 6, `${g} 的台詞 ≤ 6 個字`)
    }
    assert.equal(new Set(GOAL_IDS.map((g) => GOALS[g].icon)).size, GOAL_IDS.length, '終點的圖示不重複')
    for (const t of THEME_IDS) {
      const T = THEMES[t]
      assert.ok(T.deco.length >= 4, `${t} 的裝飾至少 4 樣`)
      assert.ok(T.goals.length >= 4, `${t} 的終點至少 4 樣`)
      for (const d of T.deco) {
        assert.ok(EMOJI[d], `${t} 的裝飾 ${d} 是 App 已經有的`)
        assert.ok(!['star', 'glowing-star', 'shooting-star', 'key'].includes(d), `${t} 的裝飾不用星星、鑰匙`)
      }
      for (const g of T.goals) assert.ok(!T.deco.includes(GOALS[g].icon), `${t}：終點 ${g} 不會跟裝飾一樣`)
      for (const w of WALKERS)
        for (const g of T.goals) {
          const icons = decoFor(t, w, g)
          assert.ok(icons.length >= 3, `${t}／${w}／${g} 至少 3 樣裝飾`)
          if (w in ANIMALS) for (const e of ANIMALS[w as keyof typeof ANIMALS].emoji) assert.ok(!icons.includes(e), `${w} 在走的時候牆縫裡沒有 ${e}`)
        }
    }
    // 連續出 400 個：每一種主題、終點、角色都出現過
    const rnd = seeded(77)
    const seenT = new Set<string>()
    const seenG = new Set<string>()
    const seenW = new Set<string>()
    let last: { theme?: string; goal?: string } = {}
    for (let k = 0; k < 400; k++) {
      const m = makeMaze(1, last, rnd)
      seenT.add(m.theme)
      seenG.add(m.goalId)
      seenW.add(m.dino)
      last = { theme: m.theme, goal: m.goalId }
    }
    assert.equal(seenT.size, THEME_IDS.length, '每一種主題都會出現')
    assert.equal(seenG.size, GOAL_IDS.length, '每一種終點都會出現')
    assert.equal(seenW.size, WALKERS.length, '每一個角色都會出現')
    console.log(`ok 13 主題 ${THEME_IDS.length} 種、終點 ${GOAL_IDS.length} 種、角色 ${WALKERS.length} 個（圖示都是 App 已有的、裝飾不撞終點和星星鑰匙、400 個都輪得到）`)
  }

  // ── T-171 數字小路、字母迷宮 ──
  {
    // 數字到幾：跟著數學課教過的最大數字（next − 1），至少 5、最多 10
    assert.equal(numMaxOf(null), NUM_MIN)
    assert.equal(numMaxOf({ next: 1 }), 5)
    assert.equal(numMaxOf({ next: 6 }), 5, '數學還在等熟練（next 6）：還是 1～5')
    assert.equal(numMaxOf({ next: 7 }), 6, '數學上過 6：這裡也有 6')
    assert.equal(numMaxOf({ next: 11 }), NUM_TOP, '1～10 都上完：到 10')
    assert.equal(numMaxOf({ next: 'x' }), 5, '壞資料：5')
    // 每一級：石頭個數、照 1、2、3… 排、不在起點終點、都走得到；第 1～5 級都在路上，第 6 級以上有的藏在岔路裡
    for (const numMax of [5, 7, 10]) {
      for (let lv = 1; lv <= MAZE_MAX; lv++) {
        const L = MAZE_LEVELS[lv as MazeLevel]
        const fp = findPlan(lv as MazeLevel, 'numbers', numMax)
        assert.equal(fp.count, Math.min(numMax, NUM_CAP[lv as MazeLevel]))
        const rnd = seeded(500 + lv * 7 + numMax)
        let offOk = 0
        const N = 60
        for (let k = 0; k < N; k++) {
          const m = makeMaze(lv as MazeLevel, {}, rnd, { mode: 'numbers', numMax })
          assert.equal(m.mode, 'numbers')
          assert.equal(m.cols, L.cols, '大小照等級')
          assert.equal(m.extra, undefined, '數字小路不放鑰匙、星星')
          assert.ok(m.ordered)
          assert.equal(m.items.length, fp.count, `第 ${lv} 級 ${fp.count} 顆石頭`)
          assert.deepEqual(m.labels, Array.from({ length: fp.count }, (_, i) => String(i + 1)), '石頭是 1、2、3…')
          assert.equal(new Set(m.items).size, m.items.length)
          const dist = distances(m, m.start)
          const { off } = offPath(m, m.path)
          for (const c of m.items) assert.ok(c !== m.start && c !== m.goal && dist[c] > 0, '石頭不在起點、終點，走得到')
          const offN = m.items.filter((c) => off[c] >= fp.minOff).length
          if (lv <= 5) assert.equal(m.items.filter((c) => off[c] > 0).length, 0, '第 1～5 級的石頭都在路上')
          if (offN >= fp.off) offOk++
          assert.equal(m.tour, orderLen(m, m.start, m.items, m.goal), '最短：照順序踩完再到終點')
          // 照提示走：照順序踩、步數 = 最短；踩到還沒輪到的不算
          let at = m.start
          let got: number[] = []
          let steps = 0
          while (!(at === m.goal && readyFor(m, got)) && steps <= 8 * m.cols * m.rows) {
            at = nextStep(m, at, got)
            steps++
            if (m.items.includes(at) && !got.includes(at)) {
              assert.ok(canTake(m, got, at), '照提示走：踩到的就是下一顆')
              got = [...got, at]
            }
          }
          assert.deepEqual(got, m.items, '照 1、2、3… 的順序踩')
          assert.equal(steps, m.tour)
        }
        if (lv >= 6) assert.ok(offOk >= N * 0.9, `第 ${lv} 級（到 ${numMax}）至少 ${fp.off} 顆藏在岔路裡：${offOk}/${N}`)
      }
    }
    // 照順序：只有下一顆拿得到
    const m = makeMaze(6, {}, seeded(3), { mode: 'numbers', numMax: 5 })
    assert.equal(nextInOrder(m, []), m.items[0])
    assert.ok(canTake(m, [], m.items[0]) && !canTake(m, [], m.items[1]), '還沒踩 1 就踩 2：不算')
    assert.ok(canTake(m, [m.items[0]], m.items[1]))
    assert.ok(!readyFor(m, m.items.slice(0, -1)), '沒踩完：終點還沒開')
    console.log('ok 14 數字小路：到幾跟著數學課（5～10）、石頭 1、2、3… 照順序踩才算、第 1～5 級在路上、第 6 級以上藏進岔路、照提示走步數 = 最短')
  }
  {
    // 字母迷宮：只用 A～H、不重複；今天英文課的字母一定在；不跟上一次完全一樣
    assert.equal(MAZE_LETTERS, 'ABCDEFGH')
    const rnd = seeded(21)
    for (let k = 0; k < 300; k++) {
      const n = 1 + (k % 6)
      const ls = pickLetters(n, rnd, k % 2 ? 'c' : undefined, ['A', 'B'])
      assert.equal(ls.length, n)
      assert.equal(new Set(ls).size, n)
      for (const l of ls) assert.ok(MAZE_LETTERS.includes(l))
      assert.deepEqual(ls, [...ls].sort(), '照 ABC 排')
      if (k % 2) assert.ok(ls.includes('C'), '今天的字母 C 一定在')
      if (n === 2) assert.notDeepEqual(ls, ['A', 'B'], '不跟上一次一樣')
    }
    assert.ok(!pickLetters(3, rnd, 'K').includes('K'), '今天的字母不在 A～H：不放')
    for (let lv = 1; lv <= MAZE_MAX; lv++) {
      const r = seeded(900 + lv)
      for (let k = 0; k < 40; k++) {
        const m = makeMaze(lv as MazeLevel, {}, r, { mode: 'letters', letter: 'E' })
        assert.equal(m.mode, 'letters')
        assert.ok(!m.ordered && !m.extra)
        assert.equal(m.items.length, LETTER_CAP[lv as MazeLevel])
        assert.equal(m.labels?.length, m.items.length)
        assert.ok(m.labels!.includes('E'), '今天的字母在迷宮裡')
        assert.equal(new Set(m.labels).size, m.items.length)
        for (const c of m.items) assert.ok(c !== m.start && c !== m.goal)
        // 照提示走：撿完再到終點，步數 = 最短
        let at = m.start
        let got: number[] = []
        let steps = 0
        while (!(at === m.goal && readyFor(m, got)) && steps <= 8 * m.cols * m.rows) {
          at = nextStep(m, at, got)
          steps++
          if (m.items.includes(at) && !got.includes(at)) got = [...got, at]
        }
        assert.ok(readyFor(m, got) && at === m.goal)
        assert.equal(steps, m.tour, `第 ${lv} 級照提示走 = 最短`)
      }
    }
    console.log('ok 15 字母迷宮：只用 A～H、不重複、今天英文課的字母一定在、不跟上一次一樣、照提示走 = 最短')
  }
  {
    // 輪流出：一般 → 數字小路 → 字母迷宮 → 一般；舊的進度從數字小路開始；中途離開不換
    assert.deepEqual(MAZE_MODES, ['plain', 'numbers', 'letters'])
    assert.equal(nextMode('plain'), 'numbers')
    assert.equal(nextMode('letters'), 'plain')
    assert.equal(normalizeMaze(null).mode, 'plain', '新的：從一般的開始')
    assert.equal(normalizeMaze({ level: 10, sigs: ['10x7:abc:1>2'] }).mode, 'numbers', '已經走過迷宮：新東西先來')
    assert.equal(normalizeMaze({ level: 10, mode: 'letters' }).mode, 'letters')
    assert.equal(normalizeMaze({ mode: 'bogus' }).mode, 'plain')
    let s = normalizeMaze({ level: 10, sigs: ['x'] })
    const seen: string[] = []
    for (let i = 0; i < 6; i++) {
      const m = makeMaze(s.level as MazeLevel, { sigs: s.sigs, theme: s.theme, goal: s.goal }, seeded(60 + i), { mode: s.mode, lastLetters: s.letters })
      seen.push(m.mode)
      assert.equal(m.cols, 10, '大小照現在的等級（不重來）')
      s = afterMaze(s, m, { date: '2026-12-14', ok: false, counted: false })
      if (m.mode === 'letters') assert.deepEqual(s.letters, [...m.labels!].sort(), '記住這次撿的字母')
    }
    assert.deepEqual(seen, ['numbers', 'letters', 'plain', 'numbers', 'letters', 'plain'])
    // 示範：數字小路、字母迷宮第一次各一次；一般的照舊
    assert.ok(needsDemo([1], 10, 'numbers', []))
    assert.ok(!needsDemo([1], 10, 'numbers', ['numbers']))
    assert.ok(needsDemo([1], 3, 'letters', ['numbers']))
    assert.ok(!needsDemo([1, 9, 10], 11, 'plain', []), '第 11 級的星星：教過了')
    assert.deepEqual(normalizeMaze({ modes: ['numbers', 'x', 'numbers'] }).modes, ['numbers'])
    console.log('ok 16 三種輪流出（舊進度從數字小路開始、大小照現在的等級）、數字小路和字母迷宮第一次各示範一次')
  }

  // ── 家長區、台詞 ──
  {
    assert.equal(LOGIC_GAME_NAME['logic-puzzle'], '拼圖')
    assert.equal(LOGIC_GAME_NAME['logic-maze'], '迷宮')
    for (let lv = 1; lv <= PUZZLE_MAX; lv++) assert.ok(logicSkillLabel(puzzleSkill(lv as PuzzleLevel), 'logic'))
    for (let lv = 1; lv <= MAZE_MAX; lv++) assert.ok(logicSkillLabel(mazeSkill(lv as MazeLevel), 'logic'))
    const row = (ok: boolean, date: string, i: number) => ({ station: 'logic' as const, skill: 'puzzle:4', phase: 'quiz' as const, metrics: {}, firstTryCorrect: ok, date, ts: i })
    const sum = logicSummary(Array.from({ length: 8 }, (_, i) => row(true, ['2026-11-16', '2026-11-17', '2026-11-18'][i % 3], i)))
    assert.deepEqual(sum.map((x) => [x.skill, x.status]), [['puzzle:4', 'ok']])
    console.log('ok 9 家長區：遊戲名稱、技能名稱、會了沒')
  }
  {
    const keys = ['pz.intro', 'pz.ask', 'pz.look', 'pz.here', 'pz.praise', 'pz.again', 'mz.ask', 'mz.way', 'mz.again', 'mz.harder', 'mz.key.first', 'mz.key.got', 'mz.stars.first', 'mz.stars.got', 'lg.pick.intro', 'teach.watch.dodo', 'teach.turn.dodo', 'd.next.home']
    for (const p of PUZZLE_PICS) keys.push(picLineKey(p.id))
    for (const g of GOAL_IDS) keys.push(findKey(g), gotKey(g))
    // T-171：數字小路、字母迷宮（英文、豆豆說、≤ 6 個字）
    const t171 = ['mz.num.first', 'mz.abc.first', 'mz.harder.more']
    for (let n = 1; n <= NUM_TOP; n++) t171.push(numKey(n), numFindKey(n))
    for (const l of MAZE_LETTERS) t171.push(letterKey(l))
    for (const k of t171) {
      assert.ok(hasLine(k), `台詞：${k}`)
      assert.ok(line(k).text.split(/\s+/).length <= 6, `${k} ≤ 6 個字`)
      assert.ok(!/[\u4e00-\u9fff]/.test(line(k).text), `${k} 不念中文`)
    }
    assert.equal(line(numKey(3)).text, 'Three!')
    assert.equal(line(letterKey('C')).text, 'C.')
    keys.push(...t171)
    for (const k of keys) assert.ok(hasLine(k), `台詞：${k}`)
    console.log(`ok 10 台詞都有（${keys.length} 句）`)
  }
  {
    // T-159：每張圖拼完念的那一句都有音檔（public/audio 沒有的環境，例如 CI 沒產音檔，就跳過、照實印出來）
    if (existsSync('public/audio')) {
      const miss = PUZZLE_PICS.flatMap((p) => segments(line(picLineKey(p.id))).map((s) => clipName(line(picLineKey(p.id)), s))).filter((n) => !existsSync(`public/audio/${n}.mp3`))
      assert.deepEqual(miss, [], `拼圖的台詞缺音檔：${miss.join('、')}`)
      console.log(`ok 11 拼圖 ${PUZZLE_PICS.length} 張圖的台詞都有音檔`)
    } else console.log('ok 11 （跳過）沒有 public/audio，不檢查拼圖音檔')
  }

  {
    // 家長平板錄影：走完迷宮點「難一點」沒反應、回首頁被切掉。三顆（難一點、再一個、回首頁）在作答區裡由上往下排好：
    // 不重疊（再一個的黃光也算）、不超出作答區（作答區已經扣掉最下面 2 cm），每一顆都 ≥ 2 公分（約 76px）
    // 作答區的高：平板 1200×786 約 558；瀏覽器有網址列、畫面矮一點的到 372（整個畫面 600 高）
    for (const h of [372, 420, 480, 520, 558, 640, 732]) {
      const d = doneStack(h)
      const againTop = d.colTop
      const homeTop = againTop + d.again + d.gap
      assert.ok(d.harderTop >= 0, `h=${h} 難一點的上緣在作答區裡`)
      // 難一點被說到時外面亮 12px（maze.css 的 .mz-harder.is-said）
      assert.ok(d.harderTop + d.harder + 12 <= againTop - DONE_RING, `h=${h} 難一點和再一個（含黃光）不重疊`)
      assert.ok(againTop + d.again + DONE_RING <= homeTop, `h=${h} 再一個（含黃光）和回首頁不重疊`)
      assert.ok(homeTop + d.home <= h, `h=${h} 回首頁不超出作答區（${homeTop + d.home}）`)
      for (const v of [d.harder, d.again, d.home]) assert.ok(v >= 76, `h=${h} 每一顆 ≥ 2 公分`)
    }
    console.log('ok 12 走完的三顆（難一點、再一個、回首頁）由上往下、不重疊、不出界')
  }

  // ── 迷宮的外形（T-180，家長 2026-12-15：迷宮不一定要是方形）──
  {
    // 每種外形、每一級（有出的）各 200 個：真的是那個外形、走得到、起點終點在形狀裡而且離得夠遠、形狀外面沒有路、格子不比方形小、難度照這一級
    const N = 200
    const stat = () => ({ len: 0, choices: 0, turns: 0, tour: 0 })
    const add = (s: ReturnType<typeof stat>, m: ReturnType<typeof makeMaze>) => {
      s.len += m.path.length / N
      s.choices += choicesOf(m.links, m.path) / N
      s.turns += turnsOf(m.cols, m.rows, m.path) / N
      s.tour += m.tour / N
    }
    const square: Record<number, ReturnType<typeof stat>> = {}
    for (let lv = 1; lv <= MAZE_MAX; lv++) {
      const rnd = seeded(7000 + lv)
      square[lv] = stat()
      for (let k = 0; k < N; k++) add(square[lv], makeMaze(lv as MazeLevel, {}, rnd, { shape: 'square' }))
    }
    // 第 10～12 級（孩子常玩最高級）每一級至少 6 種外形（方形也算）：方形、魚、房子、恐龍、車子、雲
    for (const lv of [10, 11, 12] as MazeLevel[]) {
      const n = SHAPE_ORDER.filter((s) => SHAPE_LEVELS[s].includes(lv)).length
      assert.ok(n >= 6, `第 ${lv} 級只有 ${n} 種外形`)
    }
    const lines: string[] = []
    let total = 0
    for (const shape of SHAPE_ORDER.filter((s) => s !== 'square')) {
      // 每種外形至少出現在 2 級（PM 2026-12-15 同意：圓、愛心在第 10～12 級格子不夠，排不到方形的難度，只在低等級出；原本是至少 5 級、最高級也會出）
      assert.ok(SHAPE_LEVELS[shape].length >= 2, `${shape} 至少在 2 級出現`)
      for (const lv of SHAPE_LEVELS[shape]) {
        const L = MAZE_LEVELS[lv]
        const g = shapeGrid(lv, shape)
        const mask = maskOf(shape, g.cols, g.rows)
        // 格子不比同一級的方形小（平板 1200×786 的作答區），也 ≥ 70px
        assert.ok(tabletCell(g.cols, g.rows) >= tabletCell(L.cols, L.rows) - 1e-9, `${shape} 第 ${lv} 級一格 ${tabletCell(g.cols, g.rows)} < 方形 ${tabletCell(L.cols, L.rows)}`)
        assert.ok(tabletCell(g.cols, g.rows) >= 70, `${shape} 第 ${lv} 級一格 ≥ 70px`)
        assert.equal(g.rows, L.rows, '列數照這一級')
        // 外框（往外推 OUTLINE、加上邊）整個在迷宮的框裡（不會超出去碰到別的東西）
        const P = padOf(g.rows)
        const sh = placeShape(shape, g.cols, g.rows)
        for (const p of sh.parts) {
          const [x0, y0, x1, y1] =
            p.k === 'circle' ? [p.cx - p.r, p.cy - p.r, p.cx + p.r, p.cy + p.r] : p.k === 'ellipse' ? [p.cx - p.rx, p.cy - p.ry, p.cx + p.rx, p.cy + p.ry] : [Math.min(...p.pts.map((q) => q[0])), Math.min(...p.pts.map((q) => q[1])), Math.max(...p.pts.map((q) => q[0])), Math.max(...p.pts.map((q) => q[1]))]
          const m = OUTLINE + EDGE - 1e-9
          assert.ok(x0 - m >= -P && y0 - m >= -P && x1 + m <= g.cols + P && y1 + m <= g.rows + P, `${shape} 第 ${lv} 級的外框超出迷宮的框`)
        }
        // 形狀裡的格子：中心都在形狀裡；可以開路的方向，兩格中間也在形狀裡
        for (const c of mask.cells) {
          assert.ok(insideShape(sh, (c % g.cols) + 0.5, Math.floor(c / g.cols) + 0.5), `${shape} 第 ${c} 格的中心不在形狀裡`)
          for (let d = 0; d < 4; d++) if (mask.open[c] & (1 << d)) assert.ok(mask.inside[step(g.cols, g.rows, c, d)], '開路的方向通到形狀裡的格子')
        }
        const rnd = seeded(9000 + lv * 17 + shape.length)
        const st = stat()
        let sigs: string[] = []
        for (let k = 0; k < N; k++) {
          const m = makeMaze(lv, { sigs }, rnd, { shape })
          total++
          assert.equal(m.shape, shape, `${shape} 第 ${lv} 級第 ${k} 個沒有排出來（換成了 ${m.shape}）`)
          assert.equal(m.cols, g.cols)
          assert.equal(m.rows, g.rows)
          assert.deepEqual(m.inside, mask.inside)
          const dist = distances(m, m.start)
          // 形狀裡每一格都走得到、形狀外面一條路都沒有；完美迷宮（任兩格剛好一條路）
          for (let c = 0; c < m.cols * m.rows; c++) {
            if (mask.inside[c]) assert.ok(dist[c] >= 0, `${shape} 形狀裡的第 ${c} 格走不到`)
            else assert.equal(m.links[c], 0, `${shape} 形狀外面的第 ${c} 格有路`)
            for (let d = 0; d < 4; d++) if (m.links[c] & (1 << d)) assert.ok(mask.open[c] & (1 << d), '路只開在形狀允許的方向')
          }
          const edges = m.links.reduce((a, b) => a + [1, 2, 4, 8].filter((x) => b & x).length, 0) / 2
          assert.equal(edges, mask.cells.length - 1, '完美迷宮')
          // 起點、終點：在形狀裡、不同格、路夠長、直線距離 ≥ 形狀裡最遠兩格的一半
          assert.ok(mask.inside[m.start] && mask.inside[m.goal] && m.start !== m.goal, '起點、終點在形狀裡')
          assert.ok(dist[m.goal] > 0, '終點走得到')
          assert.ok(Math.hypot((m.start % m.cols) - (m.goal % m.cols), Math.floor(m.start / m.cols) - Math.floor(m.goal / m.cols)) >= mask.span - 1e-9, '起點、終點離得夠遠')
          assert.deepEqual(m.path, shortest(m, m.start, m.goal))
          assert.ok(fitsLevel(lv, m), `${shape} 第 ${lv} 級：路長、岔路、轉彎照這一級`)
          // 鑰匙、星星：個數照這一級、在形狀裡、要繞進岔路才拿得到
          assert.equal(m.items.length, L.extra === 'key' ? 1 : L.extra === 'stars' ? (L.stars ?? STAR_COUNT) : 0)
          const { off } = offPath(m, m.path)
          for (const c of m.items) assert.ok(mask.inside[c] && off[c] >= ITEM_OFF, '東西在形狀裡、離路 ≥ 2 格')
          assert.equal(m.tour, m.items.length ? bestTour(m, m.start, m.items, m.goal).len : m.path.length - 1)
          assert.ok(!sigs.includes(m.sig), '不跟最近 5 個一樣')
          sigs = [...sigs, m.sig].slice(-RECENT_MAZES)
          add(st, m)
          // 一部分拿來走走看：只沿著通的路走、點形狀外面走不過去、照提示一定走到終點
          if (k % 25 === 0) {
            for (const a of mask.cells)
              for (let b = 0; b < m.cols * m.rows; b++) {
                const w = walkTo(m, a, b)
                let c = a
                for (const x of w) {
                  assert.ok(linked(m, c, x) && mask.inside[x], `${shape} ${a}→${b} 穿牆或走出形狀`)
                  c = x
                }
              }
            let at = m.start
            let got: number[] = []
            let steps = 0
            while (!(at === m.goal && readyFor(m, got)) && steps <= 4 * mask.cells.length) {
              at = nextStep(m, at, got)
              assert.ok(mask.inside[at], '提示只指形狀裡的格子')
              steps++
              if (m.items.includes(at) && !got.includes(at)) got = [...got, at]
            }
            assert.equal(steps, m.tour, '照提示走的步數 = 最短的')
          }
        }
        // 難度跟同一級的方形差不多（平均，標準跟 plan.ts 的 SHAPE_LEVELS 註解一樣）：路長 ≥ 85%、岔路數差 ≤ max(0.5, 25%)、轉彎數 80%～125%、
        // 收完東西再走到終點的總步數 ≥ 85%（沒有東西的級就是路長）；也不會比方形難很多（路長 ≤ 115%）
        const q = square[lv]
        assert.ok(st.len >= 0.85 * q.len && st.len <= 1.15 * q.len, `${shape} 第 ${lv} 級平均路長 ${st.len.toFixed(1)}，方形 ${q.len.toFixed(1)}`)
        assert.ok(Math.abs(st.choices - q.choices) <= Math.max(0.5, 0.25 * q.choices), `${shape} 第 ${lv} 級平均岔路 ${st.choices.toFixed(1)}，方形 ${q.choices.toFixed(1)}`)
        assert.ok(st.turns >= 0.8 * q.turns && st.turns <= 1.25 * q.turns, `${shape} 第 ${lv} 級平均轉彎 ${st.turns.toFixed(1)}，方形 ${q.turns.toFixed(1)}`)
        assert.ok(st.tour >= 0.85 * q.tour, `${shape} 第 ${lv} 級平均總步數 ${st.tour.toFixed(1)}，方形 ${q.tour.toFixed(1)}`)
        lines.push(`${shape}@${lv} ${g.cols}×${g.rows} ${mask.cells.length}格 路${(st.len / q.len).toFixed(2)} 岔${(st.choices - q.choices >= 0 ? '+' : '') + (st.choices - q.choices).toFixed(1)} 彎${(st.turns / q.turns).toFixed(2)} 步${(st.tour / q.tour).toFixed(2)}`)
      }
    }
    console.log(`#   ${lines.join('；')}`)
    console.log(`ok 17 外形（T-180）：7 種外形 × 有出的每一級各 ${N} 個（共 ${total} 個）都排得出、走得通、起點終點在形狀裡而且離得夠遠、形狀外面沒有路、外框不出界、平板上一格不比方形小、路長岔路轉彎總步數跟方形差不多`)
  }
  {
    // 輪流：一般的迷宮走完換下一個外形（方形也在裡面）；數字小路、字母迷宮不換、也不套外形；這一級放不下的外形換成下一個放得下的
    assert.equal(SHAPE_ORDER[0], 'square')
    assert.equal(new Set(SHAPE_ORDER).size, SHAPE_ORDER.length)
    assert.ok(SHAPE_ORDER.length - 1 >= 5 && SHAPE_ORDER.length - 1 <= 8, '外形 5～8 種（不算方形）')
    assert.equal(normalizeMaze(null).shape, undefined, '新的：從方形開始')
    assert.equal(normalizeMaze({ shape: 'fish' }).shape, 'fish')
    assert.equal(normalizeMaze({ shape: 'bogus' }).shape, undefined)
    const d = '2026-12-15'
    let s = normalizeMaze({ level: 12, mode: 'plain' })
    const seen: string[] = []
    // 第 12 級有出的外形（PM 2026-12-15 同意：原本是 8 種全部，圓、愛心在第 12 級不出）
    const top = SHAPE_ORDER.filter((sh) => shapeFits(MAZE_MAX, sh))
    assert.ok(top.length >= 6, `第 12 級只有 ${top.length} 種外形`)
    for (let i = 0; i <= top.length; i++) {
      const m = makeMaze(s.level as MazeLevel, { sigs: s.sigs }, seeded(300 + i), { mode: 'plain', shape: s.shape })
      seen.push(m.shape)
      s = afterMaze({ ...s, mode: 'plain' }, m, { date: d, ok: true, counted: false })
    }
    assert.deepEqual(seen, [...top, top[0]], '最高級：有出的外形照順序輪一圈，再回到方形')
    // 數字小路、字母迷宮：不套外形、走完不換外形
    const num = makeMaze(12, {}, seeded(1), { mode: 'numbers', shape: 'heart' })
    assert.equal(num.shape, 'square')
    assert.equal(num.inside, undefined)
    assert.equal(afterMaze({ ...s, shape: 'heart' }, num, { date: d, ok: true, counted: false }).shape, 'heart')
    // 這一級放不下：換成輪替裡下一個放得下的（第 7 級沒有愛心、恐龍、圓）
    assert.ok(!shapeFits(7, 'heart'))
    assert.equal(shapeFor(7, 'heart'), 'fish')
    assert.equal(shapeFor(7, 'circle'), 'car')
    assert.equal(makeMaze(7, {}, seeded(2), { shape: 'circle' }).shape, 'car')
    for (let lv = 1; lv <= MAZE_MAX; lv++) for (const sh of SHAPE_ORDER) assert.ok(shapeFits(lv as MazeLevel, shapeFor(lv as MazeLevel, sh)))
    assert.equal(nextShape(SHAPE_ORDER[SHAPE_ORDER.length - 1]), 'square')
    // 版面：boardLayout 跟以前 Maze.tsx 的算法一樣（平板 1200×558 的作答區：10×7 一格約 74px）
    assert.ok(Math.abs(boardLayout(TABLET_PLAY.w, TABLET_PLAY.h, 10, 7).cs - 538 / 7.24) < 1e-6)
    console.log('ok 18 外形輪流（方形也在裡面、最高級有出的 6 種照順序輪一圈）、數字小路和字母迷宮不套外形、放不下的換下一個、舊進度從方形開始')
  }

  // T-207：字母迷宮的「今天的字母」是英文課記的 L（學校的字母輪流），不是順序裡的那一個；舊進度沒有 L 照順序
  {
    assert.equal(savedL({ idx: 0, seq: 'ABCD', L: 'C' }), 'C')
    assert.equal(savedL({ idx: 1, seq: 'ABCD' }), 'B')
    console.log('ok 19 字母迷宮用今天上的字母')
  }

  console.log('ALL PASS')
}

main()
