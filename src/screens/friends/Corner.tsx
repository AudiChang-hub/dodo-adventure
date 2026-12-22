import type { CSSProperties, ReactNode } from 'react'
import { motion } from 'motion/react'
import { Emoji } from '../../art/Emoji'
import type { Corner, PalColor, Persona } from '../../lib/pals'
import './pals-screens.css'

/** 床邊小角落（T-206 1-5）：床 3 種、被子 4 種、夜燈 3 種、玩具 4 種，全部一開始就能選 */
export const CORNER_N = { bed: 3, quilt: 4, lamp: 3, toy: 4 } as const
export type CornerPart = keyof typeof CORNER_N
export const TOYS = ['teddy-bear', 'soccer-ball', 'racing-car', 'yo-yo'] as const

const HEX: Record<PalColor, string> = { red: '#E8A09A', blue: '#9DBFE0', yellow: '#EFD58A', green: '#A9CDA6', purple: '#C4B3DD', orange: '#EDB98C' }
export const palHex = (c: PalColor) => HEX[c]
const QUILT = ['#9DBFE0', '#E8A09A', '#A9CDA6', '#C4B3DD']

/** 還沒挑過：被子用它喜歡的顏色 */
export function defaultCorner(p: Persona): Corner {
  const q = { blue: 0, red: 1, green: 2, purple: 3, yellow: 0, orange: 1 }[p.color]
  return { bed: p.call, quilt: q, lamp: p.call, toy: p.call }
}
export const safeCorner = (c: Corner | undefined, p: Persona): Corner => {
  const d = defaultCorner(p)
  const ok = (k: CornerPart) => (c && Number.isInteger(c[k]) && c[k] >= 0 && c[k] < CORNER_N[k] ? c[k] : d[k])
  return { bed: ok('bed'), quilt: ok('quilt'), lamp: ok('lamp'), toy: ok('toy') }
}

/** 床（座標 240×180）：0 木頭床、1 車子床、2 雲朵床 */
export function BedArt({ kind }: { kind: number }) {
  if (kind === 1)
    return (
      <g strokeLinejoin="round">
        <path d="M20 92Q22 66 48 64H70L84 48H122Q132 48 134 64H204Q224 66 224 92V140H20Z" fill="#D9776B" stroke="#A9544A" strokeWidth={4} />
        <circle cx={64} cy={144} r={20} fill="#4A443C" />
        <circle cx={64} cy={144} r={8} fill="#E6DECF" />
        <circle cx={184} cy={144} r={20} fill="#4A443C" />
        <circle cx={184} cy={144} r={8} fill="#E6DECF" />
        <circle cx={216} cy={106} r={7} fill="#F6DE95" />
      </g>
    )
  if (kind === 2)
    return (
      <path d="M40 146C14 146 8 118 26 106C16 82 44 66 62 78C70 54 108 50 120 72C136 50 174 56 178 80C202 70 226 92 214 110C232 122 224 146 200 146Z" fill="#EEF2F6" stroke="#B9C6D3" strokeWidth={4} strokeLinejoin="round" />
    )
  return (
    <g strokeLinejoin="round" stroke="#8A6440" strokeWidth={4}>
      <rect x={22} y={48} width={20} height={104} rx={8} fill="#C59A6B" />
      <rect x={200} y={78} width={18} height={74} rx={8} fill="#C59A6B" />
      <rect x={34} y={98} width={174} height={34} rx={8} fill="#D9B184" />
    </g>
  )
}

/** 被子的花色：素面、條紋、圓點、格子 */
export function QuiltArt({ kind, hex, w = 150, h = 62 }: { kind: number; hex?: string; w?: number; h?: number }) {
  const c = hex ?? QUILT[kind]
  const id = `q${kind}${c.slice(1)}`
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <clipPath id={`${id}c`}>
          <rect width={w} height={h} rx={16} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}c)`}>
        <rect width={w} height={h} fill={c} />
        {kind === 1 && Array.from({ length: 8 }, (_, i) => <rect key={i} x={i * 22 + 4} width={9} height={h} fill="#FFFDF8" opacity={0.55} />)}
        {kind === 2 && Array.from({ length: 21 }, (_, i) => <circle key={i} cx={12 + (i % 7) * 22} cy={14 + Math.floor(i / 7) * 20} r={5} fill="#FFFDF8" opacity={0.65} />)}
        {kind === 3 && Array.from({ length: 12 }, (_, i) => <rect key={i} x={(i % 6) * 26 + (Math.floor(i / 6) % 2) * 13} y={Math.floor(i / 6) * 31} width={13} height={31} fill="#FFFDF8" opacity={0.4} />)}
        <rect width={w} height={12} fill="#FFFDF8" opacity={0.75} />
      </g>
    </svg>
  )
}

/** 夜燈：0 月亮、1 香菇、2 星星 */
export function LampArt({ kind }: { kind: number }) {
  return (
    <svg viewBox="0 0 60 80" width="100%" height="100%" aria-hidden="true">
      <circle cx={30} cy={32} r={29} fill="#F6DE95" opacity={0.35} />
      {kind === 0 && <path d="M38 12A22 22 0 1 0 38 54A17 17 0 1 1 38 12Z" fill="#F6DE95" stroke="#C9A23E" strokeWidth={2.5} />}
      {kind === 1 && (
        <g stroke="#A9544A" strokeWidth={2.5}>
          <rect x={22} y={34} width={16} height={24} rx={6} fill="#FBF3E2" />
          <path d="M8 36A22 20 0 0 1 52 36Z" fill="#E8A09A" strokeLinejoin="round" />
          <circle cx={24} cy={26} r={3.5} fill="#FFFDF8" stroke="none" />
          <circle cx={37} cy={28} r={3} fill="#FFFDF8" stroke="none" />
        </g>
      )}
      {kind === 2 && <path d="M30 8L36.5 24.5L54 25.5L40.5 36.5L45 54L30 44L15 54L19.5 36.5L6 25.5L23.5 24.5Z" fill="#F6DE95" stroke="#C9A23E" strokeWidth={2.5} strokeLinejoin="round" />}
      <rect x={18} y={60} width={24} height={8} rx={4} fill="#8A6440" />
    </svg>
  )
}

/**
 * 睡覺的地方（T-206 1-4）：大朋友睡自己的床邊小角落，小朋友睡大床墊，寶寶睡小籃子。
 * tucked：被子蓋上來。children 是朋友本人（PalSticker）。
 */
export function SleepSpot({ kind, corner, hex, tucked, className, style, children }: { kind: 'bed' | 'mat' | 'basket'; corner: Corner; hex: string; tucked: boolean; className?: string; style?: CSSProperties; children: ReactNode }) {
  return (
    <span className={`nap is-${kind}${className ? ` ${className}` : ''}`} data-tucked={tucked ? '1' : undefined} style={style}>
      <svg className="nap-back" viewBox="0 0 240 180" aria-hidden="true">
        {kind === 'bed' && <BedArt kind={corner.bed} />}
        {kind === 'mat' && <rect x={18} y={104} width={204} height={40} rx={18} fill="#E6DECF" stroke="#C9BCA3" strokeWidth={4} />}
        {kind === 'basket' && <path d="M44 92H196L182 140Q180 150 168 150H72Q60 150 58 140Z" fill="#D9B184" stroke="#A67C52" strokeWidth={4} strokeLinejoin="round" />}
      </svg>
      {kind === 'bed' && (
        <>
          <span className="nap-lamp">
            <LampArt kind={corner.lamp} />
          </span>
          <span className="nap-toy">
            <Emoji name={TOYS[corner.toy]} />
          </span>
        </>
      )}
      <span className="nap-pal">{children}</span>
      {kind === 'basket' && (
        <svg className="nap-front" viewBox="0 0 240 180" aria-hidden="true">
          <path d="M48 108H192L182 140Q180 150 168 150H72Q60 150 58 140Z" fill="#D9B184" />
          <path d="M52 120H188M56 134H184" stroke="#A67C52" strokeWidth={3} strokeDasharray="10 7" />
        </svg>
      )}
      <motion.span className="nap-quilt" initial={false} animate={tucked ? { y: 0, opacity: 1 } : { y: 46, opacity: 0 }} transition={{ type: 'spring', stiffness: 170, damping: 20 }}>
        <QuiltArt kind={corner.quilt} hex={kind === 'bed' ? undefined : hex} />
      </motion.span>
    </span>
  )
}
