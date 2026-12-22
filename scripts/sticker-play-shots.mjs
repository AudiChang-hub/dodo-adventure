// 貼貼樂（T-187）的實機檢查和截圖：node scripts/sticker-play-shots.mjs [網址] [輸出資料夾]
// 先自己開 dev server（npx vite --host 127.0.0.1 --port 5391 --strictPort），再跑這支。用 Playwright 的觸控（CDP 的 touch 事件，跟平板一樣）照三歲的操作：
// 舊資料打開（貼紙一張不少）、拖一張到場景（拖著時貼紙在手指下面、放開的地方就是手指放開的地方）、點一下再點場景、移動、拖回口袋、
// 拖到一半放手、兩根手指一起拖、容器被縮放位移時拖、亂點連點、換場景、重新載入位置還在、返回鍵一步回貼紙本（T-201）、紀錄有寫、按鈕沒被蓋住，
// 平板橫向 1200×786 和手機直式 390×844（只看不跑版）、沒有貼紙的那一頁。
// 預設寫到主 repo 的 docs/T-187/（worktree 裡的 docs/ 不會留下來）。有任何一項不合格就 exit 1。
// T-201 起貼貼樂是路由 sticker-play（貼紙本的格子裡的入口進去）；貼紙本的格子另外由 scripts/check-sticker-book.mjs 檢查。
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'

const URL = process.argv[2] ?? 'http://127.0.0.1:5391/dodo-adventure/'
const OUT = path.resolve(process.argv[3] ?? path.join(process.cwd().replace(/[\\/]\.claude[\\/]worktrees[\\/][^\\/]+$/, ''), 'docs', 'T-187'))
fs.mkdirSync(OUT, { recursive: true })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const env403 = new Set()
const check = (name, pass, detail = '') => {
  results.push({ name, pass, detail })
  console.log(`${pass ? '✓' : '✗'} ${name}${detail ? `：${detail}` : ''}`)
}
const ARTS = ['t-rex', 'rocket', 'lion', 'strawberry', 'rainbow', 'dolphin', 'fire-engine', 'teddy-bear', 'butterfly', 'bus', 'sauropod', 'police-car', 'penguin', 'tractor']

/** 寫進 n 張挑過的貼紙（跟三歲測試一樣的舊資料）、拿掉 stickerPlay（T-187 以前沒有），停在貼紙本 */
async function open(browser, viewport, n, { keepBoard = false } = {}) {
  const ctx = await browser.newContext({ viewport, hasTouch: true, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  // 開發伺服器從 worktree 讀不到 junction 連過去的字型（@fs 403）：環境問題，不算 App 的錯，另外記
  page.on('response', (r) => r.status() === 403 && r.url().includes('/@fs/') && env403.add(r.url().replace(/^.*\/node_modules\//, '')))
  page.on('console', (m) => m.type() === 'error' && !/status of 403/.test(m.text()) && errors.push(m.text()))
  await page.goto(URL)
  await page.waitForSelector('.scene', { timeout: 60_000 })
  await seed(page, n, keepBoard)
  await page.reload()
  await page.waitForSelector(n ? '.sticker-play' : '.sticker-book.is-empty', { timeout: 60_000 })
  await wait(900)
  return { ctx, page, errors }
}

async function seed(page, n, keepBoard) {
  await page.evaluate(
    async ({ n, ARTS, keepBoard }) => {
      await new Promise((res, rej) => {
        const rq = indexedDB.open('dodo-adventure')
        rq.onerror = () => rej(rq.error)
        rq.onsuccess = () => {
          const db = rq.result
          const tx = db.transaction('kv', 'readwrite')
          const st = tx.objectStore('kv')
          st.put({ key: 'settings', value: { freePlay: 'always', eyeBreakEvery: 60, dailyMinutes: 240, defaultsV: 5 } })
          const t0 = Date.now() - n * 3_600_000
          const log = Array.from({ length: n }, (_, i) => ({ id: `stk-test-${i}`, ts: t0 + i * 3_600_000, date: '2026-11-01', kind: 'sticker', art: ARTS[i % ARTS.length], seed: 500 + i * 13, why: { round: 1, learn: 0, fix: 0, level: 0 } }))
          st.put({ key: 'achieve', value: { v: 2, best: {}, fixes: 0, picks: [], card: { stars: 0, why: { round: 0, learn: 0, fix: 0, level: 0 }, feature: { art: 't-rex', seed: 1 } }, log, seen: log.map((m) => m.id), since: 0 } })
          if (!keepBoard) st.delete('stickerPlay')
          tx.oncomplete = () => {
            db.close()
            res()
          }
          tx.onerror = () => rej(tx.error)
        }
      })
      sessionStorage.setItem('dodo.resume', 'sticker-play')
    },
    { n, ARTS, keepBoard },
  )
}

const kv = (page, key) =>
  page.evaluate(
    (key) =>
      new Promise((res) => {
        const rq = indexedDB.open('dodo-adventure')
        rq.onsuccess = () => {
          const g = rq.result.transaction('kv').objectStore('kv').get(key)
          g.onsuccess = () => {
            rq.result.close()
            res(g.result?.value ?? null)
          }
        }
      }),
    key,
  )
const attempts = (page) =>
  page.evaluate(
    () =>
      new Promise((res) => {
        const rq = indexedDB.open('dodo-adventure')
        rq.onsuccess = () => {
          const g = rq.result.transaction('attempts').objectStore('attempts').getAll()
          g.onsuccess = () => {
            rq.result.close()
            res(g.result.filter((a) => a.game === 'sticker-play'))
          }
        }
      }),
  )

/** 畫面上的狀態：口袋幾張、場景上幾張（含位置）、拿著哪一張、正在拖哪一張 */
const state = (page) =>
  page.evaluate(() => {
    const root = document.querySelector('.sticker-play')
    const mid = (e) => {
      const r = e.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }
    }
    return {
      scene: root?.dataset.scene,
      held: root?.dataset.held ?? null,
      pocket: [...document.querySelectorAll('[data-pocket]')].map((e) => ({ key: e.dataset.pocket, ...mid(e) })),
      placed: [...document.querySelectorAll('[data-placed]')].map((e) => ({ key: e.dataset.placed, ...mid(e) })),
      ghost: [...document.querySelectorAll('.sp-ghost')].map(mid),
      route: document.querySelector('.sb-grid') && !document.querySelector('.sticker-play') ? 'stickers' : document.querySelector('.screen.home') && !document.querySelector('.sticker-play') ? 'home' : 'sticker-play',
    }
  })

// ── CDP 觸控：跟平板上的手指一樣（pointerType touch）──
async function touch(page) {
  const cdp = await page.context().newCDPSession(page)
  const send = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id, radiusX: 8, radiusY: 8, force: 1 })) })
  return {
    async drag(from, to, { steps = 14, release = true, during } = {}) {
      await send('touchStart', [from])
      for (let i = 1; i <= steps; i++) {
        await send('touchMove', [[from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps]])
        await wait(16)
      }
      if (during) await during()
      if (release) await send('touchEnd', [])
      else await send('touchCancel', [])
      await wait(250)
    },
    async two(a, b, ta, tb) {
      await send('touchStart', [a, b])
      for (let i = 1; i <= 10; i++) {
        const f = i / 10
        await send('touchMove', [
          [a[0] + (ta[0] - a[0]) * f, a[1] + (ta[1] - a[1]) * f],
          [b[0] + (tb[0] - b[0]) * f, b[1] + (tb[1] - b[1]) * f],
        ])
        await wait(16)
      }
      await send('touchEnd', [])
      await wait(250)
    },
    async tap([x, y]) {
      await send('touchStart', [[x, y]])
      await wait(40)
      await send('touchEnd', [])
      await wait(120)
    },
  }
}

const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) })
const dist = (a, b) => Math.hypot(a.x - b[0], a.y - b[1])

const browser = await chromium.launch()
try {
  // ── 平板橫向：舊資料 14 張 ──
  const N = 14
  const { page, errors } = await open(browser, { width: 1200, height: 786 }, N)
  const t = await touch(page)
  let s = await state(page)
  check('舊資料打開：14 張全部在口袋裡、場景上沒有', s.pocket.length === N && s.placed.length === 0, `口袋 ${s.pocket.length}、場景 ${s.placed.length}`)
  const board0 = await kv(page, 'stickerPlay')
  check('舊資料：第一次打開就存好 stickerPlay，舊貼紙都算看過（不會一起亮）', !!board0 && board0.known.length === N && !(await page.locator('.sp-pocket-item.is-fresh').count()), JSON.stringify(board0)?.slice(0, 80))
  // 一進來那句說完，示範的手指把口袋裡的第一張拖到場景上（他還沒碰畫面）
  let demoAt = -1
  for (let i = 0; i < 60 && demoAt < 0; i++) {
    await wait(150)
    if (await page.locator('[data-demo]').count()) demoAt = i * 150
  }
  await wait(900)
  await shot(page, '01-一進來-示範把貼紙拖到場景')
  check('一進來：還沒貼過，示範的手指把口袋的第一張拖到場景', demoAt >= 0, `${demoAt} ms 出現`)
  await wait(2000)

  const sceneBox = await page.locator('.sp-scene').boundingBox()
  const pocketBox = await page.locator('.sp-pocket').boundingBox()
  check('場景在字幕那條路下面、口袋在場景下面，彼此不重疊', sceneBox.y >= 80 && sceneBox.y + sceneBox.height <= pocketBox.y, `場景 ${Math.round(sceneBox.x)},${Math.round(sceneBox.y)} ${Math.round(sceneBox.width)}×${Math.round(sceneBox.height)}；口袋 y ${Math.round(pocketBox.y)}～${Math.round(pocketBox.y + pocketBox.height)}`)

  // 1. 從口袋拖到場景：拖著時貼紙在手指下面，放開的地方就是手指放開的地方
  const p0 = s.pocket[0]
  const to1 = [Math.round(sceneBox.x + sceneBox.width * 0.3), Math.round(sceneBox.y + sceneBox.height * 0.62)]
  let ghostOff = null
  await t.drag([p0.x, p0.y], to1, {
    during: async () => {
      const g = (await state(page)).ghost[0]
      ghostOff = g ? dist(g, to1) : null
      await shot(page, '02-拖著一張-貼紙在手指下面')
    },
  })
  s = await state(page)
  let got = s.placed.find((x) => x.key === p0.key)
  check('拖著的時候：貼紙中心就在手指下面', ghostOff != null && ghostOff <= 1.5, `差 ${ghostOff?.toFixed(2)} px`)
  check('從口袋拖到場景放開：貼在手指放開的地方', !!got && dist(got, to1) <= 1.5, got ? `差 ${dist(got, to1).toFixed(2)} px` : '沒貼上去')
  check('貼上去以後口袋少一張、場景多一張', s.pocket.length === N - 1 && s.placed.length === 1)

  // 2. 點一下拿起來、再點場景
  const p1 = s.pocket[0]
  await t.tap([p1.x, p1.y])
  const held = (await state(page)).held
  await shot(page, '03-點一下拿起來-口袋那張浮起來')
  const to2 = [Math.round(sceneBox.x + sceneBox.width * 0.72), Math.round(sceneBox.y + sceneBox.height * 0.45)]
  await t.tap(to2)
  s = await state(page)
  got = s.placed.find((x) => x.key === p1.key)
  check('點口袋那張 → 拿起來；再點場景 → 貼在點的地方（不用拖也能貼，TOUCH-2）', held === p1.key && !!got && dist(got, to2) <= 1.5, got ? `差 ${dist(got, to2).toFixed(2)} px` : `held ${held}`)

  // 3. 移動場景上的貼紙
  const to3 = [Math.round(sceneBox.x + sceneBox.width * 0.55), Math.round(sceneBox.y + sceneBox.height * 0.8)]
  const on1 = s.placed.find((x) => x.key === p0.key)
  await t.drag([on1.x, on1.y], to3)
  s = await state(page)
  got = s.placed.find((x) => x.key === p0.key)
  check('場景上的貼紙拖著移動：到手指放開的地方', !!got && dist(got, to3) <= 1.5, got ? `差 ${dist(got, to3).toFixed(2)} px` : '不見了')

  // 4. 點場景上的貼紙：會動、念名字
  await t.tap([got.x, got.y])
  await wait(300)
  const moved = await page.locator(`[data-placed="${p0.key}"]`).getAttribute('data-move')
  check('點場景上的貼紙：照種類動一下', !!moved, `data-move=${moved}`)
  await wait(1800)

  // 5. 拖回口袋
  const on2 = (await state(page)).placed.find((x) => x.key === p1.key)
  await t.drag([on2.x, on2.y], [pocketBox.x + pocketBox.width * 0.6, pocketBox.y + pocketBox.height / 2])
  s = await state(page)
  check('場景上的拖回口袋：拿下來，口袋多一張', !s.placed.some((x) => x.key === p1.key) && s.pocket.length === N - 1, `口袋 ${s.pocket.length}、場景 ${s.placed.length}`)

  // 6. 拖到一半放手（系統把手指接走）、拖到場景外面（小圖上）放開：回到原來的地方
  const before6 = JSON.stringify(await kv(page, 'stickerPlay'))
  const p2 = s.pocket[0]
  await t.drag([p2.x, p2.y], [sceneBox.x + 200, sceneBox.y + 200], { release: false })
  const on3 = (await state(page)).placed[0]
  const thumb = await page.locator('[data-scene-pick="sky"]').boundingBox()
  await t.drag([on3.x, on3.y], [thumb.x + thumb.width / 2, thumb.y + thumb.height / 2])
  s = await state(page)
  const after6 = JSON.stringify(await kv(page, 'stickerPlay'))
  const stay = s.placed.find((x) => x.key === on3.key)
  check('拖到一半放手、拖到小圖上放開：回到原來的地方，資料不變', before6 === after6 && !!stay && dist(stay, [on3.x, on3.y]) <= 1.5 && s.pocket.length === N - 1 && !s.ghost.length && s.scene === 'dino')

  // 7. 兩根手指一起從口袋拖：只認第一根（TOUCH-3）
  const [a, b] = s.pocket
  await t.two([a.x, a.y], [b.x, b.y], [sceneBox.x + 300, sceneBox.y + 150], [sceneBox.x + 600, sceneBox.y + 150])
  s = await state(page)
  check('兩根手指一起拖：只貼上一張', s.placed.length === 2 && s.pocket.length === N - 2, `口袋 ${s.pocket.length}、場景 ${s.placed.length}`)

  // 8. 容器被縮放、位移時拖（T-178 積木對不準那一類）：放開的地方還是手指放開的地方
  await page.evaluate(() => {
    document.querySelector('.sticker-play').style.transform = 'translate(18px, 9px) scale(0.9)'
  })
  await wait(200)
  const sb2 = await page.locator('.sp-scene').boundingBox()
  const p3 = (await state(page)).pocket[0]
  const to8 = [Math.round(sb2.x + sb2.width * 0.2), Math.round(sb2.y + sb2.height * 0.3)]
  let ghost8 = null
  await t.drag([p3.x, p3.y], to8, { during: async () => (ghost8 = (await state(page)).ghost[0]) })
  got = (await state(page)).placed.find((x) => x.key === p3.key)
  check('畫面被縮放 0.9、位移時拖：拖著的在手指下面、放開的地方就是手指的地方', !!got && dist(got, to8) <= 1.5 && ghost8 && dist(ghost8, to8) <= 1.5, got ? `放開差 ${dist(got, to8).toFixed(2)} px、拖著差 ${dist(ghost8, to8).toFixed(2)} px` : '沒貼上去')
  await page.evaluate(() => {
    document.querySelector('.sticker-play').style.transform = ''
  })
  await wait(200)

  // 9. 口袋左右滑：是捲口袋，不會拿起來
  const pk = await page.locator('.sp-pocket-row').boundingBox()
  const sl0 = await page.locator('.sp-pocket-row').evaluate((e) => e.scrollLeft)
  await t.drag([pk.x + pk.width * 0.7, pk.y + pk.height / 2], [pk.x + pk.width * 0.25, pk.y + pk.height / 2 + 6])
  const sl1 = await page.locator('.sp-pocket-row').evaluate((e) => e.scrollLeft)
  s = await state(page)
  check('口袋左右滑：捲口袋，沒有拿起來', sl1 > sl0 && s.placed.length === 3 && !s.ghost.length, `scrollLeft ${sl0} → ${sl1}`)
  await page.locator('.sp-pocket-row').evaluate((e) => (e.scrollLeft = 0))

  // 10. 換場景、貼一張
  await t.tap([thumb.x + thumb.width / 2, thumb.y + thumb.height / 2])
  await wait(500)
  s = await state(page)
  const p4 = s.pocket[0]
  const to10 = [Math.round(sceneBox.x + sceneBox.width * 0.5), Math.round(sceneBox.y + sceneBox.height * 0.35)]
  await t.drag([p4.x, p4.y], to10)
  s = await state(page)
  check('換到天空：場景換了、恐龍谷的貼紙不在這一頁、貼得上去', s.scene === 'sky' && s.placed.length === 1 && dist(s.placed[0], to10) <= 1.5)
  await wait(600)
  await shot(page, '04-換到天空貼一張')
  await t.tap([(await page.locator('[data-scene-pick="dino"]').boundingBox()).x + 46, (await page.locator('[data-scene-pick="dino"]').boundingBox()).y + 46])
  await wait(600)
  await shot(page, '05-恐龍谷貼了三張')

  // 11. 亂點、連點、拖一小段、多指（三歲亂點）
  let rs = 11
  const rnd = () => ((rs = (rs * 1103515245 + 12345) % 2 ** 31) / 2 ** 31)
  for (let i = 0; i < 60; i++) {
    const x = 130 + rnd() * 1050
    const y = 120 + rnd() * 650
    const r = rnd()
    if (r < 0.6) await t.tap([x, y])
    else if (r < 0.85) await t.drag([x, y], [x + rnd() * 160 - 80, y - rnd() * 160], { steps: 4 })
    else await t.two([x, y], [x + 80, y + 40], [x + 20, y - 60], [x + 120, y - 10])
  }
  const spam = (await state(page)).pocket[0]
  if (spam) for (let i = 0; i < 10; i++) await t.tap([spam.x, spam.y])
  await wait(800)
  s = await state(page)
  const board11 = await kv(page, 'stickerPlay')
  check('亂點 60 下、連點 10 下、拖一小段、多指之後：還在貼紙本、貼紙 14 張不多不少、沒有錯誤', s.route === 'sticker-play' && s.pocket.length + board11.placed.length === N && new Set(board11.placed.map((p) => p.key)).size === board11.placed.length && !s.ghost.length && !errors.length, `口袋 ${s.pocket.length} + 場景 ${board11.placed.length}；錯誤 ${errors.length} ${[...new Set(errors)].slice(0, 3).join(' | ')}`)

  // 12. 按鈕沒被蓋住（返回鍵、場景小圖、口袋裡看得到的貼紙）
  const covered = await page.evaluate(() => {
    const bad = []
    const els = [document.querySelector('.back-btn'), ...document.querySelectorAll('[data-scene-pick]'), ...document.querySelectorAll('[data-pocket]')]
    const pocket = document.querySelector('.sp-pocket-row').getBoundingClientRect()
    for (const e of els) {
      const r = e.getBoundingClientRect()
      const x = r.left + r.width / 2
      const y = r.top + r.height / 2
      if (e.dataset.pocket && (x < pocket.left + 20 || x > pocket.right - 20)) continue
      const hit = document.elementFromPoint(x, y)
      if (!hit || !(e === hit || e.contains(hit))) bad.push(`${e.className} ${e.dataset.pocket ?? e.dataset.scenePick ?? ''} (${Math.round(x)},${Math.round(y)}) ← ${hit?.className?.baseVal ?? hit?.className}`)
      if (r.width < 90 || r.height < 90) bad.push(`${e.className} 只有 ${Math.round(r.width)}×${Math.round(r.height)}`)
    }
    return bad
  })
  check('1200×786：返回鍵、場景小圖、口袋的貼紙都沒被擋住、都 ≥ 90 px', !covered.length, covered.join('；'))

  // 13. 重新載入：位置還在、還在上次的場景
  const saved = await kv(page, 'stickerPlay')
  const shown = (await state(page)).placed.map((p) => [p.key, Math.round(p.x), Math.round(p.y)])
  await page.evaluate(() => sessionStorage.setItem('dodo.resume', 'sticker-play'))
  await page.reload()
  await page.waitForSelector('.sticker-play', { timeout: 60_000 })
  await wait(1200)
  const again = await kv(page, 'stickerPlay')
  const shown2 = (await state(page)).placed.map((p) => [p.key, Math.round(p.x), Math.round(p.y)])
  check('重新載入：貼的位置一模一樣、還在上次的場景', JSON.stringify(again.placed) === JSON.stringify(saved.placed) && JSON.stringify(shown2) === JSON.stringify(shown) && (await state(page)).scene === saved.scene, `場景上 ${shown2.length} 張`)

  // 14. 返回鍵點一下回貼紙本（T-201：貼貼樂是貼紙本的下一層）；離開時寫一筆紀錄
  const back = await page.locator('.back-btn').boundingBox()
  await t.tap([back.x + back.width / 2, back.y + back.height / 2])
  await page.waitForSelector('.sb-grid', { timeout: 10_000 }).catch(() => {})
  await wait(800)
  const home = (await state(page)).route === 'stickers'
  check('返回鍵點一下 → 貼紙本（格子）', home)
  const logs = await attempts(page)
  const last = logs.at(-1)
  check('離開時記一筆（貼紙本 sticker-play、explore、待幾秒、貼了幾張）', !!last && last.phase === 'explore' && last.station === 'sticker' && last.metrics.sec >= 1 && last.metrics.owned === N && 'placed' in last.metrics, last ? JSON.stringify(last.metrics) : '沒有紀錄')
  await shot(page, '06-回首頁-貼紙板')
  await page.context().close()

  // ── 新拿到一張：口袋最前面、亮一下 ──
  {
    const { page, errors } = await open(browser, { width: 1200, height: 786 }, N)
    await page.evaluate(async () => (await import('/dodo-adventure/src/lib/nav.ts')).go({ name: 'home' }))
    await page.waitForSelector('.screen.home', { timeout: 20_000 })
    await seed(page, N + 1, true)
    await page.reload()
    await page.waitForSelector('.sticker-play', { timeout: 60_000 })
    await wait(1500)
    const fresh = await page.locator('.sp-pocket-item.is-fresh').count()
    const first = await page.locator('[data-pocket]').first().getAttribute('data-pocket')
    check('新拿到一張：口袋最前面、只有它亮', fresh === 1 && first === `stk-test-${N}`, `亮 ${fresh} 張、第一張 ${first}`)
    await shot(page, '07-新拿到一張-口袋最前面亮一下')
    check('沒有錯誤（新拿到）', !errors.length, errors.join(' | '))
    await page.context().close()
  }

  // ── 手機直式：只看不跑版 ──
  {
    const { page, errors } = await open(browser, { width: 390, height: 844 }, N, { keepBoard: false })
    await wait(2500)
    const t2 = await touch(page)
    const sb = await page.locator('.sp-scene').boundingBox()
    const p = (await state(page)).pocket[0]
    await t2.drag([p.x, p.y], [sb.x + sb.width / 2, sb.y + sb.height / 2])
    const over = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll('.sp-scene, .sp-pocket, .sp-scenes')].some((e) => e.getBoundingClientRect().right > innerWidth + 1))
    check('手機直式 390×844：沒有水平捲動、場景和口袋都在畫面裡、拖得上去', !over && (await state(page)).placed.length === 1 && !errors.length, errors.join(' | '))
    await shot(page, '08-手機直式')
    await page.context().close()
  }

  // ── 沒有貼紙：照舊是剪影和三堂課的門 ──
  {
    const { page, errors } = await open(browser, { width: 1200, height: 786 }, 0)
    await wait(2500)
    const doors = await page.locator('.sb-empty [data-go]').count()
    check('沒有貼紙：剪影＋三扇課的門（T-141 照舊）', doors === 3 && !errors.length, `門 ${doors}`)
    await shot(page, '09-沒有貼紙')
    await page.context().close()
  }
} finally {
  await browser.close()
  fs.writeFileSync(path.join(OUT, 'checks.json'), JSON.stringify(results, null, 2))
}
const bad = results.filter((r) => !r.pass)
if (env403.size) console.log(`\n（環境）開發伺服器 403 的檔案 ${env403.size} 個，都是 node_modules junction 的字型：${[...env403].slice(0, 3).join('、')}…`)
console.log(`\n${results.length - bad.length}/${results.length} 項合格；截圖在 ${OUT}`)
process.exit(bad.length ? 1 : 0)
