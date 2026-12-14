// 翻翻牌的台詞（T-160）：全部英文、豆豆說，每句 ≤ 6 個字。不唱歌、不念中文。翻開時念的名字在 ../match/lines.ts。
// 「Watch me!」「Your turn!」「Or go home?」沿用 teach.watch.dodo、teach.turn.dodo、d.next.home。
import { def } from '../../content/registry'
import '../match/lines'
import { NUM_TOP, SCHOOL_LETTERS } from '../school'

def('mm.intro', 'dodo', 'Find two the same!')
/** 過程讚美（FB-3）：第一次配成一對時說他做了什麼 */
def('mm.pair', 'dodo', 'You found a pair!')
/** 同一對第 2 次記錯：另一半亮起來 */
def('mm.here', 'dodo', 'It was here!')
def('mm.done', 'dodo', 'You found them all!')
def('mm.again', 'dodo', 'Play again?')

// ── T-171 字母牌、數字牌（家長 2026-12-14） ──
// 翻開念：大寫 Big A!、小寫 Little a!（跟英文課的念法一樣）；數字牌、點點牌都念數字 Three!
const NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
def('mm.abc.intro', 'dodo', 'Find big and little!')
def('mm.num.intro', 'dodo', 'Match the number and dots!')
export const bigKey = (l: string) => `mm.abc.big.${l.toLowerCase()}`
export const littleKey = (l: string) => `mm.abc.little.${l.toLowerCase()}`
export const numSayKey = (n: number) => `mm.num.${n}`
for (const L of SCHOOL_LETTERS) {
  def(bigKey(L), 'dodo', `Big | ${L}!`)
  def(littleKey(L), 'dodo', `Little | ${L.toLowerCase()}!`)
}
for (let n = 1; n <= NUM_TOP; n++) def(numSayKey(n), 'dodo', `${NUM[n][0].toUpperCase()}${NUM[n].slice(1)}!`)
