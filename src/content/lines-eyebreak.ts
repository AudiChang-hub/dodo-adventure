// 護眼休息：恐龍動一動（T-195，T-193 設計稿方向二 B；src/ui/EyeBreak.tsx）。
// 每 10 分鐘一次（家長區可改），20 秒：豆豆先做一次動作給他看（大圖，約 2 秒），請他站起來一起做；
// 動作全部是安靜的（家長 2026-12-16：住高樓層，跺腳、跳、蹦會吵到樓下，不要）；
// 接著畫面變暗，不用看螢幕，只聽豆豆說「Again!」「One more time!」，跟大人一起做 3 次。眼睛一樣離開螢幕休息。
// 孩子不識字，所以「要做什麼」全靠豆豆的語音和動作示範；中文只寫給大人看（角落的陪玩小字）。
// 全部是豆豆說、英文、一句 ≤ 6 個字、叫孩子 buddy、不念中文、不唱歌。
// （T-195 以前是「看遠方找東西」：eye.break、eye.find.*、eye.keep.*、eye.move.*、eye.again、eye.done 已經不用了）
import { def } from './registry'

/** 動作：每次休息換一個，連續兩次不一樣（src/ui/eyebreak-plan.ts 的 pickMove） */
export type MoveId = 'stretch' | 'roar' | 'wings' | 'walk' | 'squat' | 'tail'

export interface DinoMove {
  id: MoveId
  /** 台詞 eye.mv.<id> */
  en: string
  /** 給大人的中文：接在「站起來，跟他一起」後面 */
  zh: string
}

export const DINO_MOVES: readonly DinoMove[] = [
  { id: 'stretch', en: 'Stretch up tall!', zh: '學長脖子恐龍，把手舉高伸懶腰' },
  { id: 'roar', en: 'Roar quietly!', zh: '學恐龍張大嘴、小小聲地吼，手像爪子' },
  { id: 'wings', en: 'Flap your arms like wings!', zh: '學會飛的恐龍，把手臂當翅膀慢慢拍' },
  { id: 'walk', en: 'Walk slowly, turn around!', zh: '學恐龍輕輕地、慢慢地走，轉一圈' },
  { id: 'squat', en: 'Squat down slowly, stand up!', zh: '學恐龍慢慢蹲下、再慢慢站起來' },
  { id: 'tail', en: 'Swish your dino tail!', zh: '學恐龍搖搖屁股當尾巴' },
]
for (const m of DINO_MOVES) def(`eye.mv.${m.id}`, 'dodo', m.en)

/** 開場：請他站起來 */
def('eye.mv.up', 'dodo', 'Stand up, buddy!')
/** 畫面暗下來以後：再做一次、最後一次（後面接著那個動作的台詞） */
def('eye.mv.again', 'dodo', 'Again!')
def('eye.mv.last', 'dodo', 'One more time!')
/** 時間到：畫面亮回來，說他做了什麼（FB-3） */
def('eye.mv.done', 'dodo', 'You moved like a dino!')

/** 這個功能所有的台詞（測試、音檔檢查用） */
export const MOVE_LINE_KEYS = ['eye.mv.up', 'eye.mv.again', 'eye.mv.last', 'eye.mv.done', ...DINO_MOVES.map((m) => `eye.mv.${m.id}`)]
