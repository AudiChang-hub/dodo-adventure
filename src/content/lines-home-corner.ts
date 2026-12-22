// 首頁「遊戲角」的台詞（T-152 P2，設計稿第二節）。content/lines.ts import 這個檔，npm run audio 才找得到。
// 只說順序，不說條件、不說獎品、不說「不行」（FB-6、HOW-7；家長要求不能讓他覺得被罰）。鎖住時點了說的那一句在 lines-friend-dex.ts（fd.corner.first）。
import { def } from './registry'

/** 今天的新朋友認識完、回到首頁的那一刻（每天一次）：窗簾拉開，只說這一句，不慶祝、不給貼紙 */
def('home.corner.open', 'dodo', 'Play corner is open!')
