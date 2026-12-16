// 迷宮的台詞（T-156）：全部英文、豆豆說，每句 ≤ 6 個字。不唱歌、不念中文。
// content/lines.ts import 這個檔，npm run audio 才會產生音檔（只產這個檔的：python scripts/gen_audio.py --only mz.）。
// 「Watch me!」「Your turn!」「Or go home?」沿用 teach.watch.dodo、teach.turn.dodo、d.next.home。
import { def } from '../../content/registry'
import { GOALS, MAZE_LETTERS, NUM_TOP } from './plan'

def('mz.ask', 'dodo', 'Which way?')
/** 示範、發呆提示：手指著下一格 */
def('mz.way', 'dodo', 'This way!')
def('mz.again', 'dodo', 'Another maze?')
/** T-158：「再一個」那裡多一個「難一點」（大一點的迷宮） */
def('mz.harder', 'dodo', 'A bigger maze?')
// T-184 G4：遊戲角一進去先選小迷宮、大迷宮
def('mz.size', 'dodo', 'Small or big?')
/** T-158 第 9 級：先拿鑰匙才打得開終點 */
def('mz.key.first', 'dodo', 'Get the key first!')
def('mz.key.got', 'dodo', 'You got the key!')
/** T-158 第 10 級：收集 3 顆星星才到得了終點 */
def('mz.stars.first', 'dodo', 'Get the stars first!')
def('mz.stars.got', 'dodo', 'All the stars!')

/** 開始：Find the apple!；走到了：Yum! An apple! */
export const findKey = (goal: string) => `mz.find.${goal}`
export const gotKey = (goal: string) => `mz.got.${goal}`
for (const [id, g] of Object.entries(GOALS)) {
  def(findKey(id), 'dodo', g.find)
  def(gotKey(id), 'dodo', g.got)
}

// ── T-171 數字小路、字母迷宮（家長 2026-12-14） ──
const NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
const cap = (w: string) => w[0].toUpperCase() + w.slice(1)
/** 數字小路：開始、沒踩完就到終點 */
def('mz.num.first', 'dodo', 'Count the stones first!')
/** 字母迷宮：開始、沒撿完就到終點 */
def('mz.abc.first', 'dodo', 'Get the letters first!')
/** 第 10 級以上「難一點」不是變大，是要找的東西變多 */
def('mz.harder.more', 'dodo', 'More things to find?')
/** 踩到石頭：One!、Two!…；發呆、踩到還沒輪到的石頭：Where is two? */
export const numKey = (n: number) => `mz.num.${n}`
export const numFindKey = (n: number) => `mz.num.find.${n}`
for (let n = 1; n <= NUM_TOP; n++) {
  def(numKey(n), 'dodo', `${cap(NUM[n])}!`)
  def(numFindKey(n), 'dodo', `Where is ${NUM[n]}?`)
}
/** 撿到字母：念字母的名字（跟字母音台詞的念法一樣，大寫加句點，edge-tts 念成字母名） */
export const letterKey = (l: string) => `mz.abc.${l.toLowerCase()}`
for (const l of MAZE_LETTERS) def(letterKey(l), 'dodo', `${l}.`)
