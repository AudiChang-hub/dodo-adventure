import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import type { OwnedSticker } from '../../lib/achievements'
import { Emoji } from '../../art/Emoji'
import { useTaps } from '../../ui/tap'
import { go } from '../../lib/nav'
import { say, sfx } from '../../lib/audio'
import { currentBuddy, setBuddy } from '../../lib/pals-store'
import { StickerGrid, useStickers } from '../StickerGrid'

/** 點了一位朋友，「一起玩」的小拼圖留多久 */
const PLAY_TAB_MS = 9000
/**
 * 點完那位朋友隔多久，小拼圖才收點擊：它冒在朋友的右下角，剛好在手指下面。
 * 同一下的 click、連點都還是點在朋友身上（純玩），停下來再點小拼圖才進朋友卡。
 */
const PLAY_ARM_MS = 800

/**
 * 圖鑑的格子（T-203 A1）：T-201 的貼紙格子（screens/StickerGrid.tsx）加一層：
 * 點一下永遠純玩（動一動、念名字、星星盒）；點過的那一位右下角冒出「一起玩」的小拼圖，點它才進朋友卡。
 * 左下角是小背包（T-206）：點了豆豆說 Come with me!，它就是今天的夥伴（跟著進遊戲角、恐龍動一動、晚安）；已經是夥伴的不冒。
 * 一位朋友都還沒有（剛裝好、重置過）：一顆正在孵的蛋的小圖，沒有空格、沒有剪影。
 */
export function FriendGrid({ lead, demo, events }: { lead: boolean; demo: boolean; events: boolean }) {
  const list = useStickers()
  const [tab, setTab] = useState<string | null>(null)
  const [armed, setArmed] = useState(false)
  const timer = useRef(0)
  const arm = useRef(0)

  useEffect(
    () => () => {
      clearTimeout(timer.current)
      clearTimeout(arm.current)
    },
    [],
  )

  /** 從這一下重新算：連點太快、沒算成一下的（ui/tap.ts）也要算在內，不然點到一半小拼圖就收點擊了 */
  const rearm = () => {
    setArmed(false)
    clearTimeout(arm.current)
    arm.current = window.setTimeout(() => setArmed(true), PLAY_ARM_MS)
  }

  const poke = (s: OwnedSticker) => {
    setTab(s.key)
    rearm()
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setTab(null), PLAY_TAB_MS)
  }

  if (!list.length)
    return (
      <div className="fh-empty" data-empty="">
        <Emoji name="hatching-chick" />
      </div>
    )

  // 以前的圓形貼紙（沒有主角圖）沒有朋友卡，只有純玩
  return (
    <div style={{ display: 'contents' }} onPointerDownCapture={(e) => tab && !(e.target as Element).closest('[data-play-tab],[data-come-tab]') && rearm()}>
      <StickerGrid list={list} lead={lead} demo={demo} onPoke={poke} events={events} corner={(s) =>
          tab === s.key
            ? [
                ...(currentBuddy() !== s.key ? [<ComeTab key="come" k={s.key} armed={armed} onCome={() => setTab(null)} />] : []),
                ...(s.def.art ? [<PlayTab key="play" k={s.key} armed={armed} />] : []),
              ]
            : null
        }
      />
    </div>
  )
}

function PlayTab({ k, armed }: { k: string; armed: boolean }) {
  const tap = useTaps()
  return (
    <motion.button
      type="button"
      className="fh-play-tab"
      data-play-tab=""
      aria-label="一起玩"
      // 還沒到時間：手指穿過去，點到的是下面的朋友
      style={{ pointerEvents: armed ? 'auto' : 'none' }}
      initial={{ scale: 0.4, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={{ scale: 0.4, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 300, damping: 18 }}
      {...tap('play', () => {
        sfx.pop()
        go({ name: 'friend-card', key: k })
      })}
    >
      <Emoji name="puzzle-piece" />
    </motion.button>
  )
}

/** 帶它一起（T-206 第五節 #2）：它就是今天的夥伴，一天可以換 */
function ComeTab({ k, armed, onCome }: { k: string; armed: boolean; onCome: () => void }) {
  const tap = useTaps()
  return (
    <motion.button
      type="button"
      className="fh-play-tab is-come"
      data-come-tab=""
      aria-label="帶它一起"
      style={{ pointerEvents: armed ? 'auto' : 'none' }}
      initial={{ scale: 0.4, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={{ scale: 0.4, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 300, damping: 18, delay: 0.08 }}
      {...tap('come', () => {
        sfx.chime(3)
        setBuddy(k)
        onCome()
        void say('pal.come', 'pal.coming')
      })}
    >
      <Emoji name="backpack" />
    </motion.button>
  )
}
