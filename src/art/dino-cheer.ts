import { useLayoutEffect, useState } from 'react'
import type { Transition } from 'motion/react'
import type { Speaker } from '../content/lines'

/**
 * 恐龍的慶祝動作換著來（T-212）：以前每次都是跳兩下，看久了都一樣。
 * - 每隻幾種動作照順序輪，連續兩次不一樣；同一次慶祝中途重畫不換、不重頭播。
 * - 全部安靜：腳不離地，不跳、不跺腳（家裡住高樓層）；來回慢慢晃，不閃。
 * - 1.3 秒做完、回到原位就停。英文課答對只歡呼 1.4 秒，比這長會做到一半被切掉。
 * - 只動 transform。減少動態時 motion 直接停在最後一格，也就是原位。
 * 檢查：scripts/test-dino-cheer.ts、scripts/check-dino-cheer.mjs。
 */
export type CheerMove = 'wave' | 'nod' | 'sway' | 'spin' | 'wag' | 'tall' | 'neck'

/** 輪的順序：整隻動的和只動一個地方的錯開，前後兩次差很多。豆豆才有看得到的手，莫莫有長脖子 */
export const CHEER_MOVES: Record<Speaker, readonly CheerMove[]> = {
  dodo: ['wave', 'spin', 'nod', 'sway', 'wag', 'tall'],
  bobo: ['sway', 'nod', 'spin', 'wag', 'tall'],
  momo: ['neck', 'spin', 'wag', 'nod', 'sway'],
}

type Keys = { rotate?: number[]; scale?: number[]; scaleX?: number[]; scaleY?: number[]; skewX?: number[]; transition: Transition & { duration: number; times?: number[] } }
/** body：整隻（腳底當軸）；head、tail：頭、尾巴；neck：莫莫的脖子連頭；arm：豆豆伸出來揮的手 */
export type CheerPart = 'body' | 'head' | 'tail' | 'neck' | 'arm'
type Pose = Partial<Record<CheerPart, Keys>>

const SEC = 1.3
const ease = 'easeInOut' as const
const t = { duration: SEC, ease }
/** 轉一圈：照真的在轉的樣子（餘弦）變窄再變寬；側面最窄停在兩成、一格就翻過去，不會變成一條線 */
const SPIN: Keys = {
  scaleX: [1, 0.75, 0.2, -0.2, -0.75, -1, -0.75, -0.2, 0.2, 0.75, 1],
  transition: { duration: SEC, ease: 'linear', times: [0, 0.12, 0.242, 0.254, 0.38, 0.5, 0.62, 0.746, 0.758, 0.88, 1] },
}
/** 踮高一下：先縮一點、再伸高，腳留在地上 */
const TALL: Keys = { scaleY: [1, 0.94, 1.06, 1.06, 1], scaleX: [1, 1.03, 0.97, 0.97, 1], transition: { duration: SEC, ease, times: [0, 0.2, 0.45, 0.7, 1] } }
/** 左右搖一搖：腳留在地上，身體往後、往前歪（front：往前幾度，看鼻子前面還有多少位置）；往後歪時尾巴跟著翹，才不會伸到範圍外面 */
const SWAY = (front: number): Pose => ({ body: { skewX: [0, 5, -front, 5, 0], transition: t }, tail: { rotate: [0, 14, 0, 14, 0], transition: t } })

const POSES: Record<Speaker, Partial<Record<CheerMove, Pose>>> = {
  dodo: {
    wave: {
      arm: { scale: [0, 1, 1, 1, 1, 0], rotate: [0, -36, -4, -36, -4, 0], transition: { duration: SEC, ease, times: [0, 0.2, 0.4, 0.6, 0.8, 1] } },
      head: { rotate: [0, -6, -6, 0], transition: { duration: SEC, ease, times: [0, 0.25, 0.75, 1] } },
    },
    spin: { body: SPIN },
    nod: { head: { rotate: [0, 15, -3, 15, 0], transition: t } },
    sway: { ...SWAY(5), head: { rotate: [0, -6, 5, -6, 0], transition: t } },
    wag: { tail: { rotate: [0, 30, -7, 30, -7, 0], transition: t }, head: { rotate: [0, -5, -5, 0], transition: t } },
    tall: { body: TALL },
  },
  bobo: {
    sway: { ...SWAY(1), head: { rotate: [0, -7, 5, -7, 0], transition: t } },
    nod: { head: { rotate: [0, 13, -4, 13, 0], transition: t } },
    spin: { body: SPIN },
    wag: { tail: { rotate: [0, 30, -7, 30, -7, 0], transition: t }, head: { rotate: [0, -5, -5, 0], transition: t } },
    tall: { body: TALL },
  },
  momo: {
    // 脖子往後、往前慢慢畫弧（以前歡呼就晃一下，幅度放大到看得出來）
    neck: { neck: { rotate: [0, -13, 3, -13, 0], transition: t }, head: { rotate: [0, 9, -3, 9, 0], transition: t } },
    spin: { body: SPIN },
    wag: { tail: { rotate: [0, 30, -7, 30, -7, 0], transition: t }, neck: { rotate: [0, -4, -4, 0], transition: t } },
    nod: { head: { rotate: [0, 20, -6, 20, 0], transition: t }, neck: { rotate: [0, 2, -2, 2, 0], transition: t } },
    sway: { ...SWAY(2), head: { rotate: [0, -8, 6, -8, 0], transition: t } },
  },
}

export const cheerPose = (who: Speaker, move: CheerMove): Pose => POSES[who][move] ?? {}

/** 上一次做 last，這一次做哪一種。沒有上一次（剛打開 App）就隨便挑一種開始，不會每天第一次都一樣 */
export function nextCheer(who: Speaker, last: CheerMove | null): CheerMove {
  const ms = CHEER_MOVES[who]
  const i = last ? ms.indexOf(last) : -1
  return ms[i < 0 ? Math.floor(Math.random() * ms.length) : (i + 1) % ms.length]
}

export interface CheerState {
  who: Speaker
  on: boolean
  move: CheerMove | null
}
/** 開始慶祝的那一刻挑動作；還在同一次慶祝（或還沒慶祝）就原封不動 */
export function cheerStep(prev: CheerState | null, who: Speaker, on: boolean, last: CheerMove | null): CheerState {
  if (prev && prev.on === on && prev.who === who) return prev
  return { who, on, move: on ? nextCheer(who, last) : null }
}

/** 每隻恐龍上一次做的（整個 App 共用：課裡、遊戲裡、結束畫面接著輪） */
const lastMove: Partial<Record<Speaker, CheerMove>> = {}

/** 這一次慶祝做哪一種；沒有在慶祝是 null */
export function useCheerMove(who: Speaker, cheering: boolean): CheerMove | null {
  const last = lastMove[who] ?? null
  const [state, setState] = useState(() => cheerStep(null, who, cheering, last))
  const now = cheerStep(state, who, cheering, last)
  if (now !== state) setState(now)
  const { move } = now
  // 真的畫上去了才記（畫到一半不算數的那幾次不佔順序）
  useLayoutEffect(() => {
    if (move) lastMove[who] = move
  }, [who, move])
  return move
}
