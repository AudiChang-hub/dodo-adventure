import { logAttempt } from './record'

/** 純玩的作答紀錄（照顧、晚安、畫路開車、消防車…）：phase explore，不考試、不進熟練判斷，家長區看得到玩了什麼 */
export function logExplore(x: { game: string; skill: string; itemId: string; answer?: string; ms: number; metrics?: Record<string, number> }) {
  void logAttempt({
    station: 'logic',
    game: x.game,
    itemId: x.itemId,
    skill: x.skill,
    phase: 'explore',
    level: 1,
    options: [],
    answer: x.answer || x.itemId,
    taps: [],
    firstTryCorrect: true,
    attempts: 1,
    responseMs: Math.round(x.ms),
    hintUsed: false,
    metrics: x.metrics ?? {},
  }).catch(() => {})
}
