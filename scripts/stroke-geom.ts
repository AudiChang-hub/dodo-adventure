// 筆順測試共用的路徑幾何（test-stroke-order.ts、test-letter-strokes.ts）：只看 M、L、C 絕對座標，不用 DOM。
import assert from 'node:assert/strict'

export type Zone = `${'T' | 'M' | 'B'}${'L' | 'C' | 'R'}`
/** 方向：d 下、u 上、l 左、r 右，斜的兩個字（dr 右下…） */
export type Dir = 'd' | 'u' | 'l' | 'r' | 'dl' | 'dr' | 'ul' | 'ur'
/** 一筆：起點可以在哪幾區、一開始往哪裡寫；end 是終點要在哪一區（有需要才寫） */
export type S = [Zone | Zone[], Dir, (Zone | Zone[])?]

export type P = { x: number; y: number }
type Seg = { cmd: 'M' | 'L' | 'C'; v: number[] }
export function segs(d: string): Seg[] {
  const out: Seg[] = []
  for (const [, cmd, args] of d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
    assert.ok(cmd === 'M' || cmd === 'L' || cmd === 'C', `只能用 M、L、C 絕對座標：${d}`)
    const v = args.trim().split(/[\s,]+/).filter(Boolean).map(Number)
    out.push({ cmd: cmd as Seg['cmd'], v })
  }
  assert.equal(out[0]?.cmd, 'M', `要從 M 開始：${d}`)
  return out
}
export const pts = (d: string): P[] => segs(d).flatMap((s) => Array.from({ length: s.v.length / 2 }, (_, i) => ({ x: s.v[2 * i], y: s.v[2 * i + 1] })))
export const startOf = (d: string): P => pts(d)[0]
export const endOf = (d: string): P => pts(d).at(-1)!
/** 一開始往哪裡寫：直線看第一段的終點，曲線看 t = 0.15 的位置 */
function headOf(d: string): P {
  const s = segs(d)
  const a = { x: s[0].v[0], y: s[0].v[1] }
  const nx = s[1]
  if (nx.cmd === 'L') return { x: nx.v[0], y: nx.v[1] }
  const t = 0.15
  const u = 1 - t
  const c = (i: number, z: number) => u * u * u * z + 3 * u * u * t * nx.v[i] + 3 * u * t * t * nx.v[i + 2] + t * t * t * nx.v[i + 4]
  return { x: c(0, a.x), y: c(1, a.y) }
}
export function dirOf(d: string): Dir {
  const a = startOf(d)
  const b = headOf(d)
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy)
  const v = Math.abs(dy) > 0.15 * len ? (dy > 0 ? 'd' : 'u') : ''
  const h = Math.abs(dx) > 0.15 * len ? (dx > 0 ? 'r' : 'l') : ''
  return (v + h) as Dir
}
/** 整個字（所有筆、含曲線的控制點）的範圍切成三等分，點在哪一區 */
export function zoneOf(p: P, strokes: string[]): Zone {
  const all = strokes.flatMap(pts)
  const xs = all.map((q) => q.x)
  const ys = all.map((q) => q.y)
  const fx = (p.x - Math.min(...xs)) / (Math.max(...xs) - Math.min(...xs) || 1)
  const fy = (p.y - Math.min(...ys)) / (Math.max(...ys) - Math.min(...ys) || 1)
  const w = Math.max(...xs) === Math.min(...xs) ? 'C' : fx < 1 / 3 ? 'L' : fx > 2 / 3 ? 'R' : 'C'
  const h = fy < 1 / 3 ? 'T' : fy > 2 / 3 ? 'B' : 'M'
  return `${h}${w}` as Zone
}
const zones = (z: Zone | Zone[]) => (Array.isArray(z) ? z : [z])

/** 照標準檢查一個字：筆數、每一筆的起點區域、方向、（有寫的話）終點區域。不對就回傳說明，對就 null */
export function check(ch: string, strokes: string[], std: S[]) {
  const bad: string[] = []
  if (strokes.length !== std.length) bad.push(`筆數 ${strokes.length}，標準 ${std.length}`)
  std.forEach(([z, dir, end], i) => {
    const d = strokes[i]
    if (!d) return
    const sz = zoneOf(startOf(d), strokes)
    if (!zones(z).includes(sz)) bad.push(`第 ${i + 1} 筆起點在 ${sz}，標準 ${zones(z).join('/')}`)
    const dd = dirOf(d)
    if (dd !== dir) bad.push(`第 ${i + 1} 筆往 ${dd} 寫，標準 ${dir}`)
    if (end) {
      const ez = zoneOf(endOf(d), strokes)
      if (!zones(end).includes(ez)) bad.push(`第 ${i + 1} 筆終點在 ${ez}，標準 ${zones(end).join('/')}`)
    }
  })
  return bad.length ? `${ch}：${bad.join('；')}` : null
}

// ── 不用瀏覽器量路徑（PathTracker 的 samplePath 要 document.createElementNS）──────────
/** 路徑攤成很密的折線：曲線切 64 段 */
function polyline(d: string): P[] {
  const out: P[] = []
  let cur: P = { x: 0, y: 0 }
  for (const s of segs(d)) {
    if (s.cmd === 'M') {
      cur = { x: s.v[0], y: s.v[1] }
      out.push(cur)
      for (let i = 2; i < s.v.length; i += 2) out.push((cur = { x: s.v[i], y: s.v[i + 1] }))
    } else if (s.cmd === 'L') {
      for (let i = 0; i < s.v.length; i += 2) out.push((cur = { x: s.v[i], y: s.v[i + 1] }))
    } else {
      for (let i = 0; i < s.v.length; i += 6) {
        const [x1, y1, x2, y2, x, y] = s.v.slice(i, i + 6)
        const a = cur
        for (let k = 1; k <= 64; k++) {
          const t = k / 64
          const u = 1 - t
          out.push({
            x: u * u * u * a.x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x,
            y: u * u * u * a.y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y,
          })
        }
        cur = { x, y }
      }
    }
  }
  return out
}

/** 在 node 裡給 PathTracker 用的假 document：只做 SVG path 的 getTotalLength、getPointAtLength */
export function installSvgShim() {
  const g = globalThis as unknown as { document?: unknown }
  g.document = {
    createElementNS: () => {
      let line: P[] = []
      let acc: number[] = []
      return {
        setAttribute: (_: string, d: string) => {
          line = polyline(d)
          acc = [0]
          for (let i = 1; i < line.length; i++) acc.push(acc[i - 1] + Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y))
        },
        getTotalLength: () => acc.at(-1) ?? 0,
        getPointAtLength: (l: number) => {
          let i = 1
          while (i < acc.length - 1 && acc[i] < l) i++
          const seg = acc[i] - acc[i - 1] || 1
          const f = Math.max(0, Math.min(1, (l - acc[i - 1]) / seg))
          return { x: line[i - 1].x + (line[i].x - line[i - 1].x) * f, y: line[i - 1].y + (line[i].y - line[i - 1].y) * f }
        },
      }
    },
  }
}
