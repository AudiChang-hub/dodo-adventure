import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { friendByKey } from '../../lib/achievements'
import { babyToday } from '../../lib/pals-store'
import { say } from '../../lib/audio'
import { PalSticker } from '../../ui/PalSticker'
import './friend.css'

/**
 * 寶寶跟著描（T-206 養成設計第五節 #7「幫寶寶學」）：他描完今天的字母，寶寶在旁邊歪歪扭扭地跟著描一次，*Look! Baby did it too!*。
 * 只在他描完、停著等「下一步」的時候出現，不擋箭頭、不用等它寫完；他自己的描字、作答紀錄都不變。
 */
export function BabyTrace({ strokes }: { strokes: string[] }) {
  const [k] = useState(babyToday)
  const s = k ? friendByKey(k) : null
  const still = useReducedMotion()
  useEffect(() => {
    if (s) void say('pal.baby.trace')
  }, [s])
  if (!s || !k) return null
  return (
    <div className="bt" aria-hidden="true" data-baby-trace="">
      <svg viewBox="0 0 100 130" className="bt-paper">
        <g transform="rotate(-9 50 65) translate(6 8) scale(.88 .96)">
          {strokes.map((d, i) => (
            <motion.path
              key={i}
              d={d}
              fill="none"
              stroke="#E8A35C"
              strokeWidth={9}
              strokeLinecap="round"
              strokeLinejoin="round"
              // 小小的波浪：寶寶的手還不穩
              filter="url(#bt-wobble)"
              initial={still ? false : { pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 1.1, delay: 0.5 + i * 1.15, ease: 'easeInOut', opacity: { duration: 0.01, delay: 0.5 + i * 1.15 } }}
            />
          ))}
        </g>
        <defs>
          <filter id="bt-wobble" x="-20%" y="-20%" width="140%" height="140%">
            <feTurbulence baseFrequency="0.035" numOctaves="1" seed="4" />
            <feDisplacementMap in="SourceGraphic" scale="9" />
          </filter>
        </defs>
      </svg>
      <motion.span className="bt-baby" animate={still ? {} : { rotate: [0, -9, 7, -8, 6, 0] }} transition={{ duration: 0.6 + strokes.length * 1.15, delay: 0.4 }}>
        <PalSticker k={k} def={s.def} />
      </motion.span>
    </div>
  )
}
