import { createContext, useContext, useEffect, useRef, type PointerEvent, type ReactNode } from 'react'
import { back, currentRoute, type Route } from '../lib/nav'
import { sfx } from '../lib/audio'
import { crowded, watchFingers, type FingerWatch } from '../lib/fingers'

/** 同一下按壓，pointerup 和 touchend 都會來：這段時間裡第二個不算 */
const SAME_PRESS_MS = 500
/** 按下去之後手指移動超過這麼遠就是在滑（整隻手抹過去、捏合），放開不算按（T-192） */
const SLIDE_PX = 48

/**
 * 會在同一個畫面裡把整顆返回鍵換掉的地方給 true（認識新朋友換段，T-211）。
 * 手指按在返回鍵上、放開以前那顆鍵剛好被拆掉：觸控的 touchend 照規定還是送到原本那顆，可是它已經不在頁面上，
 * 傳不到 React，這一下就沒反應。給 true 的話直接在那顆鍵上聽，放開照樣算一次。
 * 其他畫面不給：返回鍵不見通常是已經換畫面了，照舊不算。
 */
export const HoldBack = createContext(false)

/** React 的和瀏覽器自己的觸控事件都收 */
interface Fingers {
  type: string
  changedTouches: ArrayLike<{ identifier: number; clientX: number; clientY: number }>
}

/**
 * 孩子端的返回鍵：點一下就回上一層（2026-10-29 家長試玩後決定，原本要按住，三歲點一下沒反應就卡住）。
 * 不跳出 App 交給 Android 的螢幕固定；連點、轉場中再點都只回一層（lib/nav.ts 的 back）。
 * onTap 是這個按鈕自己的返回（遊戲的 onExit）；沒給就照路由回上一層。
 *
 * 另一根手指還按在畫面上（拖東西、手掌靠著）時也要能返回（B02）：
 * - 瀏覽器不會產生 click，所以手指放開就返回。
 * - 第一根手指一移動，瀏覽器就把它當成捲動接走：之後新按下的手指完全沒有 pointer 事件，只有 touchstart／touchend。
 *   所以手指一律看 touch 事件（按下去的那根手指是在這顆鍵上按的才算）；pointer 事件只給滑鼠、觸控筆。鍵盤（Enter／空白鍵）還是走 click。
 *
 * 好幾根手指同時碰螢幕不算按（T-192，家長 2026-12-16「好幾根手指同時碰螢幕，畫面就跳出去了」）：
 * - 這一下按壓的時候畫面上同時有 3 根以上手指（整隻手、手掌壓下去，剛好一根落在返回鍵上）：不算（lib/fingers.ts）。
 * - 按在鍵上的那根手指滑走了（整隻手抹過去、捏合）：不算。
 * - 被取消的（touchcancel、pointercancel）不算：Android 的三指截圖之類的系統手勢會把畫面上全部的手指取消，
 *   以前取消也算按到，系統手勢一接走就回上一層。手指被瀏覽器當成縮放手勢接走時只有 pointer 被取消，touchend 照樣會來。
 */
export function BackButton({ label, onTap, children }: { label: string; onTap?: () => void; children: ReactNode }) {
  // 在這顆鍵上按下去的那根手指（pointer、touch 各記各的）：從別處滑進來放開的不算。
  // t 是按下去那一下自己的 e.timeStamp：連點要不要算由它判斷（lib/nav.ts），不是由處理到它的時間
  const finger = useRef<{ id: number; x: number; y: number; t: number } | null>(null)
  // at 是按下去時的畫面
  const touch = useRef<{ id: number; x: number; y: number; t: number; far: boolean; w: FingerWatch; at: Route } | null>(null)
  const firedAt = useRef(-Infinity)
  const fire = (x: number, y: number, t: number) => {
    const now = performance.now()
    if (now - firedAt.current < SAME_PRESS_MS) return
    firedAt.current = now
    if (back({ x, y, t }, onTap)) sfx.tap()
  }
  // 滑鼠、觸控筆：放開的地方離按下去的地方太遠就不算
  const up = (e: PointerEvent) => {
    const f = finger.current
    if (!f || f.id !== e.pointerId) return
    finger.current = null
    if (Math.hypot(e.clientX - f.x, e.clientY - f.y) > SLIDE_PX) return
    fire(f.x, f.y, f.t)
  }
  const touchMove = (e: Fingers) => {
    const t = touch.current
    const c = t && Array.from(e.changedTouches).find((c) => c.identifier === t.id)
    if (t && c && Math.hypot(c.clientX - t.x, c.clientY - t.y) > SLIDE_PX) t.far = true
  }
  const touchUp = (e: Fingers) => {
    const t = touch.current
    if (!t || !Array.from(e.changedTouches).some((c) => c.identifier === t.id)) return
    touch.current = null
    if (e.type === 'touchcancel' || t.far || crowded(t.w)) return
    // 用按下去的位置（nav.ts 用它判斷是不是還在同一處連點）
    fire(t.x, t.y, t.t)
  }
  const hold = useContext(HoldBack)
  const btn = useRef<HTMLButtonElement>(null)
  const latest = useRef({ touchMove, touchUp })
  latest.current = { touchMove, touchUp }
  useEffect(() => {
    const b = btn.current
    if (!hold || !b) return
    const on = (e: Fingers) => {
      // 還在頁面上的由下面的 React 事件收，不會算兩次
      if (b.isConnected) return
      // 按住的時候已經到別的畫面了：不再多跳一層
      if (touch.current?.at !== currentRoute()) touch.current = null
      else if (e.type === 'touchmove') latest.current.touchMove(e)
      else latest.current.touchUp(e)
    }
    // 卸載時不拿掉：就是要在這顆鍵被拆掉之後收到放開；手指放開後沒有人再拿著它，會一起回收
    for (const type of ['touchmove', 'touchend', 'touchcancel'] as const) b.addEventListener(type, on, { passive: true })
  }, [hold])
  return (
    <button
      ref={btn}
      className="round-btn back-btn"
      data-back=""
      aria-label={label}
      onPointerDown={(e) => {
        if (e.pointerType !== 'touch') finger.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp }
      }}
      onPointerUp={up}
      onPointerCancel={(e) => {
        if (finger.current?.id === e.pointerId) finger.current = null
      }}
      onTouchStart={(e) => {
        const me = e.currentTarget
        const c = Array.from(e.changedTouches).find((t) => t.target instanceof Node && me.contains(t.target))
        if (c) touch.current = { id: c.identifier, x: c.clientX, y: c.clientY, t: e.timeStamp, far: false, w: watchFingers(), at: currentRoute() }
      }}
      onTouchMove={touchMove}
      onTouchEnd={touchUp}
      onTouchCancel={touchUp}
      onClick={(e) => {
        // detail 0：鍵盤按的（手指、滑鼠已經在 pointerup／touchend 返回了）
        if (e.detail === 0) {
          const r = e.currentTarget.getBoundingClientRect()
          fire(r.left + r.width / 2, r.top + r.height / 2, e.timeStamp)
        }
      }}
    >
      {children}
    </button>
  )
}
