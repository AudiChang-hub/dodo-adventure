import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { sfx } from '../../lib/audio'
import { logAttempt } from '../../lib/record'
import { wait } from '../../games/lines'
import { WaitShield, firstFinger } from '../../games/NotYet'
import { Hand } from '../../games/Demo'
import { useFlow, onBlank } from '../../games/barge'
import { useIdle } from '../../games/idle'
import { PACE } from '../../games/pace'
import { Sparkles } from '../../ui/Sparkles'
import { REVEAL_MS } from '../../ui/motion'
import type { Mood } from '../../art/Dino'
import type { ZhText } from './data'
import type { GlyphQuestion } from './match'
import { flipAttempt, type FlipBoard } from './play'
import type { HostTap } from './Lesson'
import './zh-play.css'

/** 兩張不一樣：翻開停多久再蓋回去（讓他看清楚、記住位置；跟遊戲角翻翻牌一樣） */
const SHOW_MS = 1300
/** 蓋回去的淡出多久 */
const COVER_MS = 450
/** 全部配完：看一下打勾、星星，再交給課程出「下一步」的大箭頭 */
const CHEER_MS = 900

type HandAt = { x: number; y: number; tap: number } | null

/**
 * 翻翻牌找一樣的字（T-174 A3，設計稿第四節）：4～6 張牌蓋著（./play.ts 的 flipBoard：牌面就是這一題找一樣的字的選項，只用當篇課文的字），
 * 點一張翻開、再點一張：兩張一模一樣就配成一對留著（綠框、輕輕放大一下、啵一聲）；不一樣停一下再慢慢蓋回去（不出聲、不算錯）。
 * 中文課是親子共讀：App 不出聲，開始時只有一聲輕的音效，大人看陪玩小字帶（「找兩張一模一樣的字，不用念」）。
 * - 記錯（翻開第一張時它的另一半之前看過，第二張卻翻錯；遊戲角翻翻牌 okSlips 的算法）：同一對第 2 次起另一半亮起來，第 3 次手指著它（記成一起練）。
 * - 第一次玩（./progress.ts 的 playSeen）：手先翻一對給他看（要找的那個字），這時候點牌只有「還不行」的圈圈；之後記成一起練。
 * - 一直沒點：6 秒牌輕輕跳一下；12 秒手指一張（翻開了一張就指它的另一半，記成一起練）。點恐龍、點空白也讓牌跳一下。
 * - 全部配完：打勾、星星、莫莫歡呼，記一筆（zh-flip，技能 zhglyph:<字>，options 是牌面的字），停著等孩子點「下一步」（Lesson.tsx）。
 * 不升降級（升級照舊只看字卡，Lesson.tsx 不對這一步叫 saveGlyph）。
 */
export function ZhFlip({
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
  board: FlipBoard
  /** 第一次玩：手先翻一對 */
  demo: boolean
  host: HostTap
  setMood: (m: Mood) => void
  /** 示範做完（陪玩小字換成平常那句、記下玩過了） */
  onDemoEnd?: () => void
  onNext: () => void
}) {
  const still = useReducedMotion()
  const cards = board.cards
  const n = cards.length
  const [open, setOpenState] = useState<number[]>([])
  const [matched, setMatched] = useState<boolean[]>(() => Array<boolean>(n).fill(false))
  const [glow, setGlow] = useState<number | null>(null)
  const [hand, setHand] = useState<HandAt>(null)
  const [accepting, setAccepting] = useState(false)
  const [demoing, setDemoing] = useState(demo)
  const [done, setDone] = useState(false)
  const [paired, setPaired] = useState<number[]>([])
  /** 牌輕輕跳一下（發呆、點恐龍、點空白：這些可以點） */
  const [bump, setBump] = useState(0)
  const idle = useIdle()
  const flow = useFlow()
  const live = useRef(true)
  const root = useRef<HTMLDivElement>(null)
  const els = useRef(new Map<number, HTMLElement>())
  const st = useRef({
    armed: false,
    demo,
    /** 兩張不一樣、正在等蓋回去 */
    hold: false,
    ended: false,
    open: [] as number[],
    matched: Array<boolean>(n).fill(false),
    seen: new Set<number>(),
    /** 翻開第一張時，它的另一半看過了沒 */
    knew: false,
    flips: 0,
    turns: 0,
    slips: 0,
    /** 每一對（字）記錯幾次 */
    per: {} as Record<string, number>,
    led: false,
    shown: false,
    hinted: false,
    taps: [] as { pick: string; ms: number }[],
    t0: 0,
  })

  const setOpen = (o: number[]) => {
    st.current.open = o
    setOpenState(o)
  }
  const partnerOf = (i: number) => cards.findIndex((c, k) => k !== i && c === cards[i])

  /** 第 i 張牌的中心，換成作答區的百分比（給手） */
  const pctOf = (i: number) => {
    const r0 = root.current
    const el = els.current.get(i)
    if (!r0 || !el) return null
    const R = r0.getBoundingClientRect()
    const k = r0.offsetWidth ? R.width / r0.offsetWidth : 1
    const r = el.getBoundingClientRect()
    return { x: (((r.left - R.left) / k + r.width / k / 2) / r0.offsetWidth) * 100, y: (((r.top - R.top) / k + (r.height / k) * 0.55) / r0.offsetHeight) * 100 }
  }
  const showHand = (i: number, tap: boolean) => {
    const p = pctOf(i)
    if (p) setHand((h) => ({ ...p, tap: tap ? (h?.tap ?? 0) + 1 : (h?.tap ?? 0) }))
  }

  /** 發呆第二段：手指一張（翻開了一張就指它的另一半）；這一局記成一起練 */
  const hint = () => {
    const s = st.current
    if (s.hold || s.ended || s.demo) return
    s.led = true
    if (s.open.length === 1) {
      const p = partnerOf(s.open[0])
      setGlow(p)
      return showHand(p, true)
    }
    const known = cards.findIndex((_, k) => !s.matched[k] && s.seen.has(k) && s.seen.has(partnerOf(k)))
    const i = known >= 0 ? known : cards.findIndex((_, k) => !s.matched[k])
    if (i >= 0) showHand(i, true)
  }
  const startIdle = () => idle.start({ repeat: () => setBump((b) => b + 1), hint }, { repeat: 6000, hint: 6000, again: 20_000 })

  const finish = async () => {
    const s = st.current
    s.ended = true
    idle.stop()
    setHand(null)
    setGlow(null)
    setDone(true)
    void logAttempt(
      flipAttempt({ t, q, board, slips: s.slips, flips: s.flips, turns: s.turns, taps: s.taps, ms: Math.round(performance.now() - s.t0), demo, led: s.led, shown: s.shown, hinted: s.hinted }),
    )
    sfx.correct()
    setMood('cheer')
    await wait(CHEER_MS)
    if (live.current) onNext()
  }

  /** 翻開一張（孩子點的、示範的手點的） */
  const flip = (i: number, by: 'kid' | 'hand') => {
    const s = st.current
    s.flips++
    s.seen.add(i)
    const o = [...s.open, i]
    setOpen(o)
    sfx.tap()
    if (o.length === 1) {
      const p = partnerOf(i)
      s.knew = s.seen.has(p)
      setGlow(null)
      if (by === 'kid') setHand(null)
      if (by === 'kid' && s.knew) {
        // 這一對已經記錯過：第 2 次起另一半亮起來，第 3 次起手指著它
        const miss = s.per[cards[i]] ?? 0
        if (miss >= 2) {
          s.hinted = true
          setGlow(p)
        }
        if (miss >= 3) {
          s.shown = true
          showHand(p, true)
        }
      }
      return
    }
    s.turns++
    const [a, b] = o
    if (cards[a] === cards[b]) {
      s.matched = s.matched.map((v, k) => v || k === a || k === b)
      setMatched(s.matched)
      setOpen([])
      setGlow(null)
      if (by === 'kid') setHand(null)
      setPaired([a, b])
      sfx.pop()
      if (s.matched.every(Boolean)) void finish()
      return
    }
    // 不一樣：停一下再慢慢蓋回去（不出聲、不算錯；記得的失誤才記）
    if (s.knew) {
      s.slips++
      s.per[cards[a]] = (s.per[cards[a]] ?? 0) + 1
    }
    s.hold = true
    void (async () => {
      await wait(SHOW_MS)
      if (!live.current) return
      setOpen([])
      // 記錯第 2 次：馬上亮一下另一半在哪裡
      if (s.knew && s.per[cards[a]] === 2) {
        s.hinted = true
        setGlow(partnerOf(a))
      } else setGlow(null)
      await wait(COVER_MS)
      if (!live.current) return
      s.hold = false
    })()
  }

  /** 第一次玩：手翻一對（要找的那個字）給他看 */
  const runDemo = async () => {
    const s = st.current
    const ok = flow.begin(live)
    const a = cards.indexOf(q.char)
    const b = partnerOf(a)
    for (const i of [a, b]) {
      showHand(i, false)
      await wait(750)
      if (!ok()) return
      showHand(i, true)
      flip(i, 'hand')
      await wait(1000)
      if (!ok()) return
    }
    await wait(PACE.DEMO_HOLD)
    if (!ok()) return
    setHand(null)
    s.demo = false
    s.armed = true
    setDemoing(false)
    onDemoEnd?.()
    // 輪到你了：還蓋著的牌依序跳一下
    setBump((k) => k + 1)
    startIdle()
  }

  useEffect(() => {
    live.current = true
    // 開發模式（StrictMode）會掛載兩次：第一次的流程要自己停掉，不然示範會跑兩次
    let on = true
    void (async () => {
      // 牌淡入完才收（上一題連點的手指不會直接翻掉一張，PACE.BARGE_ARM）
      await wait(Math.max(REVEAL_MS, PACE.BARGE_ARM))
      if (!on || !live.current) return
      const s = st.current
      s.t0 = performance.now()
      setAccepting(true)
      // 開始：不說話，只有一聲輕的音效（中文課不出聲）
      sfx.star()
      if (demo) return void runDemo()
      s.armed = true
      setBump((k) => k + 1)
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
      setBump((b) => b + 1)
    }
    return () => {
      host.current = null
    }
  })

  const down = (e: ReactPointerEvent, i: number) => {
    // 兩根手指、手掌同時壓到兩張：只算第一根手指（準則 TOUCH-3）
    if (!firstFinger(e.nativeEvent)) return
    const s = st.current
    if (!s.armed || s.demo || s.hold || s.ended || s.matched[i] || s.open.includes(i)) return
    s.taps.push({ pick: `${i}:${cards[i]}`, ms: Math.round(performance.now() - s.t0) })
    idle.poke()
    // 他自己翻了：發呆時指著的手收掉（記錯 3 次的話，翻開第一張時手會再指另一半）
    setHand(null)
    flip(i, 'kid')
  }

  const cols = n > 4 ? 3 : 2
  const showing = (i: number) => matched[i] || open.includes(i)
  return (
    <div
      ref={root}
      className={`zh-quiz zh-flip${done ? ' is-done' : ''}`}
      data-demo={demoing ? '1' : undefined}
      data-cards={n}
      data-matched={matched.filter(Boolean).length}
      onPointerDown={(e) => {
        // 點空白處：牌跳一下（這些可以點）
        const s = st.current
        if (s.armed && !s.ended && !s.demo && onBlank(e.target) && firstFinger(e.nativeEvent)) {
          idle.poke()
          setBump((b) => b + 1)
        }
      }}
    >
      <div className="zh-flip-board" style={{ '--cols': cols } as CSSProperties}>
        {cards.map((ch, i) => {
          const on = showing(i)
          return (
            <motion.div
              key={i}
              ref={(el) => {
                if (el) els.current.set(i, el)
                else els.current.delete(i)
              }}
              role="button"
              aria-label={`第 ${i + 1} 張牌`}
              className={`zh-flip-card${on ? ' is-open' : ''}${matched[i] ? ' is-matched' : ''}${glow === i && !on ? ' is-glow' : ''}`}
              data-card={i}
              data-char={ch}
              data-answer={ch === q.char ? '1' : undefined}
              data-state={matched[i] ? 'matched' : open.includes(i) ? 'open' : 'closed'}
              initial={still ? false : { opacity: 0, y: 24, scale: 0.94 }}
              animate={paired.includes(i) && !still ? { opacity: 1, y: 0, scale: [1, 1.05, 1] } : { opacity: 1, y: 0, scale: 1 }}
              transition={paired.includes(i) ? { duration: 0.45, ease: 'easeInOut' } : { type: 'spring', stiffness: 320, damping: 24, delay: 0.06 * i }}
              onPointerDown={(e) => down(e, i)}
            >
              <div className={`zh-flip-back${bump && !on ? ' turn-hop' : ''}`} key={`b${bump}`} style={{ '--turn-i': i } as CSSProperties} aria-hidden="true">
                <BackArt />
              </div>
              <motion.div
                className="zh-flip-face"
                initial={false}
                animate={{ opacity: on ? 1 : 0, scale: on || still ? 1 : 0.96 }}
                transition={{ duration: on ? 0.22 : COVER_MS / 1000, ease: 'easeOut' }}
                aria-hidden={!on}
              >
                {on && <span className="zh-glyph-char">{ch}</span>}
              </motion.div>
            </motion.div>
          )
        })}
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

/** 牌背：莫莫的藍、幾片小葉子（不是字，翻開前看不出是哪個字） */
function BackArt() {
  return (
    <svg viewBox="0 0 100 122" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect x="0" y="0" width="100" height="122" fill="#A3C4E4" />
      <rect x="9" y="9" width="82" height="104" rx="16" fill="none" stroke="#FBF8F2" strokeWidth="3" strokeDasharray="2 7" strokeLinecap="round" opacity="0.85" />
      {[
        [30, 34, -30],
        [70, 34, 30],
        [50, 61, 0],
        [30, 88, 30],
        [70, 88, -30],
      ].map(([x, y, r], k) => (
        <path key={k} d={`M${x} ${y - 9} C${x + 7} ${y - 3} ${x + 7} ${y + 5} ${x} ${y + 9} C${x - 7} ${y + 5} ${x - 7} ${y - 3} ${x} ${y - 9} Z`} transform={`rotate(${r} ${x} ${y})`} fill="#FBF8F2" opacity="0.8" />
      ))}
    </svg>
  )
}
