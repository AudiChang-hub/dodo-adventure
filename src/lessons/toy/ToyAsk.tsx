import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Emoji } from '../../art/Emoji'
import { Hand } from '../../games/Demo'
import { pointIn } from '../math/kit'
import { say, sfx } from '../../lib/audio'
import { logAttempt } from '../../lib/record'
import { useTaps } from '../../ui/tap'
import { BoxArt, HandToyArt, ScreenToyArt } from './ToyArt'
import { reaskMs, TOY_ICON, TOY_ZH, markToyChoice, type ToyChoice, type ToyKind, type ToySubject } from './plan'
import { againKey, askKey, hiKey, mineKey, type ToyHost } from './lines'
import { toyRecord } from './record'
import './toy.css'

/**
 * 去拿你的恐龍來（T-194）的開場：恐龍旁邊一個打開的空箱子，箱子上面是今天要拿的那一類（恐龍／車子／動物）的大圖；
 * 恐龍說 Go get your dinosaur!。右邊兩張大圖（只有圖、沒有字）：
 *   - 手拿著玩具：「拿來了」→ Hi, dino!
 *   - 畫面上的恐龍拿著小玩具：「用畫面上的」（沒有玩具、不想去拿）→ Okay! Use my dinosaur!
 * 兩張一出來就點得動（不用等說完）；連點、兩根手指點兩張只照第一下。
 * 60 秒都沒點：恐龍再請一次（Where is your dinosaur, buddy?），之後一直等，不自己往下走（他可能還在玩具箱前面）。
 * 第一次請（demo）：說完手指著「拿來了」輕輕地點（減少動態時手不動，只停在那裡）。
 * 返回鍵照舊在左上角、一步回首頁（課的外框管）。點了記一筆 explore（./record.ts）。
 */
export function ToyAsk({
  subject,
  host,
  kind,
  demo,
  onDone,
}: {
  subject: ToySubject
  host: ToyHost
  kind: ToyKind
  demo: boolean
  onDone: (choice: ToyChoice) => void
}) {
  const tap = useTaps()
  const live = useRef(true)
  const picked = useRef<ToyChoice | null>(null)
  const t0 = useRef(performance.now())
  /** 請了幾次（1：開場；2：60 秒後再請一次），測試看 data-asked */
  const [asked, setAsked] = useState(1)
  const [hand, setHand] = useState(false)
  const [choice, setChoice] = useState<ToyChoice | null>(null)
  const layer = useRef<HTMLDivElement>(null)
  const toyCard = useRef<HTMLButtonElement>(null)
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)

  useEffect(() => {
    live.current = true
    let timer = 0
    const run = async () => {
      sfx.pop()
      await say(askKey(kind, host))
      if (!live.current || picked.current) return
      if (demo) setHand(true)
      // 60 秒沒點：再請一次（一次就好），之後一直等
      timer = window.setTimeout(() => {
        if (!live.current || picked.current) return
        setAsked(2)
        void say(againKey(kind, host))
      }, reaskMs())
    }
    const t = window.setTimeout(() => void run(), 0)
    return () => {
      live.current = false
      clearTimeout(t)
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 示範的手指著「拿來了」那一張（量它在畫面上的位置）
  useLayoutEffect(() => {
    if (!hand) return
    const p = pointIn(toyCard.current, layer.current, 0.8, 0.42)
    if (p) setAt(p)
  }, [hand])

  const pick = (c: ToyChoice) => {
    if (picked.current) return
    picked.current = c
    setChoice(c)
    setHand(false)
    sfx.tap()
    void markToyChoice(subject, c)
    void logAttempt(toyRecord(subject, 'bring', kind, c, performance.now() - t0.current, { asked }))
    void say(c === 'toy' ? hiKey(kind, host) : mineKey(kind, host)).then(() => {
      if (live.current) onDone(c)
    })
  }

  return (
    <div className="toy-ask" data-toy-ask={kind} data-asked={asked} data-choice={choice ?? undefined}>
      <div className="toy-want" aria-hidden="true">
        <motion.div className="toy-want-thing" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 200, damping: 20 }}>
          <Emoji name={TOY_ICON[kind]} />
        </motion.div>
        <div className="toy-want-box">
          <BoxArt />
          {/* 點了「拿來了」：玩具跳進箱子（減少動態時只淡入） */}
          <AnimatePresence>
            {choice && (
              <motion.div className="toy-in-box" initial={{ opacity: 0, y: -40 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 18 }}>
                <Emoji name={TOY_ICON[kind]} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
      <div className="toy-picks">
        <motion.button
          ref={toyCard}
          type="button"
          className={`toy-card is-toy${choice === 'toy' ? ' is-picked' : ''}${choice === 'dino' ? ' is-dim' : ''}${asked > 1 && !choice ? ' is-again' : ''}`}
          data-toy-pick="toy"
          aria-label={`拿來了：手拿著${TOY_ZH[kind]}`}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 240, damping: 22 }}
          whileTap={{ scale: 0.95 }}
          {...tap('toy', () => pick('toy'))}
        >
          <HandToyArt kind={kind} />
        </motion.button>
        <motion.button
          type="button"
          className={`toy-card is-screen${choice === 'dino' ? ' is-picked' : ''}${choice === 'toy' ? ' is-dim' : ''}`}
          data-toy-pick="dino"
          aria-label={`用畫面上的${TOY_ZH[kind]}`}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 240, damping: 22, delay: 0.06 }}
          whileTap={{ scale: 0.95 }}
          {...tap('dino', () => pick('dino'))}
        >
          <ScreenToyArt kind={kind} who={host} />
        </motion.button>
      </div>
      <div className="toy-hand-layer" ref={layer} aria-hidden="true">
        <AnimatePresence>{hand && at && <Hand key="h" x={at.x} y={at.y} beckon size="min(9cqw, 13cqh)" />}</AnimatePresence>
      </div>
    </div>
  )
}
