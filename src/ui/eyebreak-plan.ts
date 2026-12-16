// 護眼休息「恐龍動一動」（T-195）不碰畫面的部分：輪到哪個動作、時間表、給大人的小字、學習紀錄。
// src/ui/EyeBreak.tsx 用；scripts/test-eyebreak-move.ts 測。
import { DINO_MOVES, type DinoMove, type MoveId } from '../content/lines-eyebreak'
import type { AttemptInput } from '../lib/record'

/** 休息的長度：跟 T-195 以前的看遠方一樣 20 秒（20-20-20）；時間到之後豆豆說一句才結束，不算在 20 秒裡 */
export const SECONDS = 20

/**
 * 時間表（從休息開始算的秒數）：
 * - UP：豆豆說 Stand up, buddy!，接著說動作（大圖，豆豆一直做給他看）
 * - DIM：畫面變暗。從 SHOW 到 DIM 至少 2 秒是「看動作的大圖」（設計稿：先給 2 秒看動作的圖）
 * - AGAIN、LAST：畫面暗著，豆豆說 Again! / One more time! 加上那個動作（加上一開始那一次，一共做 3 次）
 */
export const TIMES = { UP: 0.4, SHOW: 1.6, DIM: 4.6, AGAIN: 9, LAST: 14 } as const
/** 暗下來的程度（深色的幕，蓋住整個畫面；給大人的小字在幕上面） */
export const DIM_OPACITY = 0.86

/** 跨次記住輪到哪裡：localStorage（跟 T-195 以前同一個 key，換了內容也沒關係） */
export const TURN_KEY = 'dodo.eyebreak.turn'
export const LAST_KEY = 'dodo.eyebreak.last'

export const moveOf = (id: MoveId): DinoMove => DINO_MOVES.find((m) => m.id === id) ?? DINO_MOVES[0]

/** 第 n 次休息做哪個動作：照順序輪；跟上一次一樣（例如 localStorage 被清掉、n 從頭算）就換下一個 */
export function pickMove(n: number, last: string | null): MoveId {
  const k = ((Math.floor(n) % DINO_MOVES.length) + DINO_MOVES.length) % DINO_MOVES.length
  const id = DINO_MOVES[k].id
  return id === last ? DINO_MOVES[(k + 1) % DINO_MOVES.length].id : id
}

/** localStorage 不能用（私密視窗）時，記在這一次開著的 App 裡 */
let memo: { n: number; last: string | null } = { n: Math.floor(Math.random() * DINO_MOVES.length), last: null }

/** 拿這一次的動作，並記下來（下一次換別的） */
export function nextMove(store: Pick<Storage, 'getItem' | 'setItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): MoveId {
  let n = memo.n
  let last = memo.last
  try {
    if (store) {
      n = Number(store.getItem(TURN_KEY)) || 0
      last = store.getItem(LAST_KEY) ?? memo.last
    }
  } catch {
    /* 讀不到就用記在 App 裡的 */
  }
  const id = pickMove(n, last)
  memo = { n: n + 1, last: id }
  try {
    store?.setItem(TURN_KEY, String(n + 1))
    store?.setItem(LAST_KEY, id)
  } catch {
    /* 存不了，沒關係：memo 還記得 */
  }
  return id
}

/** 給大人看的小字（陪玩小字，不念出來） */
export const moveHint = (id: MoveId) => `站起來，跟他一起${moveOf(id).zh}，跟他一起做 3 次。畫面變暗時不用看螢幕，聽豆豆說就好。`

/** 照家長區的間隔（分鐘），玩了 sinceSec 秒該不該休息了；0 是關閉（lib/session.ts 每秒問一次） */
export const breakDueAt = (sinceSec: number, everyMin: number) => everyMin > 0 && sinceSec >= everyMin * 60

export const MOVE_GAME = 'logic-move'
export const MOVE_SKILL = 'move:break'

/** 一次休息記一筆：做了哪個動作、多久。phase explore：沒有對錯，不算熟練、不影響明天上什麼 */
export function moveAttempt(a: { move: MoveId; ms: number }): AttemptInput {
  const ms = Math.max(0, Math.round(a.ms))
  return {
    station: 'logic',
    game: MOVE_GAME,
    itemId: a.move,
    skill: MOVE_SKILL,
    phase: 'explore',
    level: 1,
    options: [],
    answer: a.move,
    taps: [],
    firstTryCorrect: true,
    attempts: 1,
    responseMs: ms,
    hintUsed: false,
    metrics: { sec: Math.round(ms / 1000) },
  }
}
