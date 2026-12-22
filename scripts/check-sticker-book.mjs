#!/usr/bin/env node
// 貼紙本改回格子（T-201，家長 2026-12-22：他只喜歡貼紙本，而且喜歡舊版「點進去就看到所有貼紙」；貼貼樂同一天取消）在真的 App 裡檢查。
// 平板橫向 1200×786（TCL NXTPAPER 11 Plus）、手機直式 390×844，用觸控點：
//   1. 從首頁點貼紙板，第一個畫面就是全部貼紙的格子，一張不少、最新的在最前面；
//      上一次打開以後才拿到的排最前面、亮一下（data-fresh），只亮這一次；最新那張亮著、手指示範點它；點一張會動、有波紋；
//      照著點亮的那張，星星盒多一顆星。
//   2. 平板：每張貼紙 ≥ 2 公分（90 px，準則 NAV-1 的 2 公分）、沒有左右捲；星星盒在返回鍵下面、豆豆上面，一格都沒被擠出去；
//      返回鍵點一下回首頁。
//   3. 平板裡還留著 T-187 貼貼樂的舊資料（kv 的 stickerPlay）：打開不會出錯、貼紙一張不少；
//      重置學習進度（lib/reset.ts 的 wipeLocal）之後舊資料清掉、貼紙本是空的那一頁、不會出錯。
//   4. 手機直式：格子不跑版（沒有左右捲、貼紙都在本子裡）。
//   5. 空的貼紙本照舊：三張剪影、三堂課的門。
// 用法：node scripts/check-sticker-book.mjs [--shots DIR]
// 結果最後一行：「共 N 項，不合格 M 項」；不是 0 就以 1 結束（npm run verify 的「貼紙本格子」）。
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'
import { startVite } from './devserver/start.mjs'

const args = process.argv.slice(2)
const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null)
const shots = opt('--shots')
if (shots) fs.mkdirSync(shots, { recursive: true })
const TABLET = { width: 1200, height: 786 }
const PHONE = { width: 390, height: 844 }
/** 2 公分（平板上約 90 CSS px，ui.css 的返回鍵也是照這個） */
const CM2 = 90
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const vite = await startVite({ name: 'sticker-book', portEnv: 'STICKER_BOOK_PORT', tail: '共 ? 項，不合格 ? 項' })
const base = `${vite.origin}/dodo-adventure/`

const results = []
const check = (name, pass, detail = '') => {
  results.push({ name, pass })
  console.log(`${pass ? '✓' : '✗'} ${name}${detail ? `：${detail}` : ''}`)
}

const WHY = { round: 1, learn: 0, fix: 0, level: 0 }
const T0 = 1765000000000
const ARTS = ['t-rex', 'rocket', 'lion', 'strawberry', 'rainbow', 'dolphin', 'fire-engine', 'teddy-bear', 'butterfly', 'bus', 'sauropod', 'police-car', 'penguin', 'tractor']
/** 14 張（舊 → 新）；最新的 3 張是上一次打開以後才拿到的 */
const LOG = ARTS.map((art, i) => ({ id: `bk-${i}`, ts: T0 + i * 3_600_000, date: '2026-12-01', kind: 'sticker', art, seed: 500 + i * 13, why: WHY }))
const NEW = LOG.slice(-3).map((m) => m.id)
/** 上一次打開貼紙本時看到的最新那一張（localStorage 的 dodo.stickerBook.seen） */
const SEEN = LOG[LOG.length - 4].ts
/** T-187 貼貼樂留在平板上的舊資料：貼紙貼在場景上的位置（T-201 起沒有人讀它） */
const OLD_PLAY = {
  v: 1,
  placed: [
    { key: 'bk-0', scene: 'dino', x: 0.3, y: 0.62, z: 1, at: T0 },
    { key: 'bk-4', scene: 'beach', x: 0.66, y: 0.5, z: 2, at: T0 },
  ],
  known: LOG.map((m) => m.id),
  scene: 'beach',
}

/** 開一個分頁，寫進 n 張貼紙（n = 0：空的貼紙本）和舊的貼貼樂資料，停在首頁 */
async function open(browser, viewport, { n = LOG.length } = {}) {
  const ctx = await browser.newContext({ viewport, hasTouch: true, serviceWorkers: 'block', locale: 'zh-TW', timezoneId: 'Asia/Taipei' })
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push(String(e)))
  await page.goto(base, { timeout: 180_000 })
  await page.waitForSelector('.scene', { timeout: 120_000 })
  await page.evaluate(
    async ({ log, old, seen }) => {
      await new Promise((res, rej) => {
        const rq = indexedDB.open('dodo-adventure')
        rq.onerror = () => rej(rq.error)
        rq.onsuccess = () => {
          const db = rq.result
          const tx = db.transaction('kv', 'readwrite')
          const st = tx.objectStore('kv')
          st.put({ key: 'settings', value: { freePlay: 'always', eyeBreakEvery: 60, dailyMinutes: 240, defaultsV: 5 } })
          st.put({ key: 'achieve', value: { v: 2, best: {}, fixes: 0, picks: [], card: { stars: 0, why: { round: 0, learn: 0, fix: 0, level: 0 }, feature: { art: 't-rex', seed: 1 } }, log, seen: log.map((m) => m.id), since: 0 } })
          if (old) st.put({ key: 'stickerPlay', value: old })
          tx.oncomplete = () => {
            db.close()
            res()
          }
          tx.onerror = () => rej(tx.error)
        }
      })
      localStorage.setItem('dodo.stickerBook.seen', String(seen))
      sessionStorage.setItem('dodo.resume', 'home')
    },
    { log: LOG.slice(0, n), old: n ? OLD_PLAY : null, seen: SEEN },
  )
  await page.reload()
  await page.waitForSelector('.screen.home [data-door="stickers"]', { timeout: 120_000 })
  await page.evaluate(() => document.fonts.ready)
  await sleep(1200)
  return { ctx, page, errs }
}

const route = (page) => page.evaluate(async () => (await import('/dodo-adventure/src/lib/nav.ts')).currentRoute().name)
/** 最上面那一層畫面（轉場時舊的那層還在下面） */
const TOP = `[...document.querySelectorAll('.scene')].filter((e) => !e.inert).pop()`

async function tapEl(page, sel) {
  const box = await page.evaluate(
    ([sel, TOP]) => {
      const root = eval(TOP) ?? document
      const e = root.querySelector(sel)
      if (!e) return null
      const r = e.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    },
    [sel, TOP],
  )
  if (!box) return false
  await page.touchscreen.tap(box.x, box.y)
  return true
}

async function waitRoute(page, name, ms = 5000) {
  for (let t = 0; t < ms; t += 200) {
    if ((await route(page)) === name) return true
    await sleep(200)
  }
  return false
}

/** 從首頁點貼紙板進貼紙本 */
async function enter(page) {
  await tapEl(page, '[data-door="stickers"]')
  const ok = await waitRoute(page, 'stickers')
  await sleep(1600)
  return ok
}

/** 畫面量一量：格子、返回鍵、星星盒、豆豆、本子的框；有沒有左右捲 */
const measure = (page) =>
  page.evaluate((TOP) => {
    const root = eval(TOP)
    const box = (e) => {
      if (!e) return null
      const r = e.getBoundingClientRect()
      return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }
    }
    const shown = (e) => !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0
    const scroll = root.querySelector('.sb-scroll')
    return {
      grid: !!root.querySelector('.sb-grid'),
      empty: !!root.querySelector('.sticker-book.is-empty'),
      items: [...root.querySelectorAll('.sb-item')].map((e) => ({ key: e.dataset.sticker, ts: Number(e.dataset.ts), fresh: e.dataset.fresh === '1', ...box(e), art: box(e.querySelector('.sb-sticker')) })),
      back: box(root.querySelector('.back-btn')),
      tray: shown(root.querySelector('.sb-tray')) ? box(root.querySelector('.sb-tray')) : null,
      traySlots: [...root.querySelectorAll('.sb-tray-slot')].map(box),
      trayOn: root.querySelectorAll('.sb-tray-slot.is-on').length,
      host: shown(root.querySelector('.sb-host')) ? box(root.querySelector('.sb-host svg')) : null,
      album: box(root.querySelector('.sb-album')),
      glow: [...root.querySelectorAll('.sb-slot')].findIndex((s) => !!s.querySelector('.sb-new')),
      ghosts: root.querySelectorAll('.sb-ghost').length,
      doors: root.querySelectorAll('[data-go]').length,
      pageX: document.scrollingElement.scrollWidth - innerWidth,
      gridX: scroll ? scroll.scrollWidth - scroll.clientWidth : 0,
      wide: scroll ? [...scroll.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().right > scroll.getBoundingClientRect().right + 0.5).slice(0, 3).map((e) => `${e.className?.baseVal ?? e.className}`) : [],
      vw: innerWidth,
      vh: innerHeight,
    }
  }, TOP)

const hit = (a, b, pad = 0) => !!a && !!b && a.l < b.r - pad && b.l < a.r - pad && a.t < b.b - pad && b.t < a.b - pad
const kvHas = (page, key) =>
  page.evaluate(
    (key) =>
      new Promise((res) => {
        const rq = indexedDB.open('dodo-adventure')
        rq.onsuccess = () => {
          const g = rq.result.transaction('kv').objectStore('kv').get(key)
          g.onsuccess = () => {
            rq.result.close()
            res(g.result != null)
          }
        }
      }),
    key,
  )

let code = 1
try {
  const browser = await chromium.launch()

  // ── 平板 ──
  const a = await open(browser, TABLET)
  const p = a.page
  const inBook = await enter(p)
  let m = await measure(p)
  check('從首頁點貼紙板：第一個畫面就是全部貼紙的格子', inBook && m.grid, `路由 ${await route(p)}`)
  check('平板裡留著貼貼樂的舊資料（stickerPlay）：打開不會出錯', (await kvHas(p, 'stickerPlay')) && !a.errs.length, a.errs.join(' | '))
  const keys = m.items.map((x) => x.key)
  const newest = m.items.every((x, i) => !i || m.items[i - 1].ts >= x.ts)
  check(`一張不少（${LOG.length} 張）、最新的在最前面`, m.items.length === LOG.length && new Set(keys).size === LOG.length && newest && keys[0] === `bk-${LOG.length - 1}`, `${m.items.length} 張，第一張 ${keys[0]}`)
  const fresh = m.items.filter((x) => x.fresh).map((x) => x.key)
  check('新拿到的 3 張排最前面、亮一下', fresh.length === 3 && fresh.every((k) => NEW.includes(k)) && keys.slice(0, 3).every((k) => fresh.includes(k)), fresh.join(','))
  check('最新的那張亮著', m.glow === 0, `第 ${m.glow + 1} 張亮`)
  const small = m.items.filter((x) => x.w < CM2 || x.h < CM2 || (x.art && x.art.w < CM2))
  check('平板：每張貼紙 ≥ 2 公分（90 px）', !small.length, `最小 ${Math.round(Math.min(...m.items.map((x) => Math.min(x.w, x.art?.w ?? x.w))))} px`)
  check('平板：沒有左右捲（整頁、本子）', m.pageX <= 0 && m.gridX <= 0, `整頁 ${m.pageX}、本子 ${m.gridX}`)
  const trayIn = m.traySlots.length === 5 && m.traySlots.every((s) => s.t >= (m.back?.b ?? 0) && s.b <= (m.host?.t ?? m.vh)) && !hit(m.tray, m.album)
  check('平板：星星盒在返回鍵下面、豆豆上面，一格都沒被擠出去、不壓到本子', trayIn, `${m.traySlots.length} 格`)
  // 示範：手指過來點最新那張（等豆豆說完介紹那句）
  let demos = 0
  for (let i = 0; i < 40 && !demos; i++) {
    demos = await p.evaluate((TOP) => Number(eval(TOP).querySelector('.sb-item')?.dataset.demos ?? 0), TOP)
    if (!demos) await sleep(250)
  }
  check('一進來：示範的手指點最新那張', demos > 0, `示範 ${demos} 次`)
  if (shots) await p.screenshot({ path: path.join(shots, '01-平板-貼紙本格子.png') })
  // 點別張：會動、有波紋
  await sleep(2500)
  await tapEl(p, '.sb-slot:nth-child(2) .sb-item')
  await sleep(250)
  const tapped = await p.evaluate((TOP) => {
    const e = eval(TOP).querySelector('.sb-slot:nth-child(2) .sb-item')
    return { move: e?.dataset.move ?? '', ring: !!e?.querySelector('.sb-ring') }
  }, TOP)
  check('點一張貼紙：會動、有波紋', !!tapped.move && tapped.ring, `動作 ${tapped.move}`)
  await sleep(1500)
  // 照著點亮的那一張：星星盒多一顆星
  m = await measure(p)
  const before = m.trayOn
  const g = m.glow
  if (g >= 0) await tapEl(p, `.sb-slot:nth-child(${g + 1}) .sb-item`)
  await sleep(1400)
  m = await measure(p)
  check('點亮的那一張：星星盒多一顆星', g >= 0 && m.trayOn > before, `第 ${g + 1} 張，${before} → ${m.trayOn}`)
  if (shots) await p.screenshot({ path: path.join(shots, '02-平板-點了幾張.png') })
  // 返回鍵一步回首頁；再進來新拿到的不再亮
  await tapEl(p, '.back-btn')
  check('返回鍵點一下：回首頁', await waitRoute(p, 'home'), `路由 ${await route(p)}`)
  await sleep(1200)
  await enter(p)
  m = await measure(p)
  check('再進來：新拿到的不再亮（只亮一次）', m.grid && m.items.length === LOG.length && m.items.every((x) => !x.fresh))
  // 重置學習進度：舊的貼貼樂資料跟著清掉，貼紙本是空的那一頁
  await p.evaluate(async () => {
    const r = await import('/dodo-adventure/src/lib/reset.ts')
    await r.wipeLocal({ keepDrawings: true })
    sessionStorage.setItem('dodo.resume', 'home')
  })
  await p.reload()
  await p.waitForSelector('.screen.home [data-door="stickers"]', { timeout: 120_000 })
  await sleep(1200)
  await enter(p)
  m = await measure(p)
  check('重置學習進度之後：舊的貼貼樂資料清掉、貼紙本是空的那一頁、不會出錯', !(await kvHas(p, 'stickerPlay')) && m.empty && !m.grid && !a.errs.length, a.errs.join(' | '))
  for (const e of a.errs) check('平板：頁面沒有錯誤', false, e)
  await a.ctx.close()

  // ── 手機直式 ──
  const b = await open(browser, PHONE)
  await enter(b.page)
  // 新拿到的彈出來、亮光（約 2.7 秒）都做完了再量
  await sleep(2000)
  m = await measure(b.page)
  const inside = m.items.every((x) => x.l >= (m.album?.l ?? 0) - 1 && x.r <= (m.album?.r ?? m.vw) + 1)
  check('手機直式：格子不跑版（沒有左右捲、貼紙都在本子裡）', m.grid && m.pageX <= 0 && m.gridX <= 0 && inside, `整頁 ${m.pageX}、本子 ${m.gridX}${m.wide.length ? `（${m.wide.join('、')}）` : ''}`)
  if (shots) await b.page.screenshot({ path: path.join(shots, '03-手機-貼紙本格子.png') })
  for (const e of b.errs) check('手機：頁面沒有錯誤', false, e)
  await b.ctx.close()

  // ── 空的貼紙本 ──
  const c = await open(browser, TABLET, { n: 0 })
  await enter(c.page)
  m = await measure(c.page)
  check('空的貼紙本照舊：三張剪影、三堂課的門', m.empty && m.ghosts === 3 && m.doors === 3 && !m.grid, `剪影 ${m.ghosts}、門 ${m.doors}`)
  if (shots) await c.page.screenshot({ path: path.join(shots, '04-平板-空的貼紙本.png') })
  const d = await open(browser, PHONE, { n: 0 })
  await enter(d.page)
  m = await measure(d.page)
  check('手機直式：空的貼紙本不跑版', m.empty && m.pageX <= 0, `${m.pageX}`)
  if (shots) await d.page.screenshot({ path: path.join(shots, '05-手機-空的貼紙本.png') })
  for (const e of [...c.errs, ...d.errs]) check('空的貼紙本：頁面沒有錯誤', false, e)
  await c.ctx.close()
  await d.ctx.close()

  await browser.close()
  const bad = results.filter((x) => !x.pass).length
  console.log(`貼紙本格子（平板 1200×786、手機直式）：共 ${results.length} 項，不合格 ${bad} 項`)
  code = bad ? 1 : 0
} finally {
  vite.kill()
}
process.exit(code)
