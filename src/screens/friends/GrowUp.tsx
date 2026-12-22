import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { Emoji } from '../../art/Emoji'
import { PalSticker } from '../../ui/PalSticker'
import { Sparkles } from '../../ui/Sparkles'
import { nextStep } from '../../ui/NextStep'
import { ANSWER_TAP, useTaps } from '../../ui/tap'
import { audioReady, onUnlock } from '../../lib/boot'
import { friendByKey } from '../../lib/achievements'
import { say, sfx } from '../../lib/audio'
import { getPal, markGrown, setAcc } from '../../lib/pals-store'
import { ACCS, type AccId } from '../../content/pal-look'
import type { Stage } from '../../lib/pals'
import { saveGrowPhoto } from './photo'
import { useLive } from '../../games/logic/kit'
import './pals-screens.css'

/** 招呼說完，他沒點的話多久自己長大（不用會操作才看得到） */
const AUTO_MS = 2600

/**
 * 睡一覺長大（T-206 養成設計 1-2）：隔天第一次打開 App，先看這一位長大，再進首頁。一天最多一位。
 * 寶寶 → 小朋友：蛋殼掉下來，大一號。小朋友 → 大朋友：再大一號，六個配件掉下來讓他挑一個（不挑也行，朋友卡上隨時能換）。
 * 沒有說「你答對幾題所以長大」；點箭頭才進首頁（T-118）。長大的樣子存一張到作品（第五節 #9）。
 */
export function GrowUp({ k, onDone }: { k: string; onDone: () => void }) {
  const s = friendByKey(k)
  const [from] = useState<Stage>(() => getPal(k).shownStage)
  const to = Math.min(2, from + 1) as Stage
  const [big, setBig] = useState(false)
  const [acc, pickAcc] = useState<string | null>(null)
  const tap = useTaps()
  const still = useReducedMotion()
  const live = useLive()
  /** 已經長大了：點一下和時間到自己長大只算一次（計時裡拿到的是第一次畫面的 big，不能靠它） */
  const grew = useRef(false)
  const auto = useRef(0)
  const doneRef = useRef(false)

  const finish = () => {
    if (doneRef.current) return
    doneRef.current = true
    if (s) void saveGrowPhoto(s, getPal(k)).catch(() => {})
    onDone()
  }
  const grow = () => {
    clearTimeout(auto.current)
    if (grew.current || !s) return
    grew.current = true
    setBig(true)
    // 先存：看到一半離開，下次就是長大的樣子，不會再播一次
    markGrown(k)
    sfx.pop()
    sfx.milestone()
    void (async () => {
      await say(...s.def.lines, ...(to === 2 ? ['pal.grow.pick'] : []))
      if (live.current && (await nextStep())) finish()
    })()
  }

  useEffect(() => {
    if (!s) return finish()
    const hello = () => {
      if (!live.current) return
      void say('pal.grow.hi').then(() => {
        // 招呼被他點下去的話打斷也會走到這裡：已經長大了就不用再等
        if (live.current && !grew.current) auto.current = window.setTimeout(grow, AUTO_MS)
      })
    }
    const off = audioReady() ? (hello(), undefined) : onUnlock(hello)
    return () => {
      clearTimeout(auto.current)
      off?.()
      // 沒點箭頭就離開（家長區）：照片照存
      if (getPal(k).shownStage > from && !doneRef.current) {
        doneRef.current = true
        if (s) void saveGrowPhoto(s, getPal(k)).catch(() => {})
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!s) return null
  const wear = (a: AccId) => {
    pickAcc(a)
    setAcc(k, a)
    sfx.chime(4)
    void say('pal.grow.yes')
  }

  return (
    <div className="screen gu" data-grow={k} data-stage={big ? to : from}>
      <div className="gu-light" aria-hidden="true" />
      <button type="button" className="gu-friend" aria-label={s.def.zh} {...tap('grow', grow, ANSWER_TAP)}>
        <motion.span
          key={big ? 'big' : 'small'}
          className="gu-art"
          initial={big && !still ? { scale: from === 0 ? 0.72 : 0.84 } : false}
          animate={still ? {} : big ? { scale: [from === 0 ? 0.72 : 0.84, 1.14, 1], rotate: [0, -5, 4, 0] } : { rotate: [0, -4, 4, -3, 0] }}
          transition={big ? { duration: 0.9, ease: 'easeOut' } : { duration: 1.1, delay: 0.7, repeat: 2, repeatDelay: 1.1 }}
        >
          <PalSticker k={k} def={s.def} stage={big ? to : from} acting={big} />
        </motion.span>
        {/* 蛋殼裂成兩半掉下去 */}
        {big && from === 0 && !still && (
          <>
            <motion.span className="gu-shell is-l" initial={{ x: 0, y: 0, rotate: 0, opacity: 1 }} animate={{ x: -120, y: 190, rotate: -60, opacity: 0 }} transition={{ duration: 1, ease: 'easeIn' }} aria-hidden="true" />
            <motion.span className="gu-shell is-r" initial={{ x: 0, y: 0, rotate: 0, opacity: 1 }} animate={{ x: 120, y: 190, rotate: 60, opacity: 0 }} transition={{ duration: 1, ease: 'easeIn' }} aria-hidden="true" />
          </>
        )}
        {(big || acc) && (
          <span key={`spark-${acc ?? ''}`} className="gu-spark" aria-hidden="true">
            <Sparkles count={18} />
          </span>
        )}
      </button>
      {big && to === 2 && (
        <div className="gu-accs">
          {ACCS.map((a, i) => (
            <motion.button
              key={a}
              type="button"
              className="gu-acc"
              data-acc={a}
              data-on={acc === a ? '1' : undefined}
              aria-label={ACC_ZH[a]}
              initial={still ? false : { y: -260, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 160, damping: 15, delay: 0.7 + i * 0.09 }}
              {...tap(`acc:${a}`, () => wear(a), ANSWER_TAP)}
            >
              <Emoji name={a} />
            </motion.button>
          ))}
        </div>
      )}
    </div>
  )
}

export const ACC_ZH: Record<AccId, string> = { 'rescue-workers-helmet': '消防頭盔', 'top-hat': '高帽子', crown: '皇冠', ribbon: '蝴蝶結', 'billed-cap': '棒球帽', 'womans-hat': '草帽' }
