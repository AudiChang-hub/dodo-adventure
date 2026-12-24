// 恐龍慶祝動作的檢查頁（T-212，scripts/check-dino-cheer.mjs 開 vite dev 載入它）：白底上放真的 art/Dino，由檢查換心情、重畫。
// 不進 App 的打包（vite 只打包 index.html）。減少動態的設定跟 App.tsx 一樣（MotionConfig reducedMotion="user"）。
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { MotionConfig } from 'motion/react'
import { Dino, DINO_BOX, type Mood } from '../../src/art/Dino'
import type { Speaker } from '../../src/content/lines'
import { nod } from '../../src/games/NotYet'

type Item = { who: Speaker; mood: Mood; size: number; flip?: boolean; k?: string }

declare global {
  interface Window {
    /** 畫這幾隻；每一隻外面一個框（.box），大小就是原本留給恐龍的範圍 */
    dinos: (items: Item[]) => void
    /** 還不能動手時被點了：恐龍點一下頭 */
    dinoNod: () => void
  }
}

const root = createRoot(document.getElementById('root')!)
document.body.style.cssText = 'margin:0;background:#fff'
window.dinos = (items) =>
  flushSync(() =>
    root.render(
      <MotionConfig reducedMotion="user">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 60, padding: 60 }}>
          {items.map((d, i) => (
            <div key={d.k ?? i} className="box" data-who={d.who} style={{ width: d.size, height: (d.size * DINO_BOX[d.who].h) / DINO_BOX[d.who].w }}>
              <Dino who={d.who} mood={d.mood} size="100%" flip={d.flip} />
            </div>
          ))}
        </div>
      </MotionConfig>,
    ),
  )
window.dinoNod = nod
