import { test, expect, type Page } from '@playwright/test'
import { boot, homeButton, settle, snap } from './lib/app'
import { Toddler, hashSeed } from './lib/toddler'
import { Checker, alive, doorAt, enterGame, holdHome, linesSince, pressBack, toHome, toddlerStep, waitLive } from './lib/flows'
import fs from 'node:fs'
import path from 'node:path'
import { GAMES } from './catalog'
import { FEATURES, hidden } from './lib/features'

const BASE_SEED = Number(process.env.TODDLER_SEED || 20261029)
const only = (process.env.TODDLER_GAMES ?? '').trim()
// 指定了遊戲就只跑遊戲；要跑畫面就寫 screens 或畫面名稱（home、map、parent…）
const want = (name: string) => !only || only.split(',').some((s) => s === 'screens' || s === name)

async function setup(page: Page, info: Parameters<Parameters<typeof test>[2]>[1], name: string, opts: Parameters<typeof boot>[2] = {}) {
  const seed = hashSeed(BASE_SEED, 'screen', name, info.project.name)
  const k = new Toddler(page, info, seed, info.project.name)
  const c = new Checker(k, page)
  k.where = name
  await boot(page, seed, opts)
  await k.init()
  return { k, c }
}

// ── 家長區「4 歲的內容」（T-150 P，src/screens/parent/NextStep.tsx）──────────────
const ZH_STAGE4_KEY = 'lesson.chinese.stage4'

/** 這台平板的 kv（IndexedDB dodo-adventure 的 kv 表） */
const kvOp = (page: Page, key: string, value?: unknown, put = false) =>
  page.evaluate(
    ({ key, value, put }) =>
      new Promise<unknown>((res, rej) => {
        const rq = indexedDB.open('dodo-adventure')
        rq.onerror = () => rej(rq.error)
        rq.onsuccess = () => {
          const tx = rq.result.transaction('kv', put ? 'readwrite' : 'readonly')
          const st = tx.objectStore('kv')
          if (put) st.put({ key, value })
          const g = st.get(key)
          let out: unknown
          g.onsuccess = () => (out = g.result?.value)
          tx.oncomplete = () => {
            rq.result.close()
            res(out)
          }
          tx.onerror = () => rej(tx.error)
        }
      }),
    { key, value, put },
  )
const putKV = (page: Page, key: string, value: unknown) => kvOp(page, key, value, true)
const readKV = (page: Page, key: string) => kvOp(page, key)
/** 平板上的日期（YYYY-MM-DD），往前後推幾天 */
const pageDay = (page: Page, add: number) =>
  page.evaluate((add) => {
    const d = new Date(Date.now() + add * 86_400_000)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }, add)

/**
 * 家長區總覽「下一步準備度」底下的「4 歲的內容」：三科都在（英文、數學還沒有 stage4.ts 寫尚未提供）、中文開了的門寫哪天開的，
 * 「暫停中文的 4 歲內容」打勾寫 kv stage4.paused.zh＝true、再按一次回 false；平板橫向和手機直式都沒有水平捲動。
 * 截圖（只在 tab1200 拍）：test-results 這一項的資料夾 stage4-*.png。
 */
async function stage4Check(page: Page, c: Checker, info: Parameters<Parameters<typeof test>[2]>[1]) {
  const sec = await page.waitForSelector('.stage4 .stage4-subject', { timeout: 8000 }).catch(() => null)
  c.outcome('家長區看得到 4 歲的內容', !!sec, sec ? '' : '找不到 .stage4')
  expect.soft(!!sec, '家長區有「4 歲的內容」').toBe(true)
  if (!sec) return
  // 「下一步準備度」卡在家長區內容裡（以前跟孩子端的大箭頭 .next-step 同名，被蓋成右下角 128px 的圓，T-150 P 改名 .ready-card）
  const box = await page.evaluate(() => {
    const card = document.querySelector('.parent main .ready-card')?.getBoundingClientRect()
    const main = document.querySelector('.parent main')?.getBoundingClientRect()
    return card && main ? { card: Math.round(card.width), main: Math.round(main.width), pos: getComputedStyle(document.querySelector('.ready-card')!).position } : null
  })
  const inFlow = !!box && box.pos !== 'fixed' && box.card >= box.main * 0.8
  c.outcome('下一步準備度卡在內容欄裡', inFlow, JSON.stringify(box))
  expect.soft(inFlow, `下一步準備度卡要佔滿內容欄：${JSON.stringify(box)}`).toBe(true)
  const view = () =>
    page.$$eval('.stage4-subject', (els) =>
      els.map((e) => ({
        id: (e as HTMLElement).dataset.subject,
        paused: (e.querySelector('input[role=switch]') as HTMLInputElement | null)?.checked ?? null,
        none: !!e.querySelector('.stage4-none'),
        rows: [...e.querySelectorAll('.stage4-list li')].map((li) => ({ id: (li as HTMLElement).dataset.gate, cls: li.className, text: li.textContent ?? '' })),
      })),
    )
  const v = await view()
  const zh = v.find((x) => x.id === 'zh')
  const long = zh?.rows.find((r) => r.id === 'zh-long')
  const ok =
    v.map((x) => x.id).join() === 'zh,en,math' &&
    !!long && /is-open/.test(long.cls) && /開的/.test(long.text) && /每堂最多 1 個/.test(long.text) &&
    v.filter((x) => x.id !== 'zh').every((x) => x.none || x.rows.length > 0)
  c.outcome('4 歲的內容：三科、中文加長版寫哪天開的', ok, JSON.stringify(v.map((x) => ({ id: x.id, none: x.none, rows: x.rows.map((r) => r.text) }))))
  expect.soft(ok, '三科都在、中文開了的門寫哪天開的、剛開每堂最多 1 個').toBe(true)

  const noHScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
  const shoot = async (name: string) => {
    if (info.project.name !== 'tab1200') return
    await page.locator('.stage4').scrollIntoViewIfNeeded()
    await page.locator('.stage4').screenshot({ path: info.outputPath(`stage4-${name}.png`), animations: 'disabled' })
  }
  expect.soft(await noHScroll(), '平板橫向沒有水平捲動').toBe(true)
  await shoot('平板橫向')

  // 暫停中文：打勾寫 kv、畫面寫暫停中；再按一次取消
  const sw = page.locator('.stage4-subject[data-subject="zh"] .stage4-pause')
  await sw.click()
  await expect.poll(() => readKV(page, 'stage4.paused.zh'), { timeout: 3000 }).toBe(true)
  const pausedText = (await page.locator('.stage4-subject[data-subject="zh"]').textContent()) ?? ''
  c.outcome('暫停中文的 4 歲內容', /暫停中/.test(pausedText), pausedText.slice(0, 80))
  expect.soft(pausedText, '暫停後寫暫停中').toMatch(/暫停中/)
  await shoot('平板橫向-暫停中文')
  await sw.click()
  await expect.poll(() => readKV(page, 'stage4.paused.zh'), { timeout: 3000 }).toBe(false)
  c.outcome('取消暫停中文', true)

  // 手機直式（家長遠端看）：不跑版
  // 三歲測試的瀏覽器是全螢幕，setViewportSize 改不了：用 CDP 模擬手機尺寸，量完還原
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await page.waitForTimeout(400)
  const phone = await page.evaluate(() => {
    const over = [...document.querySelectorAll('.stage4 *')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).length
    return { w: window.innerWidth, scroll: document.documentElement.scrollWidth, over }
  })
  const phoneOk = phone.w === 390 && phone.scroll <= phone.w + 1 && phone.over === 0
  c.outcome('手機直式 4 歲的內容不跑版', phoneOk, JSON.stringify(phone))
  expect.soft(phoneOk, `手機直式不跑版：${JSON.stringify(phone)}`).toBe(true)
  if (info.project.name === 'tab1200') {
    // 模擬尺寸下元素截圖會錯位：用 CDP 拍整個畫面，「4 歲的內容」的開頭和結尾各一張
    for (const [name, block] of [
      ['手機直式-上', 'start'],
      ['手機直式-下', 'end'],
    ] as const) {
      await page.evaluate((block) => document.querySelector('.stage4')?.scrollIntoView({ block }), block)
      await page.waitForTimeout(300)
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' })
      fs.writeFileSync(info.outputPath(`stage4-${name}.png`), Buffer.from(data, 'base64'))
    }
  }
  await cdp.send('Emulation.clearDeviceMetricsOverride')
  await cdp.detach()
  await page.waitForTimeout(400)
}

function finish(k: Toddler, c: Checker, name: string) {
  k.save(`screen-${name}`, { screen: name, base: BASE_SEED, outcomes: c.outcomes, stats: c.stats, rules: c.rules })
  const serious = k.findings.filter((f) => f.severity === '卡死' || f.severity === '無法返回' || f.severity === '誤記作答')
  expect.soft(serious.map((f) => `${f.severity}：${f.title}`), '嚴重問題').toEqual([])
  expect.soft(k.findings.length, `全部問題：${k.findings.map((f) => f.title).join(' | ')}`).toBe(0)
}

/** 等計時的時候亂點一下：學校首頁點屋簷（地面上是門下的字，會進課） */
const idleTap = (k: Toddler) => k.tap({ x: k.r.range(420, 780), y: k.r.range(30, 100) }, '首頁屋簷亂點')

test.describe('畫面', () => {
  // 學校的首頁（三大門）在 home.spec.ts；這一項是今日冒險版的首頁（出發）
  test('家長閘門與家長區', async ({ page }, info) => {
    test.skip(!want('parent'))
    const { k, c } = await setup(page, info, '家長區', { to: 'home' })
    try {
      // T-150 P：中文的加長版課文 3 天前開了（家長區「4 歲的內容」要寫得出哪天開的、剛開每堂最多 1 個）
      await putKV(page, ZH_STAGE4_KEY, { 'zh-long': { opened: await pageDay(page, -3), level: 1 } })
      const vp = page.viewportSize()!
      // PARENT-2：孩子點右上角 10 下不會開閘門
      k.behavior = '孩子點右上角'
      for (let i = 0; i < 10; i++) {
        await k.tap({ x: vp.width - 30, y: 30, nav: true }, '右上角')
        await k.wait(100)
      }
      await k.wait(500)
      const early = await page.$('.gate')
      c.rule('PARENT-2', !early, early ? '點右上角 10 下就出現閘門' : '點 10 下沒有閘門；按住 3 秒才有（見下一項）')
      if (early) await k.tap({ x: 20, y: vp.height - 20 }, '關閘門')
      // 孩子按住右上角 3 秒
      k.behavior = '孩子按住右上角'
      await k.hold({ x: vp.width - 30, y: 30, nav: true }, 3300, '右上角')
      const gate = await page.waitForSelector('.gate', { timeout: 3000 }).catch(() => null)
      c.outcome('右上角按住 3 秒', !!gate, gate ? '出現家長確認' : '沒出現')
      if (gate) {
        // 孩子亂按鍵盤
        k.behavior = '孩子亂按閘門'
        for (let i = 0; i < 12; i++) {
          const keys = await page.$$('.gate .keypad button')
          const b = await k.r.pick(keys).boundingBox()
          if (b) await k.tap({ x: b.x + b.width / 2, y: b.y + b.height / 2 }, '鍵盤')
        }
        const s = await snap(page)
        c.outcome('亂按閘門', s.live === 'home', `仍在 ${s.live}`)
        // 點遮罩取消
        await k.tap({ x: 20, y: vp.height - 20 }, '點遮罩')
        await k.wait(800)
        const still = await page.$('.gate')
        c.outcome('點遮罩關閉閘門', !still, still ? '沒關' : '關了')
        if (still) await c.once('gate-stuck', '無法返回', '點閘門外面關不掉', '')
      }
      // 大人：答對進家長區
      k.behavior = '家長進出'
      await k.hold({ x: vp.width - 30, y: 30, nav: true }, 3300, '右上角')
      await page.waitForSelector('.gate', { timeout: 3000 })
      const q = await page.$eval('.gate .q', (e) => e.textContent ?? '')
      const m = q.match(/(\d+)\s*\+\s*(\d+)/)
      if (m) {
        for (const ch of String(Number(m[1]) + Number(m[2]))) await page.click(`.gate .keypad button[aria-label="${ch}"]`)
        await page.click('.gate .keypad button:has-text("確定")')
      }
      let live = await waitLive(page, (l) => l === 'parent')
      c.outcome('答對進家長區', live === 'parent', `到 ${live}`)
      await settle(page)
      if (live === 'parent') await stage4Check(page, c, info)
      // 家長區按返回（Android 返回）
      k.act('history.back()')
      await page.evaluate(() => history.back())
      live = await waitLive(page, (l) => l === 'home', 3000)
      c.outcome('家長區按返回', live === 'home', `到 ${live}`)
      if (live !== 'home') await c.once('parent-back', '無法返回', '家長區按返回沒有回首頁', `停在 ${live}`)
      await c.screenOk('家長區返回')
      // 再進去，按「回到孩子模式」
      await settle(page)
      await k.hold({ x: vp.width - 30, y: 30, nav: true }, 3300, '右上角')
      await page.waitForSelector('.gate', { timeout: 3000 })
      const q2 = await page.$eval('.gate .q', (e) => e.textContent ?? '')
      const m2 = q2.match(/(\d+)\s*\+\s*(\d+)/)!
      for (const ch of String(Number(m2[1]) + Number(m2[2]))) await page.click(`.gate .keypad button[aria-label="${ch}"]`)
      await page.click('.gate .keypad button:has-text("確定")')
      await waitLive(page, (l) => l === 'parent')
      await settle(page)
      await page.click('button:has-text("回到孩子模式")')
      live = await waitLive(page, (l) => l === 'home', 3000)
      c.outcome('家長區「回到孩子模式」', live === 'home', `到 ${live}`)
      await c.screenOk('回到孩子模式')
      await c.flush()
    } finally {
      finish(k, c, '家長區')
    }
  })

  test('護眼休息', async ({ page }, info) => {
    test.skip(!want('eyebreak'))
    test.setTimeout(6 * 60_000)
    const { k, c } = await setup(page, info, '護眼休息', { settings: { eyeBreakEvery: 1 }, to: 'home' })
    try {
      k.behavior = '等護眼休息'
      // 一分鐘活動後出現；期間在地圖亂點（不進站點）
      const end = Date.now() + 100_000
      let shown = false
      while (Date.now() < end) {
        if (await page.$('.overlay-layer')) {
          shown = true
          break
        }
        await idleTap(k)
        await k.wait(2000)
      }
      c.outcome('護眼休息出現', shown, shown ? '' : '100 秒內沒出現')
      if (shown) {
        k.behavior = '休息中亂玩'
        const t = Date.now()
        while ((await page.$('.overlay-layer')) && Date.now() - t < 90_000) {
          await toddlerStep(k, c)
          if (k.r.chance(0.2)) {
            const h = await homeButton(page)
            if (h) await pressBack(k, h, '休息中按返回')
          }
        }
        const gone = !(await page.$('.overlay-layer'))
        c.outcome('護眼休息結束', gone, `${Math.round((Date.now() - t) / 1000)} 秒`)
        if (!gone) await c.once('eyebreak-stuck', '卡死', '護眼休息 90 秒還沒結束', '')
        await c.screenOk('護眼休息後')
        await alive(k, c, '護眼休息後')
      }
      await c.flush()
    } finally {
      finish(k, c, '護眼休息')
    }
  })

  test('時間到（睡覺畫面）', async ({ page }, info) => {
    test.skip(!want('bedtime'))
    test.skip(!FEATURES.bedtime, hidden('bedtime'))
    test.setTimeout(6 * 60_000)
    const { k, c } = await setup(page, info, '睡覺畫面', { settings: { dailyMinutes: 1 }, to: 'home' })
    try {
      k.behavior = '等時間到'
      const end = Date.now() + 100_000
      let live: string | null = null
      while (Date.now() < end) {
        live = (await snap(page)).live
        if (live === 'bedtime') break
        await idleTap(k)
        await k.wait(2000)
      }
      c.outcome('時間到出現睡覺畫面', live === 'bedtime', `畫面 ${live}`)
      if (live === 'bedtime') {
        k.behavior = '睡覺畫面亂玩'
        for (let i = 0; i < 15; i++) await toddlerStep(k, c)
        await page.evaluate(() => history.back())
        await k.wait(1000)
        const s = await snap(page)
        c.outcome('睡覺畫面亂玩、按返回', s.live === 'bedtime', `停在 ${s.live}`)
        await c.screenOk('睡覺畫面')
      }
      await c.flush()
    } finally {
      finish(k, c, '睡覺畫面')
    }
  })

  test('減少動態效果（MOTION-5）', async ({ page }, info) => {
    test.skip(!want('motion'))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const { k, c } = await setup(page, info, '減少動態效果', { to: 'home' })
    try {
      k.behavior = '換畫面'
      const g = GAMES.find((x) => x.id === 'd-free')!
      await enterGame(k, c, g)
      await settle(page)
      await holdHome(k, c, '減少動態：遊戲回首頁')
      await c.flush()
      c.rule('MOTION-5', c.stats.zoomMin >= 0.999 && c.stats.zoomMax <= 1.001, `系統開「減少動態效果」時整頁縮放 ${c.stats.zoomMin}～${c.stats.zoomMax}（準則：= 1）`)
      // 平板不會開這個設定：準則要紙感螢幕預設就減少動態
      c.outcome('減少動態效果', true, `整頁縮放 ${c.stats.zoomMin}～${c.stats.zoomMax}`)
    } finally {
      finish(k, c, '減少動態效果')
    }
  })

  // 貼紙本（T-132，src/screens/StickerBook.tsx）：首頁牆上的貼紙板點進去。
  // 有貼紙（T-187 起是貼貼樂）：每一張都在口袋裡、拖上去或點兩下貼到場景、點了會動念名字；亂點、連點、多指、拖到一半放手都不出錯、貼紙不多不少；返回鍵點一下回首頁。
  // 沒有貼紙：本子上是虛線剪影、沒有字；返回鍵點一下回首頁。
  test('貼紙本', async ({ page }, info) => {
    test.skip(!want('stickers'))
    test.setTimeout(8 * 60_000)
    const { k, c } = await setup(page, info, '貼紙本', { to: 'home' })
    /** 寫進 n 張挑過的貼紙（舊 → 新，跟 lib/achievements 存的一樣），重新載入回首頁 */
    const seed = async (n: number) => {
      await page.evaluate(async (n) => {
        const ARTS = ['t-rex', 'rocket', 'lion', 'strawberry', 'rainbow', 'dolphin', 'fire-engine', 'teddy-bear', 'butterfly']
        await new Promise<void>((res, rej) => {
          const rq = indexedDB.open('dodo-adventure')
          rq.onerror = () => rej(rq.error)
          rq.onsuccess = () => {
            const db = rq.result
            const tx = db.transaction('kv', 'readwrite')
            const st = tx.objectStore('kv')
            const g = st.get('achieve')
            g.onsuccess = () => {
              const v = g.result?.value ?? { v: 2, best: {}, fixes: 0, picks: [], since: 0 }
              const t0 = Date.now() - n * 3_600_000
              const log = Array.from({ length: n }, (_, i) => ({ id: `stk-test-${i}`, ts: t0 + i * 3_600_000, date: '2026-11-01', kind: 'sticker', art: ARTS[i % ARTS.length], seed: 500 + i * 13, why: { round: 1, learn: 0, fix: 0, level: 0 } }))
              st.put({ key: 'achieve', value: { ...v, v: 2, log, seen: log.map((m) => m.id), since: 0 } })
              // T-187 以前的舊資料：還沒有貼貼樂的位置
              st.delete('stickerPlay')
            }
            tx.oncomplete = () => {
              db.close()
              res()
            }
            tx.onerror = () => rej(tx.error)
          }
        })
        sessionStorage.setItem('dodo.resume', 'home')
      }, n)
      await page.reload()
      await page.waitForSelector('.screen.home', { timeout: 20_000 })
      await settle(page)
    }
    /** 貼紙本裡的資料（achieve）有沒有被改：貼貼樂只改 stickerPlay */
    const achieve = () =>
      page.evaluate(
        () =>
          new Promise<string>((res) => {
            const rq = indexedDB.open('dodo-adventure')
            rq.onsuccess = () => {
              const db = rq.result
              const g = db.transaction('kv').objectStore('kv').get('achieve')
              g.onsuccess = () => {
                db.close()
                res(JSON.stringify(g.result?.value ?? null))
              }
            }
          }),
      )
    /** 現在這一層畫面 */
    const live = async () => (await snap(page)).live
    /** 點首頁的貼紙板進貼紙本 */
    const enter = async (ctx: string) => {
      if (!(await toHome(k, c))) return false
      const p = await doorAt(page, 'stickers')
      if (!p) {
        await c.once('no-board', '困惑', '首頁找不到貼紙板', '')
        return false
      }
      await k.tap(p, '貼紙板')
      const l = await waitLive(page, (x) => x === 'stickers', 5000)
      c.outcome(`${ctx}：點貼紙板進貼紙本`, l === 'stickers', `到 ${l}`)
      if (l !== 'stickers') await c.once(`enter:${ctx}`, '卡死', `點首頁的貼紙板沒有進貼紙本（${ctx}）`, `停在 ${l}`)
      await settle(page)
      return l === 'stickers'
    }
    /** 返回鍵點一下就回首頁 */
    const backOnce = async (ctx: string) => {
      await k.wait(1200)
      const h = await homeButton(page)
      if (!h) {
        await c.once(`noback:${ctx}`, '無法返回', `貼紙本沒有返回鍵（${ctx}）`, '')
        return
      }
      await pressBack(k, h, `${ctx}：${h.label}`)
      const l = await waitLive(page, (x) => x === 'home', 4000)
      c.outcome(`${ctx}：返回鍵點一下 → 首頁`, l === 'home', `到 ${l}`)
      if (l !== 'home') await c.once(`back:${ctx}`, '無法返回', `貼紙本點一下返回鍵沒有回首頁（${ctx}）`, `停在 ${l}`)
    }
    try {
      // ── 沒有貼紙 ──
      k.behavior = '沒有貼紙'
      await seed(0)
      if (await enter('沒有貼紙')) {
        const empty = await page.evaluate(() => {
          const root = [...document.querySelectorAll<HTMLElement>('.scene')].filter((e) => !e.inert).pop()!
          const album = root.querySelector<HTMLElement>('.sb-album')
          return { empty: !!root.querySelector('[data-empty]'), ghosts: root.querySelectorAll('.sb-ghost').length, items: root.querySelectorAll('.sb-item').length, text: (album?.innerText ?? '').trim() }
        })
        const ok = empty.empty && empty.ghosts > 0 && !empty.items && !empty.text
        c.outcome('沒有貼紙：虛線剪影、沒有字', ok, `剪影 ${empty.ghosts} 張、貼紙 ${empty.items} 張、字「${empty.text}」`)
        if (!ok) await c.once('empty', '困惑', '沒有貼紙時貼紙本不是空的剪影（或出現了字）', JSON.stringify(empty))

        // T-135（AI 小男生盲測 becf39a）：空的貼紙本點灰貼紙、點空白處、點豆豆都沒反應，32 秒就走了。
        // 要有引導、點哪裡都有回應（動一下＋豆豆說話）。
        // T-141（盲測 c9bb003 低 4）：以前的引導是「亮起來的小房子」＝返回鍵，孩子點了也只是回首頁、還要再找門，
        // 測試員看到的是「按返回離開」。改成本子上就有三扇課的門（一步進課），返回鍵不亮、就只是返回。
        k.behavior = '沒有貼紙：點灰貼紙、點空白、點豆豆'
        const hint = await page.evaluate(() => {
          const root = [...document.querySelectorAll<HTMLElement>('.scene')].filter((e) => !e.inert).pop()!
          return { go: root.querySelectorAll('.sb-empty [data-go]').length, backLit: !!root.querySelector('.sb-back .sb-halo') }
        })
        const direct = hint.go === 3 && !hint.backLit
        c.outcome('沒有貼紙：本子上就有三扇課的門（去玩），返回鍵不亮', direct, `門 ${hint.go} 扇；返回鍵亮 ${hint.backLit}`)
        if (!direct) await c.once('empty-hint', '困惑', '空的貼紙本沒有直接去玩的門（只能靠返回鍵回首頁再找門）', JSON.stringify(hint))
        await k.wait(5000)
        const where = await page.evaluate(() => {
          const root = [...document.querySelectorAll<HTMLElement>('.scene')].filter((e) => !e.inert).pop()!
          const mid = (e: Element | null) => {
            const r = e?.getBoundingClientRect()
            return r?.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null
          }
          const a = root.querySelector('.sb-album')!.getBoundingClientRect()
          return { ghost: mid(root.querySelector('.sb-ghost')), blank: { x: a.right - 36, y: a.bottom - 36 }, dodo: mid(root.querySelector('.sb-host')) }
        })
        const nudges = () =>
          page.evaluate(() => {
            const root = [...document.querySelectorAll<HTMLElement>('.scene')].filter((e) => !e.inert).pop()!
            return Number(root.querySelector<HTMLElement>('[data-nudge]')?.dataset.nudge ?? 0)
          })
        const pokes: [string, { x: number; y: number } | null][] = [
          ['灰貼紙', where.ghost],
          ['本子的空白處', where.blank],
          ['豆豆', where.dodo],
        ]
        for (const [what, p] of pokes) {
          if (!p || (await live()) !== 'stickers') continue
          const n0 = await nudges()
          const t1 = await page.evaluate(() => performance.now())
          await k.tap(p, what)
          await k.wait(300)
          const moved = (await nudges()) > n0
          await k.wait(3500)
          const said = (await linesSince(page, t1)).map((l) => l.text ?? '')
          c.outcome(`沒有貼紙：點${what}有回應`, moved && said.length > 0, `動了 ${moved}；說了「${said.join('／')}」`)
          if (!moved || !said.length) await c.once(`poke:${what}`, '困惑', `空的貼紙本點${what}沒有回應`, `動了 ${moved}；語音 ${said.length} 句`)
        }

        // T-141：點本子上的門，一步就進那一堂課；課裡返回鍵回首頁
        k.behavior = '沒有貼紙：點去玩的門'
        const door = await page.evaluate(() => {
          const root = [...document.querySelectorAll<HTMLElement>('.scene')].filter((e) => !e.inert).pop()!
          const e = root.querySelector<HTMLElement>('.sb-empty [data-go="english"]')
          const r = e?.getBoundingClientRect()
          return r?.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null
        })
        if (door && (await live()) === 'stickers') {
          await k.tap(door, '去玩的門（英文）')
          const l = await waitLive(page, (x) => x !== 'stickers', 5000)
          const ok = /english/.test(l ?? '')
          c.outcome('沒有貼紙：點門一步進英文課', ok, `到 ${l}`)
          if (!ok) await c.once('go-door', '困惑', '空的貼紙本點去玩的門沒有進課', `到 ${l}`)
          await toHome(k, c)
          await enter('沒有貼紙（從課回來再進來）')
        } else await c.once('go-door', '困惑', '空的貼紙本找不到去玩的門', '')

        k.behavior = '沒有貼紙：亂點、多指'
        for (let i = 0; i < 8; i++) {
          if ((await live()) !== 'stickers') break
          await toddlerStep(k, c)
        }
        await c.flush()
        if ((await live()) === 'stickers') await backOnce('沒有貼紙')
        await c.screenOk('沒有貼紙返回後')
      }

      // ── 有貼紙：貼貼樂（T-187，家長 2026-12-15 同意，貼紙本不再只看不改）──
      // 舊資料（沒有 stickerPlay）打開：貼紙一張都不少、全部在口袋裡；示範把一張拖到場景；拖上去、點一下再點場景都能貼；
      // 點場景上的貼紙會動、念名字；拖到一半放手不改資料；亂點、連點、多指之後貼紙不多不少；返回鍵、Android 返回一步回首頁。
      const N = 14
      k.behavior = `有 ${N} 張貼紙`
      await seed(N)
      const board = await page.evaluate(() => document.querySelectorAll('.sticker-board .sbd-stk:not(.is-ghost)').length)
      c.outcome('首頁貼紙板露出最新的 3 張', board === 3, `${board} 張`)
      const before = await achieve()
      const tIn = await page.evaluate(() => performance.now())
      /** 貼貼樂現在的樣子：口袋（畫面裡看得到的）、場景上的貼紙、場景的框、拿著哪一張、示範、拖著的 */
      const play = () =>
        page.evaluate(() => {
          const root = [...document.querySelectorAll<HTMLElement>('.scene')].filter((e) => !e.inert).pop()!
          const mid = (e: Element) => {
            const r = e.getBoundingClientRect()
            return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
          }
          const sc = root.querySelector('.sp-scene')?.getBoundingClientRect()
          const pk = root.querySelector('.sp-pocket-row')?.getBoundingClientRect()
          const all = [...root.querySelectorAll<HTMLElement>('[data-pocket]')].map((e) => ({ key: e.dataset.pocket ?? '', ts: Number(e.dataset.ts), ...mid(e) }))
          return {
            pocket: all.filter((p) => !pk || (p.x > pk.left + 40 && p.x < pk.right - 40)),
            pocketAll: all,
            placed: [...root.querySelectorAll<HTMLElement>('[data-placed]')].map((e) => ({ key: e.dataset.placed ?? '', move: e.dataset.move ?? '', ...mid(e) })),
            scene: sc ? { x: sc.left, y: sc.top, w: sc.width, h: sc.height } : null,
            held: root.querySelector<HTMLElement>('.sticker-play')?.dataset.held ?? null,
            demo: root.querySelectorAll('[data-demo]').length,
            ghost: document.querySelectorAll('.sp-ghost').length,
          }
        })
      /** 存起來的位置（kv 的 stickerPlay） */
      const saved = () =>
        page.evaluate(
          () =>
            new Promise<{ placed: { key: string; x: number; y: number; scene: string }[] } | null>((res) => {
              const rq = indexedDB.open('dodo-adventure')
              rq.onsuccess = () => {
                const db = rq.result
                const g = db.transaction('kv').objectStore('kv').get('stickerPlay')
                g.onsuccess = () => {
                  db.close()
                  res(g.result?.value ?? null)
                }
              }
            }),
        )
      const near = (a: { x: number; y: number } | undefined, x: number, y: number) => !!a && Math.hypot(a.x - x, a.y - y) <= 3
      if (await enter('有貼紙')) {
        let s = await play()
        const newest = s.pocketAll.every((x, i) => !i || s.pocketAll[i - 1].ts >= x.ts)
        const whole = s.pocketAll.length === N && !s.placed.length && newest && s.pocketAll[0]?.key === `stk-test-${N - 1}`
        c.outcome(`舊資料：${N} 張全部在口袋裡、最新的在最前面、場景上沒有`, whole, `口袋 ${s.pocketAll.length}；場景 ${s.placed.length}；第一張 ${s.pocketAll[0]?.key}`)
        if (!whole) await c.once('pocket', '困惑', '貼貼樂打開時口袋裡的貼紙少了（或順序不對）', JSON.stringify(s.pocketAll.slice(0, 4)))

        // 一進來：豆豆說一句，示範的手指把口袋的第一張拖到場景上（孩子不動手也看得到怎麼玩）
        k.behavior = '一進來：看示範'
        let demo = 0
        for (let i = 0; i < 25 && !demo; i++) {
          await k.wait(400)
          demo = (await play()).demo
        }
        const introSaid = (await linesSince(page, tIn)).map((l) => l.text ?? '')
        c.outcome('一進來：豆豆說話、示範把貼紙拖到場景', demo > 0 && introSaid.length > 0, `示範 ${demo}；說了「${introSaid.join('／')}」`)
        if (!demo) await c.once('intro', '困惑', '貼貼樂一進來沒有示範怎麼貼', JSON.stringify({ introSaid }))
        await k.wait(2500)

        // 拖一張到場景：放開的地方就是手指放開的地方
        k.behavior = '拖一張到場景'
        s = await play()
        const sc = s.scene!
        const p0 = s.pocket[0]
        const to1 = { x: Math.round(sc.x + sc.w * 0.3), y: Math.round(sc.y + sc.h * 0.6) }
        await k.drag([p0, { x: p0.x, y: p0.y - 40 }, to1], { label: '口袋 → 場景' })
        await k.wait(500)
        s = await play()
        const got = s.placed.find((x) => x.key === p0.key)
        c.outcome('拖一張到場景：貼在手指放開的地方', near(got, to1.x, to1.y), got ? `差 ${Math.hypot(got.x - to1.x, got.y - to1.y).toFixed(1)} px` : '沒貼上去')
        if (!near(got, to1.x, to1.y)) await c.once('drag', '困惑', '把貼紙拖到場景放開，沒貼在手指放開的地方', JSON.stringify({ got, to1 }))

        // 不用拖：點口袋的一張拿起來，再點場景（TOUCH-2）
        k.behavior = '點一下再點場景'
        const p1 = s.pocket[0]
        await k.tap(p1, '口袋的貼紙')
        await k.wait(400)
        const held = (await play()).held
        const to2 = { x: Math.round(sc.x + sc.w * 0.7), y: Math.round(sc.y + sc.h * 0.45) }
        await k.tap(to2, '場景')
        await k.wait(500)
        s = await play()
        const got2 = s.placed.find((x) => x.key === p1.key)
        const byTap = held === p1.key && near(got2, to2.x, to2.y)
        c.outcome('點口袋的貼紙拿起來、再點場景就貼上去（不用拖）', byTap, `拿著 ${held}；${got2 ? `差 ${Math.hypot(got2.x - to2.x, got2.y - to2.y).toFixed(1)} px` : '沒貼上去'}`)
        if (!byTap) await c.once('tap-place', '困惑', '點口袋的貼紙再點場景，貼不上去（只能用拖的）', JSON.stringify({ held, got2 }))

        // 點場景上的貼紙：會動、念名字
        k.behavior = '點場景上的貼紙'
        await k.wait(2500)
        const t0 = await page.evaluate(() => performance.now())
        await k.tap(got2 ?? to2, '場景上的貼紙')
        await k.wait(300)
        const mv = (await play()).placed.find((x) => x.key === p1.key)?.move
        await k.wait(1800)
        const said = (await linesSince(page, t0)).map((l) => l.text ?? '')
        c.outcome('點場景上的貼紙：動一下、念名字', !!mv && said.length > 0, `動作 ${mv}；說了「${said.join('／')}」`)
        if (!mv || !said.length) await c.once('tap', '困惑', '點場景上的貼紙沒有反應', JSON.stringify({ mv, said }))

        // 拖到一半放手（手指被系統接走）：回到原來的地方，資料不變
        k.behavior = '拖到一半放手'
        const keep = JSON.stringify(await saved())
        const on1 = (await play()).placed[0]
        await k.drag([on1, { x: on1.x + 80, y: on1.y - 30 }, { x: on1.x + 160, y: on1.y + 20 }], { cancel: true, label: '場景上的貼紙拖到一半' })
        await k.wait(400)
        s = await play()
        const same = JSON.stringify(await saved()) === keep && !s.ghost && near(s.placed.find((x) => x.key === on1.key), on1.x, on1.y)
        c.outcome('拖到一半放手：回到原來的地方、資料不變', same, same ? '' : JSON.stringify(s.placed))
        if (!same) await c.once('cancel', '誤記作答', '拖到一半放手，貼紙跑掉了（或還黏在手指上）', '')

        // 亂點、連點、多指、手掌壓
        k.behavior = '連點、多指、亂點'
        if (s.pocket[0]) await k.spam(s.pocket[0], 8, '連點口袋的貼紙')
        for (let i = 0; i < 14; i++) {
          if ((await live()) !== 'stickers') break
          await toddlerStep(k, c)
        }
        await c.flush()
        // 亂點可能點到返回鍵：回首頁也是對的，再進來
        if ((await live()) === 'home') await enter('亂點回首頁後再進來')
        const still = await live()
        c.outcome('亂點、連點、多指之後還在貼紙本', still === 'stickers', `在 ${still}`)
        await k.wait(800)
        const b = await saved()
        s = await play()
        const total = s.pocketAll.length + (b?.placed.length ?? 0)
        c.outcome(`亂玩之後貼紙不多不少（口袋＋各場景 = ${N}）`, total === N && !s.ghost, `口袋 ${s.pocketAll.length} + 場景 ${b?.placed.length}`)
        if (total !== N) await c.once('count', '誤記作答', '亂玩之後貼紙多了或少了', `口袋 ${s.pocketAll.length} + 場景 ${b?.placed.length}`)
        await c.screenOk('貼紙本亂玩後')
        await alive(k, c, '貼紙本亂玩', 20_000)

        // Android 返回
        k.behavior = 'Android 返回'
        await k.wait(1200)
        k.act('history.back()')
        await page.evaluate(() => history.back())
        let l = await waitLive(page, (x) => x === 'home', 4000)
        c.outcome('貼紙本 Android 返回 → 首頁', l === 'home', `到 ${l}`)
        if (l !== 'home') await c.once('android', '無法返回', '貼紙本按 Android 返回沒有回首頁', `停在 ${l}`)

        // 再進來：貼的位置還在；一進來就連點返回鍵 6 下：只回首頁
        k.behavior = '再進來、連點返回鍵'
        const kept = await saved()
        if (await enter('再進來')) {
          const again = await saved()
          c.outcome('再進來：貼的位置都還在', JSON.stringify(again?.placed) === JSON.stringify(kept?.placed), `${again?.placed.length} 張`)
          await k.wait(900)
          const h = await homeButton(page)
          if (h) {
            await k.spam(h, 6, h.label)
            await k.wait(2000)
            await settle(page)
            l = await live()
            c.outcome('貼紙本連點返回鍵 6 下 → 首頁', l === 'home', `到 ${l}`)
            if (l !== 'home') await c.once('spam-back', '無法返回', `貼紙本連點返回鍵到了 ${l}`, '應該回到首頁就停住')
          }
        }
        if ((await live()) === 'stickers') await backOnce('有貼紙')
        await c.screenOk('有貼紙返回後')
      }
      // 貼貼樂只改 stickerPlay（貼在哪裡），貼紙本身（achieve）一張都不動
      const after = await achieve()
      c.outcome('貼紙的資料（achieve）沒有變：貼貼樂只記貼在哪裡', before === after, before === after ? '' : '貼貼樂改到了 achieve')
      if (before !== after) await c.once('write', '誤記作答', '貼貼樂改到了貼紙的資料（應該只改 stickerPlay）', '')
      await c.flush()
    } finally {
      finish(k, c, '貼紙本')
    }
  })

  test('預設設定（TIME-1）', async ({}, info) => {
    test.skip(!want('settings') || info.project.name !== 'tab1200')
    // 離線讀 src/lib/settings.ts 的 DEFAULTS
    const src = fs.readFileSync(path.resolve('src/lib/settings.ts'), 'utf8')
    const daily = Number(/dailyMinutes:\s*(\d+)/.exec(src)?.[1])
    const every = Number(/eyeBreakEvery:\s*(\d+)/.exec(src)?.[1])
    const help = /coloringHelp:\s*(true|false)/.exec(src)?.[1]
    const rules = [
      // 每日預設 2026-11-16 家長決定改成 30 分鐘（T-152：留時間給遊戲角）；指引的上限是每天 1 小時
      { id: 'TIME-1', ok: daily <= 30 && every <= 10, note: `預設每日 ${daily} 分鐘、每 ${every} 分鐘護眼`, where: '設定' },
      { id: 'DRAW-1', ok: help === 'false', note: `著色輔助 coloringHelp 預設 ${help}（準則：false，不限制畫的位置）`, where: '設定' },
    ]
    const dir = path.join(process.env.TODDLER_OUT || 'test-results/toddler', 'findings')
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'tab1200-settings.json'), JSON.stringify({ name: 'settings', screen: '預設設定', viewport: 'tab1200', seed: 0, findings: [], log: [], outcomes: [], rules }, null, 2))
  })

  test('來回換畫面 200 次：圖層、字幕、家長角落（NAV-7、B15）', async ({ page }, info) => {
    test.skip(!want('layers'))
    test.setTimeout(25 * 60_000)
    const { k, c } = await setup(page, info, '來回換畫面', { to: 'home' })
    /** 量一次：最高的整頁圖層 z-index、字幕（點恐龍讓它說話）和家長角落是不是在最上面 */
    const measure = async () => {
      const host = await page.evaluate(() => {
        const root = [...document.querySelectorAll<HTMLElement>('.scene')].filter((e) => !e.inert).pop()!
        const d = root.querySelector('svg[role="button"]')
        const r = d?.getBoundingClientRect()
        return r ? { x: r.left + r.width / 2, y: r.top + r.height * 0.3 } : null
      })
      if (host) await k.tap(host, '點恐龍')
      await k.wait(900)
      return page.evaluate(() => {
        const z = Math.max(0, ...[...document.querySelectorAll<HTMLElement>('.scene')].map((e) => Number(e.style.zIndex || 0)))
        const top = (el: Element | null) => {
          if (!el) return null
          const b = el.getBoundingClientRect()
          if (b.width < 4) return null
          const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)
          return !!hit && el.contains(hit)
        }
        // 換句時舊的那一句（data-gone）壓在新的下面淡出，本來就會被蓋：量正在說的那一句
        return { z, sub: top(document.querySelector('.sub-pill:not([data-gone])')), corner: top(document.querySelector('.parent-corner')) }
      })
    }
    try {
      k.behavior = '首頁↔每一扇門來回'
      let n = 0
      let bad = ''
      const checks: string[] = []
      // 學校的首頁：首頁 → 一扇門（三堂課、畫畫輪流；T-147 拿掉了故事門）→ 返回首頁；在課裡點恐龍量字幕
      const DOORS = ['english', 'chinese', 'math', 'draw']
      for (let i = 0; n < 200 && i < 140; i++) {
        if (!(await toHome(k, c))) break
        const door = DOORS[i % DOORS.length]
        const p = await doorAt(page, door)
        if (!p) break
        await k.tap(p, `門 ${door}`)
        if ((await waitLive(page, (l) => !!l && l !== 'home')) === 'home') break
        n++
        await settle(page)
        if (i % 7 === 6 || n >= 199) {
          const m = await measure()
          checks.push(`${n} 次：z ${m.z}、字幕${m.sub === null ? '沒出現' : m.sub ? '在上' : '被蓋'}、家長角落${m.corner ? '在上' : '被蓋'}`)
          if (!bad && (m.z > 10 || m.sub === false || m.corner === false)) bad = checks[checks.length - 1]
        }
        const h = await homeButton(page)
        if (h) await pressBack(k, h)
        if ((await waitLive(page, (l) => l === 'home')) === 'home') n++
      }
      const last = checks[checks.length - 1] ?? ''
      c.rule('NAV-7', !bad && n >= 200, `換了 ${n} 次畫面，量了 ${checks.length} 次${bad ? `；第一次出問題：${bad}` : '，圖層 z-index 都 ≤ 10、字幕和家長角落都在最上層'}（最後：${last}）`)
      c.outcome(`換畫面 ${n} 次後的圖層`, !bad && n >= 200, bad || last)
      if (bad) await c.once('z-grow', '困惑', `換了很多次畫面後，整頁圖層蓋過字幕或家長角落（${bad}）`, checks.join('；'))
      await c.flush()
    } finally {
      finish(k, c, '來回換畫面')
    }
  })
})
