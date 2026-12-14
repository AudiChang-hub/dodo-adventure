// 自由蓋蓋好以後一起數有幾塊（T-172，家長 2026-12-14：他喜歡自己亂蓋；蓋完一起用英文數 one, two, three…）。
// 不考、不算錯：點哪一塊都對，點到的那一塊就是下一個數；發呆就由手點下一塊。
// 數到哪裡跟著數學課（lessons/math/plan.ts 的 countTop：教過的數字，1～5 還沒熟練最多到 5）；積木比較多就數到那裡，
// 再說「好多積木！」（不數超過他學過的數字）。數得完的最後說「Five blocks!」：最後數到的數就是有幾個（指引 MA-2）。
// 只有純函式，scripts/test-blocks.ts 直接測；畫面在 ./Free.tsx。
import type { Brick } from './bricks'

/** 點數的上限（數學課最多教到 10） */
export const COUNT_MAX = 10
/** 發呆多久手就點下一塊（第一塊等久一點：先聽「Let's count!」、看懂要點積木） */
export const COUNT_WAIT_FIRST_MS = 4000
export const COUNT_WAIT_MS = 2500
/** 連點：兩下太近（這一個數還沒念出來）就不收，免得一次跳好幾個數 */
export const COUNT_GAP_MS = 450

/** 手點的順序：下面一層先、同一層由左到右（跟大人指著數的習慣一樣，不跳來跳去） */
export function countOrder(bricks: readonly Pick<Brick, 'x' | 'z'>[]): number[] {
  return bricks
    .map((b, i) => ({ b, i }))
    .sort((p, q) => p.b.z - q.b.z || p.b.x - q.b.x)
    .map((p) => p.i)
}

/** 要數幾塊：最多數到 top（數學課的範圍）；all：全部都數得到（最後說「N blocks!」），不然說「So many blocks!」 */
export function countPlan(total: number, top: number): { upTo: number; all: boolean } {
  const cap = Math.max(1, Math.min(COUNT_MAX, top))
  return { upTo: Math.min(total, cap), all: total <= cap }
}

/** 下一塊（還沒數過的、照 countOrder） */
export function nextUncounted(order: readonly number[], counted: ReadonlySet<number>): number | null {
  return order.find((i) => !counted.has(i)) ?? null
}
