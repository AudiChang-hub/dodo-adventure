// 找一樣的字的三種玩法（T-174 A3，設計稿第四節、2-4、2-5）：① 字卡（./Glyph.tsx，原本的）② 翻翻牌找一樣的字（./ZhFlip.tsx）
// ③ 找一樣的字迷宮（./ZhMaze.tsx），每天輪流（lib/variety.ts，同一天再進來沿用）；外加每堂一題星星挑戰題（字卡出、有一點像的字）。
// 全部不出聲（中文課 App 不念中文、不用合成語音）：開始時只有一聲輕的音效，大人看陪玩小字帶。
// 這裡只有純函式（出牌、出迷宮、判斷、作答紀錄長什麼樣子），scripts/test-zh-a3.ts 直接測。
//
// 升降級照舊只看字卡（./match.ts 的 afterGlyph，由 Lesson.tsx 只在字卡答完時叫 saveGlyph）；
// 4 歲的門（./stage4.ts）判斷「第 3 級找字熟練」也只看字卡的作答（gateAttempts）。翻翻牌、迷宮只當新熟練（lib/concept.ts）的另一種玩法。
import type { Attempt } from '../../lib/db'
import type { AttemptInput } from '../../lib/record'
import type { ZhText } from './data'
import { parseBook } from './book'
import { FAR, GLYPH_GAME, NEAR_MAX, charOf, glyphPool, glyphQuestion, glyphSim, glyphWord, hasGlyph, type GlyphQuestion } from './match'

/** 找一樣的字的玩法 */
export type ZhPlay = 'card' | 'flip' | 'maze'
export const ZH_PLAYS: readonly ZhPlay[] = ['card', 'flip', 'maze']
/** lib/variety.ts 的課名（測試、截圖可以用 localStorage 的 dodo:variety:zh.glyph 指定一種） */
export const PLAY_VARIETY = 'zh.glyph'

/** 作答紀錄的遊戲 id（技能都跟字卡一樣是 zhglyph:<字>；星星挑戰題是 stretch:zhglyph:<字>） */
export const FLIP_GAME = 'zh-flip'
export const MAZE_GAME = 'zh-maze'
export const STAR_GAME = 'zh-star'

/** 翻翻牌：chars 是牌面的字（第一個是這一題要找的字），cards 是排好的牌（每個字兩張） */
export interface FlipBoard {
  kind: 'flip'
  chars: string[]
  cards: string[]
}
/**
 * 迷宮：cols × rows 格，cells 是每一格的字（由左到右、由上到下）；path 是起點（左上）到終點（右下）的那條路，
 * 路上每一格都是要找的字，其他格都是不一樣的字。chars：迷宮裡出現的字（第一個是要找的字）。
 */
export interface MazeBoard {
  kind: 'maze'
  cols: number
  rows: number
  cells: string[]
  path: number[]
  chars: string[]
}
export type PlayBoard = FlipBoard | MazeBoard

type Rnd = () => number

const shuffleBy = <T,>(a: readonly T[], rnd: Rnd): T[] => {
  const o = [...a]
  for (let i = o.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rnd() * (i + 1)))
    ;[o[i], o[j]] = [o[j], o[i]]
  }
  return o
}

// ── 翻翻牌 ──────────────────────────────────────────────────

/**
 * 翻翻牌的牌：牌面的字就是這一題找一樣的字的選項（答案＋干擾字，照現在的級數挑：只用當篇課文的字、字形有資料）。
 * 第 1 級 2 個字（2 對、4 張），第 2、3 級 3 個字（3 對、6 張）；第 3 級有一對是「有一點像」的字。
 */
export function flipBoard(q: GlyphQuestion, rnd: Rnd = Math.random): FlipBoard {
  const chars = [...q.options]
  return { kind: 'flip', chars, cards: shuffleBy([...chars, ...chars], rnd) }
}

/**
 * 「記得」的失誤可以有幾次還算第一次就對：跟遊戲角翻翻牌（games/memory/plan.ts 的 okSlips）同一個算法——對數的一半、至少 1。
 * 課裡只有 2～3 對，所以就是 1 次（設計稿第四節：明明翻過還翻錯不超過 1 次）。
 */
export const flipOkSlips = (pairs: number) => Math.max(1, Math.floor(pairs / 2))
/** 翻翻牌這一局算不算第一次就對：記得的失誤不超過 flipOkSlips、沒有手指著另一半帶他翻（shown） */
export const flipFirst = (pairs: number, slips: number, shown: boolean) => slips <= flipOkSlips(pairs) && !shown

/** 翻翻牌的作答紀錄。示範過、手帶過（發呆時手指著牌、同一對錯 3 次手指著另一半）記成一起練（guided） */
export function flipAttempt(o: {
  t: Pick<ZhText, 'day'>
  q: GlyphQuestion
  board: FlipBoard
  slips: number
  flips: number
  turns: number
  taps: { pick: string; ms: number }[]
  ms: number
  demo: boolean
  led: boolean
  shown: boolean
  hinted: boolean
}): AttemptInput {
  const pairs = o.board.chars.length
  const guided = o.demo || o.led || o.shown
  return {
    station: 'mandarin',
    game: FLIP_GAME,
    itemId: `${o.t.day}:${o.q.char}`,
    skill: `zhglyph:${o.q.char}`,
    level: o.q.level,
    phase: guided ? 'guided' : 'quiz',
    options: [...o.board.chars],
    answer: o.q.char,
    taps: o.taps,
    firstTryCorrect: flipFirst(pairs, o.slips, o.shown),
    attempts: o.turns,
    responseMs: o.ms,
    hintUsed: o.hinted || o.led || o.shown,
    metrics: { cards: o.board.cards.length, flips: o.flips, turns: o.turns, slips: o.slips, ...(o.demo ? { demo: 1 } : {}), ...(o.led ? { led: 1 } : {}), ...(o.shown ? { shown: 1 } : {}) },
  }
}

// ── 迷宮 ────────────────────────────────────────────────────

/** 迷宮幾格：第 1 級 3×3、第 2 級 4×3、第 3 級以上 4×4（課裡用小迷宮，1 分鐘內走完，設計稿第六節） */
export const mazeSize = (level: number) => (level <= 1 ? { cols: 3, rows: 3 } : level === 2 ? { cols: 4, rows: 3 } : { cols: 4, rows: 4 })

/** 上下左右相鄰的格 */
export function neighbors(i: number, cols: number, rows: number): number[] {
  const x = i % cols
  const y = Math.floor(i / cols)
  const out: number[] = []
  if (y > 0) out.push(i - cols)
  if (x < cols - 1) out.push(i + 1)
  if (y < rows - 1) out.push(i + cols)
  if (x > 0) out.push(i - 1)
  return out
}

/**
 * 起點（左上）到終點（右下）的一條路：亂走（每次換順序），最多 maxLen 格；
 * 路上的格子除了前一格、後一格，不碰到路上別的格（只有一條路，不會有捷徑，提示一定指得出下一格）。
 */
function pathOf(cols: number, rows: number, rnd: Rnd): number[] {
  const goal = cols * rows - 1
  const maxLen = cols + rows + 1
  const path = [0]
  const go = (): boolean => {
    const cur = path[path.length - 1]
    if (cur === goal) return true
    if (path.length >= maxLen) return false
    for (const n of shuffleBy(neighbors(cur, cols, rows), rnd)) {
      if (path.includes(n)) continue
      if (neighbors(n, cols, rows).some((m) => m !== cur && path.includes(m))) continue
      path.push(n)
      if (go()) return true
      path.pop()
    }
    return false
  }
  go()
  return path
}

/**
 * 找一樣的字迷宮：路上每一格都是要找的字（q.char），其他格是這一題的干擾字（照現在的級數挑的，每個至少出現一次）。
 * 迷宮裡出現的字＝這一題的選項（第 1 級 2 個、第 2、3 級 3 個）。
 */
export function mazeBoard(q: GlyphQuestion, rnd: Rnd = Math.random): MazeBoard {
  const { cols, rows } = mazeSize(q.level)
  const path = pathOf(cols, rows, rnd)
  const ds = q.options.slice(1)
  const free = shuffleBy(
    [...Array(cols * rows).keys()].filter((i) => !path.includes(i)),
    rnd,
  )
  const cells = Array<string>(cols * rows).fill(q.char)
  free.forEach((i, k) => (cells[i] = ds[k % ds.length]))
  return { kind: 'maze', cols, rows, cells, path, chars: [q.char, ...ds.filter((d) => cells.includes(d))] }
}

/** 點了一格：go 走過去、goal 走到終點、wrong 旁邊不一樣的字（晃一下、不能走）、far 不在旁邊、been 走過的（不理它） */
export type MazeTap = 'go' | 'goal' | 'wrong' | 'far' | 'been'
export function mazeTap(b: MazeBoard, at: number, been: readonly number[], cell: number): MazeTap {
  if (cell === at || been.includes(cell)) return 'been'
  if (!neighbors(at, b.cols, b.rows).includes(cell)) return 'far'
  if (b.cells[cell] !== b.cells[b.path[0]]) return 'wrong'
  return cell === b.path[b.path.length - 1] ? 'goal' : 'go'
}
/** 下一格（提示用）：路上 at 的下一格 */
export const mazeNext = (b: MazeBoard, at: number) => b.path[b.path.indexOf(at) + 1] ?? null

/** 迷宮點錯幾次還算第一次就對（一局要走好幾步，跟翻翻牌一樣容許失手 1 次） */
export const MAZE_OK_WRONGS = 1
export const mazeFirst = (wrongs: number, shown: boolean) => wrongs <= MAZE_OK_WRONGS && !shown

/** 迷宮的作答紀錄。wrongs：點了旁邊不一樣的字幾次（不在旁邊的亂點不算）；示範過、手指過下一格記成一起練 */
export function mazeAttempt(o: {
  t: Pick<ZhText, 'day'>
  q: GlyphQuestion
  board: MazeBoard
  wrongs: number
  taps: { pick: string; ms: number }[]
  ms: number
  demo: boolean
  led: boolean
  shown: boolean
}): AttemptInput {
  const guided = o.demo || o.led || o.shown
  return {
    station: 'mandarin',
    game: MAZE_GAME,
    itemId: `${o.t.day}:${o.q.char}`,
    skill: `zhglyph:${o.q.char}`,
    level: o.q.level,
    phase: guided ? 'guided' : 'quiz',
    options: [...o.board.chars],
    answer: o.q.char,
    taps: o.taps,
    firstTryCorrect: mazeFirst(o.wrongs, o.shown),
    attempts: o.taps.length,
    responseMs: o.ms,
    hintUsed: o.led || o.shown,
    metrics: { cells: o.board.cells.length, steps: o.board.path.length - 1, wrong: o.wrongs, ...(o.demo ? { demo: 1 } : {}), ...(o.led ? { led: 1 } : {}), ...(o.shown ? { shown: 1 } : {}) },
  }
}

// ── 星星挑戰題（設計稿 2-5）──────────────────────────────────

/**
 * 星星挑戰題：比他現在的程度難一點、還在 3 歲範圍裡——「有一點像的字」（找字第 3 級的干擾字）。
 * - 還在第 1、2 級：出一題第 3 級（一個有一點像、一個差很多）；
 * - 已經第 3 級以上：兩個干擾字都有一點像（FAR～NEAR_MAX，課文裡最像的兩個；只差一點點的字不放）。
 * 湊不出來（這一篇沒有有一點像的字）：null，這一堂沒有星星題。記錄的 level 是 3。
 */
export function starQuestion(t: ZhText, run: number, level: number, rnd: Rnd = Math.random): GlyphQuestion | null {
  const word = glyphWord(t, run)
  if (!word) return null
  const char = charOf(word)
  const near = glyphPool(t, word)
    .map((c) => ({ c, s: glyphSim(char, c)! }))
    .filter((x) => x.s >= FAR && x.s <= NEAR_MAX)
    .sort((a, b) => b.s - a.s || (a.c < b.c ? -1 : 1))
  if (!near.length) return null
  if (level >= 3) return near.length >= 2 ? { char, word, options: [char, near[0].c, near[1].c], level: 3 } : null
  return glyphQuestion(t, run, 3, rnd)
}

/** 星星挑戰題的作答紀錄：字卡（./Glyph.tsx）原本那一筆換成 zh-star、技能前面加 stretch:、metrics.stretch（不算熟練、不算升級） */
export function starAttempt(a: AttemptInput): AttemptInput {
  return { ...a, game: STAR_GAME, skill: `stretch:${a.skill}`, metrics: { ...a.metrics, stretch: 1 } }
}

// ── 課本的字、升級 ───────────────────────────────────────────

/** 家長填的課本的字裡，有字形資料、能拿來出題的（沒有的略過，不重跑 build-zh-glyphs） */
export const bookUsable = (raw: string | readonly string[] | null | undefined) => parseBook(raw).filter(hasGlyph)

/** 這一步答完要不要叫 saveGlyph（升降級）：只有字卡（沒有換成翻翻牌、迷宮的找一樣的字）。星星挑戰題不是 glyph 步，也不算 */
export const glyphSaves = (s: { k: string; play?: PlayBoard }) => s.k === 'glyph' && !s.play

/**
 * 4 歲的門（./stage4.ts，./progress.ts 的 stage4Today、stage4Gates）讀的作答：找一樣的字只算字卡（zh-glyph）。
 * 翻翻牌、迷宮的 zhglyph: 作答不算進門檻（「第 3 級找字熟練」是字卡的升級規則，T-174 A3 不改）。
 */
export const gateAttempts = <A extends Pick<Attempt, 'skill' | 'game'>>(xs: readonly A[]): A[] => xs.filter((a) => !a.skill.startsWith('zhglyph:') || a.game === GLYPH_GAME)
