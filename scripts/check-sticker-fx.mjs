#!/usr/bin/env node
// 會動的特別貼紙（T-191）在真的 App 裡：平板橫向 1200×786（TCL NXTPAPER 11 Plus），貼紙本的格子（T-201 起貼紙本只有格子，貼貼樂取消）。
// 寫進一份舊存檔加上新收下的特別貼紙（存檔的 fx: 1），打開貼紙本，檢查：
//   1. 貼紙一張不少，舊的、fx 是壞值的都不會動，特別的才動（恐龍眨眼、車子冒煙、動物跳）。
//   2. 開了「減少動態」（prefers-reduced-motion）：一個動畫都沒有、煙不出現。
//   3. 不多遮擋：同一份資料拿掉 fx，每一格的位置大小一模一樣，scripts/overlap/measure.mjs 量到的問題也一樣多。
// 用法：node scripts/check-sticker-fx.mjs [--shots DIR]
// 結果最後一行：「共 N 項，不合格 M 項」；不是 0 就以 1 結束（npm run verify 的「特別貼紙在貼紙本裡會動、減少動態不動」）。
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'
import { measureOverlap } from './overlap/measure.mjs'
import { startVite } from './devserver/start.mjs'

const args = process.argv.slice(2)
const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null)
const shots = opt('--shots')
const VIEWPORT = { width: 1200, height: 786 }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// 自己的 vite：空的埠、自己的依賴快取，等它好了才開始（T-199，scripts/devserver/start.mjs）
const vite = await startVite({ name: 'sticker-fx', portEnv: 'STICKER_FX_PORT', tail: '共 ? 項，不合格 ? 項' })
const kill = vite.kill
const base = `${vite.origin}/dodo-adventure/`

const results = []
const check = (name, pass, detail = '') => {
  results.push({ name, pass })
  console.log(`${pass ? '✓' : '✗'} ${name}${detail ? `：${detail}` : ''}`)
}

const WHY = { round: 1, learn: 0, fix: 0, level: 0 }
const T0 = 1765000000000
/** 舊存檔的 6 張（沒有 fx）＋ 新收下的 3 張特別的（暴龍眨眼、消防車冒煙、獅子跳）＋ 1 張 fx 是壞值的 */
const LOG = [
  ...['t-rex', 'bus', 'panda', 'rainbow', 'dolphin', 'butterfly'].map((art, i) => ({ id: `old-${i}`, ts: T0 + i * 3_600_000, date: '2026-12-01', kind: 'sticker', art, seed: 500 + i * 13, why: WHY })),
  { id: 'fx-trex', ts: T0 + 10 * 3_600_000, date: '2026-12-16', kind: 'sticker', art: 't-rex', seed: 9001, why: WHY, fx: 1 },
  { id: 'fx-fire', ts: T0 + 11 * 3_600_000, date: '2026-12-16', kind: 'sticker', art: 'fire-engine', seed: 9002, why: WHY, fx: 1 },
  { id: 'fx-lion', ts: T0 + 12 * 3_600_000, date: '2026-12-16', kind: 'sticker', art: 'lion', seed: 9003, why: WHY, fx: 1 },
  { id: 'bad-fx', ts: T0 + 13 * 3_600_000, date: '2026-12-16', kind: 'sticker', art: 'police-car', seed: 9004, why: WHY, fx: 'yes' },
]
const FX_KEYS = ['fx-trex', 'fx-fire', 'fx-lion']
async function open(browser, { reduce = false, fx = true } = {}) {
  const ctx = await browser.newContext({ viewport: VIEWPORT, hasTouch: true, serviceWorkers: 'block', locale: 'zh-TW', timezoneId: 'Asia/Taipei', reducedMotion: reduce ? 'reduce' : 'no-preference' })
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push(String(e)))
  await page.goto(base, { timeout: 180_000 })
  await page.waitForSelector('.scene', { timeout: 120_000 })
  const log = fx ? LOG : LOG.map(({ fx: _, ...m }) => m)
  await page.evaluate(
    async ({ log }) => {
      await new Promise((res, rej) => {
        const rq = indexedDB.open('dodo-adventure')
        rq.onerror = () => rej(rq.error)
        rq.onsuccess = () => {
          const db = rq.result
          const tx = db.transaction('kv', 'readwrite')
          const st = tx.objectStore('kv')
          st.put({ key: 'settings', value: { freePlay: 'always', eyeBreakEvery: 60, dailyMinutes: 240, defaultsV: 5 } })
          st.put({ key: 'achieve', value: { v: 2, best: {}, fixes: 0, picks: [], card: { stars: 0, why: { round: 0, learn: 0, fix: 0, level: 0 }, feature: { art: 't-rex', seed: 1 } }, log, seen: log.map((m) => m.id), since: 0 } })
          tx.oncomplete = () => {
            db.close()
            res()
          }
          tx.onerror = () => rej(tx.error)
        }
      })
      // 每一趟都一樣：上一次看到的最新那張就是現在最新的（不亮「新拿到的」，畫面才比得起來）
      localStorage.setItem('dodo.stickerBook.seen', String(Math.max(...log.map((m) => m.ts))))
      sessionStorage.setItem('dodo.resume', 'stickers')
    },
    { log },
  )
  await page.reload()
  await page.waitForSelector('.sb-grid [data-sticker]', { timeout: 120_000 })
  await page.evaluate(() => document.fonts.ready)
  await sleep(1500)
  return { ctx, page, errs }
}

/** 格子裡的貼紙：每一張會不會動、什麼動法、有幾個動畫在跑；位置量每一格（li：亮的那一張自己會輕輕彈，量格子才不受時間影響） */
const look = (page) =>
  page.evaluate(() => {
    const rect = (e) => {
      const r = e.getBoundingClientRect()
      return [r.left, r.top, r.width, r.height].map((n) => Math.round(n * 10) / 10).join(',')
    }
    return {
      grid: [...document.querySelectorAll('.sb-grid [data-sticker]')].map((e) => {
        const svg = e.querySelector('svg')
        return {
          key: e.dataset.sticker,
          fx: svg?.dataset.fx ?? null,
          anims: svg ? svg.getAnimations({ subtree: true }).length : 0,
          puffs: [...e.querySelectorAll('.fx-puff')].map((p) => getComputedStyle(p).display),
          rect: rect(e.closest('.sb-slot')),
        }
      }),
      all: document.getAnimations().filter((a) => a.effect?.target?.closest?.('.fx')).length,
    }
  })

let code = 1
try {
  const browser = await chromium.launch()

  // 1. 一般的（沒開減少動態）
  const a = await open(browser)
  const s = await look(a.page)
  check('貼紙一張不少：10 張每一張只出現一次', s.grid.length === LOG.length && new Set(s.grid.map((x) => x.key)).size === LOG.length, `${s.grid.length} 張`)
  const moving = s.grid.filter((x) => x.fx).map((x) => x.key).sort()
  check('只有存檔 fx: 1 的 3 張會動（舊的、fx 是壞值的都不動）', JSON.stringify(moving) === JSON.stringify([...FX_KEYS].sort()), moving.join(','))
  const trex = s.grid.find((x) => x.key === 'fx-trex')
  check('特別暴龍在動（眨眼）', trex?.fx === 'blink' && trex.anims > 0, `${trex?.fx}，${trex?.anims} 個動畫`)
  const fire = s.grid.find((x) => x.key === 'fx-fire')
  check('特別消防車在動（冒煙，3 朵煙）', fire?.fx === 'smoke' && fire.anims > 0 && fire.puffs.length === 3, `${fire?.fx}，${fire?.anims} 個動畫`)
  const lion = s.grid.find((x) => x.key === 'fx-lion')
  check('特別獅子在動（跳一下）', lion?.fx === 'hop' && lion.anims > 0, `${lion?.fx}，${lion?.anims} 個動畫`)
  check('一般的貼紙沒有任何特別貼紙的動畫', s.grid.filter((x) => !x.fx).every((x) => x.anims === 0))
  if (shots) {
    fs.mkdirSync(shots, { recursive: true })
    await a.page.screenshot({ path: path.join(shots, '01-貼紙本-特別貼紙.png') })
    // 動到一半的樣子（眨眼、冒煙）：每一張的動畫跳到 43% 的地方
    await a.page.evaluate(() => {
      for (const an of document.getAnimations().filter((x) => x.effect?.target?.closest?.('.fx'))) {
        an.pause()
        an.currentTime = 3600 * 0.43 + 3600 * 10
      }
    })
    await a.page.screenshot({ path: path.join(shots, '02-貼紙本-動到一半.png') })
    const box = await a.page.locator('[data-sticker="fx-trex"]').boundingBox()
    await a.page.screenshot({ path: path.join(shots, '03-暴龍眨眼-放大.png'), clip: { x: box.x - 10, y: box.y - 10, width: box.width + 20, height: box.height + 20 } })
    await a.page.evaluate(() => {
      for (const an of document.getAnimations().filter((x) => x.effect?.target?.closest?.('.fx'))) {
        an.currentTime = 3600 * 0.1 + 3600 * 10
      }
    })
    const fbox = await a.page.locator('[data-sticker="fx-fire"]').boundingBox()
    await a.page.screenshot({ path: path.join(shots, '04-消防車冒煙-放大.png'), clip: { x: fbox.x - 10, y: fbox.y - 10, width: fbox.width + 20, height: fbox.height + 20 } })
    await a.page.evaluate(() => document.getAnimations().forEach((x) => x.play()))
  }
  const overFx = await a.page.evaluate(measureOverlap, { root: '.screen', chrome: [], ignore: ['.sb-hand', '.subtitle'] })
  for (const e of a.errs) check(`頁面沒有錯誤`, false, e)
  await a.ctx.close()

  // 2. 減少動態
  const b = await open(browser, { reduce: true })
  const r = await look(b.page)
  check('減少動態：特別貼紙還在（一樣 3 張），但一個動畫都沒有', r.grid.filter((x) => x.fx).length === 3 && r.all === 0 && r.grid.every((x) => x.anims === 0), `動畫 ${r.all} 個`)
  check('減少動態：煙不出現', r.grid.flatMap((x) => x.puffs).every((d) => d === 'none') && r.grid.flatMap((x) => x.puffs).length === 3)
  if (shots) await b.page.screenshot({ path: path.join(shots, '05-減少動態.png') })
  await b.ctx.close()

  // 3. 同一份資料拿掉 fx：位置大小一樣、遮擋一樣多
  const c = await open(browser, { fx: false })
  const p = await look(c.page)
  const rects = (l) => JSON.stringify(l.grid.map((x) => `${x.key}@${x.rect}`).sort())
  check('不多遮擋：特別貼紙那一格的位置、大小跟一般的一模一樣', rects(p) === rects(s))
  const overPlain = await c.page.evaluate(measureOverlap, { root: '.screen', chrome: [], ignore: ['.sb-hand', '.subtitle'] })
  check('不多遮擋：量到的問題一樣多（scripts/overlap/measure.mjs）', overFx.problems.length === overPlain.problems.length, `特別 ${overFx.problems.length}、一般 ${overPlain.problems.length}`)
  await c.ctx.close()
  await browser.close()
  const bad = results.filter((x) => !x.pass).length
  console.log(`平板 1200×786 貼紙本的特別貼紙：共 ${results.length} 項，不合格 ${bad} 項`)
  code = bad ? 1 : 0
} finally {
  kill()
}
process.exit(code)
