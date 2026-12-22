#!/usr/bin/env node
// 多指同時碰螢幕不跳出去（T-192，家長 2026-12-16：「孩子好幾根手指同時碰螢幕，畫面就跳出去了」）。
//
// 平板橫向 1200×786，用真的觸控事件（CDP Input.dispatchTouchEvent，會經過 Chrome 的手勢判斷、touch-action、pointercancel）
// 在每個孩子端畫面做多指操作，看會不會「往上跳」：回首頁、回上一層（例如積木玩到一半回到選照圖蓋／自由蓋）、離開 App。
//
// 多指操作（每一種都有一根手指落在返回鍵或「回首頁」的小房子上；沒有返回鍵的首頁只做不碰返回鍵的那幾種）：
//   3 指、5 指同時按放開；4 指一起滑；手掌（5 指擠在返回鍵四周）；3 指連點 4 下；捏合（一指在返回鍵上往外拉）；
//   3 指按著被系統接走（touchcancel，像 Android 三指截圖）；一指從返回鍵滑走放開；
//   另外 3～5 指亂按、亂滑畫面中間（不碰返回鍵）。
// 對照組（這些一定要照舊回上一層）：單指點返回鍵；另一根手指按著畫面（拖東西、手掌靠著）時點返回鍵（B02）；
//   兩根手指同一下點在返回鍵上。
// 也量：捏合之後畫面有沒有被縮放（visualViewport.scale）。
//
// 每個畫面都做 6 種（3 指同按、手掌、4 指一起滑、系統接走、單指點的對照、畫面中間 5 指亂按）；
// 首頁、認識數字段、朋友卡、迷宮、玩完回首頁鍵（返回鍵、小房子各種寫法的代表）做全部。先寫進 6 位朋友（T-201、T-203）。--full：每個畫面都做全部。
//
// 用法：node scripts/check-multitouch.mjs [--full] [--only 畫面名,…] [--verbose]
// 結果最後一行：「共 N 項（對照組 …，沒回去 K 項），跳出去 M 項」；M、K 有一個不是 0 就以 1 結束（npm run verify 的「多指不跳出去」）。
import { chromium } from '@playwright/test'
import { startVite } from './devserver/start.mjs'

const args = process.argv.slice(2)
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null
const verbose = args.includes('--verbose')
const full = args.includes('--full')
const VIEWPORT = { width: 1200, height: 786 }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// 自己的 vite：空的埠、自己的依賴快取，等它好了才開始（T-199，scripts/devserver/start.mjs）
const vite = await startVite({ name: 'multitouch', portEnv: 'MULTITOUCH_PORT', tail: '跳出去 ? 項' })
const base = `${vite.origin}/dodo-adventure/`

// ── 畫面 ────────────────────────────────────────────────
// route：怎麼進去；enter：進去之後還要點什麼（積木要先選自由蓋／照圖蓋）；
// sig：「還在這裡」的樣子（路由＋遊戲自己的那一層），往上跳了就會變
const SCREENS = [
  // 首頁：先寫進 6 位朋友，一打開就是格子（T-201、T-203）；沒有返回鍵，只做不碰返回鍵的
  { name: '首頁', route: { name: 'home' }, all: true, wait: '.sb-grid .sb-item' },
  // 認識新朋友：今天的朋友走到英文段、數字段、印章（T-203）；上一層是首頁
  { name: '認識英文段', route: { name: 'friend' }, seg: 'en', wait: '.fm .en-lesson' },
  { name: '認識數字段', route: { name: 'friend' }, seg: 'math', wait: '.fm .ma-lesson', all: true },
  { name: '認識印章', route: { name: 'friend' }, seg: 'stamp', wait: '.fm-stamp' },
  { name: '朋友卡', route: { name: 'friend-card', key: 'mt-5' }, wait: '.fc-game', all: true },
  { name: '朋友小遊戲', route: { name: 'friend-play', key: 'mt-5', game: 'flip' }, wait: '.fp-card' },
  { name: '和大人一起讀', route: { name: 'lesson', subject: 'chinese', via: 'mt-5' } },
  { name: '英文課', route: { name: 'lesson', subject: 'english' }, wait: '.en-lesson' },
  { name: '中文課', route: { name: 'lesson', subject: 'chinese' } },
  { name: '數學課', route: { name: 'lesson', subject: 'math' }, wait: '.ma-lesson' },
  { name: '遊戲角選單', route: { name: 'logic' } },
  { name: '迷宮', route: { name: 'logic-play', game: 'maze' }, all: true },
  { name: '翻翻牌', route: { name: 'logic-play', game: 'memory' } },
  { name: '積木選玩法', route: { name: 'logic-play', game: 'blocks' } },
  { name: '積木照圖蓋', route: { name: 'logic-play', game: 'blocks' }, pick: 'copy' },
  { name: '積木自由蓋', route: { name: 'logic-play', game: 'blocks' }, pick: 'free' },
  { name: '推倒塔', route: { name: 'logic-play', game: 'blocks' }, pick: 'free', topple: true },
  // 遊戲玩完的「再蓋一個／回首頁」：多指碰到的是小房子（回首頁鍵），不是返回鍵
  { name: '玩完回首頁鍵', route: { name: 'logic-play', game: 'blocks' }, pick: 'free', topple: true, rest: true, key: 'home', all: true },
  { name: '挖化石', route: { name: 'logic-play', game: 'fossil' } },
  // T-205、T-206：新遊戲、照顧朋友、晚安
  { name: '畫路開車', route: { name: 'logic-play', game: 'drive' }, wait: '.drv-card', all: true },
  { name: '消防車', route: { name: 'logic-play', game: 'fire' }, wait: '.fr-truck-btn' },
  { name: '請朋友吃飯', route: { name: 'friend-care', key: 'mt-5', care: 'feed' }, wait: '.care-plate' },
  { name: '幫朋友洗澡', route: { name: 'friend-care', key: 'mt-5', care: 'wash' }, wait: '.care-shower' },
  { name: '床邊小角落', route: { name: 'friend-care', key: 'mt-5', care: 'corner' }, wait: '.cp-opt' },
  { name: '畫畫選紙', route: { name: 'draw' } },
  { name: '自由畫畫', route: { name: 'play', game: 'd-free', station: 'draw' } },
  { name: '著色本', route: { name: 'coloring' } },
].filter((s) => !only || only.includes(s.name))

const browser = await chromium.launch({ channel: 'chromium' })
const results = []
const note = (screen, op, ok, why, info = false, setup = false) => {
  results.push({ screen, op, ok, why, info, setup })
  const tap = op.startsWith('對照')
  if (verbose || !ok || info) console.log(`${info ? '說明' : setup ? '出錯' : !ok ? (tap ? '不回' : '跳出') : tap ? '回去' : '留住'}  ${screen}｜${op}${why ? '：' + why : ''}`)
}

/** 6 位朋友（舊 → 新，跟 lib/achievements 存的一樣） */
const STICKER_LOG = ['t-rex', 'bus', 'lion', 'rocket', 'dolphin', 'fire-engine'].map((art, i) => ({ id: `mt-${i}`, ts: 1765000000000 + i * 3_600_000, date: '2026-12-01', kind: 'sticker', art, seed: 700 + i * 11, why: { round: 1, learn: 0, fix: 0, level: 0 } }))

/** 開一個乾淨的分頁：遊戲角一直開著、不限時、6 位朋友；seg 是今天的朋友走到哪一段 */
async function newPage(seg = 'done') {
  const ctx = await browser.newContext({ viewport: VIEWPORT, hasTouch: true, isMobile: false, serviceWorkers: 'block', locale: 'zh-TW', timezoneId: 'Asia/Taipei' })
  const page = await ctx.newPage()
  await page.goto(base)
  await page.waitForSelector('.scene', { timeout: 120_000 })
  await page.evaluate(async ({ log, seg }) => {
    const { today } = await import('/dodo-adventure/src/lib/db.ts')
    await new Promise((res, rej) => {
      const rq = indexedDB.open('dodo-adventure')
      rq.onerror = () => rej(rq.error)
      rq.onsuccess = () => {
        const tx = rq.result.transaction('kv', 'readwrite')
        tx.objectStore('kv').put({ key: 'settings', value: { freePlay: 'always', eyeBreakEvery: 60, dailyMinutes: 0, defaultsV: 5 } })
        tx.objectStore('kv').put({ key: 'achieve', value: { v: 2, best: {}, fixes: 0, picks: [], card: { stars: 0, why: { round: 0, learn: 0, fix: 0, level: 0 }, feature: { art: 't-rex', seed: 1 } }, log, seen: log.map((m) => m.id), since: 0 } })
        const last = log[log.length - 1]
        tx.objectStore('kv').put({ key: 'friend.today', value: { date: today(), art: last.art, seed: last.seed, L: 'F', word: 'fire truck', id: last.id, seg } })
        tx.oncomplete = () => (rq.result.close(), res())
        tx.onerror = () => rej(tx.error)
      }
    })
  }, { log: STICKER_LOG, seg })
  await page.reload()
  await page.waitForFunction(() => typeof window.__go === 'function', null, { timeout: 60_000 })
  const cdp = await ctx.newCDPSession(page)
  /** 送一次觸控：pts 是現在按著的每一根手指（id 固定）；少了的那根就是放開 */
  const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p) => ({ x: p.x, y: p.y, id: p.id, radiusX: p.r ?? 10, radiusY: p.r ?? 10, force: 1 })) })
  return { ctx, page, send }
}

const sig = (page) =>
  page.evaluate(async () => {
    const m = await import('/dodo-adventure/src/lib/nav.ts')
    const r = m.currentRoute()
    const lg = document.querySelector('[data-logic-game]')?.getAttribute('data-logic-game') ?? ''
    const pick = document.querySelector('[data-blocks-pick]') ? 'pick' : ''
    return { route: JSON.stringify(r), name: r.name, game: lg, pick, url: location.href, scale: visualViewport?.scale ?? 1 }
  })

/** 返回鍵（key 'home'：玩完的小房子）的中心；沒有就 null */
const navKey = (page, key) =>
  page.evaluate((key) => {
    const vis = (el) => {
      if (!el) return null
      const r = el.getBoundingClientRect()
      if (r.width < 4 || r.height < 4 || r.right < 0 || r.left > innerWidth) return null
      const x = r.left + r.width / 2
      const y = r.top + r.height / 2
      const top = document.elementFromPoint(x, y)
      return top && (top === el || el.contains(top)) ? { x, y, w: r.width } : null
    }
    if (key === 'home') return vis(document.querySelector('[data-next="home"]'))
    const all = [...document.querySelectorAll('.back-btn')].map(vis).filter(Boolean)
    return all[all.length - 1] ?? null
  }, key)

/** 畫面上沒有按鈕、選項、可以拖的東西的一點（B02 對照組「另一根手指按著」按在這裡，不會自己選了什麼） */
const blankPoint = (page) =>
  page.evaluate(() => {
    const busy = 'button, [role="button"], [data-pick], [data-press], [data-next], a, input, canvas, [data-paper], .bk-piece, .bk-play, .bk-cell'
    for (const y of [560, 480, 640, 400, 720, 320])
      for (const x of [700, 600, 820, 500, 940, 1080, 380])
        // 手指有寬度（半徑 10）：四周也要是空的，不然會算成按到旁邊的按鈕
        if (![[0, 0], [-16, 0], [16, 0], [0, -16], [0, 16]].some(([a, b]) => document.elementFromPoint(x + a, y + b)?.closest(busy))) return { x, y }
    return { x: 700, y: 520 }
  })

/** 進到畫面、等轉場走完 */
async function enter(t, s) {
  await t.page.evaluate((r) => window.__go(r), s.route)
  await sleep(1600)
  if (s.wait && !(await t.page.waitForSelector(s.wait, { timeout: 15_000 }).catch(() => null))) return `畫面沒有出來（${s.wait}）`
  if (s.pick) {
    const p = await t.page.waitForSelector(`[data-blocks-pick] [data-pick="${s.pick}"]`, { timeout: 15_000 }).catch(() => null)
    if (!p) return '找不到積木的選項'
    const b = await p.boundingBox()
    await tapAt(t, b.x + b.width / 2, b.y + b.height / 2)
    await sleep(1600)
  }
  if (s.topple) {
    // 自由蓋：放幾塊積木，按完成，等恐龍走進來（推倒塔的那一段）；rest：推倒之後停在「再蓋一個／回首頁」
    const ok = await toppleStage(t, s.rest)
    if (!ok) {
      if (process.env.MT_DEBUG) {
        await t.page.screenshot({ path: process.env.MT_DEBUG + '/fail-' + Date.now() + '.png' })
        console.log('DEBUG', await t.page.evaluate(() => ({ route: location.hash, bricks: document.querySelector('[data-logic-game]')?.outerHTML.slice(0, 300), tp: document.querySelector('[data-topple]')?.getAttribute('data-topple') })))
      }
      return '進不了推倒塔'
    }
  }
  return null
}

async function tapAt(t, x, y, id = 90) {
  await t.send('touchStart', [{ x, y, id }])
  await sleep(60)
  await t.send('touchEnd', [])
  await sleep(120)
}

const boxOf = (t, sel) => t.page.evaluate((sel) => {
  const el = document.querySelector(sel)
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { x: r.left, y: r.top, width: r.width, height: r.height }
}, sel)
const tapEl = async (t, sel) => {
  const b = await boxOf(t, sel)
  if (!b) return false
  await tapAt(t, b.x + b.width / 2, b.y + b.height / 2)
  return true
}
async function waitSel(t, sel, ms = 20_000) {
  return !!(await t.page.waitForSelector(sel, { timeout: ms }).catch(() => null))
}

/** 自由蓋放 3 塊（點積木再點底板），按完成，等恐龍走進來；rest：再點恐龍推倒，停在「再蓋一個／回首頁」 */
async function toppleStage(t, rest) {
  await sleep(1200)
  const board = await t.page.evaluate(() => {
    const p = document.querySelector('.bk-free .bk-play').getBoundingClientRect()
    const chk = document.querySelector('.bk-free [aria-label="完成"]')?.getBoundingClientRect()
    return { left: p.left, right: (chk?.left ?? p.right) - 20, y: p.top + p.height * 0.5 }
  })
  // 點一種積木再點底板，放到至少 2 塊（示範的手、豆豆說話時點的可能不算，多試幾次）
  const bricks = () => t.page.evaluate(() => Number(document.querySelector('[data-logic-game="blocks-free"]')?.getAttribute('data-bricks') ?? 0))
  for (let k = 0; k < 10 && (await bricks()) < 2; k++) {
    await tapEl(t, `[data-shape="${['brick-2', 'brick-3', 'brick-1'][k % 3]}"]`)
    await sleep(150)
    await tapAt(t, board.left + (board.right - board.left) * [0.3, 0.5, 0.7][k % 3], board.y)
    await sleep(350)
  }
  // 完成鍵：沒接到就再按
  let ready = false
  for (let k = 0; k < 3 && !ready; k++) {
    await tapEl(t, '.bk-free [aria-label="完成"]')
    ready = await waitSel(t, '[data-topple="ready"]', 12_000)
  }
  if (!ready) return false
  await sleep(600)
  if (!rest) return true
  // 點恐龍推倒；驚喜回合（小恐龍騎在上面）要點不只一次：每隻輪流點，直到倒完停在「再蓋一個／回首頁」
  let rested = false
  for (let k = 0; k < 12 && !rested; k++) {
    const dinos = await t.page.evaluate(() =>
      [...document.querySelectorAll('[data-topple-dino] .tp-dino-art')].map((e) => {
        const r = e.getBoundingClientRect()
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
      }),
    )
    const d = dinos[k % Math.max(1, dinos.length)]
    if (d) await tapAt(t, d.x, d.y)
    rested = await waitSel(t, '[data-logic-game="blocks-free"].is-resting', 2500)
  }
  if (!rested) return false
  await sleep(1800)
  return true
}

// ── 多指操作 ──────────────────────────────────────────────
// 每一種回傳 { kind }：'mash'（不該往上跳）、'tap'（單指或 B02，一定要往上跳）
const W = VIEWPORT.width
const H = VIEWPORT.height
/** 畫面中間不碰返回鍵的幾個點 */
const mid = (n, seed = 0) => Array.from({ length: n }, (_, i) => ({ x: 360 + ((i * 173 + seed * 61) % 520), y: 260 + ((i * 97 + seed * 41) % 360), id: i + 1 }))

const OPS = [
  {
    name: '3 指同時按放開（一指在返回鍵）',
    core: true,
    kind: 'mash',
    run: async (t, k) => {
      const pts = [{ ...k, id: 1 }, ...mid(2).map((p) => ({ ...p, id: p.id + 1 }))]
      await t.send('touchStart', pts)
      await sleep(140)
      await t.send('touchEnd', [])
    },
  },
  {
    name: '5 指同時按放開（一指在返回鍵）',
    kind: 'mash',
    run: async (t, k) => {
      const pts = [{ ...k, id: 1 }, ...mid(4, 1).map((p) => ({ ...p, id: p.id + 1 }))]
      await t.send('touchStart', pts)
      await sleep(200)
      await t.send('touchEnd', [])
    },
  },
  {
    name: '4 指一起滑（一指從返回鍵出發）',
    core: true,
    kind: 'mash',
    run: async (t, k) => {
      const start = [{ ...k, id: 1 }, { x: k.x + 120, y: k.y + 40, id: 2 }, { x: k.x + 60, y: k.y + 160, id: 3 }, { x: k.x + 200, y: k.y + 150, id: 4 }]
      await t.send('touchStart', start)
      for (let i = 1; i <= 10; i++) {
        await t.send('touchMove', start.map((p) => ({ ...p, x: p.x + i * 30, y: p.y + i * 18 })))
        await sleep(20)
      }
      await t.send('touchEnd', [])
    },
  },
  {
    name: '手掌（5 指擠在返回鍵四周）',
    core: true,
    kind: 'mash',
    run: async (t, k) => {
      const pts = [
        { ...k, id: 1, r: 24 },
        { x: k.x + 70, y: k.y + 10, id: 2, r: 20 },
        { x: k.x + 40, y: k.y + 80, id: 3, r: 30 },
        { x: k.x + 110, y: k.y + 90, id: 4, r: 30 },
        { x: k.x + 10, y: k.y + 150, id: 5, r: 40 },
      ]
      // 手掌是一根一根很快碰到的
      for (let i = 1; i <= pts.length; i++) {
        await t.send(i === 1 ? 'touchStart' : 'touchMove', pts.slice(0, i))
        await sleep(15)
      }
      await sleep(400)
      await t.send('touchEnd', [])
    },
  },
  {
    name: '3 指連點 4 下（一指在返回鍵）',
    kind: 'mash',
    run: async (t, k) => {
      for (let r = 0; r < 4; r++) {
        const pts = [{ ...k, id: 1 + r * 3 }, ...mid(2, r).map((p, i) => ({ ...p, id: 2 + i + r * 3 }))]
        await t.send('touchStart', pts)
        await sleep(70)
        await t.send('touchEnd', [])
        await sleep(90)
      }
    },
  },
  {
    name: '捏合（一指在返回鍵上往外拉）',
    kind: 'mash',
    run: async (t, k) => {
      const a = { ...k, id: 1 }
      const b = { x: k.x + 260, y: k.y + 220, id: 2 }
      await t.send('touchStart', [a, b])
      for (let i = 1; i <= 10; i++) {
        await t.send('touchMove', [
          { ...a, x: a.x + i * 6, y: a.y + i * 6 },
          { ...b, x: b.x + i * 28, y: b.y + i * 18 },
        ])
        await sleep(20)
      }
      await t.send('touchEnd', [])
    },
  },
  {
    name: '捏合（兩指在畫面中間往內收）',
    kind: 'mash',
    run: async (t) => {
      const a = { x: 400, y: 300, id: 1 }
      const b = { x: 800, y: 560, id: 2 }
      await t.send('touchStart', [a, b])
      for (let i = 1; i <= 10; i++) {
        await t.send('touchMove', [
          { ...a, x: a.x + i * 15, y: a.y + i * 10 },
          { ...b, x: b.x - i * 15, y: b.y - i * 10 },
        ])
        await sleep(20)
      }
      await t.send('touchEnd', [])
    },
  },
  {
    name: '3 指按著被系統接走（touchcancel，像三指截圖）',
    core: true,
    kind: 'mash',
    run: async (t, k) => {
      const pts = [{ ...k, id: 1 }, { x: k.x + 140, y: k.y + 20, id: 2 }, { x: k.x + 280, y: k.y + 30, id: 3 }]
      await t.send('touchStart', pts)
      for (let i = 1; i <= 4; i++) {
        await t.send('touchMove', pts.map((p) => ({ ...p, y: p.y + i * 12 })))
        await sleep(20)
      }
      await t.send('touchCancel', [])
    },
  },
  {
    name: '一指從返回鍵滑走才放開',
    kind: 'mash',
    run: async (t, k) => {
      const a = { ...k, id: 1 }
      await t.send('touchStart', [a])
      for (let i = 1; i <= 10; i++) {
        await t.send('touchMove', [{ ...a, x: a.x + i * 35, y: a.y + i * 25 }])
        await sleep(20)
      }
      await t.send('touchEnd', [])
    },
  },
  // ── 對照組：照舊要回上一層 ──
  {
    name: '對照：單指點返回鍵',
    core: true,
    kind: 'tap',
    run: async (t, k) => {
      await t.send('touchStart', [{ ...k, id: 1 }])
      await sleep(80)
      await t.send('touchEnd', [])
    },
  },
  {
    name: '對照：另一指按著畫面時點返回鍵（B02）',
    kind: 'tap',
    run: async (t, k) => {
      const hold = { ...(await blankPoint(t.page)), id: 1 }
      await t.send('touchStart', [hold])
      await sleep(150)
      await t.send('touchMove', [hold, { ...k, id: 2 }])
      await sleep(90)
      await t.send('touchMove', [hold])
      await sleep(150)
      await t.send('touchEnd', [])
    },
  },
  {
    // 小房子用的是 ui/tap.ts（只看 pointer 事件）：另一指一拖、瀏覽器把它當捲動接走之後，新按的手指沒有 pointer 事件，本來就收不到（T-192 前就是這樣），不列
    name: '對照：另一指在畫面上拖著走時點返回鍵（B02）',
    kind: 'tap',
    backOnly: true,
    run: async (t, k) => {
      const b = await blankPoint(t.page)
      let hold = { x: b.x - 100, y: b.y, id: 1 }
      await t.send('touchStart', [hold])
      for (let i = 1; i <= 5; i++) {
        hold = { ...hold, x: hold.x + 20 }
        await t.send('touchMove', [hold])
        await sleep(20)
      }
      await t.send('touchMove', [hold, { ...k, id: 2 }])
      await sleep(90)
      await t.send('touchMove', [hold])
      await sleep(120)
      await t.send('touchEnd', [])
    },
  },
  {
    // 小房子用的是 ui/tap.ts（同一個東西只記一根手指），兩指同一下點本來就不算，不列（T-192 前就是這樣）
    name: '對照：兩根手指同一下點在返回鍵上',
    kind: 'tap',
    backOnly: true,
    run: async (t, k) => {
      await t.send('touchStart', [
        { x: k.x - 12, y: k.y, id: 1 },
        { x: k.x + 12, y: k.y + 6, id: 2 },
      ])
      await sleep(80)
      await t.send('touchEnd', [])
    },
  },
]

/** 不碰返回鍵：畫面中間亂按、亂滑（每個畫面都做，首頁也做） */
const MID_OPS = [
  {
    name: '畫面中間 5 指亂按',
    core: true,
    run: async (t) => {
      await t.send('touchStart', mid(5, 3))
      await sleep(160)
      await t.send('touchEnd', [])
    },
  },
  {
    name: '畫面中間 3 指亂滑',
    run: async (t) => {
      const s = mid(3, 5)
      await t.send('touchStart', s)
      for (let i = 1; i <= 10; i++) {
        await t.send('touchMove', s.map((p, j) => ({ ...p, x: p.x + i * (j - 1) * 14, y: p.y + i * 9 })))
        await sleep(20)
      }
      await t.send('touchEnd', [])
    },
  },
]

const ancestors = (name) =>
  ({ lesson: ['friend-card', 'home'], logic: ['home'], 'logic-play': ['logic', 'home'], draw: ['home'], play: ['draw', 'coloring', 'home'], coloring: ['draw', 'home'], friend: ['home'], 'friend-card': ['home'], 'friend-play': ['friend-card', 'home'], 'friend-care': ['friend-card', 'home'] })[name] ?? []

/** 往上跳了嗎：離開 App、回到上一層（路由的祖先）、積木回到選玩法 */
function jumped(before, after, s) {
  if (!after.url.startsWith(base)) return `離開 App（${after.url}）`
  if (ancestors(before.name).includes(after.name)) return `回到 ${after.name}`
  if (s.pick && before.game && after.pick) return '積木回到選玩法'
  return null
}

for (const s of SCREENS) {
  const all = full || s.all
  const ops = []
  for (const op of OPS) if ((all || op.core) && !(op.backOnly && s.key === 'home')) ops.push({ ...op, needsKey: true })
  for (const op of MID_OPS) if (all || op.core) ops.push({ ...op, kind: 'mid', needsKey: false })
  // 同一個畫面用同一個分頁。上一項之後還在原來的樣子（沒有往上跳、返回鍵還在）就接著做；
  // 變了才回首頁再進來（返回的鎖 1 秒，進來要等 1.6 秒，不會留到下一項）
  let t = null
  let home = null
  for (const op of ops) {
    try {
      let k = null
      const cur = t && home ? await sig(t.page) : null
      const same = !!cur && cur.route === home.route && cur.game === home.game && cur.pick === home.pick
      if (same) k = await navKey(t.page, s.key)
      if (!same || (op.needsKey && !k)) {
        if (!t) t = await newPage(s.seg)
        else {
          await t.page.evaluate(() => window.__go({ name: 'home' }))
          await sleep(700)
        }
        const bad = await enter(t, s)
        if (bad) {
          note(s.name, op.name, false, bad, false, true)
          continue
        }
        home = await sig(t.page)
        k = await navKey(t.page, s.key)
      } else await sleep(300)
      const before = await sig(t.page)
      if (op.needsKey && !k) {
        if (s.name !== '首頁') note(s.name, op.name, false, s.key === 'home' ? '找不到回首頁的小房子' : '找不到返回鍵', false, true)
        continue
      }
      await op.run(t, k)
      await sleep(1000)
      const after = await sig(t.page)
      const j = jumped(before, after, s)
      if (op.kind === 'tap') note(s.name, op.name, !!j, j ? '' : '沒有回上一層')
      else note(s.name, op.name, !j, j ?? '')
      if (after.scale !== 1) note(s.name, op.name + '：畫面被縮放', false, `scale ${after.scale}`)
    } catch (e) {
      note(s.name, op.name, false, `出錯：${String(e?.message ?? e).split('\n')[0]}`, false, true)
      // 出錯的分頁不再用
      await t?.ctx.close().catch(() => {})
      t = null
      home = null
    }
  }
  await t?.ctx.close().catch(() => {})
}

await browser.close()
const checked = results.filter((r) => !r.info)
const bad = checked.filter((r) => !r.ok)
const setup = bad.filter((r) => r.setup).length
const out = bad.filter((r) => !r.setup && !r.op.startsWith('對照')).length
const miss = bad.filter((r) => !r.setup && r.op.startsWith('對照')).length
if (setup) console.log(`\n進不了畫面、找不到鍵或出錯 ${setup} 項（算失敗）`)
console.log(`\n共 ${checked.length} 項（對照組 ${checked.filter((r) => r.op.startsWith('對照')).length} 項：照舊要回上一層，沒回去 ${miss} 項），跳出去 ${out} 項`)
process.exit(bad.length ? 1 : 0)
