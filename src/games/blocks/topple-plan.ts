// 恐龍推倒塔（T-185，設計稿 T-181 點子 A）：自由蓋蓋好、拍照存起來以後，一隻恐龍走進來，他點恐龍，恐龍用好笑的方式把塔推倒。
// 這個檔只有純函式（哪一隻恐龍、怎麼推、每一塊怎麼倒、恐龍站哪裡、作答紀錄長什麼樣子），scripts/test-topple.ts 直接測。
// 遊戲角是純玩（設計稿第二節 G2）：沒有對錯、不數「倒了幾塊」、不給星星貼紙；紀錄的 phase 是 explore，不進熟練判斷（lib/concept.ts 只算 quiz）。
import type { AttemptInput } from '../../lib/record'
import type { Brick } from './bricks'

/** 推法：每隻恐龍一種（設計稿：用尾巴掃、打噴嚏、一屁股坐下……） */
export type Style = 'roar' | 'charge' | 'sneeze' | 'sit' | 'tail' | 'honk'

export interface ToppleDino {
  /** draw/pictures-dino.ts 的 SPECIES id（輪廓沿用著色本的恐龍） */
  id: string
  style: Style
  /** 身體、肚子、背上的板子／角 */
  body: string
  belly: string
  accent: string
}

/** 6 隻輪流（設計稿：4～6 隻，每隻推法不一樣） */
export const TOPPLE_DINOS: readonly ToppleDino[] = [
  { id: 'trex', style: 'roar', body: '#7FB069', belly: '#D8E8B0', accent: '#5B8C4A' },
  { id: 'trike', style: 'charge', body: '#E59A5C', belly: '#F6D7A7', accent: '#C9703A' },
  { id: 'long', style: 'sneeze', body: '#7DB6D9', belly: '#CFE6F2', accent: '#4F86C6' },
  { id: 'stego', style: 'sit', body: '#B58FD1', belly: '#E4D4F0', accent: '#E0795A' },
  { id: 'anky', style: 'tail', body: '#C9A46A', belly: '#EBD9B4', accent: '#8C6A3E' },
  { id: 'para', style: 'honk', body: '#E98FA8', belly: '#F8D5DF', accent: '#C2577A' },
]
export const dinoOf = (id: string) => TOPPLE_DINOS.find((d) => d.id === id) ?? TOPPLE_DINOS[0]

/**
 * 沒看過的推法（設計稿：約 1/6，事先不說、不固定給，準則 FB-6）：
 * - baby：來的是恐龍寶寶，推不倒，叫媽媽來；媽媽到了他再點一次。
 * - hiccup：恐龍打嗝，嗝一下塔跳一下，第三下最大聲才倒。
 */
export type Surprise = 'none' | 'baby' | 'hiccup'
export const SURPRISE_RATE = 1 / 6
/** 最近幾隻不再來（6 隻輪流，不會連續看到同一隻） */
export const RECENT_DINOS = 3

export interface ToppleMemo {
  recent: string[]
  /** 上一輪是不是驚喜：連兩輪都驚喜就不稀奇了 */
  lastSurprise: boolean
  rounds: number
}
export const TOPPLE_KEY = 'blocks.topple'

export function normalizeMemo(v: unknown): ToppleMemo {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<ToppleMemo>
  const ids = new Set(TOPPLE_DINOS.map((d) => d.id))
  return {
    recent: Array.isArray(o.recent) ? o.recent.filter((x): x is string => typeof x === 'string' && ids.has(x)).slice(-RECENT_DINOS) : [],
    lastSurprise: o.lastSurprise === true,
    rounds: typeof o.rounds === 'number' && o.rounds >= 0 ? Math.floor(o.rounds) : 0,
  }
}

/** 這一輪來哪一隻、有沒有驚喜。第一次玩一定是一般的推法（先看懂玩法，驚喜才看得出是驚喜） */
export function pickRound(memo: ToppleMemo, r: () => number = Math.random): { dino: string; surprise: Surprise } {
  const pool = TOPPLE_DINOS.filter((d) => !memo.recent.includes(d.id))
  const from = pool.length ? pool : TOPPLE_DINOS
  const dino = from[Math.min(from.length - 1, Math.floor(r() * from.length))].id
  const roll = r()
  const surprise: Surprise = memo.rounds === 0 || memo.lastSurprise || roll >= SURPRISE_RATE ? 'none' : r() < 0.5 ? 'baby' : 'hiccup'
  return { dino, surprise }
}

export function nextMemo(memo: ToppleMemo, round: { dino: string; surprise: Surprise }): ToppleMemo {
  return { recent: [...memo.recent.filter((x) => x !== round.dino), round.dino].slice(-RECENT_DINOS), lastSurprise: round.surprise !== 'none', rounds: memo.rounds + 1 }
}

// ── 時間（秒）──────────────────────────────────────────
/** 恐龍走進來 */
export const WALK_S = 1.4
/** 積木倒下（飛出去落地）＋淡出：設計稿「1.5 秒內結束」 */
export const FALL_MAX_S = 1.5
export const FADE_S = 0.35
/** 開了減少動態：積木不動，只淡出 */
export const STILL_FADE_S = 0.5
/** 塔有幾層以上算「好高」：倒得更壯觀（揚起灰塵、畫面晃一下、恐龍說 What a big crash!） */
export const BIG_ROWS = 5

/** 每一塊怎麼倒（格為單位：dx 往右、dz 往上；rot 度；lift 飛起來多高；delay、dur 秒）。最後一律淡出 */
export interface Fall {
  dx: number
  dz: number
  rot: number
  lift: number
  delay: number
  dur: number
}

/** 可以落在哪裡（格；底板最左邊是 0）：積木的左邊 ≥ min、右邊 ≤ max */
export interface FallBounds {
  min: number
  max: number
}

/** 固定種子的亂數：同一座塔、同一種推法每次倒得一樣（測試穩定） */
export function seeded(seed: number) {
  let a = seed >>> 0 || 1
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 一座塔的種子：積木的位置和大小決定（同一座塔重來一次倒法一樣） */
export const towerSeed = (bricks: readonly Pick<Brick, 'x' | 'z' | 'w'>[]) => bricks.reduce((h, b) => (Math.imul(h ^ (b.x * 31 + b.z * 17 + b.w * 7 + 1), 0x9e3779b1) >>> 0) || 1, 2166136261)

export const rowsOf = (bricks: readonly Pick<Brick, 'z'>[]) => (bricks.length ? Math.max(...bricks.map((b) => b.z)) + 1 : 0)

/**
 * 每一塊怎麼倒：恐龍站在塔的右邊，塔往左倒（坐下的往兩邊噴）。越高的塊飛得越遠、越晚落地，塔越高倒得越壯觀。
 * 落點夾在 bounds 裡（不飛出畫面）；全部在 FALL_MAX_S − FADE_S 內落地，之後淡出。
 * still（減少動態）：每一塊都不動，只淡出。
 */
export function fallPlan(bricks: readonly Pick<Brick, 'x' | 'z' | 'w'>[], style: Style, bounds: FallBounds, still = false, seed = towerSeed(bricks)): Fall[] {
  if (still) return bricks.map(() => ({ dx: 0, dz: 0, rot: 0, lift: 0, delay: 0, dur: 0 }))
  const r = seeded(seed)
  const H = Math.max(1, rowsOf(bricks))
  const x0 = Math.min(...bricks.map((b) => b.x))
  const x1 = Math.max(...bricks.map((b) => b.x + b.w))
  const mid = (x0 + x1) / 2
  const land = FALL_MAX_S - FADE_S
  // 高的塔多花一點時間倒（看起來更壯觀），還是一定在 land 秒內落地
  const flight = 0.6 + 0.18 * Math.min(1, H / 9)
  return bricks.map((b) => {
    const cx = b.x + b.w / 2
    const h = b.z + 0.5
    const dir = style === 'sit' ? (cx < mid ? -1 : cx > mid ? 1 : r() < 0.5 ? -1 : 1) : -1
    // 像一根柱子倒下去：離地越高，落點離塔越遠
    const pivot = dir < 0 ? x0 : x1
    const reach = style === 'tail' ? 0.7 : style === 'sneeze' || style === 'honk' ? 1.25 : style === 'sit' ? 0.8 : 1
    let nx = pivot + dir * (h * reach + 0.3 + r() * 0.9) - b.w / 2
    nx = Math.max(bounds.min, Math.min(bounds.max - b.w, nx))
    // 落地：疊成矮矮的一堆（0～0.6 格高）
    const nz = r() * 0.6
    const spin = style === 'sneeze' || style === 'honk' ? 160 + r() * 200 : style === 'sit' ? 60 + r() * 200 : style === 'tail' ? 15 + r() * 45 : 70 + r() * 50
    const lift = style === 'sneeze' || style === 'honk' ? 1 + h * 0.25 + r() * 0.8 : style === 'sit' ? 1.4 + r() * 1.2 : style === 'tail' ? 0.1 : 0.3 + r() * 0.4
    // 上面的先動（塔從上面開始倒），最多晚 0.25 秒
    const delay = Math.min(0.25, ((H - 1 - b.z) / H) * 0.12 + r() * 0.1)
    const dur = Math.min(land - delay, flight + r() * 0.12)
    return { dx: nx - b.x, dz: nz - b.z, rot: dir * spin, lift, delay, dur }
  })
}

/** 全部落地＋淡出完要多久（秒） */
export const fallTotal = (plan: readonly Fall[], still = false) => (still ? STILL_FADE_S : Math.max(0, ...plan.map((f) => f.delay + f.dur)) + FADE_S)

// ── 恐龍的動作 ───────────────────────────────────────────
/**
 * 一個動作：先擺好姿勢（windup，一邊說話一邊停著），再一下子推（hit）。
 * x、y 是恐龍寬、高的倍數（負的 x 往塔那邊）；impact 是 hit 進行到幾成時塔開始倒。
 */
export interface Move {
  windup: { x: number; y: number; rotate: number; scaleX: number; scaleY: number }
  hit: { x: number[]; y: number[]; rotate: number[]; scaleX: number[]; scaleY: number[] }
  hitS: number
  impact: number
}
const pose = (x = 0, y = 0, rotate = 0, scaleX = 1, scaleY = 1) => ({ x, y, rotate, scaleX, scaleY })
export const MOVES: Record<Style, Move> = {
  // 暴龍：往後仰、大吼一聲，往前一探
  roar: { windup: pose(0.04, 0, 7, 1, 1.04), hit: { x: [0.04, -0.06, 0], y: [0, 0, 0], rotate: [7, -6, 0], scaleX: [1, 1, 1], scaleY: [1.04, 0.96, 1] }, hitS: 0.6, impact: 0.4 },
  // 三角龍：往後退一步，低頭衝過去頂一下
  charge: { windup: pose(0.12, 0, 4), hit: { x: [0.12, -0.32, -0.26, 0], y: [0, 0, 0, 0], rotate: [4, -8, -2, 0], scaleX: [1, 1, 1, 1], scaleY: [1, 1, 1, 1] }, hitS: 0.8, impact: 0.35 },
  // 腕龍：吸氣（仰頭）……哈啾！
  sneeze: { windup: pose(0.03, 0, 9, 1, 1.05), hit: { x: [0.03, -0.05, 0], y: [0, 0.02, 0], rotate: [9, -10, 0], scaleX: [1, 1, 1], scaleY: [1.05, 0.94, 1] }, hitS: 0.55, impact: 0.35 },
  // 劍龍：跳起來、一屁股坐下（砰）
  sit: { windup: pose(0, 0, 0, 1.04, 0.92), hit: { x: [0, -0.22, -0.26, 0], y: [0, -0.45, 0.02, 0], rotate: [0, 6, 0, 0], scaleX: [1.04, 0.97, 1.08, 1], scaleY: [0.92, 1.06, 0.86, 1] }, hitS: 0.95, impact: 0.55 },
  // 甲龍：轉身，尾巴的錘子甩過去（左右翻面）
  tail: { windup: pose(-0.05, 0, 0, -1, 1), hit: { x: [-0.05, -0.18, -0.12, 0], y: [0, 0, 0, 0], rotate: [0, -14, 10, 0], scaleX: [-1, -1, -1, 1], scaleY: [1, 1, 1, 1] }, hitS: 0.95, impact: 0.35 },
  // 副櫛龍：頭上的冠是喇叭，嘟——吹倒
  honk: { windup: pose(0.02, 0, 5, 1, 1.06), hit: { x: [0.02, -0.04, 0], y: [0, 0, 0], rotate: [5, -4, 0], scaleX: [1, 1, 1], scaleY: [1.06, 0.95, 1] }, hitS: 0.6, impact: 0.3 },
}

// ── 版面 ──────────────────────────────────────────────
/** 恐龍的圖：著色本座標（340×245 的框，地面 y 245），四周留一點邊 */
export const DINO_VIEW = { x: -6, y: -10, w: 352, h: 262 }
/** 停在作品上時右邊那一欄（draw/tools.css 的 .draw-home-col：right 14px、寬 2×92+34）：恐龍不能擋到 */
export const CHOICES_W = 14 + 2 * 92 + 34

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

/**
 * 恐龍站哪裡（作答區的 px）：平板橫向在底板右邊、右邊那一欄（再蓋一個／回首頁）的左邊，腳踩在地面上；
 * 手機直式在底板下面（只要求不跑版）。寶寶是 0.55 倍，站在靠塔那一側。
 */
export function dinoBox(g: { w: number; h: number; portrait: boolean; board: Box; gy: number }): { dino: Box; baby: Box } {
  const ratio = DINO_VIEW.h / DINO_VIEW.w
  const gap = 12
  let left: number
  let right: number
  let foot: number
  let maxH: number
  if (!g.portrait) {
    left = g.board.x + g.board.w + gap
    right = g.w - CHOICES_W - gap
    foot = g.gy
    maxH = Math.min(g.h * 0.5, 320)
  } else {
    left = gap
    right = g.w - CHOICES_W - gap
    if (right - left < 140) right = g.w - gap
    foot = Math.min(g.h - gap, g.board.y + g.board.h + g.h * 0.3)
    maxH = Math.min(g.h * 0.28, foot - (g.board.y + g.board.h) - gap)
  }
  const w = Math.max(60, Math.min(right - left, maxH / ratio))
  const h = w * ratio
  const dino = { x: left + (right - left - w) / 2, y: foot - h, w, h }
  const bw = w * 0.55
  const bh = h * 0.55
  const baby = { x: dino.x, y: foot - bh, w: bw, h: bh }
  return { dino, baby }
}

/** 寶寶叫媽媽來以後，坐到媽媽背上（媽媽的框裡的位置） */
export const babyOnBack = (mom: Box): Box => ({ x: mom.x + mom.w * 0.38, y: mom.y + mom.h * 0.02, w: mom.w * 0.42, h: mom.h * 0.42 })

// ── 台詞（./lines.ts 登記）──────────────────────────────────
export const STYLE_LINE: Record<Style, string> = { roar: 'bk.tp.roar', charge: 'bk.tp.charge', sneeze: 'bk.tp.sneeze', sit: 'bk.tp.sit', tail: 'bk.tp.tail', honk: 'bk.tp.honk' }
/** 倒完說的：高的塔一定是 big，其他兩句輪流 */
export const endLine = (rows: number, r: () => number = Math.random) => (rows >= BIG_ROWS ? 'bk.tp.big' : r() < 0.5 ? 'bk.tp.oops' : 'bk.tp.fun')
export const TOPPLE_LINE_KEYS = [
  'bk.tp.hi',
  ...Object.values(STYLE_LINE),
  'bk.tp.big',
  'bk.tp.oops',
  'bk.tp.fun',
  'bk.tp.baby.push',
  'bk.tp.baby.mom',
  'bk.tp.mom',
  'bk.tp.hic',
  'bk.tp.giggle',
] as const

// ── 作答紀錄 ─────────────────────────────────────────────
export const TOPPLE_GAME = 'logic-topple'
export const TOPPLE_SKILL = 'topple:play'
/** 兩個人玩（T-196 你一下、我一下） */
export const TOPPLE_TWO_SKILL = 'topple:two'

/** 一輪一筆：玩了什麼（哪隻恐龍、怎麼推、有沒有驚喜、塔多大）、玩多久（蓋了多久、推倒花了多久）。沒有對錯 */
/**
 * 一輪一筆。two（T-196 你一下、我一下）：skill 換成 topple:two，metrics 多記 players: 2、換了幾次（turns）；
 * 一個人玩的紀錄跟 T-185 一模一樣。
 */
export function toppleAttempt(a: { dino: string; surprise: Surprise; bricks: number; rows: number; buildMs: number; toppleMs: number; taps: number; two?: { turns: number } }): AttemptInput {
  return {
    station: 'logic',
    game: TOPPLE_GAME,
    itemId: a.dino,
    skill: a.two ? TOPPLE_TWO_SKILL : TOPPLE_SKILL,
    phase: 'explore',
    level: 1,
    options: [],
    answer: dinoOf(a.dino).style,
    taps: [],
    firstTryCorrect: true,
    attempts: 1,
    responseMs: Math.max(0, Math.round(a.buildMs + a.toppleMs)),
    hintUsed: false,
    metrics: {
      bricks: a.bricks,
      rows: a.rows,
      buildMs: Math.max(0, Math.round(a.buildMs)),
      toppleMs: Math.max(0, Math.round(a.toppleMs)),
      surprise: a.surprise === 'baby' ? 1 : a.surprise === 'hiccup' ? 2 : 0,
      dinoTaps: a.taps,
      ...(a.two ? { players: 2, turns: Math.max(0, Math.round(a.two.turns)) } : {}),
    },
  }
}
