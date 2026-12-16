// 不重疊檢查用的頁面（T-184，scripts/check-overlap-corner.mjs 開 vite dev 載入它）：T-184 的四個新畫面，?s= 換一個。
//   play：今天最後一堂下課（LessonBye 的 play：恐龍說 Play time!、旁邊是遊戲角的大門），外面跟 LessonScreen 一樣包著下課的幕、房子、陪玩小字
//   egg：敲恐龍蛋（StickerPicker），外面一樣包著下課的幕和房子
//   maze-size：迷宮先選大小（遊戲角迷宮，等級 10 才會問）
//   pick：遊戲角選單（今天的樣子）；pick-hand：選單上有一張新的，手指著它（kv corner.seen 少了挖化石）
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
import '../../src/lessons/lessons.css'
import { LessonBye } from '../../src/lessons/LessonBye'
import { StickerPicker } from '../../src/ui/StickerPicker'
import { BackButton } from '../../src/ui/Back'
import { HomeIcon } from '../../src/games/Shell'
import { LogicPick, LogicPlay } from '../../src/games/logic'
import { CORNER_GAMES, CORNER_SEEN_KEY } from '../../src/games/logic/pick-grid'
import { loadAchievements, lessonDone } from '../../src/lib/achievements'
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

const s = new URLSearchParams(location.search).get('s') ?? 'play'
const root = createRoot(document.getElementById('root')!)

/** 下課的幕：跟 lessons/LessonScreen.tsx 的 end 那一段一樣（房子在左上角、陪玩小字在下面） */
function End({ children, hint, tag = '陪玩' }: { children: React.ReactNode; hint?: string; tag?: string }) {
  return (
    <div className="screen" style={{ position: 'fixed', inset: 0 }}>
      <div className="cheer-scrim">
        {children}
        <div className="lesson-end-back">
          <BackButton label="回首頁" onTap={() => {}}>
            <HomeIcon />
          </BackButton>
        </div>
        {hint && (
          <p className="coplay-hint lesson-next" aria-hidden="true">
            <span className="coplay-tag">{tag}</span>
            {hint}
          </p>
        )}
      </div>
    </div>
  )
}

async function main() {
  let el: React.ReactNode = null
  if (s === 'play') {
    el = (
      <End hint="三堂課都上完了！請他點恐龍旁邊的圓窗，直接去遊戲角；不想玩就點左上角的房子回首頁。">
        <LessonBye host="dodo" play onDone={() => {}} onPlay={() => {}} />
      </End>
    )
  } else if (s === 'egg') {
    // 上幾堂課，讓他有一張待挑的貼紙（lessonDone 不定時給，10 堂內一定有）
    await loadAchievements()
    for (let i = 0; i < 10 && !lessonDone(); i++);
    el = (
      // 挑貼紙時下面還有給大人的「現在去做」（LessonScreen 的 next；英文課的那一句最長）
      <End tag="現在去做" hint="跟他在家裡找 B 開頭的東西，像 ball、bus、bear，找到就一起說「B！」；再用手指在空中寫一個大大的 B。">
        <StickerPicker did="stk.did.en.B" onDone={() => {}} />
      </End>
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
