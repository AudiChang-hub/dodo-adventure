// 朋友卡小遊戲的中班難度（T-203 A5）：照 T-150 的規則，熟練了才開（各科 stage4.ts 的門開了、家長沒有暫停），不看生日。
// 記憶、邏輯的小遊戲：任何一科的 4 歲內容開了就加難（翻翻牌 4 對、躲起來 4 個、排隊 AAB、分組規則換了）。
// 詞的組合（中文）：中文的 4 歲內容開了才出。
import { getKV } from '../../lib/db'
import * as ZH from '../chinese/stage4'
import * as EN from '../english/stage4'
import * as MATH from '../math/stage4'

export interface FriendStage4 {
  /** 任何一科開了（記憶、邏輯加難） */
  any: boolean
  /** 中文開了（詞的組合） */
  zh: boolean
}

async function open(key: string, pause: string): Promise<boolean> {
  try {
    const [kv, paused] = await Promise.all([getKV<Record<string, { opened?: string } | undefined> | null>(key, null), getKV<boolean>(pause, false)])
    if (paused === true || !kv) return false
    return Object.values(kv).some((g) => !!g && typeof g.opened === 'string')
  } catch {
    return false
  }
}

export async function friendStage4(): Promise<FriendStage4> {
  const [zh, en, math] = await Promise.all([open(ZH.STAGE4_KEY, ZH.PAUSE_KEY), open(EN.STAGE4_KEY, EN.PAUSE_KEY), open(MATH.STAGE4_KEY, MATH.PAUSE_KEY)])
  return { any: zh || en || math, zh }
}
