// 積木蓋蓋看的台詞（T-162）：全部英文、豆豆說，每句 ≤ 6 個字。不唱歌、不念中文。
// content/lines.ts import 這個檔；只產這個遊戲的音檔：python scripts/gen_audio.py --only bk.
// 「Watch me!」「Your turn!」「Or go home?」沿用 teach.watch.dodo、teach.turn.dodo、d.next.home。
import { def } from '../../content/registry'
import { MODELS } from './models'

/** 選照圖蓋還是自由蓋 */
def('bk.pick', 'dodo', 'Pick how to build!')
// ── 照圖蓋 ──
def('bk.intro', 'dodo', "Let's build this!")
def('bk.ask', 'dodo', 'Which block is next?')
/** 放錯第 1 次：看參考圖 */
def('bk.look', 'dodo', 'Look at the picture.')
/** 放錯第 2 次（對的位置亮起來）、示範、手帶著放 */
def('bk.here', 'dodo', 'It goes here.')
/** 位置對了，可是下面還沒有撐住它的積木 */
def('bk.bottom', 'dodo', 'Start at the bottom.')
/** 過程讚美（FB-3）：說他做了什麼 */
def('bk.praise', 'dodo', 'You stacked them up!')
/** 第 4 級：這一步蓋好了，看下一張步驟圖 */
def('bk.step', 'dodo', 'Next step!')
def('bk.again', 'dodo', 'Build another one?')
// ── 自由蓋 ──
def('bk.free.intro', 'dodo', 'Build anything you like!')
def('bk.free.done', 'dodo', 'Wow, look what you built!')
def('bk.free.empty', 'dodo', 'Add a block first!')
def('bk.free.again', 'dodo', 'Build something new?')
// 蓋好一起數有幾塊（T-172）：點一塊數一個；數到的範圍跟著數學課（./count.ts）
def('bk.count.go', 'dodo', "Let's count your blocks!")
def('bk.count.many', 'dodo', 'So many blocks!')
const NUM = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
const cap = (w: string) => w[0].toUpperCase() + w.slice(1)
for (let n = 1; n <= 10; n++) {
  def(`bk.n.${n}`, 'dodo', `${cap(NUM[n])}!`)
  // 最後數到的數就是有幾個（MA-2）
  def(`bk.count.all.${n}`, 'dodo', n === 1 ? 'One block!' : `${cap(NUM[n])} blocks!`)
}

/** 蓋好念的那一句（每個模型一句） */
export const modelLineKey = (id: string) => `bk.m.${id}`
for (const m of MODELS) def(modelLineKey(m.id), 'dodo', m.en)

// ── 恐龍推倒塔（T-185）：自由蓋拍好照，恐龍走進來，他點恐龍，恐龍把塔推倒。叫孩子 buddy，不念名字、不數數、不念中文、不唱歌 ──
/** 恐龍走到塔旁邊（發呆時再說一次；他點了塔、不是點恐龍時也說） */
def('bk.tp.hi', 'dodo', 'Hi, buddy! Tap me!')
// 每隻恐龍一種推法（./topple-plan.ts 的 STYLE_LINE）
def('bk.tp.roar', 'dodo', 'Roar!')
def('bk.tp.charge', 'dodo', 'Ready... here I come!')
def('bk.tp.sneeze', 'dodo', 'Ah... ah... ah-choo!')
def('bk.tp.sit', 'dodo', 'Time to sit down!')
def('bk.tp.tail', 'dodo', 'Swish goes my tail!')
def('bk.tp.honk', 'dodo', 'Toot toot!')
// 倒完：高的塔（≥ 5 層）說 big，其他兩句輪流
def('bk.tp.big', 'dodo', 'Wow! What a big crash!')
def('bk.tp.oops', 'dodo', 'Oops! It all fell down!')
def('bk.tp.fun', 'dodo', 'Ha ha! That was fun!')
// 驚喜：恐龍寶寶推不倒，叫媽媽來；打嗝
def('bk.tp.baby.push', 'dodo', 'Push... push... too heavy!')
def('bk.tp.baby.mom', 'dodo', 'Mommy! Help me!')
def('bk.tp.mom', 'dodo', "I'm here! Tap me!")
def('bk.tp.hic', 'dodo', 'Hic!')
/** 倒完以後再點恐龍 */
def('bk.tp.giggle', 'dodo', 'Hee hee!')

// ── 推倒塔：你一下、我一下（T-196）：孩子和大人輪流放積木，蓋好一起喊 Ready... go!。不數數、不念中文 ──
/** 輪到孩子（左邊的小手亮）、輪到大人（右邊的大手亮） */
def('bk.two.kid', 'dodo', 'Your turn, buddy!')
def('bk.two.big', 'dodo', "Grown-up's turn!")
/** 蓋好了，恐龍走進來：兩個人一起點我 */
def('bk.two.tap', 'dodo', 'Tap me together!')
/** 點了恐龍：一起喊，恐龍推倒 */
def('bk.two.go', 'dodo', 'Ready... go!')
