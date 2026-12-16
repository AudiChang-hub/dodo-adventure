import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { Emoji } from '../../art/Emoji'
import { GLYPHS } from '../../games/draw/glyphs'
import { tween, easeInOut } from '../../games/Demo'
import { say, sfx } from '../../lib/audio'
import { logAttempt } from '../../lib/record'
import { useTaps } from '../../ui/tap'
import { TOY_ICON, TOY_ZH, markToyDone, type ToyChoice, type ToyKind } from './plan'
import { DREW, WATCH_DRAW, drawKey } from './lines'
import { toyRecord } from './record'
import './toy.css'

/** 豆豆拿玩具在空中畫一次要多久（設計稿：約 3 秒） */
export const DRAW_DEMO_MS = 3000
/** 玩具的大小（字母座標 100 × 140 裡） */
const TOY = 30

/**
 * 英文課用真玩具的那一段（T-194）：先教——豆豆說 Watch me draw!，畫面上的玩具沿著今天的大寫字母的筆順飛一次（約 3 秒，
 * 後面留下一條線）；再一起做——Draw C in the air!，請他拿著自己的玩具（或手指）在空中畫。畫的時候畫面不用點，
 * 畫好了大人或孩子點右邊的大圖（玩具和一條畫過的線，沒有字）→ Great drawing, buddy! → 交給課（onDone）。
 * 減少動態：玩具不飛，字母的線直接整個出來，玩具停在起筆的地方。沒有對錯、不算熟練（記一筆 explore）。
 * 筆順用描字的 GLYPHS（games/draw/glyphs.ts），跟描字教的一樣。
 */
export function ToyDraw({ kind, letter, choice, onDone }: { kind: ToyKind; letter: string; choice: ToyChoice; onDone: () => void }) {
  const strokes = GLYPHS[letter] ?? GLYPHS.A
  const still = !!useReducedMotion()
  const tap = useTaps()
  const live = useRef(true)
  const paths = useRef<(SVGPathElement | null)[]>([])
  /** 每一筆畫到哪裡（0～1） */
  const [drawn, setDrawn] = useState<number[]>(() => strokes.map(() => (still ? 1 : 0)))
  const [toyAt, setToyAt] = useState<{ x: number; y: number } | null>(null)
  const [phase, setPhase] = useState<'watch' | 'you' | 'done'>('watch')
  const t0 = useRef(performance.now())
  const picked = useRef(false)

  useEffect(() => {
    live.current = true
    const alive = () => live.current
    const start = () => {
      const p = paths.current[0]
      if (!p) return
      const s = p.getPointAtLength(0)
      setToyAt({ x: s.x, y: s.y })
    }
    void (async () => {
      start()
      const talk = say(WATCH_DRAW)
      if (!still) {
        // 照每一筆的長度分 3 秒
        const lens = paths.current.map((p) => p?.getTotalLength() ?? 0)
        const total = lens.reduce((a, b) => a + b, 0) || 1
        for (let i = 0; i < strokes.length; i++) {
          const p = paths.current[i]
          if (!p || !live.current) break
          const len = lens[i]
          await tween(
            (DRAW_DEMO_MS * len) / total,
            (f) => {
              const q = p.getPointAtLength(len * f)
              setToyAt({ x: q.x, y: q.y })
              setDrawn((d) => d.map((v, j) => (j === i ? f : v)))
            },
            alive,
            easeInOut,
          )
        }
      }
      await talk
      if (!live.current) return
      // 換他：玩具回到起筆的地方
      start()
      setPhase('you')
      t0.current = performance.now()
      await say(drawKey(letter))
    })()
    return () => {
      live.current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const finish = () => {
    if (phase !== 'you' || picked.current) return
    picked.current = true
    setPhase('done')
    sfx.correct()
    void logAttempt(toyRecord('english', 'draw', kind, choice, performance.now() - t0.current, {}, letter))
    void markToyDone('english')
    void say(DREW).then(() => {
      if (live.current) onDone()
    })
  }

  return (
    <div className="toy-draw" data-toy-draw={letter} data-phase={phase}>
      <svg className="toy-draw-board" viewBox="-10 0 120 140" aria-hidden="true">
        {strokes.map((d, i) => (
          <path key={`g${i}`} d={d} className="toy-draw-ghost" />
        ))}
        {strokes.map((d, i) => (
          <path
            key={`t${i}`}
            ref={(el) => {
              paths.current[i] = el
            }}
            d={d}
            className="toy-draw-trail"
            pathLength={1}
            strokeDasharray="1 1"
            strokeDashoffset={1 - (drawn[i] ?? 0)}
          />
        ))}
        {toyAt && (
          <g transform={`translate(${toyAt.x - TOY / 2} ${toyAt.y - TOY / 2})`} className={phase === 'you' ? 'toy-draw-toy is-ready' : 'toy-draw-toy'}>
            <Emoji name={TOY_ICON[kind]} size={TOY} />
          </g>
        )}
      </svg>
      {phase !== 'watch' && (
        <motion.button
          type="button"
          className={`toy-card toy-draw-done${phase === 'done' ? ' is-picked' : ''}`}
          data-toy-drew=""
          aria-label={`畫好了（${TOY_ZH[kind]}畫過的線）`}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 240, damping: 22 }}
          whileTap={{ scale: 0.95 }}
          {...tap('drew', finish)}
        >
          <DrewArt kind={kind} />
        </motion.button>
      )}
    </div>
  )
}

/** 「畫好了」的圖：玩具後面拖著一條彎彎的線、尾巴一顆星（畫完了） */
function DrewArt({ kind }: { kind: ToyKind }) {
  return (
    <svg className="toy-drew-art" viewBox="0 0 160 130" aria-hidden="true">
      <path d="M18 104 C40 40 78 118 104 60" fill="none" stroke="#8FCBAA" strokeWidth={10} strokeLinecap="round" />
      <path d="M22 24l5 10.6 11.4 1.4-8.4 7.9 2.2 11.3L22 49.6l-10.2 5.6 2.2-11.3-8.4-7.9L17 34.6z" fill="#F2C14E" stroke="#2E2A25" strokeWidth={3} strokeLinejoin="round" />
      <g transform="translate(92 22)">
        <Emoji name={TOY_ICON[kind]} size={58} />
      </g>
    </svg>
  )
}
