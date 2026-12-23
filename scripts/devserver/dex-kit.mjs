// 朋友圖鑑的實機檢查共用的工具：塞存檔、開分頁、點、拖（friend-dex-shots.mjs、check-pals.mjs、check-corner-new.mjs 用）
export const wait = (ms) => new Promise((r) => setTimeout(r, ms))
export const ARTS = ['t-rex', 'rocket', 'lion', 'strawberry', 'rainbow', 'dolphin', 'fire-engine', 'teddy-bear', 'butterfly', 'bus', 'sauropod', 'police-car', 'penguin', 'tractor']
/** 今天（back：幾天前） */
export const todayStr = (back = 0) => {
  const d = new Date(Date.now() - back * 86_400_000)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export async function putKv(page, entries, del = []) {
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
export const getKv = (page, key) =>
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
export function baseKv(n, settings = {}) {
  const t0 = Date.now() - n * 3_600_000
  const log = Array.from({ length: n }, (_, i) => ({ id: `stk-test-${i}`, ts: t0 + i * 3_600_000, date: '2026-11-01', kind: 'sticker', art: ARTS[i % ARTS.length], seed: 500 + i * 13, why: { round: 1, learn: 0, fix: 0, level: 0 } }))
  return {
    settings: { freePlay: 'after', eyeBreakEvery: 60, dailyMinutes: 240, defaultsV: 5, ...settings },
    achieve: { v: 2, best: {}, fixes: 0, picks: [], card: { stars: 0, why: { round: 0, learn: 0, fix: 0, level: 0 }, feature: { art: 't-rex', seed: 1 } }, log, seen: log.map((m) => m.id), since: 0 },
  }
}

/** 開著的分頁：哪一段等不到東西時，存一張當下的畫面好查 */
export const pages = new Set()
export async function open(url, browser, viewport, kv, del = ['friend.today', 'friend.stamps', 'lesson.log']) {
  const ctx = await browser.newContext({ viewport, hasTouch: true, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  pages.add(page)
  page.on('close', () => pages.delete(page))
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/status of 403|Failed to load resource/.test(m.text()) && errors.push(m.text()))
  await page.goto(url, { timeout: 180_000 })
  await page.waitForSelector('.screen', { timeout: 120_000 })
  await putKv(page, kv, del)
  await page.reload()
  await page.waitForSelector('.screen', { timeout: 60_000 })
  // 音效解鎖（點一下空白處：左欄和格子中間的上面，不會點到朋友）
  await page.touchscreen.tap(330, 20)
  await wait(900)
  return { ctx, page, errors }
}

export const tapSel = async (page, sel) => {
  const b = await page.locator(sel).first().boundingBox()
  if (!b) throw new Error(`找不到 ${sel}`)
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2)
}
/**
 * 等到剛換上來的畫面真的開始收點擊（T-207）：用 App 自己的算法（lib/shown.ts，一格一格算，卡住的那一段不算），
 * 比畫面晚開始算，所以算滿的時候畫面一定已經收了。固定等幾毫秒在電腦忙的時候會太早，那一下照規定被擋掉。
 */
export const armed = (page) =>
  page.evaluate(async () => {
    const [{ shownFor }, { PAGE_ARM_MS }] = await Promise.all([import('/dodo-adventure/src/lib/shown.ts'), import('/dodo-adventure/src/ui/motion.ts')])
    const s = shownFor(PAGE_ARM_MS)
    while (s.at === Infinity) await new Promise((r) => requestAnimationFrame(r))
    await new Promise((r) => requestAnimationFrame(r))
  })
export const route = (page) => page.evaluate(() => import('/dodo-adventure/src/lib/nav.ts').then((m) => m.currentRoute()))
/** 等到真的換到那一頁（不能用 waitForFunction 等 import()：它把還沒好的 Promise 當成「成立」，會馬上回來） */
export const gone = async (page, name) => {
  for (let i = 0; i < 1200; i++) {
    if ((await route(page)).name === name) return
    await wait(50)
  }
  throw new Error(`等不到換到 ${name}`)
}
export const go = (page, r) => page.evaluate((r) => window.__go(r), r)
export const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
/** 兩個元素的框疊在一起了沒 */
export const overlap = (page, a, b) =>
  page.evaluate(
    ([a, b]) => {
      const A = document.querySelector(a)?.getBoundingClientRect()
      const B = document.querySelector(b)?.getBoundingClientRect()
      if (!A || !B) return null
      return !(A.right <= B.left || B.right <= A.left || A.bottom <= B.top || B.bottom <= A.top)
    },
    [a, b],
  )
/** 一根手指拖：points 是 [x, y] 的路徑；ms 是每一段停多久 */
export async function dragTo(page, points, ms = 16) {
  const c = await page.context().newCDPSession(page)
  const at = ([x, y]) => [{ x, y, id: 1 }]
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(points[0]) })
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1]
    const [bx, by] = points[i]
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 24))
    for (let j = 1; j <= n; j++) {
      await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at([ax + ((bx - ax) * j) / n, ay + ((by - ay) * j) / n]) })
      await wait(ms)
    }
  }
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await c.detach()
}
export const center = async (page, sel) => {
  const b = await page.locator(sel).first().boundingBox()
  if (!b) throw new Error(`找不到 ${sel}`)
  return [b.x + b.width / 2, b.y + b.height / 2]
}
