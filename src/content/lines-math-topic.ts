// 數學課 T-174 A2：做出來的兩種新玩法（積木蓋 N 層、賽跑棋走 N 步）、星星挑戰題、今天的小主題（比一比、位置、大小長短高矮、形狀）。
// 全部是波波說的英文（en-US-AnaNeural），一句 ≤ 6 個字；題目照 T-109 關鍵字先念（Under! → Put the duck under the box!）。
// 主 repo docs/T-173-課程好玩與真的懂-設計稿.md 第五節、第五之二節的台詞表。
import { def } from './registry'

const NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']

// 做出來：積木蓋 N 層、賽跑棋走 N 步（記成 give:N，跟拿給波波同一個概念 qty:N）
for (let n = 1; n <= 10; n++) {
  def(`ma.stack.${n}`, 'bobo', `Build | ${NUM[n]}!`)
  def(`ma.hop.${n}`, 'bobo', `Hop | ${NUM[n]}!`)
  def(`ma.hopped.${n}`, 'bobo', `You hopped | ${NUM[n]}!`)
  def(`ma.blocks.${n}`, 'bobo', n === 1 ? 'One block!' : `${NUM[n][0].toUpperCase()}${NUM[n].slice(1)} blocks!`)
}
def('ma.stack.go', 'bobo', 'What a tower!')
def('ma.hop.go', 'bobo', 'Hop, hop! You made it!')
def('ma.make.more', 'bobo', 'More, please!')
def('ma.make.less', 'bobo', 'Too many!')

// 星星挑戰題（比他的程度難一點，答錯不算）
def('ma.star', 'bobo', 'A tricky one!')
def('ma.star.miss', 'bobo', "Tricky! Let's look together.")

// 小主題的關鍵字（題目第一句）
const KW: Record<string, string> = {
  more: 'Taller!',
  less: 'Shorter!',
  same: 'Same!',
  on: 'On!',
  under: 'Under!',
  in: 'In!',
  front: 'In front!',
  behind: 'Behind!',
  big: 'Big!',
  small: 'Small!',
  long: 'Long!',
  short: 'Short!',
  tall: 'Tall!',
  low: 'Short!',
  circle: 'Circle!',
  square: 'Square!',
  triangle: 'Triangle!',
}
for (const [k, t] of Object.entries(KW)) def(`ma.kw.${k}`, 'bobo', t)

// 比一比：積木塔（一塊對一塊排好比，不用數）
def('ma.tower.more', 'bobo', 'Make yours taller!')
def('ma.tower.less', 'bobo', 'Make yours shorter!')
def('ma.tower.same', 'bobo', 'Make it the same!')
def('ma.tower.watch', 'bobo', 'This is my tower.')
def('ma.tower.ok.more', 'bobo', 'Yours is taller!')
def('ma.tower.ok.less', 'bobo', 'Yours is shorter!')
def('ma.tower.ok.same', 'bobo', 'Same! Block and block!')

// 位置：放放看、在哪裡
def('ma.place.on', 'bobo', 'Put the duck | on the box!')
def('ma.place.under', 'bobo', 'Put the duck | under the box!')
def('ma.place.in', 'bobo', 'Put the duck | in the box!')
def('ma.place.front', 'bobo', 'Put the bunny | in front of the tree!')
def('ma.place.behind', 'bobo', 'Put the bunny | behind the tree!')
def('ma.place.on.tree', 'bobo', 'Put the bunny | on the tree!')
def('ma.where.on', 'bobo', 'Where is the cat | on the table?')
def('ma.where.under', 'bobo', 'Where is the cat | under the table?')
def('ma.where.in', 'bobo', 'Where is the cat | in the box?')
def('ma.where.front', 'bobo', 'Where is the bunny | in front of the tree?')
def('ma.where.behind', 'bobo', 'Where is the bunny | behind the tree?')
def('ma.where.on.tree', 'bobo', 'Where is the bunny | on the tree?')
def('ma.is.on', 'bobo', 'On the box!')
def('ma.is.under', 'bobo', 'Under the box!')
def('ma.is.in', 'bobo', 'In the box!')
def('ma.is.front', 'bobo', 'In front of the tree!')
def('ma.is.behind', 'bobo', 'Behind the tree!')
def('ma.is.on.tree', 'bobo', 'On the tree!')

// 大小、長短、高矮
def('ma.sort.big', 'bobo', 'Big balls in the box!')
def('ma.sort.small', 'bobo', 'Small balls in the box!')
def('ma.tap.big', 'bobo', 'Tap the big one!')
def('ma.tap.small', 'bobo', 'Tap the small one!')
def('ma.tap.long', 'bobo', 'Tap the long one!')
def('ma.tap.short', 'bobo', 'Tap the short one!')
def('ma.tap.tall', 'bobo', 'Tap the tall tower!')
def('ma.tap.low', 'bobo', 'Tap the short tower!')
def('ma.trainlen.long', 'bobo', 'Make a longer train!')
def('ma.trainlen.short', 'bobo', 'Make a shorter train!')
def('ma.trainlen.ok.long', 'bobo', 'Yours is longer!')
def('ma.trainlen.ok.short', 'bobo', 'Yours is shorter!')
def('ma.this.big', 'bobo', 'This one is big.')
def('ma.this.small', 'bobo', 'This one is small.')
def('ma.this.long', 'bobo', 'This one is long.')
def('ma.this.short', 'bobo', 'This one is short.')
def('ma.this.tall', 'bobo', 'This one is tall.')
def('ma.this.low', 'bobo', 'This one is short.')

// 形狀（一律正放）
def('ma.pick.circle', 'bobo', 'Pick up every circle!')
def('ma.pick.square', 'bobo', 'Pick up every square!')
def('ma.pick.triangle', 'bobo', 'Pick up every triangle!')
def('ma.tap.circle', 'bobo', 'Tap the circle!')
def('ma.tap.square', 'bobo', 'Tap the square!')
def('ma.tap.triangle', 'bobo', 'Tap the triangle!')
def('ma.shape.circle', 'bobo', "Circle! It's round.")
def('ma.shape.square', 'bobo', 'Square! Four sides.')
def('ma.shape.triangle', 'bobo', 'Triangle! Three sides.')
def('ma.pick.done', 'bobo', 'You got them all!')
