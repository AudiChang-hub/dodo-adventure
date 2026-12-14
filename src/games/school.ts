// 遊戲角帶進學校在教的（T-171，家長 2026-12-14）：數字、字母。
// 數字跟著數學課走：迷宮的數字小路、翻翻牌的數字牌、恐龍賽跑棋的骰子。字母用學校教到的 A～H：迷宮的字母、翻翻牌的大小寫。
// 只讀數學課的進度（kv lesson:math，跟 lessons/math/plan.ts 同一個 key），不改數學課。
// 數學課 1～5 熟練了才開 6、一天一個新數字（T-172 改的是熟練的條件，這裡只讀 next）：教過的最大數字是 next − 1。
import { getKV } from '../lib/db'

/** 至少到 5（3 歲的範圍）；數學課教到 6 以上，這裡跟著開，最多 10 */
export const NUM_MIN = 5
export const NUM_TOP = 10
export const MATH_KEY = 'lesson:math'

/** 學校教到的字母（2026-12-14 教到 H）。之後學校教得更多，改這裡就好 */
export const SCHOOL_LETTERS = 'ABCDEFGH'

const clampNum = (n: number) => Math.min(NUM_TOP, Math.max(NUM_MIN, Math.floor(n)))

/** 數字到幾：數學課教過的最大數字（next − 1），夾在 5～10；還沒有進度、壞資料：5 */
export function numMaxOf(math: { next?: unknown } | null | undefined): number {
  const next = typeof math?.next === 'number' && Number.isFinite(math.next) ? math.next : 1
  return clampNum(next - 1)
}

export async function loadNumMax(): Promise<number> {
  try {
    return numMaxOf(await getKV<{ next?: number } | null>(MATH_KEY, null))
  } catch {
    return NUM_MIN
  }
}
