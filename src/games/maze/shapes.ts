// 迷宮的外形（T-180，家長 2026-12-15：「迷宮不一定要是方形地圖，可以是隨機的圖形」）：只有純函式，scripts/test-puzzle-maze.ts 直接測。
// 做法是遮罩：在格子上蓋一個 3 歲認得的形狀（愛心、魚、房子、恐龍、圓、雲、車子），只有格子中心在形狀裡的格子才挖成迷宮。
// 外形用幾個簡單的圖形拼起來（圓、橢圓、多邊形），判斷「在不在形狀裡」和畫外框都用同一組；畫的時候外框往外推 OUTLINE 格，路一定在框裡。
// 畫法在 ./Maze.tsx 的 Board：先把每一塊描粗邊、再蓋上底色，拼起來的地方看不到接縫，只剩外面一圈清楚的邊。
// 星星試過不做：角太細，同樣大的格子，最高級的星星裡只放得下約 20 格，排不出跟方形一樣長（≥ 20 格）、岔路一樣多的路。

/** 外形：square 是原本的方形（也在輪替裡） */
export type ShapeId = 'square' | 'heart' | 'fish' | 'house' | 'dino' | 'circle' | 'cloud' | 'car'
/** 輪流出的順序（一般迷宮走完一個換下一個；方形也在裡面）。動物、東西、圓圓的岔開排 */
export const SHAPE_ORDER: readonly ShapeId[] = ['square', 'heart', 'fish', 'house', 'dino', 'circle', 'car', 'cloud']
export const SHAPE_IDS = SHAPE_ORDER

type Pt = readonly [number, number]
/** 外形的一塊。deco：只畫、不挖路（恐龍的頭和腳、車子的輪子：路不會走進去，看起來才清楚） */
export type ShapePart = (
  | { k: 'circle'; cx: number; cy: number; r: number }
  | { k: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
  | { k: 'poly'; pts: readonly Pt[] }
) & { deco?: boolean }

interface ShapeDef {
  /** 寬、高（任意單位；放到格子上時縮放、置中） */
  box: Pt
  parts: ShapePart[]
  /** 小地方（恐龍、魚的眼睛，車子的輪子）：畫在沒有路的地方，看得出是什麼；離路太近就不畫 */
  marks?: Mark[]
  /** 平板橫的、寬度有多的時候，最多可以橫向拉長幾倍（圓不拉，太扁就不像了） */
  stretch?: number
}

/** 把幾塊拼起來的外形移到左上角 (0, 0)，算出寬高 */
export interface Mark {
  kind: 'eye' | 'wheel'
  x: number
  y: number
  r: number
  /** 一定畫（畫在沒有格子的地方，例如恐龍抬起來的頭；不管旁邊有沒有路） */
  always?: boolean
}

function def(parts: ShapePart[], more: { marks?: Mark[]; stretch?: number } = {}): ShapeDef {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  const add = (x: number, y: number) => {
    x0 = Math.min(x0, x)
    y0 = Math.min(y0, y)
    x1 = Math.max(x1, x)
    y1 = Math.max(y1, y)
  }
  for (const p of parts) {
    if (p.k === 'circle') add(p.cx - p.r, p.cy - p.r), add(p.cx + p.r, p.cy + p.r)
    else if (p.k === 'ellipse') add(p.cx - p.rx, p.cy - p.ry), add(p.cx + p.rx, p.cy + p.ry)
    else for (const [x, y] of p.pts) add(x, y)
  }
  const moved = parts.map((p): ShapePart => (p.k === 'poly' ? { ...p, pts: p.pts.map(([x, y]) => [x - x0, y - y0] as Pt) } : { ...p, cx: p.cx - x0, cy: p.cy - y0 }))
  return {
    box: [x1 - x0, y1 - y0],
    parts: moved,
    ...(more.marks ? { marks: more.marks.map((m) => ({ ...m, x: m.x - x0, y: m.y - y0 })) } : {}),
    ...(more.stretch ? { stretch: more.stretch } : {}),
  }
}

const rect = (x: number, y: number, w: number, h: number, deco = false): ShapePart => ({
  ...(deco ? { deco } : {}),
  k: 'poly',
  pts: [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ],
})

/** 愛心：經典的參數式（x = 16 sin³t，y = 13 cos t − 5 cos 2t − 2 cos 3t − cos 4t），72 個點 */
function heartPts(): Pt[] {
  const out: Pt[] = []
  for (let i = 0; i < 72; i++) {
    const t = (i / 72) * Math.PI * 2
    const x = 16 * Math.sin(t) ** 3
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)
    out.push([x / 30, -y / 30])
  }
  return out
}

const SHAPES: Record<Exclude<ShapeId, 'square'>, ShapeDef> = {
  circle: def([{ k: 'circle', cx: 0.5, cy: 0.5, r: 0.5 }], { stretch: 1.08 }),
  heart: def([{ k: 'poly', pts: heartPts() }], { stretch: 1.35 }),
  // 魚：身體（橢圓）朝右、尾巴（三角形）在左、背上一片鰭、眼睛
  fish: def(
    [
      { k: 'ellipse', cx: 1.0, cy: 0.5, rx: 0.68, ry: 0.42 },
      {
        k: 'poly',
        pts: [
          [0.48, 0.5],
          [0.0, 0.1],
          [0.12, 0.5],
          [0.0, 0.9],
        ],
      },
      {
        k: 'poly',
        pts: [
          [0.78, 0.14],
          [1.0, 0.0],
          [1.2, 0.12],
        ],
      },
    ],
    { stretch: 1.2, marks: [{ kind: 'eye', x: 1.48, y: 0.4, r: 0.045 }] },
  ),
  // 恐龍（劍龍）：胖胖的身體、背上一排骨板、小小的頭朝右、尾巴往左尖、四隻腳。
  // 身體做得胖（圓角的方塊）、寬高比不超過最高級的框（約 1.8），最高級（7 列）才有跟魚一樣多的格子（T-180 驗收修正）
  dino: def(
    [
      // 身體：圓角的方塊（外框往外推、圓角接起來，看起來是圓滾滾的）
      {
        k: 'poly',
        pts: [
          [0.28, 0.13],
          [1.4, 0.13],
          [1.47, 0.2],
          [1.47, 0.8],
          [1.4, 0.87],
          [0.28, 0.87],
          [0.21, 0.8],
          [0.21, 0.2],
        ],
      },
      // 脖子、頭（朝右）
      {
        k: 'poly',
        pts: [
          [1.4, 0.2],
          [1.62, 0.32],
          [1.62, 0.72],
          [1.4, 0.84],
        ],
      },
      { k: 'ellipse', cx: 1.63, cy: 0.52, rx: 0.13, ry: 0.16 },
      // 抬起來的頭（只畫、不挖路：頭裡沒有格子，眼睛一定看得到）：從胸口往右上伸的脖子、橢圓的頭、往前凸的嘴
      {
        k: 'poly',
        deco: true,
        pts: [
          [1.34, 0.18],
          [1.5, 0.08],
          [1.6, 0.2],
          [1.5, 0.34],
        ],
      },
      { k: 'ellipse', cx: 1.58, cy: 0.13, rx: 0.13, ry: 0.11, deco: true },
      { k: 'ellipse', cx: 1.68, cy: 0.17, rx: 0.08, ry: 0.06, deco: true },
      // 尾巴（往左尖）
      {
        k: 'poly',
        pts: [
          [0.3, 0.2],
          [0.0, 0.56],
          [0.0, 0.68],
          [0.3, 0.86],
        ],
      },
      // 兩對腳（中間空很開，外框往外推了也不會黏成一塊）
      rect(0.38, 0.85, 0.2, 0.15, true),
      rect(1.08, 0.85, 0.2, 0.15, true),
      // 背上的骨板
      ...[0.55, 0.84, 1.13].map(
        (x, i): ShapePart => ({
          k: 'poly',
          deco: true,
          pts: [
            [x - 0.1, 0.15],
            [x, i === 1 ? 0.0 : 0.03],
            [x + 0.1, 0.15],
          ],
        }),
      ),
    ],
    { stretch: 1.25, marks: [{ kind: 'eye', x: 1.61, y: 0.1, r: 0.035, always: true }] },
  ),
  // 房子：三角形屋頂、方方的牆、煙囪。牆做寬、可以拉到 1.4 倍，最高級（7 列）才有跟魚一樣多的格子（T-180 驗收修正）
  house: def([rect(0.07, 0.42, 1.06, 0.58), { k: 'poly', pts: [[0.0, 0.48], [0.6, 0.0], [1.2, 0.48]] }, rect(0.86, 0.04, 0.14, 0.3)], { stretch: 1.4 }),
  // 雲：底下一條胖胖的、上面三個圓圓的鼓包
  cloud: def(
    [
      { k: 'ellipse', cx: 0.85, cy: 0.72, rx: 0.82, ry: 0.27 },
      { k: 'circle', cx: 0.5, cy: 0.56, r: 0.3 },
      { k: 'circle', cx: 0.92, cy: 0.42, r: 0.41 },
      { k: 'circle', cx: 1.3, cy: 0.6, r: 0.3 },
    ],
    { stretch: 1.2 },
  ),
  // 車子：長長的車身、上面的車廂、底下兩個輪子。車身高、寬高比不超過最高級的框（約 1.8），最高級（7 列）才有跟魚一樣多的格子（T-180 驗收修正）
  car: def(
    [
      rect(0.0, 0.3, 1.6, 0.56),
      {
        k: 'poly',
        pts: [
          [0.25, 0.34],
          [0.49, 0.0],
          [1.13, 0.0],
          [1.36, 0.34],
        ],
      },
      { k: 'circle', cx: 0.37, cy: 0.9, r: 0.1, deco: true },
      { k: 'circle', cx: 1.23, cy: 0.9, r: 0.1, deco: true },
    ],
    {
      stretch: 1.25,
      marks: [
        { kind: 'wheel', x: 0.37, y: 0.9, r: 0.075 },
        { kind: 'wheel', x: 1.23, y: 0.9, r: 0.075 },
      ],
    },
  ),
}

/** 外框留多寬（格）：6 列以上（T-158 的大迷宮）留窄一點，格子才不會小於約 70px */
export const padOf = (rows: number) => (rows >= 6 ? 0.12 : 0.22)

/** 一格最大多少 px（3×3 在平板上約 180） */
export const CELL_MAX = 200
/** 橫的時候右邊留給「再一個／難一點／回首頁」那一欄（draw/tools.css 的 .draw-home-col：右 14 ＋ 寬 218） */
export const SIDE_COL = 240
/** 平板橫向（TCL NXTPAPER 11 Plus，1200×786）迷宮的作答區（扣掉上面的列、最下面 2 cm） */
export const TABLET_PLAY = { w: 1200, h: 558 } as const

/**
 * 版面：格子盡量大（最大 CELL_MAX），整個迷宮置中；右邊留給「再一個／回首頁」那一欄。
 * 大迷宮（T-158，最大 10×7）置中會壓到那一欄：改成在那一欄左邊的空間置中（平板上一格約 75px）。
 * w、h 是作答區（.mz-play）的寬高；回傳一格多大（cs）、迷宮的框（bx、by、bw、bh），都是 px。
 */
export function boardLayout(w: number, h: number, cols: number, rows: number) {
  const PAD = padOf(rows)
  const wide = w >= 900
  const avail = wide ? w - SIDE_COL - 16 : w * 0.92
  const cs = Math.max(30, Math.min(CELL_MAX, avail / (cols + PAD * 2), (h - 20) / (rows + PAD * 2)))
  const bw = cs * (cols + PAD * 2)
  const bh = cs * (rows + PAD * 2)
  const bx = wide && (w + bw) / 2 > w - SIDE_COL ? Math.max(8, (w - SIDE_COL - bw) / 2) : (w - bw) / 2
  const by = (h - bh) / 2
  return { cs, bw, bh, bx, by }
}

/** 平板上一格多大（px） */
export const tabletCell = (cols: number, rows: number) => boardLayout(TABLET_PLAY.w, TABLET_PLAY.h, cols, rows).cs

/**
 * 有外形的迷宮最多幾欄：列數照這一級（平板上高度是卡住的那一邊），欄數可以多到「平板上一格不比這一級的方形小」。
 * （一般的方形迷宮寬度還有空，形狀用多出來的寬度，格子不會變小。）
 */
export function maxShapeCols(cols: number, rows: number): number {
  const need = tabletCell(cols, rows)
  let c = cols
  while (tabletCell(c + 1, rows) >= need - 1e-9) c++
  return c
}


/**
 * 外框往外推多少格：形狀本身只管「格子中心在不在裡面」，畫的時候外框往外推 OUTLINE 格（圓角），
 * 路（含邊，半寬約 0.34 格）一定畫在外框裡；星星的角、恐龍的腳變得圓圓的，三歲看起來比較可愛。
 */
export const OUTLINE = 0.4
/** 外框那一圈邊（深色）多寬（格） */
export const EDGE = 0.07

/** 放到 cols × rows 的格子上（單位是格；外框留 padOf 格）之後的外形 */
export interface PlacedShape {
  parts: ShapePart[]
  marks?: Mark[]
}

/** 外形放得進的框：整個迷宮的框（含 padOf）往內縮外框推出去的寬度 */
function innerBox(cols: number, rows: number) {
  const P = padOf(rows)
  const m = OUTLINE + EDGE - P
  return { x: m, y: m, w: cols - 2 * m, h: rows - 2 * m }
}

/** 這個外形在 rows 列時要幾欄：照設計稿的寬高比（可以橫向拉長到 stretch 倍），不超過 maxCols */
export function shapeCols(shape: ShapeId, rows: number, maxCols: number): number {
  if (shape === 'square') return maxCols
  const def = SHAPES[shape]
  const ib = innerBox(maxCols, rows)
  const m = ib.x
  const want = Math.ceil((def.box[0] / def.box[1]) * (def.stretch ?? 1) * ib.h + 2 * m - 1e-9)
  return Math.max(2, Math.min(maxCols, want))
}

/** 把外形放到 cols × rows 的格子上：高度撐滿（等比例），寬度有多就橫向拉長（最多 stretch 倍），置中 */
export function placeShape(shape: Exclude<ShapeId, 'square'>, cols: number, rows: number): PlacedShape {
  const def = SHAPES[shape]
  const ib = innerBox(cols, rows)
  const [bw, bh] = def.box
  const s = Math.min(ib.w / bw, ib.h / bh)
  const sx = s * Math.min(def.stretch ?? 1, ib.w / (bw * s))
  const sy = s
  const ox = ib.x + (ib.w - bw * sx) / 2
  const oy = ib.y + (ib.h - bh * sy) / 2
  const X = (x: number) => ox + x * sx
  const Y = (y: number) => oy + y * sy
  const parts = def.parts.map((p): ShapePart => {
    const deco = p.deco ? { deco: true } : {}
    if (p.k === 'circle') return sx === sy ? { ...deco, k: 'circle', cx: X(p.cx), cy: Y(p.cy), r: p.r * s } : { ...deco, k: 'ellipse', cx: X(p.cx), cy: Y(p.cy), rx: p.r * sx, ry: p.r * sy }
    if (p.k === 'ellipse') return { ...deco, k: 'ellipse', cx: X(p.cx), cy: Y(p.cy), rx: p.rx * sx, ry: p.ry * sy }
    return { ...deco, k: 'poly', pts: p.pts.map(([x, y]) => [X(x), Y(y)] as Pt) }
  })
  return { parts, ...(def.marks ? { marks: def.marks.map((m) => ({ ...m, x: X(m.x), y: Y(m.y), r: m.r * sy })) } : {}) }
}

function inPoly(pts: readonly Pt[], x: number, y: number): boolean {
  let on = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]
    const [xj, yj] = pts[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) on = !on
  }
  return on
}

/** (x, y) 在不在外形裡（任一塊裡面就算） */
export function insideShape(sh: PlacedShape, x: number, y: number): boolean {
  return sh.parts.some((p) =>
    p.deco ? false : p.k === 'circle' ? (x - p.cx) ** 2 + (y - p.cy) ** 2 <= p.r ** 2 : p.k === 'ellipse' ? ((x - p.cx) / p.rx) ** 2 + ((y - p.cy) / p.ry) ** 2 <= 1 : inPoly(p.pts, x, y),
  )
}

const DX4 = [0, 1, 0, -1]
const DY4 = [-1, 0, 1, 0]

/**
 * 遮罩：哪幾格是迷宮（格子中心在形狀裡），和每一格往哪幾個方向可以開路（位元：1 上、2 右、4 下、8 左；兩格中間的那一點也要在形狀裡，
 * 愛心上面的凹口不會被路接起來）。只留最大的一塊連在一起的格子，每一格都走得到。
 */
export function shapeMask(shape: ShapeId, cols: number, rows: number): { inside: boolean[]; open: number[] } {
  const n = cols * rows
  const nbOf = (c: number, d: number) => {
    const x = (c % cols) + DX4[d]
    const y = Math.floor(c / cols) + DY4[d]
    return x < 0 || y < 0 || x >= cols || y >= rows ? -1 : y * cols + x
  }
  if (shape === 'square') {
    const open = Array.from({ length: n }, (_, c) => [0, 1, 2, 3].reduce((a, d) => (nbOf(c, d) >= 0 ? a | (1 << d) : a), 0))
    return { inside: Array<boolean>(n).fill(true), open }
  }
  const sh = placeShape(shape, cols, rows)
  const ok = Array.from({ length: n }, (_, c) => insideShape(sh, (c % cols) + 0.5, Math.floor(c / cols) + 0.5))
  const open = Array.from({ length: n }, (_, c) => {
    if (!ok[c]) return 0
    let bits = 0
    for (let d = 0; d < 4; d++) {
      const nb = nbOf(c, d)
      if (nb >= 0 && ok[nb] && insideShape(sh, (c % cols) + 0.5 + DX4[d] * 0.5, Math.floor(c / cols) + 0.5 + DY4[d] * 0.5)) bits |= 1 << d
    }
    return bits
  })
  // 最大的一塊
  const comp = Array<number>(n).fill(-1)
  let best = -1
  let bestSize = 0
  for (let c = 0; c < n; c++) {
    if (!ok[c] || comp[c] >= 0) continue
    const q = [c]
    comp[c] = c
    let size = 0
    while (q.length) {
      const a = q.pop()!
      size++
      for (let d = 0; d < 4; d++) {
        if (!(open[a] & (1 << d))) continue
        const nb = nbOf(a, d)
        if (comp[nb] < 0) {
          comp[nb] = c
          q.push(nb)
        }
      }
    }
    if (size > bestSize) {
      bestSize = size
      best = c
    }
  }
  const inside = comp.map((k) => best >= 0 && k === best)
  return { inside, open: open.map((b, c) => (inside[c] ? b : 0)) }
}
