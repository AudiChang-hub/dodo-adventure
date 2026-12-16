#!/usr/bin/env node
// 一起玩（T-193 方向二）在真的 App 裡檢查：平板橫向 1200×786（TCL NXTPAPER 11 Plus）用觸控，打開 vite dev。
//
// T-195 恐龍動一動（護眼休息）：
//   - 家長區的間隔照舊有效：設成 0.05 分鐘（3 秒）在首頁會出現；設成 0（關閉）等 8 秒也不出現
//   - 先做動作給他看（大圖在動）→ 畫面變暗（深色的幕）→ 時間到亮回來、自己結束，回到首頁
//   - 字幕、家長入口在休息上面（沒被蓋住）；每個樣子量一次遮擋（scripts/overlap/measure.mjs，跟 T-177 同一套規則）
//   - 記一筆 logic-move（phase explore、哪個動作）；第二次休息換一個動作
//   - 減少動態：豆豆不動（外框、每一部分的位置都不變）；一般設定下真的在動
//   - 手機直式（390×844）不跑版
//
// 用法：node scripts/check-together.mjs [--shots DIR] [--only eyebreak]
// 結果最後一行：「共 N 項，不合格 M 項」；不是 0 就以 1 結束（npm run verify 的「一起玩」）。
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { measureOverlap, problemLine } from './overlap/measure.mjs'
import { openApp } from './overlap/app.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null)
const shots = opt('--shots')
const only = opt('--only')?.split(',') ?? null
const PORT = Number(process.env.TOGETHER_PORT || 4627)
const TABLET = { width: 1200, height: 786 }
const PHONE = { width: 390, height: 844 }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

try {
  await fetch(`http://localhost:${PORT}/`)
  console.log(`埠 ${PORT} 已經有程式在用：換 TOGETHER_PORT 再跑。共 0 項，不合格 1 項`)
  process.exit(1)
} catch {
  /* 沒人用，好 */
}
const vite = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'ignore', shell: process.platform === 'win32' })
const kill = () => {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(vite.pid), '/T', '/F'], { stdio: 'ignore' })
  else vite.kill()
}
process.on('exit', kill)
const appUrl = `http://localhost:${PORT}/dodo-adventure/`

/** 家長區的設定（kv 的 settings）：eyeBreakEvery 是分鐘 */
const settings = (eyeBreakEvery) => ({ settings: { freePlay: 'always', eyeBreakEvery, dailyMinutes: 120, defaultsV: 5 } })

/** 資料庫裡某個遊戲的作答紀錄 */
const attemptsOf = (page, game) =>
  page.evaluate(
    (game) =>
      new Promise((res, rej) => {
        const rq = indexedDB.open('dodo-adventure')
        rq.onerror = () => rej(rq.error)
        rq.onsuccess = () => {
          const all = rq.result.transaction('attempts').objectStore('attempts').getAll()
          all.onsuccess = () => {
            rq.result.close()
            res(all.result.filter((a) => a.game === game).sort((a, b) => a.ts - b.ts))
          }
          all.onerror = () => rej(all.error)
        }
      }),
    game,
  )

const results = []
/** 一項檢查：fn 回傳問題（字串陣列），空的就是合格 */
async function check(name, fn) {
  try {
    const bad = await fn()
    results.push({ name, bad })
  } catch (e) {
    results.push({ name, bad: [`跑不完：${String(e.message ?? e).split('\n')[0]}`] })
  }
}

/** 量一次遮擋（root 底下），回傳問題的說明 */
async function overlapAt(page, name, opts) {
  await page.evaluate(() => document.fonts.ready)
  const r = await page.evaluate(measureOverlap, opts)
  if (shots) {
    fs.mkdirSync(shots, { recursive: true })
    await page.screenshot({ path: path.join(shots, `${name}.png`) })
  }
  return r.problems.map((p) => `${name}：${problemLine(p)}`)
}

// ── T-195 恐龍動一動 ─────────────────────────────────────────
const EB = { root: '.screen.eyebreak', chrome: [{ name: '動作大圖', sel: '.mv-stage .mv-dodo' }] }
/** 豆豆每一部分現在的外框（比較有沒有在動）。嘴巴跟著說話開合（不是跳動、位移），不算 */
const dodoShape = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.mv-dodo, .mv-dodo g, .mv-dodo path, .mv-dodo ellipse')].filter((el) => !el.closest('.mv-mouth')).map((el) => {
      const r = el.getBoundingClientRect()
      return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10).join(',')
    }).join(' '),
  )

async function eyebreakChecks(browser) {
  // 1. 平板：出現 → 做給他看 → 變暗 → 亮回來結束；量遮擋；字幕、家長入口在上面；記紀錄；第二次換動作
  await check('恐龍動一動：平板 1200×786 從出現到結束（間隔設 3 秒、做給他看、變暗、亮回來、回首頁、記一筆、下一次換動作、不遮擋）', async () => {
    const bad = []
    const { ctx, page } = await openApp(browser, { base: appUrl, viewport: TABLET, kv: settings(0.05) })
    try {
      await page.waitForSelector('.screen.eyebreak', { timeout: 20_000 })
      const move = await page.getAttribute('.screen.eyebreak', 'data-move')
      await page.waitForSelector('.screen.eyebreak[data-phase="show"]', { timeout: 5000 })
      await page.waitForSelector('.subtitle .sub-pill', { timeout: 5000 }).catch(() => bad.push('做給他看的時候沒有字幕'))
      await sleep(600)
      const a = await dodoShape(page)
      await sleep(350)
      const b = await dodoShape(page)
      if (a === b) bad.push('做給他看的時候豆豆沒有在動')
      bad.push(...(await overlapAt(page, `恐龍動一動-${move}-做給他看`, EB)))
      // 字幕、家長入口不被休息蓋住
      const z = await page.evaluate(() => {
        const zi = (sel) => Number(getComputedStyle(document.querySelector(sel)).zIndex) || 0
        const layer = document.querySelector('.screen.eyebreak').closest('.overlay-layer')
        const corner = document.querySelector('.parent-corner')
        const r = corner?.getBoundingClientRect()
        const hit = r && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        return { sub: zi('.subtitle'), layer: Number(getComputedStyle(layer).zIndex) || 0, corner: !!corner && !!hit && corner.contains(hit) }
      })
      if (!(z.sub > z.layer)) bad.push(`字幕被休息蓋住（字幕 z-index ${z.sub}、休息 ${z.layer}）`)
      if (!z.corner) bad.push('家長入口被休息蓋住（點不到）')
      // 畫面變暗
      await page.waitForSelector('.screen.eyebreak[data-phase="dim"]', { timeout: 6000 })
      await sleep(1900)
      const veil = await page.evaluate(() => Number(getComputedStyle(document.querySelector('.eb-veil')).opacity))
      if (!(veil > 0.7)) bad.push(`畫面沒有變暗（幕的不透明度 ${veil}）`)
      bad.push(...(await overlapAt(page, `恐龍動一動-${move}-變暗`, EB)))
      // 變暗時豆豆說 Again!（字幕在幕上面）
      await page.waitForFunction(() => /again/i.test(document.querySelector('.subtitle')?.textContent ?? ''), null, { timeout: 8000 }).catch(() => bad.push('變暗以後沒有說 Again!（或沒有字幕）'))
      bad.push(...(await overlapAt(page, `恐龍動一動-${move}-變暗-字幕`, EB)))
      // 時間到：亮回來
      await page.waitForSelector('.screen.eyebreak[data-phase="done"]', { timeout: 15_000 })
      await sleep(700)
      bad.push(...(await overlapAt(page, `恐龍動一動-${move}-時間到`, EB)))
      await page.waitForSelector('.screen.eyebreak', { state: 'detached', timeout: 15_000 })
      if (!(await page.$('.screen.home'))) bad.push('結束以後沒有回到首頁')
      await sleep(500)
      const rec = await attemptsOf(page, 'logic-move')
      if (rec.length !== 1) bad.push(`紀錄應該 1 筆，有 ${rec.length} 筆`)
      else {
        if (rec[0].phase !== 'explore') bad.push(`紀錄的 phase 是 ${rec[0].phase}，應該是 explore`)
        if (rec[0].itemId !== move) bad.push(`紀錄的動作是 ${rec[0].itemId}，畫面上是 ${move}`)
        if (!(rec[0].responseMs >= 19_000 && rec[0].responseMs < 40_000)) bad.push(`紀錄的時間不對：${rec[0].responseMs} ms`)
      }
      // 第二次休息（又過了 3 秒）：換一個動作
      await page.waitForSelector('.screen.eyebreak', { timeout: 20_000 })
      const move2 = await page.getAttribute('.screen.eyebreak', 'data-move')
      if (move2 === move) bad.push(`連續兩次都是 ${move}`)
    } finally {
      await ctx.close()
    }
    return bad
  })

  // 2. 減少動態：五個動作都不動（localStorage 的輪流計數指定第幾個）；一般設定下每個動作都在動
  for (const reduce of [true, false]) {
    await check(reduce ? '恐龍動一動：減少動態時豆豆不跳、不走、不晃（五個動作，每一部分的位置都不變）' : '恐龍動一動：一般設定下五個動作都真的在動', async () => {
      const bad = []
      for (let i = 0; i < 5; i++) {
        const { ctx, page } = await openApp(browser, { base: appUrl, viewport: TABLET, kv: settings(0.05), local: { 'dodo.eyebreak.turn': String(i), 'dodo.eyebreak.last': '' } })
        try {
          if (reduce) await page.emulateMedia({ reducedMotion: 'reduce' })
          await page.reload()
          await page.waitForSelector('.screen.eyebreak[data-phase="show"]', { timeout: 25_000 })
          const move = await page.getAttribute('.screen.eyebreak', 'data-move')
          await sleep(900)
          const a = await dodoShape(page)
          let same = true
          for (const ms of [250, 400, 600]) {
            await sleep(ms)
            if ((await dodoShape(page)) !== a) same = false
          }
          if (shots) {
            fs.mkdirSync(shots, { recursive: true })
            await page.screenshot({ path: path.join(shots, `恐龍動一動-${move}${reduce ? '-減少動態' : ''}.png`) })
          }
          if (reduce && !same) bad.push(`減少動態時豆豆還在動（${move}）`)
          if (!reduce && same) bad.push(`豆豆沒有在動（${move}）`)
        } finally {
          await ctx.close()
        }
      }
      return bad
    })
  }

  // 3. 關閉：不出現
  await check('恐龍動一動：家長區設成關閉（0）就不出現', async () => {
    const { ctx, page } = await openApp(browser, { base: appUrl, viewport: TABLET, kv: settings(0) })
    try {
      await sleep(8000)
      return (await page.$('.screen.eyebreak')) ? ['設成關閉還是出現了'] : []
    } finally {
      await ctx.close()
    }
  })

  // 4. 手機直式不跑版
  await check('恐龍動一動：手機直式 390×844 不跑版（做給他看、變暗）', async () => {
    const bad = []
    const { ctx, page } = await openApp(browser, { base: appUrl, viewport: PHONE, kv: settings(0.05) })
    try {
      await page.waitForSelector('.screen.eyebreak[data-phase="show"]', { timeout: 25_000 })
      await sleep(800)
      bad.push(...(await overlapAt(page, '恐龍動一動-手機直式-做給他看', EB)))
      await page.waitForSelector('.screen.eyebreak[data-phase="dim"]', { timeout: 6000 })
      await sleep(1900)
      bad.push(...(await overlapAt(page, '恐龍動一動-手機直式-變暗', EB)))
      const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)
      if (wide) bad.push('手機直式出現水平捲動')
    } finally {
      await ctx.close()
    }
    return bad
  })
}

let code = 1
try {
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(appUrl)).ok) break
    } catch {
      /* 還沒起來 */
    }
    await sleep(500)
  }
  const browser = await chromium.launch()
  if (!only || only.includes('eyebreak')) await eyebreakChecks(browser)
  await browser.close()
  let fail = 0
  for (const r of results) {
    console.log(`${r.bad.length ? '✗' : '✓'} ${r.name}`)
    for (const b of r.bad) console.log(`    ${b}`)
    if (r.bad.length) fail++
  }
  console.log(`一起玩（平板 1200×786）：共 ${results.length} 項，不合格 ${fail} 項`)
  code = fail || !results.length ? 1 : 0
} finally {
  kill()
}
process.exit(code)
