import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Hand } from '../../games/Demo'
import { useIdle } from '../../games/idle'
import { onBlank, useFlow, useListenGate, wiggle } from '../../games/barge'
import { firstFinger, localPoint, useNotYet } from '../../games/NotYet'
import { PACE } from '../../games/pace'
import { praiseKey, wait } from '../../games/lines'
import { heardSince, say, sfx } from '../../lib/audio'
import { logAttempt } from '../../lib/record'
import { Sparkles } from '../../ui/Sparkles'
import { useLive, useStopInside } from '../../games/logic/kit'
import { pointIn } from '../math/kit'
import { BRICK_COLORS, BarBrick } from './a3-art'
import { FRAME_BARS, FRAME_H, FRAME_W, MAKE_GAME } from './today-plan'
import type { MakeResult } from './LetterMaze'

/** 一格多大（SVG 單位） */
const U = 20

/**
 * 積木框（英文課「做出來」之一，T-174 A3，設計稿第三節）：三個字母形狀的框（例：E、F、H，虛線），Build the E!
 * - 點對的框：其他兩個淡掉，Here comes E!，下面出一排積木；之後每點一下（點積木、點框都可以，不用拖，TOUCH-2），
 *   一條積木飛進框裡（照寫字的順序），蓋好了亮起來、念 E…。
 * - 點錯的框：輕晃一下、不說話（T-109：點錯、亂點都平平的），記一次錯；錯 2 次以後手指著對的框。
 * - 聽完才算（T-173）：Build the E! 念完以前點的不算（晃一下、Listen first! 再念一次）。剛出來的 0.5 秒不收。
 * - 發呆 8 秒：還沒選框，手指著對的框；選好了，手指著積木。15 秒再念一次題目。
 * 作答紀錄一筆（蓋好的時候）：game en-frame、skill letter:E、options 三個框的字母、answer E；
 * firstTryCorrect ＝ 第一次就點對的框、聽完才點；第一次點的時候手正指著、或錯 2 次以後手帶著的 → guided（一起做）。
 */
export function Frame({ target, letters, onDone }: { target: string; letters: readonly string[]; onDone: (r: MakeResult) => void }) {
  const still = useReducedMotion()
  const prompt = [`en.build.${target}`]
  const bars = FRAME_BARS[target] ?? FRAME_BARS.E
  const [picked, setPicked] = useState(false)
  const [placed, setPlaced] = useState(0)
  const [awake, setAwake] = useState(false)
  const [glad, setGlad] = useState(false)
  const [hand, setHand] = useState<{ on: 'frame' | 'pile'; tap: number } | null>(null)
  const handOn = useRef(false)
  const layer = useRef<HTMLDivElement | null>(null)
  const frames = useRef(new Map<string, HTMLElement>())
  const pile = useRef<HTMLButtonElement | null>(null)
  const live = useLive()
  useStopInside()
  const flow = useFlow()
  const lg = useListenGate()
  const idle = useIdle()
  const notYet = useNotYet()
  const phase = useRef<'ask' | 'turn' | 'build' | 'busy' | 'done'>('ask')
  const armed = useRef(false)
  const taps = useRef<{ pick: string; ms: number }[]>([])
  const t0 = useRef(0)
  const since = useRef(performance.now())
  const heard = useRef(false)
  const led = useRef(false)
  const helped = useRef(false)
  const misses = useRef(0)
  const placedRef = useRef(0)

  const point = (on: 'frame' | 'pile') => {
    handOn.current = true
    setHand((h) => ({ on, tap: (h?.tap ?? 0) + 1 }))
  }
  const dropHand = () => {
    handOn.current = false
    setHand(null)
  }

  const startIdle = () => {
    let asked = false
    idle.start(
      {
        repeat: () => {
          if (phase.current === 'turn') {
            helped.current = true
            point('frame')
          } else if (phase.current === 'build') point('pile')
        },
        hint: () => {
          if (asked || phase.current !== 'turn' || !live.current) return
          asked = true
          void say(...prompt)
        },
      },
      { repeat: 8_000, hint: 7_000 },
    )
  }

  const open = () => {
    phase.current = 'turn'
    lg.wake()
    setAwake(true)
    if (!t0.current) t0.current = performance.now()
    startIdle()
  }

  useEffect(() => {
    live.current = true
    const ok = flow.begin(live)
    const arm = window.setTimeout(() => {
      if (live.current) armed.current = true
    }, PACE.BARGE_ARM)
    void (async () => {
      await wait(350)
      if (!ok()) return
      since.current = performance.now()
      await lg.ask(() => setAwake(true), prompt, ok)
      if (!ok()) return
      open()
    })()
    return () => {
      live.current = false
      clearTimeout(arm)
      idle.stop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const finish = async () => {
    phase.current = 'done'
    idle.stop()
    dropHand()
    const clean = misses.current === 0
    const ledHere = led.current || helped.current
    void logAttempt({
      station: 'english',
      game: MAKE_GAME.frame,
      itemId: `frame:${target}`,
      skill: `letter:${target}`,
      phase: ledHere ? 'guided' : 'quiz',
      level: 1,
      options: [...letters],
      answer: target,
      taps: taps.current,
      firstTryCorrect: clean && heard.current,
      attempts: misses.current + 1,
      responseMs: Math.round(performance.now() - t0.current),
      hintUsed: helped.current,
      heard: heard.current,
      metrics: { ...lg.gate.metrics(), ...(misses.current ? { miss: misses.current } : {}), ...(ledHere ? { led: 1 } : {}) },
    })
    const full = clean && heard.current && !ledHere
    setGlad(true)
    if (full) sfx.correct()
    else sfx.pop()
    await say(...(full ? [praiseKey('dodo'), `en.pop.${target.toLowerCase()}`] : [`en.pop.${target.toLowerCase()}`]))
    await wait(600)
    if (live.current) onDone({ clean: clean && heard.current, led: ledHere })
  }

  /** 一條積木飛進去 */
  const addBar = () => {
    if (phase.current !== 'build') return
    idle.poke()
    if (handOn.current) dropHand()
    const n = placedRef.current + 1
    placedRef.current = n
    setPlaced(n)
    sfx.count(n)
    if (n >= bars.length) {
      phase.current = 'busy'
      void wait(still ? 100 : 450).then(() => live.current && void finish())
    }
  }

  const pickFrame = async (L: string, el: HTMLElement | null, e?: ReactPointerEvent) => {
    if (!armed.current || phase.current === 'done' || phase.current === 'busy') {
      if (e && layer.current) {
        const p = localPoint(layer.current, e.clientX, e.clientY)
        notYet.ping(p.x, p.y)
      }
      return
    }
    if (phase.current === 'build') return addBar()
    if (lg.early(el, 'dodo', flow, live, () => setAwake(true), prompt, open)) return
    if (phase.current !== 'turn') {
      flow.cut()
      open()
    }
    idle.poke()
    if (!taps.current.length) {
      heard.current = heardSince(prompt[0], since.current)
      led.current = handOn.current
    }
    taps.current.push({ pick: L, ms: Math.round(performance.now() - t0.current) })
    if (L !== target) {
      misses.current++
      wiggle(el)
      sfx.gentle()
      if (misses.current >= 2) {
        helped.current = true
        point('frame')
      }
      return
    }
    dropHand()
    setPicked(true)
    phase.current = 'busy'
    sfx.pop()
    const ok = flow.begin(live)
    await say(`en.here.${target}`)
    if (!ok()) return
    phase.current = 'build'
    startIdle()
  }

  const blank = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!onBlank(e.target) || !firstFinger(e.nativeEvent) || !layer.current) return
    // 選好框以後：點哪裡都算放一條（不用點準）
    if (phase.current === 'build') return addBar()
    const p = localPoint(layer.current, e.clientX, e.clientY)
    notYet.ping(p.x, p.y)
  }

  const handPt =
    hand && layer.current
      ? hand.on === 'frame'
        ? pointIn(frames.current.get(target), layer.current, 0.5, 0.55)
        : pointIn(pile.current, layer.current, 0.5, 0.55)
      : null
  return (
    <div className={`en-frames${picked ? ' is-picked' : ''}`} ref={layer} onPointerDown={blank} data-target={target} data-placed={placed} data-done={glad ? '1' : undefined}>
      <div className="en-frames-row">
        {letters.map((L) => {
          const mine = L === target
          const hide = picked && !mine
          return (
            <motion.button
              key={L}
              ref={(el: HTMLButtonElement | null) => {
                if (el) frames.current.set(L, el)
              }}
              type="button"
              className={`en-frame lg-wakeable${awake ? '' : ' lg-listening'}${picked && mine ? ' is-mine' : ''}${glad && mine ? ' is-glad' : ''}`}
              aria-label={`${L} 的框`}
              data-letter={L}
              data-answer={mine ? '1' : undefined}
              animate={{ opacity: hide ? 0.18 : 1, scale: picked && mine && !still ? 1.06 : 1 }}
              transition={{ duration: 0.4 }}
              style={{ pointerEvents: hide ? 'none' : undefined }}
              onPointerDown={(e) => {
                if (firstFinger(e.nativeEvent)) void pickFrame(L, e.currentTarget, e)
              }}
              onClick={(e) => {
                if (e.detail === 0) void pickFrame(L, e.currentTarget)
              }}
            >
              <svg viewBox={`${-U * 0.3} ${-U * 0.4} ${FRAME_W * U + U * 0.6} ${FRAME_H * U + U * 0.7}`} aria-hidden="true">
                {(FRAME_BARS[L] ?? []).map((b, i) => (
                  <BarBrick key={`g${i}`} b={b} u={U} color="#fff" ghost />
                ))}
                {mine &&
                  bars.slice(0, placed).map((b, i) => (
                    <motion.g key={`b${i}`} initial={still ? { opacity: 0 } : { opacity: 0, y: U * 4 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 300, damping: 22 }}>
                      <BarBrick b={b} u={U} color={BRICK_COLORS[i % BRICK_COLORS.length]} />
                    </motion.g>
                  ))}
              </svg>
              {glad && mine && <Sparkles count={14} />}
            </motion.button>
          )
        })}
      </div>
      <AnimatePresence>
        {picked && placed < bars.length && (
          <motion.button
            key="pile"
            ref={pile}
            type="button"
            className="en-frame-pile"
            aria-label="積木"
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            onPointerDown={(e) => {
              if (firstFinger(e.nativeEvent)) addBar()
            }}
            onClick={(e) => {
              if (e.detail === 0) addBar()
            }}
          >
            <svg viewBox={`0 ${-U * 0.3} ${(bars.length - placed) * U * 2.3} ${U * 1.3}`} aria-hidden="true">
              {bars.slice(placed).map((_, i) => (
                <BarBrick key={i} b={{ x: i * 2.3, y: 0, w: 2, h: 1 }} u={U} color={BRICK_COLORS[(placed + i) % BRICK_COLORS.length]} />
              ))}
            </svg>
          </motion.button>
        )}
      </AnimatePresence>
      <AnimatePresence>{handPt && <Hand key={`h-${hand!.on}`} x={handPt.x} y={handPt.y} tap={hand!.tap} size="min(100px, 12vmin)" cuff="#BFE0CC" />}</AnimatePresence>
      {notYet.view}
    </div>
  )
}
