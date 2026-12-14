// 數學課「今天的小主題」（T-174 A2）的圖：小鴨、小兔子、貓、箱子、桌子、樹、球、積木火車、積木塔、圓形／正方形／三角形。
// 畫風跟遊戲角「躲在哪裡」（games/where/things.tsx）同一套：淡色平塗、外框是同色系深一階的粗線、圓角，不用漸層。
// 小動物的原點在腳底正中間（地上），y 往上是負的；大東西的原點在底部正中間。
// 一次只比一個維度（準則 LOAD-4）：大小、長短、高矮題的同一種東西長得一模一樣，只有大小／長度／高度不同；形狀一律正放、顏色另外隨機給。
import { useId, type ReactNode } from 'react'
import type { PosWord, Shape, SizeWord } from './topic-plan'

/** 外框線（同色系深一階） */
const L = (c: string, w = 5) => ({ stroke: c, strokeWidth: w, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const })
const INK = '#2E2A25'

export type Pt = { x: number; y: number }

/** 平移＋縮放（小動物、大東西擺到場景裡） */
function At({ x, y, s = 1, children }: { x: number; y: number; s?: number; children: ReactNode }) {
  return <g transform={`translate(${x} ${y}) scale(${s})`}>{children}</g>
}

// ── 小動物 ────────────────────────────────────────────

/** 小鴨：高約 120、寬約 130，面向右 */
export function Duck() {
  return (
    <g>
      <ellipse cx={-14} cy={-3} rx={13} ry={5} fill="#F0A15E" {...L('#C9733B', 4)} />
      <ellipse cx={14} cy={-3} rx={13} ry={5} fill="#F0A15E" {...L('#C9733B', 4)} />
      <path d="M-48 -52 L-68 -80 L-36 -66 Z" fill="#F7D774" {...L('#C9A043')} />
      <ellipse cx={-4} cy={-40} rx={56} ry={36} fill="#F7D774" {...L('#C9A043')} />
      <path d="M-30 -46 Q-6 -20 22 -44 Q-2 -58 -30 -46 Z" fill="#F2C94C" {...L('#C9A043', 4)} />
      <circle cx={28} cy={-90} r={29} fill="#F7D774" {...L('#C9A043')} />
      <path d="M52 -96 Q78 -90 52 -80 Z" fill="#F0A15E" {...L('#C9733B', 4)} />
      <circle cx={37} cy={-97} r={4.6} fill={INK} />
      <circle cx={38.5} cy={-98.5} r={1.4} fill="#fff" />
    </g>
  )
}

const FUR = '#E6DBCF'
const FUR_D = '#9E8C7C'
/**
 * 小兔子：高約 165。耳朵往兩邊斜（八字），身體、頭比樹幹窄：
 * 躲在樹後面時身體整個被樹幹擋住，只有兩隻耳朵從樹幹兩邊露出來（放放看、在哪裡的「後面」）。
 */
export function Bunny() {
  const ear = (side: 1 | -1) => (
    <g transform={`rotate(${side * 60} ${side * 40} -140)`}>
      <ellipse cx={side * 40} cy={-140} rx={13} ry={44} fill={FUR} {...L(FUR_D)} />
      <ellipse cx={side * 40} cy={-140} rx={5.5} ry={31} fill="#F2B0A8" />
    </g>
  )
  return (
    <g>
      {ear(-1)}
      {ear(1)}
      <ellipse cx={-15} cy={-5} rx={14} ry={6} fill={FUR} {...L(FUR_D, 4)} />
      <ellipse cx={15} cy={-5} rx={14} ry={6} fill={FUR} {...L(FUR_D, 4)} />
      <ellipse cx={0} cy={-42} rx={33} ry={38} fill={FUR} {...L(FUR_D)} />
      <ellipse cx={0} cy={-36} rx={18} ry={22} fill="#F7F1EA" />
      <circle cx={0} cy={-100} r={30} fill={FUR} {...L(FUR_D)} />
      <circle cx={-11} cy={-104} r={4.2} fill={INK} />
      <circle cx={11} cy={-104} r={4.2} fill={INK} />
      <ellipse cx={0} cy={-93} rx={5} ry={3.6} fill="#E58A7B" />
      <path d="M0 -90 V-84 M-6 -82 Q0 -78 6 -82" fill="none" {...L(FUR_D, 3)} />
    </g>
  )
}

/** 貓：坐著，高約 112 */
export function Cat() {
  return (
    <g>
      <path d="M28 -10 Q66 -14 58 -50" fill="none" {...L('#C27E46', 12)} />
      <path d="M28 -10 Q66 -14 58 -50" fill="none" {...L('#F2B880', 6)} />
      <ellipse cx={0} cy={-36} rx={36} ry={36} fill="#F2B880" {...L('#C27E46')} />
      <path d="M-27 -100 L-22 -130 L-4 -110 Z" fill="#F2B880" {...L('#C27E46')} />
      <path d="M27 -100 L22 -130 L4 -110 Z" fill="#F2B880" {...L('#C27E46')} />
      <circle cx={0} cy={-84} r={30} fill="#F2B880" {...L('#C27E46')} />
      <circle cx={-11} cy={-88} r={4.2} fill={INK} />
      <circle cx={11} cy={-88} r={4.2} fill={INK} />
      <path d="M-4 -78 H4 L0 -74 Z" fill="#C9736B" {...L('#C9736B', 2)} />
      <path d="M-8 -76 L-30 -80 M-8 -73 L-30 -70 M8 -76 L30 -80 M8 -73 L30 -70" {...L('#8A5A34', 2)} />
      <ellipse cx={-14} cy={-3} rx={11} ry={5} fill="#F2B880" {...L('#C27E46', 4)} />
      <ellipse cx={14} cy={-3} rx={11} ry={5} fill="#F2B880" {...L('#C27E46', 4)} />
    </g>
  )
}

// ── 大東西 ────────────────────────────────────────────

const WOOD = '#E3B98A'
const WOOD_D = '#A87A4E'
const WOOD_TOP = '#EDC9A0'
const WOOD_SIDE = '#CFA274'
const HOLE = '#6E5A4C'

/**
 * 放放看的箱子：四隻腳墊高（底下放得進小鴨），上面左半邊開著（放得進去）、右半邊蓋著蓋子（站得上去）。
 * 前板上緣在 y = -300（放裡面時，小鴨在這條線以下的部分被前板擋住，只露出頭）。
 */
export function CrateBox() {
  return (
    <g>
      {/* 後面的兩隻腳、右側板 */}
      <rect x={-136} y={-190} width={20} height={152} rx={6} fill={WOOD_SIDE} {...L(WOOD_D)} />
      <rect x={186} y={-190} width={20} height={152} rx={6} fill={WOOD_SIDE} {...L(WOOD_D)} />
      <path d="M180 -300 L210 -340 V-190 L180 -150 Z" fill={WOOD_SIDE} {...L(WOOD_D)} />
      {/* 上面：左半邊是開口，右半邊是蓋子 */}
      <path d="M-180 -300 H180 L210 -340 H-150 Z" fill={WOOD_TOP} {...L(WOOD_D)} />
      <path d="M-166 -304 H-4 L20 -334 H-142 Z" fill={HOLE} />
      <path d="M2 -300 H180 L210 -340 H32 Z" fill="#F3D8B6" {...L(WOOD_D, 4)} />
      <ellipse cx={108} cy={-320} rx={16} ry={6} fill={WOOD_SIDE} {...L(WOOD_D, 4)} />
      {/* 前板（擋住放在裡面的小鴨下半身） */}
      <rect x={-180} y={-300} width={360} height={150} rx={8} fill={WOOD} {...L(WOOD_D)} />
      <path d="M-170 -250 H170 M-170 -200 H170" stroke={WOOD_D} strokeWidth={4} opacity={0.45} />
      {/* 前面的兩隻腳 */}
      <rect x={-172} y={-152} width={24} height={152} rx={7} fill={WOOD} {...L(WOOD_D)} />
      <rect x={148} y={-152} width={24} height={152} rx={7} fill={WOOD} {...L(WOOD_D)} />
    </g>
  )
}

/** 在哪裡的小箱子（放在地上、上面開著）：前板上緣在 y = -80 */
export function SmallBox() {
  return (
    <g>
      <path d="M80 -80 L96 -96 V-16 L80 0 Z" fill={WOOD_SIDE} {...L(WOOD_D, 4)} />
      <path d="M-80 -80 H80 L96 -96 H-64 Z" fill={WOOD_TOP} {...L(WOOD_D, 4)} />
      <path d="M-72 -82 H74 L86 -93 H-60 Z" fill={HOLE} />
      <rect x={-80} y={-80} width={160} height={80} rx={6} fill={WOOD} {...L(WOOD_D, 4)} />
      <path d="M-72 -40 H72" stroke={WOOD_D} strokeWidth={3} opacity={0.45} />
    </g>
  )
}

/** 在哪裡的桌子：桌面上緣 y = -96，桌腳之間高 80 */
export function Table() {
  return (
    <g>
      <rect x={-78} y={-82} width={12} height={82} rx={4} fill={WOOD} {...L(WOOD_D, 4)} />
      <rect x={66} y={-82} width={12} height={82} rx={4} fill={WOOD} {...L(WOOD_D, 4)} />
      <rect x={-90} y={-96} width={180} height={16} rx={6} fill={WOOD} {...L(WOOD_D, 4)} />
    </g>
  )
}

const LEAF = '#9CCB7E'
const LEAF_D = '#6E9E58'
const BARK = '#B98A62'
const BARK_D = '#7E5A3C'
/** 樹冠的幾個圓（先畫一層粗外框、再蓋一層填色，看起來是一整團） */
const CANOPY: [number, number, number][] = [
  [-85, -345, 95],
  [85, -345, 95],
  [0, -410, 115],
  [0, -320, 100],
]
/** 樹幹半寬：躲在後面的小兔子，這個範圍裡的部分被樹幹擋住 */
export const TRUNK_HALF = 36

/** 樹：樹幹（半寬 36、高 270）、右邊一根樹枝（上緣從 (30,-232) 到 (230,-248)）、樹冠 */
export function Tree() {
  return (
    <g>
      <path d={`M-52 0 Q-${TRUNK_HALF} -10 -${TRUNK_HALF} -40 V-290 H${TRUNK_HALF} V-40 Q${TRUNK_HALF} -10 52 0 Z`} fill={BARK} {...L(BARK_D)} />
      <path d="M-14 -70 Q-8 -120 -16 -170 M14 -190 Q20 -230 12 -260" fill="none" stroke={BARK_D} strokeWidth={4} opacity={0.5} strokeLinecap="round" />
      <path d="M30 -200 L230 -232 Q244 -240 230 -248 L30 -232 Z" fill={BARK} {...L(BARK_D)} />
      <circle cx={240} cy={-256} r={20} fill={LEAF} {...L(LEAF_D)} />
      {CANOPY.map(([x, y, r]) => (
        <circle key={`o${x}${y}`} cx={x} cy={y} r={r} fill={LEAF} {...L(LEAF_D, 10)} />
      ))}
      {CANOPY.map(([x, y, r]) => (
        <circle key={`f${x}${y}`} cx={x} cy={y} r={r} fill={LEAF} />
      ))}
      <circle cx={-60} cy={-400} r={9} fill="#E58A7B" />
      <circle cx={55} cy={-300} r={9} fill="#E58A7B" />
      <circle cx={20} cy={-470} r={9} fill="#E58A7B" />
    </g>
  )
}

// ── 放放看的場景 ──────────────────────────────────────

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** 放放看的一個位置：小動物腳底站哪裡、可點範圍、放好以後被什麼擋住 */
export interface PlaceSpot {
  feet: Pt
  hit: Rect
  /** above：只露出這條線以上（放進箱子裡只露頭）；notX：這段範圍被擋住（躲在樹幹後面只露耳朵） */
  clip?: { above: number } | { notX: [number, number] }
}

export interface PlaceSceneDef {
  /** 場景座標（viewBox） */
  w: number
  h: number
  animal: 'duck' | 'bunny'
  /** 小動物一開始站的地方 */
  home: Pt
  homeHit: Rect
  spots: Partial<Record<PosWord, PlaceSpot>>
}

/** 箱子組（on／under／in）的原點、樹組（front／behind／on）的原點 */
const BOX_O = { x: 420, y: 630 }
const TREE_O = { x: 400, y: 545 }

/**
 * 可點範圍在場景座標裡至少 105 寬、高（平板上場景約 1.3 倍縮小，還是 ≥ 90 px，準則 TOUCH-1），
 * 相鄰兩個之間至少隔 30（約 ≥ 26 px）。
 */
export const PLACE_SCENES: Record<'box' | 'tree', PlaceSceneDef> = {
  box: {
    w: 1000,
    h: 680,
    animal: 'duck',
    home: { x: 850, y: 630 },
    homeHit: { x: 765, y: 470, w: 170, h: 190 },
    spots: {
      on: { feet: { x: BOX_O.x + 100, y: BOX_O.y - 322 }, hit: { x: 435, y: 150, w: 215, h: 170 } },
      in: { feet: { x: BOX_O.x - 85, y: BOX_O.y - 235 }, hit: { x: 240, y: 200, w: 160, h: 250 }, clip: { above: BOX_O.y - 300 } },
      under: { feet: { x: BOX_O.x, y: BOX_O.y - 4 }, hit: { x: 265, y: 485, w: 310, h: 190 } },
    },
  },
  tree: {
    w: 1000,
    h: 680,
    animal: 'bunny',
    home: { x: 850, y: 645 },
    homeHit: { x: 765, y: 455, w: 170, h: 215 },
    spots: {
      on: { feet: { x: TREE_O.x + 170, y: TREE_O.y - 243 }, hit: { x: 500, y: 150, w: 210, h: 210 } },
      behind: { feet: { x: TREE_O.x, y: TREE_O.y - 20 }, hit: { x: 330, y: 300, w: 136, h: 220 }, clip: { notX: [TREE_O.x - TRUNK_HALF, TREE_O.x + TRUNK_HALF] } },
      front: { feet: { x: TREE_O.x, y: TREE_O.y + 75 }, hit: { x: 290, y: 555, w: 220, h: 125 } },
    },
  },
}

/** 這一題用哪一組：前面、後面是樹和小兔子，其他是箱子和小鴨 */
export const placeSet = (spots: readonly PosWord[]): 'box' | 'tree' => (spots.includes('front') || spots.includes('behind') ? 'tree' : 'box')

/** 放放看的底圖（不能點；可點的是 Place.tsx 疊在上面的透明按鈕） */
export function PlaceBackdrop({ set }: { set: 'box' | 'tree' }) {
  if (set === 'box')
    return (
      <g>
        <rect x={-400} y={600} width={1800} height={200} fill="#E6DCCB" />
        <path d="M-400 600 H1400" stroke="#D3C5AE" strokeWidth={4} />
        <ellipse cx={BOX_O.x + 15} cy={BOX_O.y} rx={230} ry={16} fill="#D3C5AE" opacity={0.7} />
        <At x={BOX_O.x} y={BOX_O.y}>
          <CrateBox />
        </At>
      </g>
    )
  return (
    <g>
      <path d="M-400 520 Q500 470 1400 520 V900 H-400 Z" fill="#D7E8C2" />
      <path d="M-400 520 Q500 470 1400 520" fill="none" stroke="#B9D39C" strokeWidth={5} />
      <ellipse cx={TREE_O.x} cy={TREE_O.y + 4} rx={120} ry={14} fill="#B9D39C" />
      <At x={TREE_O.x} y={TREE_O.y}>
        <Tree />
      </At>
    </g>
  )
}

/** 小動物（腳底在 (0,0)） */
export function Animal({ kind }: { kind: 'duck' | 'bunny' | 'cat' }) {
  return kind === 'duck' ? <Duck /> : kind === 'bunny' ? <Bunny /> : <Cat />
}

/** 放好以後被擋住的部分：用 clipPath 只留看得到的那一塊（場景座標，夠大的矩形） */
export function SpotClip({ id, clip }: { id: string; clip: NonNullable<PlaceSpot['clip']> }) {
  return (
    <clipPath id={id} clipPathUnits="userSpaceOnUse">
      {'above' in clip ? (
        <rect x={-2000} y={-2000} width={4000} height={2000 + clip.above} />
      ) : (
        <>
          <rect x={-2000} y={-2000} width={2000 + clip.notX[0]} height={4000} />
          <rect x={clip.notX[1]} y={-2000} width={2000} height={4000} />
        </>
      )}
    </clipPath>
  )
}

// ── 在哪裡（3 選 1 的小圖）──────────────────────────────

/**
 * 在哪裡的一張圖（viewBox 200×200）：同一隻貓在桌子上面／桌子下面／箱子裡面；
 * 樹那組是同一隻小兔子在樹前面／樹後面（只露耳朵）／樹上面。
 */
export function WhereView({ word, tree }: { word: PosWord; tree: boolean }) {
  const id = useId().replace(/:/g, '')
  if (tree) {
    const s = 0.34
    const ox = 100
    const oy = 186
    const half = TRUNK_HALF * s
    const bunny: Record<string, { x: number; y: number }> = {
      front: { x: ox, y: 198 },
      behind: { x: ox, y: oy - 4 },
      on: { x: ox + 170 * s, y: oy - 243 * s },
    }
    const b = bunny[word] ?? bunny.front
    return (
      <svg viewBox="0 0 200 200" width="100%" height="100%" aria-hidden="true" data-where-view={word}>
        {word === 'behind' && <SpotClip id={id} clip={{ notX: [ox - half, ox + half] }} />}
        <path d="M-20 178 Q100 168 220 178 V220 H-20 Z" fill="#D7E8C2" />
        <At x={ox} y={oy} s={s}>
          <Tree />
        </At>
        <g clipPath={word === 'behind' ? `url(#${id})` : undefined}>
          <At x={b.x} y={b.y} s={0.36}>
            <Bunny />
          </At>
        </g>
      </svg>
    )
  }
  const s = 0.64
  return (
    <svg viewBox="0 0 200 200" width="100%" height="100%" aria-hidden="true" data-where-view={word}>
      {word === 'in' && <SpotClip id={id} clip={{ above: 188 - 80 }} />}
      <path d="M-20 188 H220" stroke="#D3C5AE" strokeWidth={4} />
      {word === 'in' ? (
        <>
          <At x={100} y={188}>
            <SmallBox />
          </At>
          <g clipPath={`url(#${id})`}>
            <At x={96} y={188 - 40} s={s}>
              <Cat />
            </At>
          </g>
        </>
      ) : (
        <>
          <At x={100} y={188}>
            <Table />
          </At>
          <At x={100} y={word === 'on' ? 188 - 96 : 188} s={word === 'on' ? s : 0.6}>
            <Cat />
          </At>
        </>
      )}
    </svg>
  )
}

// ── 大小、長短、高矮 ──────────────────────────────────

/** 球（同一種球：只有大小不同；花紋跟著大小一起縮放） */
export function Ball({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  const w = Math.max(2, r * 0.12)
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill="#F2A9A0" stroke="#C9736B" strokeWidth={w} />
      <path d={`M${cx - r * 0.62} ${cy - r * 0.78} Q${cx - r * 0.05} ${cy} ${cx - r * 0.62} ${cy + r * 0.78}`} fill="none" stroke="#FBF3E6" strokeWidth={r * 0.16} strokeLinecap="round" />
      <path d={`M${cx + r * 0.62} ${cy - r * 0.78} Q${cx + r * 0.05} ${cy} ${cx + r * 0.62} ${cy + r * 0.78}`} fill="none" stroke="#FBF3E6" strokeWidth={r * 0.16} strokeLinecap="round" />
    </g>
  )
}

/** 積木的顏色（火車車廂、塔的每一塊都照這個順序，長的短的、高的矮的前面幾塊一模一樣，顏色不會暗示答案） */
const BLOCKS: [string, string][] = [
  ['#F2A9A0', '#C9736B'],
  ['#F5D27A', '#C9A043'],
  ['#A9D6B5', '#5F9E70'],
  ['#9CC7E8', '#5F8FBF'],
  ['#CDB6E3', '#8E70B0'],
]

/** 積木火車（viewBox 400×76，左邊對齊）：長的 5 節、短的 2 節 */
export function TrainView({ cars }: { cars: number }) {
  return (
    <svg viewBox="0 0 400 76" width="100%" height="100%" preserveAspectRatio="xMinYMid meet" aria-hidden="true" data-cars={cars}>
      {Array.from({ length: cars }, (_, i) => {
        const x = 6 + i * 78
        const [f, s] = BLOCKS[i % BLOCKS.length]
        return (
          <g key={i}>
            {i > 0 && <path d={`M${x - 10} 40 H${x + 2}`} stroke={INK} strokeWidth={5} strokeLinecap="round" />}
            <rect x={x} y={12} width={68} height={42} rx={8} fill={f} {...L(s, 4)} />
            <circle cx={x + 17} cy={60} r={9} fill="#5D5148" {...L(INK, 3)} />
            <circle cx={x + 51} cy={60} r={9} fill="#5D5148" {...L(INK, 3)} />
          </g>
        )
      })}
    </svg>
  )
}

/** 積木塔（viewBox 120×230，底部對齊）：高的 5 塊、矮的 2 塊 */
export function TowerView({ blocks }: { blocks: number }) {
  return (
    <svg viewBox="0 0 120 230" width="100%" height="100%" preserveAspectRatio="xMidYMax meet" aria-hidden="true" data-blocks={blocks}>
      <path d="M6 227 H114" stroke="#D3C5AE" strokeWidth={4} strokeLinecap="round" />
      {Array.from({ length: blocks }, (_, j) => {
        const [f, s] = BLOCKS[j % BLOCKS.length]
        return <rect key={j} x={20} y={225 - (j + 1) * 42} width={80} height={40} rx={6} fill={f} {...L(s, 4)} />
      })}
    </svg>
  )
}

/** 點大小長短高矮的一張（同一種東西、差很多；球底部對齊、火車左邊對齊、塔底部對齊） */
export function SizeView({ word }: { word: SizeWord }) {
  if (word === 'long' || word === 'short') return <TrainView cars={word === 'long' ? 5 : 2} />
  if (word === 'tall' || word === 'low') return <TowerView blocks={word === 'tall' ? 5 : 2} />
  // 大的直徑是小的 2.3 倍（≥ 1.8 倍）
  const r = word === 'big' ? 92 : 40
  return (
    <svg viewBox="0 0 200 200" width="100%" height="100%" preserveAspectRatio="xMidYMax meet" aria-hidden="true" data-size={word}>
      <Ball cx={100} cy={198 - r} r={r} />
    </svg>
  )
}

/** 收拾大小的一顆球（viewBox 100×100，底部對齊）：大的直徑是小的 2 倍 */
export function SortBall({ size }: { size: 'big' | 'small' }) {
  const r = size === 'big' ? 46 : 23
  return (
    <svg viewBox="0 0 100 100" width="100%" height="100%" preserveAspectRatio="xMidYMax meet" aria-hidden="true" data-size={size}>
      <Ball cx={50} cy={98 - r} r={r} />
    </svg>
  )
}

// ── 形狀 ──────────────────────────────────────────────

/** 形狀的顏色（填色、外框）：每一題隨機給，顏色跟形狀沒有關係 */
export const SHAPE_COLORS: readonly (readonly [string, string])[] = [
  ['#F2A9A0', '#C9736B'],
  ['#9CC7E8', '#5F8FBF'],
  ['#A9D6B5', '#5F9E70'],
  ['#F5D27A', '#C9A043'],
  ['#CDB6E3', '#8E70B0'],
  ['#F4B98A', '#C47F45'],
]

/** 一個形狀（viewBox 100×100，正放、大小相近） */
export function ShapeView({ shape, color }: { shape: Shape; color: readonly [string, string] }) {
  const [f, s] = color
  return (
    <svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true" data-shape={shape}>
      {shape === 'circle' && <circle cx={50} cy={50} r={41} fill={f} {...L(s, 5)} />}
      {shape === 'square' && <rect x={13} y={13} width={74} height={74} rx={5} fill={f} {...L(s, 5)} />}
      {shape === 'triangle' && <path d="M50 6 L96 90 H4 Z" fill={f} {...L(s, 5)} />}
    </svg>
  )
}

// ── 收拾用的箱子（撿撿看）────────────────────────────

/** 箱子的後半（開口、裡面）：撿到的東西畫在它前面 */
export function BinBack() {
  return (
    <svg viewBox="0 0 300 160" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true">
      <path d="M8 30 H292 L276 6 H24 Z" fill={WOOD_TOP} {...L(WOOD_D, 4)} />
      <path d="M22 28 H278 L266 12 H34 Z" fill={HOLE} />
    </svg>
  )
}

/** 箱子的前板：蓋住撿到的東西的下半部（看起來是放進去了） */
export function BinFront() {
  return (
    <svg viewBox="0 0 300 120" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true">
      <rect x={8} y={4} width={284} height={110} rx={10} fill={WOOD} {...L(WOOD_D, 4)} />
      <path d="M18 44 H282 M18 80 H282" stroke={WOOD_D} strokeWidth={4} opacity={0.4} />
    </svg>
  )
}
