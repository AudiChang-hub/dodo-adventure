export interface P2 {
  x: number
  y: number
}

/** 沿著 SVG 路徑每隔 step 取一個點 */
export function samplePath(d: string, step: number): P2[] {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  el.setAttribute('d', d)
  const len = el.getTotalLength()
  const n = Math.max(2, Math.ceil(len / step))
  return Array.from({ length: n + 1 }, (_, i) => {
    const p = el.getPointAtLength((len * i) / n)
    return { x: p.x, y: p.y }
  })
}

const dist = (a: P2, b: P2) => Math.hypot(a.x - b.x, a.y - b.y)

/**
 * 描字起點的吸附範圍（AI #3）：3 歲手指點下去平均偏 4.5 mm（Vatavu 2015），偶爾偏很多；
 * AI 小男生測試裡偏過約 23 mm（數學描 1，點了完全沒反應，以為壞了）。一筆還沒開始時，起點 25 mm 內按下去就吸到起點。
 * 「接著描」本來的範圍（near）在英文課約 16 mm，吸附只補它外面那一圈，不會讓亂點變成描字。
 */
export const SNAP_MM = 25
/** TCL NXTPAPER 11 Plus 橫向：1280 css px 約 24.6 cm（換算吸附範圍用） */
export const PX_PER_MM = 5.2

/**
 * 描太久就帶著描完（T-95）：輪到孩子描之後這麼久還沒描完，筆把剩下的描完、照樣慶祝，往下一段走。
 * 準則 FB-2、NAV-5「孩子掙扎一段時間之後，可以直接帶他往下走」，EN-6、MA-9「描著玩、描不好沒關係」；
 * 全球幼教指引 HOW-9 一個活動 3～5 分鐘。45 秒是設計值：盲測裡描 1 個字母 1 分半就說「好久喔」離開。
 * 帶著描完的那一次記成沒有自己描好（hintUsed），不影響明天上什麼。
 */
export const HELP_MS = 45_000

/**
 * 描到大部分就放手，算這一筆描完（T-101，第三次盲測：描 S 描到下面那個彎就以為描完了，S 往左彎回去的尾巴沒描，
 * 畫面一直停在 Your turn!，他說「蛇蛇不會動，不好玩」）。放手時進度到這一筆的 75% 以上：筆把剩下的一小段很快補滿，
 * 照常出現完成效果、往下走。準則 DRAW-2（寬容）、EN-6、MA-9（描著玩、描不好沒關係）。75% 是設計值：
 * 盲測停在約 80%；AI 小男生「拖到一半放手」是 40～80%，到一半的還是要接著描（綠點在斷掉的地方）。
 * T-106 改成 60%（第六次盲測描小 s：描過上面的彎、斜下來，停在右下的彎放手，是 66%，只剩往左彎回去的尾巴；
 * 他說「不知道對不對」就離開了）。描過一大半就帶著描完；一半以下的還是要接著描（剩下那一段有 RestGuide 的引導）。
 */
export const LIFT_FINISH = 0.6

/**
 * 一筆裡面的轉折（T-183，字母改成一筆畫：B 直線寫到底、沿原路回到左上角再寫右邊）：
 * - corner：轉角（V 的尖、L 的直角），at 是轉角那一點；
 * - back：沿著原路折回（B 的直線往下再往上、d 的圓接著往上再往下），at 是折回的那一點，
 *   from～to 是前後重疊的範圍（from 是重疊開始的地方，to 是重疊結束、開始往新的地方寫的地方）。
 * 以前這些地方是兩筆的接縫：孩子在這裡放手、或從以前第二筆的起點下筆，都要接得上（寬容度不比以前嚴）。
 */
export interface Joint {
  kind: 'corner' | 'back'
  at: number
  from?: number
  to?: number
  /**
   * 折回的那一段可以跳過（以前分兩筆，孩子習慣提筆換到第二筆的起點）：
   * 'to'：描到折回的點以後，從 to 下筆（B、D、P、R、M、N 回到左上角；p 回到中線）；
   * 'at'：描到 from 以後，從折回的點下筆（a、d、g、q 圓描完，從直線的頂端往下寫）。
   * 只有折回前後換方向的才可以跳：q 的直線往下沒有轉彎，跳到 to 等於少描一段，不行。
   */
  skip?: ('to' | 'at')[]
}
/** 轉多少度算轉角（前後各 2 個取樣點量方向）：彎的地方（半徑 10 以上）每 4 單位只轉十幾度 */
const CORNER_DEG = 60
/** 折回：前後對稱的點距離在這以內算重疊；重疊 10 單位以上才算折回（V、W 的尖角很窄，但不是沿原路回去） */
const BACK_TOL = 3
const BACK_MIN = 10
/** 折回的線跟前後接著的路差這麼多度，才算換方向（可以跳過折回的那一段） */
const SKIP_DEG = 20
/** a→b、c→d 兩個方向差幾度 */
function bend(a: P2, b: P2, c: P2, d: P2) {
  const ux = b.x - a.x
  const uy = b.y - a.y
  const vx = d.x - c.x
  const vy = d.y - c.y
  const l = Math.hypot(ux, uy) * Math.hypot(vx, vy)
  return l < 1e-9 ? 0 : (Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / l))) * 180) / Math.PI
}

/** 第 i 個取樣點轉了幾度（前後各 2 個取樣點量方向） */
function turnAt(s: P2[], i: number) {
  const n = s.length - 1
  if (i < 2 || i > n - 2) return 0
  const ax = s[i].x - s[i - 2].x
  const ay = s[i].y - s[i - 2].y
  const bx = s[i + 2].x - s[i].x
  const by = s[i + 2].y - s[i].y
  const la = Math.hypot(ax, ay)
  const lb = Math.hypot(bx, by)
  if (la < 1e-6 || lb < 1e-6) return 180
  return (Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb)))) * 180) / Math.PI
}

/** 從取樣點找出一筆裡面的轉角、折回（取樣點要等距，samplePath） */
export function findJoints(s: P2[]): Joint[] {
  const n = s.length - 1
  if (n < 6) return []
  const step = Math.hypot(s[1].x - s[0].x, s[1].y - s[0].y) || 1
  const turn = (i: number) => turnAt(s, i)
  /** 以 c 為中心前後對稱重疊幾個點 */
  const mirror = (c: number) => {
    let k = 0
    while (c - k - 1 >= 0 && c + k + 1 <= n && dist(s[c - k - 1], s[c + k + 1]) <= BACK_TOL) k++
    return k
  }
  const out: Joint[] = []
  let i = 2
  while (i <= n - 2) {
    if (turn(i) <= CORNER_DEG) {
      i++
      continue
    }
    // 連在一起的那幾個點是同一個轉折：折回取前後重疊最多的那一點，轉角取轉最多的那一點
    let j = i
    let best = i
    let bestK = -1
    while (j <= n - 2 && turn(j) > CORNER_DEG) {
      const k = mirror(j)
      if (k > bestK || (k === bestK && turn(j) > turn(best))) {
        best = j
        bestK = k
      }
      j++
    }
    if (bestK * step >= BACK_MIN) {
      const from = best - bestK
      const to = best + bestK
      const skip: ('to' | 'at')[] = []
      // to 之後往新的方向寫（跟折回的線不一樣）、而且不是最後一段：可以從 to 接著描
      if (to < n - 2 && bend(s[to], s[to + 2], s[best], s[best + 2]) > SKIP_DEG) skip.push('to')
      // from 之前是從別的方向過來的（d 的圓接上直線）、而且不是這一筆的開頭：可以從折回的點接著描
      if (from > 2 && bend(s[from - 2], s[from], s[best - 2], s[best]) > SKIP_DEG) skip.push('at')
      out.push({ kind: 'back', at: best, from, to, skip })
    }
    else if (!out.some((o) => Math.abs(o.at - best) <= 3 || (o.to !== undefined && Math.abs(o.to - best) <= 3))) out.push({ kind: 'corner', at: best })
    i = j
  }
  return out
}

/**
 * 描到三分之一放手補到哪裡（T-183 驗收修正）：以前分筆的地方。一筆畫的字照這些地方切段，每一段跟以前的一筆一樣，
 * 描到這一段的三分之一放手才補到這一段的結尾；整個字描三分之一放手不能補完（以前 M 四筆，每一筆都要描到三分之一）。
 * - 轉角（M、V、W、Z、L、K、k、G）：以前在這裡提筆另起一筆。轉角後面接的是彎（e 的橫接著繞圈）不算：e 以前就是一筆；
 * - 折回的點（B 直線寫到底、u 推回中線）：以前第一筆在這裡結束；
 * - to（可以從 to 接著描的，B、M、b、h…回到左上角或中線）：以前第二筆從這裡開始，沿原路往回的那一段自己一段；
 * - from（圓接上直線有一個折角的，a、d、g、q）：以前第一筆（圓）在這裡結束，往上推的那一段自己一段；
 *   u 繞過來順順地往上推，沒有折角：往上推回中線也是以前的第一筆，不切；
 * - 折回到前面寫過的線上（B 的中間回到直線）：以前就在同一筆裡面，不切。
 */
function fillStops(s: P2[], joints: Joint[]): number[] {
  const n = s.length - 1
  const out: number[] = []
  for (const j of joints) {
    if (j.kind === 'corner') {
      // 轉角後面是直的（線）才算以前的接縫；前後 2 個取樣點還在轉角裡，從第 4 個開始量
      const after = Array.from({ length: 4 }, (_, k) => turnAt(s, Math.min(n, j.at + 4 + k)))
      if (Math.max(...after) < 5) out.push(j.at)
      continue
    }
    if (s.slice(0, Math.max(0, j.from! - 3)).some((p) => dist(p, s[j.at]) <= BACK_TOL)) continue
    out.push(j.at)
    if (j.skip?.includes('to')) out.push(j.to!)
    let kink = 0
    // 量到折回的點前 2 個取樣點為止（再過去就量到折回本身）
    for (let i = j.from!; i < j.at - 2; i++) kink = Math.max(kink, turnAt(s, i))
    if (kink > SKIP_DEG) out.push(j.from!)
  }
  return out
}

/**
 * 描線進度：筆只能「往前推」進度，而且要在路徑附近才算。
 * 同時記錄每個筆點離路徑多遠，作為運筆穩定度的指標。
 * joints（英文課描字母，T-183）：認得一筆裡面的轉角、折回（findJoints），在那裡放手、從以前第二筆的起點下筆都接得上；
 * 沒開（數學課寫數字、其他描字）跟以前完全一樣。
 */
export class PathTracker {
  samples: P2[]
  progress = 0
  /** 這一筆裡面的轉角、折回（joints 沒開就是空的） */
  joints: Joint[] = []
  /** 分段的地方（轉角、折回的頭尾，不含頭尾兩端），由小到大 */
  private cuts: number[] = []
  /** 描到三分之一放手補到的地方（以前分筆的地方，fillStops），由小到大 */
  private stops: number[] = []
  private devSum = 0
  private devN = 0
  private off = 0
  /** 吸附到起點時，手指和起點差多少：之後這一筆的每一點都平移這麼多再比對（孩子照著自己按下去的地方畫，線一樣會前進） */
  private shift: P2 = { x: 0, y: 0 }
  /** 最近一點離路徑多遠（偏掉的提醒用） */
  lastDev = 0
  /** 這一筆上一個筆點（平移後）：手指移得快、兩個點跳很遠時，中間補點再比對（T-95：快速一劃推不動進度） */
  private last: P2 | null = null
  constructor(d: string, private step: number, private tol: number, opts: { joints?: boolean } = {}) {
    this.samples = samplePath(d, step)
    if (opts.joints) {
      this.joints = findJoints(this.samples)
      const n = this.samples.length - 1
      const cuts = this.joints.flatMap((j) => (j.kind === 'back' ? [j.from!, j.at, j.to!] : [j.at])).filter((c) => c > 2 && c < n - 2)
      this.cuts = [...new Set(cuts)].sort((a, b) => a - b)
      const stops = fillStops(this.samples, this.joints).filter((c) => c > 2 && c < n - 2)
      this.stops = [...new Set(stops)].sort((a, b) => a - b)
    }
  }

  get done() {
    return this.progress >= this.samples.length - 2
  }

  get ratio() {
    return this.progress / (this.samples.length - 1)
  }

  /**
   * 停在轉折的地方（T-183）：以前這裡是一筆的結尾，在這裡放手不算「沒描好」，綠點留在這裡等他接著描。
   * 範圍往後多留幾個點：折回、尖角附近兩邊的路很近，進度可能先跳過轉折一點點
   */
  get atJoint(): boolean {
    return this.cuts.some((c) => this.progress >= c - 3 && this.progress <= c + 8)
  }

  /** 現在描的這一段（以前分筆的地方之間，fillStops；沒有就是整筆） */
  get part(): { from: number; to: number } {
    const n = this.samples.length - 1
    let from = 0
    for (const c of this.stops) {
      if (c > this.progress) return { from, to: c }
      from = c
    }
    return { from, to: n }
  }

  /** 這一段描了多少（以前每一筆描到三分之一放手就補滿，T-139；一筆畫的字照每一段算，跟以前一樣） */
  get partRatio(): number {
    const { from, to } = this.part
    return to > from ? (this.progress - from) / (to - from) : 1
  }

  /**
   * 放手時補到哪裡（null：不補）：這一段描到 pass（英文課 1/3，T-139）以上，補到這一段的結尾（T-183 驗收修正）。
   * 一筆畫的字只補到下一個以前分筆的地方，綠點停在那裡等他接著描；還沒描到的段不會一次補完。
   * 沒有分段的（以前就是一筆、或沒開 joints）這一段就是整筆，跟以前「整筆描到三分之一就補滿」一樣。
   */
  liftTo(pass: number): number | null {
    if (this.progress <= 0 || this.done) return null
    return this.partRatio >= pass ? this.part.to : null
  }

  /**
   * 從以前第二筆的起點下筆（T-183）：B 直線描到底、放手，從左上角下筆 → 跳過沿原路往上的那一段；
   * d 圓描完放手，從頂線下筆 → 跳過往上的那一段。要先描到折回的地方才可以跳（半路按別的地方不會亂跳）。
   */
  private skipTo(p: P2): number | null {
    for (const j of this.joints) {
      if (j.kind !== 'back') continue
      const near = (i: number) => i > this.progress && dist(p, this.samples[i]) < this.tol * 1.2
      if (j.skip?.includes('to') && this.progress >= j.at - 3 && this.progress < j.to! && near(j.to!)) return j.to!
      if (j.skip?.includes('at') && this.progress >= j.from! - 3 && this.progress < j.at && near(j.at)) return j.at
    }
    return null
  }

  /** 下筆時，必須落在目前進度附近才開始 */
  near(p: P2): boolean {
    const lo = Math.max(0, this.progress - 4)
    const hi = Math.min(this.samples.length - 1, this.progress + 6)
    for (let i = lo; i <= hi; i++) if (dist(p, this.samples[i]) < this.tol * 1.2) return true
    return false
  }

  /** 按在目前進度附近的跑道上（半條跑道以內，跟 feedOne 算「偏離」的界線一樣） */
  private onLane(p: P2): boolean {
    const lo = Math.max(0, this.progress - 4)
    const hi = Math.min(this.samples.length - 1, this.progress + 6)
    for (let i = lo; i <= hi; i++) if (dist(p, this.samples[i]) <= this.tol * 0.6) return true
    return false
  }

  /**
   * 描字的下筆（描字遊戲、英文課描字母、數學課寫數字共用）：
   * - 在目前進度附近 → 'go'：接著描；
   * - 描到一半抬筆，又從起點下筆 → 'again'：進度不歸零（準則 DRAW-2：放開再畫不會重來），沿著描好的部分走回接續點就接著往前；
   * - 描到一半抬筆，在接續點附近（snap 範圍內）下筆 → 'snap'：吸到接續點；
   * - 一筆還沒開始、按在起點附近（snap 範圍內，見 SNAP_MM）→ 'snap'：吸到起點，這一筆的點都平移到起點那邊再比對；
   *   只要不是按在跑道上，就先吸附、不當成接著描（字小的時候 near() 的範圍會蓋到跑道外面）；
   * - 其他地方 → null：這一下不推進度（線照樣畫得出來，放開後淡掉）。
   * snap 是 0（預設）就沒有吸附，跟以前一樣。
   * 以前只有接著描才算，孩子從綠點重新來過一直描不動，會以為壞掉（L-MA 三歲測試）。
   */
  penDown(p: P2, snap = 0): 'go' | 'again' | 'snap' | null {
    this.shift = { x: 0, y: 0 }
    this.lastDev = 0
    this.last = p
    // 一筆還沒開始、按下去的地方不在跑道上，但在起點的吸附範圍裡：先吸到起點（整筆平移），不要當成直接描。
    // 第五次盲測描小 s：手指落在綠點正下方 15 mm，小 s 很小，這個距離還在 near() 的範圍裡，被當成直接描、沒有平移，
    // 他照著樣子畫，每一點都偏在跑道外面，跑道一點都沒填，說「畫不好」就離開了
    if (snap > 0 && this.progress === 0 && !this.onLane(p) && dist(p, this.samples[0]) < snap) {
      this.shift = { x: this.samples[0].x - p.x, y: this.samples[0].y - p.y }
      this.last = this.samples[0]
      return 'snap'
    }
    if (this.near(p)) return 'go'
    const skip = this.skipTo(p)
    if (skip !== null) {
      this.progress = skip
      this.last = this.samples[skip]
      return 'go'
    }
    if (this.progress > 0 && dist(p, this.samples[0]) < this.tol * 1.2) return 'again'
    // 描到一半：接續點附近按下去就吸到接續點（T-95，盲測：孩子不知道斷在哪裡，每次從頭畫）
    const tip = this.samples[this.progress]
    if (snap > 0 && this.progress > 0 && dist(p, tip) < snap) {
      this.shift = { x: tip.x - p.x, y: tip.y - p.y }
      this.last = tip
      return 'snap'
    }
    // 一筆還沒開始：起點附近（snap，跟路徑同一個座標系）按下去就吸到起點（AI #3）
    if (snap > 0 && this.progress === 0 && dist(p, this.samples[0]) < snap) {
      this.shift = { x: this.samples[0].x - p.x, y: this.samples[0].y - p.y }
      this.last = this.samples[0]
      return 'snap'
    }
    return null
  }

  feed(raw: P2): boolean {
    const p = { x: raw.x + this.shift.x, y: raw.y + this.shift.y }
    const from = this.last ?? p
    this.last = p
    // 兩點之間補點：每段不超過一個取樣間距
    const n = Math.max(1, Math.ceil(dist(from, p) / this.step))
    let moved = false
    for (let i = 1; i <= n; i++) moved = this.feedOne({ x: from.x + ((p.x - from.x) * i) / n, y: from.y + ((p.y - from.y) * i) / n }, i === n) || moved
    return moved
  }

  /** 一個筆點：只能往前推進度；離路徑多遠也算描好的那一段（沿著描好的部分走回來不算偏離） */
  private feedOne(p: P2, count: boolean): boolean {
    const lo = Math.max(0, this.progress - 6)
    const hi = Math.min(this.samples.length - 1, this.progress + 14)
    let best = -1
    let bestD = Infinity
    for (let i = lo; i <= hi; i++) {
      const d = dist(p, this.samples[i])
      if (d < bestD) {
        bestD = d
        best = i
      }
    }
    let dev = bestD
    for (let i = 0; i < lo; i++) dev = Math.min(dev, dist(p, this.samples[i]))
    if (count) {
      this.devSum += dev
      this.devN++
      this.lastDev = dev
      if (dev > this.tol * 0.6) this.off++
    }
    if (bestD < this.tol && best > this.progress) {
      this.progress = best
      return true
    }
    return false
  }

  metrics() {
    return {
      meanDev: this.devN ? Math.round((this.devSum / this.devN) * 10) / 10 : 0,
      offRatio: this.devN ? Math.round((this.off / this.devN) * 100) / 100 : 0,
      points: this.devN,
    }
  }
}
