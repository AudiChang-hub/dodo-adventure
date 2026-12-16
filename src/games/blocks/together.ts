// 推倒塔：你一下、我一下（T-196，T-193 設計稿方向二 C）不碰畫面的部分。
// 自由蓋（推倒塔就是自由蓋蓋好以後恐龍來推）多一個「兩個人」的開始方式：
// 畫面左右各一隻手（孩子的小手、大人的大手，顏色不同），輪到的那一邊亮，一人放一塊；
// 蓋好按綠勾勾，恐龍走進來說 Tap me together!，點了恐龍說 Ready... go! 推倒。
// 遊戲角照舊純玩：不出數字、不數層數；點錯邊（點到暗的那隻手）輕輕一聲，不算錯、不擋。
// src/games/blocks/Blocks.tsx（選玩法那一頁：一個人自由蓋、兩個人輪流蓋、照圖蓋）、Free.tsx（輪流）、Topple.tsx（推倒）用；scripts/test-together.ts 測。

/** 選一個人還是兩個人：存在 kv，下次進來預設亮那一張 */
export const TOGETHER_KEY = 'blocks.together'
export type Who = 'one' | 'two'
export const normalizeWho = (v: unknown): Who => (v === 'two' ? 'two' : 'one')

/** 兩個人玩第一次：先示範（手指著亮的那隻手，再指一塊積木）；示範過就記起來 */
export const TWO_TAUGHT_KEY = 'blocks.twoTaught'

/** 輪到誰：kid 是孩子（左邊的小手），big 是大人（右邊的大手）。孩子先 */
export type Side = 'kid' | 'big'
export const FIRST_SIDE: Side = 'kid'
export const otherSide = (s: Side): Side => (s === 'kid' ? 'big' : 'kid')
/** 換人時說的那一句 */
export const turnLine = (s: Side) => (s === 'kid' ? 'bk.two.kid' : 'bk.two.big')

/**
 * 放了一塊之後輪到誰：只有「從托盤拿新的一塊放上去」才換人（一人放一塊、一層一層蓋上去）；
 * 把底板上的積木拖走、放回去、放不上去、清空都不換。
 */
export const afterDrop = (s: Side, placed: boolean, fresh: boolean): Side => (placed && fresh ? otherSide(s) : s)

/** 點了某一隻手：亮的那隻（輪到的）回應一下、再說一次輪到誰；暗的那隻輕輕一聲，不算錯、不擋、不換人 */
export const tapHand = (turn: Side, tapped: Side): 'mine' | 'wait' => (tapped === turn ? 'mine' : 'wait')

/** 兩隻手的樣子：顏色不同、大人的手大一點 */
export const HANDS: Record<Side, { fill: string; ring: string; scale: number; zh: string }> = {
  kid: { fill: '#F6B26B', ring: '#E07B39', scale: 0.82, zh: '孩子' },
  big: { fill: '#8DB7E2', ring: '#3F78B5', scale: 1, zh: '大人' },
}

/** 這個功能的台詞（定義在 ./lines.ts） */
export const TWO_LINE_KEYS = ['bk.two.kid', 'bk.two.big', 'bk.two.tap', 'bk.two.go'] as const
