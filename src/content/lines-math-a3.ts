// T-174 A3 數學課（波波）新加的台詞：開場預告今天做出來的玩法、數字剛學會的小驚喜（設計稿 2-4、2-6）。全部英文（en-US-AnaNeural）
import { def } from './registry'

const NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']

// 開場：今天的數字之後一句預告（一堂每天一樣的順序，換的是做出來的玩法）
def('ma.preview.give', 'bobo', 'Today: snack time!')
def('ma.preview.train', 'bobo', 'Today: train!')
def('ma.preview.plant', 'bobo', 'Today: flowers!')
def('ma.preview.stack', 'bobo', 'Today: blocks!')
def('ma.preview.hop', 'bobo', 'Today: race!')

// 一個數量或數字剛變成新熟練的那一堂，下課前說一次（有資訊的回饋，不累積、不換東西）
for (let n = 1; n <= 10; n++) def(`ma.know.${n}`, 'bobo', `You know | ${NUM[n]} now!`)
