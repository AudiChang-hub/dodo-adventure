import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { StationId } from './db'
import { shownFor, type Shown } from './shown'
import type { Subject } from '../lessons/types'

/** 遊戲角的邏輯遊戲：豆豆收拾、串珠珠（T-152）、拼圖、迷宮（T-156）、小熊野餐、鼓聲停、翻翻牌、影子配對、躲在哪裡、心情臉（T-160、T-161） */
export type LogicGame = 'sort' | 'pattern' | 'puzzle' | 'maze' | 'picnic' | 'drum' | 'memory' | 'shadow' | 'where' | 'feel' | 'blocks' | 'race' | 'hide' | 'order' | 'listen' | 'seesaw' | 'fossil' | 'drive' | 'fire'

export type Route =
  | { name: 'home' }
  /** 畫畫裡的遊戲（自由畫畫 d-free、著色本 d-color）；station 是作答紀錄用的站點；pic 是著色本選的那一張（T-138） */
  | { name: 'play'; game: string; station: StationId; pic?: string }
  /** 首頁「畫畫」那一扇門進去：選白紙自由畫還是著色本（T-138，games/draw/DrawPick.tsx） */
  | { name: 'draw' }
  /** 著色本：幾張圖的縮圖，點一張開始塗（T-138） */
  | { name: 'coloring' }
  /** 學校的一堂課（src/lessons/）：首頁的三個入口（T-210，free），和朋友卡進來的中文「和大人一起讀」（T-203，via） */
  | {
      name: 'lesson'
      subject: Subject
      /** 從哪一張朋友卡進來：上完、返回都回那一張 */
      via?: string
      /** 從首頁的入口進來（點下去的時間）：每次都是新的一堂 */
      free?: number
    }
  /**
   * 恐龍朋友圖鑑（T-203）：認識今天的新朋友（英文段 → 數字段 → 蓋印章 → 要不要和大人讀），src/lessons/friend/
   */
  | { name: 'friend' }
  /** 朋友卡（T-203）：key 是圖鑑裡那位朋友（achievements 的 milestone id）。背面是印章和一起玩的小遊戲 */
  | { name: 'friend-card'; key: string }
  /** 朋友卡的一個小遊戲（T-203 A3）：翻翻牌、分組、躲貓貓、排隊、影子、詞的組合、複習 */
  | { name: 'friend-play'; key: string; game: FriendGame }
  /** 照顧朋友（T-206）：餵、洗、床邊小角落（大朋友） */
  | { name: 'friend-care'; key: string; care: Care }
  | { name: 'storybook' }
  /** 遊戲角的「邏輯遊戲」進去：選豆豆收拾還是串珠珠（T-152，games/logic/index.tsx） */
  | { name: 'logic' }
  /** 邏輯遊戲的一種玩法：sort 豆豆收拾（分類）、pattern 串珠珠（規律）（T-152） */
  | { name: 'logic-play'; game: LogicGame }
  | { name: 'bedtime' }
  | { name: 'parent' }

/** 朋友卡上的小遊戲（T-203，家長 2026-12-22 第 7 題）；review 是舊朋友出來問的複習題、zh-word 是中班的詞的組合 */
export type FriendGame = 'flip' | 'sort' | 'hide' | 'order' | 'shadow' | 'review' | 'zh-word'

export type Care = 'feed' | 'wash' | 'corner'

/** 更新重新載入前記下的畫面，載入後回到同一頁（只會是沒有參數的安全畫面） */
export const RESUME_KEY = 'dodo.resume'

function initialRoute(): Route {
  // 先看更新前記下的畫面：網址還帶著 #parent 時，孩子在首頁被更新也不會掉進家長區
  try {
    const r = sessionStorage.getItem(RESUME_KEY)
    sessionStorage.removeItem(RESUME_KEY)
    // T-147：首頁拿掉故事門，更新前停在故事書的（舊的平板）回首頁，不再打開故事書。T-203：貼紙本就是首頁，記著 stickers 的也回首頁
    if (r === 'home' || r === 'storybook' || r === 'parent' || r === 'draw' || r === 'coloring' || r === 'logic') return { name: r === 'storybook' ? 'home' : r }
  } catch {
    /* 讀不到就照網址 */
  }
  return location.hash === '#parent' ? { name: 'parent' } : { name: 'home' }
}

let route: Route = initialRoute()
const subs = new Set<() => void>()

/** 換畫面的方式（ui/Scenes.tsx 的整頁轉場用） */
export interface NavHow {
  /** 明確指定往回（上面的畫面淡出）；沒給就照畫面的層級判斷 */
  back?: boolean
}

let how: NavHow = {}

/** 這一次換畫面時記下的方式：App 在重新畫的時候讀 */
export const lastHow = () => how

// ── 往回要等往前的轉場走完 ───────────────────────────────────
// 新畫面還在淡入（透明度往上）就往回，它會馬上轉頭淡出：同一個畫面先變亮再變暗，紙感螢幕上是一閃（B16）。
// 所以往回的那一步等新畫面蓋好了才開始：一段只往上、一段只往下。最多晚半秒，按下去的音效是馬上就有的。

/** 往前換畫面時新畫面淡入到什麼時候（performance.now）：ui/Scenes.tsx 每次往前換畫面時更新 */
let enteringUntil = 0

/** 有一層新畫面開始淡入，ms 之後才算蓋好 */
export function noteEntering(ms: number) {
  enteringUntil = Math.max(enteringUntil, performance.now() + ms)
}

/** 等正在淡入的新畫面蓋好再做（往回的轉場）；沒有在淡入就馬上做 */
export function afterEntering(fn: () => void) {
  const wait = enteringUntil - performance.now()
  if (wait <= 0) fn()
  else window.setTimeout(fn, wait)
}

/** 每一次 go 的編號：等著往回的那一步，中間又換了別的畫面就不做了 */
let goSeq = 0

export function go(r: Route, opts: NavHow = {}) {
  const n = ++goSeq
  const apply = () => {
    if (n !== goSeq) return
    how = { back: opts.back }
    route = r
    subs.forEach((f) => f())
  }
  if (opts.back) afterEntering(apply)
  else apply()
}

export const currentRoute = () => route

export function useRoute(): Route {
  return useSyncExternalStore(
    (f) => {
      subs.add(f)
      return () => subs.delete(f)
    },
    () => route,
  )
}

// ── 返回：點一下回上一層 ─────────────────────────────────────
// 不跳出 App 交給 Android 的螢幕固定；App 裡的返回只回上一層，最上層（首頁）就停住。

/**
 * 上一層：認識新朋友、朋友卡、畫畫（選白紙還是著色本）、故事書、家長區 → 首頁；朋友卡的小遊戲、照顧、和大人一起讀 → 那張朋友卡。首頁和睡覺畫面沒有上一層。
 * 畫畫裡（T-138）：自由畫畫、著色本 → 選白紙還是著色本；塗一張圖 → 著色本。
 * 邏輯遊戲裡（T-152）：玩到一半 → 選玩法 → 首頁。
 */
export function parentOf(r: Route): Route | null {
  switch (r.name) {
    case 'play':
      return r.game === 'd-color' ? { name: 'coloring' } : { name: 'draw' }
    case 'coloring':
      return { name: 'draw' }
    case 'logic-play':
      return { name: 'logic' }
    case 'friend-play':
    case 'friend-care':
      return { name: 'friend-card', key: r.key }
    case 'friend':
    case 'friend-card':
      return { name: 'home' }
    case 'lesson':
      return r.via ? { name: 'friend-card', key: r.via } : { name: 'home' }
    case 'logic':
    case 'draw':
    case 'storybook':
    case 'parent':
      return { name: 'home' }
    case 'home':
    case 'bedtime':
      return null
  }
}

/** 返回之後（下一層畫面看得到）這麼久不再收返回：一次轉場還沒走完，下一層的返回鍵就在同一個位置 */
const BACK_LOCK_MS = 1000
/** 孩子還在同一個地方連點：每點一下再延長這麼久，連點停下來才收下一次返回 */
const BACK_BURST_MS = 700
/** 離上一次返回點的地方多近算「同一個地方」 */
const BACK_NEAR_PX = 140

/**
 * 上一次返回之後的鎖。時間都用按下去那一下自己的 e.timeStamp 判斷，鎖多久用「孩子真的看得到畫面」的時間算（lib/shown.ts）：
 * 平板忙的時候主執行緒卡住，計時器走完了下一層畫面卻還沒出現，排隊的連點又在之後才處理，會多跳一層（T-67）。
 */
let backLock: { shown: Shown; burst: number; at: { x: number; y: number } | null } | null = null
const locked = (t: number) => !!backLock && (t < backLock.shown.at || t < backLock.burst)

// 連點的手被舊畫面（轉場中不收點擊）吃掉，按鈕收不到；在最外層看位置，還在同一處連點就一直延長
if (typeof window !== 'undefined') {
  window.addEventListener(
    'pointerdown',
    (e) => {
      const l = backLock
      if (!l?.at || !locked(e.timeStamp)) return
      if (Math.hypot(e.clientX - l.at.x, e.clientY - l.at.y) <= BACK_NEAR_PX) l.burst = Math.max(l.burst, e.timeStamp + BACK_BURST_MS)
    },
    { capture: true },
  )
}

/** 畫面自己處理返回（冒險要先記下這一站沒玩完、慶祝中要先收尾）。回傳 false 表示不處理，交給外層 */
type BackHandler = () => boolean | void

const handlers: { owner: Route; fn: { current: BackHandler } }[] = []

/**
 * 是不是同一個畫面：比內容，不比是不是同一個物件。同一個畫面 go 兩次（連點、還在淡出就又進去），畫面沒有重新掛上來，
 * 路由卻是新的物件；比物件的話它記的返回就對不上，睡覺畫面按返回會沒反應、積木會多跳一層（T-211）。
 * 路由的欄位都是字串、數字；首頁入口的課每一堂的 free 不同，不會混在一起。
 */
const sameScreen = (a: Route, b: Route) => {
  if (a === b) return true
  const [x, y] = [a, b] as unknown as Record<string, unknown>[]
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => x[k] === y[k])
}

/** 這個畫面在的時候，返回先交給它；只在它自己的路由上有效（轉場中還留著的舊畫面不會接到） */
export function useBack(fn: BackHandler) {
  const ref = useRef(fn)
  ref.current = fn
  /** 第一次 render 當下的路由：effect 跑的時候可能已經換到下一個畫面了，會記成別人的（T-211，跟 kit.ts 的 useEntryRoute 一樣） */
  const [owner] = useState(() => route)
  useEffect(() => {
    const h = { owner, fn: ref }
    handlers.push(h)
    return () => {
      const i = handlers.indexOf(h)
      if (i >= 0) handlers.splice(i, 1)
    }
  }, [owner])
}

/**
 * 回上一層（返回鍵、Android 的返回手勢都走這裡）。回傳有沒有真的返回。
 * 連點、轉場中再點都不會多跳一層：剛返回過的這段時間裡的返回一律不理。
 * run 是按鈕自己的返回（遊戲的 onExit）；沒給就問畫面自己的處理，再沒有就照 parentOf。
 */
export function back(at?: { x: number; y: number; t?: number }, run?: () => void): boolean {
  // 按下去的時間（返回鍵給的 e.timeStamp）；Android 的返回手勢沒有，用現在
  const t = at?.t ?? performance.now()
  if (backLock && locked(t)) {
    backLock.burst = Math.max(backLock.burst, t + BACK_BURST_MS)
    return false
  }
  const lock = () => {
    backLock?.shown.cancel()
    backLock = { shown: shownFor(BACK_LOCK_MS), burst: 0, at: at ? { x: at.x, y: at.y } : null }
    return true
  }
  if (run) {
    lock()
    run()
    return true
  }
  for (let i = handlers.length - 1; i >= 0; i--) {
    const h = handlers[i]
    if (!sameScreen(h.owner, route)) continue
    if (h.fn.current() !== false) return lock()
  }
  const up = parentOf(route)
  if (!up) return false
  lock()
  go(up, { back: true })
  return true
}

/** 孩子在玩的畫面才計入每日時間 */
export const isChildPlay = (r: Route) => r.name !== 'parent' && r.name !== 'bedtime'
