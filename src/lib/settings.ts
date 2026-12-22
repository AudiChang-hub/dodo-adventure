import { useSyncExternalStore } from 'react'
import { getKV, setKV, today } from './db'
import type { VocabTheme } from '../content/vocab'

export interface Settings {
  /** 每日遊玩上限（分鐘），0 代表不限制 */
  dailyMinutes: number
  /** 畫畫和邏輯遊戲（首頁的遊戲角，T-152）：上完今天三堂課才開（'after'，預設，家長 2026-11-19 決定，T-170），或一直開放（'always'） */
  freePlay: 'after' | 'always'
  volume: number
  /** 本週主題：動物村會優先出這個主題的詞（對應幼兒園聯絡簿），7 天後自動取消 */
  theme: VocabTheme | 'all'
  /** 本週主題是哪一天設定的（YYYY-MM-DD） */
  themeSetAt?: string
  activitiesPerDay: number
  /** 每玩幾分鐘休息一次（T-195 起是恐龍動一動，src/ui/EyeBreak.tsx），0 代表關閉 */
  eyeBreakEvery: number
  /** 晚上 7 點後畫面偏暖 */
  nightWarm: boolean
  /**
   * 蠟筆著色「幫忙不塗出線」：開啟時一筆只塗在下筆的那一塊裡。預設關閉＝完全自由塗（準則 DRAW-1；
   * 家長回報「畫的地方有被限制位置」）。線稿的黑線不管開不開都疊在最上層，塗出線也好看。
   */
  coloringHelp: boolean
  /**
   * 設定改過預設值的版本。2：coloringHelp 預設從開改成關（2026-10-29），
   * 舊裝置存著的 true 是當時的預設、不是家長選的，讀進來時改成關一次；之後家長再打開就照家長的。
   * 3：story 預設從關改成開（2026-10-30，家長確認故事世界的語氣）。版本 3 以前沒有正式版能在家長區選故事，
   * 舊裝置存著的 false 只會是當時的預設，讀進來時改成開一次；之後家長在家長區關掉就照家長的。
   * 4：dailyMinutes 預設從 20 改成 30（2026-11-16 家長決定：三堂課約 10～14 分鐘，要留時間給遊戲角）。
   * 舊裝置存著的 20 是當時的預設，讀進來時改成 30 一次；存著別的數字（家長自己選的）不動。之後家長改回 20 就照家長的。
   * 同一版 freePlay 預設從 'after' 改成 'always'（2026-11-16 家長決定：遊戲角預設不鎖）。版本 4 以前家長區沒有這個選項，
   * 舊裝置存著的 'after' 只會是當時的預設，讀進來時改成 'always' 一次；之後家長在家長區選「上完三堂課才開」就照家長的。
   * 5：freePlay 預設從 'always' 改回 'after'（2026-11-19 家長決定，T-170：孩子還沒上完課就想去玩）。
   * 版本 4 的裝置一讀進設定（或家長改任何一項設定）就整包存下 freePlay: 'always'，分不出是預設還是家長選的；
   * 家長要的是預設上鎖，所以讀進來時一律改成 'after' 一次；之後家長在家長區選「一直開著」就照家長的。
   */
  defaultsV?: number
  /** 單字中文提示：教學卡教還沒學會的字時唸「Apple → 蘋果 → Apple」（lib/words.ts 的 bridgeLines）；關掉就全英文 */
  zhBridge: boolean
  /**
   * 中文課「這週課本的字」（T-174 A3，選填，最多 8 個，lessons/chinese/book.ts 整理）：有字形資料的字，找一樣的字優先拿來當要找的字。
   * 沒填是沒有這個欄位（舊裝置、預設都沒有）；清掉存空陣列（同步到 Firestore 不能留 undefined）。
   */
  zhBook?: string[]
  /**
   * 故事（G-8，試播）：開啟時首頁的「故事」每天先講《彩虹蛋之旅》的下一章，每週一章故事時間（lib/story.ts 的 todaysStory）。
   * 家長 2026-10-30 確認故事世界的語氣，預設開啟。家長關掉時只講 12 扇魔法門的通用章節。
   */
  story: boolean
  /**
   * 學校教到的字母（T-174 A3，設計稿第三節、第十一節第 4 題）：大寫字母連在一起，例如 'ABCDEFGH'。
   * 英文課先輪流上這些字母裡還沒熟練的，每堂再帶 2 個複習。沒有這一欄（舊裝置、家長沒改過）照預設 A～H；
   * 空字串是家長全部關掉：照原本的順序一天一個新字母。只在家長改的時候才寫進設定（雲端同步不能有 undefined 的欄位）
   */
  schoolLetters?: string
  /** 首頁樣式（T-203）：沒有就是 friends（homeStyleOf） */
  homeStyle?: HomeStyle
}

/** 學校教到的字母預設（2026-12-14 學校教到 H） */
export const SCHOOL_DEFAULT = 'ABCDEFGH'

/**
 * 首頁的樣子（T-203，家長 2026-12-22 第 8 題）：friends 是恐龍朋友圖鑑（新首頁，預設）；classic 是舊的三扇課門。
 * 家長區可以切回舊首頁。舊資料沒有這個欄位，當成 friends。資料兩邊共用，切來切去不會壞。
 */
export type HomeStyle = 'friends' | 'classic'
export const homeStyleOf = (s: Pick<Settings, 'homeStyle'>): HomeStyle => (s.homeStyle === 'classic' ? 'classic' : 'friends')

/** 設定裡的學校字母 → 照 A～Z 排好、不重複的大寫字母（沒設：預設 A～H；壞資料的字元略過） */
export function schoolLettersOf(s: Pick<Settings, 'schoolLetters'>): string[] {
  const raw = typeof s.schoolLetters === 'string' ? s.schoolLetters : SCHOOL_DEFAULT
  const set = new Set(raw.toUpperCase().replace(/[^A-Z]/g, ''))
  return [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].filter((c) => set.has(c))
}

const DEFAULTS_V = 5
/**
 * 每日 30 分鐘（2026-11-16 家長決定，原本 20；指引的上限是每天 1 小時，TIME-1）、護眼每 10 分鐘（準則 FRAME-7）；
 * 遊戲角上完三堂課才開（2026-11-19 家長決定，T-170）；家長在家長區改的優先（TIME-1）
 */
export const DEFAULTS: Settings = { dailyMinutes: 30, freePlay: 'after', volume: 0.9, theme: 'all', activitiesPerDay: 4, eyeBreakEvery: 10, nightWarm: true, coloringHelp: false, zhBridge: true, story: true, defaultsV: DEFAULTS_V }

let state: Settings = DEFAULTS
const subs = new Set<() => void>()

/** 舊版存下來的設定：改過預設值的欄位換成新的預設（見 Settings.defaultsV） */
export function migrateSettings(saved: Partial<Settings>): { s: Partial<Settings>; changed: boolean } {
  const v = saved.defaultsV ?? 1
  if (v >= DEFAULTS_V) return { s: saved, changed: false }
  const s: Partial<Settings> = { ...saved, defaultsV: DEFAULTS_V }
  if (v < 2) s.coloringHelp = false
  if (v < 3) s.story = true
  if (v < 4 && saved.dailyMinutes === 20) s.dailyMinutes = 30
  if (v < 5) s.freePlay = 'after'
  return { s, changed: Object.keys(saved).length > 0 }
}

export async function loadSettings() {
  const { s: saved, changed } = migrateSettings(await getKV<Partial<Settings>>('settings', {}))
  state = { ...DEFAULTS, ...saved }
  if (changed) await setKV('settings', state)
  // 本週主題：舊資料沒有設定日期，從今天開始算 7 天；過期就自動取消
  if (state.theme !== 'all' && (!state.themeSetAt || !weekTheme(state))) {
    state = state.themeSetAt ? clearTheme(state) : { ...state, themeSetAt: today() }
    await setKV('settings', state)
  }
  subs.forEach((f) => f())
}

/** 本週主題維持幾天 */
export const THEME_DAYS = 7

/** 本週主題自動取消的日期（這一天起不再生效） */
export function themeEnds(s: Pick<Settings, 'themeSetAt'> = state): string | null {
  if (!s.themeSetAt) return null
  const [y, m, d] = s.themeSetAt.split('-').map(Number)
  return today(new Date(y, m - 1, d + THEME_DAYS))
}

/** 目前生效的本週主題；沒設定或已經過了 7 天是 null（開著 App 跨過那一天也會立刻失效） */
export function weekTheme(s: Pick<Settings, 'theme' | 'themeSetAt'> = state): VocabTheme | null {
  if (s.theme === 'all') return null
  const end = themeEnds(s)
  return end && today() >= end ? null : s.theme
}

export function getSettings() {
  return state
}

/** 取消本週主題。設定會同步到 Firestore，不能留 undefined 的欄位，所以整個拿掉 */
function clearTheme(s: Settings): Settings {
  const { themeSetAt: _t, ...rest } = s
  return { ...rest, theme: 'all' }
}

export async function updateSettings(patch: Partial<Settings>) {
  const prev = state
  // 換本週主題就重新開始算 7 天
  state = { ...state, ...patch }
  if (patch.theme && patch.theme !== 'all' && patch.theme !== prev.theme) state.themeSetAt = today()
  if (state.theme === 'all') state = clearTheme(state)
  subs.forEach((f) => f())
  await setKV('settings', state)
}

export function useSettings(): Settings {
  return useSyncExternalStore(
    (f) => {
      subs.add(f)
      return () => subs.delete(f)
    },
    () => state,
  )
}
