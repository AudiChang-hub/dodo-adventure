import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { STAY_MS } from '../../lib/pals'
import { currentBuddy, together } from '../../lib/pals-store'
import { friendByKey } from '../../lib/achievements'
import { logExplore } from '../../lib/explore'
import type { LogicGame } from '../../lib/nav'
import { PalSticker } from '../../ui/PalSticker'
import { onRoundEnd } from '../kit/round-end'
import { CORNER_LOG } from './corner-rota'
import { CORNER_POOL } from './pick-grid'
import './buddy.css'

/** 夥伴自己就坐在遊戲裡的（車上、樹上），角落不再站一位 */
const INSIDE: readonly LogicGame[] = ['drive', 'fire']

/**
 * 今天的夥伴跟著進遊戲角的每個遊戲（家長 2026-12-22 第 10 題）：站在上面那一排看他玩，一局結束拍手跳一下。不接收點擊、不說話。
 * 玩完一局或待超過 10 秒算一次陪伴。離開時記一筆玩了哪個、多久、帶了哪位朋友（輪替也照這個算）。
 */
export function GameBuddy({ game }: { game: LogicGame }) {
  const still = useReducedMotion()
  const [key] = useState(currentBuddy)
  const pal = key ? friendByKey(key) : null
  const [cheer, setCheer] = useState(0)
  const t0 = useRef(performance.now())
  const counted = useRef(false)
  const inCorner = (CORNER_POOL as readonly string[]).includes(game)

  useEffect(() => {
    if (!inCorner) return
    const count = () => {
      if (counted.current) return
      counted.current = true
      together(key, 'play', game)
    }
    let logged = false
    const log = () => {
      // 不到 1 秒就出來的不算玩過（點錯了馬上返回）
      if (logged || performance.now() - t0.current < 1000) return
      logged = true
      logExplore({ game: CORNER_LOG, skill: 'corner:play', itemId: game, answer: pal?.def.art, ms: performance.now() - t0.current })
    }
    // 關掉 App、換到別的 App 時常常來不及跑卸載：先記下來
    const hide = () => document.visibilityState === 'hidden' && log()
    const t = window.setTimeout(count, STAY_MS)
    const off = onRoundEnd(() => {
      count()
      setCheer((n) => n + 1)
    })
    document.addEventListener('visibilitychange', hide)
    return () => {
      clearTimeout(t)
      off()
      document.removeEventListener('visibilitychange', hide)
      log()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!pal || !inCorner || INSIDE.includes(game)) return null
  return (
    <motion.div key={cheer} className="lg-buddy" data-buddy={pal.key} data-cheer={cheer} aria-hidden="true" animate={cheer && !still ? { y: [0, -16, 0, -10, 0], rotate: [0, -8, 8, -4, 0] } : {}} transition={{ duration: 1.2 }}>
      <PalSticker k={pal.key} def={pal.def} />
    </motion.div>
  )
}
