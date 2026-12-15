#!/usr/bin/env node
// 積木對位檢查（T-178，家長 2026-12-15：「堆積木的手指跟位置的對位有問題，會不準」，遊戲角的積木）。
// 平板橫向 1200×786（TCL NXTPAPER 11 Plus），用真的觸控事件（CDP Input.dispatchTouchEvent）玩遊戲角的「照圖蓋」第 1～4 級：
//   拖：抓長積木靠左邊那一頭（不是正中間），拖的時候抓的地方要一直在手指下面；手指照「抓的地方」對到底板上的位置放手，要放進那一格。
//   點：點一下托盤的積木（拿起來），再點底板上那一格靠左邊的地方（還在那一塊的範圍裡），要放進那一格。
//   示範：手帶著積木走的時候，指尖要一直在積木上（不能積木先飛走、手在後面追），最後指尖對到積木放進去的位置。
// 用法：node scripts/check-blocks-touch.mjs [--shots DIR] [--only free]
// 結果最後一行：「共 N 項，不準 M 項」；不是 0 就以 1 結束（npm run verify 的「積木對位」）。
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null)
const shots = opt('--shots')
/** --only free：只跑自由蓋（改這一段時快一點）；verify 不帶 */
const only = opt('--only')
const PORT = Number(process.env.BLOCKS_TOUCH_PORT || 4617)
const VIEWPORT = { width: 1200, height: 786 }
/** 拖的時候，抓的地方離手指多遠還算「在手指下面」（px） */
const FOLLOW_PX = 6
/** 示範：指尖離它帶著的積木多遠還算「帶著」（px） */
const CARRY_PX = 14
/** 每一級玩幾局（模型是隨機挑的，多玩幾局碰到不同的形狀） */
const ROUNDS = 2
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

try {
  await fetch(`http://localhost:${PORT}/`)
  console.log(`埠 ${PORT} 已經有程式在用：換 BLOCKS_TOUCH_PORT 再跑。不準 ? 項`)
  process.exit(1)
} catch {
  /* 沒人用，好 */
}
const vite = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'ignore', shell: process.platform === 'win32' })
const kill = () => {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(vite.pid), '/T', '/F'], { stdio: 'ignore' })
  else vite.kill()
}
process.on('exit', kill)
const base = `http://localhost:${PORT}/dodo-adventure/`

const results = []
const note = (name, ok, why) => {
  results.push({ name, ok, why })
  console.log(`${ok ? '準  ' : '不準'}  ${name}${why ? '：' + why : ''}`)
}
const shot = async (page, name) => {
  if (!shots) return
  fs.mkdirSync(shots, { recursive: true })
  await page.screenshot({ path: path.join(shots, `${name}.png`) })
}

/** 開 App：遊戲角一直開著、積木停在第 level 級（taught 沒有這一級就會先示範），進照圖蓋（pick='free'：自由蓋） */
async function open(browser, level, demo, pick = 'copy') {
  const ctx = await browser.newContext({ viewport: VIEWPORT, hasTouch: true, serviceWorkers: 'block', locale: 'zh-TW', timezoneId: 'Asia/Taipei' })
  const page = await ctx.newPage()
  await page.goto(base)
  await page.waitForSelector('.scene', { timeout: 120_000 })
  await page.evaluate(
    async ({ level, taught }) => {
      await new Promise((res, rej) => {
        const rq = indexedDB.open('dodo-adventure')
        rq.onerror = () => rej(rq.error)
        rq.onsuccess = () => {
          const tx = rq.result.transaction('kv', 'readwrite')
          const st = tx.objectStore('kv')
          st.put({ key: 'settings', value: { freePlay: 'always', eyeBreakEvery: 60, dailyMinutes: 120, defaultsV: 5 } })
          st.put({ key: 'blocks.progress', value: { level, recent: [], taught, models: [] } })
          tx.oncomplete = () => (rq.result.close(), res())
          tx.onerror = () => rej(tx.error)
        }
      })
    },
    { level, taught: demo ? [1, 2, 3, 4].filter((k) => k !== level) : [1, 2, 3, 4] },
  )
  await page.reload()
  await page.waitForFunction(() => typeof window.__go === 'function', null, { timeout: 60_000 })
  await sleep(800)
  await page.evaluate(() => window.__go({ name: 'logic-play', game: 'blocks' }))
  await page.waitForSelector(`[data-blocks-pick] [data-pick="${pick}"]`, { timeout: 30_000 })
  await sleep(500)
  await page.click(`[data-blocks-pick] [data-pick="${pick}"]`)
  await page.waitForSelector(pick === 'copy' ? '[data-logic-game="blocks"]' : '[data-logic-game="blocks-free"]', { timeout: 30_000 })
  const cdp = await ctx.newCDPSession(page)
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p.x, y: p.y, id: i, radiusX: 8, radiusY: 8, force: 1 })) })
  return { ctx, page, touch }
}

/** 現在的樣子：作答區、還沒放的位置（client px）、一格多大、托盤的積木（點的範圍、畫出來的範圍、正面中心） */
const state = (page) =>
  page.evaluate(() => {
    const bk = document.querySelector('[data-logic-game="blocks"]')
    const play = document.querySelector('.bk-play').getBoundingClientRect()
    const tf = document.querySelector('.bk-board > g').getAttribute('transform')
    const u = Number(/scale\(([\d.]+)\)/.exec(tf)[1]) * 40
    const slots = JSON.parse(bk.getAttribute('data-slots') ?? '[]')
      .map((s, i) => s && { i, k: s.k, w: Number(/(\d+)x\d+$/.exec(s.k)?.[1] ?? 1), x: play.left + s.x, y: play.top + s.y })
      .filter(Boolean)
    const box = (r) => ({ l: r.left, t: r.top, w: r.width, h: r.height })
    const cells = [...document.querySelectorAll('.bk-cell')].map((c) => ({ kind: c.getAttribute('data-kind'), extra: c.hasAttribute('data-extra'), hit: box(c.getBoundingClientRect()) }))
    const pieces = [...document.querySelectorAll('.bk-piece:not(.is-drag)')].map((p) => {
      const r = p.getBoundingClientRect()
      return { x: r.left, y: r.top, art: box(p.querySelector('svg > *').getBoundingClientRect()) }
    })
    // 托盤每一格的積木：畫出來的中心在那一格裡的那一塊
    for (const c of cells) {
      const cx = c.hit.l + c.hit.w / 2
      const cy = c.hit.t + c.hit.h / 2
      c.piece = pieces.sort((a, b) => Math.hypot(a.art.l + a.art.w / 2 - cx, a.art.t + a.art.h / 2 - cy) - Math.hypot(b.art.l + b.art.w / 2 - cx, b.art.t + b.art.h / 2 - cy))[0]
    }
    return { placed: Number(bk.getAttribute('data-placed')), turn: bk.getAttribute('data-turn') === '1', u, slots, cells }
  })
const dragNow = (page) =>
  page.evaluate(() => {
    const p = document.querySelector('.bk-piece.is-drag')
    if (!p) return null
    const r = p.getBoundingClientRect()
    return { x: r.left, y: r.top, w: p.querySelector('svg > *').getBoundingClientRect().width }
  })

/** 放得上去的那一格：托盤裡現在有那一種的（第 4 級只看得到這一步的），最下面那一排裡最寬的 */
const lowest = (slots, cells) => {
  const can = slots.filter((s) => cells.some((c) => c.kind === s.k && !c.extra))
  const y = Math.max(...can.map((s) => s.y))
  return can.filter((s) => s.y >= y - 2).sort((a, b) => b.w - a.w)[0]
}

async function dragCase(page, touch, tag) {
  const s0 = await state(page)
  const slot = lowest(s0.slots, s0.cells)
  const cell = slot && s0.cells.find((c) => c.kind === slot.k && !c.extra)
  if (!cell?.piece) return note(`${tag} 拖`, false, `托盤找不到 ${slot?.k}`)
  // 抓在積木靠左邊那一頭（畫出來的範圍左邊 20%、上下中間），還在點的範圍裡
  const a = cell.piece.art
  const grab = { x: Math.max(a.l + a.w * 0.2, cell.hit.l + 6), y: a.t + a.h * 0.55 }
  await touch('touchStart', [grab])
  const mid = { x: grab.x - 60, y: grab.y - 30 }
  for (let i = 1; i <= 6; i++) {
    await touch('touchMove', [{ x: grab.x + ((mid.x - grab.x) * i) / 6, y: grab.y + ((mid.y - grab.y) * i) / 6 }])
    await sleep(16)
  }
  await sleep(80)
  const d = await dragNow(page)
  if (!d) {
    await touch('touchEnd', [])
    return note(`${tag} 拖`, false, '拖不起來')
  }
  // 抓的地方（積木上的哪一點）：放大成底板的大小以後，還是要在手指下面
  const k = d.w / a.w
  const off = { x: (grab.x - cell.piece.x) * k, y: (grab.y - cell.piece.y) * k }
  const want = { x: mid.x - off.x, y: mid.y - off.y }
  const miss = Math.hypot(d.x - want.x, d.y - want.y)
  note(`${tag} 拖：抓的地方跟著手指（${slot.k}）`, miss <= FOLLOW_PX, miss <= FOLLOW_PX ? '' : `積木跳開 ${Math.round(miss)}px（抓在左邊那一頭，積木的正中間跑到手指下面）`)
  // 照抓的地方對到那一格：手指放在「那一格的正面中心＋抓的地方」
  const end = { x: slot.x + off.x, y: slot.y + off.y }
  for (let i = 1; i <= 10; i++) {
    await touch('touchMove', [{ x: mid.x + ((end.x - mid.x) * i) / 10, y: mid.y + ((end.y - mid.y) * i) / 10 }])
    await sleep(16)
  }
  await sleep(80)
  await shot(page, `${tag}-拖-放手前`)
  await touch('touchEnd', [])
  await sleep(700)
  const s1 = await state(page)
  const ok = s1.placed === s0.placed + 1 && !s1.slots.some((s) => s.i === slot.i)
  note(`${tag} 拖：照積木對好放手，放進那一格（${slot.k}）`, ok, ok ? '' : `沒放進去（彈回托盤；手指離那一格的中心 ${Math.round(Math.hypot(off.x, off.y))}px）`)
  return ok
}

async function tapCase(page, touch, tag) {
  // 等他可以再放（放好一塊會說話，不擋手）
  await sleep(600)
  const s0 = await state(page)
  if (!s0.slots.length) return
  // 下一個放得上去的：最下面的（第 1 塊放進去以後，同一層的別塊、或它上面那一塊）
  const slot = lowest(s0.slots, s0.cells)
  if (!slot) return
  const cell = s0.cells.find((c) => c.kind === slot.k && !c.extra)
  const tap = async (p) => {
    await touch('touchStart', [p])
    await sleep(60)
    await touch('touchEnd', [])
    await sleep(250)
  }
  await tap({ x: cell.hit.l + cell.hit.w / 2, y: cell.hit.t + cell.hit.h / 2 })
  // 那一格（積木正面）靠左邊 15% 的地方：還在那一塊的範圍裡
  const p = { x: slot.x - slot.w * s0.u * 0.35, y: slot.y }
  await shot(page, `${tag}-點-拿起來`)
  await tap(p)
  await sleep(700)
  const s1 = await state(page)
  const placedThat = !s1.slots.some((s) => s.i === slot.i)
  // 放不上去（下面還沒撐住）會說 Start at the bottom，不算這一項；看有沒有被當成放錯
  const early = s1.placed === s0.placed && (await page.evaluate(() => !!document.querySelector('.bk-glow')))
  if (!placedThat && early) return note(`${tag} 點：點那一格靠邊的地方（${slot.k}）`, true, '這一格還放不上去（下面還沒撐住），略過')
  note(`${tag} 點：點那一格靠邊的地方，放進那一格（${slot.k}，寬 ${slot.w} 格）`, placedThat, placedThat ? '' : `沒放進去（點的地方離那一格的中心 ${Math.round(slot.w * s0.u * 0.35)}px，還在那一塊的範圍裡）`)
}

/** 自由蓋：從工具欄抓長積木靠左那一頭拖到底板上，抓的地方跟著手指、放下的位置就是拖著的位置；再從底板抓起來挪一格 */
async function freeCase(page, touch) {
  const tag = '自由蓋'
  await sleep(1500)
  const pick = await page.evaluate(() => {
    const cells = [...document.querySelectorAll('.bk-shape')].map((c) => {
      const p = c.querySelector('.bk-piece')
      const pr = p.getBoundingClientRect()
      const a = p.querySelector('svg > *').getBoundingClientRect()
      const h = c.getBoundingClientRect()
      return { shape: c.getAttribute('data-shape'), x: pr.left, y: pr.top, art: { l: a.left, t: a.top, w: a.width, h: a.height }, hit: { l: h.left, t: h.top, w: h.width, h: h.height } }
    })
    // 底板（綠色那一條）
    const b = document.querySelector('.bk-free .bk-board > g > g:first-child')?.getBoundingClientRect()
    return { cells: cells.sort((x, y) => y.art.w - x.art.w), board: b && { l: b.left, t: b.top, w: b.width, h: b.height } }
  })
  const cell = pick.cells[0]
  if (!cell) return note(`${tag} 拖`, false, '工具欄找不到積木')
  const follow = async (name, grab, from, to, k0) => {
    await touch('touchStart', [grab])
    const mid = { x: grab.x + (to.x - grab.x) * 0.4, y: grab.y + (to.y - grab.y) * 0.4 }
    for (let i = 1; i <= 8; i++) {
      await touch('touchMove', [{ x: grab.x + ((mid.x - grab.x) * i) / 8, y: grab.y + ((mid.y - grab.y) * i) / 8 }])
      await sleep(16)
    }
    await sleep(80)
    const d = await dragNow(page)
    if (!d) {
      await touch('touchEnd', [])
      return note(`${tag} ${name}`, false, '拖不起來')
    }
    const k = k0 ?? d.w / from.w
    const off = { x: (grab.x - from.x) * k, y: (grab.y - from.y) * k }
    const miss = Math.hypot(d.x - (mid.x - off.x), d.y - (mid.y - off.y))
    note(`${tag} ${name}：抓的地方跟著手指（${cell.shape}）`, miss <= FOLLOW_PX, miss <= FOLLOW_PX ? '' : `積木跳開 ${Math.round(miss)}px`)
    for (let i = 1; i <= 8; i++) {
      await touch('touchMove', [{ x: mid.x + ((to.x - mid.x) * i) / 8, y: mid.y + ((to.y - mid.y) * i) / 8 }])
      await sleep(16)
    }
    await sleep(80)
    const before = await dragNow(page)
    await touch('touchEnd', [])
    await sleep(600)
    // 放下去的那一塊（最後放的）正面中心：跟放手前拖著的位置差不到半格（左右對齊到格子）
    const placed = await page.evaluate(() => {
      const gs = [...document.querySelectorAll('.bk-free .bk-board > g > g:last-child > g')]
      return gs.map((e) => {
        const r = e.getBoundingClientRect()
        return { l: r.left, w: r.width }
      })
    })
    return { before, placed }
  }
  // 1. 從工具欄：抓在左邊 15% 的地方，拖到底板正中間偏下
  const a = cell.art
  const grab = { x: Math.max(a.l + a.w * 0.15, cell.hit.l + 6), y: a.t + a.h * 0.55 }
  const to = { x: pick.board.l + pick.board.w * 0.35, y: pick.board.t - 60 }
  const r1 = await follow('從工具欄拖', grab, { x: cell.x, y: cell.y, w: a.w }, to)
  if (!r1?.before) return
  const lastL = r1.placed.length ? Math.min(...r1.placed.map((p) => Math.abs(p.l + p.w / 2 - (r1.before.x)))) : Infinity
  const half = r1.before.w / (Number(/-(\d+)$/.exec(cell.shape)?.[1] ?? 1) || 1) / 2 + 2
  note(`${tag} 從工具欄拖：放下的位置就是拖著的位置（差不到半格）`, lastL <= half, lastL <= half ? '' : `差 ${Math.round(lastL)}px`)
  await shot(page, `${tag}-放好一塊`)
  // 2. 從底板把它抓起來（抓在左邊那一頭），往右挪
  const b = await page.evaluate(() => {
    const e = [...document.querySelectorAll('.bk-free .bk-board > g > g:last-child > g')].pop()
    const r = e.getBoundingClientRect()
    return { l: r.left, t: r.top, w: r.width, h: r.height }
  })
  const g2 = { x: b.l + b.w * 0.15, y: b.t + b.h * 0.6 }
  // 底板上的積木：正面中心在畫出來的範圍左右中間、正面（扣掉凸點）上下中間
  await follow('從底板拿起來拖', g2, { x: b.l + b.w / 2, y: b.t + b.h * (0.72 / 1.22), w: b.w }, { x: g2.x + 80, y: g2.y - 4 }, 1)
}

async function demoCase(page, tag) {
  // 示範：手先指托盤那一塊、點一下，再帶著它到底板上
  let worst = 0
  let carried = 0
  let last = null
  for (let t = 0; t < 160; t++) {
    const r = await page.evaluate(() => {
      const h = document.querySelector('.demo-hand svg')
      const p = document.querySelector('.bk-piece.is-drag')
      if (!h || !p) return null
      const hr = h.getBoundingClientRect()
      const pr = p.getBoundingClientRect()
      return { tip: { x: hr.left + hr.width * (22 / 64), y: hr.top + hr.height * (6 / 84) }, piece: { x: pr.left, y: pr.top } }
    })
    if (r) {
      carried++
      worst = Math.max(worst, Math.hypot(r.tip.x - r.piece.x, r.tip.y - r.piece.y))
      last = r
      if (carried === 4) await shot(page, `${tag}-示範-帶著走`)
    } else if (carried) break
    await sleep(25)
  }
  if (!carried) return note(`${tag} 示範`, false, '沒有看到手帶著積木')
  note(`${tag} 示範：手帶著積木走，指尖一直在積木上`, worst <= CARRY_PX, worst <= CARRY_PX ? '' : `積木跑在手前面，最遠差 ${Math.round(worst)}px`)
  const end = Math.hypot(last.tip.x - last.piece.x, last.tip.y - last.piece.y)
  note(`${tag} 示範：最後指尖對到積木放進去的位置`, end <= FOLLOW_PX, end <= FOLLOW_PX ? '' : `差 ${Math.round(end)}px`)
}

let code = 1
try {
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(base)).ok) break
    } catch {
      /* 還沒起來 */
    }
    await sleep(500)
  }
  const browser = await chromium.launch()
  for (const level of only === 'free' ? [] : [1, 2, 3, 4]) {
    for (let r = 1; r <= ROUNDS; r++) {
      const tag = `第 ${level} 級-第 ${r} 局`
      const { ctx, page, touch } = await open(browser, level, false)
      await page.waitForSelector('[data-logic-game="blocks"][data-turn="1"]', { timeout: 30_000 })
      await sleep(400)
      await dragCase(page, touch, tag)
      await tapCase(page, touch, tag)
      await ctx.close()
    }
    const { ctx, page } = await open(browser, level, true)
    await demoCase(page, `第 ${level} 級`)
    await ctx.close()
  }
  {
    const { ctx, page, touch } = await open(browser, 1, false, 'free')
    await freeCase(page, touch)
    await ctx.close()
  }
  await browser.close()
  const bad = results.filter((x) => !x.ok).length
  console.log(`平板 1200×786：遊戲角積木（照圖蓋第 1～4 級，拖、點、示範；自由蓋拖）共 ${results.length} 項，不準 ${bad} 項`)
  code = bad ? 1 : 0
} catch (e) {
  console.log(`跑不完：${e?.message ?? e}。不準 ? 項`)
} finally {
  process.exit(code)
}
