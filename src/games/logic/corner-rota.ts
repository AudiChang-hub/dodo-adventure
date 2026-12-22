// 遊戲角現在是哪四張（家長 2026-12-22 第 8、12 題）：規則是 ./pick-grid.ts 的純函式，這裡只讀寫 kv 和作答紀錄。
// 一天只算一次、只在那一天第一次用到的時候換：不會玩到一半、或玩完一局回來發現換了。
import { db, getKV, setKV, today } from '../../lib/db'
import { ROTA_DAYS, nextCorner, normalizeRota, type CornerGame, type CornerRota } from './pick-grid'

export const ROTA_KEY = 'corner.rota'
/** 家長釘住的那一張（家長設定：重置學習進度時留著，lib/reset.ts） */
export const PIN_KEY = 'corner.pin'
/** 每進一次遊戲記一筆的作答紀錄（./GameBuddy.tsx）：輪替照這個算選了幾次 */
export const CORNER_LOG = 'corner'

let cache: { day: string; rota: CornerRota } | null = null

export async function loadCorner(): Promise<CornerRota> {
  const day = today()
  if (cache?.day === day) return cache.rota
  const [raw, pin] = await Promise.all([getKV<unknown>(ROTA_KEY, null), loadPin()])
  const was = normalizeRota(raw, day)
  const counts: Record<string, number> = {}
  const from = Date.now() - ROTA_DAYS * 86_400_000
  await db.attempts
    .where('ts')
    .above(from)
    .filter((a) => a.game === CORNER_LOG)
    .each((a) => void (counts[a.itemId] = (counts[a.itemId] ?? 0) + 1))
  const rota = nextCorner(was, day, counts, pin)
  cache = { day, rota }
  if (rota !== was || !raw) await setKV(ROTA_KEY, rota)
  return rota
}

export const loadPin = () => getKV<CornerGame | null>(PIN_KEY, null)
export const savePin = (g: CornerGame | null) => setKV(PIN_KEY, g)
