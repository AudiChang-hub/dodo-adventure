import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type ReactNode, type Ref } from 'react'
import { friendByKey, type OwnedSticker } from '../../lib/achievements'
import { currentBuddy } from '../../lib/pals-store'
import { PalSticker } from '../../ui/PalSticker'

/** 遊戲角新遊戲（畫路開車、消防車）共用的一塊板子：裡面用固定的座標（BW×BH）畫，整塊等比例放進畫面 */
export const BW = 1120
export const BH = 600

export interface Pt {
  x: number
  y: number
}

/** 手指的位置換成板子的座標 */
export function boardPoint(el: HTMLElement | null, e: { clientX: number; clientY: number }): Pt {
  const r = el?.getBoundingClientRect()
  if (!r || !r.width) return { x: 0, y: 0 }
  return { x: ((e.clientX - r.left) / r.width) * BW, y: ((e.clientY - r.top) / r.height) * BH }
}

export function Board({
  boardRef,
  className,
  children,
  ...on
}: {
  boardRef: Ref<HTMLDivElement>
  className?: string
  children: ReactNode
  onPointerDown?: (e: RPointerEvent<HTMLDivElement>) => void
  onPointerMove?: (e: RPointerEvent<HTMLDivElement>) => void
  onPointerUp?: (e: RPointerEvent<HTMLDivElement>) => void
  onPointerCancel?: (e: RPointerEvent<HTMLDivElement>) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const [k, setK] = useState(0)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const fit = () => setK(Math.min(el.offsetWidth / BW, el.offsetHeight / BH))
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const style: CSSProperties = { width: BW, height: BH, marginLeft: -BW / 2, marginTop: -BH / 2, transform: `scale(${k})`, visibility: k ? undefined : 'hidden' }
  return (
    <div className="gb-box" ref={box}>
      <div className={`gb${className ? ` ${className}` : ''}`} ref={boardRef} style={style} {...on}>
        {children}
      </div>
    </div>
  )
}

/** 今天的夥伴（帶進遊戲的那一位）；一位朋友都沒有是 null */
export function useGamePal(): OwnedSticker | null {
  const [s] = useState(() => {
    const k = currentBuddy()
    return k ? friendByKey(k) : null
  })
  return s
}

/** 夥伴放在板子的 (x, y)（中心），大小 size */
export function PalAt({ pal, x, y, size, style, className }: { pal: OwnedSticker | null; x: number; y: number; size: number; style?: CSSProperties; className?: string }) {
  if (!pal) return null
  return (
    <span className={`gb-pal${className ? ` ${className}` : ''}`} style={{ left: x - size / 2, top: y - size / 2, width: size, height: size, ...style }}>
      <PalSticker k={pal.key} def={pal.def} />
    </span>
  )
}
