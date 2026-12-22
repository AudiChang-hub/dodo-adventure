// 畫一條路給車開（T-188，家長 2026-12-22 選定，T-205 第 1 號）：純函式，scripts/test-corner-new.ts 直接測。
// 隨便畫都是一條路：從車子出發、最後一定接到車庫；沒有對錯、沒有關卡、不計時。座標是 kit/Board 的 1120×600。
import type { Pt } from '../kit/Board'

export const START: Pt = { x: 120, y: 470 }
export const GARAGE: Pt = { x: 985, y: 190 }
/** 路離車庫這麼近就算接到了 */
export const NEAR_GARAGE = 110
/** 至少畫這麼長才出現「出發」 */
export const MIN_ROAD = 120
export const ROAD_W = 74
/** 一條路最長這麼長（大約橫的畫七趟）：一直亂畫也不會越來越卡。到了以後，路的尾巴跟著手指走，一樣接得到車庫 */
export const MAX_ROAD = 8000

/** 可以選的車（Fluent 圖，都朝左；開的時候翻過來朝右） */
export const CARS = ['fire-engine', 'bus', 'tractor', 'police-car', 'racing-car', 'delivery-truck', 'automobile', 'ambulance', 'articulated-lorry'] as const
export type CarId = (typeof CARS)[number]
/** 一次給他選幾台 */
export const CAR_PICK = 4

export const WEATHERS = ['sun', 'rain', 'snow', 'night'] as const
export type Weather = (typeof WEATHERS)[number]

/** 他可以放在路上的東西 */
export const PROPS = ['puddle', 'bridge', 'ramp'] as const
export type PropId = (typeof PROPS)[number]
/** 放在路的哪裡（全長的比例），依序放；放滿了從第一個換掉 */
export const PROP_SLOTS = [0.38, 0.66, 0.2] as const

/** 偶爾遇到的：小動物過馬路、恐龍搭便車（不預告、不收集） */
export type Guest = { kind: 'cross' | 'ride'; art: string; at: number }
const CROSSERS = ['duck', 'turtle', 'front-facing-baby-chick', 'frog'] as const
const RIDERS = ['sauropod', 't-rex'] as const
export const GUEST_CHANCE = 0.4

export interface DriveState {
  /** 最近選過的車、最近的天氣（換著出） */
  cars: string[]
  weather: Weather | null
  rounds: number
}
export const FRESH: DriveState = { cars: [], weather: null, rounds: 0 }

export interface DriveRound {
  cars: CarId[]
  weather: Weather
  guest: Guest | null
}

export function driveRound(s: DriveState, rnd: () => number = Math.random): DriveRound {
  const shuffle = <T,>(xs: readonly T[]) => {
    const a = [...xs]
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1))
      ;[a[i], a[j]] = [a[j], a[i]]
    }
    return a
  }
  // 上次開的那一台留著（他可能想再開），其他的換
  const last = CARS.find((c) => c === s.cars[0])
  const rest = shuffle(CARS.filter((c) => c !== last))
  const cars = shuffle([...(last ? [last] : []), ...rest].slice(0, CAR_PICK))
  const pool = WEATHERS.filter((w) => w !== s.weather)
  // 第一次是晴天：先看清楚怎麼玩
  const weather = s.rounds === 0 ? 'sun' : pool[Math.floor(rnd() * pool.length)]
  let guest: Guest | null = null
  if (s.rounds > 0 && rnd() < GUEST_CHANCE) {
    const kind = rnd() < 0.5 ? 'cross' : 'ride'
    const arts = kind === 'cross' ? CROSSERS : RIDERS
    guest = { kind, art: arts[Math.floor(rnd() * arts.length)], at: 0.5 }
  }
  return { cars, weather, guest }
}
export const afterDrive = (s: DriveState, car: string, weather: Weather): DriveState => ({ cars: [car, ...s.cars.filter((c) => c !== car)].slice(0, 3), weather, rounds: s.rounds + 1 })

/** 路邊的小石頭：不想畫的話點石頭，路自動接過去。由左到右 */
export const STONES: readonly Pt[] = [
  { x: 330, y: 300 },
  { x: 540, y: 390 },
  { x: 740, y: 260 },
]

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)
export const roadLength = (ps: readonly Pt[]) => ps.reduce((n, p, i) => (i ? n + dist(ps[i - 1], p) : 0), 0)
/** 不出板子（路的寬度也在裡面）；最上面一條留給可以放的東西 */
export const clampPt = (p: Pt): Pt => ({ x: Math.min(1070, Math.max(50, p.x)), y: Math.min(550, Math.max(170, p.y)) })

/** 接一點：第一點從車子開始；太近的不收。離上一點遠的（從別的地方開始畫）直接連過去，路不會斷 */
export function addPoint(road: readonly Pt[], p: Pt, min = 10): Pt[] {
  const base = road.length ? road : [START]
  const q = clampPt(p)
  if (dist(base[base.length - 1], q) < min) return [...base]
  return [...(roadLength(base) >= MAX_ROAD ? base.slice(0, -1) : base), q]
}
export const atGarage = (road: readonly Pt[]) => road.length > 1 && dist(road[road.length - 1], GARAGE) < NEAR_GARAGE
/** 出發的時候：還沒到車庫就自動接過去 */
export const finishRoad = (road: readonly Pt[]): Pt[] => {
  const r = road.length ? [...road] : [START]
  return dist(r[r.length - 1], GARAGE) < 1 ? r : [...r, GARAGE]
}

/** 畫得抖抖的路變順：取樣變疏 → 切角兩次 → 每 step 一點 */
export function smooth(road: readonly Pt[], step = 8): Pt[] {
  if (road.length < 2) return [...road]
  // 太密的點先變疏（手抖的小鋸齒不見）
  let ps: Pt[] = [road[0]]
  for (const p of road.slice(1, -1)) if (dist(ps[ps.length - 1], p) >= 34) ps.push(p)
  ps.push(road[road.length - 1])
  for (let k = 0; k < 3; k++) {
    const q: Pt[] = [ps[0]]
    for (let i = 0; i < ps.length - 1; i++) {
      const a = ps[i]
      const b = ps[i + 1]
      q.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 })
    }
    q.push(ps[ps.length - 1])
    ps = q
  }
  const out: Pt[] = [ps[0]]
  let left = step
  for (let i = 1; i < ps.length; i++) {
    let a = ps[i - 1]
    const b = ps[i]
    let d = dist(a, b)
    while (d >= left) {
      const t = left / d
      a = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
      out.push(a)
      d = dist(a, b)
      left = step
    }
    left -= d
  }
  if (dist(out[out.length - 1], ps[ps.length - 1]) > 0.5) out.push(ps[ps.length - 1])
  return out
}

export const pathD = (ps: readonly Pt[]) => ps.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('')

export interface Pose extends Pt {
  /** 車身的傾斜（度，−40～40） */
  tilt: number
  /** 朝左開 */
  left: boolean
}
/** 車子開到全長的 f（0～1）：位置、傾斜、朝左還是朝右。往左開是翻過來，不會上下顛倒 */
export function poseAt(ps: readonly Pt[], f: number, was = false): Pose {
  const n = ps.length - 1
  if (n < 1) return { ...(ps[0] ?? START), tilt: 0, left: was }
  const at = Math.min(1, Math.max(0, f)) * n
  const i = Math.min(n - 1, Math.floor(at))
  const t = at - i
  const p = { x: ps[i].x + (ps[i + 1].x - ps[i].x) * t, y: ps[i].y + (ps[i + 1].y - ps[i].y) * t }
  // 看前後一小段的方向（單看相鄰兩點會抖）
  const a = ps[Math.max(0, i - 4)]
  const b = ps[Math.min(n, i + 5)]
  const dx = b.x - a.x
  const dy = b.y - a.y
  // 幾乎直直往上、往下的時候維持原來的方向，不會左右一直翻
  const left = Math.abs(dx) < 0.25 * Math.abs(dy) ? was : dx < 0
  const deg = (Math.atan2(dy, Math.abs(dx)) * 180) / Math.PI
  return { ...p, tilt: Math.max(-40, Math.min(40, deg)), left }
}

/** 開完要多久（毫秒）：短的路也看得到車子開，長的路不會等太久 */
export const driveMs = (len: number) => Math.round(Math.min(14_000, Math.max(5000, (len / 170) * 1000)))
