import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Emoji } from '../../art/Emoji'
import { Hand } from '../../games/Demo'
import { wait } from '../../games/lines'
import { pointIn, type PartCtx } from '../math/kit'
import { say, sfx } from '../../lib/audio'
import { logAttempt } from '../../lib/record'
import { ANSWER_TAP, useTaps } from '../../ui/tap'
import { TOY_ICON, TOY_ZH, litOf, markToyDone, type ToyChoice, type ToyKind } from './plan'
import { lineCount, lineKey, manyKey } from './lines'
import { toyRecord } from './record'
import './toy.css'

export { lineCount }

/**
 * 數學課用真玩具的那一段（T-194）：「Line up three!」他把玩具排在平板前面，排一個就點一下畫面上的格子，
 * 波波跟著數 one、two、three；最後一格亮了說 Three cars!（點哪一格都是亮下一格，排的順序不用對）。
 * 點太多不算錯：格子都亮了以後再點只有輕輕一聲。沒有對錯、不算熟練（記一筆 explore）。
 * 第一次（demo）先示範：手點第一格、波波數 one，格子收回去，Your turn! 再換他（先教、再一起做）。
 * 做完交給課（onDone），課照舊停住等「下一步」的大箭頭。點波波：再說一次 Line up three!。
 */
export function ToyLine({ ctx, kind, choice, demo, onDone }: { ctx: PartCtx; kind: ToyKind; choice: ToyChoice; demo: boolean; onDone: () => void }) {
  const n = lineCount(ctx.lesson.n)
  const tap = useTaps()
  const live = useRef(true)
  const [lit, setLit] = useState(0)
  const [ready, setReady] = useState(false)
  const [hand, setHand] = useState<{ x: number; y: number; tap: number } | null>(null)
  const taps = useRef(0)
  const extra = useRef(0)
  const over = useRef(false)
  const t0 = useRef(performance.now())
  const layer = useRef<HTMLDivElement>(null)
  const slots = useRef<(HTMLButtonElement | null)[]>([])

  useEffect(() => {
    live.current = true
    ctx.host.current = () => void say(lineKey(n))
    void (async () => {
      await wait(0)
      await say(lineKey(n))
      if (!live.current) return
      if (demo) {
        // 先教：手點第一格，波波數 one；格子收回去，再換他
        ctx.demo(true)
        await say('teach.watch.bobo')
        if (!live.current) return
        const p = pointIn(slots.current[0], layer.current, 0.5, 0.55)
        if (p) setHand({ ...p, tap: 0 })
        await wait(700)
        if (!live.current) return
        if (p) setHand({ ...p, tap: 1 })
        sfx.count(1)
        setLit(1)
        await say('m.num.1')
        await wait(500)
        if (!live.current) return
        setHand(null)
        setLit(0)
        ctx.demo(false)
        await say('teach.turn.bobo')
        if (!live.current) return
      }
      t0.current = performance.now()
      setReady(true)
    })()
    return () => {
      live.current = false
      ctx.host.current = null
      ctx.demo(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const press = () => {
    if (!ready) return
    if (over.current || taps.current >= n) {
      // 點太多（都亮了以後再點）：不算錯，輕輕一聲，記下來（家長區看得到）
      extra.current++
      sfx.tap()
      return
    }
    taps.current++
    const k = litOf(taps.current, n)
    setLit(k)
    sfx.count(k)
    if (k < n) return void say(`m.num.${k}`)
    over.current = true
    ctx.ping()
    ctx.mood('cheer')
    void (async () => {
      await say(`m.num.${k}`)
      if (!live.current) return
      await say(manyKey(kind, n))
      void logAttempt(toyRecord('math', 'line', kind, choice, performance.now() - t0.current, { n, extra: extra.current, demo: demo ? 1 : 0 }, String(n)))
      void markToyDone('math')
      if (!live.current) return
      ctx.mood('idle')
      onDone()
    })()
  }

  return (
    <div className="toy-line" data-toy-line={n} data-lit={lit} data-ready={ready ? '1' : undefined}>
      {/* 平板前面那一排：一格放一個玩具（還沒放：淡淡的影子；放了：玩具出來） */}
      <div className="toy-line-row" style={{ ['--n' as string]: n }}>
        {Array.from({ length: n }, (_, i) => (
          <button
            key={i}
            ref={(el) => {
              slots.current[i] = el
            }}
            type="button"
            className={`toy-slot${i < lit ? ' is-lit' : ''}`}
            data-slot={i}
            aria-label={`第 ${i + 1} 個${TOY_ZH[kind]}`}
            {...tap(`slot${i}`, press, ANSWER_TAP)}
          >
            <span className="toy-slot-ghost" aria-hidden="true">
              <Emoji name={TOY_ICON[kind]} />
            </span>
            <AnimatePresence>
              {i < lit && (
                <motion.span key="t" className="toy-slot-thing" aria-hidden="true" initial={{ opacity: 0, y: -24, scale: 0.8 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }} transition={{ type: 'spring', stiffness: 320, damping: 20 }}>
                  <Emoji name={TOY_ICON[kind]} />
                </motion.span>
              )}
            </AnimatePresence>
            {i < lit && (
              <span className="toy-slot-num" aria-hidden="true">
                {i + 1}
              </span>
            )}
          </button>
        ))}
      </div>
      <div className="toy-hand-layer" ref={layer} aria-hidden="true">
        <AnimatePresence>{hand && <Hand key="h" x={hand.x} y={hand.y} tap={hand.tap} size="min(9cqw, 13cqh)" />}</AnimatePresence>
      </div>
    </div>
  )
}
