import { test, expect, type Page } from '@playwright/test'
import { boot, homeButton, settle } from './lib/app'
import { Toddler, hashSeed, type Pt } from './lib/toddler'
import { Checker, centerOf, pressBack, waitLive } from './lib/flows'

/**
 * 遊戲角的積木（T-162；T-172 自由蓋放第一個、蓋好一起數有幾塊，src/games/blocks）：從邏輯遊戲的「選玩法」進去。
 * 三歲孩子會做的事：連點、兩根手指、拖到一半放手、數的時候連點同一塊、發呆、隨時返回（1 步回上一層）。
 * 名稱（TODDLER_GAMES）：blocks。
 */
const BASE_SEED = Number(process.env.TODDLER_SEED || 20261214)
const only = (process.env.TODDLER_GAMES ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const want = () => !only.length || only.includes('blocks')

type Info = Parameters<Parameters<typeof test>[2]>[1]

const kvSet = (page: Page, key: string, value: unknown) =>
  page.evaluate(
    ({ key, value }) =>
      new Promise<void>((res, rej) => {
        const rq = indexedDB.open('dodo-adventure')
        rq.onerror = () => rej(rq.error)
        rq.onsuccess = () => {
          const db = rq.result
          const tx = db.transaction('kv', 'readwrite')
          tx.objectStore('kv').put({ key, value })
          tx.oncomplete = () => {
            db.close()
            res()
          }
        }
      }),
    { key, value },
  )

/** 數學課的進度（數到哪裡跟著它：next 6、還沒熟練 → 數到 5） */
async function setup(page: Page, info: Info, name: string, math: { next: number; firm?: boolean }) {
  const seed = hashSeed(BASE_SEED, 'blocks', name, info.project.name)
  const k = new Toddler(page, info, seed, info.project.name)
  const c = new Checker(k, page)
  k.where = `遊戲角／${name}`
  await boot(page, seed, { to: 'home' })
  await kvSet(page, 'lesson:math', math)
  await page.evaluate(() => sessionStorage.setItem('dodo.resume', 'logic'))
  await page.reload()
  await page.waitForSelector('[data-logic-pick]', { timeout: 20_000 })
  await settle(page)
  await k.init()
  return { k, c }
}

function finish(k: Toddler, c: Checker, name: string) {
  k.save(`blocks-${name}`, { screen: name, base: BASE_SEED, outcomes: c.outcomes, stats: c.stats, rules: c.rules })
  const serious = k.findings.filter((f) => f.severity === '卡死' || f.severity === '無法返回' || f.severity === '誤記作答')
  expect.soft(serious.map((f) => `${f.severity}：${f.title}`), '嚴重問題').toEqual([])
  expect.soft(k.findings.length, `全部問題：${k.findings.map((f) => f.title).join(' | ')}`).toBe(0)
}

const free = (page: Page) =>
  page.evaluate(() => {
    const e = document.querySelector('[data-logic-game="blocks-free"]')
    return e ? { bricks: Number(e.getAttribute('data-bricks')), counting: e.getAttribute('data-counting') === '1', counted: Number(e.getAttribute('data-counted') ?? 0), done: e.getAttribute('data-done') === '1' } : null
  })
const nums = (page: Page) => page.evaluate(() => [...document.querySelectorAll('.bk-count')].map((e) => Number(e.getAttribute('data-count'))).sort((a, b) => a - b))
const spots = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.bk-count-spot')].map((e) => {
      const r = e.getBoundingClientRect()
      return { x: r.left, y: r.top }
    }),
  )
const boardDrop = (page: Page) =>
  page.evaluate(() => {
    const r = document.querySelector('.bk-board')?.getBoundingClientRect()
    return r ? { x: r.left + r.width * 0.35, y: r.top + r.height * 0.5 } : null
  })
const said = (page: Page, t0: number) => page.evaluate((t) => window.__toddler.voices.filter((v) => v.t >= t && v.text).map((v) => v.text as string), t0)
const now = (page: Page) => page.evaluate(() => performance.now())

test.describe('積木（T-172）', () => {
  test('自由蓋在左邊；拖到一半放手、多指；蓋好一起數：連點同一塊只數一次、多指只算一根、發呆手幫忙；數到數學課的範圍；1 步返回', async ({ page }, info) => {
    test.skip(!want())
    test.setTimeout(5 * 60_000)
    const { k, c } = await setup(page, info, '自由蓋一起數', { next: 6, firm: false })
    try {
      await k.tap((await centerOf(page, '[data-pick="blocks"]'))!, '積木')
      await page.waitForSelector('[data-blocks-pick]', { timeout: 8000 })
      const order = await page.evaluate(() => [...document.querySelectorAll('[data-blocks-pick] [data-pick]')].map((e) => e.getAttribute('data-pick')))
      c.outcome('選單：自由蓋在第一個（左邊）、照圖蓋還在', order[0] === 'free' && order.includes('copy'), order.join(','))
      if (order[0] !== 'free') await c.once('free-first', '困惑', '積木選單的第一個不是自由蓋', order.join(','))
      // 連點、兩指同時點兩張：只照第一下
      const freeCard = (await centerOf(page, '[data-blocks-pick] [data-pick="free"]'))!
      const copyCard = (await centerOf(page, '[data-blocks-pick] [data-pick="copy"]'))!
      await k.twoFinger([freeCard], copyCard, 120)
      const inFree = await page.waitForSelector('[data-logic-game="blocks-free"]', { timeout: 6000 }).then(() => true).catch(() => false)
      if (!inFree) return void (await c.once('free-open', '卡死', '點自由蓋沒有進去', ''))
      await k.wait(1500)

      // 蓋 7 塊（比數學課的 5 多）：拖到底板放手；拖到一半在底板外放手不算
      const shape = (await centerOf(page, '[data-shape="brick-2"]'))!
      const mid = (a: Pt, b: Pt, f: number): Pt => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f })
      const to = (await boardDrop(page))!
      k.behavior = '拖到一半放手'
      await k.drag([shape, mid(shape, to, 0.15), mid(shape, to, 0.3)], { label: '拖到一半放手' })
      await k.wait(400)
      c.outcome('拖到一半（底板外）放手：不會放上去', (await free(page))?.bricks === 0, `${(await free(page))?.bricks} 塊`)
      k.behavior = '蓋積木'
      for (let i = 0; i < 12 && ((await free(page))?.bricks ?? 0) < 7; i++) {
        const t = (await boardDrop(page))!
        await k.drag([shape, mid(shape, t, 0.5), { x: t.x + (i % 4) * 40 - 60, y: t.y }], { label: '拖一塊到底板' })
        await k.wait(350)
      }
      const built = (await free(page))?.bricks ?? 0
      c.outcome('蓋了 7 塊', built === 7, `${built} 塊`)
      if (built < 6) return void (await c.once('free-build', '卡死', '自由蓋拖積木到底板放不上去', `${built} 塊`))

      // 按完成（連點）
      const t0 = await now(page)
      await k.spam((await centerOf(page, '.bk-free [aria-label="完成"]'))!, 3, '連點完成')
      const on = await page.waitForFunction(() => document.querySelector('[data-logic-game="blocks-free"]')?.getAttribute('data-counting') === '1', null, { timeout: 10_000 }).then(() => true).catch(() => false)
      c.outcome('按完成以後一起數', on, '')
      if (!on) return void (await c.once('count-on', '卡死', '自由蓋按完成沒有一起數', ''))
      await page.waitForFunction((t) => window.__toddler.voices.some((v) => v.t >= t && /count your blocks/i.test(v.text ?? '')), t0, { timeout: 8000 }).catch(() => {})

      // 連點同一塊：只數一次
      k.behavior = '連點同一塊'
      const s0 = await spots(page)
      await k.spam(s0[0], 4, '連點同一塊')
      await k.wait(500)
      const a1 = await nums(page)
      c.outcome('連點同一塊只數一次', a1.length === 1 && a1[0] === 1, a1.join(','))
      if (a1.length !== 1) await c.once('count-spam', '誤記作答', '一起數的時候連點同一塊，數了不只一次', a1.join(','))
      // 兩指一起壓兩塊：只算第一根
      k.behavior = '兩指一起壓'
      await k.wait(500)
      const s1 = await spots(page)
      if (s1.length >= 2) await k.twoFinger([s1[0]], s1[1], 150)
      await k.wait(600)
      const a2 = await nums(page)
      c.outcome('兩指一起壓只數一塊', a2.length === 2, a2.join(','))
      // 發呆：手點下一塊、自己數下去
      k.behavior = '發呆'
      const before = (await nums(page)).length
      await k.wait(3500)
      const a3 = await nums(page)
      const hand = await page.evaluate(() => !!document.querySelector('[data-logic-game="blocks-free"] .demo-hand'))
      c.outcome('發呆：手幫忙點下一塊', a3.length > before, `${before} → ${a3.length}${hand ? '，有手' : ''}`)
      if (a3.length <= before) await c.once('count-idle', '卡死', '一起數的時候發呆，沒有往下數', '')
      // 點完剩下的
      k.behavior = '一塊一塊點'
      for (let i = 0; i < 10; i++) {
        const st = await free(page)
        if (!st?.counting) break
        const sp = await spots(page)
        if (sp[0]) await k.tap(sp[0], '點一塊')
        await k.wait(650)
      }
      await page.waitForFunction(() => document.querySelector('[data-logic-game="blocks-free"]')?.getAttribute('data-counting') !== '1', null, { timeout: 15_000 }).catch(() => {})
      const end = await nums(page)
      c.outcome('數到數學課的範圍（5），不超過', end.length === 5 && end[end.length - 1] === 5, end.join(','))
      if (end.length !== 5) await c.once('count-top', '誤記作答', '自由蓋一起數沒有停在數學課教過的 5', end.join(','))
      await page.waitForFunction((t) => window.__toddler.voices.some((v) => v.t >= t && /so many blocks/i.test(v.text ?? '')), t0, { timeout: 8000 }).catch(() => {})
      const voices = await said(page, t0)
      const ok = voices.some((v) => /so many blocks/i.test(v)) && !voices.some((v) => /^six!/i.test(v.trim()))
      c.outcome('積木比 5 多：說 So many blocks!、不念 Six', ok, voices.join(' / '))
      if (!ok) await c.once('count-many', '困惑', '積木比數學課的範圍多，結尾說的不對', voices.join(' / '))

      // 停在再蓋一個／回首頁；按返回 1 步回選照圖蓋還是自由蓋
      await page.waitForSelector('[data-logic-game="blocks-free"].is-resting', { timeout: 15_000 }).catch(() => {})
      const h = await homeButton(page)
      if (h) await pressBack(k, h)
      const back = await page.waitForSelector('[data-blocks-pick]', { timeout: 5000 }).then(() => true).catch(() => false)
      c.outcome('按返回 1 步回選單', back, '')
      if (!back) await c.once('free-back', '無法返回', '自由蓋按返回沒有回到積木選單', '')
      await c.flush()
    } finally {
      finish(k, c, '自由蓋一起數')
    }
  })

  test('自由蓋只蓋 3 塊：數完說 Three blocks!；一起數的時候按返回不會繼續念', async ({ page }, info) => {
    test.skip(!want())
    test.setTimeout(4 * 60_000)
    const { k, c } = await setup(page, info, '自由蓋數完', { next: 6, firm: false })
    try {
      await k.tap((await centerOf(page, '[data-pick="blocks"]'))!, '積木')
      await page.waitForSelector('[data-blocks-pick]', { timeout: 8000 })
      await k.tap((await centerOf(page, '[data-blocks-pick] [data-pick="free"]'))!, '自由蓋')
      await page.waitForSelector('[data-logic-game="blocks-free"]', { timeout: 6000 })
      await k.wait(1500)
      const shape = (await centerOf(page, '[data-shape="brick-1"]'))!
      for (let i = 0; i < 6 && ((await free(page))?.bricks ?? 0) < 3; i++) {
        const t = (await boardDrop(page))!
        await k.drag([shape, { x: (shape.x + t.x) / 2, y: (shape.y + t.y) / 2 }, { x: t.x + i * 50, y: t.y }], { label: '拖一塊到底板' })
        await k.wait(350)
      }
      const t0 = await now(page)
      await k.tap((await centerOf(page, '.bk-free [aria-label="完成"]'))!, '完成')
      await page.waitForFunction(() => document.querySelector('[data-logic-game="blocks-free"]')?.getAttribute('data-counting') === '1', null, { timeout: 10_000 }).catch(() => {})
      // 都不點：手一塊一塊數完
      k.behavior = '發呆看手數'
      await page.waitForFunction((t) => window.__toddler.voices.some((v) => v.t >= t && /three blocks/i.test(v.text ?? '')), t0, { timeout: 30_000 }).catch(() => {})
      const voices = await said(page, t0)
      const ok = voices.some((v) => /three blocks/i.test(v)) && (await nums(page)).length === 3
      c.outcome('3 塊數完說 Three blocks!（最後數到的就是有幾個）', ok, voices.join(' / '))
      if (!ok) await c.once('count-all', '困惑', '自由蓋數得完，結尾沒有說有幾塊', voices.join(' / '))
      // 再蓋一個，數到一半按返回：1 步回選單，不再念數字
      await page.waitForSelector('[data-logic-game="blocks-free"].is-resting', { timeout: 15_000 }).catch(() => {})
      const again = await centerOf(page, '[data-next="again"]')
      if (again) {
        await k.tap(again, '再蓋一個')
        await page.waitForFunction(() => document.querySelector('[data-logic-game="blocks-free"]')?.getAttribute('data-bricks') === '0', null, { timeout: 6000 }).catch(() => {})
        await k.wait(1200)
        for (let i = 0; i < 6 && ((await free(page))?.bricks ?? 0) < 3; i++) {
          const t = (await boardDrop(page))!
          await k.drag([shape, { x: (shape.x + t.x) / 2, y: (shape.y + t.y) / 2 }, { x: t.x + i * 50, y: t.y }], { label: '拖一塊到底板' })
          await k.wait(350)
        }
        await k.tap((await centerOf(page, '.bk-free [aria-label="完成"]'))!, '完成')
        await page.waitForFunction(() => Number(document.querySelector('[data-logic-game="blocks-free"]')?.getAttribute('data-counted') ?? 0) >= 1, null, { timeout: 15_000 }).catch(() => {})
        k.behavior = '數到一半按返回'
        const h = await homeButton(page)
        if (h) await pressBack(k, h)
        const t1 = await now(page)
        const back = await page.waitForSelector('[data-blocks-pick]', { timeout: 5000 }).then(() => true).catch(() => false)
        c.outcome('數到一半按返回：1 步回選單', back, '')
        if (!back) await c.once('count-back', '無法返回', '自由蓋數到一半按返回沒有回選單', '')
        await k.wait(4000)
        const later = (await said(page, t1 + 300)).filter((v) => /^(two|three)!|blocks!/i.test(v.trim()))
        c.outcome('返回以後不再數', later.length === 0, later.join(' / '))
        if (later.length) await c.once('count-ghost', '困惑', '自由蓋數到一半按返回，回到選單還在數', later.join(' / '))
      }
      await c.flush()
    } finally {
      finish(k, c, '自由蓋數完')
    }
  })
})
