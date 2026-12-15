import { test, expect, type Page } from '@playwright/test'
import { boot, homeButton, settle } from './lib/app'
import { Toddler, hashSeed, type Pt } from './lib/toddler'
import { Checker, centerOf, pressBack, waitLive } from './lib/flows'

/**
 * 遊戲角的積木（T-162；T-172 自由蓋放第一個；T-185 蓋好拍照、恐龍推倒塔，src/games/blocks）：從邏輯遊戲的「選玩法」進去。
 * 三歲孩子會做的事：連點、兩根手指、拖到一半放手、連點恐龍、點塔不點恐龍、發呆、隨時返回（1 步回上一層）。
 * T-185：遊戲角回到純玩，自由蓋蓋完不再一起數（T-172 的兩條「一起數」改成推倒塔）。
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
    return e ? { bricks: Number(e.getAttribute('data-bricks')), done: e.getAttribute('data-done') === '1', topple: document.querySelector('[data-topple]')?.getAttribute('data-topple') ?? null } : null
  })
const boardDrop = (page: Page) =>
  page.evaluate(() => {
    const r = document.querySelector('.bk-board')?.getBoundingClientRect()
    return r ? { x: r.left + r.width * 0.35, y: r.top + r.height * 0.5 } : null
  })
const said = (page: Page, t0: number) => page.evaluate((t) => window.__toddler.voices.filter((v) => v.t >= t && v.text).map((v) => v.text as string), t0)
const now = (page: Page) => page.evaluate(() => performance.now())
/** 推倒塔的紀錄（一輪一筆 logic-topple、phase explore） */
const toppleRows = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ phase: string; station: string; skill: string }[]>((res) => {
        const rq = indexedDB.open('dodo-adventure')
        rq.onsuccess = () => {
          const g = rq.result.transaction('attempts').objectStore('attempts').getAll()
          g.onsuccess = () => res(g.result.filter((a: { game: string }) => a.game === 'logic-topple'))
        }
      }),
  )
const toppleAt = (page: Page, phase: string, timeout: number) => page.waitForSelector(`[data-topple="${phase}"]`, { timeout }).then(() => true).catch(() => false)

test.describe('積木（T-172、T-185）', () => {
  test('自由蓋在左邊；拖到一半放手、多指；蓋好拍照、恐龍來了：點塔有反應、連點恐龍只推一次、倒完停在再蓋一個；不數數；1 步返回', async ({ page }, info) => {
    test.skip(!want())
    test.setTimeout(5 * 60_000)
    const { k, c } = await setup(page, info, '自由蓋推倒塔', { next: 6, firm: false })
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

      // 蓋 7 塊：拖到底板放手；拖到一半在底板外放手不算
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

      // 按完成（連點）：拍照、恐龍走進來等他點
      const t0 = await now(page)
      await k.spam((await centerOf(page, '.bk-free [aria-label="完成"]'))!, 3, '連點完成')
      const ready = await toppleAt(page, 'ready', 20_000)
      c.outcome('按完成以後恐龍走進來等他點', ready, (await free(page))?.topple ?? '')
      if (!ready) return void (await c.once('topple-ready', '卡死', '自由蓋按完成，恐龍沒有來', ''))
      // 點塔（不是恐龍）：塔晃一下、手指恐龍，不會推倒
      k.behavior = '點塔不點恐龍'
      const towerHit = await centerOf(page, '[data-topple-tower]')
      if (towerHit) await k.tap(towerHit, '點塔')
      await k.wait(500)
      const handOnDino = await page.evaluate(() => !!document.querySelector('.tp .demo-hand'))
      c.outcome('點塔：手指恐龍、還在等', handOnDino && (await free(page))?.topple === 'ready', '')
      if (!handOnDino) await c.once('topple-tower', '困惑', '恐龍來了以後點塔沒有反應', '')
      // 連點恐龍、兩指一起壓：只推一次
      k.behavior = '連點恐龍'
      const dino = (await centerOf(page, '[data-topple-dino="mom"]')) ?? (await centerOf(page, '[data-topple-dino="baby"]'))
      if (!dino) return void (await c.once('topple-dino', '卡死', '找不到恐龍', ''))
      await k.spam(dino, 4, '連點恐龍')
      await k.twoFinger([dino], { x: dino.x - 120, y: dino.y }, 120)
      // 寶寶的驚喜：媽媽來了再點一次
      if (await page.evaluate(() => document.querySelector('[data-topple-surprise]')?.getAttribute('data-topple-surprise') === 'baby')) {
        await page.waitForFunction(() => document.querySelector('[data-topple="ready"]') && document.querySelector('[data-topple-dino="mom"]'), null, { timeout: 25_000 }).catch(() => {})
        const mom = await centerOf(page, '[data-topple-dino="mom"]')
        if (mom) await k.tap(mom, '點媽媽')
      }
      const rest = await page.waitForSelector('[data-logic-game="blocks-free"].is-resting', { timeout: 25_000 }).then(() => true).catch(() => false)
      c.outcome('推倒、說完，停在再蓋一個／回首頁', rest, (await free(page))?.topple ?? '')
      if (!rest) return void (await c.once('topple-rest', '卡死', '點恐龍以後沒有倒、沒有停在再蓋一個', ''))
      const rows = await toppleRows(page)
      c.outcome('一輪記一筆 explore（沒有對錯）', rows.length === 1 && rows[0].phase === 'explore' && rows[0].station === 'logic', JSON.stringify(rows.map((r) => r.phase)))
      if (rows.length !== 1) await c.once('topple-rows', '誤記作答', `推倒塔一輪記了 ${rows.length} 筆`, '')
      // 純玩：不數數
      const voices = await said(page, t0)
      const counted = voices.filter((v) => /count|^(one|two|three|four|five|six|seven)!|blocks!/i.test(v.trim()))
      c.outcome('不數數', counted.length === 0, voices.join(' / '))
      if (counted.length) await c.once('topple-count', '困惑', '推倒塔還在數積木', counted.join(' / '))

      // 停在再蓋一個／回首頁；按返回 1 步回選照圖蓋還是自由蓋
      const h = await homeButton(page)
      if (h) await pressBack(k, h)
      const back = await page.waitForSelector('[data-blocks-pick]', { timeout: 5000 }).then(() => true).catch(() => false)
      c.outcome('按返回 1 步回選單', back, '')
      if (!back) await c.once('free-back', '無法返回', '自由蓋按返回沒有回到積木選單', '')
      await c.flush()
    } finally {
      finish(k, c, '自由蓋推倒塔')
    }
  })

  test('推倒塔：恐龍來了發呆，手指恐龍；倒到一半按返回 1 步回選單、不再說話', async ({ page }, info) => {
    test.skip(!want())
    test.setTimeout(4 * 60_000)
    const { k, c } = await setup(page, info, '推倒塔返回', { next: 6, firm: false })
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
      await k.tap((await centerOf(page, '.bk-free [aria-label="完成"]'))!, '完成')
      const ready = await toppleAt(page, 'ready', 20_000)
      if (!ready) return void (await c.once('topple-ready', '卡死', '自由蓋按完成，恐龍沒有來', ''))
      // 發呆：30 秒內手會指著恐龍
      k.behavior = '發呆'
      const hand = await page.waitForSelector('.tp .demo-hand', { timeout: 35_000 }).then(() => true).catch(() => false)
      c.outcome('發呆：手指恐龍', hand, '')
      if (!hand) await c.once('topple-idle', '卡死', '恐龍來了發呆，沒有提示要點恐龍', '')
      // 點恐龍，倒到一半按返回
      const dino = (await centerOf(page, '[data-topple-dino="mom"]')) ?? (await centerOf(page, '[data-topple-dino="baby"]'))
      if (dino) await k.tap(dino, '點恐龍')
      await toppleAt(page, 'push', 6000)
      k.behavior = '推到一半按返回'
      const h = await homeButton(page)
      if (h) await pressBack(k, h)
      const t1 = await now(page)
      const back = await page.waitForSelector('[data-blocks-pick]', { timeout: 5000 }).then(() => true).catch(() => false)
      c.outcome('推到一半按返回：1 步回選單', back, '')
      if (!back) await c.once('topple-back', '無法返回', '推倒塔推到一半按返回沒有回選單', '')
      await k.wait(4000)
      const later = (await said(page, t1 + 300)).filter((v) => /crash|fell down|fun|tap me/i.test(v))
      c.outcome('返回以後不再說推倒塔的話', later.length === 0, later.join(' / '))
      if (later.length) await c.once('topple-ghost', '困惑', '推倒塔按返回，回到選單還在說話', later.join(' / '))
      await c.flush()
    } finally {
      finish(k, c, '推倒塔返回')
    }
  })
})
