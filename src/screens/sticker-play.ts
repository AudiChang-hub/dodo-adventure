/**
 * 貼貼樂（T-187，家長 2026-12-15 同意，T-181 設計稿第五節 S1）的純函式：單元測試在 scripts/test-sticker-play.ts。
 * 不 import 資料庫、畫面，只處理「哪一張貼在哪一個場景的哪裡」。
 *
 * - 他拿到的每一張貼紙（lib/achievements 的 album()）不是在場景上，就是在口袋裡：一張都不會少。
 * - 一張貼紙只能貼在一個地方（跟真的貼紙一樣）；貼了可以再移動，也可以拿下來放回口袋。
 * - 場景一開始全部都有（SCENES），不解鎖、不累積、沒有「貼滿幾張」的目標（準則 FB-6）。
 * - 位置存的是場景裡的比例（0～1，貼紙中心點），所以場景放大縮小、換裝置都還在同一個地方。
 */

/** 場景：恐龍谷、馬路、海邊、天空、花園（全部一開始就有） */
export const SCENES = ['dino', 'road', 'beach', 'sky', 'garden'] as const
export type SceneId = (typeof SCENES)[number]
export const isScene = (s: unknown): s is SceneId => typeof s === 'string' && (SCENES as readonly string[]).includes(s)

/** 場景的長寬比（寬 ÷ 高）：畫面和存的位置都照這個比例 */
export const SCENE_RATIO = 16 / 9
/** 貼紙在場景上的大小：場景寬度的幾分之幾（平板上約 110 px，≥ 準則 TOUCH-1 的主要選項 112 px 上下） */
export const STICKER_W = 0.12

/** 貼在場景上的一張：key 是貼紙本裡那一張的 key（OwnedSticker.key），x、y 是中心點在場景裡的比例，z 越大越上面 */
export interface Placed {
  key: string
  scene: SceneId
  x: number
  y: number
  z: number
  /** 貼上去（或最後一次移動）的時間 */
  at: number
}

/** 存在 kv 的 stickerPlay：貼了什麼、他看過哪些貼紙（新拿到的在口袋裡亮一下）、上次在哪個場景 */
export interface Board {
  v: 1
  placed: Placed[]
  /** 口袋裡已經看過的貼紙 key：不在裡面的是新拿到的 */
  known: string[]
  scene: SceneId
}

export const emptyBoard = (known: string[] = []): Board => ({ v: 1, placed: [], known, scene: SCENES[0] })

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))
const num = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)

/**
 * 讀存起來的資料（kv 的 stickerPlay）。沒有（第一次打開貼貼樂，T-187 以前的舊資料都是這樣）或壞掉的：空的場景，
 * 而且 owned 裡的貼紙都算看過（不會一打開十幾張一起亮）。壞掉的單筆丟掉、其他的留著。
 */
export function parseBoard(saved: unknown, owned: readonly string[]): Board {
  if (!saved || typeof saved !== 'object') return emptyBoard([...owned])
  const s = saved as Partial<Board>
  const placed: Placed[] = []
  const seen = new Set<string>()
  for (const p of Array.isArray(s.placed) ? s.placed : []) {
    if (!p || typeof p.key !== 'string' || seen.has(p.key) || !isScene(p.scene) || !num(p.x) || !num(p.y)) continue
    seen.add(p.key)
    placed.push({ key: p.key, scene: p.scene, x: clamp01(p.x), y: clamp01(p.y), z: num(p.z) ? p.z : 0, at: num(p.at) ? p.at : 0 })
  }
  const known = Array.isArray(s.known) ? s.known.filter((k): k is string => typeof k === 'string') : [...owned]
  return { v: 1, placed, known, scene: isScene(s.scene) ? s.scene : SCENES[0] }
}

/**
 * 跟他現在有的貼紙對齊：場景上的貼紙如果已經不在貼紙本裡（重置學習進度、資料被清掉），就拿掉；
 * 有的貼紙一張都不動。回傳同一個物件表示沒有變。
 */
export function reconcile(board: Board, owned: readonly string[]): Board {
  const have = new Set(owned)
  const placed = board.placed.filter((p) => have.has(p.key))
  return placed.length === board.placed.length ? board : { ...board, placed }
}

/** 口袋：還沒貼上去的貼紙。list 照畫面的順序（最新的在前面）；新拿到的（不在 known 裡）排最前面 */
export function pocketOf<T extends { key: string }>(list: readonly T[], board: Board): T[] {
  const on = new Set(board.placed.map((p) => p.key))
  const known = new Set(board.known)
  const left = list.filter((s) => !on.has(s.key))
  return [...left.filter((s) => !known.has(s.key)), ...left.filter((s) => known.has(s.key))]
}

/** 新拿到、還沒在口袋裡看過的貼紙 */
export function freshOf<T extends { key: string }>(list: readonly T[], board: Board): Set<string> {
  const known = new Set(board.known)
  return new Set(list.filter((s) => !known.has(s.key)).map((s) => s.key))
}

/** 看過了：口袋裡的貼紙都記成 known（下次打開就不亮） */
export function markKnown(board: Board, keys: readonly string[]): Board {
  const known = new Set(board.known)
  const add = keys.filter((k) => !known.has(k))
  return add.length ? { ...board, known: [...board.known, ...add] } : board
}

/** 某個場景上的貼紙，照 z 由下到上 */
export const onScene = (board: Board, scene: SceneId): Placed[] => board.placed.filter((p) => p.scene === scene).sort((a, b) => a.z - b.z)

/** 貼上去（從口袋）或移動（已經在場景上的）：放在最上面。位置超出場景的拉回邊上 */
export function place(board: Board, key: string, scene: SceneId, x: number, y: number, at = Date.now()): Board {
  const z = board.placed.reduce((m, p) => Math.max(m, p.z), 0) + 1
  const rest = board.placed.filter((p) => p.key !== key)
  return { ...board, placed: [...rest, { key, scene, x: clamp01(x), y: clamp01(y), z, at }] }
}

/** 拿下來放回口袋 */
export function unplace(board: Board, key: string): Board {
  const placed = board.placed.filter((p) => p.key !== key)
  return placed.length === board.placed.length ? board : { ...board, placed }
}

/** 換場景（記住，下次打開還在這一頁） */
export const showScene = (board: Board, scene: SceneId): Board => (board.scene === scene ? board : { ...board, scene })

// ── 座標 ─────────────────────────────────────────────────────
export interface Box {
  left: number
  top: number
  width: number
  height: number
}

/**
 * 手指在畫面上的位置（clientX／clientY）→ 場景裡的比例。
 * box 一定要用場景當下的 getBoundingClientRect()：它已經算進了容器的縮放、transform、捲動，
 * 不能自己用 offsetLeft／offsetTop 或寫死的版面數字去算（T-178 積木對不準就是這一類）。
 */
export function toScene(clientX: number, clientY: number, box: Box): { x: number; y: number } {
  return { x: (clientX - box.left) / box.width, y: (clientY - box.top) / box.height }
}

/** 場景裡的比例 → 畫面上的位置（測試、示範的手指用） */
export function fromScene(x: number, y: number, box: Box): { x: number; y: number } {
  return { x: box.left + x * box.width, y: box.top + y * box.height }
}

/** 手指在不在這個框裡（邊上 pad px 也算） */
export function inside(clientX: number, clientY: number, box: Box, pad = 0): boolean {
  return clientX >= box.left - pad && clientX <= box.left + box.width + pad && clientY >= box.top - pad && clientY <= box.top + box.height + pad
}

/** 放開的地方：場景上 → 貼在那裡；口袋上 → 放回口袋；其他地方（拖到一半放手、拖到場景外面）→ 回到原來的地方 */
export type Drop = 'scene' | 'pocket' | 'back'
export function dropOf(clientX: number, clientY: number, scene: Box, pocket: Box | null): Drop {
  if (inside(clientX, clientY, scene)) return 'scene'
  if (pocket && inside(clientX, clientY, pocket, 12)) return 'pocket'
  return 'back'
}

/** 按下去之後手指移動超過這麼遠就是在拖（再少的當成點一下） */
export const DRAG_SLOP_PX = 10
/** 口袋裡的貼紙：往上拖超過這麼遠才拿起來（左右滑是在捲口袋） */
export const LIFT_PX = 14

/** 口袋裡按下去之後的移動：拿起來（往上，而且比左右多）、還不知道、或是在捲口袋（左右） */
export function pocketGesture(dx: number, dy: number): 'lift' | 'wait' | 'scroll' {
  if (-dy >= LIFT_PX && -dy > Math.abs(dx)) return 'lift'
  if (Math.abs(dx) >= LIFT_PX && Math.abs(dx) > -dy) return 'scroll'
  return 'wait'
}

// ── 給之後看資料的紀錄 ─────────────────────────────────────────
/** 這一趟在貼紙本做了什麼（離開時寫一筆作答紀錄，phase: explore，不算熟練） */
export interface Visit {
  /** 從口袋貼上去幾張 */
  placed: number
  /** 在場景上移動幾次 */
  moved: number
  /** 拿下來放回口袋幾次 */
  removed: number
  /** 點場景上的貼紙（看它動、聽名字）幾下 */
  taps: number
  /** 拖到一半放手（回到原來的地方）幾次 */
  dropped: number
  /** 看了幾個場景（含一進來的那個） */
  scenes: Set<SceneId>
}

export const newVisit = (scene: SceneId): Visit => ({ placed: 0, moved: 0, removed: 0, taps: 0, dropped: 0, scenes: new Set([scene]) })

/** 作答紀錄的 metrics：數字就好 */
export function visitMetrics(v: Visit, ms: number, board: Board, owned: number): Record<string, number> {
  return {
    sec: Math.round(ms / 1000),
    placed: v.placed,
    moved: v.moved,
    removed: v.removed,
    taps: v.taps,
    dropped: v.dropped,
    scenes: v.scenes.size,
    owned,
    onScene: board.placed.length,
  }
}
