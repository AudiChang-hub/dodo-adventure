import { useEffect, useRef, useState, type ReactNode } from 'react'
import { motion, useReducedMotion, type TargetAndTransition } from 'motion/react'
import { say, sfx } from '../../lib/audio'
import { gestureOf, type Pt } from '../../lib/gesture'
import type { Stage } from '../../lib/pals'
import { useLive } from '../../games/logic/kit'
import { firstFinger } from '../../games/NotYet'

/** 點完停這麼久，朋友照著做一樣多下 */
const COPY_WAIT_MS = 650
/** 最多跟著跳幾下（一直連點也不會跳個沒完） */
const COPY_MAX = 5

type Act = { k: number; a: TargetAndTransition; dur: number }
const hops = (n: number): Omit<Act, 'k'> => ({
  a: { y: [0, ...Array.from({ length: n }, () => [-34, 0]).flat()], scaleY: [1, ...Array.from({ length: n }, () => [1.05, 0.93]).flat(), 1].slice(0, n * 2 + 1) },
  dur: 0.42 * n,
})
const PET: Omit<Act, 'k'> = { a: { scaleY: [1, 0.88, 0.9, 0.88, 1], rotate: [0, -5, 5, -4, 0] }, dur: 1.2 }
const SPIN: Omit<Act, 'k'> = { a: { rotate: [0, 380, 360], scale: [1, 1.08, 1] }, dur: 1.1 }
const WOBBLE: Omit<Act, 'k'> = { a: { rotate: [0, -12, 10, -6, 0] }, dur: 0.8 }
/** 大朋友教寶寶：寶寶慢半拍、做得歪歪的 */
export const wobbly = (a: Act): Act => ({ ...a, a: { ...a.a, rotate: [0, -16, 14, -10, 0] }, dur: a.dur * 1.25 })

/**
 * 朋友學他做（T-206 第五節 #5）：點幾下就跳幾下、來回摸就瞇眼、畫圈就轉圈。不錄音、不評分，長越大會的越多：
 * 寶寶只會跳（其他的搖一搖），小朋友會被摸，大朋友會轉圈。第一下照舊馬上念名字（純玩）。
 */
export function Mimic({ stage, onName, onAct, label, children }: { stage: Stage; onName: () => void; onAct?: (a: Act) => void; label: string; children: ReactNode }) {
  const still = useReducedMotion()
  const [act, setAct] = useState<Act>({ k: 0, a: {}, dur: 0 })
  const [press, setPress] = useState(0)
  const pts = useRef<Pt[] | null>(null)
  const n = useRef(0)
  const acts = useRef(0)
  const timer = useRef(0)
  /** 跟著跳的一聲一聲：離開就停 */
  const sounds = useRef<number[]>([])
  const live = useLive()
  const told = useRef(false)
  useEffect(
    () => () => {
      clearTimeout(timer.current)
      sounds.current.forEach(clearTimeout)
    },
    [],
  )

  const run = (x: Omit<Act, 'k'>) => {
    const next = { ...x, k: ++acts.current }
    setAct(next)
    onAct?.(next)
  }

  const end = () => {
    const ps = pts.current
    pts.current = null
    if (!ps) return
    const g = gestureOf(ps)
    if (g === 'tap') {
      n.current++
      setPress((x) => x + 1)
      sfx.pop()
      if (n.current === 1) onName()
      clearTimeout(timer.current)
      timer.current = window.setTimeout(() => {
        if (!live.current) return
        const c = Math.min(COPY_MAX, n.current)
        n.current = 0
        run(hops(c))
        sounds.current = Array.from({ length: c }, (_, i) => window.setTimeout(() => live.current && sfx.boing(), i * 420))
        if (c > 1 && !told.current) {
          told.current = true
          void say('pal.copy')
        }
      }, COPY_WAIT_MS)
      return
    }
    if (g === 'none') return
    if (g === 'circle' && stage >= 2) {
      sfx.whoosh()
      return run(SPIN)
    }
    sfx.chime(2)
    run(stage >= 1 ? PET : WOBBLE)
  }

  return (
    <button
      type="button"
      className="fc-friend"
      aria-label={label}
      data-acts={act.k || undefined}
      onPointerDown={(e) => {
        if (!firstFinger(e)) return
        try {
          e.currentTarget.setPointerCapture(e.pointerId)
        } catch {
          /* 不能抓住就照一般的 */
        }
        pts.current = [{ x: e.clientX, y: e.clientY }]
      }}
      onPointerMove={(e) => firstFinger(e) && pts.current?.push({ x: e.clientX, y: e.clientY })}
      onPointerUp={(e) => firstFinger(e) && end()}
      onPointerCancel={() => (pts.current = null)}
      // 鍵盤：Enter 當成點一下（手指的 click 跟在 pointerup 後面，detail 不是 0，不重複算）
      onClick={(e) => {
        if (e.detail !== 0) return
        pts.current = [{ x: 0, y: 0 }]
        end()
      }}
    >
      <motion.span key={`p${press}`} className="fc-press" animate={press && !still ? { scale: [1, 0.94, 1] } : {}} transition={{ duration: 0.18 }}>
        <motion.span key={act.k} className="fc-friend-art" animate={act.k && !still ? act.a : {}} transition={{ duration: act.dur, ease: 'easeInOut' }}>
          {children}
        </motion.span>
      </motion.span>
    </button>
  )
}
export type { Act }
