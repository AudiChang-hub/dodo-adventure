import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { sfx } from '../../lib/audio'
import { logAttempt } from '../../lib/record'
import { wait } from '../../games/lines'
import { WaitShield, firstFinger } from '../../games/NotYet'
import { Hand } from '../../games/Demo'
import { useFlow, onBlank, wiggle } from '../../games/barge'
import { useIdle } from '../../games/idle'
import { PACE } from '../../games/pace'
import { Sparkles } from '../../ui/Sparkles'
import { REVEAL_MS } from '../../ui/motion'
import type { Mood } from '../../art/Dino'
import type { ZhText } from './data'
import type { GlyphQuestion } from './match'
import { mazeAttempt, mazeNext, mazeTap, neighbors, type MazeBoard } from './play'
import type { HostTap } from './Lesson'
import './zh-play.css'

/** 走到終點：看一下打勾、星星，再交給課程出「下一步」的大箭頭 */
const CHEER_MS = 900
/** 同一步點錯幾次，手就指著下一格（記成一起練） */
const SHOW_AFTER = 2

type HandAt = { x: number; y: number; tap: number } | null

/**
 * 找一樣的字迷宮（T-174 A3，設計稿第四節；T-15 方案二）：左邊一張大字卡（要找的字），右邊一個小迷宮（3×3～4×4，./play.ts 的 mazeBoard）。
 * 起點在左上（腳印站在那裡），終點在右下（小旗子）；路上每一格都是跟大字一模一樣的字，其他格是不一樣的字。
 * 點腳印旁邊的一格：一樣的字就走過去（格子變綠、輕輕一聲）；不一樣的字晃一下、輕輕一聲、走不過去（記一次錯）。
 * 不在旁邊的格子：不一樣的字一樣晃一下（不記錯），一樣的字就讓腳印旁邊的格子跳一下（「從這裡走」）。走到旗子就完成。
 * 中文課是親子共讀：App 不出聲，開始時只有一聲輕的音效，大人看陪玩小字帶（「請他找跟上面一模一樣的字，不用念」）。
 * - 同一步錯 2 次：手指著下一格（記成一起練）。一直沒點：6 秒旁邊的格子跳一下，12 秒手指著下一格（一起練）。點恐龍、大字卡、空白也讓旁邊的格子跳一下。
 * - 第一次玩（./progress.ts 的 playSeen）：手先點大字、再點旁邊一樣的那格，走一步給他看（記成一起練）。
 * - 走到終點：路亮起來、打勾、星星、莫莫歡呼，記一筆（zh-maze，技能 zhglyph:<字>，options 是迷宮裡的字），停著等孩子點「下一步」（Lesson.tsx）。
 * 不升降級（升級照舊只看字卡，Lesson.tsx 不對這一步叫 saveGlyph）。
 */
export function ZhMaze({
  t,
  q,
  board,
  demo,
  host,
  setMood,
  onDemoEnd,
  onNext,
}: {
  t: ZhText
  q: GlyphQuestion
  board: MazeBoard
  /** 第一次玩：手先走一步 */
  demo: boolean
  host: HostTap
  setMood: (m: Mood) => void
  /** 示範做完（陪玩小字換成平常那句、記下玩過了） */
  onDemoEnd?: () => void
  onNext: () => void
}) {
  const still = useReducedMotion()
  const { cols, rows, cells, path } = board
  const goal = path[path.length - 1]
  const [at, setAtState] = useState(path[0])
  const [been, setBeenState] = useState<number[]>([path[0]])
  const [hand, setHand] = useState<HandAt>(null)
  const [accepting, setAccepting] = useState(false)
  const [demoing, setDemoing] = useState(demo)
  const [done, setDone] = useState(false)
  /** 腳印旁邊的格子跳一下（「從這裡走」）、大字卡跳一下 */
  const [bump, setBump] = useState(0)
  const [nudge, setNudge] = useState(0)
  const idle = useIdle()
  const flow = useFlow()
  const live = useRef(true)
  const root = useRef<HTMLDivElement>(null)
  const target = useRef<HTMLButtonElement>(null)
  const els = useRef(new Map<number, HTMLElement>())
  const st = useRef({
    armed: false,
    demo,
    ended: false,
    at: path[0],
    been: [path[0]],
    wrongs: 0,
    /** 這一步錯了幾次（走過去就歸零） */
    stepWrongs: 0,
    led: false,
    shown: false,
    taps: [] as { pick: string; ms: number }[],
    t0: 0,
  })

  /** el 的中心，換成作答區的百分比（給手） */
  const pctOf = (el: Element | null | undefined) => {
    const r0 = root.current
    if (!r0 || !el) return null
    const R = r0.getBoundingClientRect()
    const k = r0.offsetWidth ? R.width / r0.offsetWidth : 1
    const r = el.getBoundingClientRect()
    return { x: (((r.left - R.left) / k + r.width / k / 2) / r0.offsetWidth) * 100, y: (((r.top - R.top) / k + (r.height / k) * 0.58) / r0.offsetHeight) * 100 }
  }
  const showHand = (el: Element | null | undefined, tap: boolean) => {
    const p = pctOf(el)
    if (p) setHand((h) => ({ ...p, tap: tap ? (h?.tap ?? 0) + 1 : (h?.tap ?? 0) }))
  }
  const pointNext = () => {
    const nx = mazeNext(board, st.current.at)
    if (nx != null) showHand(els.current.get(nx), true)
  }

  /** 「從這裡走」：腳印旁邊還沒走過的格子跳一下（每一格都跳，不指出哪一格是對的） */
  const cue = () => setBump((b) => b + 1)
  const startIdle = () =>
    idle.start(
      {
        repeat: () => {
          setNudge((k) => k + 1)
          cue()
        },
        hint: () => {
          const s = st.current
          if (s.ended || s.demo) return
          s.led = true
          pointNext()
        },
      },
      { repeat: 6000, hint: 6000, again: 20_000 },
    )

  const moveTo = (cell: number) => {
    const s = st.current
    s.at = cell
    s.been = [...s.been, cell]
    s.stepWrongs = 0
    setAtState(cell)
    setBeenState(s.been)
  }

  const finish = async () => {
    const s = st.current
    s.ended = true
    idle.stop()
    setHand(null)
    setDone(true)
    void logAttempt(mazeAttempt({ t, q, board, wrongs: s.wrongs, taps: s.taps, ms: Math.round(performance.now() - s.t0), demo, led: s.led, shown: s.shown }))
    sfx.correct()
    setMood('cheer')
    await wait(CHEER_MS)
    if (live.current) onNext()
  }

  /** 第一次玩：手點大字、再點旁邊一樣的那一格，走一步 */
  const runDemo = async () => {
    const s = st.current
    const ok = flow.begin(live)
    showHand(target.current, false)
    await wait(700)
    if (!ok()) return
    showHand(target.current, true)
    setNudge((k) => k + 1)
    await wait(900)
    if (!ok()) return
    const nx = mazeNext(board, s.at)
    if (nx == null) return
    showHand(els.current.get(nx), false)
    await wait(750)
    if (!ok()) return
    showHand(els.current.get(nx), true)
    sfx.tap()
    moveTo(nx)
    await wait(PACE.DEMO_HOLD)
    if (!ok()) return
    setHand(null)
    s.demo = false
    s.armed = true
    setDemoing(false)
    onDemoEnd?.()
    cue()
    startIdle()
  }

  useEffect(() => {
    live.current = true
    // 開發模式（StrictMode）會掛載兩次：第一次的流程要自己停掉，不然示範會跑兩次
    let on = true
    void (async () => {
      // 迷宮淡入完才收（上一題連點的手指不會直接點掉一格，PACE.BARGE_ARM）
      await wait(Math.max(REVEAL_MS, PACE.BARGE_ARM))
      if (!on || !live.current) return
      const s = st.current
      s.t0 = performance.now()
      setAccepting(true)
      // 開始：不說話，只有一聲輕的音效（中文課不出聲）
      sfx.star()
      if (demo) return void runDemo()
      s.armed = true
      cue()
      startIdle()
    })()
    return () => {
      on = false
      live.current = false
      idle.stop()
    }
    // 每一題進來一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    host.current = () => {
      if (st.current.ended || st.current.demo) return
      idle.poke()
      setNudge((k) => k + 1)
      cue()
    }
    return () => {
      host.current = null
    }
  })

  const down = (e: ReactPointerEvent, cell: number) => {
    // 兩根手指、手掌同時壓到兩格：只算第一根手指（準則 TOUCH-3）
    if (!firstFinger(e.nativeEvent)) return
    const s = st.current
    if (!s.armed || s.demo || s.ended) return
    const r = mazeTap(board, s.at, s.been, cell)
    if (r === 'been') return
    idle.poke()
    const el = els.current.get(cell)
    if (r === 'far') {
      // 不在腳印旁邊：不一樣的字晃一下（走不過去），一樣的字讓旁邊的格子跳一下（從這裡走）；都不記錯
      if (cells[cell] !== q.char) {
        wiggle(el)
        sfx.gentle()
      } else cue()
      return
    }
    s.taps.push({ pick: `${cell}:${cells[cell]}`, ms: Math.round(performance.now() - s.t0) })
    if (r === 'wrong') {
      s.wrongs++
      s.stepWrongs++
      wiggle(el)
      sfx.gentle()
      if (s.stepWrongs >= SHOW_AFTER) {
        s.shown = true
        pointNext()
      }
      return
    }
    setHand(null)
    sfx.tap()
    moveTo(cell)
    if (r === 'goal') void finish()
  }

  const near = new Set(done || demoing ? [] : neighbors(at, cols, rows).filter((c) => !been.includes(c)))
  return (
    <div
      ref={root}
      className={`zh-quiz zh-maze${done ? ' is-done' : ''}`}
      data-demo={demoing ? '1' : undefined}
      data-at={at}
      data-been={been.length}
      onPointerDown={(e) => {
        // 點空白處：腳印旁邊的格子跳一下
        const s = st.current
        if (s.armed && !s.ended && !s.demo && onBlank(e.target) && firstFinger(e.nativeEvent)) {
          idle.poke()
          cue()
        }
      }}
    >
      <div className="zh-maze-wrap" style={{ '--cols': cols, '--rows': rows } as CSSProperties}>
        <motion.button
          ref={target}
          type="button"
          className="zh-glyph-card zh-glyph-target zh-maze-target"
          aria-label={`找一樣的字：${q.char}`}
          data-char={q.char}
          key={`t${nudge}`}
          initial={false}
          animate={nudge && !still ? { y: [0, -10, 0] } : { y: 0 }}
          transition={{ duration: 0.5, ease: 'easeOut' }}
          onPointerDown={(e) => {
            if (!firstFinger(e.nativeEvent)) return
            const s = st.current
            if (!s.armed || s.ended || s.demo) return
            idle.poke()
            setNudge((k) => k + 1)
            cue()
          }}
        >
          <span className="zh-glyph-char">{q.char}</span>
        </motion.button>
        <div className="zh-maze-grid" role="group" aria-label="小迷宮">
          {cells.map((ch, i) => {
            const isBeen = been.includes(i)
            const onPath = done && path.includes(i)
            return (
              <motion.button
                key={i}
                ref={(el) => {
                  if (el) els.current.set(i, el)
                  else els.current.delete(i)
                }}
                type="button"
                aria-label={`第 ${i + 1} 格`}
                className={`zh-maze-cell${isBeen ? ' is-been' : ''}${i === at ? ' is-at' : ''}${i === goal ? ' is-goal' : ''}${onPath ? ' is-path' : ''}`}
                data-cell={i}
                data-char={ch}
                data-answer={i === mazeNext(board, at) ? '1' : undefined}
                initial={still ? false : { opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.35, ease: 'easeOut', delay: still ? 0 : 0.03 * i }}
                onPointerDown={(e) => down(e, i)}
              >
                <span className={`zh-maze-in${near.has(i) && bump ? ' turn-hop' : ''}`} key={`b${near.has(i) ? bump : 0}`} style={{ '--turn-i': 0 } as CSSProperties}>
                  <span className="zh-glyph-char">{ch}</span>
                </span>
                {i === goal && <Flag />}
                {i === at && (
                  <motion.span className="zh-maze-me" layoutId="zh-maze-me" transition={still ? { duration: 0 } : { type: 'spring', stiffness: 320, damping: 26 }} aria-hidden="true">
                    <Paw />
                  </motion.span>
                )}
              </motion.button>
            )
          })}
        </div>
      </div>
      {done && (
        <div className="zh-play-yes" aria-hidden="true">
          <Sparkles count={16} />
          <motion.span className="zh-yes" initial={still ? false : { scale: 0, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 15 }}>
            <svg viewBox="0 0 48 48" width="62%" aria-hidden="true">
              <path d="M11 25 L20 34 L37 15" fill="none" stroke="#FBF8F2" strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </motion.span>
        </div>
      )}
      {hand && <Hand x={hand.x} y={hand.y} tap={hand.tap} size="12cqmin" />}
      <WaitShield on={!accepting || demoing} />
    </div>
  )
}

/** 終點的小旗子（右上角） */
function Flag() {
  return (
    <svg className="zh-maze-flag" viewBox="0 0 40 48" aria-hidden="true">
      <path d="M9 44 V6" stroke="#2E2A25" strokeWidth={4} strokeLinecap="round" />
      <path d="M11 7 C19 3 25 11 34 7 V25 C25 29 19 21 11 25 Z" fill="#C8463A" stroke="#2E2A25" strokeWidth={3} strokeLinejoin="round" />
    </svg>
  )
}

/** 他走到哪裡：一個小腳印（左下角） */
function Paw() {
  return (
    <svg viewBox="0 0 48 48" width="100%" height="100%" aria-hidden="true">
      <circle cx="24" cy="24" r="22" fill="#F1D27C" stroke="#2E2A25" strokeWidth={3} />
      <ellipse cx="24" cy="29" rx="8.5" ry="7" fill="#2E2A25" />
      <circle cx="14" cy="19" r="3.6" fill="#2E2A25" />
      <circle cx="21" cy="13.5" r="3.6" fill="#2E2A25" />
      <circle cx="29" cy="13.5" r="3.6" fill="#2E2A25" />
      <circle cx="35" cy="19" r="3.6" fill="#2E2A25" />
    </svg>
  )
}
