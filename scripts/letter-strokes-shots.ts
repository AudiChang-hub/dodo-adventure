// T-183 字母一筆畫的截圖（給家長拿去對學校）：npx tsx scripts/letter-strokes-shots.ts [輸出資料夾]
// 平板橫向 1200×786，用 Playwright 拍，不用 preview_start：
//   1. 筆順卡：A～H 大寫、小寫（學校教到這裡），照英文課描字板的四線格畫，綠點是起筆，箭頭是往哪裡寫（往回走的箭頭在線的另一邊），
//      多筆的字有 ①②③ 標第幾筆。圖是直接拿 App 的筆順資料畫的。
//   2. 英文課描字（Trace 元件本身）：大 B 一筆畫，描到直線底下、往回走到一半的樣子。自己用 vite 的 API 開一個暫時的 dev server（埠 5294）。
// 預設寫到主 repo 的 docs/T-183-截圖/（worktree 裡的 docs/ 不會留下來）。
import fs from 'node:fs'
import path from 'node:path'
import { chromium, type Page } from 'playwright'
import { createServer } from 'vite'
import { LESSON_LETTERS, LINES } from '../src/lessons/english/data'

const OUT = path.resolve(process.argv[2] ?? path.join(process.cwd().replace(/[\\/]\.claude[\\/]worktrees[\\/][^\\/]+$/, ''), 'docs', 'T-183-截圖'))
fs.mkdirSync(OUT, { recursive: true })
const TAB = { width: 1200, height: 786 }
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const CIRCLED = ['①', '②', '③', '④']

/** 一個字的筆順卡（SVG，座標系 100 × 140，跟描字板一樣） */
function card(ch: string, strokes: string[]) {
  const lane = strokes.map((d) => `<path d="${d}" fill="none" stroke="#CFE3D6" stroke-width="23" stroke-linecap="round" stroke-linejoin="round"/>`).join('')
  const fill = strokes.map((d) => `<path d="${d}" fill="none" stroke="#FBF8F2" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"/>`).join('')
  const line = strokes.map((d, i) => `<path class="s" data-i="${i}" d="${d}" fill="none" stroke="${i ? '#3E7DB6' : '#4E9A72'}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`).join('')
  return `<figure><svg viewBox="0 0 100 140">
    <g class="grid"><line x1="2" x2="98" y1="${LINES.top}" y2="${LINES.top}"/><line x1="2" x2="98" y1="${LINES.mid}" y2="${LINES.mid}" stroke-dasharray="2.4 2.4"/><line x1="2" x2="98" y1="${LINES.base}" y2="${LINES.base}" class="b"/><line x1="2" x2="98" y1="${LINES.bottom}" y2="${LINES.bottom}"/></g>
    ${lane}${fill}${line}<g class="marks"></g></svg>
    <figcaption>${ch}<small>${strokes.length === 1 ? '一筆' : `${strokes.length} 筆`}</small></figcaption></figure>`
}

async function cards(page: Page, name: string, title: string, letters: [string, string[]][]) {
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;width:1200px;height:786px;background:#F3EEE4;font-family:'Noto Sans TC','Microsoft JhengHei',sans-serif;color:#3B342C;display:flex;flex-direction:column}
    h1{font-size:26px;margin:22px 36px 4px;font-weight:700}
    p{margin:0 36px 10px;font-size:16px;color:#6B6258}
    main{flex:1;display:grid;grid-template-columns:repeat(4,1fr);gap:12px 18px;padding:6px 36px 22px}
    figure{margin:0;background:#FBF8F2;border-radius:18px;box-shadow:0 4px 0 #DDD3C1;display:flex;align-items:center;justify-content:center;position:relative;min-width:0;overflow:hidden}
    svg{height:300px;flex:none}
    figcaption{position:absolute;right:14px;top:8px;font-size:40px;font-weight:700;display:flex;flex-direction:column;align-items:center;line-height:1.1}
    small{font-size:17px;font-weight:500;color:#6B6258}
    .grid line{stroke:#DDD3C3;stroke-width:.7}.grid line.b{stroke:#C3B49C;stroke-width:1}
  </style><h1>${title}</h1><p>綠點是起筆；箭頭是往哪裡寫，沿原路往回走的箭頭畫在線的另一邊。多筆的字：① 綠色、② ③ 藍色是提筆以後的下一筆。</p>
  <main>${letters.map(([c, s]) => card(c, s)).join('')}</main>`
  await page.setContent(html)
  // tsx 會在函式外面包 __name（保留函式名），傳到瀏覽器裡的函式要有它
  await page.evaluate('window.__name = (f) => f')
  // 箭頭：每隔一段放一個，放在「行進方向的右手邊」——往下走的在左邊、往回走（往上）的在右邊，重疊的線也看得出來回
  await page.evaluate((CIRCLED) => {
    const NS = 'http://www.w3.org/2000/svg'
    for (const svg of document.querySelectorAll('svg')) {
      const marks = svg.querySelector('.marks')!
      const multi = svg.querySelectorAll('path.s').length > 1
      for (const p of svg.querySelectorAll<SVGPathElement>('path.s')) {
        const i = Number(p.dataset.i)
        const color = i ? '#3E7DB6' : '#4E9A72'
        const len = p.getTotalLength()
        const at = (l: number) => p.getPointAtLength(Math.max(0, Math.min(len, l)))
        const s = at(0)
        const dot = document.createElementNS(NS, 'circle')
        dot.setAttribute('cx', String(s.x))
        dot.setAttribute('cy', String(s.y))
        dot.setAttribute('r', '4.2')
        dot.setAttribute('fill', color)
        marks.appendChild(dot)
        if (multi) {
          const t = document.createElementNS(NS, 'text')
          const b = at(3)
          const dx = b.x - s.x
          const dy = b.y - s.y
          const k = Math.hypot(dx, dy) || 1
          t.setAttribute('x', String(s.x - (dx / k) * 11))
          t.setAttribute('y', String(s.y - (dy / k) * 11 + 3))
          t.setAttribute('font-size', '9')
          t.setAttribute('text-anchor', 'middle')
          t.setAttribute('fill', color)
          t.setAttribute('font-weight', '700')
          t.textContent = CIRCLED[i]
          marks.appendChild(t)
        }
        const gap = 17
        for (let l = 11; l < len - 3; l += gap) {
          const a = at(l - 1.5)
          const b = at(l + 1.5)
          const dx = b.x - a.x
          const dy = b.y - a.y
          const k = Math.hypot(dx, dy) || 1
          const ux = dx / k
          const uy = dy / k
          const c = at(l)
          // 行進方向的右手邊（螢幕座標 y 往下）：(-uy, ux)
          const ox = c.x + -uy * 5
          const oy = c.y + ux * 5
          const g = document.createElementNS(NS, 'path')
          const ang = (Math.atan2(uy, ux) * 180) / Math.PI
          g.setAttribute('d', 'M-2.4 -2.6 L2 0 L-2.4 2.6')
          g.setAttribute('transform', `translate(${ox} ${oy}) rotate(${ang})`)
          g.setAttribute('fill', 'none')
          g.setAttribute('stroke', color)
          g.setAttribute('stroke-width', '1.3')
          g.setAttribute('stroke-linecap', 'round')
          g.setAttribute('stroke-linejoin', 'round')
          marks.appendChild(g)
        }
      }
    }
  }, CIRCLED)
  await page.screenshot({ path: path.join(OUT, `${name}.png`) })
  console.log('  ', name)
}

const AH = LESSON_LETTERS.slice(0, 8)
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: TAB })
await cards(page, '1-A到D-大寫小寫', 'A～D 大寫、小寫的筆順（T-183 改後）', AH.slice(0, 4).flatMap((x) => [[x.L, x.upperLined], [x.l, x.lower]] as [string, string[]][]))
await cards(page, '2-E到H-大寫小寫', 'E～H 大寫、小寫的筆順（T-183 改後）', AH.slice(4, 8).flatMap((x) => [[x.L, x.upperLined], [x.l, x.lower]] as [string, string[]][]))
await cards(
  page,
  '3-其他改成一筆的字母',
  '其他改成一筆的字母（學校還沒教到，先照常見的一筆畫寫法）',
  [...'MNPRmnpu'].map((c) => {
    const x = LESSON_LETTERS.find((e) => e.L === c || e.l === c)!
    return [c, c === x.L ? x.upperLined : x.lower] as [string, string[]]
  }),
)

// ── 英文課描字的畫面（Trace 元件本身）──────────────────────────────
const PORT = 5294
const entry = path.join(process.cwd(), 't183-shots.html')
const main = path.join(process.cwd(), 'src', 't183-shots.tsx')
fs.writeFileSync(entry, `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"></head><body><div id="root" style="width:100vw;height:100vh"></div><script type="module" src="/src/t183-shots.tsx"></script></body></html>`)
fs.writeFileSync(
  main,
  `import { createRoot } from 'react-dom/client'
import { Trace, PLAY_ROUNDS } from './lessons/english/Trace'
import { LESSON_LETTERS } from './lessons/english/data'
import './styles/global.css'
import './ui/ui.css'
import './lessons/english/english.css'
const L = new URLSearchParams(location.search).get('L') ?? 'B'
const letter = LESSON_LETTERS.find((x) => x.L === L)!
createRoot(document.getElementById('root')!).render(<div style={{ width: '100%', height: '100%', padding: '40px 0', boxSizing: 'border-box', background: '#F3EEE4' }}><Trace letter={letter} rounds={PLAY_ROUNDS} onDone={() => {}} /></div>)
`,
)
const server = await createServer({ server: { port: PORT, strictPort: true, fs: { strict: false } }, logLevel: 'error' })
try {
  await server.listen()
  const URL = `http://localhost:${PORT}${server.config.base}t183-shots.html`
  /** 描字板上的取樣點（螢幕座標）：這一筆的虛線中線 */
  const lanePts = (p: Page) =>
    p.evaluate(() => {
      const path = document.querySelector<SVGPathElement>('.en-trace-svg path[stroke-dasharray="3 3"]')!
      const svg = path.ownerSVGElement!
      const m = svg.getScreenCTM()!
      const len = path.getTotalLength()
      return Array.from({ length: 121 }, (_, i) => {
        const q = path.getPointAtLength((len * i) / 120).matrixTransform(m)
        return { x: q.x, y: q.y }
      })
    })
  for (const [L, upto, name] of [
    ['B', 0, '4-描字-大B-起筆'],
    ['B', 0.32, '5-描字-大B-直線描到底往回走'],
    ['M', 0.5, '6-描字-大M-一筆描到一半'],
  ] as const) {
    const p = await browser.newPage({ viewport: TAB })
    await p.addInitScript('window.__name = (f) => f')
    await p.goto(`${URL}?L=${L}`)
    await p.waitForSelector('.en-trace-svg path[stroke-dasharray="3 3"]', { timeout: 60_000 })
    await p.waitForSelector('.en-trace[data-accepting]', { state: 'detached', timeout: 20_000 }).catch(() => {})
    await wait(2500)
    if (upto > 0) {
      const pts = await lanePts(p)
      const n = Math.round(upto * (pts.length - 1))
      await p.mouse.move(pts[0].x, pts[0].y)
      await p.mouse.down()
      for (const q of pts.slice(1, n + 1)) {
        await p.mouse.move(q.x, q.y, { steps: 2 })
        await wait(8)
      }
      await wait(400)
    }
    await p.screenshot({ path: path.join(OUT, `${name}.png`) })
    console.log('  ', name)
    if (upto > 0) await p.mouse.up()
    await p.close({ runBeforeUnload: false })
  }
} finally {
  // 先刪暫時檔（不用 fs.rmSync：這個中文路徑下它會沒有訊息就讓 node 結束，見 AGENTS.md 已知地雷）。
  // vite、瀏覽器關的時候偶爾停住不回來，刪完直接結束
  for (const f of [entry, main]) {
    try {
      if (fs.existsSync(f)) fs.unlinkSync(f)
    } catch (e) {
      console.error('刪不掉暫時檔', f, e)
    }
  }
  void browser.close()
  void server.close()
}
console.log('寫到', OUT)
process.exit(0)
