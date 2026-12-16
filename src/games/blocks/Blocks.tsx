import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { Shell } from '../Shell'
import { go, useBack } from '../../lib/nav'
import { say, sfx, stopSpeech } from '../../lib/audio'
import { bedtimeIfDue } from '../../lib/session'
import { useTaps } from '../../ui/tap'
import { CopyArt, WhoArt } from './art'
import { BLOCKS_COPLAY } from './coplay'
import { Build } from './Build'
import { FreeBuild } from './Free'
import { getKV, setKV } from '../../lib/db'
import { HANDS, TOGETHER_KEY, normalizeWho, type Who } from './together'
import '../draw/coloring.css'
import './blocks.css'

// 積木蓋蓋看（T-162，家長 2026-11-17：讓 4 歲練習玩積木，方案 A）：遊戲角選單進來先選自由蓋還是照圖蓋（大圖示，沒有字；T-172 自由蓋放左邊）。
// 自由蓋（蓋好讓恐龍推倒）分成一個人蓋、兩個人輪流蓋兩張（T-196 你一下、我一下：一隻小手／小手和大手），上次選的那張亮一圈。
// 返回一律一層：照圖蓋／自由蓋 → 選玩法（這一頁）→ 選遊戲（遊戲角）→ 首頁。
// 一律叫「積木」，不用任何品牌的名稱或樣子。

type Mode = 'copy' | 'free' | 'together'

export function Blocks() {
  const [mode, setMode] = useState<Mode | null>(null)
  const modeRef = useRef<Mode | null>(null)
  modeRef.current = mode
  const back = () => {
    stopSpeech()
    setMode(null)
  }
  // Android 的返回手勢：在玩的時候先回選照圖蓋／自由蓋
  useBack(() => {
    if (!modeRef.current) return false
    back()
    return true
  })
  if (mode === 'copy') return <Build onExit={back} />
  if (mode === 'free' || mode === 'together') return <FreeBuild key={mode} two={mode === 'together'} onExit={back} />
  return <BlocksPick onPick={setMode} />
}

/** 選照圖蓋還是自由蓋：連點、兩根手指同時點兩張，只照第一下 */
function BlocksPick({ onPick }: { onPick: (m: Mode) => void }) {
  const tap = useTaps()
  const gone = useRef(false)
  /** 上次選一個人還是兩個人（kv blocks.together；第一次是一個人）：那一張亮一圈 */
  const [last, setLast] = useState<Who | null>(null)
  useEffect(() => {
    let alive = true
    void getKV<unknown>(TOGETHER_KEY, null).then(
      (v) => alive && setLast(normalizeWho(v)),
      () => alive && setLast('one'),
    )
    if (bedtimeIfDue()) return
    const t = window.setTimeout(() => void say('bk.pick'), 0)
    return () => {
      alive = false
      clearTimeout(t)
      stopSpeech()
    }
  }, [])
  // 自由蓋放第一個（左邊，T-172：他喜歡自己亂蓋，家長 2026-12-14），兩個人輪流蓋緊接在旁邊（T-196）；
  // 照圖蓋留著（CG-3 先看計畫再動手、MA-6 用形狀拼出圖案），升級改慢了（plan.ts）
  const cards = [
    { id: 'free' as const, who: 'one' as const, label: '自由蓋（一個人）', art: <WhoArt two={false} kid={HANDS.kid} big={HANDS.big} /> },
    { id: 'together' as const, who: 'two' as const, label: '自由蓋（兩個人輪流）', art: <WhoArt two kid={HANDS.kid} big={HANDS.big} /> },
    { id: 'copy' as const, who: null, label: '照圖蓋', art: <CopyArt /> },
  ]
  return (
    <Shell station="logic" mood="idle" onExit={() => go({ name: 'logic' }, { back: true })} hideHost hintText={BLOCKS_COPLAY.pick}>
      <div className="draw-pick bk-pick" data-blocks-pick="" data-last-who={last ?? undefined}>
        {cards.map((c, i) => (
          <motion.button
            key={c.id}
            type="button"
            className={`draw-pick-card${c.who && c.who === last ? ' is-last' : ''}`}
            data-pick={c.id}
            aria-label={c.label}
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 220, damping: 22, delay: 0.1 + i * 0.12 }}
            whileTap={{ scale: 0.95 }}
            {...tap(c.id, () => {
              if (gone.current) return
              gone.current = true
              sfx.tap()
              if (c.who) void setKV(TOGETHER_KEY, c.who).catch(() => {})
              onPick(c.id)
            })}
          >
            {c.art}
          </motion.button>
        ))}
      </div>
    </Shell>
  )
}
