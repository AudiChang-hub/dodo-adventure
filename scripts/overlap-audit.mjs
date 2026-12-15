#!/usr/bin/env node
// 不重疊的整套稽核（T-177）：三堂課的每一段、遊戲角的迷宮、翻翻牌、積木、賽跑棋、畫畫，在平板 1200×786 打開真的 App，
// 自己往下玩（點 data-answer、沿著虛線描字、點大箭頭…），每換一個樣子就量一次外框（scripts/overlap/measure.mjs）、拍一張照。
// 課裡還沒做完、大箭頭還沒出來的時候，也量「大箭頭出來會占的地方」（假的箭頭，報告寫「做完才出來」）。
// 量到的問題 1.5 秒後再量一次，還在才算（轉場、動畫途中的不算）。
//
// 用法：node scripts/overlap-audit.mjs [--out DIR] [--only 名稱,名稱] [--phone] [--jobs 3]
//   --phone：手機直式 390×844（只要求不跑版：只看超出畫面、框疊在一起，報告另外列）
// 自己開 vite（埠 OVERLAP_AUDIT_PORT，預設 4614）；不進 npm run verify（要跑十幾分鐘）。
// 預設寫到主 repo 的 docs/T-177/稽核/（worktree 裡的 docs/ 不會留下來）。
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { measureOverlap, problemLine } from './overlap/measure.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null)
const phone = args.includes('--phone')
const mainRepo = root.replace(/[\\/]\.claude[\\/]worktrees[\\/][^\\/]+$/, '')
const OUT = path.resolve(opt('--out') ?? path.join(mainRepo, 'docs', 'T-177', phone ? '稽核-手機' : '稽核'))
const only = opt('--only')?.split(',')
const JOBS = Number(opt('--jobs') ?? 3)
const PORT = Number(process.env.OVERLAP_AUDIT_PORT || 4614)
const VIEWPORT = phone ? { width: 390, height: 844 } : { width: 1200, height: 786 }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** 英文課的根、框（英文課不用 Shell：自己的返回鍵、小石頭、豆豆） */
const EN = {
  root: '.en-lesson',
  ignore: ['.en-world', '.en-back', '.en-steps', '.en-host', '.en-coplay'],
  chrome: [
    { name: '星星列', sel: '.en-steps' },
    { name: '主持恐龍', sel: '.en-host svg' },
    { name: '陪玩提示', sel: '.en-coplay', text: true },
  ],
}

const ZH = { phantomNext: true, phantomSkip: '.zh-read, .zh-intro' }
const enKV = (stage, extra = {}) => ({ 'lesson.english': { idx: 0, date: '@today', done: false, good: false, stage, round: 0, pv: 2, ...extra } })
/**
 * 每一個情境：local（localStorage，固定玩法）、kv（IndexedDB 的 kv，進度）、go（nav 的路由）、m（量的時候的設定）、ms（最多玩多久）。
 * 課的 phantom：還沒做完時也量大箭頭會占的地方。
 */
const SCENES = [
  // ── 英文課：一整堂（認字母 → 描字 → 單字 → 玩一玩 → 做出來 → 挑戰題 → 寫寫看），再換玩一玩、做出來的其他玩法
  { name: '英文-整堂-點卡片-字母迷宮', local: { 'dodo:world': 'farm', 'dodo:en-quiz': 'cards', 'dodo:variety:english.make': 'maze' }, kv: enKV('meet'), go: { name: 'lesson', subject: 'english' }, m: EN, ms: 420_000 },
  { name: '英文-玩一玩-泡泡', local: { 'dodo:world': 'farm', 'dodo:en-quiz': 'bubbles' }, kv: enKV('play'), go: { name: 'lesson', subject: 'english' }, m: EN, ms: 150_000, until: (s) => s.phase === 'make' },
  { name: '英文-玩一玩-餵豆豆', local: { 'dodo:world': 'farm', 'dodo:en-quiz': 'feed' }, kv: enKV('play'), go: { name: 'lesson', subject: 'english' }, m: EN, ms: 150_000, until: (s) => s.phase === 'make' },
  { name: '英文-玩一玩-翻翻牌', local: { 'dodo:world': 'farm', 'dodo:en-quiz': 'flip' }, kv: enKV('play'), go: { name: 'lesson', subject: 'english' }, m: EN, ms: 150_000, until: (s) => s.phase === 'make' },
  { name: '英文-做出來-積木框', local: { 'dodo:world': 'farm', 'dodo:variety:english.make': 'frame' }, kv: enKV('make', { L: 'E' }), go: { name: 'lesson', subject: 'english' }, m: EN, ms: 150_000, until: (s) => s.phase === 'write' },
  { name: '英文-字母遊戲時間', local: { 'dodo:world': 'farm' }, kv: { 'lesson.english': { idx: 0, date: '@today', done: true, good: true, stage: 'abc', round: 0, pv: 2 } }, go: { name: 'lesson', subject: 'english' }, m: EN, ms: 150_000 },
  // ── 中文課：說明卡 → 念課文 → 聊一聊 → 選圖 → 找一樣的字（字卡、翻翻牌、小迷宮三種）
  // 念課文、聊一聊是大人按「下一行」「去選圖」往下（不出大箭頭），不量假的箭頭
  { name: '中文-整堂-字卡', local: { 'dodo:variety:zh.glyph': 'card' }, go: { name: 'lesson', subject: 'chinese' }, m: ZH, ms: 300_000 },
  { name: '中文-找一樣的字-翻翻牌', local: { 'dodo:variety:zh.glyph': 'flip' }, kv: { 'zhLesson:introSeen': true }, go: { name: 'lesson', subject: 'chinese' }, m: ZH, ms: 300_000 },
  { name: '中文-找一樣的字-小迷宮', local: { 'dodo:variety:zh.glyph': 'maze' }, kv: { 'zhLesson:introSeen': true }, go: { name: 'lesson', subject: 'chinese' }, m: ZH, ms: 300_000 },
  // ── 數學課：開場三種、拿給波波五種、小遊戲三組、小主題四種（各兩種玩法）輪著排進幾堂
  ...[
    ['hop', 'give', 'boat+balloon', 'compare', 'choose'],
    ['fingers', 'train', 'boat+count', 'pos', 'make'],
    ['find', 'plant', 'count+balloon', 'size', 'choose'],
    ['hop', 'stack', 'boat+balloon', 'shape', 'make'],
    ['fingers', 'hop', 'boat+count', 'compare', 'make'],
    ['find', 'give', 'count+balloon', 'pos', 'choose'],
    ['hop', 'train', 'boat+balloon', 'size', 'make'],
    ['fingers', 'plant', 'boat+count', 'shape', 'choose'],
  ].map(([warm, give, game3, topic, kind]) => ({
    name: `數學-${warm}-${give}-${game3}-${topic}-${kind}`,
    local: { 'dodo:variety:math.warm': warm, 'dodo:variety:math.give': give, 'dodo:variety:math.game3': game3, 'dodo:variety:math.topic': topic, [`dodo:variety:math.topic.${topic}`]: kind },
    kv: { 'stage4.paused.math': true },
    go: { name: 'lesson', subject: 'math' },
    m: { phantomNext: true },
    ms: 360_000,
  })),
  // ── 遊戲角
  { name: '遊戲-迷宮', go: { name: 'logic-play', game: 'maze' }, m: {}, ms: 150_000 },
  { name: '遊戲-翻翻牌', go: { name: 'logic-play', game: 'memory' }, m: {}, ms: 150_000 },
  { name: '遊戲-積木', go: { name: 'logic-play', game: 'blocks' }, m: {}, ms: 150_000 },
  { name: '遊戲-賽跑棋', go: { name: 'logic-play', game: 'race' }, m: {}, ms: 150_000 },
  { name: '遊戲-選單', go: { name: 'logic' }, m: { root: '.screen' }, ms: 6_000, still: true },
  { name: '畫畫-選白紙或著色本', go: { name: 'draw' }, m: { root: '.screen' }, ms: 6_000, still: true },
  { name: '畫畫-自由畫畫', go: { name: 'play', game: 'd-free', station: 'draw' }, m: {}, ms: 20_000, still: true },
  { name: '畫畫-著色本選圖', go: { name: 'coloring' }, m: { root: '.screen' }, ms: 6_000, still: true },
  { name: '畫畫-著色本', go: { name: 'coloring' }, pick: '.coloring-pick button, [data-coloring-pic]', m: {}, ms: 20_000, still: true },
].filter((s) => !only || only.some((o) => s.name.includes(o)))

// ── 在瀏覽器裡跑的：這個畫面的樣子（換了沒）、下一步要點哪裡 ─────────────────

function signature() {
  const skip = '.demo-hand, .sparkles, .subtitle, .demo-ripple, .next-step-hand, .turn-hop'
  const parts = []
  for (const el of document.getElementById('root').querySelectorAll('*')) {
    if (el.closest(skip)) continue
    const c = el.getAttribute('class')
    if (c) parts.push(c.replace(/\b(turn-hop|is-wiggle|lg-listening|lg-wakeable)\b/g, ''))
    for (const a of ['data-phase', 'data-done', 'data-matched', 'data-state', 'data-abc', 'data-logic-game', 'data-step', 'data-accepting']) {
      const v = el.getAttribute(a)
      if (v != null) parts.push(`${a}=${v}`)
    }
  }
  const s = parts.join('|')
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  const phase = document.querySelector('[data-phase]')?.getAttribute('data-phase') ?? null
  // 下課（晚安道別）、回到首頁：這一個情境做完了
  const end = !!document.querySelector('.lesson-bye, .screen.home')
  return { sig: `${h}:${document.querySelector('.next-step') ? 'N' : ''}`, phase, end, scenes: document.querySelectorAll('.scene').length }
}

/** 下一步：回傳要點的點（或要描的線），點不到的時候 null */
function nextMove() {
  const W = innerWidth
  const H = innerHeight
  const shown = (el) => {
    if (!el) return null
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const cs = getComputedStyle(e)
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.3) return null
    }
    const r = el.getBoundingClientRect()
    if (r.width < 4 || r.height < 4 || r.right < 0 || r.bottom < 0 || r.left > W || r.top > H) return null
    // 點得到的一點（上面沒有別的東西蓋著；全部蓋著就點中間）
    for (const [fx, fy] of [[0.5, 0.5], [0.3, 0.3], [0.7, 0.3], [0.3, 0.7], [0.7, 0.7], [0.5, 0.2], [0.5, 0.8]]) {
      const x = Math.min(W - 2, Math.max(2, r.left + r.width * fx))
      const y = Math.min(H - 2, Math.max(2, r.top + r.height * fy))
      const hit = document.elementFromPoint(x, y)
      if (hit && (hit === el || el.contains(hit))) return { x, y }
    }
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }
  const first = (sel, label) => {
    for (const el of document.querySelectorAll(sel)) {
      const p = shown(el)
      if (p) return { kind: 'tap', pts: [p], label }
    }
    return null
  }
  // 大箭頭
  const nx = first('.next-step', '下一步')
  if (nx) return nx
  // 中文課：給大人的（開始念、下一行、去選圖）、課本的圖
  const zh =
    first('.zh-intro .zh-go', '開始念') ??
    first('.zh-next:not(.zh-go-quiz)', '下一行') ??
    first('.zh-go-quiz', '去選圖')
  if (zh) return zh
  // 描字、寫數字：最上面那一張的虛線
  const boards = [...document.querySelectorAll('.en-trace-board, .ma-paper, .abc-trace, svg')].filter((b) => b.querySelector('path[stroke-dasharray="3 3"]'))
  const board = boards[boards.length - 1]
  const dash = board?.querySelector('path[stroke-dasharray="3 3"]')
  if (dash && shown(dash)) {
    const m = dash.getScreenCTM()
    const len = dash.getTotalLength()
    const n = Math.max(8, Math.round(len / 3))
    const pts = Array.from({ length: n + 1 }, (_, i) => {
      const q = dash.getPointAtLength((len * i) / n)
      const s = new DOMPoint(q.x, q.y).matrixTransform(m)
      return { x: s.x, y: s.y }
    })
    return { kind: 'drag', pts, label: '描' }
  }
  // 翻翻牌（中文課、英文課、遊戲角）：翻一對一樣的（data-char 或 data-pair）
  {
    const key = (e) => e.getAttribute('data-char') ?? e.getAttribute('data-pair')
    const open = (e) => /matched|open/.test(e.getAttribute('data-state') ?? '') || ['1', 'true'].includes(e.getAttribute('data-matched') ?? '') || /\bis-(matched|open|done)\b/.test(e.getAttribute('class') ?? '')
    const cards = [...document.querySelectorAll('.zh-flip-card[data-char], [data-card][data-pair], [data-id][data-pair]')].filter((e) => !open(e))
    for (const a of cards) {
      const b = cards.find((x) => x !== a && key(x) === key(a))
      const pa = shown(a)
      const pb = b && shown(b)
      if (pa && pb) return { kind: 'taps', pts: [pa, pb], label: `翻一對 ${key(a)}` }
    }
  }
  // 遊戲角迷宮：從現在的格子拉到下一格
  const mz = document.querySelector('[data-logic-game="maze"]:not([data-done="1"])')
  if (mz && mz.getAttribute('data-next') != null && mz.getAttribute('data-next') !== '') {
    const at = shown(mz.querySelector(`.mz-cell[data-cell="${mz.getAttribute('data-at')}"]`))
    const nxc = shown(mz.querySelector(`.mz-cell[data-cell="${mz.getAttribute('data-next')}"]`))
    if (at && nxc) return { kind: 'drag', pts: Array.from({ length: 9 }, (_, i) => ({ x: at.x + ((nxc.x - at.x) * i) / 8, y: at.y + ((nxc.y - at.y) * i) / 8 })), label: '迷宮走一格' }
  }
  // 積木：選「照圖蓋」；點托盤的積木、再點發亮的位置
  const pickCopy = first('[data-blocks-pick] [data-pick="copy"]', '照圖蓋')
  if (pickCopy) return pickCopy
  const glow = document.querySelector('.bk-glow')
  if (glow) {
    const cell = shown(document.querySelector('.bk-cell:not([data-extra])'))
    const g = glow.getBoundingClientRect()
    if (cell) return { kind: 'taps', pts: [cell, { x: g.left + g.width / 2, y: g.top + g.height / 2 }], label: '放積木' }
  }
  // 賽跑棋：輪到他就擲骰子、走下一格
  const race = document.querySelector('[data-logic-game="race"][data-turn="1"]')
  if (race) {
    const r = race.getAttribute('data-phase') === 'step' ? first('[data-next="1"]', '走一格') : first('[data-die-btn]', '擲骰子')
    if (r) return r
  }
  // 英文字母迷宮：撿要撿的字母
  const maze = document.querySelector('.en-maze')
  if (maze) {
    const t = maze.getAttribute('data-target')
    const w = first(`.en-maze-letter[data-label="${t}"]`, `撿 ${t}`)
    if (w) return w
  }
  // 英文積木框：選了框就點積木堆
  const fr = document.querySelector('.en-frames.is-picked')
  if (fr) {
    const p = first('.en-frame-pile', '積木堆')
    if (p) return p
  }
  // 英文選擇題：泡泡裡要找的
  const want =
    document.querySelector('.en-ask-in[data-word]')?.getAttribute('data-word') ??
    document.querySelector('.en-ask-in[data-want]')?.getAttribute('data-want') ??
    document.querySelector('.en-ask-in b.on')?.textContent?.trim()
  if (want) {
    const o = first(`.en-opt[aria-label="${want}"]`, `選 ${want}`)
    if (o) return o
  }
  // 有標答案的（中文選圖、找一樣的字、小迷宮、數學、英文配對、積木框…）
  const ans = first('[data-answer="1"]:not([aria-disabled="true"]):not(.is-done)', '答案')
  if (ans) return ans
  return null
}

// ── 開 App ────────────────────────────────────────────────────

async function open(browser, s) {
  const ctx = await browser.newContext({ viewport: VIEWPORT, hasTouch: true, serviceWorkers: 'block', locale: 'zh-TW', timezoneId: 'Asia/Taipei' })
  const page = await ctx.newPage()
  await page.addInitScript((local) => {
    for (const [k, v] of Object.entries(local)) localStorage.setItem(k, v)
  }, s.local ?? {})
  await page.goto(`http://localhost:${PORT}/dodo-adventure/`)
  await page.waitForSelector('.scene', { timeout: 120_000 })
  await page.evaluate(async (kv) => {
    const d = new Date()
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const fix = (v) => JSON.parse(JSON.stringify(v).replaceAll('"@today"', JSON.stringify(today)))
    await new Promise((res, rej) => {
      const rq = indexedDB.open('dodo-adventure')
      rq.onerror = () => rej(rq.error)
      rq.onsuccess = () => {
        const tx = rq.result.transaction('kv', 'readwrite')
        const st = tx.objectStore('kv')
        st.put({ key: 'settings', value: { freePlay: 'always', eyeBreakEvery: 60, dailyMinutes: 120, defaultsV: 5 } })
        for (const [key, value] of Object.entries(kv)) st.put({ key, value: fix(value) })
        tx.oncomplete = () => {
          rq.result.close()
          res()
        }
        tx.onerror = () => rej(tx.error)
      }
    })
  }, s.kv ?? {})
  await page.reload()
  await page.waitForSelector('.screen.home', { timeout: 60_000 })
  await page.waitForFunction(() => typeof window.__go === 'function', null, { timeout: 30_000 })
  await sleep(800)
  await page.evaluate((r) => window.__go(r), s.go)
  const cdp = await ctx.newCDPSession(page)
  return { ctx, page, cdp }
}

const touch = (cdp, type, pts) =>
  cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: Math.round(p.x), y: Math.round(p.y), id: i, radiusX: 8, radiusY: 8, force: 1 })) })
async function tap(cdp, p) {
  await touch(cdp, 'touchStart', [p])
  await sleep(60)
  await touch(cdp, 'touchEnd', [])
}
async function drag(cdp, pts) {
  await touch(cdp, 'touchStart', [pts[0]])
  for (const p of pts.slice(1)) {
    await touch(cdp, 'touchMove', [p])
    await sleep(12)
  }
  await touch(cdp, 'touchEnd', [])
}

// ── 一個情境 ──────────────────────────────────────────────────

async function run(browser, s) {
  const dir = path.join(OUT, s.name)
  fs.mkdirSync(dir, { recursive: true })
  const { ctx, page, cdp } = await open(browser, s)
  const found = []
  const log = []
  const seen = new Set()
  let last = null
  let stable = 0
  let n = 0
  let stuck = 0
  const end = Date.now() + s.ms
  const measure = (extra = {}) => page.evaluate(measureOverlap, { ...s.m, ...extra })
  if (s.pick) {
    await sleep(2500)
    const p = await page.evaluate((sel) => {
      const el = document.querySelector(sel)
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    }, s.pick)
    if (p) await tap(cdp, p)
  }
  while (Date.now() < end && n < 60) {
    let st
    try {
      st = await page.evaluate(signature)
    } catch (e) {
      log.push(`讀不到畫面：${e.message}`)
      break
    }
    if (st.sig === last && st.scenes <= 1) stable++
    else {
      stable = 0
      last = st.sig
    }
    if (stable >= 2 && !seen.has(st.sig)) {
      seen.add(st.sig)
      await page.evaluate(() => document.fonts.ready)
      let r = await measure()
      if (r.problems.length) {
        // 動畫、轉場途中：等一下再量一次，還在的才算
        await sleep(1500)
        const again = await measure()
        const keep = new Set(again.problems.map((p) => `${p.a}|${p.b}|${p.what}`))
        r = { ...r, problems: r.problems.filter((p) => keep.has(`${p.a}|${p.b}|${p.what}`)) }
      }
      n++
      const shot = `${String(n).padStart(2, '0')}-${st.phase ?? 'screen'}${st.sig.endsWith('N') ? '-等下一步' : ''}.png`
      await page.screenshot({ path: path.join(dir, shot) })
      for (const p of r.problems) found.push({ shot, ...p })
      log.push(`${shot}：${r.problems.length ? r.problems.map(problemLine).join('；') : '沒有遮擋'}`)
      if (s.until?.(st) || st.end) break
    }
    if (s.still && n >= 1) break
    if (stable >= 2) {
      const mv = await page.evaluate(nextMove).catch(() => null)
      if (mv) {
        stuck = 0
        if (mv.kind === 'drag') await drag(cdp, mv.pts)
        else
          for (const p of mv.pts) {
            await tap(cdp, p)
            await sleep(500)
          }
        await sleep(mv.kind === 'drag' ? 900 : 700)
        continue
      }
      // 沒有可以點的：多半在等示範、念題目、自動往下；太久沒變就記下來
      if (++stuck === 60) log.push(`卡在 ${st.phase ?? '?'} 30 秒沒有可以點的`)
    }
    await sleep(500)
  }
  await ctx.close()
  fs.writeFileSync(path.join(dir, 'log.txt'), log.join('\n') + '\n')
  return { name: s.name, shots: n, found, log }
}

// ── 開 vite、跑全部 ───────────────────────────────────────────

try {
  await fetch(`http://localhost:${PORT}/`)
  console.log(`埠 ${PORT} 已經有程式在用：換 OVERLAP_AUDIT_PORT 再跑`)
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
let code = 1
try {
  for (let i = 0; i < 240; i++) {
    try {
      if ((await fetch(`http://localhost:${PORT}/dodo-adventure/`)).ok) break
    } catch {
      /* 還沒起來 */
    }
    await sleep(500)
  }
  fs.mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ args: ['--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--autoplay-policy=no-user-gesture-required'] })
  // 先開一次讓 vite 打包好依賴
  {
    const p = await browser.newPage()
    await p.goto(`http://localhost:${PORT}/dodo-adventure/`, { timeout: 180_000 })
    await p.waitForSelector('.scene', { timeout: 180_000 })
    await p.close()
  }
  const queue = [...SCENES]
  const results = []
  await Promise.all(
    Array.from({ length: Math.min(JOBS, queue.length) }, async () => {
      while (queue.length) {
        const s = queue.shift()
        const t = Date.now()
        try {
          const r = await run(browser, s)
          results.push(r)
          console.log(`${r.found.length ? '✗' : '✓'} ${s.name}：${r.shots} 個畫面，遮擋 ${r.found.length} 個（${Math.round((Date.now() - t) / 1000)} 秒）`)
        } catch (e) {
          results.push({ name: s.name, shots: 0, found: [], log: [`跑不完：${e.message}`] })
          console.log(`? ${s.name}：跑不完 ${e.message.split('\n')[0]}`)
        }
      }
    }),
  )
  await browser.close()
  results.sort((a, b) => SCENES.findIndex((s) => s.name === a.name) - SCENES.findIndex((s) => s.name === b.name))
  const md = [`# 不重疊稽核（${phone ? '手機直式 390×844' : '平板 1200×786'}）`, '', `${new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}，${results.reduce((n, r) => n + r.shots, 0)} 個畫面。`, '']
  for (const r of results) {
    md.push(`## ${r.name}（${r.shots} 個畫面，遮擋 ${r.found.length} 個）`, '')
    const seen = new Set()
    for (const p of r.found) {
      const k = `${p.a}|${p.b}|${p.what}`
      if (seen.has(k)) continue
      seen.add(k)
      md.push(`- ${p.shot}：${problemLine(p)}`)
    }
    for (const l of r.log.filter((l) => /卡在|跑不完|讀不到/.test(l))) md.push(`- ⚠ ${l}`)
    md.push('')
  }
  fs.writeFileSync(path.join(OUT, '報告.md'), md.join('\n'))
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results.map((r) => ({ name: r.name, shots: r.shots, found: r.found })), null, 1))
  const total = results.reduce((n, r) => n + r.found.length, 0)
  console.log(`共 ${results.reduce((n, r) => n + r.shots, 0)} 個畫面，遮擋 ${total} 個；報告：${path.join(OUT, '報告.md')}`)
  code = 0
} finally {
  kill()
}
process.exit(code)
