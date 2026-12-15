// 迷宮的外形（T-180）的截圖和版面檢查：node scripts/maze-shape-shots.mjs [網址] [輸出資料夾]
// 先自己開 dev server（npx vite --port 5318 --strictPort），再跑這支。不用 preview_start。
// 每種外形（方形、愛心、魚、房子、恐龍、圓、車子、雲）在第 1、6、10、12 級（那一級有出的）各開一個迷宮，平板橫向 1200×786 拍下來，
// 檢查：真的是那個外形、整個框在畫面裡、不跟任何按鈕重疊、一格不比同一級的方形小。手機直式 390×844 另外拍幾張，只看不跑版。
// 預設寫到主 repo 的 docs/T-180/（worktree 裡的 docs/ 不會留下來）。
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'

const URL = process.argv[2] ?? 'http://localhost:5318/dodo-adventure/'
const OUT = path.resolve(process.argv[3] ?? path.join(process.cwd().replace(/[\\/]\.claude[\\/]worktrees[\\/][^\\/]+$/, ''), 'docs', 'T-180'))
fs.mkdirSync(OUT, { recursive: true })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

const SHAPES = ['square', 'heart', 'fish', 'house', 'dino', 'circle', 'car', 'cloud']
const LEVELS = [1, 6, 10, 12]
const ALL = Array.from({ length: 12 }, (_, i) => i + 1)

async function open(browser, viewport, progress) {
  const page = await browser.newPage({ viewport })
  await page.goto(URL)
  await page.waitForSelector('.scene', { timeout: 30_000 })
  await page.evaluate(async (progress) => {
    await new Promise((res, rej) => {
      const rq = indexedDB.open('dodo-adventure')
      rq.onerror = () => rej(rq.error)
      rq.onsuccess = () => {
        const tx = rq.result.transaction('kv', 'readwrite')
        const st = tx.objectStore('kv')
        st.put({ key: 'settings', value: { freePlay: 'always', eyeBreakEvery: 60, dailyMinutes: 120, defaultsV: 5 } })
        st.put({ key: 'maze.progress', value: progress })
        tx.oncomplete = () => {
          rq.result.close()
          res()
        }
        tx.onerror = () => rej(tx.error)
      }
    })
    sessionStorage.setItem('dodo.resume', 'logic')
  }, progress)
  await page.reload()
  await page.waitForSelector('[data-logic-pick]', { timeout: 30_000 })
  await wait(800)
  const b = await page.locator('[data-pick="maze"]').first().boundingBox()
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
  await page.waitForSelector('[data-logic-game="maze"] .mz-svg', { timeout: 30_000 })
  await wait(900)
  return page
}

/**
 * 版面：外形的框（含往外推的外框和邊，換成螢幕上的 px）、每一格、所有看得到的按鈕；
 * 還有每一條路是不是都畫在外框裡：形狀裡每一格的中心往上下左右 0.34 格（路含邊的半寬）都要落在外框裡（SVG 的 isPointInFill／isPointInStroke）。
 */
const measure = (page) =>
  page.evaluate(() => {
    const OUT = 0.4 + 0.07
    const mz = document.querySelector('[data-logic-game="maze"]')
    const svg = mz.querySelector('.mz-svg')
    const r = (el) => {
      const b = el.getBoundingClientRect()
      return { x: b.left, y: b.top, w: b.width, h: b.height }
    }
    const ctm = svg.getScreenCTM()
    const outlineG = mz.querySelector('[data-shape-outline]')
    let outline
    let pathOut = 0
    if (outlineG) {
      const bb = outlineG.firstElementChild.getBBox()
      const p0 = new DOMPoint(bb.x - OUT, bb.y - OUT).matrixTransform(ctm)
      const p1 = new DOMPoint(bb.x + bb.width + OUT, bb.y + bb.height + OUT).matrixTransform(ctm)
      outline = { x: p0.x, y: p0.y, w: p1.x - p0.x, h: p1.y - p0.y }
      const fillLayer = [...outlineG.children[1].children]
      const cols = Number(mz.dataset.cols)
      for (const el of mz.querySelectorAll('.mz-cell:not([data-off])')) {
        const c = Number(el.dataset.cell)
        const cx = (c % cols) + 0.5
        const cy = Math.floor(c / cols) + 0.5
        for (const [dx, dy] of [[0, 0], [0.34, 0], [-0.34, 0], [0, 0.34], [0, -0.34]]) {
          const pt = svg.createSVGPoint()
          pt.x = cx + dx
          pt.y = cy + dy
          if (!fillLayer.some((e) => e.isPointInFill(pt) || e.isPointInStroke(pt))) pathOut++
        }
      }
    } else outline = r(svg.querySelector('rect'))
    const cells = [...mz.querySelectorAll('.mz-cell:not([data-off])')].map(r)
    const buttons = [...document.querySelectorAll('button, [role="button"]')]
      .filter((b) => {
        const s = getComputedStyle(b)
        const q = b.getBoundingClientRect()
        return s.visibility !== 'hidden' && s.display !== 'none' && q.width > 0 && q.height > 0
      })
      .map((b) => ({ ...r(b), label: b.getAttribute('aria-label') ?? b.className }))
    return { shape: mz.dataset.shape, level: Number(mz.dataset.level), cols: Number(mz.dataset.cols), rows: Number(mz.dataset.rows), outline, pathOut, cells, buttons, vw: innerWidth, vh: innerHeight }
  })

const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

const browser = await chromium.launch()
const rows = []
const problems = []
const squareCell = {}
try {
  for (const lv of LEVELS) {
    for (const shape of SHAPES) {
      const progress = { level: lv, recent: [], taught: ALL, sigs: [], mode: 'plain', modes: ['numbers', 'letters'], shape }
      const page = await open(browser, { width: 1200, height: 786 }, progress)
      const m = await measure(page)
      const cell = Math.min(...m.cells.map((c) => c.w))
      if (shape === 'square') squareCell[lv] = cell
      const name = `L${String(lv).padStart(2, '0')}-${m.shape}${m.shape === shape ? '' : `（要${shape}）`}`
      await page.screenshot({ path: path.join(OUT, `${name}.png`) })
      const o = m.outline
      const issues = []
      if (o.x < 0 || o.y < 0 || o.x + o.w > m.vw || o.y + o.h > m.vh) issues.push(`框超出畫面 ${JSON.stringify(o)}`)
      for (const b of m.buttons) if (overlap(o, b)) issues.push(`框蓋到按鈕 ${b.label} ${JSON.stringify(b)}`)
      if (m.pathOut) issues.push(`有 ${m.pathOut} 個路的點畫到外框外面`)
      if (squareCell[lv] && cell < squareCell[lv] - 0.5) issues.push(`一格 ${cell.toFixed(1)}px 比方形 ${squareCell[lv].toFixed(1)}px 小`)
      rows.push({ name, want: shape, got: m.shape, grid: `${m.cols}×${m.rows}`, cells: m.cells.length, cell: cell.toFixed(1), square: squareCell[lv]?.toFixed(1), issues })
      if (issues.length) problems.push(`${name}：${issues.join('；')}`)
      await page.close()
    }
  }
  // 手機直式：只看不跑版
  for (const shape of ['heart', 'dino', 'car']) {
    const page = await open(browser, { width: 390, height: 844 }, { level: 10, recent: [], taught: ALL, sigs: [], mode: 'plain', modes: ['numbers', 'letters'], shape })
    const m = await measure(page)
    await page.screenshot({ path: path.join(OUT, `phone-L10-${m.shape}.png`) })
    const sw = await page.evaluate(() => document.documentElement.scrollWidth)
    const o = m.outline
    const issues = []
    if (sw > m.vw) issues.push(`水平捲動 ${sw}`)
    if (o.x < 0 || o.x + o.w > m.vw) issues.push(`框超出畫面 ${JSON.stringify(o)}`)
    rows.push({ name: `phone-L10-${m.shape}`, want: shape, got: m.shape, grid: `${m.cols}×${m.rows}`, cells: m.cells.length, cell: Math.min(...m.cells.map((c) => c.w)).toFixed(1), square: '-', issues })
    if (issues.length) problems.push(`phone-L10-${m.shape}：${issues.join('；')}`)
    await page.close()
  }
} finally {
  await browser.close()
}
for (const r of rows) console.log(`${r.name.padEnd(18)} 要 ${r.want.padEnd(7)} 出 ${String(r.got).padEnd(7)} ${r.grid.padEnd(6)} ${String(r.cells).padStart(3)} 格 一格 ${r.cell}px（方形 ${r.square ?? '-'}）${r.issues.length ? ' ✗ ' + r.issues.join('；') : ''}`)
fs.writeFileSync(path.join(OUT, 'shots.json'), JSON.stringify(rows, null, 2))
console.log(problems.length ? `問題 ${problems.length} 個` : `共 ${rows.length} 張，問題 0 個`)
console.log(`截圖：${OUT}`)
process.exit(problems.length ? 1 : 0)
