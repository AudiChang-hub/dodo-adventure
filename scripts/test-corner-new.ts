// 遊戲角的新遊戲和輪替（T-205，家長 2026-12-22）的單元測試。
// 執行：npx tsx scripts/test-corner-new.ts（npm run verify 的「單元：畫路開車、消防車、遊戲角輪替」）
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import '../src/content/lines'
import { hasLine, line } from '../src/content/lines'
import { EMOJI } from '../src/art/emoji.generated'
import * as D from '../src/games/drive/plan'
import { DRIVE_LINE_KEYS } from '../src/games/drive/lines'
import * as F from '../src/games/fire/plan'
import { FIRE_LINE_KEYS } from '../src/games/fire/lines'
import { CORNER_GAMES, CORNER_KNOWN, CORNER_POOL, ROTA_DAYS, newCornerGame, nextCorner, nextSwapDay, normalizeRota, type CornerRota } from '../src/games/logic/pick-grid'
import { LOGIC_GAME_NAME, LOGIC_SKILLS } from '../src/games/logic/report'

let n = 0
const ok = (name: string, fn: () => void) => {
  fn()
  console.log(`ok ${++n} - ${name}`)
}
const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0
  return seed / 4294967296
}

// ── 畫路開車 ──
ok('路：隨便亂畫 300 條都從車子出發、接到車庫、平滑又不出板子', () => {
  for (let s = 1; s <= 300; s++) {
    const r = rng(s)
    let road: ReturnType<typeof D.addPoint> = []
    for (let i = 0; i < 5 + Math.floor(r() * 60); i++) road = D.addPoint(road, { x: r() * 1500 - 200, y: r() * 900 - 150 })
    const ps = D.smooth(D.finishRoad(road))
    assert.deepEqual(ps[0], D.START)
    assert.ok(Math.hypot(ps[ps.length - 1].x - D.GARAGE.x, ps[ps.length - 1].y - D.GARAGE.y) < 1)
    for (let i = 1; i < ps.length; i++) assert.ok(Math.hypot(ps[i].x - ps[i - 1].x, ps[i].y - ps[i - 1].y) < 9, '一點接一點，不會跳')
    for (const p of ps) assert.ok(p.x >= 40 && p.x <= 1080 && p.y >= 50 && p.y <= 560)
  }
})
ok('路：一直亂畫 5000 筆也有上限（不會越來越卡），還是從車子接到車庫', () => {
  const r = rng(77)
  let road: ReturnType<typeof D.addPoint> = []
  let most = 0
  for (let i = 0; i < 5000; i++) {
    road = D.addPoint(road, { x: r() * 1100, y: r() * 600 })
    most = Math.max(most, road.length)
  }
  assert.ok(D.roadLength(road) < D.MAX_ROAD + 2600, `${D.roadLength(road)}`)
  assert.ok(most < 400, `${most} 點`)
  const ps = D.smooth(D.finishRoad(road))
  assert.deepEqual(ps[0], D.START)
  assert.ok(Math.hypot(ps[ps.length - 1].x - D.GARAGE.x, ps[ps.length - 1].y - D.GARAGE.y) < 1)
})
ok('路：什麼都沒畫、只點一下也開得到車庫', () => {
  assert.ok(D.smooth(D.finishRoad([])).length > 50)
  assert.ok(D.smooth(D.finishRoad(D.addPoint([], D.STONES[0]))).length > 50)
})
ok('點小石頭：三顆由左到右點完，路夠長可以出發', () => {
  let road = D.addPoint([], D.STONES[0])
  assert.ok(D.roadLength(road) >= D.MIN_ROAD, '點一顆就能出發')
  for (const s of D.STONES.slice(1)) road = D.addPoint(road, s)
  assert.ok(!D.atGarage(road))
  assert.ok(D.atGarage(D.addPoint(road, D.GARAGE)))
})
ok('車子：不會上下顛倒（傾斜最多 40 度），往左開會翻過來；開的時間 5～14 秒', () => {
  const ps = D.smooth([D.START, { x: 800, y: 470 }, { x: 800, y: 200 }, { x: 200, y: 200 }, D.GARAGE])
  let left = false
  const seen = new Set<boolean>()
  for (let f = 0; f <= 1; f += 0.01) {
    const p = D.poseAt(ps, f, left)
    left = p.left
    seen.add(left)
    assert.ok(Math.abs(p.tilt) <= 40)
  }
  assert.deepEqual([...seen].sort(), [false, true])
  assert.equal(D.driveMs(100), 5000)
  assert.equal(D.driveMs(99_999), 14_000)
})
ok('每一局：4 台不重複、上次的車還在、天氣不連兩次一樣、第一次晴天沒有客人；圖都有', () => {
  assert.equal(D.driveRound(D.FRESH, rng(1)).weather, 'sun')
  assert.equal(D.driveRound(D.FRESH, rng(1)).guest, null)
  let guests = 0
  let st = D.FRESH
  for (let i = 0; i < 400; i++) {
    const r = D.driveRound(st, rng(i + 1))
    assert.equal(new Set(r.cars).size, D.CAR_PICK)
    if (st.cars[0]) assert.ok(r.cars.includes(st.cars[0] as D.CarId))
    if (i) assert.notEqual(r.weather, st.weather)
    if (r.guest) {
      guests++
      assert.ok(EMOJI[r.guest.art], r.guest.art)
    }
    st = D.afterDrive(st, r.cars[i % 4], r.weather)
  }
  assert.ok(guests > 80 && guests < 240, `客人偶爾來（${guests}／400）`)
  for (const c of [...D.CARS, 'deciduous-tree', 'evergreen-tree', 'watermelon', 'cat']) assert.ok(EMOJI[c], c)
})

// ── 消防車 ──
ok('煙只會變小；按著每個大約 2 秒就沒了；噴別的地方也不會變大', () => {
  for (const p of F.PLACES) {
    let s: F.Smoke[] = F.SCENES[p].smokes.map((x) => ({ ...x, hp: 1 }))
    const r = rng(7)
    for (let i = 0; i < 200; i++) {
      const was = s
      s = F.spray(s, { x: r() * 1120, y: r() * 600 }, 0.05)
      s.forEach((x, k) => assert.ok(x.hp <= was[k].hp && x.hp >= 0))
    }
    s = F.SCENES[p].smokes.map((x) => ({ ...x, hp: 1 }))
    let sec = 0
    while (!F.allClear(s) && sec < 60) {
      const t = F.nextSmoke(s)!
      s = F.spray(s, { x: t.x, y: t.y - 60 }, F.WET_PER_SEC * 0.1)
      sec += 0.1
    }
    assert.ok(sec > 1 && sec < 7, `${p} 要 ${sec.toFixed(1)} 秒`)
  }
})
ok('只會點（不會按著）也做得完：每個煙點 5 下以內', () => {
  for (const p of F.PLACES) {
    let s: F.Smoke[] = F.SCENES[p].smokes.map((x) => ({ ...x, hp: 1 }))
    let k = 0
    while (!F.allClear(s) && k < 99) {
      const t = F.nextSmoke(s)!
      s = F.spray(s, t, F.WET_TAP)
      k++
    }
    assert.ok(k <= s.length * 5, `${p} ${k} 下`)
  }
})
ok('地點不連兩次一樣、第一次白天而且是夥伴；沒有朋友時是小貓；驚喜偶爾', () => {
  let st = F.FRESH
  let odd = 0
  for (let i = 0; i < 400; i++) {
    const r = F.fireRound(st, true, rng(i + 3))
    if (!i) assert.deepEqual([r.night, r.who], [false, 'pal'])
    assert.notEqual(r.place, st.place)
    if (r.who !== 'pal') odd++
    st = { place: r.place, rounds: st.rounds + 1 }
  }
  assert.ok(odd > 30 && odd < 120, `${odd}／400`)
  assert.equal(F.fireRound(F.FRESH, false, rng(1)).who, 'cat')
})
ok('溫和版（家長第 11 題）：不燒房子、沒有受傷、沒有 hurry／danger／help me；新遊戲沒有數字、字母、陪玩小字', () => {
  for (const k of [...DRIVE_LINE_KEYS, ...FIRE_LINE_KEYS]) {
    assert.ok(hasLine(k), k)
    const t = line(k).text
    assert.doesNotMatch(t, /hurry|danger|hurt|burn|quick|help me|\d|one|two|three/i, t)
    for (const part of t.split('||')) assert.ok(part.replace('|', ' ').trim().split(/\s+/).length <= 6, t)
  }
  for (const f of ['src/games/drive/Drive.tsx', 'src/games/fire/Fire.tsx']) assert.match(readFileSync(f, 'utf8'), /hint=\{false\}/)
})
ok('作答紀錄：phase explore，家長區有名稱', () => {
  for (const k of ['logic-drive', 'logic-fire', 'corner']) assert.ok(LOGIC_GAME_NAME[k], k)
  for (const k of ['drive:road', 'fire:rescue', 'corner:play']) assert.ok(LOGIC_SKILLS.some((s) => s.skill === k), k)
  assert.match(readFileSync('src/lib/explore.ts', 'utf8'), /phase: 'explore'/)
})

// ── 輪替 ──
const day = (k: number) => new Date(Date.UTC(2027, 0, 1) + k * 86_400_000).toISOString().slice(0, 10)
ok('上線四張：積木、挖化石、畫路開車、消防車；迷宮、翻翻牌休息；以前拿掉的不在輪替裡', () => {
  assert.deepEqual([...CORNER_GAMES], ['blocks', 'fossil', 'drive', 'fire'])
  assert.deepEqual([...CORNER_POOL].sort(), ['blocks', 'drive', 'fire', 'fossil', 'maze', 'memory'])
})
ok('兩週內不換；滿兩週換下最少玩的，換上休息最久的，放同一格', () => {
  const r0 = normalizeRota(null, day(0))
  assert.deepEqual(r0.games, [...CORNER_GAMES])
  for (let k = 0; k < ROTA_DAYS; k++) assert.equal(nextCorner(r0, day(k), { fossil: 0 }), r0)
  assert.equal(nextSwapDay(r0), day(ROTA_DAYS))
  const r1 = nextCorner(r0, day(14), { blocks: 5, fossil: 1, drive: 9, fire: 4 })
  assert.deepEqual(r1.games, ['blocks', 'maze', 'drive', 'fire'])
  assert.equal(r1.since, day(14))
  // 再兩週：翻翻牌（一直在休息）先上，不是剛休息的挖化石
  const r2 = nextCorner(r1, day(30), { blocks: 5, maze: 7, drive: 2, fire: 4 })
  assert.deepEqual(r2.games, ['blocks', 'maze', 'memory', 'fire'])
  const r3 = nextCorner(r2, day(44), { blocks: 1, maze: 7, memory: 2, fire: 4 })
  assert.deepEqual(r3.games, ['fossil', 'maze', 'memory', 'fire'], '挖化石比畫路開車早休息')
})
ok('釘住的永遠不換；長期跑下來每一張都輪得到、永遠四張不重複', () => {
  let r: CornerRota = normalizeRota(null, day(0))
  const seen = new Set<string>()
  const rnd = rng(9)
  for (let k = 1; k <= 60; k++) {
    r = nextCorner(r, day(k * 14), Object.fromEntries(CORNER_POOL.map((g) => [g, Math.floor(rnd() * 6)])), 'fire')
    assert.equal(new Set(r.games).size, 4)
    assert.ok(r.games.includes('fire'))
    r.games.forEach((g) => seen.add(g))
  }
  assert.equal(seen.size, CORNER_POOL.length)
})
ok('存檔壞掉、日期往回調也不會卡住', () => {
  assert.deepEqual(normalizeRota({ games: ['race', 'maze', 'maze'], since: 'x' }, day(3)), { games: ['maze', 'blocks', 'fossil', 'drive'], since: day(3), rested: {} })
  assert.equal(nextCorner(normalizeRota(null, day(99)), day(1), {}).since, day(1))
})
ok('Something new!：新遊戲第一次出現才說，輪回來的迷宮、翻翻牌不說', () => {
  assert.equal(newCornerGame(['maze', 'memory', 'blocks', 'fossil'], CORNER_GAMES), 'drive')
  assert.equal(newCornerGame([...CORNER_GAMES], ['blocks', 'maze', 'drive', 'fire']), null)
  for (const g of CORNER_KNOWN) assert.equal(newCornerGame([], [g]), null)
})
console.log('ALL PASS')
