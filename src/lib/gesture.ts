// 朋友學他做（T-206 養成設計第五節 #5）：在朋友身上點幾下、來回摸、畫圈，各是哪一種動作。純函式，scripts/test-pals.ts 測。
export interface Pt {
  x: number
  y: number
}
export type Gesture = 'tap' | 'pet' | 'circle' | 'none'

/** 手指走不到這麼遠都算點一下（三歲的手會滑一點） */
export const TAP_PX = 36

/** 從按下去到放開的軌跡 → 點、摸（來回）、畫圈；其他的（隨便劃一下）也當成摸，都有回應 */
export function gestureOf(ps: readonly Pt[]): Gesture {
  if (!ps.length) return 'none'
  const a = ps[0]
  const far = Math.max(...ps.map((p) => Math.hypot(p.x - a.x, p.y - a.y)))
  if (far < TAP_PX) return 'tap'
  // 去掉抖動：每 12px 取一點
  const q = [a]
  for (const p of ps) if (Math.hypot(p.x - q[q.length - 1].x, p.y - q[q.length - 1].y) >= 12) q.push(p)
  if (q.length < 6) return 'pet'
  // 畫圈：繞著軌跡的中心轉了大半圈以上
  const cx = q.reduce((s, p) => s + p.x, 0) / q.length
  const cy = q.reduce((s, p) => s + p.y, 0) / q.length
  let turn = 0
  for (let i = 1; i < q.length; i++) {
    let d = Math.atan2(q[i].y - cy, q[i].x - cx) - Math.atan2(q[i - 1].y - cy, q[i - 1].x - cx)
    if (d > Math.PI) d -= 2 * Math.PI
    if (d < -Math.PI) d += 2 * Math.PI
    turn += d
  }
  const w = Math.max(...q.map((p) => p.x)) - Math.min(...q.map((p) => p.x))
  const h = Math.max(...q.map((p) => p.y)) - Math.min(...q.map((p) => p.y))
  // 來回摸是扁的一條，畫圈兩個方向都有寬度
  return Math.abs(turn) > Math.PI * 1.5 && Math.min(w, h) > 0.35 * Math.max(w, h) ? 'circle' : 'pet'
}
