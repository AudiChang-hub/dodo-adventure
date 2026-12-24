#!/usr/bin/env node
// 返回手勢不離開 App（T-190，家長 2026-12-16：「平板還是會被孩子誤操作，跳回桌面」）。
//
// Android 的返回手勢走的是瀏覽器端的「上一頁」：Chrome 的 history manipulation intervention 會略過
// 「網頁沒有使用者操作就 pushState 加的紀錄」，前面沒有不能略過的紀錄時，返回就直接離開 App（回桌面）。
// Playwright 的 page.goBack()、網頁裡的 history.back() 都不會略過，量不到這個問題；
// 這裡載入一個小擴充功能，用 chrome.tabs.goBack()（瀏覽器端的 GoBack，跟 Android 返回一樣會略過）模擬返回手勢：
// 回傳「Cannot find a previous page」或跑到 App 以外的網址，就是離開了 App。
// 注意：Playwright 的 page.evaluate、locator、waitForSelector 會帶「使用者操作」（userGesture）執行，等於孩子點了一下，
// 會把被略過的紀錄救回來、量不到問題；所以開好頁面之後查畫面一律用 CDP 的 Runtime.evaluate（userGesture: false）。
//
// 情境（平板橫向 1200×786）：點過一下之後在首頁連續返回、點今天的朋友進認識新朋友再返回（回首頁）再連續返回、
// 朋友卡的小遊戲和和大人一起讀一層一層返回、
// 示範動畫進行中返回、睡覺畫面返回、返回和點一下輪流、連續返回 30 次。
// 另外記一筆「剛開還沒點過就返回」：沒有使用者操作，網頁加的紀錄一定會被略過，上一頁這條路擋不住（只列出來，不算失敗）。
// Android 的返回會先交給網頁的 CloseWatcher（Chromium 在 ChromeActivity 註冊，WebAPK 也有），電腦上 Esc 走同一套：
// 第 10～12 項用 Esc 量 CloseWatcher 有沒有每次都接住、回上一層，而且不換上一頁（剛開還沒點過也要接住）。
//
// 用法：node scripts/check-back-exit.mjs [--headed]
// 結果最後一行：「共 N 項，離開 App M 項」；不是 0 就以 1 結束（npm run verify 的「返回不離開 App」）。
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { chromium } from '@playwright/test'
import { startVite } from './devserver/start.mjs'

const args = process.argv.slice(2)
const VIEWPORT = { width: 1200, height: 786 }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// 自己的 vite：空的埠、自己的依賴快取，等它好了才開始（T-199，scripts/devserver/start.mjs）
const vite = await startVite({ name: 'back-exit', portEnv: 'BACK_EXIT_PORT', tail: '離開 App ? 項' })

// 模擬 Android 返回手勢的小擴充功能（寫在暫存資料夾，跑完刪掉）
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dodo-back-exit-'))
const ext = path.join(tmp, 'ext')
fs.mkdirSync(ext)
fs.writeFileSync(path.join(ext, 'manifest.json'), JSON.stringify({ manifest_version: 3, name: 'android-back', version: '1', permissions: ['tabs'], background: { service_worker: 'sw.js' } }))
fs.writeFileSync(
  path.join(ext, 'sw.js'),
  "self.androidBack = async () => { const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); try { await chrome.tabs.goBack(t.id); return 'ok' } catch (e) { return String(e && e.message || e) } }",
)

let ctx = null
const cleanup = () => {
  vite.kill()
  try {
    fs.rmSync(tmp, { recursive: true, force: true })
  } catch {
    /* 留著也沒關係 */
  }
}
process.on('exit', cleanup)
const base = `${vite.origin}/dodo-adventure/`

const results = []
const note = (name, ok, why, info = false) => {
  results.push({ name, ok, why, info })
  console.log(`${info ? '說明' : ok ? '留住' : '離開'}  ${name}${why ? '：' + why : ''}`)
}

ctx = await chromium.launchPersistentContext(path.join(tmp, 'profile'), {
  channel: 'chromium',
  headless: !args.includes('--headed'),
  viewport: VIEWPORT,
  hasTouch: true,
  locale: 'zh-TW',
  timezoneId: 'Asia/Taipei',
  serviceWorkers: 'block',
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
})
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'))

/**
 * 不帶使用者操作地在頁面裡算一個運算式（見最上面的注意）。
 * 結果的 Promise 記在頁面上，重試時拿同一個，不再執行一次（T-211）：以前重試會把 go() 做兩次。
 * 整頁重新載入過的，頁面上什麼都沒了（路由也回到首頁），才會在新的頁面從頭執行。
 */
const cdps = new WeakMap()
let evN = 0
async function ev(page, code) {
  const id = ++evN
  const expression = `((m) => (m.has(${id}) || m.set(${id}, (async () => (${code}))()), m.get(${id})))((window.__ev ??= new Map()))`
  for (let i = 0; ; i++) {
    try {
      const r = await cdps.get(page).send('Runtime.evaluate', { expression, userGesture: false, awaitPromise: true, returnByValue: true })
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
      return r.result.value
    } catch (e) {
      // 開發伺服器第一次碰到新的相依套件會整頁重新載入（vite 的 optimized dependencies changed），算到一半的就沒了：等一下再算
      if (i >= 3 || !/Promise was collected|context was destroyed|Cannot find context/i.test(String(e?.message))) throw e
      await page.waitForTimeout(1500)
    }
  }
}

let seeded = null
/** 開 App：先寫好設定（不限時，up 是今天的時間已經用完、遊戲角開著）、兩位朋友、今天的朋友走到哪一段（seg），再從乾淨的分頁開始 */
async function open(seg = 'en', up = false) {
  const load = async () => {
    const page = await ctx.newPage()
    cdps.set(page, await ctx.newCDPSession(page))
    await page.bringToFront()
    await page.goto(base)
    for (let i = 0; !(await ev(page, "!!document.querySelector('.scene')").catch(() => false)); i++) {
      if (i > 600) throw new Error('App 沒有開起來')
      await page.waitForTimeout(200)
    }
    return page
  }
  if (seeded !== `${seg}-${up}`) {
    // 這一頁用完就關掉：寫設定用 page.evaluate 沒關係
    const page = await load()
    await page.evaluate(async ({ seg, up }) => {
      const { today } = await import('/dodo-adventure/src/lib/db.ts')
      // 這一頁先停止計時：切到背景時會把今天用掉的時間存回去，蓋掉下面寫的
      await (await import('/dodo-adventure/src/lib/session.ts')).stopSession()
      const why = { round: 1, learn: 0, fix: 0, level: 0 }
      const log = ['lion', 'automobile'].map((art, i) => ({ id: `be-${i}`, ts: 1765000000000 + i * 3_600_000, date: '2026-12-01', kind: 'sticker', art, seed: 700 + i, why }))
      await new Promise((res, rej) => {
        const rq = indexedDB.open('dodo-adventure')
        rq.onerror = () => rej(rq.error)
        rq.onsuccess = () => {
          const tx = rq.result.transaction('kv', 'readwrite')
          const st = tx.objectStore('kv')
          st.put({ key: 'settings', value: { freePlay: 'always', eyeBreakEvery: 60, dailyMinutes: up ? 1 : 0, defaultsV: 5 } })
          st.put({ key: `usage:${today()}`, value: up ? 3600 : 0 })
          st.put({ key: 'achieve', value: { v: 2, best: {}, fixes: 0, picks: [], card: { stars: 0, why: { round: 0, learn: 0, fix: 0, level: 0 }, feature: { art: 't-rex', seed: 1 } }, log, seen: log.map((m) => m.id), since: 0 } })
          st.put({ key: 'friend.today', value: { date: today(), art: 'automobile', seed: 701, L: 'C', word: 'car', id: 'be-1', seg } })
          tx.oncomplete = () => (rq.result.close(), res())
          tx.onerror = () => rej(tx.error)
        }
      })
    }, { seg, up })
    seeded = `${seg}-${up}`
    await page.close()
  }
  const page = await load()
  // 開機時的轉場走完
  await page.waitForTimeout(1500)
  return page
}

/** 現在的畫面（App 的路由）；離開 App 了是 null */
async function where(page) {
  if (!page.url().startsWith(base)) return null
  return ev(page, "import('/dodo-adventure/src/lib/nav.ts').then((m) => m.currentRoute().name)").catch(() => null)
}

/** Android 的返回手勢：回傳 null 表示離開 App（沒有上一頁，或跑到 App 以外） */
async function androidBack(page) {
  const r = await sw.evaluate(() => self.androidBack())
  await page.waitForTimeout(350)
  if (r !== 'ok') return { left: true, why: r }
  if (!page.url().startsWith(base)) return { left: true, why: `跑到 ${page.url()}` }
  return { left: false }
}

/** 孩子點一下畫面上沒有東西的地方（不會換畫面） */
const tapBlank = async (page) => {
  await page.touchscreen.tap(600, 30)
  await page.waitForTimeout(150)
}

/** 連續返回 n 次，回傳第幾次離開 App（0 = 都留住） */
async function backs(page, n) {
  for (let i = 1; i <= n; i++) {
    const r = await androidBack(page)
    if (r.left) return { at: i, why: r.why }
  }
  return { at: 0 }
}

/** 首頁的東西：今天的朋友（.fh-new）、遊戲角的門（.fh-door） */
const TODAY = '.fh-new'
const door = (d) => `.fh-door[data-door="${d}"]`
async function tapHome(page, sel) {
  const box = await ev(page, `(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height } })()`)
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
}

async function waitRoute(page, name, ms = 6000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if ((await where(page)) === name) return true
    await page.waitForTimeout(150)
  }
  return false
}

// ── 情境 ────────────────────────────────────────────────

// 0. 剛開還沒點過任何東西就返回：網頁擋不住（只記下結果）
{
  const page = await open()
  const r = await androidBack(page)
  note('只走上一頁這條路：剛開還沒點過就返回（Chrome 一定略過；Android 會先交給 CloseWatcher，見第 10～12 項）', !r.left, r.left ? `離開了（${r.why}）` : '留住', true)
  await page.close()
}

// 1. 點過一下，在首頁連續返回 10 次
{
  const page = await open()
  await tapBlank(page)
  const r = await backs(page, 10)
  const at = await where(page)
  note('首頁：點過一下，連續返回 10 次', r.at === 0 && at === 'home', r.at ? `第 ${r.at} 次離開（${r.why}）` : at === 'home' ? '' : `停在 ${at}`)
  await page.close()
}

// 2. 點今天的朋友，進認識新朋友的英文段、數字段，返回回首頁（App 裡的返回上一層不變），再連續返回 5 次
for (const seg of ['en', 'math']) {
  const page = await open(seg)
  await tapHome(page, TODAY)
  const inLesson = await waitRoute(page, 'friend')
  await page.waitForTimeout(1500)
  const r1 = await androidBack(page)
  const home = r1.left ? false : await waitRoute(page, 'home', 4000)
  await page.waitForTimeout(1200)
  const r2 = r1.left ? { at: 1, why: r1.why } : await backs(page, 5)
  const ok = inLesson && !r1.left && home && r2.at === 0 && (await where(page)) === 'home'
  note(`認識新朋友（${seg === 'en' ? '英文段' : '數字段'}）：返回回首頁，再連續返回 5 次`, ok, !inLesson ? '點今天的朋友沒有進去' : r1.left ? `第 1 次就離開（${r1.why}）` : !home ? `返回沒有回首頁（停在 ${await where(page)}）` : r2.at ? `回首頁之後第 ${r2.at} 次離開（${r2.why}）` : '')
  await page.close()
}

// 3. 示範動畫進行中（剛進課、還在示範）就連續返回 8 次
{
  const page = await open('math')
  await tapHome(page, TODAY)
  await waitRoute(page, 'friend')
  await page.waitForTimeout(300)
  const r = await backs(page, 8)
  await page.waitForTimeout(1200)
  const at = await where(page)
  note('示範進行中連續返回 8 次', r.at === 0 && at === 'home', r.at ? `第 ${r.at} 次離開（${r.why}）` : at === 'home' ? '' : `停在 ${at}`)
  await page.close()
}

// 3b. 朋友卡一層一層返回：小遊戲 → 朋友卡 → 首頁；和大人一起讀（中文課）→ 朋友卡 → 首頁；首頁再返回停在首頁
for (const [name, r] of [
  ['小遊戲', "{ name: 'friend-play', key: 'be-1', game: 'flip' }"],
  ['和大人一起讀', "{ name: 'lesson', subject: 'chinese', via: 'be-1' }"],
]) {
  const page = await open()
  await tapBlank(page)
  await ev(page, `import('/dodo-adventure/src/lib/nav.ts').then((m) => m.go(${r}))`)
  await page.waitForTimeout(1800)
  const seen = []
  let left = null
  for (const want of ['friend-card', 'home', 'home']) {
    const b = await androidBack(page)
    if (b.left) {
      left = b.why
      break
    }
    await waitRoute(page, want, 3000)
    seen.push(await where(page))
    await page.waitForTimeout(1200)
  }
  const ok = !left && seen.join() === 'friend-card,home,home'
  note(`朋友卡的${name}連續返回：朋友卡 → 首頁 → 停在首頁`, ok, left ? `離開了（${left}）` : ok ? '' : `依序停在 ${seen.join(' → ')}`)
  await page.close()
}

// 4. 睡覺畫面，今天的時間用完了：連續返回 6 次（沒有上一層，要停在睡覺畫面）
{
  const page = await open('en', true)
  await tapBlank(page)
  await ev(page, "import('/dodo-adventure/src/lib/nav.ts').then((m) => m.go({ name: 'bedtime' }))")
  await waitRoute(page, 'bedtime')
  await page.waitForTimeout(1200)
  const r = await backs(page, 6)
  const at = await where(page)
  note('睡覺畫面（時間用完）：連續返回 6 次', r.at === 0 && at === 'bedtime', r.at ? `第 ${r.at} 次離開（${r.why}）` : at === 'bedtime' ? '' : `停在 ${at}`)
  await page.close()
}

// 4b. 睡覺畫面，還有時間（他自己點月亮進來的，T-203 驗收 B3）：返回回首頁，再連續返回 5 次停在首頁
{
  const page = await open()
  await tapBlank(page)
  await ev(page, "import('/dodo-adventure/src/lib/nav.ts').then((m) => m.go({ name: 'bedtime' }))")
  await waitRoute(page, 'bedtime')
  await page.waitForTimeout(1200)
  const r1 = await backs(page, 1)
  await page.waitForTimeout(1000)
  const first = await where(page)
  const r = r1.at ? r1 : await backs(page, 5)
  const at = await where(page)
  const ok = r.at === 0 && first === 'home' && at === 'home'
  note('睡覺畫面（還有時間）：返回回首頁，再連續返回 5 次', ok, r.at ? `離開了（${r.why}）` : ok ? '' : `依序停在 ${first} → ${at}`)
  await page.close()
}

// 5. 返回、點一下輪流 20 次
{
  const page = await open()
  let left = null
  for (let i = 1; i <= 20 && !left; i++) {
    await tapBlank(page)
    const r = await androidBack(page)
    if (r.left) left = `第 ${i} 次離開（${r.why}）`
  }
  note('返回和點一下輪流 20 次', !left, left ?? '')
  await page.close()
}

// 6. 點過一下之後連續返回 30 次（孩子一直滑返回、都沒有碰畫面）
{
  const page = await open()
  await tapBlank(page)
  const r = await backs(page, 30)
  note('點過一下之後連續返回 30 次', r.at === 0, r.at ? `第 ${r.at} 次離開（${r.why}）` : '')
  await page.close()
}

// 7. 連續返回到底之後，再點一下又補回來：再連續返回 10 次
{
  const page = await open()
  await tapBlank(page)
  await backs(page, 30)
  await tapBlank(page)
  const r = await backs(page, 10)
  note('返回 30 次後點一下，再連續返回 10 次', r.at === 0, r.at ? `第 ${r.at} 次離開（${r.why}）` : '')
  await page.close()
}

// 8. App 裡的返回上一層不變：著色本 → 畫畫（選白紙還是著色本）→ 首頁，首頁再返回停在首頁
{
  const page = await open()
  await tapHome(page, door('draw'))
  const inDraw = await waitRoute(page, 'draw')
  await ev(page, "import('/dodo-adventure/src/lib/nav.ts').then((m) => m.go({ name: 'coloring' }))")
  await waitRoute(page, 'coloring')
  await page.waitForTimeout(1500)
  const seen = []
  let left = null
  for (const want of ['draw', 'home', 'home']) {
    const r = await androidBack(page)
    if (r.left) {
      left = r.why
      break
    }
    await waitRoute(page, want, 3000)
    seen.push(await where(page))
    await page.waitForTimeout(1200)
  }
  const ok = inDraw && !left && seen.join() === 'draw,home,home'
  note('著色本連續返回：畫畫 → 首頁 → 停在首頁', ok, !inDraw ? '點門沒有進到畫畫' : left ? `離開了（${left}）` : ok ? '' : `依序停在 ${seen.join(' → ')}`)
  await page.close()
}

// 9. 上限：點過一下之後一直返回、都沒碰畫面，第幾次才離開（只記下來）
{
  const page = await open()
  await tapBlank(page)
  const r = await backs(page, 60)
  note('點過一下之後一直返回不碰畫面', true, r.at ? `第 ${r.at} 次才離開（中間碰一下畫面就補滿）` : '60 次都留住', true)
  await page.close()
}

// ── CloseWatcher（Android 返回先交給它）──────────────────────
// Chrome Android 的返回會先交給網頁的 CloseWatcher；電腦上沒有返回手勢，Esc 走同一套 CloseWatcher，用 Esc 模擬。
// Esc 不算使用者操作，可以量「剛開還沒點過」的情況。接住了就不換上一頁：歷史紀錄的位置不能動。

const navIndex = async (page) => (await cdps.get(page).send('Page.getNavigationHistory')).currentIndex
/** 返回手勢交給 CloseWatcher（Esc）；回傳歷史紀錄有沒有被動到 */
async function closeRequest(page) {
  const before = await navIndex(page)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(350)
  return { moved: (await navIndex(page)) !== before || !page.url().startsWith(base) }
}

/** 不點畫面就進一堂課（像開機回到上一次的畫面），返回一次：要被 CloseWatcher 接住、回到首頁 */
async function lessonThenBack(page) {
  await ev(page, "import('/dodo-adventure/src/lib/nav.ts').then((m) => m.go({ name: 'lesson', subject: 'math' }))")
  if (!(await waitRoute(page, 'lesson'))) return '進不了課'
  await page.waitForTimeout(1200)
  const r = await closeRequest(page)
  if (r.moved) return '換了上一頁（沒被 CloseWatcher 接住）'
  if (!(await waitRoute(page, 'home', 4000))) return `沒有回首頁（停在 ${await where(page)}）`
  await page.waitForTimeout(1200)
  return null
}

// 10. 剛開還沒點過：進課、返回回首頁，連續 8 輪都被 CloseWatcher 接住
{
  const page = await open()
  let bad = null
  for (let i = 1; i <= 8 && !bad; i++) {
    const why = await lessonThenBack(page)
    if (why) bad = `第 ${i} 輪${why}`
  }
  note('CloseWatcher：剛開還沒點過，進課再返回連續 8 輪', !bad, bad ?? '')
  await page.close()
}

// 11. 還沒點過就在一堂課裡（開機回到上一次的畫面那種）：返回回首頁，再連續返回 5 次停在首頁
{
  const page = await open()
  await ev(page, "import('/dodo-adventure/src/lib/nav.ts').then((m) => m.go({ name: 'lesson', subject: 'math' }))")
  await waitRoute(page, 'lesson')
  await page.waitForTimeout(1500)
  const r1 = await closeRequest(page)
  const home = await waitRoute(page, 'home', 4000)
  await page.waitForTimeout(1200)
  let bad = r1.moved ? '第 1 次換了上一頁' : null
  for (let i = 2; i <= 6 && !bad; i++) if ((await closeRequest(page)).moved) bad = `第 ${i} 次換了上一頁`
  const at = await where(page)
  note('CloseWatcher：還沒點過，一堂課返回回首頁，再連續返回 5 次', !bad && home && at === 'home', bad ?? (!home ? '返回沒有回首頁' : at === 'home' ? '' : `停在 ${at}`))
  await page.close()
}

// 12. 點過一下之後：進課、返回回首頁 8 輪，再在首頁連續返回 45 次（比陷阱紀錄多），歷史紀錄都不動
{
  const page = await open()
  await tapBlank(page)
  let bad = null
  for (let i = 1; i <= 8 && !bad; i++) {
    const why = await lessonThenBack(page)
    if (why) bad = `第 ${i} 輪${why}`
  }
  for (let i = 1; i <= 45 && !bad; i++) if ((await closeRequest(page)).moved) bad = `首頁第 ${i} 次換了上一頁`
  note('CloseWatcher：點過一下，進課再返回 8 輪，首頁再連續返回 45 次', !bad && (await where(page)) === 'home', bad ?? '')
  await page.close()
}

await ctx.close()
const checked = results.filter((r) => !r.info)
const bad = checked.filter((r) => !r.ok)
console.log(`\n共 ${checked.length} 項，離開 App ${bad.length} 項`)
process.exit(bad.length ? 1 : 0)
