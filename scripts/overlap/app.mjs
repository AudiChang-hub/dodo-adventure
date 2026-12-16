// 不重疊檢查（T-189）：打開真的 App（vite dev），寫好固定玩法（localStorage）和進度（IndexedDB 的 kv），停在首頁再換到要量的畫面。
// scripts/check-overlap.mjs（npm run verify 的「不重疊」）用：量 tests/layout/overlap.html 量不到、要整個 App 才出得來的樣子。
// 跟 scripts/overlap-audit.mjs 的 open() 一樣的做法：平板觸控、不用 service worker、台北時間。

/** 開一個新的 context、寫好資料、回到首頁後換到 go；回傳 { ctx, page } */
export async function openApp(browser, { base, viewport, local = {}, kv = {}, go, route }) {
  const ctx = await browser.newContext({ viewport, hasTouch: true, serviceWorkers: 'block', locale: 'zh-TW', timezoneId: 'Asia/Taipei' })
  if (route) await route(ctx)
  const page = await ctx.newPage()
  await page.addInitScript((local) => {
    for (const [k, v] of Object.entries(local)) localStorage.setItem(k, v)
  }, local)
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
        tx.oncomplete = () => {
          rq.result.close()
          res()
        }
        tx.onerror = () => rej(tx.error)
      }
    })
  }, kv)
  await page.reload()
  await page.waitForSelector('.screen.home', { timeout: 60_000 })
  await page.waitForFunction(() => typeof window.__go === 'function', null, { timeout: 30_000 })
  await page.waitForTimeout(800)
  if (go) await page.evaluate((r) => window.__go(r), go)
  return { ctx, page }
}
