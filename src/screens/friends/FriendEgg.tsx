import { motion, useReducedMotion } from 'motion/react'
import { artOf, type ArtCat } from '../../content/sticker-art'
import type { ReactNode } from 'react'

/** 蛋的花紋跟裡面那一類有關（T-206 第五節 #1）：恐龍綠斑、車子格子旗、動物掌印、海裡波浪… */
const HUE: Record<ArtCat, string> = { dino: '#9FC7A6', car: '#D9776B', animal: '#E0B07A', sea: '#9DBFE0', bug: '#E8C35A', fruit: '#E8A09A', treat: '#E9B6CB', sky: '#B5B8DF', toy: '#C4B3DD' }
const INK = '#2E2A25'

/** 從蛋頂露出來的一點點（120×150 座標，蛋頂在 (60, 34)）：尾巴、輪子、耳朵、魚鰭、觸角、葉子… */
const PEEK: Record<ArtCat, ReactNode> = {
  dino: <path d="M50 44C48 26 54 12 74 6C70 14 72 24 70 44Z" fill="#00D26A" />,
  car: (
    <g>
      <circle cx={60} cy={26} r={17} fill="#4A443C" />
      <circle cx={60} cy={26} r={7} fill="#E6DECF" stroke="none" />
    </g>
  ),
  animal: (
    <g>
      <path d="M40 44C34 22 42 8 50 10C56 14 56 30 54 44Z" fill="#C98F5A" />
      <path d="M66 44C64 28 66 14 72 10C80 10 86 24 80 44Z" fill="#C98F5A" />
    </g>
  ),
  sea: <path d="M42 44C46 26 58 14 78 12C70 22 72 34 78 44Z" fill="#00A6ED" />,
  bug: (
    <g fill="none">
      <path d="M54 44C52 26 46 18 38 16M66 44C68 26 74 18 82 16" />
      <circle cx={37} cy={15} r={5} fill="#4A443C" />
      <circle cx={83} cy={15} r={5} fill="#4A443C" />
    </g>
  ),
  fruit: <path d="M58 44C56 34 58 26 62 20C70 10 86 12 90 20C82 32 70 32 64 30L64 44Z" fill="#6BAF6B" />,
  treat: (
    <g>
      <path d="M44 44C40 28 50 14 60 14C72 14 80 28 76 44Z" fill="#F2A7C3" />
      <circle cx={60} cy={13} r={6} fill="#D9433F" />
    </g>
  ),
  sky: <path d="M60 4L66 20L83 21L70 32L74 46H46L50 32L37 21L54 20Z" fill="#F6DE95" />,
  toy: <path d="M60 44C40 38 40 8 60 6C80 8 80 38 60 44Z" fill="#E8605A" />,
}

function Pattern({ cat }: { cat: ArtCat }) {
  const c = HUE[cat]
  if (cat === 'car')
    return (
      <g fill={c}>
        {Array.from({ length: 10 }, (_, i) => (
          <rect key={i} x={20 + (i % 5) * 18 + (i > 4 ? 9 : 0)} y={90 + (i > 4 ? 9 : 0)} width={9} height={9} />
        ))}
      </g>
    )
  if (cat === 'sea') return <path d="M22 84q9-9 19 0t19 0t19 0t19 0M22 104q9-9 19 0t19 0t19 0t19 0" fill="none" stroke={c} strokeWidth={6} />
  if (cat === 'animal')
    return (
      <g fill={c}>
        {[
          [42, 78],
          [78, 104],
          [76, 66],
        ].map(([x, y]) => (
          <g key={x}>
            <ellipse cx={x} cy={y + 5} rx={7.5} ry={6} />
            <circle cx={x - 7} cy={y - 4} r={3} />
            <circle cx={x} cy={y - 7} r={3} />
            <circle cx={x + 7} cy={y - 4} r={3} />
          </g>
        ))}
      </g>
    )
  return (
    <g fill={c}>
      <circle cx={43} cy={78} r={8} />
      <circle cx={77} cy={106} r={10} />
      <circle cx={74} cy={64} r={6} />
      <circle cx={40} cy={112} r={6} />
    </g>
  )
}

/**
 * 今天的蛋（T-206 第五節 #1「孵蛋前的期待」）：蛋頂破一個小洞，露出裡面朋友的一點點，花紋跟牠那一類有關。
 * 豆豆問 Who is it?，猜不猜都可以、沒有對錯。敲一下就往上多冒一點，敲三下孵出來。
 */
export function FriendEgg({ art, cracks }: { art: string; cracks: number }) {
  const still = useReducedMotion()
  const cat = artOf(art)?.cat ?? 'toy'
  const body = 'M60 34C86 34 102 78 102 100C102 126 84 140 60 140C36 140 18 126 18 100C18 78 34 34 60 34Z'
  return (
    <svg viewBox="0 0 120 150" width="100%" height="100%" aria-hidden="true" data-peek={cat}>
      <ellipse cx={60} cy={143} rx={36} ry={5} fill="rgba(46,42,37,0.16)" />
      <g strokeLinejoin="round" strokeLinecap="round">
        <motion.g stroke={INK} strokeWidth={3} initial={false} animate={{ y: 6 - cracks * 5, rotate: still ? 0 : cracks % 2 ? 5 : -3 }} transition={{ type: 'spring', stiffness: 220, damping: 12 }}>
          {PEEK[cat]}
        </motion.g>
        <path d={body} fill="#FBF5E6" stroke={INK} strokeWidth={4} />
        <clipPath id="fe-shell">
          <path d={body} />
        </clipPath>
        <g clipPath="url(#fe-shell)">
          <Pattern cat={cat} />
        </g>
        <path d={body} fill="none" stroke={INK} strokeWidth={4} />
        {/* 蛋頂的小洞邊 */}
        <path d="M40 46L47 39L54 46L61 38L68 46L75 39L81 46" fill="none" stroke={INK} strokeWidth={3.2} />
        {cracks >= 1 && <path d="M58 46L52 58L62 66L54 78" fill="none" stroke={INK} strokeWidth={3} />}
        {cracks >= 2 && <path d="M22 92L34 84L44 94L56 84L66 94L78 84L88 94L99 88" fill="none" stroke={INK} strokeWidth={3.2} />}
      </g>
    </svg>
  )
}
