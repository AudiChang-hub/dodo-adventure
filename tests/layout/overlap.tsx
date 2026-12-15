// 不重疊檢查用的頁面（T-177，scripts/check-overlap.mjs 開 vite dev 載入它）：在真的舞台（games/Shell）裡放中文課
// 「找一樣的字」的小迷宮、翻翻牌，加上 App 最上層的「下一步」大箭頭（ui/NextStep），跟課裡一樣：走完叫 nextStep({ cue: true })。
// window.overlapScene({ kind, day, level, demo }) 換一個畫面。不進 App 的打包（vite 只打包 index.html）。
// CSS 的載入順序跟 App 一樣：先 import 中文課（Lesson.tsx：ZhFlip、ZhMaze 的 zh-play.css 先、chinese.css 後）。
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { MotionConfig } from 'motion/react'
import '../../src/styles/global.css'
import '../../src/ui/ui.css'
import '../../src/screens/screens.css'
import '../../src/ui/celebrate.css'
import '../../src/games/coplay.css'
import '../../src/lessons/lessons.css'
import '../../src/lessons/chinese/Lesson'
import { Shell } from '../../src/games/Shell'
import { NEXT_HINT, NextStepHost, cancelNextStep, nextStep, useNextPending } from '../../src/ui/NextStep'
import { ZhMaze } from '../../src/lessons/chinese/ZhMaze'
import { ZhFlip } from '../../src/lessons/chinese/ZhFlip'
import { ZH_TEXTS } from '../../src/lessons/chinese/data'
import { glyphQuestion, type GlyphLevel } from '../../src/lessons/chinese/match'
import { flipBoard, mazeBoard } from '../../src/lessons/chinese/play'
import type { Mood } from '../../src/art/Dino'

type Scene = { kind: 'zh-maze' | 'zh-flip'; day: number; level: GlyphLevel; demo?: boolean; seed?: number }

declare global {
  interface Window {
    overlapScene: (s: Scene) => { char: string; cols?: number; rows?: number; cards?: number } | null
  }
}

const root = createRoot(document.getElementById('root')!)
const host = { current: null as (() => void) | null }

/** 固定的亂數（同一個 seed 每次排得一樣） */
const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296
  return seed / 4294967296
}

function Stage({ s, q, board }: { s: Scene; q: NonNullable<ReturnType<typeof glyphQuestion>>; board: ReturnType<typeof mazeBoard> | ReturnType<typeof flipBoard> }) {
  const [mood, setMood] = useState<Mood>('idle')
  const pending = useNextPending()
  const t = ZH_TEXTS.find((x) => x.day === s.day)!
  const next = () => void nextStep({ cue: true })
  return (
    <div className="screen" style={{ position: 'fixed', inset: 0 }}>
      <Shell station="mandarin" mood={mood} progress={{ total: 10, done: 6 }} onExit={() => {}} onHost={() => host.current?.()} hintText={pending ? NEXT_HINT : '請他找跟上面一模一樣的字，不用念。'}>
        {board.kind === 'maze' ? (
          <ZhMaze t={t} q={q} board={board} demo={!!s.demo} host={host} setMood={setMood} onNext={next} />
        ) : (
          <ZhFlip t={t} q={q} board={board} demo={!!s.demo} host={host} setMood={setMood} onNext={next} />
        )}
      </Shell>
    </div>
  )
}

let n = 0
window.overlapScene = (s) => {
  const t = ZH_TEXTS.find((x) => x.day === s.day)
  if (!t) return null
  const rnd = rng(s.seed ?? 7)
  const q = glyphQuestion(t, 1, s.level, rnd)
  if (!q) return null
  const board = s.kind === 'zh-maze' ? mazeBoard(q, rnd) : flipBoard(q, rnd)
  cancelNextStep()
  n++
  flushSync(() =>
    root.render(
      // 量的是停下來的樣子：動畫一律瞬間到位
      <MotionConfig reducedMotion="always">
        <Stage key={n} s={s} q={q} board={board} />
        <NextStepHost />
      </MotionConfig>,
    ),
  )
  return board.kind === 'maze' ? { char: q.char, cols: board.cols, rows: board.rows } : { char: q.char, cards: board.cards.length }
}
