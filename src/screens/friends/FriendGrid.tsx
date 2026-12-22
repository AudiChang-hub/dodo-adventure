import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { album, markSeen, onAchieve, type OwnedSticker } from '../../lib/achievements'
import { Sticker } from '../../ui/StickerArt'
import { Emoji } from '../../art/Emoji'
import { useTaps } from '../../ui/tap'
import { go } from '../../lib/nav'
import { say, sfx } from '../../lib/audio'

/** 點了一位朋友，「一起玩」的小拼圖留多久 */
const PLAY_TAB_MS = 9000

/** 圖鑑：最新的在最前面（album() 是舊到新） */
const newestFirst = () => [...album()].reverse()

let cache: OwnedSticker[] | null = null
let ver = 0
const subscribe = (f: () => void) =>
  onAchieve(() => {
    cache = null
    ver++
    f()
  })
const snapshot = () => ver

/**
 * 圖鑑的格子（T-203 A1）：他全部的朋友（貼紙），最新的在最前面，一張不少、頁數不限、沒有空格。
 * 點一下：跳一下、念名字（跟貼紙本一樣，第一下永遠純玩）；旁邊冒出一顆「一起玩」的小拼圖，點了進朋友卡。
 *
 * 注意（給 T-201 合併時）：這是先放著的格子。T-201（貼紙本改回全部貼紙的格子）合併進 main 以後，
 * 改用它的格子元件畫，這裡只留「點了念名字＋一起玩的小拼圖」這一層（規劃 A1「T-201 的格子」）。
 */
export function FriendGrid() {
  useSyncExternalStore(subscribe, snapshot)
  const list = (cache ??= newestFirst())
  const [hop, setHop] = useState<{ key: string; n: number } | null>(null)
  const [tab, setTab] = useState<string | null>(null)
  const tabTimer = useRef(0)
  const tap = useTaps()
  const still = useReducedMotion()

  useEffect(() => () => clearTimeout(tabTimer.current), [])

  const poke = (s: OwnedSticker) => {
    setHop((h) => ({ key: s.key, n: (h?.n ?? 0) + 1 }))
    setTab(s.key)
    clearTimeout(tabTimer.current)
    tabTimer.current = window.setTimeout(() => setTab(null), PLAY_TAB_MS)
    if (s.fresh) markSeen(s)
    sfx.pop()
    void say(...s.def.lines)
  }

  if (!list.length)
    return (
      <div className="fh-empty" data-empty="">
        <Emoji name="hatching-chick" />
      </div>
    )

  return (
    <div className="fh-grid" data-count={list.length} data-tab={tab ?? undefined} data-hop={hop?.key}>
      {list.map((s) => (
        <div key={s.key} className="fh-cell" data-key={s.key} data-fresh={s.fresh ? '1' : undefined}>
          <button type="button" className="fh-friend" aria-label={s.def.zh} {...tap(`f:${s.key}`, () => poke(s))}>
            <motion.span
              key={hop?.key === s.key ? hop.n : 0}
              className="fh-friend-art"
              animate={hop?.key === s.key && !still ? { rotate: [0, -9, 8, -4, 0], scale: [1, 1.12, 1] } : {}}
              transition={{ duration: 0.55 }}
            >
              <Sticker def={s.def} />
            </motion.span>
          </button>
          <AnimatePresence>
            {tab === s.key && s.def.art && (
              <motion.button
                type="button"
                className="fh-play-tab"
                data-play-tab=""
                aria-label="一起玩"
                initial={{ scale: 0.4, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.4, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 300, damping: 18 }}
                {...tap(`p:${s.key}`, () => {
                  sfx.pop()
                  go({ name: 'friend-card', key: s.key })
                })}
              >
                <Emoji name="puzzle-piece" />
              </motion.button>
            )}
          </AnimatePresence>
        </div>
      ))}
    </div>
  )
}
