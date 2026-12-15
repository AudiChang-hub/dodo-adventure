import { useSyncExternalStore } from 'react'
import { getKV, setKV } from './db'
import { album } from './achievements'
import { logAttempt } from './record'
import { emptyBoard, parseBoard, reconcile, type Board, type SceneId } from '../screens/sticker-play'

/**
 * 貼貼樂（T-187）存的資料：kv 的 stickerPlay（screens/sticker-play.ts 的 Board，一份很小的 JSON）。
 * - 只存在這台平板（IndexedDB），不上傳 Firestore：雲端的 meta/state 是給家長區看報告用的，家長區不看貼紙的位置，
 *   而且同步只有「平板 → 雲端」一個方向，雲端的資料不會寫回平板，上傳位置也還原不了。
 *   要看的「打開、貼了幾張、待多久」另外寫成作答紀錄（logVisit），那一筆會跟著 attempts 同步上去。
 * - 重置學習進度會清掉它（lib/reset.ts 的 KEEP_KV 不含它），貼紙本（achieve）也一起清掉，對得上。
 * - 貼紙本身還是只存在 achieve（lib/achievements.ts），這裡只記「貼在哪裡」；位置對不上的（貼紙已經不在）讀的時候拿掉。
 */
const KEY = 'stickerPlay'

let board: Board = emptyBoard()
const subs = new Set<() => void>()
const ownedKeys = () => album().map((s) => s.key)

/** 開機時載入（在 loadAchievements 之後）。第一次（T-187 以前的資料）：現在有的貼紙全部在口袋裡、都算看過 */
export async function loadStickerPlay() {
  const saved = await getKV<unknown>(KEY, null)
  board = reconcile(parseBoard(saved, ownedKeys()), ownedKeys())
  if (!saved) await setKV(KEY, board)
}

export const getBoard = () => board

/** 改了就存（貼上去、移動、拿下來、換場景、看過新貼紙） */
export function setBoard(next: Board) {
  if (next === board) return
  board = next
  void setKV(KEY, board)
  subs.forEach((f) => f())
}

function subscribe(fn: () => void) {
  subs.add(fn)
  return () => {
    subs.delete(fn)
  }
}

export const useBoard = () => useSyncExternalStore(subscribe, getBoard)

/**
 * 離開貼紙本時寫一筆紀錄（給之後看資料：多常打開、貼了幾張、待多久）。
 * phase 是 explore：沒有對錯，不算熟練、不進家長區的答題數（db.ts 的 Phase）。station 是 sticker。
 */
export function logVisit(scene: SceneId, ms: number, metrics: Record<string, number>) {
  return logAttempt({
    station: 'sticker',
    game: 'sticker-play',
    itemId: scene,
    skill: 'sticker-play',
    phase: 'explore',
    level: 1,
    options: [],
    answer: '',
    taps: [],
    firstTryCorrect: true,
    attempts: 0,
    responseMs: Math.round(ms),
    hintUsed: false,
    metrics,
  })
}
