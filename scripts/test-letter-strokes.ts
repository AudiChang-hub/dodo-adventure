// 英文字母的一筆畫（T-183，家長 2026-12-15：App 有些字母是兩筆，學校教一筆，孩子會混淆）。
// 規則：不用提筆就寫得完的（可以沿著原路折回再往下寫）都是一筆；非提筆不可的（i、j 的點，t、f 的橫，A、E、F、H、T、X…）才多筆。
// 起筆在左上或上方。給家長對學校的表在主 repo docs/T-183-字母筆順.md，跟下面的 TABLE 一致。
// 這份測試檢查：
//   1. 52 個字母的筆數、每一筆的起點區域、方向、終點區域照 TABLE；改成一筆的 27 個字母，一筆裡的每一段照 T-153 每一筆的起點、方向（PARTS）；
//   2. 一筆畫的字母，描字（PathTracker）沿著筆畫一筆描下去就描完；多筆的字母每一筆各描一次才描完（照舊）；
//   3. 寬容度不比以前嚴：習慣以前兩筆寫法的孩子，在轉角、折回的地方放手再接著描，或從以前第二筆的起點下筆，都接得上。
// 執行：npx tsx scripts/test-letter-strokes.ts（失敗就 exit 1）
import assert from 'node:assert/strict'
import { check, endOf, installSvgShim, pts, segs, startOf, zoneOf, type P, type S } from './stroke-geom'
import { GLYPHS } from '../src/games/draw/glyphs'
import { LESSON_LETTERS, LOWER } from '../src/lessons/english/data'
import { PathTracker } from '../src/games/draw/track'
import { PASS, liftOf } from '../src/lessons/english/trace-lift'

let n = 0
const ok = (name: string) => console.log(`ok ${++n} ${name}`)

/**
 * T-183 的筆順表。每一筆：[起點區域, 一開始往哪裡寫, 終點區域]（區域：上中下 T/M/B × 左中右 L/C/R，用整個字的範圍切三等分）。
 * ask：拿不準學校怎麼寫，表上標「待家長對照學校」，先照常見寫法做。
 */
const TABLE: Record<string, { std: S[]; ask?: true }> = {
  // ── 大寫 ──
  A: { std: [['TC', 'dl'], ['TC', 'dr'], ['ML', 'r']] },
  B: { std: [['TL', 'd', 'BL']] },
  C: { std: [['TR', 'ul']] },
  D: { std: [['TL', 'd', 'BL']] },
  E: { std: [['TL', 'd'], ['TL', 'r'], ['ML', 'r'], ['BL', 'r']] },
  F: { std: [['TL', 'd'], ['TL', 'r'], ['ML', 'r']] },
  G: { std: [['TR', 'ul', 'MC']], ask: true },
  H: { std: [['TL', 'd'], ['TR', 'd'], ['ML', 'r']] },
  I: { std: [['TC', 'd'], ['TL', 'r'], ['BL', 'r']], ask: true },
  J: { std: [['TR', 'd']] },
  K: { std: [['TL', 'd'], ['TR', 'dl', 'BR']], ask: true },
  L: { std: [['TL', 'd', 'BR']] },
  M: { std: [['TL', 'd', 'BR']] },
  N: { std: [['TL', 'd', 'TR']] },
  O: { std: [['TC', 'l']] },
  P: { std: [['TL', 'd', 'ML']] },
  Q: { std: [['TC', 'l'], [['MC', 'MR', 'BC', 'BR'], 'dr']] },
  R: { std: [['TL', 'd', 'BR']] },
  S: { std: [['TR', 'ul']] },
  // T 照家長習慣先橫後直（2026-11-16）
  T: { std: [['TL', 'r'], ['TC', 'd']] },
  U: { std: [['TL', 'd', 'TR']] },
  V: { std: [['TL', 'dr', 'TR']] },
  W: { std: [['TL', 'dr', 'TR']] },
  X: { std: [['TL', 'dr'], ['TR', 'dl']] },
  Y: { std: [['TL', 'dr'], ['TR', 'dl'], ['MC', 'd']], ask: true },
  Z: { std: [['TL', 'r', 'BR']] },
  // ── 小寫 ──
  a: { std: [['TR', 'ul', 'BR']] },
  b: { std: [['TL', 'd', 'BL']] },
  c: { std: [['TR', 'ul']] },
  d: { std: [[['TR', 'MR'], 'ul', 'BR']] },
  e: { std: [['ML', 'r']] },
  f: { std: [['TR', 'ul'], ['ML', 'r']] },
  g: { std: [['TR', 'ul', 'BL']] },
  h: { std: [['TL', 'd', 'BR']] },
  i: { std: [['MC', 'd'], ['TC', 'd']] },
  j: { std: [['TR', 'd'], ['TR', 'd']] },
  k: { std: [['TL', 'd'], ['MR', 'dl', 'BR']], ask: true },
  l: { std: [['TC', 'd']] },
  m: { std: [['TL', 'd', 'BR']] },
  n: { std: [['TL', 'd', 'BR']] },
  o: { std: [['TC', 'l']] },
  p: { std: [['TL', 'd', 'ML']] },
  q: { std: [['TR', 'ul', 'BR']] },
  r: { std: [['TL', 'd', 'TR']] },
  s: { std: [['TR', 'ul']] },
  t: { std: [['TC', 'd'], ['ML', 'r']] },
  u: { std: [['TL', 'd', 'BR']] },
  v: { std: [['TL', 'dr', 'TR']] },
  w: { std: [['TL', 'dr', 'TR']] },
  x: { std: [['TL', 'dr'], ['TR', 'dl']] },
  y: { std: [['TL', 'dr'], ['TR', 'dl']], ask: true },
  z: { std: [['TL', 'r', 'BR']] },
}
/** 一筆畫完的字母（給家長的表、下面的描字模擬用） */
const ONE = Object.keys(TABLE).filter((c) => TABLE[c].std.length === 1)
const strokesOf = (c: string) => (c === c.toUpperCase() ? GLYPHS[c] : LOWER[c])
const lined = (c: string) => {
  const x = LESSON_LETTERS.find((e) => e.L === c || e.l === c)!
  return c === x.L ? x.upperLined : x.lower
}

// ── 1. 筆數、起點、方向、終點照表 ─────────────────────────────────
{
  assert.equal(Object.keys(TABLE).length, 52)
  const bad = Object.entries(TABLE)
    .map(([c, { std }]) => check(c, strokesOf(c), std))
    .filter(Boolean)
  assert.deepEqual(bad, [], `筆順跟 T-183 的表不一樣：\n${bad.join('\n')}`)
}
ok('52 個字母：筆數、每一筆的起點、方向、終點照 T-183 的表')

{
  // 家長舉的例子都是一筆；非提筆不可的照舊多筆
  for (const c of 'bdhmnprBDPRMN') assert.equal(strokesOf(c).length, 1, `${c} 要一筆寫完`)
  for (const c of 'ijtfAEFHTX') assert.ok(strokesOf(c).length > 1, `${c} 要提筆，不是一筆`)
  // 起筆都在上面（左上、上方、右上）或中線上（小寫從中線起筆的 a、c、e…），不會從底下往上寫
  for (const c of Object.keys(TABLE)) {
    const s = startOf(strokesOf(c)[0])
    const ys = strokesOf(c).flatMap(pts).map((p) => p.y)
    const fy = (s.y - Math.min(...ys)) / (Math.max(...ys) - Math.min(...ys))
    assert.ok(fy < 0.6, `${c} 的第一筆從下面起筆（${s.x}, ${s.y}）`)
  }
}
ok('b d h m n p r B D P R M N 一筆；i j t f A E F H T X 多筆；起筆都在上面')

// ── 2. 描字模擬（PathTracker，英文課的描字板座標）─────────────────────
installSvgShim()
const LANE = 20
const TOL = LANE * 0.85
const track = (d: string) => new PathTracker(d, 2, TOL, { joints: true })
/** 沿著路徑每 3 單位一個點（手指的軌跡），wob：左右晃多少（手抖） */
function finger(d: string, from = 0, to = 1, wob = 0): P[] {
  const t = new PathTracker(d, 1, TOL)
  const s = t.samples
  const a = Math.round(from * (s.length - 1))
  const b = Math.round(to * (s.length - 1))
  const out: P[] = []
  for (let i = a; i <= b; i += 3) {
    const p = s[i]
    const q = s[Math.min(s.length - 1, i + 1)]
    const o = s[Math.max(0, i - 1)]
    const len = Math.hypot(q.x - o.x, q.y - o.y) || 1
    const side = wob * Math.sin(i / 4)
    out.push({ x: p.x + (-(q.y - o.y) / len) * side, y: p.y + ((q.x - o.x) / len) * side })
  }
  out.push(s[b])
  return out
}
/** 一次拖曳：下筆、沿著點移動；回傳下筆的結果 */
function drag(t: PathTracker, path: P[]) {
  const how = t.penDown(path[0])
  if (how) for (const p of path.slice(1)) t.feed(p)
  return how
}

{
  for (const c of ONE) {
    for (const wob of [0, 5]) {
      const d = lined(c)
      assert.equal(lined(c).length, 1)
      const t = track(d[0])
      assert.ok(drag(t, finger(d[0], 0, 1, wob)), `${c} 從綠點下筆要接得上`)
      assert.ok(t.done, `${c} 一筆描下去（手晃 ${wob}）要描完，停在 ${t.progress}/${t.samples.length - 1}`)
    }
    // 只描一半不算描完
    const d = lined(c)[0]
    const t = track(d)
    drag(t, finger(d, 0, 0.5))
    assert.ok(!t.done, `${c} 只描一半不能算描完`)
  }
}
ok(`一筆畫的 ${ONE.length} 個字母：一筆描下去就描完（手抖 5 單位也可以），只描一半不算`)

// ── 一筆裡的每一段，照 T-153 時每一筆的起點、方向 ─────────────────────────
// T-153 的舊測試檢查每一筆的起點和方向（M：左豎往下 → 斜下 → 斜上 → 右豎往下）。改成一筆以後，那幾筆變成一筆裡的「段」
// （用 findJoints 找到的轉角、折回切開；沿原路折回的那一段不算，從以前那一筆的起點算起），每一段照樣檢查起點、方向，不放寬。
// 下面是 T-153 的標準原封不動搬過來，只有這幾個是這次刻意改的：
//   B：以前第二筆裡本來就有「回到直線中間再往右」，現在切成兩段，第二筆的終點 BL 檢查在最後一段；
//   G：橫改成彎接著往左寫（以前提筆從中間往右），待家長對照學校；第二筆從 MC 往右改成 MR 往左，PM 2026-12-15 同意
//      （G 改成一筆畫，順序本來就會變，而且 G 已經標成待家長對照）；
//   R：斜腳從直線（28, 72）接著寫，不提筆（以前從 50, 72 另起一筆），起點在 ML；
//   k：斜線寫到直線旁邊再往右下（轉角在 36, 89，以前第三筆從斜線中間 44, 84 起筆），起點在 BL。
const PARTS: Record<string, S[]> = {
  B: [['TL', 'd'], ['TL', 'r'], ['ML', 'r', 'BL']],
  D: [['TL', 'd'], ['TL', 'r', 'BL']],
  G: [['TR', 'ul'], ['MR', 'l', 'MC']],
  K: [['TL', 'd'], ['TR', 'dl'], ['ML', 'dr']],
  L: [['TL', 'd'], ['BL', 'r']],
  M: [['TL', 'd'], ['TL', 'dr'], ['MC', 'ur'], ['TR', 'd']],
  N: [['TL', 'd'], ['TL', 'dr'], ['BR', 'u']],
  P: [['TL', 'd'], ['TL', 'r']],
  R: [['TL', 'd'], ['TL', 'r'], [['MC', 'ML'], 'dr']],
  V: [['TL', 'dr'], ['BC', 'ur']],
  W: [['TL', 'dr'], ['BL', 'ur'], [['TC', 'MC'], 'dr'], ['BR', 'ur']],
  Z: [['TL', 'r'], ['TR', 'dl'], ['BL', 'r']],
  a: [['TR', 'ul'], ['TR', 'd']],
  b: [['TL', 'd'], [['ML', 'BL'], 'ur']],
  d: [[['TR', 'MR'], 'ul'], ['TR', 'd']],
  g: [['TR', 'ul'], ['TR', 'd']],
  h: [['TL', 'd'], [['ML', 'BL'], 'ur']],
  k: [['TL', 'd'], ['MR', 'dl'], [['MC', 'BC', 'BL'], 'dr']],
  m: [['TL', 'd'], ['ML', 'ur'], ['MC', 'ur']],
  n: [['TL', 'd'], ['ML', 'ur']],
  p: [['TL', 'd'], [['TL', 'ML'], 'ur']],
  q: [['TR', 'ul'], ['TR', 'd']],
  r: [['TL', 'd'], ['ML', 'ur']],
  u: [['TL', 'd', 'TR'], ['TR', 'd']],
  v: [['TL', 'dr'], ['BC', 'ur']],
  w: [['TL', 'dr'], ['BL', 'ur'], [['TC', 'MC'], 'dr'], ['BR', 'ur']],
  z: [['TL', 'r'], ['TR', 'dl'], ['BL', 'r']],
}
/** 路徑上的頂點（不含曲線的控制點）：段的起點吸到最近的頂點（折回重疊的範圍會比頂點多一點點） */
function vertices(d: string): P[] {
  return segs(d).flatMap((s) => {
    const k = s.cmd === 'C' ? 6 : 2
    const out: P[] = s.cmd === 'M' ? [{ x: s.v[0], y: s.v[1] }] : []
    for (let i = s.cmd === 'M' ? 2 : k - 2; i < s.v.length; i += k) out.push({ x: s.v[i], y: s.v[i + 1] })
    return out
  })
}
function dirAB(a: P, b: P) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy)
  const v = Math.abs(dy) > 0.15 * len ? (dy > 0 ? 'd' : 'u') : ''
  const h = Math.abs(dx) > 0.15 * len ? (dx > 0 ? 'r' : 'l') : ''
  return v + h
}
/** 一筆切成段：轉角切開；折回的話，能從 to 接著描的（B 回到左上角）從 to 算起，其他（a 往上推再往下）從折回的點算起 */
function partsOf(d: string, strokes: string[]): { start: P; dir: string; zone: string; end: string }[] {
  const t = track(d)
  const s = t.samples
  const vs = vertices(d)
  const cuts: [number, number][] = []
  let cur = 0
  for (const j of t.joints) {
    cuts.push([cur, j.at])
    cur = j.kind === 'back' && j.skip?.includes('to') ? j.to! : j.at
  }
  cuts.push([cur, s.length - 1])
  return cuts.map(([a, b]) => {
    let start = s[a]
    let best = 10
    for (const v of vs) {
      const dd = Math.hypot(v.x - s[a].x, v.y - s[a].y)
      if (dd < best) [best, start] = [dd, v]
    }
    const head = s[Math.min(b, a + Math.max(2, Math.round((b - a) * 0.15)))]
    return { start, dir: dirAB(start, head), zone: zoneOf(start, strokes), end: zoneOf(s[b], strokes) }
  })
}
{
  assert.equal(Object.keys(PARTS).length, 27, '改成一筆（或少筆）的 27 個字母都要有段的標準')
  const bad: string[] = []
  for (const [c, std] of Object.entries(PARTS)) {
    const ss = strokesOf(c)
    const parts = ss.flatMap((d) => partsOf(d, ss))
    if (parts.length !== std.length) {
      bad.push(`${c}：${parts.length} 段，標準 ${std.length} 段`)
      continue
    }
    std.forEach(([z, dir, end], i) => {
      const p = parts[i]
      const zs = Array.isArray(z) ? z : [z]
      if (!zs.includes(p.zone as never)) bad.push(`${c} 第 ${i + 1} 段起點在 ${p.zone}（${p.start.x}, ${p.start.y}），標準 ${zs.join('/')}`)
      if (p.dir !== dir) bad.push(`${c} 第 ${i + 1} 段往 ${p.dir} 寫，標準 ${dir}`)
      if (end) {
        const es = Array.isArray(end) ? end : [end]
        if (!es.includes(p.end as never)) bad.push(`${c} 第 ${i + 1} 段終點在 ${p.end}，標準 ${es.join('/')}`)
      }
    })
  }
  assert.deepEqual(bad, [], `一筆裡的段跟 T-153 每一筆的起點、方向不一樣：\n${bad.join('\n')}`)

  // M 寫明白（T-153 家長回報的那個字）：左豎由上往下 → 沿原路回到左上角 → 斜下 → 斜上 → 右豎由上往下
  const [a, b, c, d] = partsOf(GLYPHS.M[0], GLYPHS.M)
  assert.ok(a.dir === 'd' && a.zone === 'TL', 'M 第 1 段：左豎由上往下')
  assert.ok(b.start.x === a.start.x && b.start.y === a.start.y, 'M 第 2 段：從左上角開始（沿原路回到左上角）')
  assert.ok(c.zone === 'MC' && c.dir === 'ur', 'M 第 3 段：從尖角往右上')
  assert.ok(d.dir === 'd' && d.end === 'BR', 'M 第 4 段：右豎由上往下')
}
ok('改成一筆的 27 個字母：一筆裡每一段的起點、方向照 T-153 每一筆的標準（M 左豎 → 斜下 → 斜上 → 右豎），只有 B G R k 照表刻意改')

{
  for (const c of Object.keys(TABLE).filter((x) => !ONE.includes(x))) {
    const ss = lined(c)
    const ts = ss.map(track)
    // 只描第一筆：這個字還沒描完（還有下一筆）
    drag(ts[0], finger(ss[0]))
    assert.ok(ts[0].done, `${c} 第一筆描完`)
    assert.ok(ts.slice(1).every((t) => !t.done), `${c} 只描第一筆，後面的筆不能算描完`)
    ss.slice(1).forEach((d, i) => drag(ts[i + 1], finger(d)))
    assert.ok(ts.every((t) => t.done), `${c} 每一筆各描一次就描完`)
  }
}
ok('多筆的字母：每一筆各描一次才描完（照舊）')

// ── 3. 寬容度不比以前嚴（以前分兩筆的地方，放手再接著描照樣接得上）────────────
const near = (a: P, b: P, r = 4) => Math.hypot(a.x - b.x, a.y - b.y) < r
{
  // B：直線描到底放手 → 這裡是折回的地方（不算沒描好）；從左上角（以前第二筆的起點）下筆接著描
  const d = lined('B')[0]
  const t = track(d)
  const s = t.samples
  const bottom = s.findIndex((p) => p.y > 109)
  drag(t, finger(d, 0, bottom / (s.length - 1)))
  assert.ok(t.atJoint, `B 描到直線底下放手，要算停在轉折的地方（進度 ${t.progress}）`)
  assert.equal(drag(t, [startOf(d), { x: startOf(d).x + 4, y: startOf(d).y }]), 'go', 'B 從左上角下筆要接得上')
  assert.ok(t.progress > bottom, 'B 從左上角接著描：跳過往回的那一段')
  for (const p of finger(d, t.progress / (s.length - 1))) t.feed(p)
  assert.ok(t.done, 'B 從左上角接著描完')

  // 也可以照一筆的寫法：從底下沿著原路往上
  const t2 = track(d)
  drag(t2, finger(d, 0, bottom / (s.length - 1)))
  drag(t2, finger(d, t2.progress / (s.length - 1)))
  assert.ok(t2.done, 'B 放手後從底下接著往上描完')
}
{
  // d：圓描完放手（以前第一筆的終點）→ 轉折的地方；從頂線（以前第二筆的起點）下筆往下描
  const d = lined('d')[0]
  const t = track(d)
  const s = t.samples
  const top = s.reduce((m, p, i) => (p.y < s[m].y ? i : m), 0)
  const curveEnd = s.findIndex((p, i) => i > 5 && p.x > 69.5)
  drag(t, finger(d, 0, curveEnd / (s.length - 1)))
  assert.ok(t.atJoint, `d 圓描完放手要算停在轉折的地方（進度 ${t.progress}，圓的終點 ${curveEnd}）`)
  assert.equal(drag(t, [s[top], { x: s[top].x, y: s[top].y + 3 }]), 'go', 'd 從頂線下筆要接得上')
  assert.ok(t.progress >= top - 2, 'd 從頂線接著描：跳過往上的那一段')
  for (const p of finger(d, t.progress / (s.length - 1))) t.feed(p)
  assert.ok(t.done, 'd 從頂線往下描完')
}
{
  // p：直線描到下緣放手，從中線（以前第二筆的起點 30,84）下筆接著描彎的
  const d = lined('p')[0]
  const t = track(d)
  const s = t.samples
  const bottom = s.findIndex((p) => p.y > 131)
  drag(t, finger(d, 0, bottom / (s.length - 1)))
  assert.ok(t.atJoint, 'p 描到下緣放手，要算停在轉折的地方')
  assert.equal(t.penDown({ x: 30, y: 84 }), 'go', 'p 從以前第二筆的起點下筆要接得上')
  for (const p of finger(d, t.progress / (s.length - 1))) t.feed(p)
  assert.ok(t.done, 'p 從中線接著描完')
  // q：直線往下沒有轉彎，描到頂端以後按直線中間不能跳過（少描一段）
  const dq = lined('q')[0]
  const tq = track(dq)
  const k = tq.joints[0]
  assert.equal(k.kind, 'back')
  assert.ok(!k.skip?.includes('to'), 'q 的直線不能跳')
  drag(tq, finger(dq, 0, k.at / (tq.samples.length - 1)))
  const was = tq.progress
  tq.penDown(tq.samples[k.to!])
  assert.ok(tq.progress <= was, `q 描到頂端以後按直線中間不能跳（${was} → ${tq.progress}）`)
}
{
  // M、V、Z、L：轉角放手 → 轉折的地方；在轉角下筆接著描
  for (const c of ['M', 'V', 'Z', 'L', 'W', 'N', 'v', 'w', 'z']) {
    const d = lined(c)[0]
    const t = track(d)
    const k = t.joints[0]
    assert.ok(k, `${c} 要找得到轉角`)
    drag(t, finger(d, 0, k.at / (t.samples.length - 1)))
    assert.ok(t.atJoint, `${c} 描到第一個轉角放手要算停在轉折的地方（進度 ${t.progress}，轉角 ${k.at}）`)
    assert.ok(drag(t, finger(d, t.progress / (t.samples.length - 1))), `${c} 在轉角下筆要接得上`)
    assert.ok(t.done, `${c} 從轉角接著描完`)
  }
}
{
  // 描到一段的三分之一以上放手：這一段算描到了（partRatio），跟以前每一筆描到三分之一就補滿一樣
  const d = lined('M')[0]
  const t = track(d)
  const k = t.joints[0]
  drag(t, finger(d, 0, (k.at * 0.6) / (t.samples.length - 1)))
  assert.ok(!t.atJoint)
  assert.ok(t.partRatio >= 1 / 3 && t.partRatio < 1, `M 左邊直線描到六成：這一段的進度 ${t.partRatio}`)
  assert.equal(t.part.to, k.at, 'M 這一段到折回的地方（左下角）為止')
}
{
  // 半路從別的地方下筆不會亂跳：B 還在描直線的一半，按左上角不會跳到後面
  const d = lined('B')[0]
  const t = track(d)
  drag(t, finger(d, 0, 0.1))
  const before = t.progress
  drag(t, [startOf(d), { x: startOf(d).x, y: startOf(d).y + 3 }])
  assert.ok(t.progress <= before + 3, `B 直線還沒描到底，按左上角不能跳過（${before} → ${t.progress}）`)
  // 沒有開轉折（數學課寫數字）：跟以前一樣，不會跳
  const t0 = new PathTracker(d, 2, TOL)
  const bottom = t0.samples.findIndex((p) => p.y > 109)
  drag(t0, finger(d, 0, bottom / (t0.samples.length - 1)))
  const was = t0.progress
  drag(t0, [startOf(d), { x: startOf(d).x + 4, y: startOf(d).y }])
  assert.ok(t0.progress <= was, '沒有開轉折的不會跳')
  assert.equal(t0.joints.length, 0)
}
ok('寬容度不比以前嚴：轉角、折回的地方放手接得上；從以前第二筆的起點下筆也接得上；描到一段的三分之一算那一段描到')

// ── 4. 描到三分之一放手就補（T-139）：一筆畫的字照每一段算，不比以前寬（T-183 驗收修正）──────────
// 以前 M 分四筆，每一筆都要描到三分之一放手才補滿那一筆；改成一筆以後，整個 M 描到三分之一放手就補完整個字，寬太多。
// 放手的判定是 trace-lift.ts 的 liftOf，Trace.tsx 的 onUp 就是照它補（fill）、停在轉折（joint）；
// 這裡模擬放手：照 liftOf 補到那裡（Trace.tsx 的 fillRest 補完也是把進度設到 to）。
function lift(t: PathTracker) {
  const r = liftOf(t)
  if (r?.kind !== 'fill') return null
  t.progress = r.to
  return r.to
}
/** 改成一筆（或少筆）的字母裡，有轉角、折回的那幾筆 */
const JOINED = Object.keys(PARTS).flatMap((c) => lined(c).map((d) => ({ c, d })).filter(({ d }) => track(d).joints.length > 0))
{
  assert.ok(JOINED.length >= 27, `有轉角、折回的筆至少 27 筆（${JOINED.length}）`)
  const bad: string[] = []
  for (const { c, d } of JOINED) {
    const t = track(d)
    drag(t, finger(d, 0, 0.36))
    assert.ok(t.ratio >= PASS, `${c} 要描到整筆的三分之一以上（${t.ratio}）`)
    lift(t)
    if (t.done) bad.push(c)
  }
  assert.deepEqual(bad, [], `整筆只描三分之一就放手，不能補完整個字：${bad.join(' ')}`)

  // M 寫明白：整個 M 描三分之一放手，只補到這一段的結尾，後面的斜下、斜上、右豎都還沒描
  const d = lined('M')[0]
  const t = track(d)
  drag(t, finger(d, 0, 0.36))
  lift(t)
  assert.ok(!t.done, 'M 整個字描三分之一放手不能算描完')
  assert.ok(t.progress < t.joints[1].at, `M 整個字描三分之一放手，不能補過斜下的那一段（補到 ${t.progress}）`)
}
ok('一筆畫的字母：整個字只描三分之一就放手，不能判定完成（以前每一筆都要描到三分之一）')

{
  // 每一段各描三分之一（多一點點）就放手：補到這一段的結尾，接著描下一段，最後描完
  for (const { c, d } of JOINED) {
    const t = track(d)
    const n = t.samples.length - 1
    let lifts = 0
    while (!t.done) {
      const { from, to } = t.part
      const goal = from + Math.ceil((to - from) * 0.36)
      assert.ok(drag(t, finger(d, t.progress / n, goal / n)), `${c} 從綠點（${t.progress}）接著描要接得上`)
      assert.ok(t.progress >= from + (to - from) * PASS, `${c} 這一段（${from}～${to}）要描到三分之一，停在 ${t.progress}`)
      const at = lift(t)
      assert.ok(at !== null, `${c} 這一段（${from}～${to}）描到三分之一放手要補`)
      assert.ok(at === to, `${c} 只補到這一段的結尾 ${to}（補到 ${at}）`)
      assert.ok(++lifts <= 12, `${c} 放手太多次`)
    }
    assert.ok(lifts >= 2, `${c} 有轉角、折回的字要分段補（放手 ${lifts} 次）`)
  }
}
ok('一筆畫的字母：每一段各描三分之一放手，一段一段補，可以描完')

{
  // 補到哪裡照以前分筆的地方（不比以前嚴、也不比以前寬）：
  // e 以前就是一筆（橫接著繞圈的轉角不是以前的接縫）：描三分之一放手照舊補完
  const de = lined('e')[0]
  const te = track(de)
  drag(te, finger(de, 0, 0.36))
  lift(te)
  assert.ok(te.done, 'e 描三分之一放手照舊補完')
  // B：以前第二筆（左上角 → 上面的彎 → 回到直線中間 → 下面的彎）描到三分之一放手就補完；中間回到直線的折回不分段
  const dB = lined('B')[0]
  const tB = track(dB)
  const back = tB.joints[0]
  drag(tB, finger(dB, 0, back.at / (tB.samples.length - 1)))
  assert.equal(tB.penDown(tB.samples[back.to!]), 'go', 'B 從左上角下筆接得上')
  const nB = tB.samples.length - 1
  for (const p of finger(dB, back.to! / nB, (back.to! + Math.ceil((nB - back.to!) * 0.36)) / nB)) tB.feed(p)
  lift(tB)
  assert.ok(tB.done, 'B 以前第二筆描三分之一放手要補完')
  // a、d：圓（以前第一筆）描到三分之一放手，補到圓的結尾；直線（以前第二筆）從頂端下筆
  for (const c of ['a', 'd']) {
    const d = lined(c)[0]
    const t = track(d)
    const k = t.joints[0]
    const n = t.samples.length - 1
    drag(t, finger(d, 0, Math.ceil(k.from! * 0.36) / n))
    assert.equal(lift(t), k.from, `${c} 圓描三分之一放手，補到圓的結尾`)
    assert.equal(drag(t, [t.samples[k.at], t.samples[k.at + 3]]), 'go', `${c} 從頂端下筆接得上`)
  }
  // u：以前第一筆是往下、繞過來、往上推回中線（到折回的點為止）；只描到繞過來那一段的三分之一不夠
  const du = lined('u')[0]
  const tu = track(du)
  const ku = tu.joints[0]
  const nu = tu.samples.length - 1
  drag(tu, finger(du, 0, Math.ceil(ku.from! * 0.36) / nu))
  assert.equal(lift(tu), null, 'u 只描到以前第一筆的四分之一，放手不補')
  const tu2 = track(du)
  drag(tu2, finger(du, 0, Math.ceil(ku.at * 0.36) / nu))
  assert.equal(lift(tu2), ku.at, 'u 描到以前第一筆的三分之一放手，補到中線')
}
ok('補到哪裡照以前分筆的地方：e 照舊一筆、B 中間不分段、a d 圓是一段、u 往上推回中線是第一筆')

{
  // 一筆畫的字：結尾不能停在起點旁邊（終點星星看得到），也不能超出描字板
  for (const c of ONE) {
    const d = lined(c)[0]
    for (const p of pts(d)) assert.ok(p.x >= 0 && p.x <= 100 && p.y >= 0 && p.y <= 140, `${c} 超出描字板`)
    if (!'COSos'.includes(c) && c !== 'e') assert.ok(!near(startOf(d), endOf(d), 12), `${c} 的終點跟起點太近`)
  }
}
ok('一筆畫的字母都在描字板裡')

console.log(`待家長對照學校：${Object.keys(TABLE).filter((c) => TABLE[c].ask).join(' ')}`)
console.log('ALL PASS')
