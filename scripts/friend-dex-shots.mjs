// 恐龍朋友圖鑑（T-203）的實機檢查和截圖：node scripts/friend-dex-shots.mjs [輸出資料夾]
// 自己開一個 vite（scripts/devserver/start.mjs），用 Playwright 的觸控照三歲的操作走一輪：
// 首頁一打開就是全部朋友、今天的蛋敲三下孵出來、點朋友進認識新朋友（英文段 → 數字段）、蓋印章、
// 遊戲角認識完才開、朋友卡、每一種小遊戲、和大人一起讀、睡覺畫面、家長區朋友圖鑑。
// 平板橫向 1200×786，手機直式 390×844（只看不跑版、沒有水平捲動）。
// 預設寫到主 repo 的 docs/T-203/截圖（worktree 裡的 docs/ 不會留下來）。有任何一項不合格就 exit 1。
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'
import { startVite } from './devserver/start.mjs'

const OUT = path.resolve(process.argv[2] ?? path.join(process.cwd().replace(/[\\/]\.claude[\\/]worktrees[\\/][^\\/]+$/, ''), 'docs', 'T-203', '截圖'))
fs.mkdirSync(OUT, { recursive: true })
const vite = await startVite({ name: 'friend-dex', portEnv: 'FRIEND_DEX_PORT', tail: '不合格 ? 項' })
const URL = `${vite.origin}/dodo-adventure/`
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const check = (name, pass, detail = '') => {
  results.push({ name, pass, detail })
  console.log(`${pass ? '✓' : '✗'} ${name}${detail ? `：${detail}` : ''}`)
}
const ARTS = ['t-rex', 'rocket', 'lion', 'strawberry', 'rainbow', 'dolphin', 'fire-engine', 'teddy-bear', 'butterfly', 'bus', 'sauropod', 'police-car', 'penguin', 'tractor']
const todayStr = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

async function putKv(page, entries, del = []) {
  await page.evaluate(
    async ({ entries, del }) => {
      await new Promise((res, rej) => {
        const rq = indexedDB.open('dodo-adventure')
        rq.onerror = () => rej(rq.error)
        rq.onsuccess = () => {
          const db = rq.result
          const tx = db.transaction('kv', 'readwrite')
          const st = tx.objectStore('kv')
          for (const [key, value] of Object.entries(entries)) st.put({ key, value })
          for (const key of del) st.delete(key)
          tx.oncomplete = () => (db.close(), res())
          tx.onerror = () => rej(tx.error)
        }
      })
    },
    { entries, del },
  )
}
const getKv = (page, key) =>
  page.evaluate(
    (key) =>
      new Promise((res) => {
        const rq = indexedDB.open('dodo-adventure')
        rq.onsuccess = () => {
          const g = rq.result.transaction('kv').objectStore('kv').get(key)
          g.onsuccess = () => (rq.result.close(), res(g.result?.value ?? null))
        }
      }),
    key,
  )

/** n 位舊朋友（舊的貼紙）、首頁設定；extra 是另外要寫的 kv */
function baseKv(n, settings = {}) {
  const t0 = Date.now() - n * 3_600_000
  const log = Array.from({ length: n }, (_, i) => ({ id: `stk-test-${i}`, ts: t0 + i * 3_600_000, date: '2026-11-01', kind: 'sticker', art: ARTS[i % ARTS.length], seed: 500 + i * 13, why: { round: 1, learn: 0, fix: 0, level: 0 } }))
  return {
    settings: { freePlay: 'after', eyeBreakEvery: 60, dailyMinutes: 240, defaultsV: 5, ...settings },
    achieve: { v: 2, best: {}, fixes: 0, picks: [], card: { stars: 0, why: { round: 0, learn: 0, fix: 0, level: 0 }, feature: { art: 't-rex', seed: 1 } }, log, seen: log.map((m) => m.id), since: 0 },
  }
}

/** 開著的分頁：哪一段等不到東西時，存一張當下的畫面好查 */
const pages = new Set()
async function open(browser, viewport, kv, del = ['friend.today', 'friend.stamps', 'lesson.log']) {
  const ctx = await browser.newContext({ viewport, hasTouch: true, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  pages.add(page)
  page.on('close', () => pages.delete(page))
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/status of 403|Failed to load resource/.test(m.text()) && errors.push(m.text()))
  await page.goto(URL, { timeout: 180_000 })
  await page.waitForSelector('.screen', { timeout: 120_000 })
  await putKv(page, kv, del)
  await page.reload()
  await page.waitForSelector('.screen', { timeout: 60_000 })
  // 音效解鎖（點一下空白處：左欄和格子中間的上面，不會點到朋友）
  await page.touchscreen.tap(330, 20)
  await wait(900)
  return { ctx, page, errors }
}

const tapSel = async (page, sel) => {
  const b = await page.locator(sel).first().boundingBox()
  if (!b) throw new Error(`找不到 ${sel}`)
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2)
}
const route = (page) => page.evaluate(() => import('/dodo-adventure/src/lib/nav.ts').then((m) => m.currentRoute()))
const go = (page, r) => page.evaluate((r) => window.__go(r), r)
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) })
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
/** 兩個元素的框疊在一起了沒 */
const overlap = (page, a, b) =>
  page.evaluate(
    ([a, b]) => {
      const A = document.querySelector(a)?.getBoundingClientRect()
      const B = document.querySelector(b)?.getBoundingClientRect()
      if (!A || !B) return null
      return !(A.right <= B.left || B.right <= A.left || A.bottom <= B.top || B.bottom <= A.top)
    },
    [a, b],
  )

const browser = await chromium.launch()
const TAB = { width: 1200, height: 786 }
const PHONE = { width: 390, height: 844 }
try {
  // ── 1. 平板：首頁一打開就是全部朋友＋今天的蛋 ───────────────────
  const part1 = async () => {
    const { ctx, page, errors } = await open(browser, TAB, baseKv(14))
    await page.waitForSelector('.sb-grid')
    const cells = await page.locator('.sb-slot').count()
    check('首頁一打開就是全部朋友（14 位一張不少）', cells === 14, `${cells} 位`)
    check('今天的蛋在首頁（不用先上課）', (await page.locator('.fh-egg').count()) === 1)
    check('遊戲角還沒開（窗簾拉著）', (await page.locator('.fh-door[data-door="logic"][data-shut]').count()) === 1)
    await shot(page, '01-平板-首頁-今天的蛋')
    // 點一位朋友：純玩（念名字）＋冒出一起玩的小拼圖；路由不變
    await tapSel(page, '.sb-slot:nth-child(2) .sb-item')
    await wait(600)
    check('點朋友第一下是純玩（留在首頁）', (await route(page)).name === 'home')
    check('點了冒出「一起玩」小拼圖', (await page.locator('.fh-play-tab').count()) === 1)
    await shot(page, '02-平板-首頁-點朋友')
    // 點鎖住的遊戲角：不進去
    await tapSel(page, '.fh-door[data-door="logic"]')
    await wait(500)
    check('遊戲角鎖住時點了不進去', (await route(page)).name === 'home')
    // 敲蛋三下
    for (let i = 0; i < 3; i++) {
      await tapSel(page, '.fh-egg')
      await wait(250)
    }
    await page.waitForSelector('.fh-new', { timeout: 5000 })
    await wait(1200)
    const t = await getKv(page, 'friend.today')
    check('敲三下孵出今天的朋友（進圖鑑）', !!t?.id && (await page.locator('.sb-slot').count()) === 15, t ? `${t.art}（${t.L}：${t.word}）` : '')
    await shot(page, '03-平板-首頁-孵出來')
    // 點朋友開始認識：英文段
    await tapSel(page, '.fh-new')
    await page.waitForSelector('.fm .en-lesson', { timeout: 30_000 })
    await wait(2500)
    check('點今天的朋友進認識新朋友的英文段', (await route(page)).name === 'friend')
    check('英文段：今天的朋友在旁邊，不壓返回鍵', (await overlap(page, '.fm-buddy', '.en-back')) === false)
    check('英文段：今天的朋友不壓進度石頭', (await overlap(page, '.fm-buddy', '.en-steps')) === false)
    await shot(page, '04-平板-認識-英文段')
    check('沒有錯誤', errors.length === 0, errors.slice(0, 3).join(' | '))
    await ctx.close()
  }

  // ── 2. 數字段、印章（從 kv 接到那一段） ──────────────────────
  const part2 = async () => {
    const d = todayStr()
    const kv = { ...baseKv(14), 'friend.today': { date: d, art: 'automobile', seed: 77, L: 'C', word: 'car', id: 'stk-test-13', seg: 'math' } }
    const { ctx, page, errors } = await open(browser, TAB, kv, ['friend.stamps', 'lesson.log'])
    await go(page, { name: 'friend' })
    await page.waitForSelector('.fm .ma-lesson, .fm .stage', { timeout: 30_000 })
    await wait(2500)
    check('數字段：今天的朋友不壓返回鍵', (await overlap(page, '.fm-buddy', '.back-btn, .stage .back')) !== true)
    await shot(page, '05-平板-認識-數字段')
    await putKv(page, { 'friend.today': { ...kv['friend.today'], seg: 'stamp' }, 'friend.stamps': { 'stk-test-13': { L: ['C'], n: [3], g: [] } } })
    await go(page, { name: 'home' })
    await wait(800)
    await go(page, { name: 'friend' })
    await page.waitForSelector('.fm-stamp', { timeout: 20_000 })
    await page.waitForSelector('.fm-next', { timeout: 20_000 })
    await wait(600)
    check('印章蓋上字母和數字（只畫蓋了的）', (await page.locator('.fm-card-stamps .fm-mark').count()) === 2)
    await shot(page, '06-平板-認識-印章')
    // 認識完：首頁遊戲角開了（英文、數學各上完一筆）
    const now = Date.now()
    await putKv(page, { 'lesson.log': [{ subject: 'english', date: d, start: now - 600000, done: now - 300000 }, { subject: 'math', date: d, start: now - 290000, done: now - 10000 }] })
    await tapSel(page, '.fm-big.is-home')
    await page.waitForSelector('.fh', { timeout: 10_000 })
    await wait(1500)
    check('認識完今天的新朋友，遊戲角開了', (await page.locator('.fh-door[data-door="logic"]:not([data-shut])').count()) === 1)
    await shot(page, '07-平板-首頁-認識完')
    check('沒有錯誤', errors.length === 0, errors.slice(0, 3).join(' | '))
    await ctx.close()
  }

  // ── 3. 朋友卡、小遊戲 ───────────────────────────────────────
  const part3 = async () => {
    const d = todayStr()
    const kv = {
      ...baseKv(14),
      'friend.today': { date: d, art: 'automobile', seed: 77, L: 'C', word: 'car', id: 'stk-test-13', seg: 'done' },
      'friend.stamps': { 'stk-test-13': { L: ['C'], n: [3], g: [] }, 'stk-test-2': { L: ['A'], n: [1], g: [] } },
    }
    const { ctx, page, errors } = await open(browser, TAB, kv, ['lesson.log'])
    await go(page, { name: 'friend-card', key: 'stk-test-13' })
    await page.waitForSelector('.fc-games .fc-game', { timeout: 20_000 })
    await wait(700)
    const games = await page.locator('.fc-game').evaluateAll((els) => els.map((e) => e.getAttribute('data-game')))
    check('朋友卡有 3 個小遊戲＋和大人一起讀', games.length >= 4 && games.includes('read'), games.join('、'))
    await shot(page, '08-平板-朋友卡-今天的朋友')
    // 舊朋友：問號（複習）
    await go(page, { name: 'friend-card', key: 'stk-test-2' })
    await page.waitForSelector('.fc-games .fc-game', { timeout: 20_000 })
    await wait(600)
    check('蓋過字母的舊朋友隔天出來問複習', (await page.locator('.fc-game[data-game="review"]').count()) === 1)
    await shot(page, '09-平板-朋友卡-舊朋友複習')
    for (const g of ['flip', 'sort', 'hide', 'order', 'shadow', 'review', 'zh-word']) {
      await go(page, { name: 'friend-play', key: g === 'review' ? 'stk-test-2' : 'stk-test-13', game: g })
      await page.waitForSelector(`.fp[data-game="${g}"] .fp-stage > *`, { timeout: 20_000 })
      await wait(g === 'hide' ? 400 : 900)
      const ok = await noHScroll(page)
      check(`小遊戲 ${g}：平板排得下、返回鍵不被壓`, ok && (await overlap(page, '.fc-back', '.fp-stage > *')) === false)
      await shot(page, `10-平板-小遊戲-${g}`)
    }
    // 翻翻牌玩一輪：把每一對翻開
    await go(page, { name: 'friend-play', key: 'stk-test-13', game: 'flip' })
    await page.waitForSelector('.fp-card')
    await wait(500)
    const arts = await page.locator('.fp-card').evaluateAll((els) => els.map((e) => e.getAttribute('data-art')))
    const pairs = {}
    arts.forEach((a, i) => (pairs[a] ??= []).push(i))
    for (const [a, b] of Object.values(pairs)) {
      await tapSel(page, `.fp-card[data-card="${a}"]`)
      await wait(150)
      await tapSel(page, `.fp-card[data-card="${b}"]`)
      await wait(700)
    }
    await page.waitForSelector('.fp-over', { timeout: 6000 }).catch(() => {})
    check('翻翻牌翻完停在玩完的樣子（不自己換頁）', (await page.locator('.fp-over').count()) === 1 && (await route(page)).name === 'friend-play')
    const st = await getKv(page, 'friend.stamps')
    check('玩完在朋友卡蓋一起玩過的章', st?.['stk-test-13']?.g?.includes('flip'))
    await shot(page, '11-平板-小遊戲-玩完')
    // 返回一步回朋友卡
    await tapSel(page, '.fc-back button')
    await wait(1200)
    check('小遊戲返回一步回朋友卡', (await route(page)).name === 'friend-card')
    // 和大人一起讀
    await tapSel(page, '.fc-game[data-game="read"]')
    await page.waitForSelector('.zh-buddy', { timeout: 30_000 })
    await wait(1500)
    check('和大人一起讀：今天的朋友在角落陪讀', (await page.locator('.zh-buddy').count()) === 1)
    await shot(page, '12-平板-和大人一起讀')
    check('沒有錯誤', errors.length === 0, errors.slice(0, 3).join(' | '))
    await ctx.close()
  }

  // ── 4. 月亮兩下去睡覺 ─────────────────────────
  const part4 = async () => {
    const { ctx, page, errors } = await open(browser, TAB, baseKv(14))
    await page.waitForSelector('.fh-door.is-moon')
    await tapSel(page, '.fh-door.is-moon')
    await wait(500)
    check('點一下月亮不會直接睡', (await route(page)).name === 'home')
    await tapSel(page, '.fh-door.is-moon')
    await wait(1200)
    check('再點一次去睡覺畫面', (await route(page)).name === 'bedtime')
    await wait(2600)
    await shot(page, '13-平板-睡覺-朋友們一起睡')
    check('沒有錯誤', errors.length === 0, errors.slice(0, 3).join(' | '))
    await ctx.close()
  }

  // ── 家長區：朋友圖鑑頁（平板、手機） ─────────────────────────
  const part5 = async () => {
    const d = todayStr()
    const kv = {
      ...baseKv(14),
      'friend.today': { date: d, art: 'automobile', seed: 77, L: 'C', word: 'car', id: 'stk-test-13', seg: 'done' },
      'friend.stamps': { 'stk-test-13': { L: ['C'], n: [3], g: ['flip', 'hide'] }, 'stk-test-12': { L: ['B'], n: [2], g: [] }, 'stk-test-2': { L: ['A'], n: [1], g: ['sort'] } },
      'friend.asks': { 'stk-test-2': 1 },
    }
    for (const [vp, tag] of [[TAB, '平板'], [PHONE, '手機']]) {
      const { ctx, page, errors } = await open(browser, vp, kv, ['lesson.log'])
      await go(page, { name: 'parent' })
      // 換畫面的轉場還沒走完時點的不算（ui/Scenes.tsx）：等它走完再點分頁
      await wait(1500)
      await page.getByRole('button', { name: '朋友圖鑑' }).first().click()
      await page.waitForSelector('.fdx-row', { timeout: 20_000 })
      await wait(400)
      const n = await page.locator('.fdx-row').count()
      check(`家長區朋友圖鑑（${tag}）：有印章的 3 位朋友都列出來`, n === 3, `${n} 列`)
      check(`家長區朋友圖鑑（${tag}）：字母、數字各自有狀態`, (await page.locator('.fdx-chip').count()) === 6)
      check(`家長區朋友圖鑑（${tag}）：沒有水平捲動`, await noHScroll(page))
      await shot(page, `${tag === '平板' ? '15' : '24'}-${tag}-家長區-朋友圖鑑`)
      check(`家長區朋友圖鑑（${tag}）：沒有錯誤`, errors.length === 0, errors.slice(0, 3).join(' | '))
      await ctx.close()
    }
  }

  // ── 5. 手機直式（只看不跑版） ───────────────────────────────
  const part6 = async () => {
    const d = todayStr()
    const kv = {
      ...baseKv(14),
      'friend.today': { date: d, art: 'automobile', seed: 77, L: 'C', word: 'car', id: 'stk-test-13', seg: 'done' },
      'friend.stamps': { 'stk-test-13': { L: ['C'], n: [3], g: [] } },
    }
    const { ctx, page, errors } = await open(browser, PHONE, kv, ['lesson.log'])
    await page.waitForSelector('.sb-grid')
    await wait(600)
    check('手機：首頁沒有水平捲動', await noHScroll(page))
    await shot(page, '20-手機-首頁')
    await go(page, { name: 'friend-card', key: 'stk-test-13' })
    await page.waitForSelector('.fc-game')
    await wait(600)
    check('手機：朋友卡沒有水平捲動', await noHScroll(page))
    await shot(page, '21-手機-朋友卡')
    for (const g of ['sort', 'zh-word']) {
      await go(page, { name: 'friend-play', key: 'stk-test-13', game: g })
      await page.waitForSelector(`.fp[data-game="${g}"] .fp-stage > *`)
      await wait(700)
      check(`手機：小遊戲 ${g} 沒有水平捲動`, await noHScroll(page))
      await shot(page, `22-手機-小遊戲-${g}`)
    }
    await putKv(page, { 'friend.today': { ...kv['friend.today'], seg: 'stamp' } })
    await go(page, { name: 'friend' })
    await page.waitForSelector('.fm-next', { timeout: 20_000 })
    check('手機：印章沒有水平捲動', await noHScroll(page))
    await shot(page, '23-手機-印章')
    check('沒有錯誤', errors.length === 0, errors.slice(0, 3).join(' | '))
    await ctx.close()
  }

  // 每一段用自己的瀏覽器資料，互不相干：一起跑
  await Promise.all([part1(), part2(), part3(), part4(), part5(), part6()])
} catch (e) {
  check('跑完', false, String(e).slice(0, 300))
  let k = 0
  for (const p of pages) {
    console.log(`沒跑完的分頁 ${++k}：${await p.evaluate(() => `${document.querySelector('.screen')?.className}｜${(document.body.innerText ?? '').slice(0, 120)}`).catch((x) => String(x).slice(0, 80))}`)
    await p.screenshot({ path: path.join(OUT, `沒跑完-${k}.png`) }).catch(() => {})
  }
} finally {
  await browser.close()
  vite.kill()
}
const bad = results.filter((r) => !r.pass)
console.log(`\n共 ${results.length} 項，不合格 ${bad.length} 項。截圖在 ${OUT}`)
process.exit(bad.length ? 1 : 0)
