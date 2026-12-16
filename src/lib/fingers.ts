/**
 * 畫面上同時有幾根手指（T-192，家長 2026-12-16：「孩子好幾根手指同時碰螢幕，畫面就跳出去了」）。
 *
 * 返回鍵、玩完的「回首頁」小房子是「離開」用的鍵：整隻手、好幾根手指一起壓下去時，只要其中一根剛好落在鍵上，
 * 手放開就回上一層。這裡在最外層（window capture，在 React 之前）看 touch 事件的 e.touches，
 * 記下每一下按壓從按下到放開之間，畫面上最多同時有幾根手指；離開用的鍵看它決定算不算。
 * 兩根還算（B02：另一根手指拖著東西、手掌靠著時也要能返回），三根以上就是整隻手亂壓，不算。
 *
 * 用 touch 事件、不用 pointer 事件數：第一根手指被瀏覽器當成捲動接走之後，新按下的手指沒有 pointer 事件，只有 touch 事件。
 */

/** 同時這麼多根手指以上就是整隻手在壓，離開用的鍵不算 */
export const CROWD = 3

export interface FingerWatch {
  /** 這一下按壓從開始到現在，畫面上最多同時幾根手指 */
  peak: number
}

/** 現在畫面上按著幾根手指 */
let now = 0
/** 還沒放開的按壓：每來一次 touch 事件就更新它們的 peak */
const open = new Set<FingerWatch>()

function onTouch(e: TouchEvent) {
  now = e.touches.length
  // touchend 時 e.touches 已經不含放開的那根：它自己被算在放開前的那幾次裡
  for (const w of open) if (now > w.peak) w.peak = now
  // 全部放開了：之後不用再更新（還拿著 watch 的鍵照樣讀得到 peak）
  if (now === 0 && (e.type === 'touchend' || e.type === 'touchcancel')) open.clear()
}

if (typeof window !== 'undefined')
  for (const t of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) window.addEventListener(t, onTouch, { capture: true, passive: true })

/**
 * 一下按壓開始：之後到放開為止，畫面上最多幾根手指都記在 peak。
 * 在 touchstart 裡開：最外層已經數到這根手指了。在 pointerdown 裡開也行（它比 touchstart 早一點，這根手指接著就會算進來）。
 */
export function watchFingers(): FingerWatch {
  const w = { peak: Math.max(1, now) }
  open.add(w)
  return w
}

/** 這一下按壓的時候畫面上手指太多（整隻手在壓） */
export const crowded = (w: FingerWatch | null | undefined) => !!w && w.peak >= CROWD
