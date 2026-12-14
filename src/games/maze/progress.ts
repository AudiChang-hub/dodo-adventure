// 迷宮的進度（T-156）：kv `maze.progress = { level, recent[], taught[], sigs[], theme, goal }`。
// 跟邏輯遊戲的 logic.progress 分開存（那邊的 normalize 只認得 sort、pattern）。
// 只存在這台裝置；家長區重置學習進度會清掉（不在 lib/reset.ts 的 KEEP_KV）。
import { getKV, setKV, today } from '../../lib/db'
import { loadProgress as loadEnglish } from '../../lessons/english/plan'
import { ORDER } from '../../lessons/english/data'
import { normalizeMaze, numMaxOf, type MazeState } from './plan'

export const MAZE_KEY = 'maze.progress'

export async function loadMaze(): Promise<MazeState> {
  return normalizeMaze(await getKV<unknown>(MAZE_KEY, null))
}

export function saveMaze(p: MazeState) {
  return setKV(MAZE_KEY, p)
}

/**
 * 數字小路、字母迷宮要看的課程進度（T-171，只讀、不改課程）：
 * - 數學課教到哪裡（kv lesson:math，跟 lessons/math/plan.ts 同一個 key）→ 數字小路到幾（numMaxOf）；
 * - 英文課今天上的字母（kv lesson.english 是今天的才算）→ 字母迷宮一定放它（不在 A～H 就不管）。
 */
export const MATH_KEY = 'lesson:math'
export async function loadMazeLinks(): Promise<{ numMax: number; letter?: string }> {
  const [math, en] = await Promise.all([getKV<{ next?: number } | null>(MATH_KEY, null).catch(() => null), loadEnglish().catch(() => null)])
  const letter = en && en.date === today() ? (en.seq ?? ORDER)[en.idx] : undefined
  return { numMax: numMaxOf(math), ...(letter ? { letter: letter.toUpperCase() } : {}) }
}
