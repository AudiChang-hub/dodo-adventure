// 英文課「做出來」的字母迷宮（T-174 A3，設計稿第三節）：小迷宮（3×3～5×4）裡撿起每一個今天的字母。純函式，畫面在 ./LetterMaze.tsx。
// 迷宮用遊戲角迷宮的挖洞（games/maze/plan.ts 的 carve，只拿來用、不改遊戲角），任兩格之間剛好一條路。
// - 要撿的字母（今天的字母）2～3 個，放在任何一格；別的字母（干擾）2～3 個，只放在「不用經過」的格子：
//   從起點到每一個要撿的字母的路都不會踩到它，踩到一定是自己走過去的（繞路不算錯，踩到別的字母才算撿錯）。
// - 點任何一格：恐龍照最短的路走過去（三歲不用規劃轉彎；他喜歡迷宮，課裡用小的、1 分鐘內）。
// - 走到要撿的字母：撿起來；走到別的字母：晃一下、不撿，記一次錯（同一個別的字母只記一次）。
// - 「第一次就對」＝ 沒撿錯、撿完了。大小：撿得乾淨就大一級，撿錯過就小一級（kv lesson.english 的 mz，跨天留著）。
import { carve, distances, shortest } from '../../games/maze/plan'
import { shuf } from './today-plan'

type Rnd = () => number

/** 迷宮的大小：0 是 3×3，3 是 5×4（設計稿：小尺寸 3×3～5×4） */
export const MAZE_SIZES: readonly (readonly [number, number])[] = [
  [3, 3],
  [4, 3],
  [4, 4],
  [5, 4],
]
export const MAZE_TOP = MAZE_SIZES.length - 1
/** 每一級撿幾個今天的字母、放幾個別的字母 */
export const MAZE_TARGETS = [2, 2, 3, 3]
export const MAZE_OTHERS = [2, 2, 2, 3]

export interface LetterMaze {
  cols: number
  rows: number
  /** 每一格往哪幾個方向是通的（位元：1 上、2 右、4 下、8 左；跟遊戲角迷宮一樣） */
  links: number[]
  start: number
  /** 要撿的字母（大寫） */
  target: string
  /** 每一格上的字母（要撿的和別的） */
  cells: { cell: number; L: string }[]
}

export const clampLevel = (lv: number | undefined) => Math.min(MAZE_TOP, Math.max(0, Math.floor(Number.isFinite(lv) ? (lv as number) : 0)))

/** 從起點到每一個要撿的字母要經過的格子（樹上連起來的那一塊，含起點和要撿的） */
export function neededCells(m: Pick<LetterMaze, 'cols' | 'rows' | 'links' | 'start'>, goals: readonly number[]): Set<number> {
  const out = new Set<number>([m.start])
  for (const g of goals) for (const c of shortest(m, m.start, g)) out.add(c)
  return out
}

/**
 * 出一個字母迷宮（純函式）。others 是可以當干擾的字母（教過的、不像今天的字母），一格一個、輪流用。
 * 起點在左上角或左下角；要撿的放在離起點至少 1 格的地方；干擾只放在不用經過的格子。放不下就重挖（最多 200 次），
 * 真的放不下才少放一個干擾（至少 1 個）。
 */
export function letterMaze(target: string, others: readonly string[], level: number, rnd: Rnd = Math.random): LetterMaze {
  const lv = clampLevel(level)
  const [cols, rows] = MAZE_SIZES[lv]
  const nT = MAZE_TARGETS[lv]
  const pool = [...others]
  const top = pool.length ? MAZE_OTHERS[lv] : 0
  const low = pool.length ? 1 : 0
  for (let want = top; want >= low; want--) {
    for (let tries = 0; tries < 200; tries++) {
      const links = carve(cols, rows, rnd)
      const start = rnd() < 0.5 ? 0 : (rows - 1) * cols
      const m = { cols, rows, links, start }
      const dist = distances(m, start)
      const free = shuf(
        Array.from({ length: cols * rows }, (_, c) => c).filter((c) => c !== start && dist[c] >= 1),
        rnd,
      )
      const goals = free.slice(0, nT)
      if (goals.length < nT) continue
      const need = neededCells(m, goals)
      const spare = free.filter((c) => !need.has(c))
      if (spare.length < want) continue
      const bad = spare.slice(0, want)
      const letters = shuf(pool, rnd)
      return {
        cols,
        rows,
        links,
        start,
        target,
        cells: [...goals.map((cell) => ({ cell, L: target })), ...bad.map((cell, i) => ({ cell, L: letters[i % letters.length] }))],
      }
    }
  }
  // 理論上到不了：只放要撿的
  const links = carve(cols, rows, rnd)
  const goals = Array.from({ length: cols * rows }, (_, c) => c).filter((c) => c !== 0).slice(0, nT)
  return { cols, rows, links, start: 0, target, cells: goals.map((cell) => ({ cell, L: target })) }
}

/** 撿到哪裡了 */
export interface MazeRun {
  /** 撿起來的格子 */
  got: number[]
  /** 踩過的別的字母（同一格只記一次） */
  wrong: number[]
}

export type StepResult = { kind: 'got'; cell: number; done: boolean } | { kind: 'wrong'; cell: number; again: boolean } | { kind: 'none' }

/** 恐龍走到這一格（純函式）：撿起要撿的、別的字母晃一下（同一格第二次不再記錯） */
export function stepOn(m: LetterMaze, run: MazeRun, cell: number): { run: MazeRun; r: StepResult } {
  const here = m.cells.find((c) => c.cell === cell)
  if (!here) return { run, r: { kind: 'none' } }
  if (here.L === m.target) {
    if (run.got.includes(cell)) return { run, r: { kind: 'none' } }
    const got = [...run.got, cell]
    return { run: { ...run, got }, r: { kind: 'got', cell, done: got.length >= targetsOf(m).length } }
  }
  const again = run.wrong.includes(cell)
  return { run: again ? run : { ...run, wrong: [...run.wrong, cell] }, r: { kind: 'wrong', cell, again } }
}

export const targetsOf = (m: LetterMaze) => m.cells.filter((c) => c.L === m.target).map((c) => c.cell)

/** 第一次就對：撿完了、沒踩過別的字母 */
export const cleanRun = (m: LetterMaze, run: MazeRun) => run.wrong.length === 0 && targetsOf(m).every((c) => run.got.includes(c))

/** 下一次的大小：乾淨撿完大一級，撿錯過小一級，手帶過的不動 */
export const nextLevel = (lv: number, clean: boolean, led: boolean) => clampLevel(led ? lv : clean ? lv + 1 : lv - 1)

/** 作答紀錄的選項：每一格上的字母（cell:L） */
export const mazeOptions = (m: LetterMaze) => m.cells.map((c) => `${c.cell}:${c.L}`)

/** 從 at 走到 to 的每一步（不含 at）；最短的路 */
export const route = (m: Pick<LetterMaze, 'cols' | 'rows' | 'links'>, at: number, to: number) => shortest(m, at, to).slice(1)

/** 還沒撿的、離 at 最近的那一個（發呆時手指它） */
export function nearestLeft(m: LetterMaze, run: MazeRun, at: number): number | null {
  const d = distances(m, at)
  const left = targetsOf(m).filter((c) => !run.got.includes(c))
  if (!left.length) return null
  return left.sort((a, b) => d[a] - d[b])[0]
}
