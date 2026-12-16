// 遊戲角選單的卡片每天換一個樣子（T-184，T-181 設計稿第二節 G3）：純函式，scripts/test-corner-look.ts 直接測。
// 同一天看到的都一樣（同一個日期算出同一個樣子），隔天換；都是靜態圖，畫面上沒有東西一直在動（MOTION-2）。
// - 迷宮：今天的顏色（迷宮的主題色）和終點的東西。
// - 翻翻牌：今天的牌背和翻開的那一對。
// - 挖化石：今天露出哪一隻恐龍的頭骨。
// - 積木：他上次自由蓋的作品縮圖（./index.tsx 讀；沒有作品就用原本的圖）。
// 不放字、不放數字和字母（G2：遊戲角回到純玩）。

/** 日期字串的雜湊（FNV-1a）：salt 不同的卡片各自換，不會每天一起跳到同一格 */
function hashOf(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

/**
 * 今天是第幾個（0～n−1）。連著兩天不會一樣：用「從 2026-01-01 算起第幾天」輪，再用雜湊打散起點。
 * day：YYYY-MM-DD（lib/db 的 today()）。
 */
export function dayPick(day: string, salt: string, n: number): number {
  if (n <= 1) return 0
  const t = Date.parse(`${day}T00:00:00Z`)
  const d = Number.isFinite(t) ? Math.floor((t - Date.UTC(2026, 0, 1)) / 86_400_000) : hashOf(day)
  // 每天往後走 1～(n−1) 格（固定步長、跟 n 互質時每一格都輪得到）：連著兩天一定不同
  const step = stepFor(n)
  return (((hashOf(salt) % n) + d * step) % n + n) % n
}

/** 跟 n 互質、不是 0 的步長（讓每一格都輪得到） */
function stepFor(n: number): number {
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
  for (let s = Math.max(1, Math.floor(n / 2) - 1); s < n; s++) if (gcd(s, n) === 1) return s
  return 1
}

/** 迷宮卡的顏色（跟 maze/Maze.tsx 的主題色同一套：背景、走道） */
export const MAZE_CARD_LOOKS = [
  { bg: '#A9CF8E', path: '#F3E6C2', edge: '#C9B07A' },
  { bg: '#86BCD8', path: '#F6EBCB', edge: '#C8B27E' },
  { bg: '#E7C3CF', path: '#FBF3E2', edge: '#D2B98A' },
  { bg: '#EACB8C', path: '#FFF6E1', edge: '#C29A5B' },
  { bg: '#CDB8EE', path: '#FFF7EA', edge: '#D6BA8C' },
  { bg: '#CADF8E', path: '#F0DAB0', edge: '#B89A64' },
  { bg: '#D8A88A', path: '#FBEEDB', edge: '#C69872' },
] as const
/** 迷宮卡終點的東西（Fluent Emoji，主程式那一套） */
export const MAZE_CARD_GOALS = ['red-apple', 'banana', 'strawberry', 'cherries', 'birthday-cake', 'carrot', 'watermelon'] as const
/** 翻翻牌卡翻開的那一對 */
export const MEMORY_CARD_PICS = ['red-apple', 'dog-face', 'cat-face', 'automobile', 'sun', 'tropical-fish', 'butterfly'] as const

export interface CornerLook {
  maze: { look: (typeof MAZE_CARD_LOOKS)[number]; goal: string }
  memory: { back: number; pic: string }
  /** FOSSIL_DINOS 的第幾隻 */
  fossil: number
}

/** 今天選單上每張卡的樣子。backs：翻翻牌有幾種牌背；dinos：挖化石有幾隻恐龍 */
export function cornerLook(day: string, backs: number, dinos: number): CornerLook {
  return {
    maze: { look: MAZE_CARD_LOOKS[dayPick(day, 'maze-look', MAZE_CARD_LOOKS.length)], goal: MAZE_CARD_GOALS[dayPick(day, 'maze-goal', MAZE_CARD_GOALS.length)] },
    memory: { back: dayPick(day, 'memory-back', backs), pic: MEMORY_CARD_PICS[dayPick(day, 'memory-pic', MEMORY_CARD_PICS.length)] },
    fossil: dayPick(day, 'fossil', dinos),
  }
}
