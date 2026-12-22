import type { ConceptState, ConceptView } from '../../lib/concept'
import type { Stamps } from '../../lib/friend-dex'
import { stampOf } from '../../lib/friend-dex'

/** 家長區「朋友圖鑑」的一列：一位朋友帶了哪些字母、數字，各自熟練了沒 */
export interface FriendRow {
  key: string
  /** 認識的日子（YYYY-MM-DD）；圖鑑紀錄找不到是空字串 */
  date: string
  letters: { L: string; state: ConceptState }[]
  /** 數字：數量（有幾個）和數字的樣子分開看 */
  nums: { n: number; qty: ConceptState; num: ConceptState }[]
  /** 朋友卡的小遊戲玩過幾種 */
  games: number
  /** 舊朋友出來問過幾次複習 */
  asks: number
}

/**
 * 朋友圖鑑頁的資料（T-203 A4）：有印章紀錄的朋友，加上今天剛孵、還沒蓋章的那一位。
 * played：這一版以前就有、沒有印章，但一起玩過的朋友（T-206）也列出來。
 * 最新的在最上面；熟練照 lib/concept.ts 的規則（不另訂標準），沒有作答的是「還沒上過」。
 */
export function friendRows(stamps: Stamps, dates: Readonly<Record<string, string>>, views: readonly ConceptView[], asks: Readonly<Record<string, number>>, todayId?: string, played: readonly string[] = []): FriendRow[] {
  const state = new Map(views.map((v) => [v.concept, v.state]))
  const of = (c: string): ConceptState => state.get(c) ?? 'none'
  const keys = new Set(Object.keys(stamps ?? {}))
  if (todayId) keys.add(todayId)
  for (const k of played) keys.add(k)
  return [...keys]
    .map((key) => {
      const st = stampOf(stamps, key)
      return {
        key,
        date: dates[key] ?? '',
        letters: st.L.map((L) => ({ L, state: of(`letter:${L}`) })),
        nums: st.n.map((n) => ({ n, qty: of(`qty:${n}`), num: of(`num:${n}`) })),
        games: st.g.length,
        asks: asks[key] ?? 0,
      }
    })
    .sort((a, b) => b.date.localeCompare(a.date) || a.key.localeCompare(b.key))
}
