import { EMOJI } from '../../art/emoji.generated'
import { BH, BW } from '../kit/Board'
import { GARAGE, ROAD_W, pathD, type PropId, type Weather } from './plan'
import type { Pt } from '../kit/Board'

const INK = '#2E2A25'

/** 把一張 Fluent 圖放進 SVG 的某個位置（中心 x、y） */
export function Pic({ name, x, y, size, flip }: { name: string; x: number; y: number; size: number; flip?: boolean }) {
  const e = EMOJI[name]
  if (!e) return null
  return (
    <g transform={`translate(${x} ${y})${flip ? ' scale(-1 1)' : ''}`}>
      <svg x={-size / 2} y={-size / 2} width={size} height={size} viewBox={`0 0 ${e.w} ${e.h}`} dangerouslySetInnerHTML={{ __html: e.b }} />
    </g>
  )
}

const SKY: Record<Weather, { ground: string; far: string; tuft: string }> = {
  sun: { ground: '#BFD9A4', far: '#D2E4B8', tuft: '#9CC07F' },
  rain: { ground: '#A9C3A6', far: '#BCD0B8', tuft: '#8BAA8A' },
  snow: { ground: '#E8EEF1', far: '#F5F8F9', tuft: '#CBD7DE' },
  night: { ground: '#56698A', far: '#64779A', tuft: '#47597A' },
}

/** 地上、樹、天氣（都是靜止的：畫面上只有車子在動） */
export function Ground({ weather }: { weather: Weather }) {
  const c = SKY[weather]
  const tree = weather === 'snow' ? 'evergreen-tree' : 'deciduous-tree'
  return (
    <g>
      <rect width={BW} height={BH} fill={c.ground} />
      <path d={`M0 0H${BW}V120Q860 190 600 120T0 170Z`} fill={c.far} />
      {Array.from({ length: 26 }, (_, i) => (
        <path key={i} d={`M${(i * 173 + 40) % BW} ${150 + ((i * 97) % 420)}q5 -14 9 0q5 -10 9 0`} fill="none" stroke={c.tuft} strokeWidth={4} strokeLinecap="round" />
      ))}
      <Pic name={tree} x={92} y={122} size={118} />
      <Pic name={tree} x={214} y={84} size={88} />
      {weather === 'sun' && <circle cx={780} cy={66} r={38} fill="#F6DE95" />}
      {weather === 'night' && (
        <g>
          <path d="M780 30A36 36 0 1 0 808 88A30 30 0 1 1 780 30Z" fill="#F6DE95" />
          {[30, 160, 700, 850, 1050].map((x, i) => (
            <circle key={x} cx={x} cy={36 + (i % 3) * 26} r={4} fill="#F3EEE4" />
          ))}
        </g>
      )}
    </g>
  )
}
/** 天氣蓋在最上面（雨、雪）：靜止的 */
export function WeatherOver({ weather }: { weather: Weather }) {
  if (weather === 'rain')
    return (
      <g stroke="#7FA6C9" strokeWidth={4} strokeLinecap="round" opacity={0.55}>
        {Array.from({ length: 46 }, (_, i) => {
          const x = (i * 211 + 30) % BW
          const y = (i * 127 + 20) % BH
          return <path key={i} d={`M${x} ${y}l-7 24`} />
        })}
      </g>
    )
  if (weather === 'snow')
    return (
      <g fill="#FFFFFF" stroke="#C6D3DB" strokeWidth={1.5}>
        {Array.from({ length: 44 }, (_, i) => (
          <circle key={i} cx={(i * 197 + 50) % BW} cy={(i * 139 + 16) % BH} r={4 + (i % 3) * 2} />
        ))}
      </g>
    )
  return null
}

export function Road({ ps, weather }: { ps: readonly Pt[]; weather: Weather }) {
  if (ps.length < 2) return null
  const d = pathD(ps)
  const p = { d, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  return (
    <g data-road="">
      <path {...p} stroke={weather === 'night' ? '#3B4560' : '#A79B8A'} strokeWidth={ROAD_W + 12} />
      <path {...p} stroke={weather === 'night' ? '#6C7489' : '#8D8478'} strokeWidth={ROAD_W} />
      <path {...p} stroke="#F6EBCB" strokeWidth={6} strokeDasharray="26 24" />
    </g>
  )
}

export function PropArt({ id }: { id: PropId }) {
  if (id === 'puddle')
    return (
      <g>
        <ellipse rx={58} ry={27} fill="#7DB3DA" />
        <ellipse cx={-12} cy={-6} rx={26} ry={8} fill="#CBE3F3" />
      </g>
    )
  if (id === 'bridge')
    return (
      <g strokeLinejoin="round" stroke="#8A6440" strokeWidth={5}>
        <path d="M-70 26Q0 -44 70 26L70 44Q0 -20 -70 44Z" fill="#D9A56C" />
        <path d="M-44 6V-22M-15 -10V-38M15 -10V-38M44 6V-22" strokeLinecap="round" />
        <path d="M-58 -12Q0 -68 58 -12" fill="none" strokeLinecap="round" />
      </g>
    )
  return (
    <g strokeLinejoin="round" stroke="#B5762E" strokeWidth={5}>
      <path d="M-64 30Q-30 28 0 -24Q30 28 64 30Z" fill="#EFC36A" />
      <path d="M-22 6L0 -10L22 6" fill="none" stroke="#FBF3E2" strokeWidth={7} strokeLinecap="round" />
    </g>
  )
}

/** 車庫：door 0 開著、1 關起來 */
export function Garage({ door }: { door: number }) {
  return (
    <g transform={`translate(${GARAGE.x} ${GARAGE.y})`} strokeLinejoin="round" stroke={INK} strokeWidth={5}>
      <rect x={-98} y={-76} width={196} height={136} rx={10} fill="#F2D9B0" />
      <path d="M-114 -72L0 -140L114 -72Z" fill="#D9776B" />
      <rect x={-74} y={-50} width={148} height={110} rx={6} fill="#4A443C" />
      <g style={{ clipPath: 'inset(0)' }}>
        <rect x={-74} y={-50} width={148} height={Math.max(0.01, 110 * door)} rx={6} fill="#A9C4DC" />
        {[0.25, 0.5, 0.75].map((f) => door > f && <path key={f} d={`M-74 ${-50 + 110 * f}H74`} strokeWidth={3} />)}
      </g>
    </g>
  )
}

/** 遊戲角選單上的圖：彎彎的路、一台車、車庫 */
export function DrivePickArt({ car = 'automobile' }: { car?: string }) {
  return (
    <svg viewBox="0 0 240 200" width="100%" height="100%" aria-hidden="true">
      <path d="M26 172C100 178 70 104 130 112S176 74 196 78" fill="none" stroke="#A79B8A" strokeWidth={42} strokeLinecap="round" />
      <path d="M26 172C100 178 70 104 130 112S176 74 196 78" fill="none" stroke="#8D8478" strokeWidth={34} strokeLinecap="round" />
      <path d="M26 172C100 178 70 104 130 112S176 74 196 78" fill="none" stroke="#F6EBCB" strokeWidth={4} strokeDasharray="14 12" />
      <g transform="translate(192 66) scale(.5)" stroke={INK} strokeWidth={8} strokeLinejoin="round">
        <rect x={-70} y={-54} width={140} height={100} rx={10} fill="#F2D9B0" />
        <path d="M-88 -50L0 -112L88 -50Z" fill="#D9776B" />
        <rect x={-46} y={-28} width={92} height={74} rx={6} fill="#4A443C" />
      </g>
      <Pic name={car} x={72} y={132} size={100} flip />
    </svg>
  )
}
