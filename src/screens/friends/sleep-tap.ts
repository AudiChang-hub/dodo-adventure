// 月亮、枕頭：點一下先問，停下來再點一次才去睡覺（首頁、朋友卡共用）。

/** 離上一下這麼久才算「再點一次」：跟朋友格子的小拼圖一樣，連點不會被帶走 */
export const NAP_ARM_MS = 800
/** 點了第一下，多久內再點才去睡 */
export const NAP_CONFIRM_MS = 8000

/** 每一下按下去都叫一次：ask 先問、wait 還在連點（不算，從這一下重新等）、go 去睡覺 */
export function sleepTap(now: () => number = () => performance.now()) {
  let asked = -Infinity
  let last = -Infinity
  return (): 'ask' | 'wait' | 'go' => {
    const t = now()
    const gap = t - last
    last = t
    if (gap < NAP_ARM_MS) return 'wait'
    if (t - asked < NAP_CONFIRM_MS) return 'go'
    asked = t
    return 'ask'
  }
}
