import { useEffect, useRef, useState, type ReactNode } from 'react'
import { stopSpeech } from '../../lib/audio'
import { currentRoute, useRoute, type Route } from '../../lib/nav'

// 兩種玩法共用的小工具（T-152）

/**
 * 這一層第一次 render 時的路由（是 render 的當下，不是 effect 跑的時候）。
 * render 完到 effect 跑之前，路由可能已經換掉；在 effect 裡才記，會把下一個畫面記成自己的（T-208）。
 */
export function useEntryRoute(): Route {
  const [at] = useState(currentRoute)
  return at
}

/** 這一層畫面還在：離開（路由換了、卸載）就停下所有流程，不會回到首頁還在說話 */
export function useLive() {
  const live = useRef(true)
  const route = useRoute()
  const at = useRef(route)
  useEffect(() => {
    // render 完、還沒跑到這裡就離開了：不算還在（T-208）
    live.current = currentRoute() === at.current
    return () => {
      live.current = false
    }
  }, [])
  useEffect(() => {
    if (route !== at.current) live.current = false
  }, [route])
  return live
}

/**
 * 卸載時停語音，只在還留在同一個畫面的時候（再玩一次、選好進去玩）。
 * 換頁造成的卸載不停：換頁當下 App 已經停過了，這裡比新畫面晚 0.4 秒，會切掉新畫面的第一句（T-208）。
 * 用這個的畫面，離開後才會說的話要先看 useLive，不然會在下一個畫面說完整句。
 * over：是 true 的時候不停（做完了，接著說的那一句是下一段的）
 */
export function useStopInside(over?: { readonly current: boolean }) {
  const here = useEntryRoute()
  useEffect(() => {
    return () => {
      if (currentRoute() === here && !over?.current) stopSpeech()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}

/**
 * 課裡的一步：輪到它掛上來的時候課已經離開了，就不掛（T-208）。
 * AnimatePresence mode="wait" 讓舊的一步先淡出 0.3 秒，新的才掛上；這 0.3 秒裡按返回，新的一步掛上時路由已經是首頁，
 * 它的 useLive、useStopInside 會把首頁當成自己的畫面：在首頁開口，卸載時又切掉首頁的第一句。
 * at 是課最外層的 useEntryRoute（進課時的路由），render 的當下直接跟現在的路由比：
 * useLive 要等換完畫面的 effect 才變 false，換路由和掛新的一步在同一次 render 的時候還來不及。
 * 只看掛上來的那一刻：已經在畫面上的一步，離開時照舊留著跟整頁一起淡出。
 */
export function StepInside({ at, children }: { at: Route; children: ReactNode }) {
  const [on] = useState(() => currentRoute() === at)
  return on ? children : null
}

/** el 的某一點在 layer 裡的百分比座標（手指的位置）；dx、dy 是 el 裡的比例 */
export function pointIn(el: Element | null | undefined, layer: Element | null, dx = 0.55, dy = 0.45) {
  if (!el || !layer) return null
  const r = el.getBoundingClientRect()
  const b = layer.getBoundingClientRect()
  if (!b.width || !b.height) return null
  return { x: ((r.left + r.width * dx - b.left) / b.width) * 100, y: ((r.top + r.height * dy - b.top) / b.height) * 100 }
}

/** el 的中心在 from 的中心的哪裡（px）：東西飛進籃子、珠子飛上繩子用 */
export function offsetTo(from: Element | null | undefined, el: Element | null | undefined, dy = 0.5) {
  if (!from || !el) return { x: 0, y: 0 }
  const a = from.getBoundingClientRect()
  const b = el.getBoundingClientRect()
  return { x: b.left + b.width / 2 - (a.left + a.width / 2), y: b.top + b.height * dy - (a.top + a.height / 2) }
}
