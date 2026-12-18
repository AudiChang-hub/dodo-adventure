#!/usr/bin/env node
// 一起玩（T-193 方向二）在真的 App 裡檢查：平板橫向 1200×786（TCL NXTPAPER 11 Plus）用觸控，打開 vite dev。
//
// T-195 恐龍動一動（護眼休息）：
//   - 家長區的間隔照舊有效：設成 0.05 分鐘（3 秒）在首頁會出現；設成 0（關閉）等 8 秒也不出現
//   - 先做動作給他看（大圖在動）→ 畫面變暗（深色的幕）→ 時間到亮回來、自己結束，回到首頁
//   - 字幕、家長入口在休息上面（沒被蓋住）；每個樣子量一次遮擋（scripts/overlap/measure.mjs，跟 T-177 同一套規則）
//   - 記一筆 logic-move（phase explore、哪個動作）；第二次休息換一個動作
//   - 減少動態：豆豆不動（外框、每一部分的位置都不變）；一般設定下真的在動
//   - 減少動態：換姿勢（做給他看、變暗、時間到）直接定位，換段後 0～100 毫秒內取樣就跟停好的樣子一樣（T-198）
//   - 手機直式（390×844）不跑版
//
// T-196 推倒塔：你一下、我一下：
//   - 選玩法那一頁：一個人、兩個人兩張大圖（沒有字），第一次亮一個人；選了兩個人，下次亮兩個人
//   - 兩個人：孩子先（小手在底板左邊亮、大手在右邊暗），第一次先示範；從托盤放一塊就換人、說輪到誰；
//     點錯邊（暗的手）、點亮的手都不換人、不動積木；減少動態時手不浮動
//   - 蓋好恐龍說 Tap me together!，點了說 Ready... go! 推倒；紀錄 topple:two、players 2、換了幾次
//   - 返回一層回到選玩法；第二次兩個人玩不再示範
//   - 一個人玩照舊：沒有手、Hi, buddy! Tap me!、紀錄 topple:play
//   - 手機直式（390×844）不跑版
//
// 用法：node scripts/check-together.mjs [--shots DIR] [--only eyebreak,blocks]
// 結果最後一行：「共 N 項，不合格 M 項」；不是 0 就以 1 結束（npm run verify 的「一起玩」）。
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'
import { measureOverlap, problemLine } from './overlap/measure.mjs'
import { openApp } from './overlap/app.mjs'
import { startVite } from './devserver/start.mjs'

const args = process.argv.slice(2)
const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null)
const shots = opt('--shots')
const only = opt('--only')?.split(',') ?? null
const TABLET = { width: 1200, height: 786 }
const PHONE = { width: 390, height: 844 }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// 自己的 vite：空的埠、自己的依賴快取，等它好了才開始（T-199，scripts/devserver/start.mjs）
const vite = await startVite({ name: 'together', portEnv: 'TOGETHER_PORT', tail: '共 0 項，不合格 1 項' })
const kill = vite.kill
const appUrl = `${vite.origin}/dodo-adventure/`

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
/**
 * 「做給他看」一開始就在頁面裡計時，在 times（毫秒）取豆豆的樣子，放在 window.__showSamples（T-200）。
 * 以前用 Playwright 等到 show 再 sleep，機器忙的時候等到、來回都會晚幾百毫秒到一秒多，取樣的時間點跑掉；
 * 在頁面裡從換段那一刻計時，取樣的時間點就是原本要的那幾個。取樣時已經不是 show 就記 null（不算數）。
 * 樣子：豆豆每一部分的外框；嘴巴跟著說話開合（不是跳動、位移），不算。
 */
const showSampler = (times) => {
  const shape = () =>
    [...document.querySelectorAll('.mv-dodo, .mv-dodo g, .mv-dodo path, .mv-dodo ellipse')].filter((el) => !el.closest('.mv-mouth')).map((el) => {
      const r = el.getBoundingClientRect()
      return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10).join(',')
    }).join(' ')
  const out = (window.__showSamples = [])
  let t0 = null
  new MutationObserver(() => {
    if (t0 !== null || document.querySelector('.screen.eyebreak')?.getAttribute('data-phase') !== 'show') return
    t0 = performance.now()
    for (const ms of times)
      setTimeout(() => {
        const on = document.querySelector('.screen.eyebreak[data-phase="show"] .mv-dodo')
        out.push({ want: ms, at: Math.round(performance.now() - t0), shape: on ? shape() : null })
      }, ms)
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-phase'] })
}

async function eyebreakChecks(browser) {
  // 1. 平板：出現 → 做給他看 → 變暗 → 亮回來結束；量遮擋；字幕、家長入口在上面；記紀錄；第二次換動作
  await check('恐龍動一動：平板 1200×786 從出現到結束（間隔設 3 秒、做給他看、變暗、亮回來、回首頁、記一筆、下一次換動作、不遮擋）', async () => {
    const bad = []
    // 取樣的程式在頁面打開前就放好（openApp 的 route 會在開頁面前拿到 context），休息一出現就在
    const { ctx, page } = await openApp(browser, { base: appUrl, viewport: TABLET, kv: settings(0.05), route: (c) => c.addInitScript(showSampler, [600, 950]) })
    try {
      await page.waitForSelector('.screen.eyebreak', { timeout: 20_000 })
      const move = await page.getAttribute('.screen.eyebreak', 'data-move')
      await page.waitForSelector('.screen.eyebreak[data-phase="show"]', { timeout: 5000 })
      await page.waitForSelector('.subtitle .sub-pill', { timeout: 5000 }).catch(() => bad.push('做給他看的時候沒有字幕'))
      await page.waitForFunction(() => window.__showSamples?.length === 2, null, { timeout: 5000 })
      const [a, b] = await page.evaluate(() => window.__showSamples)
      // 第一次休息固定是伸懶腰：show 開始後約 0.73～1.47 秒停在最高點（設計的「停一下」），手 0.8 秒就舉好了。
      // 以前 sleep(600) 在機器忙的時候晚了 200～500 毫秒，兩次都取在停住的那段，就被判成沒在動（T-200）。
      // 晚超過 100 毫秒就不算數（第一次要取在還在動的時候），也要還在做給他看
      const late = [a, b].filter((s) => s.at - s.want > 100)
      if (late.length) bad.push(`做給他看的取樣太慢（${late.map((s) => `${s.want}→${s.at} 毫秒`).join('、')}），不算數`)
      else if (a.shape === null || b.shape === null) bad.push('取樣的時候已經不是做給他看')
      else if (a.shape === b.shape) bad.push('做給他看的時候豆豆沒有在動')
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
      if (!(await waitSub(page, 'again', 8000))) bad.push('變暗以後沒有說 Again!（或沒有字幕）')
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

  // 2. 減少動態：六個動作都不動（localStorage 的輪流計數指定第幾個；src/content/lines-eyebreak.ts 的 DINO_MOVES 有 6 個）；一般設定下每個動作都在動
  for (const reduce of [true, false]) {
    await check(reduce ? '恐龍動一動：減少動態時豆豆不跳、不走、不晃（六個動作，每一部分的位置都不變）' : '恐龍動一動：一般設定下六個動作都真的在動', async () => {
      const bad = []
      const seen = new Set()
      for (let i = 0; i < 6; i++) {
        const { ctx, page } = await openApp(browser, { base: appUrl, viewport: TABLET, kv: settings(0.05), local: { 'dodo.eyebreak.turn': String(i), 'dodo.eyebreak.last': '' } })
        try {
          if (reduce) await page.emulateMedia({ reducedMotion: 'reduce' })
          // 在頁面裡從 show 那一刻計時取四次（900、1150、1550、2150 毫秒，就是以前 sleep 900、250、400、600 要的時間點；T-200）。
          // 以前機器忙的時候 Playwright 晚了一秒多，最後一次會取到 3 秒以後的「變暗」：減少動態時換姿勢是直接定位（T-198），
          // 擺好的樣子換回站好，就被當成「還在動」。現在只比做給他看的這一段
          await page.addInitScript(showSampler, [900, 1150, 1550, 2150])
          await page.reload()
          await page.waitForSelector('.screen.eyebreak[data-phase="show"]', { timeout: 25_000 })
          const move = await page.getAttribute('.screen.eyebreak', 'data-move')
          seen.add(move)
          if (/stomp|jump|hop/.test(move)) bad.push(`出現吵的動作：${move}`)
          await page.waitForFunction(() => window.__showSamples?.length === 4, null, { timeout: 8000 })
          const xs = await page.evaluate(() => window.__showSamples)
          const late = xs.filter((s) => s.at - s.want > 150)
          if (late.length) bad.push(`${move}：取樣太慢（${late.map((s) => `${s.want}→${s.at} 毫秒`).join('、')}），不算數`)
          if (xs.some((s) => s.shape === null)) bad.push(`${move}：取樣的時候已經不是做給他看`)
          const same = xs.every((s) => s.shape === xs[0].shape)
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
      if (seen.size !== 6) bad.push(`六次應該是六個不同的動作，只看到 ${[...seen].join('、')}`)
      return bad
    })
  }

  // 2b. 減少動態：換姿勢那一下直接定位、沒有過渡（T-198）。上面那一項在換姿勢 900 毫秒以後才取樣，抓不到手臂滑過去；
  //     這裡在每次換段（做給他看、變暗、時間到）的 0～100 毫秒內取樣（50、75、100 毫秒；手臂以前 0.8 秒滑過去，這時候正在半路），
  //     跟 400、900 毫秒的樣子比，要一模一樣。第一個樣子不取在 50 毫秒以前：motion 直接定位也要等下一個畫格（約 16～33 毫秒）才套上
  await check('恐龍動一動：減少動態時換姿勢直接定位（六個動作，做給他看、變暗、時間到的 0～100 毫秒內取樣，跟停好的樣子一樣、沒有滑過去）', async () => {
    const bad = []
    for (let i = 0; i < 6; i++) {
      const { ctx, page } = await openApp(browser, { base: appUrl, viewport: TABLET, kv: settings(0.05), local: { 'dodo.eyebreak.turn': String(i), 'dodo.eyebreak.last': '' } })
      try {
        await page.emulateMedia({ reducedMotion: 'reduce' })
        // 換段一發生就開始取樣（頁面裡自己計時，不受 Playwright 來回的延遲影響）
        await page.addInitScript(() => {
          const shape = () =>
            [...document.querySelectorAll('.mv-dodo, .mv-dodo g, .mv-dodo path, .mv-dodo ellipse')].filter((el) => !el.closest('.mv-mouth')).map((el) => {
              const r = el.getBoundingClientRect()
              return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10).join(',')
            }).join(' ')
          const out = (window.__phaseSamples = {})
          new MutationObserver(() => {
            const phase = document.querySelector('.screen.eyebreak')?.getAttribute('data-phase')
            if (!phase || out[phase] || !['show', 'dim', 'done'].includes(phase)) return
            const t0 = performance.now()
            const rec = (out[phase] = [])
            for (const ms of [50, 75, 100, 400, 900])
              setTimeout(() => {
                const on = document.querySelector(`.screen.eyebreak[data-phase="${phase}"] .mv-dodo`)
                rec.push({ want: ms, at: Math.round(performance.now() - t0), shape: on ? shape() : null })
              }, ms)
          }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-phase'] })
        })
        await page.reload()
        await page.waitForSelector('.screen.eyebreak[data-phase="show"]', { timeout: 25_000 })
        const move = await page.getAttribute('.screen.eyebreak', 'data-move')
        await page.waitForSelector('.screen.eyebreak[data-phase="done"]', { timeout: 30_000 })
        await sleep(1200)
        const samples = await page.evaluate(() => window.__phaseSamples)
        for (const phase of ['show', 'dim', 'done']) {
          const xs = (samples[phase] ?? []).filter((s) => s.shape !== null)
          const early = xs.filter((s) => s.want <= 100)
          if (early.length < 3) {
            bad.push(`${move}／${phase}：0～100 毫秒內沒取到樣子（${JSON.stringify(samples[phase] ?? null)}）`)
            continue
          }
          const late = early.filter((s) => s.at > 150)
          if (late.length) bad.push(`${move}／${phase}：取樣太慢（${late.map((s) => `${s.want}→${s.at} 毫秒`).join('、')}），不算數`)
          const last = xs[xs.length - 1]
          const moved = xs.filter((s) => s.shape !== last.shape)
          if (moved.length) bad.push(`減少動態時換姿勢還在滑（${move}／${phase}：${moved.map((s) => `${s.at} 毫秒`).join('、')} 的樣子跟 ${last.at} 毫秒不一樣）`)
        }
      } finally {
        await ctx.close()
      }
    }
    return bad
  })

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

// ── T-196 推倒塔：你一下、我一下 ─────────────────────────────
const BLOCKS = { name: 'logic-play', game: 'blocks' }
const freeSel = '[data-logic-game="blocks-free"]'
/** 手指點一下（觸控，跟孩子一樣） */
const tapAt = (page, x, y) => page.touchscreen.tap(x, y)
const tapEl = async (page, sel) => {
  const el = await page.waitForSelector(sel, { timeout: 15_000 })
  const b = await el.boundingBox()
  await tapAt(page, b.x + b.width / 2, b.y + b.height / 2)
}
/** 字幕現在的字（每個字是分開的元素，沒有空白：去掉空白、小寫來比） */
const subText = (page) => page.evaluate(() => (document.querySelector('.subtitle')?.textContent ?? '').replace(/\s+/g, '').toLowerCase())
const waitSub = (page, word, ms) =>
  page.waitForFunction((w) => (document.querySelector('.subtitle')?.textContent ?? '').replace(/\s+/g, '').toLowerCase().includes(w), word, { timeout: ms }).then(
    () => true,
    () => false,
  )
const attr = (page, sel, a) => page.evaluate(([sel, a]) => document.querySelector(sel)?.getAttribute(a) ?? null, [sel, a])
const brickCount = async (page) => Number((await attr(page, freeSel, 'data-bricks')) ?? 0)
/** 從托盤點一塊再點底板放上去（放上去才回傳 true） */
async function placeOne(page, k = 0) {
  const before = await brickCount(page)
  const board = await page.evaluate(() => {
    const g = document.querySelector('.bk-free .bk-board > g').getBoundingClientRect()
    return { left: g.left, w: g.width, y: g.bottom - Math.min(60, g.height * 0.5) }
  })
  await tapEl(page, `[data-shape="${['brick-2', 'brick-3', 'brick-1'][k % 3]}"]`)
  await sleep(200)
  await tapAt(page, board.left + board.w * [0.3, 0.55, 0.75][k % 3], board.y)
  await sleep(450)
  return (await brickCount(page)) > before
}
/** 按完成、等恐龍來；點恐龍（驚喜回合要點不只一次）直到倒完停在「再蓋一個／回首頁」 */
async function toppleAll(page, bad, name, two) {
  let ready = false
  for (let k = 0; k < 3 && !ready; k++) {
    await tapEl(page, '.bk-free [aria-label="完成"]')
    ready = !!(await page.waitForSelector('[data-topple="ready"]', { timeout: 15_000 }).catch(() => null))
  }
  if (!ready) return bad.push(`${name}：按完成以後恐龍沒有來`)
  const isTwo = (await attr(page, '[data-topple]', 'data-topple-two')) === '1'
  if (isTwo !== two) bad.push(`${name}：推倒的那一層${two ? '不是' : '是'}兩個人玩`)
  if (!(await waitSub(page, two ? 'tapmetogether' : 'tapme', 8000))) bad.push(`${name}：恐龍沒有說 ${two ? 'Tap me together!' : 'Tap me!'}`)
  bad.push(...(await overlapAt(page, `${name}-恐龍等他點`, { root: '.screen' })))
  let rested = false
  let saidGo = false
  for (let k = 0; k < 12 && !rested; k++) {
    const dinos = await page.evaluate(() =>
      [...document.querySelectorAll('[data-topple-dino] .tp-dino-art')].map((e) => {
        const r = e.getBoundingClientRect()
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
      }),
    )
    const d = dinos[k % Math.max(1, dinos.length)]
    if (d) await tapAt(page, d.x, d.y)
    for (let i = 0; i < 10; i++) {
      // 比整句 Ready... go!（bk.two.go），不只比 ready：一個人玩的三角龍推塔本來就說 Ready... here I come!（bk.tp.charge，T-185），
      // 只比 ready 會在 1/6 的機會（來的是三角龍）把它當成 Ready... go!（T-200）
      if ((await subText(page)).includes('ready...go')) saidGo = true
      await sleep(250)
    }
    rested = !!(await page.waitForSelector(`${freeSel}.is-resting`, { timeout: 2500 }).catch(() => null))
  }
  if (!rested) return bad.push(`${name}：恐龍沒有推倒、停在再蓋一個`)
  const surprise = await attr(page, '[data-topple]', 'data-topple-surprise')
  if (two && !saidGo && surprise !== 'hiccup') bad.push(`${name}：推之前沒有說 Ready... go!`)
  if (!two && saidGo) bad.push(`${name}：一個人玩也說了 Ready... go!`)
}

async function blocksChecks(browser) {
  // 1. 平板：選兩個人 → 示範 → 輪流 → 點錯邊 → 推倒 → 紀錄 → 返回一層 → 下次預設亮兩個人
  await check('推倒塔你一下我一下：平板 1200×786（選玩法兩張大圖、上次的亮、示範、放一塊換人、點錯邊不擋、Tap me together!、Ready... go!、紀錄兩個人、返回一層、不遮擋）', async () => {
    const bad = []
    const { ctx, page } = await openApp(browser, { base: appUrl, viewport: TABLET, kv: settings(60), go: BLOCKS })
    const errs = []
    page.on('pageerror', (e) => errs.push(String(e)))
    try {
      await page.waitForSelector('[data-blocks-pick][data-last-who] [data-pick="together"]', { timeout: 20_000 })
      if ((await attr(page, '[data-blocks-pick]', 'data-last-who')) !== 'one') bad.push('第一次進來應該預設亮一個人')
      if (!(await page.$('[data-pick="free"].is-last'))) bad.push('一個人的那張沒有亮')
      if (await page.$('[data-pick="together"].is-last')) bad.push('兩個人的那張不該亮')
      const text = await page.evaluate(() => [...document.querySelectorAll('[data-blocks-pick] [data-pick]')].map((e) => e.textContent.trim()).join(''))
      if (text) bad.push(`選玩法的卡片上有字：${text}`)
      await sleep(900)
      bad.push(...(await overlapAt(page, '推倒塔-選玩法', { root: '.screen' })))
      await tapEl(page, '[data-pick="together"]')
      await page.waitForSelector(`${freeSel}[data-two="1"]`, { timeout: 15_000 })
      if ((await attr(page, freeSel, 'data-turn')) !== 'kid') bad.push('應該孩子先')
      const hands = await page.evaluate(() => [...document.querySelectorAll('.bk-turn')].map((e) => ({ side: e.dataset.turnSide, on: e.dataset.on === '1', x: e.getBoundingClientRect().x })))
      if (hands.length !== 2) bad.push(`應該有兩隻手，有 ${hands.length} 隻`)
      else {
        const kid = hands.find((h) => h.side === 'kid')
        const big = hands.find((h) => h.side === 'big')
        if (!kid?.on || big?.on) bad.push('輪到孩子：小手亮、大手暗')
        const plate = await page.evaluate(() => document.querySelector('.bk-free .bk-board > g').getBoundingClientRect())
        if (!(kid.x < plate.left && big.x > plate.right)) bad.push('小手要在底板左邊、大手在右邊')
      }
      // 第一次兩個人玩：先示範（手指著亮的小手）
      const demo = await page.waitForSelector('.bk-free .demo-hand', { timeout: 10_000 }).catch(() => null)
      if (!demo) bad.push('第一次兩個人玩沒有先示範')
      if (!(await waitSub(page, 'yourturn', 10_000))) bad.push('沒有說 Your turn, buddy!')
      bad.push(...(await overlapAt(page, '推倒塔-兩個人-示範', { root: '.screen' })))
      await sleep(2500)
      // 孩子放一塊 → 換大人
      if (!(await placeOne(page, 0))) bad.push('放不上第一塊')
      if ((await attr(page, freeSel, 'data-turn')) !== 'big') bad.push('孩子放了一塊沒有換大人')
      if (!(await waitSub(page, 'grown-up', 6000))) bad.push("換大人時沒有說 Grown-up's turn!")
      // 點錯邊（暗的小手）、點亮的大手：不換人、不擋
      await tapEl(page, '.bk-turn[data-turn-side="kid"]')
      await sleep(300)
      await tapEl(page, '.bk-turn[data-turn-side="big"]')
      await sleep(300)
      if ((await attr(page, freeSel, 'data-turn')) !== 'big') bad.push('點手換了人（點錯邊不該換）')
      if ((await brickCount(page)) !== 1) bad.push('點手動到了積木')
      // 大人放一塊 → 換孩子；把放好的積木挪一挪不換
      if (!(await placeOne(page, 1))) bad.push('放不上第二塊')
      if ((await attr(page, freeSel, 'data-turn')) !== 'kid') bad.push('大人放了一塊沒有換孩子')
      bad.push(...(await overlapAt(page, '推倒塔-兩個人-輪到孩子', { root: '.screen' })))
      // 減少動態：亮的那隻手不浮動
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await sleep(200)
      const moving = await page.evaluate(() => document.getAnimations().filter((a) => a.effect?.target?.closest?.('.bk-turn')).length)
      if (moving) bad.push(`減少動態時手還在動（${moving} 個動畫）`)
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      // 推倒
      await toppleAll(page, bad, '推倒塔-兩個人', true)
      await sleep(600)
      const rec = (await attemptsOf(page, 'logic-topple')).at(-1)
      if (!rec) bad.push('沒有推倒塔的紀錄')
      else {
        if (rec.skill !== 'topple:two') bad.push(`紀錄沒有標明兩個人（skill ${rec.skill}）`)
        if (rec.metrics?.players !== 2) bad.push('紀錄沒有 players: 2')
        if (rec.metrics?.turns !== 2) bad.push(`紀錄的換人次數是 ${rec.metrics?.turns}，應該 2`)
        if (rec.phase !== 'explore') bad.push(`紀錄的 phase 是 ${rec.phase}`)
        if (!(rec.responseMs > 3000)) bad.push(`紀錄的時間不對：${rec.responseMs}`)
      }
      // 返回一層 → 選玩法，下次預設亮兩個人
      await tapEl(page, '[data-back]')
      const back = await page.waitForSelector('[data-blocks-pick][data-last-who="two"]', { timeout: 10_000 }).catch(() => null)
      if (!back) bad.push('返回沒有回到選玩法、或沒有記住上次選兩個人')
      else if (!(await page.$('[data-pick="together"].is-last'))) bad.push('下次進來兩個人的那張沒有亮')
      // 再進兩個人：已經示範過，不再示範
      await tapEl(page, '[data-pick="together"]')
      await page.waitForSelector(`${freeSel}[data-two="1"]`, { timeout: 15_000 })
      await sleep(4500)
      if (await page.$('.bk-free .demo-hand')) bad.push('第二次兩個人玩又示範了一次')
      for (const e of errs) bad.push(`頁面錯誤：${e}`)
    } finally {
      await ctx.close()
    }
    return bad
  })

  // 2. 一個人玩照舊
  await check('推倒塔：一個人玩照舊（沒有手、不換人、Hi, buddy! Tap me!、紀錄 topple:play 沒有 players）', async () => {
    const bad = []
    const { ctx, page } = await openApp(browser, { base: appUrl, viewport: TABLET, kv: settings(60), go: BLOCKS })
    try {
      await tapEl(page, '[data-blocks-pick] [data-pick="free"]')
      await page.waitForSelector(freeSel, { timeout: 15_000 })
      await sleep(2500)
      if (await page.$('.bk-turn')) bad.push('一個人玩出現了手')
      if ((await attr(page, freeSel, 'data-two')) || (await attr(page, freeSel, 'data-turn'))) bad.push('一個人玩有輪流的狀態')
      if (!(await placeOne(page, 0)) || !(await placeOne(page, 1))) bad.push('一個人玩放不上積木')
      bad.push(...(await overlapAt(page, '推倒塔-一個人-蓋', { root: '.screen' })))
      await toppleAll(page, bad, '推倒塔-一個人', false)
      await sleep(600)
      const rec = (await attemptsOf(page, 'logic-topple')).at(-1)
      if (!rec) bad.push('沒有推倒塔的紀錄')
      else {
        if (rec.skill !== 'topple:play') bad.push(`一個人玩的 skill 變了：${rec.skill}`)
        if ('players' in (rec.metrics ?? {}) || 'turns' in (rec.metrics ?? {})) bad.push('一個人玩的紀錄多了 players、turns')
      }
    } finally {
      await ctx.close()
    }
    return bad
  })

  // 3. 手機直式不跑版。字幕不量：手機直式時 games/Shell 的陪玩小字本來就跟字幕疊在一起（12/16 的 main 每個遊戲畫面都一樣，
  //    不是 T-196 改出來的；手機直式只要求不跑版）
  const PHONE_M = { root: '.screen', skipChrome: ['字幕'] }
  await check('推倒塔你一下我一下：手機直式 390×844 不跑版（選玩法、兩個人蓋）', async () => {
    const bad = []
    const { ctx, page } = await openApp(browser, { base: appUrl, viewport: PHONE, kv: settings(60), go: BLOCKS })
    try {
      await page.waitForSelector('[data-blocks-pick][data-last-who] [data-pick="together"]', { timeout: 20_000 })
      await sleep(900)
      bad.push(...(await overlapAt(page, '推倒塔-手機直式-選玩法', PHONE_M)))
      await tapEl(page, '[data-pick="together"]')
      await page.waitForSelector(`${freeSel}[data-two="1"]`, { timeout: 15_000 })
      await sleep(2500)
      bad.push(...(await overlapAt(page, '推倒塔-手機直式-兩個人', PHONE_M)))
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) bad.push('手機直式出現水平捲動')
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
  if (!only || only.includes('blocks')) await blocksChecks(browser)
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
