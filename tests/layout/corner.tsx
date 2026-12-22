// 不重疊檢查用的頁面（T-184，scripts/check-overlap-corner.mjs 開 vite dev 載入它）：T-184 的四個新畫面，?s= 換一個。
//   egg-cheer：遊戲一局結束、貼紙卡集滿的敲恐龍蛋（ui/Celebrate.tsx 的 pick：PlayGame 的 Shell 在慶祝中，上方只剩返回鍵，有 .stage-top）
//   egg-fx（T-191）：跟 egg-cheer 一樣，check-overlap-corner 敲第三下時讓蛋裡一定有一張會動的特別貼紙
//   每堂課的下課畫面（play、egg、egg-math、egg-zh）2026-12-22 拿掉（T-203）
//   maze-size：迷宮先選大小（遊戲角迷宮，等級 10 才會問）
//   pick：遊戲角選單（今天的樣子）；pick-hand：選單上有一張新的，手指著它（kv corner.seen 少了消防車）
// window.cornerSay(key)：說一句（字幕跟著出來）；window.longestLines(prefixes)：這幾類台詞裡字幕最寬的兩句
// （40 個字以內最長的那句字最大、膠囊最寬；超過 40 個字的字變小但可能折兩行，兩種都量）。
// 不進 App 的打包（vite 只打包 index.html）。
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import '../../src/styles/global.css'
import '../../src/ui/ui.css'
import '../../src/screens/screens.css'
import '../../src/ui/celebrate.css'
import '../../src/games/coplay.css'
import { StickerPicker } from '../../src/ui/StickerPicker'
import { Cheering, Shell } from '../../src/games/Shell'
import { LogicPick, LogicPlay } from '../../src/games/logic'
import { CORNER_GAMES, CORNER_SEEN_KEY } from '../../src/games/logic/pick-grid'
import { loadAchievements } from '../../src/lib/achievements'
import { setKV } from '../../src/lib/db'
import { Subtitle } from '../../src/ui/Subtitle'
import '../../src/ui/subtitle.css'
import { say } from '../../src/lib/audio'
import { allLines, plainText } from '../../src/content/lines'

declare global {
  interface Window {
    cornerSay: (key: string) => void
    longestLines: (prefixes: string[]) => string[]
  }
}
window.cornerSay = (key) => void say(key)
window.longestLines = (prefixes) => {
  const keys = allLines()
    .filter(([k]) => prefixes.some((p) => k === p || (p.endsWith('.') && k.startsWith(p))))
    .map(([k, l]) => ({ k, n: plainText(l).length }))
    .sort((a, b) => b.n - a.n)
  // ui/Subtitle.tsx 的 LONG_CHARS（40）：超過就換小一號的字
  return [...new Set([keys.find((x) => x.n <= 40)?.k, keys[0]?.k].filter((k): k is string => !!k))]
}

const s = new URLSearchParams(location.search).get('s') ?? 'egg-cheer'
const root = createRoot(document.getElementById('root')!)

/** 貼紙卡集滿：先寫好一張待挑的貼紙，再讀進來 */
async function pending() {
  await setKV('achieve', {
    v: 2,
    log: [],
    best: {},
    fixes: 0,
    seen: [],
    since: 1,
    card: { stars: 0, why: { round: 0, learn: 0, fix: 0, level: 0 }, feature: { art: 't-rex', seed: 1 } },
    picks: [{ ts: 1, why: { round: 5, learn: 0, fix: 0, level: 0 }, feature: { art: 'lion', seed: 7 } }],
  })
  await loadAchievements()
}

async function main() {
  let el: React.ReactNode = null
  if (s === 'egg-cheer' || s === 'egg-fx') {
    // ui/Celebrate.tsx 的 pick（貼紙卡集滿）：跟 games/PlayGame 一樣，遊戲的 Shell 在慶祝中（只剩返回鍵抬到幕上面），幕裡是挑貼紙
    await pending()
    el = (
      <div className="screen" style={{ position: 'fixed', inset: 0 }}>
        <Cheering.Provider value={true}>
          <Shell station="logic" mood="idle" onExit={() => {}} hideHost>
            <div />
          </Shell>
        </Cheering.Provider>
        <div className="cheer-scrim">
          <StickerPicker onDone={() => {}} />
        </div>
      </div>
    )
  } else if (s === 'maze-size') {
    await setKV('maze.progress', { level: 10, recent: [], taught: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], sigs: [] })
    el = (
      <div className="screen" style={{ position: 'fixed', inset: 0 }}>
        <LogicPlay game="maze" />
      </div>
    )
  } else if (s === 'pick' || s === 'pick-hand') {
    // pick：每一張都看過（不指）；pick-hand：最後一張（挖化石）還沒看過，豆豆說 Something new!、手指著它
    // 少了消防車（T-205 起的新遊戲）：手會指那一張
    await setKV(CORNER_SEEN_KEY, s === 'pick' ? [...CORNER_GAMES] : CORNER_GAMES.slice(0, -1))
    el = (
      <div className="screen" style={{ position: 'fixed', inset: 0 }}>
        <LogicPick />
      </div>
    )
  }
  root.render(
    // 量的是停下來的樣子：動畫一律瞬間到位
    <MotionConfig reducedMotion="always">
      {el}
      <Subtitle hidden={false} />
    </MotionConfig>,
  )
  document.body.dataset.ready = '1'
}
void main()
