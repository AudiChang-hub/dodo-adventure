import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { motion } from 'motion/react'
import { Shell } from '../Shell'
import { go } from '../../lib/nav'
import { say, sfx, stopSpeech } from '../../lib/audio'
import { bedtimeIfDue } from '../../lib/session'
import { useTaps } from '../../ui/tap'
import { LOGIC_PICK_HINT } from './coplay'
import { Sort } from './Sort'
import { Pattern } from './Pattern'
import { Puzzle } from '../puzzle/Puzzle'
import { Maze } from '../maze/Maze'
import { MazePickArt } from '../maze/art'
import { Picnic } from '../picnic/Picnic'
import { Drum } from '../drum/Drum'
import { Memory } from '../memory/Memory'
import { MemoryPickArt } from '../memory/art'
import { Shadow } from '../shadow/Shadow'
import { Where } from '../where/Where'
import { Feel } from '../feel/Feel'
import { Blocks } from '../blocks/Blocks'
import { BlocksPickArt } from '../blocks/art'
import { Race } from '../race/Race'
import { Hide } from '../hide/Hide'
import { Order } from '../order/Order'
import { Listen } from '../listen/Listen'
import { Seesaw } from '../seesaw/Seesaw'
import { Fossil } from '../fossil/Fossil'
import { FossilPickArt } from '../fossil/art'
import { FOSSIL_DINOS } from '../fossil/plan'
import { BACK_STYLES } from '../memory/backs'
import { db, getKV, setKV, today } from '../../lib/db'
import { Hand } from '../Demo'
import { cornerLook } from './day-look'
import type { LogicGame } from '../../lib/nav'
import { CORNER_GAMES, CORNER_SEEN_KEY, cornerLayout, newCornerGame, type CornerGame } from './pick-grid'
import '../draw/coloring.css'
import './logic.css'

// 遊戲角的邏輯遊戲（T-152 設計稿第三節案 A）：首頁「邏輯遊戲」的圓窗進來先選一種玩法（跟畫畫的 DrawPick 一樣，大圖示、沒有字）。
// T-156（家長 2026-11-16）加上拼圖（games/puzzle）、迷宮（games/maze）；T-160 起陸續加到 16 個（家長 2026-11-17）。
// T-171（家長 2026-12-14，T-15 檢查點：選項太多反而無聊，要「少而精」）：孩子端只留他最常選、玩最久的四個：
// 迷宮、翻翻牌、積木（./pick-grid 的 CORNER_GAMES），平板橫向三張大卡排一排（每張 ≥ 4 cm）。
// T-179（家長 2026-12-15：他不愛擲骰子）恐龍賽跑棋從選單拿掉，程式、進度、路由留著（LogicPlay 還開得起來）。
// 其他 12 個遊戲的程式、進度、路由都還在（LogicPlay 照樣開得起來），只是選單不放；PICK_GROUPS、groupLayout 留著，之後要放回來再用。
// 每一層返回鍵點一下回上一層：玩到一半 → 選玩法 → 首頁（lib/nav.ts 的 parentOf）。
// 上次玩的那一個不另外標記（不暗示該玩哪個）。

/**
 * 選玩法：迷宮、翻翻牌、積木三張大圖示（CORNER_GAMES）。進來說一句 Pick a game!。
 * 連點、兩根手指同時點兩張：只照第一下換畫面。時間到了（從一局回到這裡）：去睡覺，不再開新的一局。
 */
export function LogicPick() {
  const tap = useTaps()
  const gone = useRef(false)
  /** 新放上來的那一張（T-184 G3）：豆豆說 Something new!，手在那張卡上點一下（只有第一次看到時） */
  const [fresh, setFresh] = useState<{ id: CornerGame; tap: number } | null>(null)
  useEffect(() => {
    if (bedtimeIfDue()) return
    let on = true
    const seen = getKV<string[] | null>(CORNER_SEEN_KEY, null).catch(() => null)
    const t = window.setTimeout(async () => {
      await say('lg.pick.intro')
      const id = newCornerGame(await seen)
      void setKV(CORNER_SEEN_KEY, [...new Set([...((await seen) ?? []), ...CORNER_GAMES])]).catch(() => {})
      if (!on || !id || gone.current) return
      setFresh({ id, tap: 0 })
      void say('lg.pick.new')
      window.setTimeout(() => on && setFresh((f) => f && { ...f, tap: 1 }), 700)
      window.setTimeout(() => on && setFresh(null), 2200)
    }, 0)
    return () => {
      on = false
      clearTimeout(t)
      stopSpeech()
    }
  }, [])
  // 卡片今天的樣子（T-184 G3）：迷宮的顏色、翻翻牌的牌背、露出哪一隻恐龍；積木是他上次自由蓋的作品
  const look = useMemo(() => cornerLook(today(), BACK_STYLES, FOSSIL_DINOS.length), [])
  const lastBuild = useLastBuild()
  const open = (game: LogicGame) => {
    if (gone.current) return
    gone.current = true
    sfx.tap()
    go({ name: 'logic-play', game })
  }
  // 每一張的圖和名字（名字只給螢幕閱讀器、家長看）
  const cards: Record<CornerGame, { label: string; art: ReactNode }> = {
    maze: { label: '迷宮', art: <MazePickArt look={look.maze.look} goal={look.maze.goal} /> },
    memory: { label: '翻翻牌', art: <MemoryPickArt back={look.memory.back} pic={look.memory.pic} /> },
    // T-162（家長 2026-11-17）：積木蓋蓋看（照圖蓋＋自由蓋）；上次自由蓋的作品縮圖（T-184 G3），沒有就是原本的圖
    blocks: { label: '積木蓋蓋看', art: lastBuild ? <img className="lg-pick-thumb" src={lastBuild} alt="" draggable={false} data-last-build="" /> : <BlocksPickArt /> },
    // T-186（家長 2026-12-15）：挖恐龍化石；露出今天那一隻的頭骨（T-184 G3）
    fossil: { label: '挖恐龍化石', art: <FossilPickArt dino={FOSSIL_DINOS[look.fossil]} /> },
  }
  // 幾張排幾欄（logic.css 用）：不留空格
  const grid = cornerLayout(CORNER_GAMES.length)
  return (
    <Shell station="logic" mood="idle" onExit={() => go({ name: 'home' }, { back: true })} hideHost hintText={LOGIC_PICK_HINT}>
      <div className="draw-pick lg-pick is-corner" data-logic-pick="" style={{ '--cols': grid.cols, '--rows': grid.rows, '--pcols': grid.pcols, '--prows': grid.prows } as CSSProperties}>
        {CORNER_GAMES.map((id, k) => (
          <motion.button
            key={id}
            type="button"
            className="draw-pick-card lg-pick-card"
            data-pick={id}
            aria-label={cards[id].label}
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 220, damping: 22, delay: 0.1 + k * 0.08 }}
            whileTap={{ scale: 0.95 }}
            {...tap(id, () => open(id))}
          >
            {cards[id].art}
            {fresh?.id === id && (
              <span className="lg-pick-hand" aria-hidden="true">
                <Hand x={60} y={58} tap={fresh.tap} size="34%" cuff="#F2C9A8" />
              </span>
            )}
          </motion.button>
        ))}
      </div>
    </Shell>
  )
}

/** 上次自由蓋的積木作品縮圖（draw/save.ts 存在 drawings，game 是 blocks-free）；沒有、讀不到是 null */
function useLastBuild(): string | null {
  const [thumb, setThumb] = useState<string | null>(null)
  useEffect(() => {
    let on = true
    void db.drawings
      .orderBy('ts')
      .reverse()
      .filter((d) => d.game === 'blocks-free' && !!d.thumb)
      .first()
      .then((d) => on && d && setThumb(d.thumb))
      .catch(() => {})
    return () => {
      on = false
    }
  }, [])
  return thumb
}

/** 一種玩法（16 種；選單上只有 CORNER_GAMES）；返回鍵回到選玩法（lib/nav.ts 的 parentOf） */
export function LogicPlay({ game }: { game: LogicGame }) {
  if (game === 'puzzle') return <Puzzle />
  if (game === 'maze') return <Maze />
  if (game === 'picnic') return <Picnic />
  if (game === 'drum') return <Drum />
  if (game === 'memory') return <Memory />
  if (game === 'shadow') return <Shadow />
  if (game === 'where') return <Where />
  if (game === 'feel') return <Feel />
  if (game === 'blocks') return <Blocks />
  if (game === 'race') return <Race />
  if (game === 'hide') return <Hide />
  if (game === 'order') return <Order />
  if (game === 'listen') return <Listen />
  if (game === 'seesaw') return <Seesaw />
  if (game === 'fossil') return <Fossil />
  return game === 'sort' ? <Sort /> : <Pattern />
}
