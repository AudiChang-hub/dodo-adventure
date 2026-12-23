import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Dino } from '../../art/Dino'
import { Hand } from '../../games/Demo'
import { useIdle } from '../../games/idle'
import { useFlow, useListenGate, wiggle } from '../../games/barge'
import { firstFinger, localPoint, useNotYet } from '../../games/NotYet'
import { PACE } from '../../games/pace'
import { praiseKey, wait } from '../../games/lines'
import { heardSince, say, sfx } from '../../lib/audio'
import { logAttempt } from '../../lib/record'
import { useLive, useStopInside } from '../../games/logic/kit'
import { pointIn } from '../math/kit'
import { MAKE_GAME } from './today-plan'
import { cleanRun, letterMaze, mazeOptions, nearestLeft, route, stepOn, targetsOf, type LetterMaze as Maze, type MazeRun } from './letter-maze'

/** 一格走多久 */
const STEP_MS = 190
/** 踩到別的字母：多久內不再說一次 Not C. Keep looking! */
const NOT_SAY_MS = 3000

/** 做出來的結果（index.tsx 用來調下一次的迷宮大小） */
export interface MakeResult {
  clean: boolean
  led: boolean
}

/**
 * 字母迷宮（英文課「做出來」之一，T-174 A3，設計稿第三節）：小迷宮裡撿起每一個今天的字母（Pick up every C!）。
 * - 點任何一格：豆豆照最短的路走過去（走的時候再點別格，改走新的那一格）。走到今天的字母：撿起來、飛到右上角的格子；
 *   走到別的字母：晃一下、不撿（Not C. Keep looking!），記一次錯（同一個只記一次）。別的字母只放在不用經過的格子（./letter-maze.ts）。
 * - 聽完才算（T-173）：Pick up every C! 念完以前點的不算（豆豆晃一下、Listen first! 再念一次，一題最多一次）。剛出來的 0.5 秒不收。
 * - 發呆 8 秒：手指著最近的那一個今天的字母；15 秒再念一次題目。撿錯 2 次以後：手一直指著下一個。
 * - 撿完：You found every C!（沒撿錯、聽完才點、不是看手的：叮咚、豆豆歡呼）。
 * 作答紀錄一筆：game en-maze、skill letter:C、options 每一格上的字母（cell:L）、taps 每一次點的格子；
 * firstTryCorrect ＝ 撿完、沒撿錯、聽完才點；第一次點的時候手正指著、或沒撿錯但手指過才撿完的 → guided（一起做）。
 */
export function LetterMaze({
  target,
  others,
  level,
  onDone,
}: {
  target: string
  /** 可以當別的字母的（教過的、不像今天的字母） */
  others: readonly string[]
  /** 迷宮大小 0～3 */
  level: number
  onDone: (r: MakeResult) => void
}) {
  const still = useReducedMotion()
  const [m] = useState<Maze>(() => letterMaze(target, others, level))
  const prompt = [`en.maze.go.${target}`]
  const [at, setAt] = useState(m.start)
  const atRef = useRef(m.start)
  const [run, setRun] = useState<MazeRun>({ got: [], wrong: [] })
  const runRef = useRef<MazeRun>({ got: [], wrong: [] })
  const [hand, setHand] = useState<{ cell: number; tap: number } | null>(null)
  const handOn = useRef(false)
  const [hop, setHop] = useState(0)
  const [glad, setGlad] = useState(false)
  const [sleepy, setSleepy] = useState(true)
  const layer = useRef<HTMLDivElement | null>(null)
  const board = useRef<HTMLDivElement | null>(null)
  const dinoEl = useRef<HTMLDivElement | null>(null)
  const els = useRef(new Map<number, HTMLElement>())
  const live = useLive()
  useStopInside()
  const flow = useFlow()
  const lg = useListenGate()
  const idle = useIdle()
  const notYet = useNotYet()
  const phase = useRef<'ask' | 'turn' | 'done'>('ask')
  const armed = useRef(false)
  const moving = useRef(false)
  const goal = useRef(-1)
  const taps = useRef<{ pick: string; ms: number }[]>([])
  const t0 = useRef(0)
  const since = useRef(performance.now())
  const heard = useRef(false)
  const led = useRef(false)
  const helped = useRef(false)
  const notAt = useRef(0)

  const cellOf = (c: number) => ({ x: ((c % m.cols) + 0.5) / m.cols, y: (Math.floor(c / m.cols) + 0.5) / m.rows })

  const pointAt = (c: number | null) => {
    if (c === null) return
    handOn.current = true
    setHand((h) => ({ cell: c, tap: (h?.tap ?? 0) + 1 }))
  }
  const dropHand = () => {
    handOn.current = false
    setHand(null)
  }
  /** 閒置第一段、撿錯兩次以後：手指著最近的那一個今天的字母 */
  const nudge = () => {
    if (phase.current !== 'turn') return
    helped.current = true
    pointAt(nearestLeft(m, runRef.current, atRef.current))
  }

  const open = () => {
    phase.current = 'turn'
    lg.wake()
    setSleepy(false)
    if (!t0.current) t0.current = performance.now()
    let asked = false
    idle.start(
      {
        repeat: nudge,
        hint: () => {
          if (asked || !live.current) return
          asked = true
          void say(...prompt)
        },
      },
      { repeat: 8_000, hint: 7_000 },
    )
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
      await lg.ask(() => setSleepy(false), prompt, ok)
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
    const r = runRef.current
    const clean = cleanRun(m, r)
    const ledHere = led.current || (clean && helped.current)
    void logAttempt({
      station: 'english',
      game: MAKE_GAME.maze,
      itemId: `maze:${target}`,
      skill: `letter:${target}`,
      phase: ledHere ? 'guided' : 'quiz',
      level: 1,
      options: mazeOptions(m),
      answer: target,
      taps: taps.current,
      firstTryCorrect: clean && heard.current,
      attempts: taps.current.length,
      responseMs: Math.round(performance.now() - t0.current),
      hintUsed: helped.current,
      heard: heard.current,
      metrics: {
        size: m.cols * 10 + m.rows,
        ...lg.gate.metrics(),
        ...(r.wrong.length ? { miss: r.wrong.length } : {}),
        ...(ledHere ? { led: 1 } : {}),
      },
    })
    const full = clean && heard.current && !ledHere
    setGlad(true)
    if (full) sfx.correct()
    await say(...(full ? [praiseKey('dodo'), `en.maze.done.${target}`] : [`en.maze.done.${target}`]))
    await wait(500)
    if (live.current) onDone({ clean: clean && heard.current, led: ledHere })
  }

  /** 豆豆一格一格走到 goal（走的時候 goal 可以被新的一點改掉） */
  const walk = async () => {
    if (moving.current) return
    moving.current = true
    while (live.current && phase.current === 'turn' && goal.current >= 0 && goal.current !== atRef.current) {
      const [nx] = route(m, atRef.current, goal.current)
      if (nx === undefined) break
      atRef.current = nx
      setAt(nx)
      await wait(still ? 60 : STEP_MS)
      if (!live.current) return
      const { run: next, r } = stepOn(m, runRef.current, nx)
      runRef.current = next
      setRun(next)
      if (r.kind === 'got') {
        sfx.count(next.got.length)
        if (handOn.current) dropHand()
        if (r.done) {
          moving.current = false
          return void finish()
        }
        if (next.wrong.length >= 2) pointAt(nearestLeft(m, next, nx))
      } else if (r.kind === 'wrong') {
        // 別的字母：晃一下、不撿；停在這裡（是他自己走進來的）
        wiggle(els.current.get(nx))
        sfx.gentle()
        if (performance.now() - notAt.current > NOT_SAY_MS) {
          notAt.current = performance.now()
          void say(`en.maze.not.${target}`)
        }
        if (next.wrong.length >= 2) {
          helped.current = true
          pointAt(nearestLeft(m, next, nx))
        }
        goal.current = -1
        break
      }
    }
    moving.current = false
  }

  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!firstFinger(e.nativeEvent) || !layer.current) return
    const p = localPoint(layer.current, e.clientX, e.clientY)
    if (!armed.current || phase.current === 'done') return notYet.ping(p.x, p.y)
    const b = board.current?.getBoundingClientRect()
    const inside = !!b && e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom
    if (!inside || !b) {
      notYet.ping(p.x, p.y)
      return
    }
    const cell = Math.min(m.rows - 1, Math.floor(((e.clientY - b.top) / b.height) * m.rows)) * m.cols + Math.min(m.cols - 1, Math.floor(((e.clientX - b.left) / b.width) * m.cols))
    // 聽完才算：Pick up every C! 念完以前點的不算（豆豆晃一下、Listen first!）
    if (lg.early(dinoEl.current, 'dodo', flow, live, () => setSleepy(false), prompt, open)) return
    if (phase.current !== 'turn') {
      flow.cut()
      open()
    }
    idle.poke()
    if (!taps.current.length) {
      heard.current = heardSince(prompt[0], since.current)
      led.current = handOn.current
    }
    taps.current.push({ pick: String(cell), ms: Math.round(performance.now() - t0.current) })
    if (cell === atRef.current) {
      setHop((h) => h + 1)
      return
    }
    sfx.tap()
    goal.current = cell
    void walk()
  }

  const dc = cellOf(at)
  const hc = hand ? cellOf(hand.cell) : null
  const handPt = hc && board.current && layer.current ? pointIn(board.current, layer.current, hc.x, hc.y) : null
  const left = targetsOf(m).length - run.got.length
  return (
    <div className="en-maze" ref={layer} onPointerDown={down} data-target={target} data-cols={m.cols} data-rows={m.rows} data-at={at} data-left={left} data-done={glad ? '1' : undefined}>
      <div className="en-maze-tray" aria-hidden="true">
        {targetsOf(m).map((c, i) => (
          <motion.span key={c} className={`en-maze-mark${i < run.got.length ? ' is-got' : ''}`} animate={i < run.got.length && !still ? { scale: [1, 1.25, 1] } : { scale: 1 }} transition={{ duration: 0.45 }}>
            {target}
          </motion.span>
        ))}
      </div>
      <div ref={board} className={`en-maze-board${sleepy ? ' is-sleepy' : ''}`} style={{ '--cols': m.cols, '--rows': m.rows } as CSSProperties}>
        <svg viewBox={`0 0 ${m.cols * 10} ${m.rows * 10}`} aria-hidden="true">
          <rect width={m.cols * 10} height={m.rows * 10} rx={3} className="en-maze-wall" />
          {Array.from({ length: m.cols * m.rows }, (_, c) => {
            const x = (c % m.cols) * 10
            const y = Math.floor(c / m.cols) * 10
            return (
              <g key={c} className="en-maze-path">
                <rect x={x + 1.4} y={y + 1.4} width={7.2} height={7.2} rx={1.6} />
                {m.links[c] & 2 ? <rect x={x + 5} y={y + 1.4} width={10} height={7.2} /> : null}
                {m.links[c] & 4 ? <rect x={x + 1.4} y={y + 5} width={7.2} height={10} /> : null}
              </g>
            )
          })}
        </svg>
        {/* 每一格上的字母：撿起來的飛走（右上角的格子亮一個） */}
        {m.cells.map(({ cell, L }) => {
          const got = run.got.includes(cell)
          const p = cellOf(cell)
          return (
            <AnimatePresence key={cell}>
              {!got && (
                <motion.div
                  ref={(el: HTMLDivElement | null) => {
                    if (el) els.current.set(cell, el)
                  }}
                  className={`en-maze-letter${L === target ? ' is-target' : ''}${run.wrong.includes(cell) ? ' is-wrong' : ''}`}
                  data-cell={cell}
                  data-label={L}
                  style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={still ? { opacity: 0 } : { opacity: 0, scale: 1.5, y: -30, transition: { duration: 0.4 } }}
                >
                  {L}
                </motion.div>
              )}
            </AnimatePresence>
          )
        })}
        <motion.div
          ref={dinoEl}
          className="en-maze-dino"
          initial={false}
          animate={{ left: `${dc.x * 100}%`, top: `${dc.y * 100}%` }}
          transition={still ? { duration: 0 } : { type: 'spring', stiffness: 380, damping: 32 }}
        >
          <motion.div key={hop} style={{ width: '100%', height: '100%' }} animate={hop && !still ? { y: [0, -10, 0] } : {}} transition={{ duration: 0.3 }}>
            <Dino who="dodo" mood={glad ? 'cheer' : 'happy'} size="100%" />
          </motion.div>
        </motion.div>
      </div>
      <AnimatePresence>{handPt && <Hand key="maze" x={handPt.x} y={handPt.y} tap={hand!.tap} size="min(100px, 12vmin)" cuff="#BFE0CC" />}</AnimatePresence>
      {notYet.view}
    </div>
  )
}
