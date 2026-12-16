#!/usr/bin/env node
// 去拿你的恐龍來（T-194）在真的 App 裡檢查（平板橫向 1200×786，觸控；手機直式 375×812 只看不跑版）：
//   1. 數學課今天第一堂：開場請他拿玩具（空箱子、兩張大圖、第一次手指著「拿來了」）；不壓到返回鍵、字幕、陪玩小字、家長入口、波波；
//      60 秒（測試縮成 4 秒，localStorage dodo:toy-reask）沒點再請一次，之後一直等、不自己往下走；點「拿來了」才開場；記一筆 explore
//   2. 同一天第二堂（英文）：不再請
//   3. 減少動態：開場的圖、卡片、手都不動
//   4. 數學排玩具：第一次先示範；排一個點一格、點太多不算錯、最後一格亮了停住等大箭頭；記一筆 explore（點多了幾下）；返回一步回首頁
//   5. 英文開場：豆豆請，點畫面上的恐龍也能往下（接著認字母）；返回一步回首頁
//   6. 英文空中畫：豆豆先畫一次、再出「畫好了」；點了等大箭頭；玩一玩照舊 2 題（T-198）；減少動態時玩具不飛、線直接整個出來
//   7. 手機直式：開場、排玩具、空中畫都不超出畫面寬
// 量遮擋用 scripts/overlap/measure.mjs（T-177 的規則）；另外量「家長入口」（measure 不量它）和示範的手。
// 用法：node scripts/check-toy.mjs [--shots DIR]。最後一行「共 N 項，不合格 M 項」；不是 0 就以 1 結束。
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { measureOverlap, problemLine } from './overlap/measure.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const shots = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null
/** 只跑某幾段（除錯用）：--only 4,6 */
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',').map(Number) : null
const want = (k) => !only || only.includes(k)
const PORT = Number(process.env.TOY_CHECK_PORT || 4631)
const TABLET = { width: 1200, height: 786 }
const PHONE = { width: 375, height: 812 }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

try {
  await fetch(`http://localhost:${PORT}/`)
  console.log(`埠 ${PORT} 已經有程式在用：換 TOY_CHECK_PORT 再跑。共 0 項，不合格 1 項`)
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

/** 英文課的根、框（跟 check-overlap.mjs 的 EN 一樣） */
const EN = {
  root: '.en-lesson',
  ignore: ['.en-world', '.en-back', '.en-steps', '.en-host', '.en-coplay'],
  chrome: [
    { name: '星星列', sel: '.en-steps' },
    { name: '主持恐龍', sel: '.en-host svg' },
    { name: '陪玩提示', sel: '.en-coplay', text: true },
  ],
}

const results = []
const note = (name, ok, why = '') => {
  results.push({ name, ok, why })
  console.log(`${ok ? '✓' : '✗'} ${name}${why ? `：${why}` : ''}`)
}

async function open(browser, { viewport = TABLET, reduce = false, local = {}, kv = {}, go }) {
  const ctx = await browser.newContext({ viewport, hasTouch: true, serviceWorkers: 'block', locale: 'zh-TW', timezoneId: 'Asia/Taipei', reducedMotion: reduce ? 'reduce' : 'no-preference' })
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push(String(e)))
  await page.addInitScript((local) => {
    for (const [k, v] of Object.entries(local)) localStorage.setItem(k, v)
  }, { 'dodo:world': 'farm', 'dodo:toy-reask': '4000', ...local })
  await page.goto(base, { timeout: 180_000 })
  await page.waitForSelector('.scene', { timeout: 180_000 })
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
        tx.oncomplete = () => (rq.result.close(), res())
        tx.onerror = () => rej(tx.error)
      }
    })
  }, kv)
  await page.reload()
  await page.waitForSelector('.screen.home', { timeout: 60_000 })
  await page.waitForFunction(() => typeof window.__go === 'function', null, { timeout: 30_000 })
  await page.waitForTimeout(800)
  if (go) await page.evaluate((r) => window.__go(r), go)
  globalThis.__last = page
  return { ctx, page, errs }
}

/** 手指點一下（觸控） */
const tap = async (page, sel) => {
  const el = await page.waitForSelector(sel, { timeout: 20_000 })
  const b = await el.boundingBox()
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2)
}
/** 點「下一步」的大箭頭（剛出來的一下不收：等它站好，點到它消失為止） */
const tapNext = async (page) => {
  await page.waitForSelector('.next-step', { timeout: 60_000 })
  for (let i = 0; i < 6 && (await page.$('.next-step')); i++) {
    await sleep(1200)
    if (await page.$('.next-step')) await tap(page, '.next-step').catch(() => {})
  }
  await sleep(400)
}
const route = (page) => page.evaluate(() => import('/dodo-adventure/src/lib/nav.ts').then((m) => m.currentRoute().name)).catch(() => null)
const readDb = (page, store, key) =>
  page.evaluate(
    ({ store, key }) =>
      new Promise((res, rej) => {
        const rq = indexedDB.open('dodo-adventure')
        rq.onerror = () => rej(rq.error)
        rq.onsuccess = () => {
          const g = rq.result.transaction(store).objectStore(store)
          const r = key ? g.get(key) : g.getAll()
          r.onsuccess = () => (rq.result.close(), res(key ? r.result?.value : r.result))
          r.onerror = () => rej(r.error)
        }
      }),
    { store, key },
  )

/** 量一個樣子：T-177 的規則＋家長入口、手、字幕不壓到這一項的東西 */
async function look(page, name, opts = {}, own = '.toy-ask, .toy-line, .toy-draw') {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(250)
  const r = await page.evaluate(measureOverlap, opts)
  const extra = await page.evaluate((own) => {
    const out = []
    const R = (e) => e.getBoundingClientRect()
    const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2
    const vis = (e) => {
      for (let x = e; x && x !== document.documentElement; x = x.parentElement) {
        const cs = getComputedStyle(x)
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return false
      }
      return true
    }
    const mine = [...document.querySelectorAll(`${own.split(',').map((s) => `${s.trim()} button, ${s.trim()} .toy-want, ${s.trim()} .toy-draw-board`).join(', ')}`)].filter(vis)
    const fixed = [
      ['返回鍵', '[data-back]'],
      ['家長入口', '.parent-corner'],
      ['陪玩小字', '.coplay-hint'],
      ['字幕', '.subtitle .sub-pill'],
      ['主持恐龍', '.stage-host > svg, .stage-host > * > svg, .en-host svg'],
    ]
    for (const [fname, sel] of fixed)
      for (const f of [...document.querySelectorAll(sel)].filter(vis))
        for (const m of mine) if (hit(R(f), R(m))) out.push(`${fname} 壓到 ${m.getAttribute('aria-label') ?? m.className.baseVal ?? m.className}`)
    for (const m of mine) {
      const b = R(m)
      if (b.left < -1 || b.top < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1) out.push(`${m.getAttribute('aria-label') ?? m.className} 超出畫面`)
    }
    // 示範的手：可以蓋在它指的那一張上，不能壓到別的按鈕、返回鍵、陪玩小字、家長入口，也不能超出畫面
    for (const h of [...document.querySelectorAll('.toy-hand-layer .demo-hand svg')].filter(vis)) {
      const b = R(h)
      if (b.left < -1 || b.top < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1) out.push('示範的手超出畫面')
      for (const sel of ['[data-back]', '.parent-corner', '.coplay-hint', '[data-toy-pick="dino"]'])
        for (const f of [...document.querySelectorAll(sel)].filter(vis)) if (hit(b, R(f))) out.push(`示範的手壓到 ${sel}`)
    }
    return out
  }, own)
  if (shots) {
    fs.mkdirSync(shots, { recursive: true })
    await page.screenshot({ path: path.join(shots, `${name}.png`) })
  }
  const probs = [...r.problems.map(problemLine), ...extra]
  note(`${name}：不遮擋`, probs.length === 0, probs.join('；'))
}

/** 減少動態：這些東西在 ms 毫秒內不動（位置、大小） */
async function still(page, sel, ms = 900) {
  const at = () => page.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)].join(',') }).join('|'), sel)
  const a = await at()
  await sleep(ms)
  const b = await at()
  return { ok: !!a && a === b, a, b }
}

/** 手機直式：toy 的東西都在畫面寬度裡、沒有橫向捲動 */
async function fits(page, name) {
  const r = await page.evaluate(() => {
    const out = []
    if (document.scrollingElement.scrollWidth > innerWidth + 1) out.push(`橫向捲動 ${document.scrollingElement.scrollWidth}`)
    for (const e of document.querySelectorAll('.toy-ask button, .toy-want, .toy-line button, .toy-draw button, .toy-draw-board')) {
      const b = e.getBoundingClientRect()
      if (b.width < 1) continue
      if (b.left < -1 || b.right > innerWidth + 1) out.push(`${e.getAttribute('aria-label') ?? e.className.baseVal ?? e.className} 超出寬度（${Math.round(b.left)}～${Math.round(b.right)}）`)
    }
    return out
  })
  if (shots) await page.screenshot({ path: path.join(shots, `${name}.png`) })
  note(`${name}：不跑版`, r.length === 0, r.join('；'))
}

const todayKv = (subject, extra = {}) => ({ 'lesson.toy': { date: '@today', subject, kind: 'car', choice: 'toy', asks: 1, ...extra } })
const MATH_AT_GAME = { 'lesson:math': { next: 4, day: '@today', n: 3, mode: 'new', max: 3, part: 2, pv: 3, partId: 'game', asked: 0, missed: 0 } }
const EN_AT_PLAY = { 'lesson.english': { idx: 2, date: '@today', done: false, good: false, stage: 'play', round: 0, pv: 2, L: 'C' } }

let code = 1
try {
  for (let i = 0; i < 240; i++) {
    try {
      if ((await fetch(base)).ok) break
    } catch {
      /* 還沒起來 */
    }
    await sleep(500)
  }
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })

  // ── 1、2. 數學課今天第一堂：請、再請一次、一直等、點了才開場；第二堂英文不再請 ──
  if (want(1)) {
    const { ctx, page, errs } = await open(browser, { go: { name: 'lesson', subject: 'math' } })
    await page.waitForSelector('[data-toy-ask]', { timeout: 60_000 })
    note('數學課今天第一堂：開場請他拿玩具', true)
    const hand = await page.waitForSelector('.toy-hand-layer .demo-hand', { timeout: 15_000 }).catch(() => null)
    note('第一次請：手指著「拿來了」', !!hand)
    await sleep(600)
    await look(page, '數學開場-手指著拿來了', { phantomNext: false })
    const again = await page.waitForSelector('[data-toy-ask][data-asked="2"]', { timeout: 12_000 }).catch(() => null)
    note('沒點：再請一次（Where is your …, buddy?）', !!again)
    await sleep(900)
    await look(page, '數學開場-再請一次（字幕）', {})
    await sleep(4500)
    const waiting = (await page.$('[data-toy-ask]')) && !(await page.$('.ma-hero')) && (await route(page)) === 'lesson'
    note('再請過以後一直等，不自己往下走', !!waiting)
    await tap(page, '[data-toy-pick="toy"]')
    await page.waitForSelector('[data-toy-ask][data-choice="toy"]', { timeout: 5000 })
    const opened = await page.waitForSelector('.ma-hero', { timeout: 15_000 }).catch(() => null)
    note('點「拿來了」：Hi, car! 之後才開場（今天的數字）', !!opened)
    const kv = await readDb(page, 'kv', 'lesson.toy')
    note('記下今天請過了、選了真玩具', kv?.subject === 'math' && kv?.choice === 'toy', JSON.stringify(kv))
    const atts = (await readDb(page, 'attempts')).filter((a) => a.game === 'toy-bring')
    note('記一筆 explore（拿玩具）', atts.length === 1 && atts[0].phase === 'explore' && atts[0].station === 'math' && atts[0].metrics?.asked === 2, JSON.stringify(atts.map((a) => [a.phase, a.station, a.metrics])))
    // 第二堂：英文不再請
    await page.evaluate(() => window.__go({ name: 'home' }))
    await page.waitForSelector('.screen.home', { timeout: 15_000 })
    await sleep(800)
    await page.evaluate(() => window.__go({ name: 'lesson', subject: 'english' }))
    await page.waitForSelector('.en-lesson', { timeout: 30_000 })
    await sleep(4000)
    note('同一天第二堂（英文）：不再請', !(await page.$('[data-toy-ask]')))
    note('數學開場：沒有頁面錯誤', errs.length === 0, errs.join('；'))
    await ctx.close()
  }

  // ── 3. 減少動態：開場的圖、卡片、手都不動 ──
  if (want(3)) {
    const { ctx, page } = await open(browser, { reduce: true, go: { name: 'lesson', subject: 'math' } })
    await page.waitForSelector('.toy-hand-layer .demo-hand', { timeout: 60_000 })
    await sleep(800)
    const s = await still(page, '.toy-card, .toy-want-thing, .toy-hand-layer .demo-hand svg', 1200)
    note('減少動態：開場的圖、卡片、手都不動', s.ok, s.ok ? '' : `${s.a} → ${s.b}`)
    await ctx.close()
  }

  // ── 4. 數學排玩具 ──
  if (want(4)) {
    const { ctx, page, errs } = await open(browser, { kv: { ...MATH_AT_GAME, ...todayKv('math') }, go: { name: 'lesson', subject: 'math' } })
    // 接著上：開場說完停著等大箭頭
    await page.waitForSelector('.next-step', { timeout: 60_000 })
    note('同一天接著上的那一堂：不再請', !(await page.$('[data-toy-ask]')))
    await tapNext(page)
    await page.waitForSelector('[data-toy-line="3"]', { timeout: 20_000 })
    const demo = await page.waitForSelector('.toy-line .toy-hand-layer .demo-hand', { timeout: 15_000 }).catch(() => null)
    note('第一次排玩具：手先示範（點第一格）', !!demo)
    await page.waitForSelector('[data-toy-line][data-ready="1"]', { timeout: 20_000 })
    note('示範完格子收回去、換他（亮 0 格）', (await page.getAttribute('[data-toy-line]', 'data-lit')) === '0')
    await look(page, '數學排玩具-換他排', { phantomNext: true })
    for (let i = 0; i < 2; i++) {
      await tap(page, `[data-slot="${i}"]`)
      await sleep(700)
    }
    await look(page, '數學排玩具-排了兩個', { phantomNext: true })
    // 第 3 下點第一格（點哪一格都是亮下一格），再多點 2 下
    for (const s of [0, 2, 1]) {
      await tap(page, `[data-slot="${s}"]`)
      await sleep(250)
    }
    note('排一個點一格（點哪一格都算）：亮 3 格、點太多停在 3', (await page.getAttribute('[data-toy-line]', 'data-lit')) === '3')
    const next = await page.waitForSelector('.next-step', { timeout: 20_000 }).catch(() => null)
    note('最後一格亮了說 Three cars!，停住等大箭頭', !!next && !!(await page.$('[data-toy-line]')))
    await page.waitForSelector('.next-step-hand .demo-hand', { timeout: 8000 }).catch(() => null)
    await look(page, '數學排玩具-排好了等下一步', {})
    const atts = (await readDb(page, 'attempts')).filter((a) => a.game === 'toy-line')
    note('記一筆 explore（排玩具、點多了 2 下）', atts.length === 1 && atts[0].phase === 'explore' && atts[0].metrics?.extra === 2 && atts[0].itemId === '3', JSON.stringify(atts.map((a) => [a.phase, a.itemId, a.metrics])))
    const kv = await readDb(page, 'kv', 'lesson.toy')
    note('記下排過了（之後不再示範）', kv?.done === true && kv?.lined === true, JSON.stringify(kv))
    await tapNext(page)
    const game = await page.waitForSelector('[data-game-stage]', { timeout: 20_000 }).catch(() => null)
    note('點了大箭頭才開始玩一玩', !!game && !(await page.$('[data-toy-line]')))
    await tap(page, '[data-back]')
    await sleep(1500)
    note('返回一步回首頁', (await route(page)) === 'home')
    note('數學排玩具：沒有頁面錯誤', errs.length === 0, errs.join('；'))
    await ctx.close()
  }

  // ── 5. 英文開場：豆豆請；點畫面上的恐龍也能往下；返回一步回首頁 ──
  if (want(5)) {
    const { ctx, page, errs } = await open(browser, { go: { name: 'lesson', subject: 'english' } })
    await page.waitForSelector('.en-lesson[data-toy="ask"] [data-toy-ask]', { timeout: 60_000 })
    await page.waitForSelector('.toy-hand-layer .demo-hand', { timeout: 15_000 })
    await sleep(500)
    await look(page, '英文開場-手指著拿來了', EN)
    await tap(page, '[data-toy-pick="dino"]')
    const meet = await page.waitForFunction(() => { const e = document.querySelector('.en-lesson'); return e && e.dataset.phase === 'meet' && !e.dataset.toy }, null, { timeout: 15_000 }).catch(() => null)
    note('點畫面上的恐龍（Okay! Use my car!）也能往下：接著認字母', !!meet)
    const kv = await readDb(page, 'kv', 'lesson.toy')
    note('記下選了畫面上的', kv?.subject === 'english' && kv?.choice === 'dino', JSON.stringify(kv))
    await ctx.close()
    // 返回：開場請的時候按返回，一步回首頁；同一天回來不再請
    const o = await open(browser, { go: { name: 'lesson', subject: 'english' } })
    await o.page.waitForSelector('[data-toy-ask]', { timeout: 60_000 })
    await sleep(800)
    await tap(o.page, '[data-back]')
    await sleep(1500)
    note('開場請的時候按返回：一步回首頁', (await route(o.page)) === 'home')
    await o.page.evaluate(() => window.__go({ name: 'lesson', subject: 'english' }))
    await o.page.waitForSelector('.en-lesson', { timeout: 30_000 })
    await sleep(3500)
    note('同一天回來：不再請', !(await o.page.$('[data-toy-ask]')))
    note('英文開場：沒有頁面錯誤', errs.length === 0 && o.errs.length === 0, [...errs, ...o.errs].join('；'))
    await o.ctx.close()
  }

  // ── 6. 英文空中畫 ──
  if (want(6)) {
    const { ctx, page, errs } = await open(browser, { local: { 'dodo:en-quiz': 'bubbles' }, kv: { ...EN_AT_PLAY, ...todayKv('english') }, go: { name: 'lesson', subject: 'english' } })
    await page.waitForSelector('[data-toy-draw="C"][data-phase="watch"]', { timeout: 60_000 })
    await sleep(1200)
    const moving = await still(page, '.toy-draw-toy', 500)
    note('先教：豆豆拿玩具沿著 C 飛一次', !moving.ok)
    await look(page, '英文空中畫-豆豆畫給他看', { ...EN, phantomNext: true })
    await page.waitForSelector('[data-toy-draw][data-phase="you"] [data-toy-drew]', { timeout: 20_000 })
    await sleep(800)
    await look(page, '英文空中畫-換他畫（畫好了）', { ...EN, phantomNext: true })
    await tap(page, '[data-toy-drew]')
    const next = await page.waitForSelector('.next-step', { timeout: 15_000 }).catch(() => null)
    note('點「畫好了」：Great drawing, buddy! 停住等大箭頭', !!next)
    await page.waitForSelector('.next-step-hand .demo-hand', { timeout: 8000 }).catch(() => null)
    await look(page, '英文空中畫-畫好了等下一步', EN)
    const atts = (await readDb(page, 'attempts')).filter((a) => a.game === 'toy-draw')
    note('記一筆 explore（空中畫 C）', atts.length === 1 && atts[0].phase === 'explore' && atts[0].itemId === 'C', JSON.stringify(atts.map((a) => [a.phase, a.itemId])))
    await tapNext(page)
    // T-198：T-197 已經縮成 2 題，用真玩具那一堂不再疊加少一題（以前這裡量「只剩 1 題」）
    const two = await page.waitForSelector('.en-steps .is-quiz[data-total="2"]', { timeout: 20_000 }).catch(() => null)
    note('玩一玩照舊 2 題（不跟 T-197 疊加少一題）', !!two)
    note('英文空中畫：沒有頁面錯誤', errs.length === 0, errs.join('；'))
    await ctx.close()
  }
  if (want(6)) {
    const { ctx, page } = await open(browser, { reduce: true, kv: { ...EN_AT_PLAY, ...todayKv('english') }, go: { name: 'lesson', subject: 'english' } })
    await page.waitForSelector('[data-toy-draw="C"][data-phase="watch"]', { timeout: 60_000 })
    await sleep(700)
    const s = await still(page, '.toy-draw-toy, .toy-draw-board', 1200)
    const full = await page.evaluate(() => [...document.querySelectorAll('.toy-draw-trail')].every((p) => Number(p.getAttribute('stroke-dashoffset')) === 0))
    note('減少動態：玩具不飛、C 的線直接整個出來', s.ok && full, s.ok ? '' : `${s.a} → ${s.b}`)
    await ctx.close()
  }

  // ── 7. 手機直式 ──
  if (want(7)) {
    const a = await open(browser, { viewport: PHONE, go: { name: 'lesson', subject: 'math' } })
    await a.page.waitForSelector('[data-toy-ask]', { timeout: 60_000 })
    await sleep(1200)
    await fits(a.page, '手機直式-數學開場')
    await a.ctx.close()
    const b = await open(browser, { viewport: PHONE, kv: { ...EN_AT_PLAY, ...todayKv('english') }, go: { name: 'lesson', subject: 'english' } })
    await b.page.waitForSelector('[data-toy-draw] [data-toy-drew]', { timeout: 60_000 })
    await sleep(800)
    await fits(b.page, '手機直式-英文空中畫')
    await b.ctx.close()
    // 今天的數字 5（排最多的那一天）：平板量遮擋、手機看寬度
    const five = { 'lesson:math': { ...MATH_AT_GAME['lesson:math'], next: 6, n: 5, max: 5 } }
    const t = await open(browser, { kv: { ...five, ...todayKv('math', { lined: true }) }, go: { name: 'lesson', subject: 'math' } })
    await tapNext(t.page)
    await t.page.waitForSelector('[data-toy-line="5"][data-ready="1"]', { timeout: 30_000 })
    for (let i = 0; i < 4; i++) {
      await tap(t.page, `[data-slot="${i}"]`)
      await sleep(600)
    }
    await look(t.page, '數學排玩具-今天的數字5', { phantomNext: true })
    await t.ctx.close()
    const c = await open(browser, { viewport: PHONE, kv: { ...five, ...todayKv('math', { lined: true }) }, go: { name: 'lesson', subject: 'math' } })
    await tapNext(c.page)
    await c.page.waitForSelector('[data-toy-line][data-ready="1"]', { timeout: 30_000 })
    note('排過以後：不再示範', !(await c.page.$('.toy-line .toy-hand-layer .demo-hand')))
    await fits(c.page, '手機直式-數學排玩具')
    await c.ctx.close()
  }
  await browser.close()
  const bad = results.filter((r) => !r.ok)
  console.log(`去拿你的恐龍來（平板 1200×786、手機直式）共 ${results.length} 項，不合格 ${bad.length} 項`)
  code = bad.length ? 1 : 0
} catch (e) {
  if (shots) await globalThis.__last?.screenshot({ path: path.join(shots, '停下來的地方.png') }).catch(() => {})
  console.log(`✗ 檢查跑到一半停了：${String(e?.message ?? e).split('\n')[0]}`)
  console.log(`去拿你的恐龍來（平板 1200×786、手機直式）共 ${results.length} 項，不合格 ${results.filter((r) => !r.ok).length + 1} 項`)
} finally {
  kill()
}
process.exit(code)
