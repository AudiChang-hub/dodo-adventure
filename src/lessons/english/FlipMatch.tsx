import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Hand } from '../../games/Demo'
import { useIdle } from '../../games/idle'
import { onBlank, useFlow } from '../../games/barge'
import { firstFinger, localPoint, useNotYet } from '../../games/NotYet'
import { PACE } from '../../games/pace'
import { wait } from '../../games/lines'
import { say, sfx } from '../../lib/audio'
import { Sparkles } from '../../ui/Sparkles'
import { useLive, useStopInside } from '../../games/logic/kit'
import { pointIn } from '../math/kit'
import { shuf } from './today-plan'

/** 翻錯的兩張停多久再蓋回去（跟字母遊戲時間的翻翻卡一樣） */
const MISS_MS = 1300

interface Card {
  id: string
  L: string
}

/**
 * 玩一玩的翻翻牌（T-174 A3，設計稿第三節）：先翻開配對字母牌，配完再問 Tap the C!（Quiz 的 flip 玩法，3 選 1，記 en-flip）。
 * 一盤 3 對（今天的字母、2 個複習字母，一個字母兩張一樣的大寫），翻一張念一次字母名（C…），配好兩張留著打開、亮起來。
 * 配對本身是看形狀一不一樣，不寫作答紀錄（證據是配完以後的 Tap the C!）。
 * 翻錯：輕輕一聲，停 1.3 秒再蓋回去，不扣分（T-109）；蓋回去之前點別張：「看這裡」的圈圈。
 * 發呆 8 秒手指著一張（翻開了一張就指它的另一半）；15 秒再說一次 Find a match!。剛出來的 0.5 秒不收（上一段連點的手指）。
 * 遊戲角已經有翻翻牌（他玩過），這裡不另外示範。
 */
export function FlipMatch({ letters, onDone }: { letters: readonly string[]; onDone: () => void }) {
  const still = useReducedMotion()
  const [cards] = useState<Card[]>(() => shuf(letters.flatMap((L) => [{ id: `${L}-a`, L }, { id: `${L}-b`, L }])))
  const [open, setOpen] = useState<string[]>([])
  const [matched, setMatched] = useState<string[]>([])
  const [glow, setGlow] = useState<string | null>(null)
  const [hand, setHand] = useState<string | null>(null)
  const [press, setPress] = useState(0)
  const [accept, setAccept] = useState(false)
  const layer = useRef<HTMLDivElement | null>(null)
  const els = useRef(new Map<string, HTMLElement>())
  const live = useLive()
  useStopInside()
  const flow = useFlow()
  const idle = useIdle()
  const notYet = useNotYet()
  const phase = useRef<'ask' | 'turn' | 'miss' | 'done'>('ask')
  const armed = useRef(false)
  const openRef = useRef<string[]>([])
  const matchedRef = useRef<string[]>([])

  const setOpenBoth = (v: string[]) => {
    openRef.current = v
    setOpen(v)
  }

  const openTurn = () => {
    phase.current = 'turn'
    let asked = false
    idle.start(
      {
        repeat: () => {
          const one = openRef.current.length === 1 ? cards.find((c) => c.id === openRef.current[0]) : null
          const target = one ? cards.find((c) => c.L === one.L && c.id !== one.id) : cards.find((c) => !matchedRef.current.includes(c.L))
          if (!target) return
          setHand(target.id)
          setPress((p) => p + 1)
        },
        hint: () => {
          if (asked || !live.current) return
          asked = true
          void say('en.abc.flip')
        },
      },
      { repeat: 8_000, hint: 7_000 },
    )
  }

  useEffect(() => {
    live.current = true
    const ok = flow.begin(live)
    const arm = window.setTimeout(() => {
      if (!live.current) return
      armed.current = true
      setAccept(true)
    }, PACE.BARGE_ARM)
    void (async () => {
      await wait(350)
      if (!ok()) return
      await say('en.abc.flip')
      if (!ok()) return
      openTurn()
    })()
    return () => {
      live.current = false
      clearTimeout(arm)
      idle.stop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const ping = (x: number, y: number) => {
    if (!layer.current) return void sfx.notYet()
    const p = localPoint(layer.current, x, y)
    notYet.ping(p.x, p.y)
  }

  const tap = async (c: Card, e?: ReactPointerEvent<HTMLButtonElement>) => {
    if (!armed.current || phase.current === 'done' || phase.current === 'miss') return e ? ping(e.clientX, e.clientY) : void sfx.notYet()
    if (phase.current === 'ask') {
      // 還在說 Find a match!：搶掉，直接輪到他（翻牌不是題目，不用聽完）
      flow.cut()
      openTurn()
    }
    if (matchedRef.current.includes(c.L) || openRef.current.includes(c.id)) return void sfx.notYet()
    idle.poke()
    setHand(null)
    sfx.tap()
    const now = [...openRef.current, c.id]
    setOpenBoth(now)
    const name = `en.pop.${c.L.toLowerCase()}`
    if (now.length < 2) return void say(name)
    const [x, y] = now.map((id) => cards.find((k) => k.id === id)!)
    if (x.L === y.L) {
      phase.current = 'miss'
      matchedRef.current = [...matchedRef.current, x.L]
      setMatched(matchedRef.current)
      setOpenBoth([])
      setGlow(x.L)
      sfx.pop()
      await say(name)
      if (!live.current) return
      if (matchedRef.current.length < letters.length) {
        phase.current = 'turn'
        return
      }
      phase.current = 'done'
      setAccept(false)
      idle.stop()
      await wait(still ? 200 : 600)
      if (live.current) onDone()
      return
    }
    phase.current = 'miss'
    void say(name)
    await wait(MISS_MS)
    if (!live.current) return
    sfx.gentle()
    setOpenBoth([])
    phase.current = 'turn'
  }

  const blank = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!onBlank(e.target) || !firstFinger(e.nativeEvent)) return
    ping(e.clientX, e.clientY)
    if (armed.current && phase.current === 'ask') {
      flow.cut()
      openTurn()
    }
  }

  const at = hand ? pointIn(els.current.get(hand), layer.current) : null
  return (
    <div className="en-flip en-flipmatch" ref={layer} onPointerDown={blank} data-accepting={accept ? undefined : 'false'} data-matched={matched.length}>
      <motion.div className={`en-flip-grid n${cards.length}`} initial={{ opacity: 0, x: still ? 0 : 80 }} animate={{ opacity: 1, x: 0, transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] } }}>
        {cards.map((c) => {
          const up = open.includes(c.id) || matched.includes(c.L)
          return (
            <button
              key={c.id}
              ref={(el) => {
                if (el) els.current.set(c.id, el)
              }}
              type="button"
              className={`en-flipcard${up ? ' is-up' : ''}${matched.includes(c.L) ? ' is-matched' : ''}${glow === c.L ? ' is-glow' : ''}`}
              aria-label={up ? c.L : '蓋著的卡'}
              data-id={c.id}
              data-pair={c.L}
              onPointerDown={(e) => {
                if (firstFinger(e.nativeEvent)) void tap(c, e)
              }}
              onClick={(e) => {
                if (e.detail === 0) void tap(c)
              }}
            >
              <span className="en-flipcard-in">
                <span className="en-flipcard-back" aria-hidden="true" />
                <span className="en-flipcard-face" aria-hidden="true">
                  <span className="en-flipcard-letter is-solo">
                    <b>{c.L}</b>
                  </span>
                </span>
              </span>
              {glow === c.L && matched.includes(c.L) && <Sparkles count={10} />}
            </button>
          )
        })}
      </motion.div>
      <AnimatePresence>{at && <Hand key="flip" x={at.x} y={at.y} tap={press} size="min(110px, 13vmin)" cuff="#BFE0CC" />}</AnimatePresence>
      {notYet.view}
    </div>
  )
}
