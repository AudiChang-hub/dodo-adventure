#!/usr/bin/env node
// 首頁的朋友格子（T-201 的貼紙格子，T-203 搬到首頁；家長 2026-12-22：他只喜歡貼紙本，喜歡「一打開就看到所有貼紙」）在真的 App 裡檢查。
// 平板橫向 1200×786（TCL NXTPAPER 11 Plus）、手機直式 390×844，用觸控點：
//   1. 打開 App 第一個畫面就是全部朋友的格子，一張不少、最新的在最前面；
//      上一次打開以後才拿到的排最前面、亮一下（data-fresh），只亮這一次；今天的朋友認識完了，最新那張亮著、手指示範點它；
//      點一張永遠是純玩：會動、有波紋、不換畫面，旁邊冒出「一起玩」的小拼圖，點拼圖才進朋友卡；照著點亮的那張，星星盒多一顆星。
//   2. 平板：每張貼紙 ≥ 2 公分（90 px，準則 NAV-1 的 2 公分）、沒有左右捲；星星盒一格都沒被擠出去、不壓到格子和左欄的門。
//   3. 今天的朋友還沒認識完：格子不亮、手指不過來（先看今天的蛋、今天的朋友），他自己點了才開始亮。
//   4. 平板裡還留著 T-187 貼貼樂的舊資料（kv 的 stickerPlay）：打開不會出錯、貼紙一張不少；
//      重置學習進度（lib/reset.ts 的 wipeLocal）之後舊資料清掉、一位朋友都沒有的首頁有今天的蛋、不會出錯。
//   5. 手機直式：格子不跑版（沒有左右捲、貼紙都在格子裡）。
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

/** 開一個分頁，寫進 n 張貼紙（n = 0：一位朋友都沒有）和舊的貼貼樂資料，停在首頁；met：今天的朋友認識完了；egg：今天的蛋還沒孵 */
async function open(browser, viewport, { n = LOG.length, met = true, egg = false } = {}) {
  const ctx = await browser.newContext({ viewport, hasTouch: true, serviceWorkers: 'block', locale: 'zh-TW', timezoneId: 'Asia/Taipei' })
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push(String(e)))
  await page.goto(base, { timeout: 180_000 })
  await page.waitForSelector('.scene', { timeout: 120_000 })
  await page.evaluate(
    async ({ log, old, seen, met, egg }) => {
      const { today } = await import('/dodo-adventure/src/lib/db.ts')
      await new Promise((res, rej) => {
        const rq = indexedDB.open('dodo-adventure')
        rq.onerror = () => rej(rq.error)
        rq.onsuccess = () => {
          const db = rq.result
          const tx = db.transaction('kv', 'readwrite')
          const st = tx.objectStore('kv')
          st.put({ key: 'settings', value: { freePlay: 'always', eyeBreakEvery: 60, dailyMinutes: 240, defaultsV: 5 } })
          st.put({ key: 'achieve', value: { v: 2, best: {}, fixes: 0, picks: [], card: { stars: 0, why: { round: 0, learn: 0, fix: 0, level: 0 }, feature: { art: 't-rex', seed: 1 } }, log, seen: log.map((m) => m.id), since: 0 } })
          const last = log[log.length - 1]
          if (egg) st.delete('friend.today')
          else if (last) st.put({ key: 'friend.today', value: { date: today(), art: last.art, seed: last.seed, L: 'T', word: 'tractor', id: last.id, seg: met ? 'done' : 'en' } })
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
    { log: LOG.slice(0, n), old: n ? OLD_PLAY : null, seen: SEEN, met, egg },
  )
  await page.reload()
  await page.waitForSelector('.screen.home .fh-book > *', { timeout: 120_000 })
  await page.evaluate(() => document.fonts.ready)
  await sleep(1600)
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

/** 畫面量一量：格子、星星盒、左欄、格子的框；有沒有左右捲 */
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
      empty: !!root.querySelector('.fh-empty'),
      egg: !!root.querySelector('.fh-egg'),
      items: [...root.querySelectorAll('.sb-item')].map((e) => ({ key: e.dataset.sticker, ts: Number(e.dataset.ts), fresh: e.dataset.fresh === '1', ...box(e), art: box(e.querySelector('.sb-sticker')) })),
      side: [...root.querySelectorAll('.fh-today, .fh-door')].map(box),
      tray: shown(root.querySelector('.sb-tray')) ? box(root.querySelector('.sb-tray')) : null,
      traySlots: [...root.querySelectorAll('.sb-tray-slot')].map(box),
      trayOn: root.querySelectorAll('.sb-tray-slot.is-on').length,
      album: box(root.querySelector('.sb-album')),
      glow: [...root.querySelectorAll('.sb-slot')].findIndex((s) => !!s.querySelector('.sb-new')),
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

/** 平板：今天的朋友認識完了 */
async function tablet(browser) {
  const { ctx, page: p, errs } = await open(browser, TABLET)
  let m = await measure(p)
  check('打開 App 第一個畫面就是全部朋友的格子', (await route(p)) === 'home' && m.grid, `路由 ${await route(p)}`)
  check('平板裡留著貼貼樂的舊資料（stickerPlay）：打開不會出錯', (await kvHas(p, 'stickerPlay')) && !errs.length, errs.join(' | '))
  const keys = m.items.map((x) => x.key)
  const newest = m.items.every((x, i) => !i || m.items[i - 1].ts >= x.ts)
  check(`一張不少（${LOG.length} 張）、最新的在最前面`, m.items.length === LOG.length && new Set(keys).size === LOG.length && newest && keys[0] === `bk-${LOG.length - 1}`, `${m.items.length} 張，第一張 ${keys[0]}`)
  const fresh = m.items.filter((x) => x.fresh).map((x) => x.key)
  check('新拿到的 3 張排最前面、亮一下', fresh.length === 3 && fresh.every((k) => NEW.includes(k)) && keys.slice(0, 3).every((k) => fresh.includes(k)), fresh.join(','))
  check('最新的那張亮著', m.glow === 0, `第 ${m.glow + 1} 張亮`)
  const small = m.items.filter((x) => x.w < CM2 || x.h < CM2 || (x.art && x.art.w < CM2))
  check('平板：每張貼紙 ≥ 2 公分（90 px）', !small.length, `最小 ${Math.round(Math.min(...m.items.map((x) => Math.min(x.w, x.art?.w ?? x.w))))} px`)
  check('平板：沒有左右捲（整頁、格子）', m.pageX <= 0 && m.gridX <= 0, `整頁 ${m.pageX}、格子 ${m.gridX}`)
  const trayIn = m.traySlots.length === 5 && m.traySlots.every((s) => s.l >= 0 && s.t >= 0 && s.r <= m.vw && s.b <= m.vh) && !hit(m.tray, m.album) && m.side.length === 4 && !m.side.some((d) => hit(m.tray, d))
  check('平板：星星盒一格都沒被擠出去、不壓到格子、今天的朋友和門', trayIn, `${m.traySlots.length} 格`)
  // 示範：招呼說完，手指過來點最新那張（音效解鎖了才有招呼：先點一下空白的地方）
  await p.touchscreen.tap(330, 20)
  let demos = 0
  for (let i = 0; i < 40 && !demos; i++) {
    demos = await p.evaluate((TOP) => Number(eval(TOP).querySelector('.sb-item')?.dataset.demos ?? 0), TOP)
    if (!demos) await sleep(250)
  }
  check('招呼說完：示範的手指點最新那張', demos > 0, `示範 ${demos} 次`)
  if (shots) await p.screenshot({ path: path.join(shots, '01-平板-朋友格子.png') })
  // 點別張：純玩（會動、有波紋、不換畫面），旁邊冒出「一起玩」的小拼圖
  await sleep(2500)
  await tapEl(p, '.sb-slot:nth-child(2) .sb-item')
  await sleep(250)
  const tapped = await p.evaluate((TOP) => {
    const e = eval(TOP).querySelector('.sb-slot:nth-child(2) .sb-item')
    return { move: e?.dataset.move ?? '', ring: !!e?.querySelector('.sb-ring') }
  }, TOP)
  check('點一張貼紙：會動、有波紋、停在首頁', !!tapped.move && tapped.ring && (await route(p)) === 'home', `動作 ${tapped.move}`)
  await sleep(1500)
  const tab = await p.evaluate((TOP) => {
    const all = [...eval(TOP).querySelectorAll('.fh-play-tab[data-play-tab]')]
    const r = all[0]?.getBoundingClientRect()
    return { n: all.length, slot: all[0]?.closest('.sb-slot')?.querySelector('.sb-item')?.dataset.sticker, w: r?.width ?? 0, h: r?.height ?? 0 }
  }, TOP)
  check('點過的那位旁邊冒出一個「一起玩」的小拼圖', tab.n === 1 && tab.slot === keys[1], `${tab.n} 個，在 ${tab.slot}，${Math.round(tab.w)}×${Math.round(tab.h)} px`)
  // 連點朋友的右下角（小拼圖冒出來的地方）：每一下都還是純玩，不會被帶進朋友卡；停一下，小拼圖才點得進去
  const corner = await p.evaluate((TOP) => {
    const r = eval(TOP).querySelector('.sb-slot:nth-child(4) .sb-item').getBoundingClientRect()
    return { x: r.right - 22, y: r.bottom - 22 }
  }, TOP)
  const moves = []
  for (let i = 0; i < 4; i++) {
    await p.touchscreen.tap(corner.x, corner.y)
    await sleep(300)
    moves.push(await p.evaluate((TOP) => eval(TOP).querySelector('.sb-slot:nth-child(4) .sb-item')?.dataset.move ?? '不見了', TOP))
  }
  await sleep(500)
  check('連點朋友的右下角 4 下：都是純玩，不會被帶進朋友卡', (await route(p)) === 'home', `路由 ${await route(p)}，動作 ${moves.join('、')}`)
  if ((await route(p)) !== 'home') {
    await p.evaluate(() => window.__go({ name: 'home' }))
    await sleep(1800)
  }
  // 照著點亮的那一張：星星盒多一顆星
  m = await measure(p)
  const before = m.trayOn
  const g = m.glow
  if (g >= 0) await tapEl(p, `.sb-slot:nth-child(${g + 1}) .sb-item`)
  await sleep(1400)
  m = await measure(p)
  check('點亮的那一張：星星盒多一顆星', g >= 0 && m.trayOn > before, `第 ${g + 1} 張，${before} → ${m.trayOn}`)
  if (shots) await p.screenshot({ path: path.join(shots, '02-平板-點了幾張.png') })
  // 點小拼圖：進那一位的朋友卡；返回一步回首頁，新拿到的不再亮
  const who = await p.evaluate((TOP) => eval(TOP).querySelector('.fh-play-tab[data-play-tab]')?.closest('.sb-slot')?.querySelector('.sb-item')?.dataset.sticker, TOP)
  await tapEl(p, '.fh-play-tab[data-play-tab]')
  const inCard = await waitRoute(p, 'friend-card')
  const key = await p.evaluate(async () => (await import('/dodo-adventure/src/lib/nav.ts')).currentRoute().key)
  check('點小拼圖：進那一位的朋友卡', inCard && !!who && key === who, `${key}`)
  await sleep(1600)
  await tapEl(p, '.back-btn')
  check('朋友卡返回鍵點一下：回首頁', await waitRoute(p, 'home'), `路由 ${await route(p)}`)
  await sleep(1600)
  m = await measure(p)
  check('再回首頁：新拿到的不再亮（只亮一次）', m.grid && m.items.length === LOG.length && m.items.every((x) => !x.fresh))
  // 重置學習進度：舊的貼貼樂資料跟著清掉，一位朋友都沒有，有今天的蛋
  await p.evaluate(async () => {
    const r = await import('/dodo-adventure/src/lib/reset.ts')
    await r.wipeLocal({ keepDrawings: true })
    sessionStorage.setItem('dodo.resume', 'home')
  })
  await p.reload()
  await p.waitForSelector('.screen.home .fh-egg', { timeout: 120_000 })
  await sleep(1200)
  m = await measure(p)
  check('重置學習進度之後：舊的貼貼樂資料清掉、沒有朋友的首頁有今天的蛋、不會出錯', !(await kvHas(p, 'stickerPlay')) && m.empty && m.egg && !m.grid && !errs.length, errs.join(' | '))
  if (shots) await p.screenshot({ path: path.join(shots, '04-平板-還沒有朋友.png') })
  for (const e of errs) check('平板：頁面沒有錯誤', false, e)
  await ctx.close()
}

/** 平板：今天的朋友還沒認識完 */
async function waiting(browser) {
  const { ctx, page: p, errs } = await open(browser, TABLET, { met: false })
  await p.touchscreen.tap(330, 20)
  await sleep(5000)
  let m = await measure(p)
  const quiet = await p.evaluate((TOP) => ({ demos: Number(eval(TOP).querySelector('.sb-item')?.dataset.demos ?? 0), hand: !!eval(TOP).querySelector('.sb-hand') }), TOP)
  check('今天的朋友還沒認識完：格子不亮、手指不過來', m.grid && m.glow === -1 && !quiet.demos && !quiet.hand, `亮第 ${m.glow + 1} 張、示範 ${quiet.demos} 次`)
  await tapEl(p, '.sb-slot:nth-child(3) .sb-item')
  await sleep(1200)
  m = await measure(p)
  check('還沒認識完也能點朋友玩，點了才開始亮下一張', m.glow >= 0 && m.trayOn === 1 && (await route(p)) === 'home', `亮第 ${m.glow + 1} 張、星星 ${m.trayOn}`)
  for (const e of errs) check('還沒認識完：頁面沒有錯誤', false, e)
  await ctx.close()
}

/** 平板：連敲今天的蛋（敲開以後手還沒停） */
async function eggMash(browser) {
  const { ctx, page: p, errs } = await open(browser, TABLET, { egg: true })
  const c = await p.evaluate((TOP) => {
    const r = eval(TOP).querySelector('.fh-egg').getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }, TOP)
  for (let i = 0; i < 7; i++) {
    await p.touchscreen.tap(c.x, c.y)
    await sleep(220)
  }
  await sleep(500)
  const born = await p.evaluate((TOP) => !!eval(TOP).querySelector('.fh-new'), TOP)
  check('連敲今天的蛋 7 下：孵出朋友、停在首頁看得到它，不會直接被帶進去', born && (await route(p)) === 'home', `路由 ${await route(p)}`)
  await sleep(1200)
  await tapEl(p, '.fh-new')
  check('停下來再點今天的朋友：進認識新朋友', await waitRoute(p, 'friend'), `路由 ${await route(p)}`)
  for (const e of errs) check('敲蛋：頁面沒有錯誤', false, e)
  await ctx.close()
}

/** 手機直式：有朋友、一位都沒有 */
async function phone(browser) {
  const b = await open(browser, PHONE)
  // 新拿到的彈出來、亮光（約 2.7 秒）都做完了再量
  await sleep(2000)
  let m = await measure(b.page)
  const inside = m.items.every((x) => x.l >= (m.album?.l ?? 0) - 1 && x.r <= (m.album?.r ?? m.vw) + 1)
  check('手機直式：格子不跑版（沒有左右捲、貼紙都在格子裡）', m.grid && m.pageX <= 0 && m.gridX <= 0 && inside, `整頁 ${m.pageX}、格子 ${m.gridX}${m.wide.length ? `（${m.wide.join('、')}）` : ''}`)
  if (shots) await b.page.screenshot({ path: path.join(shots, '03-手機-朋友格子.png') })
  await b.ctx.close()
  const d = await open(browser, PHONE, { n: 0 })
  m = await measure(d.page)
  check('手機直式：還沒有朋友的首頁不跑版、有今天的蛋', m.empty && m.egg && m.pageX <= 0, `${m.pageX}`)
  if (shots) await d.page.screenshot({ path: path.join(shots, '05-手機-還沒有朋友.png') })
  for (const e of [...b.errs, ...d.errs]) check('手機：頁面沒有錯誤', false, e)
  await d.ctx.close()
}

let code = 1
try {
  const browser = await chromium.launch()

  // 四段互不相干（各自的瀏覽器資料），一起跑
  await Promise.all([tablet(browser), waiting(browser), eggMash(browser), phone(browser)])

  await browser.close()
  const bad = results.filter((x) => !x.pass).length
  console.log(`首頁的朋友格子（平板 1200×786、手機直式）：共 ${results.length} 項，不合格 ${bad} 項`)
  code = bad ? 1 : 0
} finally {
  vite.kill()
}
process.exit(code)
