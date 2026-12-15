// 英文字母的一筆畫（T-183，家長 2026-12-15：App 有些字母是兩筆，學校教一筆，孩子會混淆）。
// 規則：不用提筆就寫得完的（可以沿著原路折回再往下寫）都是一筆；非提筆不可的（i、j 的點，t、f 的橫，A、E、F、H、T、X…）才多筆。
// 起筆在左上或上方。給家長對學校的表在主 repo docs/T-183-字母筆順.md，跟下面的 TABLE 一致。
// 這份測試檢查：
//   1. 52 個字母的筆數、每一筆的起點區域、方向、終點區域照 TABLE；
//   2. 一筆畫的字母，描字（PathTracker）沿著筆畫一筆描下去就描完；多筆的字母每一筆各描一次才描完（照舊）；
//   3. 寬容度不比以前嚴：習慣以前兩筆寫法的孩子，在轉角、折回的地方放手再接著描，或從以前第二筆的起點下筆，都接得上。
// 執行：npx tsx scripts/test-letter-strokes.ts（失敗就 exit 1）
import assert from 'node:assert/strict'
import { check, endOf, installSvgShim, pts, startOf, type P, type S } from './stroke-geom'
import { GLYPHS } from '../src/games/draw/glyphs'
import { LESSON_LETTERS, LOWER } from '../src/lessons/english/data'
import { PathTracker } from '../src/games/draw/track'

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
