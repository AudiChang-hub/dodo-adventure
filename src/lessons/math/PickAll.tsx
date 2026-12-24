import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Hand } from '../../games/Demo'
import { WaitShield, firstFinger, localPoint, nearest, useNotYet } from '../../games/NotYet'
import { onBlank, useFlow, useListenGate, wiggle } from '../../games/barge'
import { wait } from '../../games/lines'
import { useIdle } from '../../games/idle'
import { PACE } from '../../games/pace'
import { heardSince, say, sfx } from '../../lib/audio'
import { logAttempt } from '../../lib/record'
import { shuffle } from '../../lib/random'
import { pointIn, useLive, type PartCtx } from './kit'
import { TOPIC_GAME, topicOptions, type Shape, type TopicQ } from './topic-plan'
import { BinBack, BinFront, SHAPE_COLORS, ShapeView, SortBall } from './topic-art'
import './topic.css'

type Pt = { x: number; y: number }

/** 箱子（下面中間偏右，左下角留給波波）：中心 x、上緣 y（百分比） */
const BIN = { x: 57, y: 63 }
/** 東西擺在上面：4 顆球一排、6 個形狀兩排 */
const ROW4: Pt[] = [31, 47, 63, 79].map((x) => ({ x, y: 30 }))
const ROW6: Pt[] = [
  { x: 37, y: 19 },
  { x: 56, y: 19 },
  { x: 75, y: 19 },
  { x: 37, y: 45 },
  { x: 56, y: 45 },
  { x: 75, y: 45 },
]
/** 撿進箱子的第 k 個放哪裡（一共 n 個要撿） */
const binSlot = (k: number, n: number): Pt => ({ x: BIN.x + (k - (n - 1) / 2) * 10, y: BIN.y + 7 })

const ZH: Record<string, string> = { big: '大球', small: '小球', circle: '圓形', square: '正方形', triangle: '三角形' }

/**
 * 今天的小主題的做出來（T-174 A2）：撿撿看。
 * - sort（收拾大小）：4 顆同一種球（2 大 2 小，大的直徑是小的 2 倍），「Big! Big balls in the box!」只撿大的（或小的）。
 * - pickshape（形狀撿撿看）：6 個形狀（每種 2 個），「Circle! Pick up every circle!」只撿說的那種。形狀一律正放、大小相近，
 *   顏色每個隨機（6 個顏色打散，跟形狀沒有關係，不能靠顏色找）。
 * 東西排在上面（一排或兩排），下面一個箱子：
 * - 點對的那種：飛進箱子（下半部被箱子前板擋住）；點錯的：輕晃一下、不收（記一次錯），不說話（T-109：點錯、亂點都平平的）。
 * - 錯兩次以後：手指著剩下的一個（之後每撿一個，手換指下一個）。
 * - 全部撿完：「You got them all!」（沒點錯過、聽完才點、不是看手的：叮咚）。
 * 聽完才算（T-173）：題目念完以前點的不算（晃一下、Listen first! 重念）。閒置：15 秒再念題目 → 再 15 秒手指著剩下的一個。
 * 記錄一筆：skill 是概念、game m-sort／m-pick-shape、options 是每一個東西（0:big…）、answer 是要撿的那種、taps 每一次點擊；
 * firstTryCorrect＝沒點錯過而且聽完才點；第一次點的時候手正指著、或沒點錯但手指過才撿完的 → guided。
 */
export function PickAllPart({ ctx, q }: { ctx: PartCtx; q: Extract<TopicQ, { kind: 'sort' | 'pickshape' }> }) {
  const sort = q.kind === 'sort'
  const prompt = [`ma.kw.${q.word}`, `${sort ? 'ma.sort' : 'ma.pick'}.${q.word}`]
  const game = TOPIC_GAME[q.kind]
  const items: string[] = q.items
  const [colors] = useState(() => shuffle(SHAPE_COLORS))
  const targets = items.map((it, i) => (it === q.word ? i : -1)).filter((i) => i >= 0)
  const place = items.length > 4 ? ROW6 : ROW4
  const still = useReducedMotion()

  const [taken, setTakenState] = useState<number[]>([])
  const takenRef = useRef<number[]>([])
  const [things, setThings] = useState(false)
  const reveal = () => setThings(true)
  const [hold, setHold] = useState(true)
  const [hand, setHand] = useState<{ x: number; y: number; tap: number } | null>(null)
  const handOn = useRef(false)
  const [hintAt, setHintAt] = useState<number | null>(null)
  const [glad, setGlad] = useState(false)
  const live = useLive()
  const flow = useFlow()
  const lg = useListenGate()
  const idle = useIdle()
  const notYet = useNotYet()
  const layer = useRef<HTMLDivElement | null>(null)
  const els = useRef(new Map<number, HTMLElement>())
  const phase = useRef<'ask' | 'turn' | 'done'>('ask')
  const armed = useRef(false)
  const taps = useRef<{ pick: string; ms: number }[]>([])
  const t0 = useRef(0)
  const since = useRef(performance.now())
  const heard = useRef(false)
  const led = useRef(false)
  const helped = useRef(false)
  const misses = useRef(0)

  /** 還沒撿的第一個要撿的 */
  const nextTarget = () => targets.find((i) => !takenRef.current.includes(i))

  const pointAt = (i: number | undefined) => {
    if (i === undefined) return
    const p = pointIn(els.current.get(i), layer.current, 0.5, 0.55)
    if (!p) return
    handOn.current = true
    setHintAt(i)
    setHand((h) => ({ x: p.x, y: p.y, tap: (h?.tap ?? 0) + 1 }))
  }
  const dropHand = () => {
    handOn.current = false
    setHintAt(null)
    setHand(null)
  }

  /** 閒置第二段、點波波、錯兩次以後：手指著剩下的一個 */
  const nudge = () => {
    if (phase.current !== 'turn') return
    helped.current = true
    pointAt(nextTarget())
  }

  const open = () => {
    phase.current = 'turn'
    lg.wake()
    setThings(true)
    if (!t0.current) t0.current = performance.now()
    idle.start({ repeat: () => live.current && void say(...prompt), hint: nudge })
  }

  const takeOver = () => {
    flow.cut()
    setThings(true)
    open()
  }

  useEffect(() => {
    const boot = window.setTimeout(async () => {
      // 排好了還沒開口就離開：不在下一個畫面開口（T-211）
      if (!live.current) return
      const ok = flow.begin(live)
      since.current = performance.now()
      await lg.ask(reveal, prompt, ok)
      if (!ok()) return
      open()
    }, 0)
    const arm = window.setTimeout(() => {
      if (!live.current || phase.current === 'done') return
      armed.current = true
      setHold(false)
    }, PACE.BARGE_ARM)
    const mine = () => {
      if (phase.current !== 'turn') return
      idle.poke()
      void say(...prompt)
      nudge()
    }
    ctx.host.current = mine
    return () => {
      clearTimeout(boot)
      clearTimeout(arm)
      idle.stop()
      if (ctx.host.current === mine) ctx.host.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const finish = async () => {
    phase.current = 'done'
    setHold(true)
    idle.stop()
    dropHand()
    const clean = misses.current === 0
    const ledHere = led.current || (clean && helped.current)
    void logAttempt({
      station: 'math',
      game,
      itemId: q.word,
      skill: q.concept,
      phase: ledHere ? 'guided' : 'quiz',
      level: 1,
      options: topicOptions(q),
      answer: q.word,
      taps: taps.current,
      firstTryCorrect: clean && heard.current,
      attempts: taps.current.length,
      responseMs: Math.round(performance.now() - t0.current),
      hintUsed: helped.current,
      heard: heard.current,
      metrics: { lesson: ctx.lesson.n, ...lg.gate.metrics(), ...(misses.current ? { miss: misses.current } : {}), ...(misses.current >= 2 ? { retaught: 1 } : {}), ...(ledHere ? { led: 1 } : {}) },
    })
    const full = clean && heard.current && !ledHere
    // 最後一個飛進箱子再說
    await wait(still ? 0 : 420)
    if (!live.current) return
    setGlad(true)
    if (full) {
      ctx.mood('cheer')
      sfx.correct()
    }
    await say('ma.pick.done')
    await wait(clean ? PACE.NEXT_REVIEW : PACE.NEXT_NEW)
    if (!live.current) return
    ctx.done(heard.current ? 1 : 0, heard.current && !clean ? 1 : 0)
  }

  const tap = (i: number) => {
    if (!armed.current || phase.current === 'done') return
    const el = els.current.get(i)
    if (lg.early(el, 'bobo', flow, live, reveal, prompt, open)) return
    if (phase.current !== 'turn') takeOver()
    idle.poke()
    if (takenRef.current.includes(i)) return
    if (!taps.current.length) {
      heard.current = heardSince(prompt[0], since.current)
      led.current = handOn.current
    }
    taps.current.push({ pick: `${i}:${items[i]}`, ms: Math.round(performance.now() - t0.current) })
    if (items[i] !== q.word) {
      // 點錯：輕晃一下、不收（記一次錯）；錯兩次以後手指著剩下的一個
      misses.current++
      wiggle(el)
      sfx.gentle()
      if (misses.current >= 2) {
        helped.current = true
        pointAt(nextTarget())
      }
      return
    }
    const t = [...takenRef.current, i]
    takenRef.current = t
    setTakenState(t)
    sfx.count(t.length)
    if (handOn.current) dropHand()
    if (t.length >= targets.length) return void finish()
    if (misses.current >= 2) pointAt(nextTarget())
  }

  const blank = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!armed.current || phase.current === 'done' || !onBlank(e.target) || !layer.current || !firstFinger(e.nativeEvent)) return
    if (phase.current === 'turn') {
      // 點在東西旁邊一點點：算點到那一個（T-112）
      const near = nearest(
        items.map((_, i) => [i, takenRef.current.includes(i) ? null : els.current.get(i)] as const),
        e.clientX,
        e.clientY,
      )
      if (near !== null) tap(near)
      return
    }
    const p = localPoint(layer.current, e.clientX, e.clientY)
    notYet.ping(p.x, p.y)
    if (lg.listening) return
    takeOver()
  }

  return (
    <div className={`tp-pick${sort ? ' is-sort' : ' is-shape'}`} ref={layer} onPointerDown={blank} data-topic-kind={q.kind} data-topic-word={q.word} data-taken={taken.length} data-done={glad ? '1' : undefined}>
      <div className="tp-bin" style={{ left: `${BIN.x}%`, top: `${BIN.y}%` }} aria-hidden="true">
        <div className="tp-bin-back">
          <BinBack />
        </div>
      </div>
      {items.map((it, i) => {
        const k = taken.indexOf(i)
        const p = k >= 0 ? binSlot(k, targets.length) : place[i]
        return (
          <motion.button
            key={i}
            ref={(el: HTMLButtonElement | null) => {
              if (el) els.current.set(i, el)
            }}
            type="button"
            className={`tp-item lg-wakeable${lg.listening ? ' lg-listening' : ''}${k >= 0 ? ' is-in' : ''}${hintAt === i ? ' hint' : ''}`}
            aria-label={ZH[it] ?? it}
            data-item={it}
            data-answer={it === q.word ? '1' : undefined}
            data-in={k >= 0 ? '1' : undefined}
            initial={{ opacity: 0, left: `${p.x}%`, top: `${p.y}%` }}
            animate={{ opacity: things ? 1 : 0, left: `${p.x}%`, top: `${p.y}%`, scale: k >= 0 ? 0.72 : 1 }}
            transition={{ duration: still ? 0 : 0.42, ease: 'easeInOut', opacity: { duration: 0.3, delay: things && k < 0 ? i * 0.05 : 0 } }}
            style={{ pointerEvents: things && k < 0 ? undefined : 'none', zIndex: k >= 0 ? 2 : 4 } as CSSProperties}
            onPointerDown={(e) => firstFinger(e.nativeEvent) && tap(i)}
          >
            {sort ? <SortBall size={it as 'big' | 'small'} /> : <ShapeView shape={it as Shape} color={colors[i % colors.length]} />}
          </motion.button>
        )
      })}
      <div className={`tp-bin-front${glad ? ' is-glad' : ''}`} style={{ left: `${BIN.x}%`, top: `${BIN.y}%` }} aria-hidden="true">
        <BinFront />
      </div>
      <AnimatePresence>{hand && <Hand key="hand" x={hand.x} y={hand.y} tap={hand.tap} size="11cqmin" cuff="#F0B088" />}</AnimatePresence>
      {notYet.view}
      <WaitShield on={hold} />
    </div>
  )
}
