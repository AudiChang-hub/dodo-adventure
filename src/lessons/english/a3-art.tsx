// 英文課 A3 新的小圖（T-174 A3）：小石頭上今天的玩法、星星挑戰題的星星、積木框的積木。
// 一律自己畫的 SVG：粗黑線條、圓形凸點，跟遊戲角積木（games/blocks/BrickArt.tsx）同一種樣子（只照著畫，不改遊戲角）。
import type { Bar } from './today-plan'

export const INK = '#2E2A25'
/** 積木的顏色（淺一點的底、深一點的邊；紙感螢幕上分得出來）：一條一個顏色 */
export const BRICK_COLORS = ['#E8735A', '#4F9BD9', '#F2C14E', '#6DBA74', '#B07CC6', '#F29A4A']

/** 星星的記號（不是獎品，是「這題比較難」的記號；跟數學課的星星一樣） */
export function StarMark({ className = 'en-star-mark' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 48 48" aria-hidden="true">
      <path d="M24 4l5.9 12.6 13.6 1.6-10 9.4 2.6 13.5L24 34.4 11.9 41.1l2.6-13.5-10-9.4 13.6-1.6z" fill="#F2C14E" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
    </svg>
  )
}

export type StoneKind = 'maze' | 'frame' | 'flip' | 'bubbles' | 'feed' | 'cards' | 'star'

/** 小石頭上今天的玩法（設計稿 2-4：「玩一玩」那顆畫今天的玩法）。白線、不填滿，石頭亮了以後看得清楚 */
export function StoneIcon({ kind }: { kind: StoneKind }) {
  const st = { fill: 'none', stroke: 'currentColor', strokeWidth: 3.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  return (
    <svg className="en-stone-icon" viewBox="0 0 32 32" aria-hidden="true" data-stone={kind}>
      {kind === 'maze' && <path d="M5 5h22v22H5zM5 13h10M27 19H17M13 13v8M19 5v8" {...st} />}
      {kind === 'frame' && (
        <>
          <rect x={5} y={6} width={9} height={20} rx={2} {...st} />
          <rect x={16} y={6} width={11} height={6} rx={2} {...st} />
          <rect x={16} y={20} width={11} height={6} rx={2} {...st} />
        </>
      )}
      {(kind === 'flip' || kind === 'cards') && (
        <>
          <rect x={4} y={7} width={12} height={17} rx={3} {...st} />
          <rect x={16} y={9} width={12} height={17} rx={3} {...st} transform="rotate(8 22 17)" />
        </>
      )}
      {kind === 'bubbles' && (
        <>
          <circle cx={12} cy={18} r={7} {...st} />
          <circle cx={23} cy={10} r={5} {...st} />
          <circle cx={24} cy={23} r={3} {...st} />
        </>
      )}
      {kind === 'feed' && <path d="M5 16c3-8 19-8 22 0-3 8-19 8-22 0zM5 16h22" {...st} />}
      {kind === 'star' && <path d="M16 4l3.5 7.6 8.2 1-6 5.6 1.6 8.1L16 22.3l-7.3 4 1.6-8.1-6-5.6 8.2-1z" {...st} />}
    </svg>
  )
}

/**
 * 一條積木（積木框用，單位是格；整張 SVG 一格 = u）：圓角長方形、上面一排圓形凸點（橫的）或右邊一排（直的不畫凸點，看起來像立著的積木）。
 * ghost：還沒放進去的框（虛線、不填滿）
 */
export function BarBrick({ b, u, color, ghost = false }: { b: Bar; u: number; color: string; ghost?: boolean }) {
  const pad = u * 0.06
  const x = b.x * u + pad
  const y = b.y * u + pad
  const w = b.w * u - pad * 2
  const h = b.h * u - pad * 2
  if (ghost)
    return <rect x={x} y={y} width={w} height={h} rx={u * 0.14} fill="rgba(255,255,255,0.55)" stroke={INK} strokeOpacity={0.45} strokeWidth={u * 0.06} strokeDasharray={`${u * 0.16} ${u * 0.12}`} />
  const studs = b.h === 1 ? Array.from({ length: b.w * 2 }, (_, i) => x + (i + 0.5) * (w / (b.w * 2))) : []
  return (
    <g>
      {studs.map((sx, i) => (
        <rect key={i} x={sx - u * 0.11} y={y - u * 0.1} width={u * 0.22} height={u * 0.14} rx={u * 0.04} fill={color} stroke={INK} strokeWidth={u * 0.045} />
      ))}
      <rect x={x} y={y} width={w} height={h} rx={u * 0.12} fill={color} stroke={INK} strokeWidth={u * 0.06} />
      <rect x={x + u * 0.1} y={y + u * 0.1} width={Math.max(0, w - u * 0.2)} height={u * 0.12} rx={u * 0.06} fill="#fff" opacity={0.35} />
    </g>
  )
}
