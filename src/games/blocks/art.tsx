// 積木蓋蓋看的圖示（T-162）：遊戲角選單、選照圖蓋／自由蓋、「再蓋一個」用。自己畫的 SVG，跟遊戲角同一套粗線條。
import { parseRows, to3d, type Brick } from './bricks'
import { BrickSet, INK, Plate, boxOf } from './BrickArt'

/** 一組積木畫成一張圖（立體），外面留一點邊 */
function Pic({ bricks, plate, cols }: { bricks: Brick[]; plate?: boolean; cols?: number }) {
  const all = plate ? [...bricks, { x: 0, z: -0.32, y: 0, w: cols ?? 1, d: 2, color: 'G' as const, shape: 'brick' as const }] : bricks
  const b = boxOf(all, 'deep', 0.25)
  return (
    <svg viewBox={`${b.x} ${b.y} ${b.w} ${b.h}`} width="100%" height="100%" aria-hidden="true">
      {plate && <Plate cols={cols ?? 1} rows={2} v="deep" />}
      <BrickSet bricks={bricks} v="deep" />
    </svg>
  )
}

const HOUSE = to3d(parseRows(['.12.', '.YB.', 'RRRR'], '1R/ 2R\\')).map((b) => ({ ...b, x: b.x + 1 }))

/** 選單：底板上蓋了一半的小房子，旁邊一塊藍色積木正要放上去 */
export function BlocksPickArt() {
  const loose: Brick = { x: 6.2, z: 1.6, y: 0, w: 2, d: 2, color: 'B', shape: 'brick' }
  return <Pic bricks={[...HOUSE, loose]} plate cols={6} />
}

const CAR = parseRows(['.BB.', 'RRRR', '@..@'])

/** 照圖蓋：左邊一張圖卡（平面的車子），右邊照著蓋好的車子 */
export function CopyArt() {
  const card = boxOf(CAR, 'flat', 0.3)
  return (
    <svg viewBox="0 0 240 200" width="100%" height="100%" aria-hidden="true">
      <g transform="translate(14 40)">
        <rect x={0} y={0} width={96} height={86} rx={10} fill="#FBF8F2" stroke={INK} strokeWidth={4} />
        <svg x={8} y={10} width={80} height={66} viewBox={`${card.x} ${card.y} ${card.w} ${card.h}`}>
          <BrickSet bricks={CAR} v="flat" />
        </svg>
      </g>
      <path d="M118 84 L134 84 M128 76 L136 84 L128 92" fill="none" stroke={INK} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
      <svg x={138} y={46} width={96} height={110}>
        <Pic bricks={to3d(CAR)} />
      </svg>
    </svg>
  )
}

const PILE: Brick[] = [
  { x: 0, z: 0, y: 0, w: 2, d: 2, color: 'R', shape: 'brick' },
  { x: 2.4, z: 0, y: 0, w: 1, d: 2, color: 'Y', shape: 'brick' },
  { x: 3.8, z: 0, y: 0, w: 4, d: 2, color: 'G', shape: 'brick' },
  { x: 0.6, z: 1, y: 0, w: 1, d: 1, color: 'K', shape: 'round' },
  { x: 4.6, z: 1, y: 0, w: 2, d: 2, color: 'B', shape: 'slopeR' },
  { x: 1.6, z: 1.2, y: 1, w: 2, d: 1, color: 'P', shape: 'brick' },
  { x: 6.6, z: 1, y: 0, w: 1, d: 2, color: 'O', shape: 'brick' },
]

/** 自由蓋：一堆各種顏色、各種形狀的積木 */
export function FreeArt() {
  return <Pic bricks={PILE} />
}


/**
 * 張開的手掌（T-196 你一下、我一下）：整隻手一個顏色（孩子橘色、大人藍色），袖口深一點。viewBox 0 0 100 100。
 * 先畫一層粗的墨線、再蓋上沒有線的顏色：手指和手掌接起來的地方不會有線。
 */
const PALM = [
  { k: 'palm', x: 24, y: 44, w: 54, h: 46, r: 18 },
  { k: 'i', x: 25, y: 16, w: 13, h: 42, r: 6.5 },
  { k: 'm', x: 40, y: 9, w: 13, h: 48, r: 6.5 },
  { k: 'r', x: 55, y: 14, w: 13, h: 44, r: 6.5 },
  { k: 'p', x: 69, y: 27, w: 11, h: 34, r: 5.5 },
]
export function PalmArt({ fill, sleeve }: { fill: string; sleeve: string }) {
  const thumb = { x: 12, y: 50, w: 15, h: 36, r: 7.5 }
  const shapes = (paint: { fill: string; stroke?: string; strokeWidth?: number }) => (
    <>
      {PALM.map((p) => (
        <rect key={p.k} x={p.x} y={p.y} width={p.w} height={p.h} rx={p.r} {...paint} />
      ))}
      <rect x={thumb.x} y={thumb.y} width={thumb.w} height={thumb.h} rx={thumb.r} transform="rotate(-32 27 84)" {...paint} />
    </>
  )
  return (
    <g strokeLinejoin="round">
      <rect x={30} y={84} width={42} height={14} rx={5} fill={sleeve} stroke={INK} strokeWidth={4} />
      {shapes({ fill: INK, stroke: INK, strokeWidth: 8 })}
      {shapes({ fill })}
      <path d="M40 66 Q51 72 62 66" fill="none" stroke={INK} strokeOpacity={0.35} strokeWidth={3} strokeLinecap="round" />
      <ellipse cx={46} cy={18} rx={3} ry={2.2} fill="#fff" opacity={0.6} />
    </g>
  )
}

const MINI_TOWER: Brick[] = [
  { x: 0, z: 0, y: 0, w: 3, d: 2, color: 'R', shape: 'brick' },
  { x: 0.5, z: 1, y: 0, w: 2, d: 2, color: 'Y', shape: 'brick' },
  { x: 1, z: 2, y: 0, w: 1, d: 2, color: 'B', shape: 'brick' },
]

/** 選一個人蓋（一隻小手＋塔）還是兩個人輪流蓋（小手、大手各在塔的一邊）。只有圖，沒有字 */
export function WhoArt({ two, kid, big }: { two: boolean; kid: { fill: string; ring: string }; big: { fill: string; ring: string } }) {
  return (
    <svg viewBox="0 0 240 200" width="100%" height="100%" aria-hidden="true">
      <svg x={two ? 82 : 104} y={46} width={76} height={120}>
        <Pic bricks={MINI_TOWER} />
      </svg>
      <g transform={two ? 'translate(4 92) scale(0.78)' : 'translate(22 82) scale(0.86)'}>
        <PalmArt fill={kid.fill} sleeve={kid.ring} />
      </g>
      {two && (
        <g transform="translate(146 62) scale(0.94)">
          <PalmArt fill={big.fill} sleeve={big.ring} />
        </g>
      )}
    </svg>
  )
}
