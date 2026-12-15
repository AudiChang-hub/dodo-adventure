// 挖恐龍化石的進度（T-186）：kv `fossil.progress = { recent[], place, surprised, rounds }`，只用來「不跟最近幾隻一樣、地點輪流」。
// 不是收集冊：孩子端看不到挖過幾隻。只存在這台裝置；家長區重置學習進度會清掉（不在 lib/reset.ts 的 KEEP_KV）。
import { getKV, setKV } from '../../lib/db'
import { normalizeFossil, type FossilState } from './plan'

export const FOSSIL_KEY = 'fossil.progress'

export async function loadFossil(): Promise<FossilState> {
  return normalizeFossil(await getKV<unknown>(FOSSIL_KEY, null))
}

export function saveFossil(p: FossilState) {
  return setKV(FOSSIL_KEY, p)
}
