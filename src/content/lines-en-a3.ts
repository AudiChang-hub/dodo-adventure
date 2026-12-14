// T-174 A3 英文課（豆豆）新加的台詞：開場預告、翻翻牌、字母迷宮、積木框、挑戰題、字母牆。全部英文（en-US-AnaNeural）
// 用到的地方：lessons/english/today-plan.ts（出題、預告）、LetterMaze.tsx、Frame.tsx、FlipMatch.tsx、KnowNow.tsx、index.tsx。
// 已經有的沿用：Listen first!（listen.first.dodo）、Find big C!（en.find.big.C，挑戰題小寫找大寫）、Big C!（ph.c.big）。
import { def } from './registry'

const ABC = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']
/** 積木框用的直線字母（lessons/english/today-plan.ts 的 STRAIGHT） */
const STRAIGHT = [...'EFHILT']

// 打招呼時預告今天的玩法（設計稿 2-4：小石頭上畫今天的玩法，恐龍說一句）
def('en.preview.maze', 'dodo', 'Today: maze!')
def('en.preview.cards', 'dodo', 'Today: cards!')
def('en.preview.blocks', 'dodo', 'Today: blocks!')

// 星星挑戰題（設計稿 2-5）
def('en.star', 'dodo', 'A tricky one!')
def('en.star.miss', 'dodo', "Tricky! Let's look together.")

for (const L of ABC) {
  // 翻翻牌配完後問（今天的字母、複習字母都可能是任何一個教過的字母）
  def(`en.tap.${L}`, 'dodo', `Tap the | ${L}!`)
  // 字母迷宮：開始、踩到別的字母、撿完
  def(`en.maze.go.${L}`, 'dodo', `Pick up every | ${L}!`)
  def(`en.maze.not.${L}`, 'dodo', `Not ${L}. Keep looking!`)
  def(`en.maze.done.${L}`, 'dodo', `You found every | ${L}!`)
  // 字母牆亮起來（小驚喜，設計稿 2-6）
  def(`en.know.${L}`, 'dodo', `You know | ${L} now!`)
}

// 積木框：點對的框、積木一塊一塊飛進去
for (const L of STRAIGHT) {
  def(`en.build.${L}`, 'dodo', `Build the | ${L}!`)
  def(`en.here.${L}`, 'dodo', `Here comes | ${L}!`)
}
