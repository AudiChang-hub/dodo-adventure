// 消防車救援（家長 2026-12-22 選定，T-205 第 2 號）：純函式，scripts/test-corner-new.ts 直接測。
// 溫和版（家長第 11 題）：冒煙的烤肉、生日蠟燭、營火的小火苗；不燒房子、沒有人受傷、沒有人哭。
// 煙只會變小、不會變大；不計時、不倒數、沒有失敗。座標是 kit/Board 的 1120×600。
import type { Pt } from '../kit/Board'

export const PLACES = ['tree', 'roof', 'cake', 'camp'] as const
export type Place = (typeof PLACES)[number]

/** 要幫忙的：大多是今天的夥伴；偶爾是一隻小貓、一顆大西瓜（不預告） */
export type Who = 'pal' | 'cat' | 'watermelon'
export const SURPRISE_CHANCE = 0.18

export interface Smoke extends Pt {
  /** 1 滿滿的煙 → 0 不見 */
  hp: number
}
export interface Scene {
  /** 冒煙的東西在哪裡 */
  smokes: readonly Pt[]
  /** 要幫忙的朋友在高高的哪裡 */
  perch: Pt
  /** 梯子從哪裡升上去（消防車的背上） */
  foot: Pt
}
/** 消防車停在左下；水從車頂黃色的水管口噴出來 */
export const NOZZLE: Pt = { x: 230, y: 400 }
export const SCENES: Record<Place, Scene> = {
  tree: { smokes: [{ x: 640, y: 440 }, { x: 960, y: 430 }], perch: { x: 800, y: 190 }, foot: { x: 250, y: 424 } },
  roof: { smokes: [{ x: 560, y: 450 }, { x: 980, y: 440 }], perch: { x: 770, y: 172 }, foot: { x: 250, y: 424 } },
  cake: { smokes: [{ x: 640, y: 292 }, { x: 760, y: 292 }, { x: 880, y: 292 }], perch: { x: 1000, y: 214 }, foot: { x: 250, y: 424 } },
  camp: { smokes: [{ x: 610, y: 450 }, { x: 740, y: 440 }], perch: { x: 940, y: 220 }, foot: { x: 250, y: 424 } },
}

export interface FireState {
  place: Place | null
  rounds: number
}
export const FRESH: FireState = { place: null, rounds: 0 }
export interface FireRound {
  place: Place
  night: boolean
  who: Who
}
export function fireRound(s: FireState, hasPal: boolean, rnd: () => number = Math.random): FireRound {
  const pool = PLACES.filter((p) => p !== s.place)
  const place = pool[Math.floor(rnd() * pool.length)]
  const night = s.rounds > 0 && rnd() < 0.3
  // 第一次一定是夥伴；一位朋友都沒有就是小貓
  const who: Who = !hasPal ? 'cat' : s.rounds > 0 && rnd() < SURPRISE_CHANCE ? (rnd() < 0.5 ? 'cat' : 'watermelon') : 'pal'
  return { place, night, who }
}

/** 水噴到這麼近就有用（手指不用很準） */
export const REACH = 130
/** 一直噴同一個，大約 2 秒就沒了 */
export const WET_PER_SEC = 0.55
/** 點一下也有用：一下少這麼多 */
export const WET_TAP = 0.2

/** 水噴在 p、噴了 amount：近的那幾個煙變小（只會變小） */
export function spray(smokes: readonly Smoke[], p: Pt, amount: number): Smoke[] {
  // 煙往上飄：煙的上面也算
  return smokes.map((s) => {
    const dx = Math.abs(s.x - p.x)
    const dy = p.y > s.y ? p.y - s.y : Math.max(0, s.y - 150 - p.y)
    return s.hp > 0 && Math.hypot(dx, dy) < REACH ? { ...s, hp: s.hp - amount < 0.06 ? 0 : s.hp - amount } : s
  })
}
export const allClear = (smokes: readonly Smoke[]) => smokes.every((s) => s.hp <= 0)
export const nextSmoke = (smokes: readonly Smoke[]) => smokes.find((s) => s.hp > 0) ?? null

/** 水的弧線（從水管到手指）：中間往上拱一點 */
export function arcD(to: Pt, from: Pt = NOZZLE): string {
  const mx = (from.x + to.x) / 2
  const my = Math.min(from.y, to.y) - 30 - Math.abs(to.x - from.x) * 0.16
  return `M${from.x} ${from.y}Q${mx.toFixed(1)} ${my.toFixed(1)} ${to.x.toFixed(1)} ${to.y.toFixed(1)}`
}
/** 梯子：從車頂到朋友腳邊的長度、角度 */
export function ladderTo(s: Scene): { len: number; deg: number } {
  const dx = s.perch.x - 40 - s.foot.x
  const dy = s.perch.y + 50 - s.foot.y
  return { len: Math.hypot(dx, dy), deg: (Math.atan2(dy, dx) * 180) / Math.PI }
}
