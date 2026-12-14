// 聽完才算（T-173 A1，設計稿 2-3 節；家長 2026-12-14 選案 A）。
// 以前（T-109）只看題目開頭的關鍵字念完了沒：比多少念到 more 就算聽完，16／29 題其實是題目還在念就點了。
// 現在：選項跟著題目一起出來，但整句題目念完才「醒來」；念完以前點選項，不算對也不算錯——
//   - 這一題第一次搶點：被點的選項輕晃一下，恐龍說 Listen first!，再念一次題目；
//   - 同一題再搶點：只晃一下，不再重念（不會變成「點了就一直念」的迴圈，也不會卡住）。
// 示範、答錯的說明、慶祝照舊可以搶（T-108）；只有「念題目」這一段要等。
// 這裡是純邏輯（不碰聲音、畫面），單元測試在 scripts/test-listen-gate.ts；畫面那一層在 games/barge.ts 的 useListenGate。

/** 總開關：改 false 回到 T-109 的做法（關鍵字念完就收答案），重新部署就好 */
export const LISTEN_FIRST = true

/** 念題目的時候點了選項，要怎麼回應 */
export type EarlyAction = 'remind' | 'wiggle'

/**
 * 一題的「聽完才算」狀態。換題時 reset；開始念題目 listen、整句念完 wake。
 * 念的時候點選項：tap() 回傳要怎麼回應（第一次 remind，之後 wiggle）；醒著的時候回傳 null（照常判對錯）。
 */
export class ListenGate {
  private on = false
  private reminded = false
  /** 這一題念完以前點了幾次（寫進作答紀錄的 metrics.early） */
  early = 0

  constructor(private enabled: boolean = LISTEN_FIRST) {}

  /** 換一題：全部重來 */
  reset() {
    this.on = false
    this.reminded = false
    this.early = 0
  }

  /** 開始念題目（第一次念、Listen first! 之後重念）：選項先睡著 */
  listen() {
    if (this.enabled) this.on = true
  }

  /** 整句念完：選項醒來，之後的點擊照常判對錯 */
  wake() {
    this.on = false
  }

  /** 選項還在等題目念完嗎 */
  get listening() {
    return this.on
  }

  /** 點了選項：還在念就回傳要怎麼回應（不判對錯），醒著回傳 null */
  tap(): EarlyAction | null {
    if (!this.on) return null
    this.early++
    if (this.reminded) return 'wiggle'
    this.reminded = true
    return 'remind'
  }

  /** 作答紀錄的 metrics：有搶點才寫 early（沒有就不多一個欄位） */
  metrics(): { early: number } | Record<string, never> {
    return this.early ? { early: this.early } : {}
  }
}

/** 作答紀錄：有東西才帶 metrics 欄位（沒有示範、沒有搶點的紀錄不多一個空的 metrics，跟以前一樣） */
export const withMetrics = (m: Record<string, number>) => (Object.keys(m).length ? { metrics: m } : {})
