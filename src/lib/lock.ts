// App 層的防護：真正的鎖是 Android 的「螢幕固定＋PIN」，這裡負責擋掉誤觸
import { back } from './nav'

let wakeLock: { release: () => Promise<void> } | null = null

// ── 返回手勢不離開 App（T-190）─────────────────────────────
// 被固定（應用程式固定）的 App 自己結束時，固定就跟著解除、回到桌面：返回手勢絕對不能讓 App 結束。兩層：
//
// 1. CloseWatcher（Chrome 120 起）：Android 的返回先交給網頁的 CloseWatcher，接住了就不換上一頁、也不結束 App
//    （Chromium 在 ChromeActivity 註冊，WebAPK 也有；順序在上一頁、結束 App 之前）。
//    不需要使用者操作；每次接住就馬上再掛一個，連續返回幾次都接得住（電腦上用 Esc 驗過，Esc 跟返回走同一套）。
// 2. 陷阱紀錄（沒有 CloseWatcher 的舊 Chrome 才會用到）：Chrome 會略過「網頁沒有使用者操作就 pushState 加的紀錄」
//    （history manipulation intervention），前面沒有不能略過的紀錄，返回就直接結束 App。
//    以前開機時、每次返回時都補一筆，兩筆都沒有使用者操作：剛開還沒點就返回、或連續返回第 2 次，就跳回桌面。
//    現在改成孩子每次點畫面（有使用者操作的當下）把陷阱紀錄補滿；返回時不補（沒有使用者操作，補了反而會被略過）。
//    每一次返回用掉一筆：中間都沒碰畫面也能連續返回 TRAP_DEPTH 次，碰一下又補滿。

/** 陷阱紀錄最多疊幾筆（Chrome 一個分頁最多留 50 筆） */
const TRAP_DEPTH = 40

/** 現在在第幾筆陷阱紀錄上（App 開起來的那一筆是 0）；重新載入後瀏覽器會還原 state，照樣接得上 */
const trapDepth = () => (history.state as { trap?: number } | null)?.trap ?? 0

/** 有使用者操作的當下把陷阱紀錄補滿；沒有操作（isActive 是 false）就不加，加了也會被略過 */
function topUpTraps() {
  const ua = (navigator as unknown as { userActivation?: { isActive: boolean } }).userActivation
  if (ua && !ua.isActive) return
  for (let d = trapDepth(); d < TRAP_DEPTH; d++) history.pushState({ trap: d + 1 }, '')
}

type CloseWatcherLike = { onclose: (() => void) | null }
type CloseWatcherCtor = new () => CloseWatcherLike

/** 掛一個 CloseWatcher：Android 返回（電腦是 Esc）時只回 App 裡的上一層，再掛下一個 */
function armCloseWatcher() {
  const CW = (window as unknown as { CloseWatcher?: CloseWatcherCtor }).CloseWatcher
  if (!CW) return
  try {
    const w = new CW()
    w.onclose = () => {
      armCloseWatcher()
      back()
    }
  } catch {
    /* 建不起來就只靠陷阱紀錄 */
  }
}

export function installGuards() {
  armCloseWatcher()
  topUpTraps()
  // 觸控是放開手指（pointerup、touchend、click）才算使用者操作，滑鼠是按下去，鍵盤是 keydown：都接，補滿了就什麼都不做
  for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'])
    window.addEventListener(ev, topUpTraps, { capture: true, passive: true })
  window.addEventListener('popstate', () => {
    // 返回手勢不離開 App，只回 App 裡的上一層，跟畫面上的返回鍵一樣：
    // 遊戲 → 選玩法 → 首頁；首頁、睡覺畫面就停住。連續的返回手勢也只回一層（nav.ts 的 back）
    back()
  })
  window.addEventListener('contextmenu', (e) => e.preventDefault())
  document.addEventListener('gesturestart', (e) => e.preventDefault())
  document.addEventListener(
    'touchmove',
    (e) => {
      // 已經被瀏覽器當成捲動接走的（cancelable=false）擋不了，硬擋只會在主控台留警告（B13）
      if (e.touches.length > 1 && e.cancelable) e.preventDefault()
    },
    { passive: false },
  )
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && wakeLock === null) void keepAwake()
  })
}

// 分頁用 requestFullscreen 進全螢幕時 Chrome 也會符合 display-mode: fullscreen，要排除掉
export const isStandalone = () =>
  !document.fullscreenElement &&
  (matchMedia('(display-mode: fullscreen)').matches || matchMedia('(display-mode: standalone)').matches)

export async function enterFullscreen() {
  if (isStandalone() || document.fullscreenElement) return
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' })
    await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape')
  } catch {
    /* 瀏覽器不允許時就算了，螢幕固定仍然有效 */
  }
}

export async function keepAwake() {
  try {
    const wl = await (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void>; addEventListener: (e: string, f: () => void) => void }> } }).wakeLock?.request('screen')
    if (!wl) return
    wakeLock = wl
    wl.addEventListener('release', () => (wakeLock = null))
  } catch {
    wakeLock = null
  }
}
