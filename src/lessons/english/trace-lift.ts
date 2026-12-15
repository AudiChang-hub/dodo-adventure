// 英文課描字母：放手的時候怎麼判定（Trace.tsx 的 onUp 照這裡做；scripts/test-letter-strokes.ts 測的也是這一段）
import { LIFT_FINISH, type PathTracker } from '../../games/draw/track'

/**
 * 描到這一筆的三分之一就放手，算過關（T-139，盲測 61ee1cf：描大 S 描到四成左右就放手，以前走「沒描好」→ You drew it! →
 * 筆帶著描完，平平地帶過、沒有彩虹，接著又是小 s 的示範；他說「一直畫都不知道對不對，好久喔」「我畫了好多次，還是不知道對不對」離開）。
 * 英文描字比共用的 LIFT_FINISH（60%，數學寫數字也用）寬：從綠點沿著跑道描到第一顆小星星再放手，剩下的很快補滿（fillRest）、
 * 彩虹、Great writing!，跟自己描完一樣慶祝。作答紀錄照樣嚴格：沒描到 LIFT_FINISH 就放手的不算描好（short）。
 */
export const PASS = 1 / 3

/**
 * 放手的判定（這一筆還沒描完、有描到一點）：
 * - fill：這一段描到 PASS 以上，補到 to（這一段的結尾）；short：沒到 LIFT_FINISH，作答紀錄不算描好；
 *   沒分段的字這一段就是整筆（T-139）。一筆畫的字母（T-183 驗收修正）照以前分筆的地方一段一段算（track.ts 的 fillStops），
 *   只補到這一段的結尾，綠點停在那裡等他接著描；整個字描三分之一放手不會補完（以前 M 四筆，每一筆都要描到三分之一）；
 * - joint：停在轉角、折回的地方（T-183）：以前這裡是一筆的結尾，不算沒描好，綠點留著等他接著描；
 * - null：都不是（沒描好，或只碰一下），由 onUp 照舊處理。
 */
export type Lift = { kind: 'fill'; to: number; short: boolean } | { kind: 'joint' } | null

export function liftOf(t: PathTracker): Lift {
  if (t.progress <= 0 || t.done) return null
  if (t.partRatio >= PASS) return { kind: 'fill', to: t.part.to, short: t.partRatio < LIFT_FINISH }
  if (t.atJoint) return { kind: 'joint' }
  return null
}
