// 挖恐龍化石（T-186，T-181 設計稿點子 B，家長 2026-12-15 同意）：純函式，scripts/test-fossil.ts 直接測；畫面在 ./Fossil.tsx。
//
// 玩法：一片沙地，點哪裡、刷哪裡，那裡的沙就挖開一小塊；挖到骨頭「叮」一聲。骨頭全部挖出來以後，一塊一塊飛到一起拼成骨架
// （自動的，不是拼圖），骨架長出肉和顏色變成恐龍，吼一聲、走一走，最後趴下睡覺（這一局結束，不自動接下一局）。
// 沒有對錯、沒有級數、不數數、不出字母（設計稿 1-4）。作答紀錄用自己的 game id、phase 記 explore，不接進熟練判斷（lib/concept.ts）。
//
// 每次的變化（設計稿點子 B「每次玩多久、為什麼不膩」）：
// - 恐龍 8 種（著色本 draw/pictures-dino.ts 的輪廓，拆成 5～6 塊骨頭），不跟最近 4 次一樣。
// - 地點輪流：沙漠、海邊、雪地、恐龍蛋窩。
// - 偶爾（約 3 次 1 次，不連續兩次）沙裡多埋一樣別的：一顆蛋孵出小恐龍、一隻小螃蟹（只在海邊）、一個古老的輪子。事先不說、不固定給（準則 FB-6）。
// 不做化石收集冊、不記「挖到幾隻」（設計稿地雷：那是成長系統、固定獎品）。
import { SPECIES, type DinoSpecies } from '../draw/pictures-dino'

export const FOSSIL_GAME = 'logic-fossil'
export const FOSSIL_SKILL = 'fossil:dig'
/** 沒有對錯的玩法（lib/db.ts 的 Phase）：不更新熟練度、不算進 lib/concept.ts */
export const FOSSIL_PHASE = 'explore' as const

// ── 恐龍 ─────────────────────────────────────────────────

export interface FossilDino {
  id: string
  /** 念的英文名字（App 念，畫面不放字） */
  en: string
  /** 給家長看的中文（作答紀錄） */
  zh: string
  /** 骨頭：每一塊是幾個部位（著色本輪廓的 region id）；每個部位剛好在一塊裡 */
  bones: string[][]
  /** 顏色：身體、肚子、特徵（背板、角、帆、頭冠） */
  color: { main: string; belly: string; accent: string }
}

const LEGS2 = ['legA', 'legB']

/** 8 種恐龍。翼龍不是恐龍、副櫛龍頭冠太細（骨頭太小不好挖），不放 */
export const FOSSIL_DINOS: readonly FossilDino[] = [
  { id: 'trex', en: 'T-rex', zh: '暴龍', bones: [['head'], ['neck', 'arm'], ['body', 'belly'], ['tail'], LEGS2], color: { main: '#7DB46C', belly: '#E9D98B', accent: '#5E9152' } },
  { id: 'long', en: 'Brachiosaurus', zh: '腕龍', bones: [['neck', 'head'], ['body'], ['tail'], ['legA', 'legB'], ['legC', 'legD']], color: { main: '#8DB2DA', belly: '#C9DCF0', accent: '#6C93BF' } },
  { id: 'trike', en: 'Triceratops', zh: '三角龍', bones: [['frill', 'head', 'horn1', 'horn2', 'horn3'], ['body'], ['tail'], ['legA', 'legB'], ['legC', 'legD']], color: { main: '#E8A15A', belly: '#F3CE95', accent: '#E7C35A' } },
  { id: 'stego', en: 'Stegosaurus', zh: '劍龍', bones: [['plate0', 'plate1', 'plate2', 'plate3'], ['tail', 'spike1', 'spike2'], ['body'], ['legA', 'legB'], ['legC', 'legD'], ['neck', 'head']], color: { main: '#9C8BC9', belly: '#CDC2E6', accent: '#E77E6A' } },
  { id: 'anky', en: 'Ankylosaurus', zh: '甲龍', bones: [['tail', 'club'], ['legA', 'legB'], ['body', 'spot1', 'spot2', 'spot3', 'spot4'], ['legC', 'legD'], ['head']], color: { main: '#C4A06A', belly: '#E3CDA2', accent: '#8F7048' } },
  { id: 'spino', en: 'Spinosaurus', zh: '棘龍', bones: [['sail'], ['tail'], LEGS2, ['body', 'belly', 'arm'], ['neck', 'head']], color: { main: '#5FA8A0', belly: '#BFE0D8', accent: '#E57D6E' } },
  { id: 'raptor', en: 'Velociraptor', zh: '迅猛龍', bones: [['tail'], LEGS2, ['body'], ['neck', 'arm'], ['head', 'feather']], color: { main: '#D98E73', belly: '#F1C6AF', accent: '#E7C35A' } },
  { id: 'pachy', en: 'Pachycephalosaurus', zh: '腫頭龍', bones: [['tail'], LEGS2, ['body', 'belly'], ['neck', 'arm'], ['head', 'dome']], color: { main: '#B98FCB', belly: '#E3CDEB', accent: '#F0D08A' } },
]

/** 著色本的輪廓（部位的路徑、眼睛） */
export function speciesOf(id: string): DinoSpecies {
  const s = SPECIES.find((d) => d.id === id)
  if (!s) throw new Error(`沒有這種恐龍：${id}`)
  return s
}

/** 部位塗什麼顏色：特徵（背板、角、帆、頭冠、尾巴的錘、斑點）、肚子、其他是身體；角是骨頭白 */
export function partColor(d: FossilDino, part: string): string {
  if (/^horn|^spike/.test(part)) return '#F6EEDC'
  if (part === 'belly') return d.color.belly
  if (/^plate|^spot|sail|frill|feather|dome|club|crest/.test(part)) return d.color.accent
  return d.color.main
}

// ── 路徑的外框（不精確但一定包得住：控制點、弧線的半徑都算進去） ──

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

/** 一條 SVG 路徑（M L H V C Q A Z，大小寫都可以）的外框 */
export function pathBox(d: string): Box {
  const toks = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? []
  let i = 0
  let cmd = ''
  let x = 0
  let y = 0
  let sx = 0
  let sy = 0
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  const add = (px: number, py: number) => {
    x0 = Math.min(x0, px)
    y0 = Math.min(y0, py)
    x1 = Math.max(x1, px)
    y1 = Math.max(y1, py)
  }
  const num = () => Number(toks[i++])
  while (i < toks.length) {
    if (/[a-zA-Z]/.test(toks[i])) cmd = toks[i++]
    const rel = cmd === cmd.toLowerCase()
    const C = cmd.toUpperCase()
    if (C === 'Z') {
      x = sx
      y = sy
      continue
    }
    if (C === 'M' || C === 'L') {
      const nx = num() + (rel ? x : 0)
      const ny = num() + (rel ? y : 0)
      x = nx
      y = ny
      if (C === 'M') {
        sx = x
        sy = y
        cmd = rel ? 'l' : 'L'
      }
      add(x, y)
    } else if (C === 'H') {
      x = num() + (rel ? x : 0)
      add(x, y)
    } else if (C === 'V') {
      y = num() + (rel ? y : 0)
      add(x, y)
    } else if (C === 'C' || C === 'Q') {
      const n = C === 'C' ? 3 : 2
      for (let k = 0; k < n; k++) {
        const px = num() + (rel ? x : 0)
        const py = num() + (rel ? y : 0)
        add(px, py)
        if (k === n - 1) {
          x = px
          y = py
        }
      }
    } else if (C === 'A') {
      const rx = Math.abs(num())
      const ry = Math.abs(num())
      i += 3
      const nx = num() + (rel ? x : 0)
      const ny = num() + (rel ? y : 0)
      // 弧線最遠到兩端中點外一個半徑
      const mx = (x + nx) / 2
      const my = (y + ny) / 2
      add(mx - rx, my - ry)
      add(mx + rx, my + ry)
      x = nx
      y = ny
      add(x, y)
    } else {
      i++
    }
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

export function unionBox(bs: readonly Box[]): Box {
  const x0 = Math.min(...bs.map((b) => b.x))
  const y0 = Math.min(...bs.map((b) => b.y))
  const x1 = Math.max(...bs.map((b) => b.x + b.w))
  const y1 = Math.max(...bs.map((b) => b.y + b.h))
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

/** 一塊骨頭在恐龍框裡的外框（恐龍框：x 0～340、地面 y 245） */
export function boneBox(d: FossilDino, bone: number): Box {
  const sp = speciesOf(d.id)
  return unionBox(d.bones[bone].map((p) => pathBox(sp.regions.find((r) => r.id === p)!.d)))
}

/** 整隻恐龍的外框 */
export function dinoBox(d: FossilDino): Box {
  return unionBox(d.bones.map((_, k) => boneBox(d, k)))
}

// ── 這一局挑什麼 ───────────────────────────────────────────

export const PLACES = ['desert', 'beach', 'snow', 'nest'] as const
export type Place = (typeof PLACES)[number]
export const SURPRISES = ['egg', 'crab', 'wheel'] as const
export type Surprise = (typeof SURPRISES)[number]

/** 不跟最近幾隻一樣 */
export const RECENT_DINOS = 4
/** 多埋一樣東西的機會（不連續兩次） */
export const SURPRISE_CHANCE = 0.34

export interface FossilState {
  /** 最近挖到的恐龍（新的在後面） */
  recent: string[]
  /** 上一局的地點（PLACES 的序號），-1 是還沒玩過 */
  place: number
  /** 上一局有沒有多埋東西 */
  surprised: boolean
  /** 玩完幾局（只給家長看的紀錄用，孩子看不到） */
  rounds: number
}

export const FRESH: FossilState = { recent: [], place: -1, surprised: false, rounds: 0 }

/** 存起來的進度讀回來（壞掉、舊格式都當新的） */
export function normalizeFossil(v: unknown): FossilState {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<FossilState>
  const ids = new Set(FOSSIL_DINOS.map((d) => d.id))
  return {
    recent: Array.isArray(o.recent) ? o.recent.filter((x): x is string => typeof x === 'string' && ids.has(x)).slice(-RECENT_DINOS) : [],
    place: Number.isInteger(o.place) && (o.place as number) >= -1 && (o.place as number) < PLACES.length ? (o.place as number) : -1,
    surprised: o.surprised === true,
    rounds: Number.isInteger(o.rounds) && (o.rounds as number) >= 0 ? (o.rounds as number) : 0,
  }
}

export interface FossilRound {
  dino: FossilDino
  place: Place
  placeIndex: number
  surprise: Surprise | null
}

/** 挑這一局的恐龍、地點、驚喜 */
export function fossilRound(s: FossilState, rnd: () => number = Math.random): FossilRound {
  const fresh = FOSSIL_DINOS.filter((d) => !s.recent.includes(d.id))
  const pool = fresh.length ? fresh : FOSSIL_DINOS
  const dino = pool[Math.floor(rnd() * pool.length) % pool.length]
  const placeIndex = (s.place + 1) % PLACES.length
  // 螃蟹只在海邊
  const kinds = PLACES[placeIndex] === 'beach' ? SURPRISES : SURPRISES.filter((k) => k !== 'crab')
  const surprise = !s.surprised && rnd() < SURPRISE_CHANCE ? kinds[Math.floor(rnd() * kinds.length) % kinds.length] : null
  return { dino, place: PLACES[placeIndex], placeIndex, surprise }
}

/** 一局開始就記下來（中途離開也算玩過這一隻，下次換別隻） */
export function afterFossil(s: FossilState, r: FossilRound, done: boolean): FossilState {
  return {
    recent: [...s.recent.filter((x) => x !== r.dino.id), r.dino.id].slice(-RECENT_DINOS),
    place: r.placeIndex,
    surprised: r.surprise != null,
    rounds: s.rounds + (done ? 1 : 0),
  }
}

// ── 埋在哪裡 ─────────────────────────────────────────────

/** 一樣埋著的東西：骨頭（bone 是第幾塊）或驚喜 */
export interface Buried {
  kind: 'bone' | 'surprise'
  bone: number
  /** 中心（沙地裡的 px） */
  x: number
  y: number
  /** 轉幾度（骨頭歪歪地埋著；驚喜不轉） */
  rot: number
  /** 畫出來的寬、高（px，沒轉之前） */
  w: number
  h: number
}

/** 沙地裡不埋東西的邊（px）：上下左右，下緣多留一點（手腕會靠在那裡，TOUCH-5） */
export function safeArea(W: number, H: number): Box {
  const m = Math.max(20, Math.min(W, H) * 0.05)
  const bottom = Math.max(m, H * 0.1)
  return { x: m, y: m, w: W - 2 * m, h: H - m - bottom }
}

/** 驚喜的東西在恐龍框裡多大（跟骨頭同一個比例尺） */
export const SURPRISE_SIZE = { w: 70, h: 64 }

/** 轉過之後的外框寬高 */
export function rotated(w: number, h: number, deg: number) {
  const r = (Math.abs(deg) * Math.PI) / 180
  return { w: Math.abs(w * Math.cos(r)) + Math.abs(h * Math.sin(r)), h: Math.abs(w * Math.sin(r)) + Math.abs(h * Math.cos(r)) }
}

/** 最大轉幾度 */
export const MAX_ROT = 16

/**
 * 把骨頭（和驚喜）埋進沙地：沙地分成幾格（平板橫的 3×2，直的 2×3），一格最多一樣，打亂順序、格子裡再偏一點。
 * 每一塊骨頭用同一個比例尺（拼起來的大小關係看得出來），最大的那塊放得進一格；放大到看得清楚，但不超過 maxScale。
 * 回傳比例尺（px／恐龍框的一單位）和每一樣的位置。
 */
export function buryLayout(W: number, H: number, d: FossilDino, surprise: boolean, rnd: () => number = Math.random, maxScale = 2.2): { scale: number; items: Buried[] } {
  const area = safeArea(W, H)
  const n = d.bones.length + (surprise ? 1 : 0)
  const landscape = area.w >= area.h
  let cols = landscape ? 3 : 2
  let rows = landscape ? 2 : 3
  while (cols * rows < n) {
    if (landscape) cols++
    else rows++
  }
  const cw = area.w / cols
  const ch = area.h / rows
  const boxes = d.bones.map((_, k) => boneBox(d, k))
  const sizes = [...boxes.map((b) => ({ w: b.w, h: b.h })), ...(surprise ? [SURPRISE_SIZE] : [])]
  // 最壞的情況（轉到最大）也放得進一格的 86%
  const fit = Math.min(...sizes.map((s) => {
    const r = rotated(s.w, s.h, MAX_ROT)
    return Math.min((cw * 0.86) / r.w, (ch * 0.86) / r.h)
  }))
  const scale = Math.min(maxScale, fit)
  // 格子打亂
  const cells = Array.from({ length: cols * rows }, (_, k) => k)
  for (let k = cells.length - 1; k > 0; k--) {
    const j = Math.floor(rnd() * (k + 1)) % (k + 1)
    ;[cells[k], cells[j]] = [cells[j], cells[k]]
  }
  const items: Buried[] = sizes.map((s, k) => {
    const isBone = k < d.bones.length
    const rot = isBone ? Math.round((rnd() * 2 - 1) * MAX_ROT) : 0
    const w = s.w * scale
    const h = s.h * scale
    const r = rotated(w, h, rot)
    const c = cells[k]
    const cx = area.x + (c % cols) * cw + cw / 2
    const cy = area.y + Math.floor(c / cols) * ch + ch / 2
    // 格子裡還有多少空間可以偏
    const jx = Math.max(0, (cw - r.w) / 2 - 4)
    const jy = Math.max(0, (ch - r.h) / 2 - 4)
    return { kind: isBone ? 'bone' : 'surprise', bone: isBone ? k : -1, x: cx + (rnd() * 2 - 1) * jx, y: cy + (rnd() * 2 - 1) * jy, rot, w, h }
  })
  return { scale, items }
}

/** 埋著的東西轉過之後的外框（px） */
export function itemBox(it: Buried): Box {
  const r = rotated(it.w, it.h, it.rot)
  return { x: it.x - r.w / 2, y: it.y - r.h / 2, w: r.w, h: r.h }
}

/** 算「挖出來了沒」看的中間那一塊：外框往內縮（骨頭的形狀不是方的，四個角多半是沙） */
export function coreBox(it: Buried): Box {
  const b = itemBox(it)
  const k = 0.22
  return { x: b.x + b.w * k, y: b.y + b.h * k, w: b.w * (1 - 2 * k), h: b.h * (1 - 2 * k) }
}

// ── 挖沙 ─────────────────────────────────────────────────

/** 挖開的地方記在一張粗格子上（一格幾 px） */
export const CELL = 10

export interface DigGrid {
  cols: number
  rows: number
  cleared: Uint8Array
}

export function digGrid(W: number, H: number): DigGrid {
  const cols = Math.max(1, Math.ceil(W / CELL))
  const rows = Math.max(1, Math.ceil(H / CELL))
  return { cols, rows, cleared: new Uint8Array(cols * rows) }
}

/** 一次挖多大（半徑 px）：照沙地大小，平板橫向約 50 px（一根手指頭再大一圈） */
export function digRadius(W: number, H: number) {
  return Math.max(32, Math.min(W, H) * 0.08)
}

/** 在 (x, y) 挖一個半徑 r 的洞：回傳新挖開的格子（序號） */
export function digAt(g: DigGrid, x: number, y: number, r: number): number[] {
  const out: number[] = []
  const c0 = Math.max(0, Math.floor((x - r) / CELL))
  const c1 = Math.min(g.cols - 1, Math.floor((x + r) / CELL))
  const r0 = Math.max(0, Math.floor((y - r) / CELL))
  const r1 = Math.min(g.rows - 1, Math.floor((y + r) / CELL))
  for (let row = r0; row <= r1; row++)
    for (let col = c0; col <= c1; col++) {
      const i = row * g.cols + col
      if (g.cleared[i]) continue
      const cx = col * CELL + CELL / 2
      const cy = row * CELL + CELL / 2
      if ((cx - x) ** 2 + (cy - y) ** 2 <= r * r) {
        g.cleared[i] = 1
        out.push(i)
      }
    }
  return out
}

/** 挖開一整塊方形（骨頭挖出來了：上面剩下的沙自己掉開） */
export function clearBox(g: DigGrid, b: Box): number[] {
  const out: number[] = []
  const c0 = Math.max(0, Math.floor(b.x / CELL))
  const c1 = Math.min(g.cols - 1, Math.floor((b.x + b.w) / CELL))
  const r0 = Math.max(0, Math.floor(b.y / CELL))
  const r1 = Math.min(g.rows - 1, Math.floor((b.y + b.h) / CELL))
  for (let row = r0; row <= r1; row++)
    for (let col = c0; col <= c1; col++) {
      const i = row * g.cols + col
      if (!g.cleared[i]) {
        g.cleared[i] = 1
        out.push(i)
      }
    }
  return out
}

/** 一塊方形裡挖開了多少（0～1；格子中心在方形裡的才算） */
export function clearedFrac(g: DigGrid, b: Box): number {
  let n = 0
  let k = 0
  const c0 = Math.max(0, Math.ceil(b.x / CELL - 0.5))
  const c1 = Math.min(g.cols - 1, Math.floor((b.x + b.w) / CELL - 0.5))
  const r0 = Math.max(0, Math.ceil(b.y / CELL - 0.5))
  const r1 = Math.min(g.rows - 1, Math.floor((b.y + b.h) / CELL - 0.5))
  for (let row = r0; row <= r1; row++)
    for (let col = c0; col <= c1; col++) {
      n++
      if (g.cleared[row * g.cols + col]) k++
    }
  return n ? k / n : 1
}

/** 碰到一點點就「叮」 */
export const TOUCH_FRAC = 0.05
/** 中間那一塊挖開四成就算挖出來（剩下的沙自己掉開） */
export const REVEAL_FRAC = 0.4
/** 連續挖了這麼多下都沒碰到還沒挖出來的東西：最近的那一樣自己露出一點點 */
export const ASSIST_EVERY = 6

/** 一局挖的狀態（畫面和測試共用） */
export interface DigState {
  grid: DigGrid
  items: Buried[]
  /** 每一樣：0 還埋著、1 碰到了（叮過）、2 挖出來了 */
  state: number[]
  /** 每一樣自己露出來幾次了 */
  assists: number[]
  /** 連續沒碰到東西的下數 */
  dry: number
  digs: number
  assistTotal: number
}

export function digState(W: number, H: number, items: Buried[]): DigState {
  return { grid: digGrid(W, H), items, state: items.map(() => 0), assists: items.map(() => 0), dry: 0, digs: 0, assistTotal: 0 }
}

/** 畫面上要擦掉的沙：一個圓（挖一下、自己露出一點）或一塊方形（挖出來了，剩下的沙掉開） */
export type EraseOp = { kind: 'disc'; x: number; y: number; r: number } | { kind: 'box'; box: Box }

/** 挖一下的結果：哪幾樣剛碰到、哪幾樣剛挖出來、有沒有自己露出一點（露出的是哪一樣）、畫面要擦掉哪裡 */
export interface DigEvent {
  touched: number[]
  revealed: number[]
  assisted: number | null
  ops: EraseOp[]
}

const noEvent = (): DigEvent => ({ touched: [], revealed: [], assisted: null, ops: [] })

/** 還沒挖出來的裡面，離 (x, y) 最近的 */
export function nearestHidden(s: DigState, x: number, y: number): number | null {
  let best: number | null = null
  let bd = Infinity
  s.items.forEach((it, k) => {
    if (s.state[k] === 2) return
    const d = (it.x - x) ** 2 + (it.y - y) ** 2
    if (d < bd) {
      bd = d
      best = k
    }
  })
  return best
}

/** 看每一樣挖開了多少：碰到、挖出來（挖出來的把剩下的沙清掉） */
function settle(s: DigState, ev: DigEvent) {
  s.items.forEach((it, k) => {
    if (s.state[k] === 2) return
    const f = clearedFrac(s.grid, coreBox(it))
    if (f >= REVEAL_FRAC) {
      if (s.state[k] === 0) ev.touched.push(k)
      s.state[k] = 2
      const b = itemBox(it)
      clearBox(s.grid, b)
      ev.ops.push({ kind: 'box', box: b })
      ev.revealed.push(k)
    } else if (f >= TOUCH_FRAC && s.state[k] === 0) {
      s.state[k] = 1
      ev.touched.push(k)
    }
  })
}

/**
 * 某一樣自己露出一點：在它中間挖開一圈，一次比一次大（第 1 次 40%、第 2 次 65%、第 3 次一定挖出來）。
 * 發呆提示、一直挖不到東西的時候用。回傳露出的是哪一樣。
 */
export function assist(s: DigState, k: number, ev: DigEvent = noEvent()): DigEvent {
  if (s.state[k] === 2) return ev
  const it = s.items[k]
  const n = s.assists[k]++
  s.assistTotal++
  ev.assisted = k
  if (n >= 2) {
    const b = itemBox(it)
    clearBox(s.grid, b)
    ev.ops.push({ kind: 'box', box: b })
  } else {
    const c = coreBox(it)
    const r = (Math.hypot(c.w, c.h) / 2) * (n === 0 ? 0.4 : 0.65)
    digAt(s.grid, it.x, it.y, r)
    ev.ops.push({ kind: 'disc', x: it.x, y: it.y, r })
  }
  settle(s, ev)
  return ev
}

/** 叮過的東西上面，一次挖開的半徑放大幾倍 */
export const LOOSE = 1.5

const inBox = (b: Box, x: number, y: number) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h

/** 挖一下（點一下、或刷過去的一小段）：r 是半徑 */
export function dig(s: DigState, x: number, y: number, r: number): DigEvent {
  const ev = noEvent()
  s.digs++
  // 已經叮過的東西上面的沙比較鬆：在它上面挖，一次挖開大一點（挖到了就專心挖它，很快挖出來）
  const loose = s.items.some((it, k) => s.state[k] === 1 && inBox(itemBox(it), x, y))
  const rr = loose ? r * LOOSE : r
  const fresh = digAt(s.grid, x, y, rr)
  ev.ops.push({ kind: 'disc', x, y, r: rr })
  // 有沒有挖到還沒挖出來的東西（新挖開的格子落在它的外框裡）
  const hit = fresh.length > 0 && s.items.some((it, k) => {
    if (s.state[k] === 2) return false
    const b = itemBox(it)
    return fresh.some((i) => {
      const cx = (i % s.grid.cols) * CELL + CELL / 2
      const cy = Math.floor(i / s.grid.cols) * CELL + CELL / 2
      return cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h
    })
  })
  settle(s, ev)
  if (hit || ev.touched.length || ev.revealed.length) s.dry = 0
  else if (++s.dry >= ASSIST_EVERY) {
    s.dry = 0
    const k = nearestHidden(s, x, y)
    if (k != null) assist(s, k, ev)
  }
  return ev
}

export const allOut = (s: DigState) => s.state.every((v) => v === 2)

/** 刷過去：兩點之間每隔半個半徑挖一下 */
export function strokePoints(x0: number, y0: number, x1: number, y1: number, r: number): { x: number; y: number }[] {
  const len = Math.hypot(x1 - x0, y1 - y0)
  const n = Math.max(1, Math.ceil(len / (r * 0.5)))
  return Array.from({ length: n }, (_, k) => ({ x: x0 + ((x1 - x0) * (k + 1)) / n, y: y0 + ((y1 - y0) * (k + 1)) / n }))
}

// ── 拼起來 ───────────────────────────────────────────────

/** 結束時右邊那一欄（再挖一次／回首頁，draw/DoneChoices）佔的寬度：恐龍放在它左邊 */
export const DONE_COL = 240

/**
 * 拼好的恐龍放在哪裡、多大：在右邊那一欄的左邊置中，腳踩在沙地 86% 的高度。
 * 回傳恐龍框（0～340 × 0～250）原點在沙地裡的位置和比例尺。
 */
export function assembleFrame(W: number, H: number, d: FossilDino): { ox: number; oy: number; scale: number } {
  const b = dinoBox(d)
  const room = Math.max(W * 0.5, W - DONE_COL)
  const scale = Math.min((room * 0.66) / b.w, (H * 0.62) / b.h)
  const ground = H * 0.86
  const ox = room / 2 - (b.x + b.w / 2) * scale
  const oy = ground - (b.y + b.h) * scale
  return { ox, oy, scale }
}

/** 拼好時每一塊骨頭的中心（沙地裡的 px） */
export function assembledCenter(d: FossilDino, bone: number, f: { ox: number; oy: number; scale: number }) {
  const b = boneBox(d, bone)
  return { x: f.ox + (b.x + b.w / 2) * f.scale, y: f.oy + (b.y + b.h / 2) * f.scale }
}

/** 驚喜最後待的地方：恐龍腳邊左下 */
export function companionAt(W: number, H: number, d: FossilDino) {
  const f = assembleFrame(W, H, d)
  const b = dinoBox(d)
  const x = Math.max(SURPRISE_SIZE.w * f.scale * 0.5 + 8, f.ox + b.x * f.scale - SURPRISE_SIZE.w * f.scale * 0.6)
  return { x, y: H * 0.86 - (SURPRISE_SIZE.h * f.scale) / 2 }
}

// ── 作答紀錄 ─────────────────────────────────────────────

export interface FossilMetrics {
  digs: number
  assists: number
  bones: number
  surprise: number
  place: number
  done: number
  ms: number
}

/**
 * 一局記一筆（lib/record.ts 的 logAttempt 的輸入）：沒有對錯，phase 記 explore（不更新熟練度、lib/concept.ts 不算）。
 * firstTryCorrect 一律 true、attempts 1（沒有「答錯」這回事）；玩了什麼、玩多久、挖了幾下在 metrics。
 */
export function fossilRecord(r: FossilRound, m: FossilMetrics) {
  return {
    station: 'logic' as const,
    game: FOSSIL_GAME,
    itemId: r.dino.id,
    skill: FOSSIL_SKILL,
    phase: FOSSIL_PHASE,
    level: 1,
    options: [] as string[],
    answer: r.dino.id,
    taps: [] as { pick: string; ms: number }[],
    firstTryCorrect: true,
    attempts: 1,
    responseMs: Math.max(0, Math.round(m.ms)),
    hintUsed: m.assists > 0,
    metrics: { digs: m.digs, assists: m.assists, bones: m.bones, surprise: m.surprise, place: m.place, done: m.done },
  }
}
