// 遊戲角（T-205）的實機檢查和截圖：node scripts/check-corner-new.mjs [輸出資料夾]；ONLY=drive,fire,pick,buddy,phone 只跑一段
// 用 Playwright 的觸控照三歲的操作走：選單四張、畫路（拖、點石頭、亂畫）、出發、消防車（按住、點）、梯子、夥伴、兩週輪換、家長釘住、手機不跑版。
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'
import { startVite } from './devserver/start.mjs'
import { armed, baseKv, dragTo, getKv, go, noHScroll, open as openAt, overlap, pages, route, tapSel, todayStr, wait } from './devserver/dex-kit.mjs'

const OUT = path.resolve(process.argv[2] ?? path.join(process.cwd().replace(/[\\/]\.claude[\\/]worktrees[\\/][^\\/]+$/, ''), 'docs', 'T-203', '截圖'))
fs.mkdirSync(OUT, { recursive: true })
const vite = await startVite({ name: 'corner-new', portEnv: 'CORNER_NEW_PORT', tail: '不合格 ? 項' })
const URL = `${vite.origin}/dodo-adventure/`
const results = []
const check = (name, pass, detail = '') => {
  results.push(!!pass)
  console.log(`${pass ? '✓' : '✗'} ${name}${detail ? `：${detail}` : ''}`)
}
const browser = await chromium.launch()
const TAB = { width: 1200, height: 786 }
const PHONE = { width: 390, height: 844 }
const D = todayStr()
const OLD = 'stk-test-2'
const kvOf = (more = {}) => ({ ...baseKv(14, { freePlay: 'always' }), pals: { [OLD]: { together: 12, shownStage: 2, acc: 'crown' } }, buddy: { date: D, id: OLD }, 'pals.grew': D, ...more })
const open = (vp, kv) => openAt(URL, browser, vp, kv, ['lesson.log', 'drive.state', 'fire.state'])
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) })
const done = async (o, what) => {
  check(`${what}：沒有錯誤`, o.errors.length === 0, o.errors.slice(0, 3).join(' | '))
  await o.ctx.close()
}
/** 板子座標（1120×600）換成畫面座標 */
const at = async (page, x, y) => {
  const b = await page.locator('.gb').boundingBox()
  return [b.x + (x / 1120) * b.width, b.y + (y / 600) * b.height]
}
const attempts = (page, game) =>
  page.evaluate(
    (game) =>
      new Promise((res) => {
        const rq = indexedDB.open('dodo-adventure')
        rq.onsuccess = () => {
          const g = rq.result.transaction('attempts').objectStore('attempts').getAll()
          g.onsuccess = () => (rq.result.close(), res(g.result.filter((a) => a.game === game)))
        }
      }),
    game,
  )
/** 每個按鈕都夠大（≥ 90px）、都在畫面裡 */
const bigEnough = (page, sel, min = 90) =>
  page.evaluate(
    ([sel, min]) =>
      [...document.querySelectorAll(sel)]
        .map((e) => e.getBoundingClientRect())
        .filter((r) => r.width < min || r.height < min || r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight)
        .map((r) => `${Math.round(r.width)}×${Math.round(r.height)}@${Math.round(r.x)},${Math.round(r.y)}`)
        .join(' '),
    [sel, min],
  )

const pick = async () => {
  const o = await open(TAB, kvOf({ 'corner.seen': ['maze', 'memory', 'blocks', 'fossil'] }))
  const { page } = o
  await go(page, { name: 'logic' })
  await page.waitForSelector('[data-pick]')
  await page.waitForSelector('.lg-pick-hand', { timeout: 15_000 }).catch(() => {})
  check('選單：新的那張有手指著（畫路開車）', (await page.locator('[data-pick="drive"] .lg-pick-hand').count()) === 1)
  await wait(700)
  await shot(page, '50-平板-遊戲角-四張')
  check('選單：積木、挖化石、畫路開車、消防車', (await page.locator('[data-pick]').evaluateAll((els) => els.map((e) => e.dataset.pick).join())) === 'blocks,fossil,drive,fire')
  await done(o, '選單')

  // 滿兩週：最少玩的換下來；釘住的不換
  for (const pin of [null, 'fossil']) {
    const p = await open(TAB, kvOf({ 'corner.rota': { games: ['blocks', 'fossil', 'drive', 'fire'], since: todayStr(15), rested: {} }, 'corner.seen': ['maze', 'memory', 'blocks', 'fossil', 'drive', 'fire'], ...(pin ? { 'corner.pin': pin } : {}) }))
    await p.page.evaluate(async () => {
      const m = await import('/dodo-adventure/src/lib/explore.ts')
      for (const g of ['blocks', 'drive', 'fire', 'fire', 'drive', 'blocks']) m.logExplore({ game: 'corner', skill: 'corner:play', itemId: g, ms: 1 })
    })
    // 開頁時要重新算：寫好紀錄再重開
    await p.page.evaluate(async (s) => {
      const { setKV } = await import('/dodo-adventure/src/lib/db.ts')
      await setKV('corner.rota', s)
    }, { games: ['blocks', 'fossil', 'drive', 'fire'], since: todayStr(15), rested: {} })
    await p.page.reload()
    await p.page.waitForSelector('.screen')
    await go(p.page, { name: 'logic' })
    await p.page.waitForSelector('[data-pick]')
    const now = await p.page.locator('[data-pick]').evaluateAll((els) => els.map((e) => e.dataset.pick).join())
    check(pin ? '釘住挖化石：換掉別張' : '滿兩週：沒玩的挖化石換成迷宮', pin ? now.includes('fossil') && now.includes('maze') : now === 'blocks,maze,drive,fire', now)
    await wait(3000)
    check('輪回來的迷宮不說 Something new', (await p.page.locator('.lg-pick-hand').count()) === 0)
    if (!pin) await shot(p.page, '51-平板-遊戲角-兩週後輪換')
    await done(p, '輪換')
  }
}

const drive = async () => {
  const o = await open(TAB, kvOf())
  const { page } = o
  await go(page, { name: 'logic-play', game: 'drive' })
  await page.waitForSelector('.drv-card')
  await wait(1600)
  await shot(page, '52-平板-畫路-選車')
  check('選車：4 台、夠大、在畫面裡', (await page.locator('.drv-card').count()) === 4 && !(await bigEnough(page, '.drv-card', 112)))
  check('沒有給大人看的小字', (await page.locator('.coplay-hint').count()) === 0)
  await tapSel(page, '.drv-card >> nth=1')
  await page.waitForSelector('.drv-prop')
  await wait(400)
  check('還沒畫：沒有出發', (await page.locator('.drv-go').count()) === 0)
  const pts = []
  for (let i = 0; i <= 24; i++) pts.push(await at(page, 150 + i * 28, 440 - 130 * Math.sin((i / 24) * Math.PI * 1.6)))
  await dragTo(page, pts, 4)
  await wait(400)
  check('畫一段就能出發', (await page.locator('.drv-go').count()) === 1)
  for (const p of ['puddle', 'bridge', 'ramp']) {
    await tapSel(page, `[data-prop-btn="${p}"]`)
    await wait(250)
  }
  check('三個東西都放上路了', (await page.locator('[data-prop]').count()) === 3)
  check('按鈕 ≥ 90px、在畫面裡、出發不壓別的', !(await bigEnough(page, '.gb-btn')) && (await overlap(page, '.drv-go', '.drv-redo')) === false && (await overlap(page, '.drv-redo', '.drv-prop:last-child')) === false, await bigEnough(page, '.gb-btn'))
  await wait(400)
  await shot(page, '53-平板-畫路-畫好了')
  // 連點出發
  const gb = await page.locator('.drv-go').boundingBox()
  for (let i = 0; i < 3; i++) await page.touchscreen.tap(gb.x + 60, gb.y + 60)
  await page.waitForSelector('.drv-view[data-phase="go"]')
  await wait(3400)
  await shot(page, '54-平板-畫路-開車中')
  check('夥伴坐在車上', (await page.locator('.drv-seat .gb-pal').count()) === 1)
  // 開車中亂點亂畫：不會壞
  await dragTo(page, [await at(page, 300, 300), await at(page, 700, 350)], 4)
  await page.waitForSelector('.drv-view[data-phase="rest"]', { timeout: 40_000 })
  await wait(900)
  await shot(page, '55-平板-畫路-睡覺')
  check('開完停在再畫一條／回首頁，不自己開下一局', (await page.locator('[data-next="again"]').count()) === 1 && (await page.locator('[data-next="home"]').count()) === 1)
  const rec = await attempts(page, 'logic-drive')
  check('記一筆 explore', rec.length === 1 && rec[0].phase === 'explore' && rec[0].metrics.done === 1 && rec[0].metrics.props === 3, JSON.stringify(rec[0]?.metrics))
  check('算陪伴（玩）', (await getKv(page, 'pals'))?.[OLD]?.last?.x === 'drive')
  const art = await page.evaluate(() => import('/dodo-adventure/src/lib/db.ts').then(async ({ db }) => (await db.drawings.toArray()).filter((d) => d.game === 'drive-road').map((d) => d.thumb)))
  check('他畫的路存進作品', art.length === 1 && art[0].length > 5000)
  if (art[0]) fs.writeFileSync(path.join(OUT, '55-作品縮圖-他畫的路.webp'), Buffer.from(art[0].split(',')[1], 'base64'))
  await tapSel(page, '[data-next="again"]')
  await page.waitForSelector('.drv-card')
  await wait(900)
  // 第二局：只點石頭，再重畫一次、亂畫
  await tapSel(page, '.drv-card')
  await page.waitForSelector('.drv-prop')
  await wait(300)
  await page.touchscreen.tap(...(await at(page, 330, 300)))
  await wait(300)
  check('點一顆石頭就有路、能出發', (await page.locator('.drv-go').count()) === 1)
  await tapSel(page, '.drv-redo')
  await wait(300)
  check('重畫：路收掉', (await page.locator('[data-road]').count()) === 0)
  for (const s of [[330, 300], [540, 390], [740, 260], [985, 190]]) {
    await page.touchscreen.tap(...(await at(page, ...s)))
    await wait(120)
  }
  await wait(300)
  await shot(page, '56-平板-畫路-點石頭')
  await tapSel(page, '.drv-go')
  await wait(2500)
  // 開到一半返回：一步回遊戲角
  await tapSel(page, '[data-back], .back-btn')
  await wait(900)
  check('開到一半返回：一步回選單', (await route(page)).name === 'logic')
  const rec2 = await attempts(page, 'logic-drive')
  check('中途離開也記一筆（done 0）', rec2.length === 2 && rec2.some((a) => a.metrics.done === 0))
  check('進遊戲角一次記一筆', (await attempts(page, 'corner')).length === 1)
  await done(o, '畫路')

  const s = await open(TAB, kvOf())
  await s.page.emulateMedia({ reducedMotion: 'reduce' })
  await go(s.page, { name: 'logic-play', game: 'drive' })
  await s.page.waitForSelector('.drv-card')
  await wait(1200)
  await tapSel(s.page, '.drv-card')
  await s.page.waitForSelector('.drv-prop')
  await s.page.touchscreen.tap(...(await at(s.page, 540, 390)))
  await wait(400)
  await tapSel(s.page, '.drv-go')
  check('減少動態：照樣開得到車庫', await s.page.waitForSelector('.drv-view[data-phase="rest"]', { timeout: 40_000 }).then(() => true, () => false))
  await done(s, '畫路（減少動態）')
}

const fire = async () => {
  for (const [i, place] of ['tree', 'roof', 'cake', 'camp'].entries()) {
    // 上次去哪裡用 kv 控制不了抽到哪個：固定 Math.random
    const o = await open(TAB, kvOf({ 'fire.state': { place: null, rounds: 0 } }))
    const { page } = o
    await page.evaluate((v) => (Math.random = () => v), i / 4 + 0.05)
    await go(page, { name: 'logic-play', game: 'fire' })
    await page.waitForSelector('.fr-truck-btn')
    await wait(1500)
    if (!i) await shot(page, '57-平板-消防車-出發')
    await tapSel(page, '.fr-truck-btn')
    await page.waitForSelector('.fr-view[data-phase="spray"]')
    check(`${place}：地點對`, (await page.locator('.fr-view').getAttribute('data-place')) === place)
    await wait(1800)
    await shot(page, `58-平板-消防車-${place}`)
    const cdp = await o.ctx.newCDPSession(page)
    const smokes = await page.evaluate((p) => import('/dodo-adventure/src/games/fire/plan.ts').then((m) => m.SCENES[p].smokes), place)
    for (const [k, s] of smokes.entries()) {
      const [x, y] = await at(page, s.x, s.y - 50)
      if (i % 2) {
        // 只會點
        for (let j = 0; j < 6; j++) {
          await page.touchscreen.tap(x, y)
          await wait(130)
        }
      } else {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
        await wait(900)
        if (!i && !k) await shot(page, '59-平板-消防車-噴水')
        await wait(1500)
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        await wait(200)
      }
    }
    check(`${place}：煙都不見了（${i % 2 ? '點' : '按住'}）`, (await page.locator('.fr-view').getAttribute('data-left')) === '0')
    await page.waitForSelector('.fr-ladder')
    await wait(900)
    check(`${place}：梯子鍵夠大`, !(await bigEnough(page, '.fr-ladder')))
    if (!i) await shot(page, '60-平板-消防車-梯子')
    await tapSel(page, '.fr-ladder')
    await wait(1250)
    await shot(page, `61-平板-消防車-${place}-升梯子`)
    await page.waitForSelector('.fr-view[data-phase="rest"]', { timeout: 25_000 })
    await wait(800)
    if (!i) await shot(page, '62-平板-消防車-休息')
    const rec = await attempts(page, 'logic-fire')
    check(`${place}：記一筆 explore`, rec.length === 1 && rec[0].phase === 'explore' && rec[0].metrics.done === 1 && rec[0].itemId === place)
    await done(o, `消防車 ${place}`)
  }
}
/** 發呆：不碰也不會卡住（煙自己慢慢小） */
const idle = async () => {
  const o = await open(TAB, kvOf())
  const { page } = o
  await go(page, { name: 'logic-play', game: 'fire' })
  await page.waitForSelector('.fr-truck-btn')
  await armed(page)
  await tapSel(page, '.fr-truck-btn')
  await page.waitForSelector('.fr-view[data-phase="spray"]')
  const hp = () => page.evaluate(() => [...document.querySelectorAll('[data-smoke] > g')].map((g) => g.getAttribute('transform')).join())
  const a = await hp()
  await wait(26_000)
  check('發呆：手會指、煙自己變小', (await hp()) !== a && (await page.locator('.demo-hand').count()) === 1)
  await done(o, '發呆')
}

/** 舊的四個遊戲：夥伴站在上面看，不擋東西 */
const buddy = async () => {
  await Promise.all(
    ['blocks', 'fossil', 'maze', 'memory'].map(async (g) => {
      const o = await open(TAB, kvOf())
      const { page } = o
      await go(page, { name: 'logic-play', game: g })
      await page.waitForSelector('.lg-buddy')
      await wait(3000)
      await shot(page, `63-平板-夥伴-${g}`)
      check(`${g}：夥伴不壓返回鍵`, (await overlap(page, '.lg-buddy', '[data-back], .back-btn')) !== true)
      check(`${g}：夥伴不收點擊`, (await page.locator('.lg-buddy').evaluate((e) => getComputedStyle(e).pointerEvents)) === 'none')
      await wait(7600)
      check(`${g}：待滿 10 秒算陪伴`, (await getKv(page, 'pals'))?.[OLD]?.last?.x === g)
      await done(o, g)
    }),
  )
}

const phone = async () => {
  const o = await open(PHONE, kvOf())
  const { page } = o
  for (const [r, sel, name] of [
    [{ name: 'logic' }, '[data-pick]', '64-手機-遊戲角'],
    [{ name: 'logic-play', game: 'drive' }, '.drv-card', '65-手機-畫路開車'],
    [{ name: 'logic-play', game: 'fire' }, '.fr-truck-btn', '66-手機-消防車'],
  ]) {
    await go(page, r)
    await page.waitForSelector(sel)
    await wait(1200)
    check(`${name}：沒有水平捲動`, await noHScroll(page))
    await shot(page, name)
  }
  await done(o, '手機')
}

/** 家長區：釘住一個、朋友圖鑑的階段和陪伴次數 */
const parent = async () => {
  const o = await open(TAB, kvOf({ 'friend.stamps': { 'stk-test-13': { L: ['C'], n: [3], g: [] } } }))
  const { page } = o
  await go(page, { name: 'parent' })
  await page.waitForSelector('.parent')
  // 剛換上來的畫面會擋一下點擊
  await wait(1500)
  await page.getByRole('button', { name: '設定與同步' }).click()
  await page.waitForSelector('[data-setting="cornerPin"]')
  await page.locator('[data-setting="cornerPin"]').selectOption('drive')
  await wait(300)
  check('家長區：釘住存起來', (await getKv(page, 'corner.pin')) === 'drive')
  await page.locator('[data-setting="cornerPin"]').scrollIntoViewIfNeeded()
  await shot(page, '67-平板-家長區-釘住')
  await page.getByRole('button', { name: '朋友圖鑑' }).click()
  await page.waitForSelector('[data-pal-stage]')
  await wait(400)
  check('家長區：看得到階段和陪伴次數', (await page.locator('[data-pal-stage="2"]').innerText()).includes('大朋友・陪伴 12 次'))
  await shot(page, '68-平板-家長區-朋友圖鑑')
  await done(o, '家長區')
}

const only = process.env.ONLY?.split(',')
const parts = { pick, drive, fire, idle, buddy, phone, parent }
await Promise.all(
  Object.entries(parts)
    .filter(([k]) => !only || only.includes(k))
    .map(([k, f]) => f().catch((e) => check(`${k} 跑完`, false, String(e).slice(0, 300)))),
)
let k = 0
for (const p of pages) await p.screenshot({ path: path.join(OUT, `沒跑完-${++k}.png`) }).catch(() => {})
await browser.close()
vite.kill()
const bad = results.filter((r) => !r).length
console.log(`\n共 ${results.length} 項，不合格 ${bad} 項。截圖在 ${OUT}`)
process.exit(bad ? 1 : 0)
