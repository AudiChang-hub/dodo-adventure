// 恐龍朋友圖鑑的台詞（T-203，T-202 規劃方案 A）。content/lines.ts import 這個檔，npm run audio 才找得到。
// 全部英文、叫他 buddy、一句 ≤ 6 個字（PHASE-6），不念中文、不唱歌、不念名字。
// 不說「集滿」「還差幾個」「明天見不到」，朋友不難過、不叫他別走（規劃第四節界線、準則 FB-6）。
// 朋友的名字照貼紙的 stk.art.<主角>（This is a | car!，lines-stickers.ts），這裡不另外寫。
import { def } from './registry'

const NUM_WORD = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']

// ── 首頁 ──────────────────────────────────────────────────
def('fd.home.hello', 'dodo', 'Look! || Your friends, buddy!')
/** 今天的蛋還沒孵：蛋在搖 */
def('fd.egg.hi', 'dodo', 'Look! || A new egg for you!')
/** 孵出來了：朋友自己打招呼，接著念它的名字（stk.art.*） */
def('fd.hatch', 'dodo', 'Hi! I am your new friend!')
/** 孵出來以後、還沒開始認識：點朋友就開始 */
def('fd.meet.go', 'dodo', "Let's play together!")
/** 認識到一半離開又回來 */
def('fd.meet.again', 'dodo', 'Ooh! || Let\'s play more!')
/** 遊戲角、畫畫還沒開（認識完今天的新朋友才開）：只說順序，不說條件、不說不行 */
def('fd.corner.first', 'dodo', "Let's meet our new friend first!")
/** 點月亮：說要睡了。再點一次才去睡覺畫面（不小心點到不會直接睡） */
def('fd.sleep.ask', 'dodo', 'Sleepy? Tap the moon again!')
/** 舊朋友出來問複習：卡上冒出問號 */
def('fd.card.hi', 'dodo', "Let's play together!")

// ── 認識新朋友：印章 ─────────────────────────────────────
for (const L of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') def(`fd.stamp.L.${L}`, 'dodo', `Ooh! || You learned | ${L}!`)
for (let n = 1; n <= 10; n++) def(`fd.stamp.n.${n}`, 'dodo', `And | ${NUM_WORD[n]}!`)
/** 蓋完印章：問要不要和大人一起讀（大人在才點；不點也行） */
def('fd.read', 'dodo', 'Read with a grown-up?')
/** 認識完了，回圖鑑 */
def('fd.done', 'dodo', 'Hooray! || Into your friend book!')

// ── 朋友卡的小遊戲（家長 2026-12-22 第 7 題：翻翻牌、分組、躲貓貓、排隊、影子）────────
// 翻翻牌（記憶）
def('fd.flip.hi', 'dodo', 'Find two the same!')
def('fd.flip.same', 'dodo', 'Hooray! || The same!')
// 幫朋友分組（邏輯：依一個特徵分類；中班加「規則換了」）
def('fd.sort.hi', 'dodo', 'Help me sort, buddy!')
def('fd.sort.rule', 'dodo', 'Look! || Now sort by color!')
def('fd.sort.yes', 'dodo', 'Hooray! || That one goes there!')
def('fd.sort.no', 'dodo', 'Hmm... || Try the other box!')
// 誰躲起來了（記憶）
def('fd.hide.eyes', 'dodo', 'Close your eyes!')
def('fd.hide.who', 'dodo', 'Who is hiding?')
def('fd.hide.yes', 'dodo', 'You found me!')
// 排朋友的隊（規律）
def('fd.order.hi', 'dodo', 'What comes next?')
def('fd.order.yes', 'dodo', 'Hooray! || Good job, buddy!')
// 影子配對
def('fd.shadow.hi', 'dodo', 'Whose shadow is this?')
def('fd.shadow.yes', 'dodo', "That's me!")
/** 小遊戲答錯：不扣分、再試一次 */
def('fd.try', 'dodo', 'Hmm... || Try again!')
/** 小遊戲玩完 */
def('fd.play.done', 'dodo', 'That was fun, buddy!')
// 舊朋友出來問一題複習（間隔 1、3、7 天，lib/friend-dex.ts 的 reviewDue）
for (const L of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') def(`fd.review.${L}`, 'dodo', `Where is | ${L}?`)
def('fd.review.yes', 'dodo', 'You remember!')
def('fd.review.look', 'dodo', "Let's look together!")
