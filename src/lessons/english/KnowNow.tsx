import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { wait } from '../../games/lines'
import { useFlow } from '../../games/barge'
import { say, sfx } from '../../lib/audio'
import { Sparkles } from '../../ui/Sparkles'
import { useLive, useStopInside } from '../../games/logic/kit'
import { letterOf } from './abc'

/**
 * 小驚喜（T-174 A3，設計稿 2-6、指引 HOW-7「看得到自己學會了什麼」）：這一堂練到的字母剛變成新熟練，
 * 下課前出字母牆（跟字母遊戲時間的字母牆同一種積木，./Wall.tsx 的樣子），那一格亮起來，豆豆說 You know C now!。
 * 不固定、事先不說（只有真的剛熟練的那一堂才有）、不累積、不換東西；說完自己往下（泡泡派對，約 3 秒），不用點。
 */
export function KnowNow({ letter, wall, onDone }: { letter: string; wall: readonly string[]; onDone: () => void }) {
  const still = useReducedMotion()
  const [lit, setLit] = useState(false)
  const live = useLive()
  useStopInside()
  const left = useRef(false)
  const flow = useFlow()
  const go = () => {
    if (left.current || !live.current) return
    left.current = true
    onDone()
  }

  useEffect(() => {
    live.current = true
    const ok = flow.begin(live)
    void (async () => {
      await wait(500)
      if (!ok()) return
      setLit(true)
      sfx.star()
      await say(`en.know.${letter}`)
      if (!ok()) return
      await wait(900)
      if (ok()) go()
    })()
    return () => {
      live.current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className={`en-wall en-know n${wall.length}`} data-know={letter}>
      {wall.map((L, i) => {
        const x = letterOf(L)
        const me = L === letter
        return (
          <motion.div
            key={L}
            className={`en-block c${i % 6}${me && lit ? ' is-lit is-know' : ''}`}
            aria-label={L}
            data-letter={L}
            initial={{ opacity: 0 }}
            animate={me && lit && !still ? { opacity: 1, scale: [1, 1.15, 1.06], y: [0, -16, -6] } : { opacity: me || !lit ? 1 : 0.55 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          >
            <span className="en-block-face">
              <b>{x.L}</b>
              <i>{x.l}</i>
            </span>
            {me && lit && <Sparkles count={16} />}
          </motion.div>
        )
      })}
    </div>
  )
}
