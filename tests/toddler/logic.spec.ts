import { test, expect, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { boot, settle, snap } from './lib/app'
import { Toddler, hashSeed } from './lib/toddler'
import { Checker, centerOf, holdHome, waitLive } from './lib/flows'

/**
 * 遊戲角的邏輯遊戲（T-152，src/games/logic/）：選玩法 → 豆豆收拾（分類）／串珠珠（規律）。
 * 首頁的入口是 P2 做的；這裡直接從「選玩法」開始（更新前記下的畫面 dodo.resume = logic）。
 * 三歲孩子會做的事：連點、兩根手指一起點兩張、示範時搶著點、拖到一半放手、一直點錯、發呆、亂點、隨時返回。
 * 每一層返回鍵點一下回上一層：玩到一半 → 選玩法 → 首頁。
 * T-171（家長 2026-12-14，遊戲角少而精）：豆豆收拾、串珠珠從孩子端入口拿掉（程式留著），
 * 它們的測試先跳過（SORT_PATTERN_HIDDEN）。要放回選單時把 SORT_PATTERN_HIDDEN 改成 false。
 * T-179（家長 2026-12-15）：恐龍賽跑棋也拿掉，選玩法只剩迷宮、翻翻牌、積木三張；選玩法那一條改用這三張測。
 * 翻翻牌加了字母牌（大寫配小寫）、數字牌（數字配點點），跟圖輪流出：最後一條測。
 */
const SORT_PATTERN_HIDDEN = true
const BASE_SEED = Number(process.env.TODDLER_SEED || 20261116)
const only = (process.env.TODDLER_GAMES ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const want = () => !only.length || only.includes('logic')
/** 截圖（給家長、PM 看版面）：test-results/t152 */
const SHOTS = path.resolve('test-results', 't152')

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

/** 邏輯遊戲的作答紀錄（station logic） */
const logicAttempts = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ ts: number; game: string; skill: string; phase: string; ok: boolean; tries: number; shown: boolean; led: boolean }[]>((res) => {
        const rq = indexedDB.open('dodo-adventure')
        rq.onsuccess = () => {
          const db = rq.result
          const g = db.transaction('attempts').objectStore('attempts').getAll()
          g.onsuccess = () => {
            db.close()
            res(
              (g.result as any[])
                .filter((a) => a.station === 'logic')
                .map((a) => ({ ts: a.ts, game: a.game, skill: a.skill, phase: a.phase ?? 'quiz', ok: a.firstTryCorrect, tries: a.attempts, shown: !!a.metrics?.shown, led: !!a.metrics?.led }))
                .sort((a, b) => a.ts - b.ts),
            )
          }
          g.onerror = () => res([])
        }
        rq.onerror = () => res([])
      }),
  )

/** 里程碑貼紙（achieve 的 log）有幾筆：邏輯遊戲不該多出來 */
const milestones = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((res) => {
        const rq = indexedDB.open('dodo-adventure')
        rq.onsuccess = () => {
          const db = rq.result
          const g = db.transaction('kv').objectStore('kv').get('achieve')
          g.onsuccess = () => {
            db.close()
            res(((g.result as { value?: { log?: unknown[] } } | undefined)?.value?.log ?? []).length)
          }
        }
        rq.onerror = () => res(-1)
      }),
  )

/**
 * 開 App、直接到「選玩法」。progress：kv logic.progress（null＝第一次玩，會示範）；
 * taught：兩種玩法第 1 級都示範過了（直接自己做）；progress：直接給整個 kv（較高級、最近玩過的情境）。
 */
async function setup(page: Page, info: Info, name: string, opts: { taught?: boolean; progress?: unknown; settings?: Record<string, unknown> } = {}) {
  const seed = hashSeed(BASE_SEED, 'logic', name, info.project.name)
  const k = new Toddler(page, info, seed, info.project.name)
  const c = new Checker(k, page)
  k.where = `邏輯遊戲／${name}`
  await boot(page, seed, { to: 'home', settings: opts.settings })
  if (opts.taught) {
    const one = { level: 1, recent: [], taught: [1] }
    await kvSet(page, 'logic.progress', { sort: one, pattern: one })
  }
  if (opts.progress) await kvSet(page, 'logic.progress', opts.progress)
  await page.evaluate(() => sessionStorage.setItem('dodo.resume', 'logic'))
  await page.reload()
  await page.waitForSelector('[data-logic-pick]', { timeout: 20_000 })
  await settle(page)
  await k.init()
  return { k, c }
}

function finish(k: Toddler, c: Checker, name: string) {
  k.save(`logic-${name}`, { screen: name, base: BASE_SEED, outcomes: c.outcomes, stats: c.stats, rules: c.rules })
  const serious = k.findings.filter((f) => f.severity === '卡死' || f.severity === '無法返回' || f.severity === '誤記作答')
  expect.soft(serious.map((f) => `${f.severity}：${f.title}`), '嚴重問題').toEqual([])
  expect.soft(k.findings.length, `全部問題：${k.findings.map((f) => f.title).join(' | ')}`).toBe(0)
}

const shot = async (page: Page, info: Info, name: string) => {
  fs.mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({ path: path.join(SHOTS, `${info.project.name}-${name}.png`) })
}

/** 畫面上（最上層那一個）某個屬性 */
const attr = (page: Page, sel: string, name: string) =>
  page.evaluate(
    ({ sel, name }) => {
      const root = [...document.querySelectorAll<HTMLElement>('.scene')].filter((e) => !e.inert).pop() ?? document
      return root.querySelector(sel)?.getAttribute(name) ?? null
    },
    { sel, name },
  )
const game = (page: Page) => attr(page, '[data-logic-game]', 'data-logic-game')
const itemNo = async (page: Page) => Number((await attr(page, '[data-logic-game]', 'data-item')) ?? -1)
const answer = (page: Page) => attr(page, '[data-logic-game]', 'data-answer')
const inDemo = async (page: Page) => (await attr(page, '[data-logic-game]', 'data-demo')) === '1'
/** 這一局的情境（豆豆收拾）／串的東西（串珠珠） */
const sceneOf = (page: Page, g: string) => attr(page, '[data-logic-game]', g === 'sort' ? 'data-scene' : 'data-theme')
const resting = (page: Page) => page.evaluate(() => !!document.querySelector('[data-logic-game] [data-resting]'))
const necklace = (page: Page) => page.evaluate(() => !!document.querySelector('[data-necklace]'))
/** 擋板開著（剛出來 0.3 秒、示範中）：點了只有圈圈 */
const shielded = (page: Page) => page.evaluate(() => document.querySelector('[data-logic-game] .wait-shield')?.getAttribute('data-accepting') === 'false')

/** 一個可以點的選項：sort 是籃子、pattern 是下面的珠子 */
const optSel = (g: string, id: string) => (g === 'sort' ? `[data-basket="${id}"]` : `[data-option="${id}"]`)
const optIds = (page: Page, g: string) =>
  page.evaluate((g) => [...document.querySelectorAll(g === 'sort' ? '[data-basket]' : '[data-option]')].map((e) => e.getAttribute(g === 'sort' ? 'data-basket' : 'data-option')!), g)

/** 等到輪到他：題目、答錯的提示說完了（畫面的 data-turn），擋板關著（題目說完才點，點錯才算） */
async function waitTurn(k: Toddler, ms = 20_000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if ((await attr(k.page, '[data-logic-game]', 'data-turn')) === '1' && !(await shielded(k.page))) return true
    await k.page.waitForTimeout(150)
  }
  return false
}

/** 點對的那一個；回傳有沒有換到下一個（或一局結束） */
async function tapRight(k: Toddler, g: string) {
  const page = k.page
  const i = await itemNo(page)
  const a = (await answer(page))!
  const p = await centerOf(page, optSel(g, a))
  if (!p) return false
  await k.tap(p, `點對的 ${a}`)
  const end = Date.now() + 12_000
  while (Date.now() < end) {
    if ((await itemNo(page)) !== i || (await resting(page)) || (await necklace(page))) return true
    // 一局的最後一個放好、時間到了：去睡覺了
    if ((await snap(page)).live !== `logic-${g}`) return true
    await page.waitForTimeout(150)
  }
  return false
}

/** 點錯的那一個 */
async function tapWrong(k: Toddler, g: string) {
  const page = k.page
  const a = await answer(page)
  const wrong = (await optIds(page, g)).find((x) => x !== a)!
  await k.tap((await centerOf(page, optSel(g, wrong)))!, `點錯的 ${wrong}`)
  // 等畫面收到這一下（data-turn 換掉）再往下
  await page.waitForTimeout(400)
}

/** 一局玩到底（每一個都等輪到他再點對的） */
async function playOut(k: Toddler, c: Checker, g: string) {
  for (let n = 0; n < 8; n++) {
    if ((await resting(k.page)) || (await necklace(k.page)) || (await snap(k.page)).live !== `logic-${g}`) break
    await waitTurn(k)
    if (!(await tapRight(k, g))) {
      await c.once(`stuck-${g}`, '卡死', `${g} 點了對的沒有換下一個`, `第 ${await itemNo(k.page)} 個`)
      return false
    }
  }
  const end = Date.now() + 15_000
  while (Date.now() < end && !(await resting(k.page))) await k.page.waitForTimeout(200)
  return resting(k.page)
}

test.describe('邏輯遊戲', () => {
  test('選玩法：連點、兩根手指、每一層 1 步回上一層', async ({ page }, info) => {
    test.skip(!want())
    test.setTimeout(4 * 60_000)
    const { k, c } = await setup(page, info, '選玩法', { taught: true })
    try {
      const picks = await page.evaluate(() => [...document.querySelectorAll('[data-pick]')].map((e) => e.getAttribute('data-pick')).join(','))
      // T-171：豆豆收拾、串珠珠、拼圖等拿掉了；T-179：賽跑棋也拿掉；T-186：加挖化石，四個大圖示排 2×2
      c.outcome('進來是四個大圖示：迷宮、翻翻牌、積木、挖化石（T-186）', picks === 'maze,memory,blocks,fossil', picks)
      const boxes = await page.evaluate(() =>
        [...document.querySelectorAll('[data-pick]')].map((e) => {
          const r = e.getBoundingClientRect()
          return { w: Math.round(r.width), l: r.left, r: r.right, t: r.top, b: r.bottom }
        }),
      )
      // 平板上每張 ≥ 4 cm（約 150px）、都在畫面裡、不重疊；手機直式只要求不跑版
      const vw = page.viewportSize()?.width ?? 0
      const vh = page.viewportSize()?.height ?? 0
      const apart = boxes.every((a, i) => boxes.every((b, j) => i === j || a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t))
      c.outcome('四張不重疊、都在畫面裡', apart && boxes.every((x) => x.l >= 0 && x.r <= vw && x.t >= 0 && x.b <= vh), JSON.stringify(boxes))
      if (info.project.name === 'tab1200') {
        c.outcome('四張都夠大（≥ 150px）', boxes.every((x) => x.w >= 150), boxes.map((x) => x.w).join(','))
        // T-179：平板橫向三張排一排、左右置中（不留空格）
        // T-186 改成四張 2×2，PM 合併時漏改（T-184 驗收時補上）：四張排 2×2、整組左右置中、每一格都有卡（不留空格）。
        // 選單區的 --cols／--rows 是 cornerLayout(4) 給的（games/logic/index.tsx）；這裡不 import src（會把整個 App 的型別拉進三歲測試的 tsconfig），
        // 改成讀它、再量實際排出來的位置，兩個都要是 2×2
        // 卡片進場有一點往上滑的動畫（只有上下的 transform）：上下用 offsetTop（不含 transform），左右用畫面上的外框
        const grid = { cols: 2, rows: 2 }
        const lay = await page.evaluate(() => {
          const el = document.querySelector<HTMLElement>('[data-logic-pick]')!
          const area = el.getBoundingClientRect()
          const cards = [...document.querySelectorAll<HTMLElement>('[data-logic-pick] [data-pick]')].map((e) => {
            const r = e.getBoundingClientRect()
            return { x: r.left - area.left, y: e.offsetTop, w: r.width }
          })
          return { width: area.width, cards, vars: [el.style.getPropertyValue('--cols'), el.style.getPropertyValue('--rows')].map(Number) }
        })
        const near = (vals: number[]) => vals.reduce<number[]>((acc, v) => (acc.some((a) => Math.abs(a - v) < 2) ? acc : [...acc, v]), [])
        const cols = near(lay.cards.map((x) => x.x))
        const rows = near(lay.cards.map((x) => x.y))
        const left = Math.min(...lay.cards.map((x) => x.x))
        const right = Math.max(...lay.cards.map((x) => x.x + x.w))
        const centered = Math.abs(left - (lay.width - right)) < 2
        const full = lay.cards.length === grid.cols * grid.rows
        c.outcome(
          `平板橫向四張排 ${grid.cols}×${grid.rows}、置中、不留空格（T-186）`,
          lay.vars[0] === grid.cols && lay.vars[1] === grid.rows && cols.length === grid.cols && rows.length === grid.rows && centered && full,
          `cornerLayout 給 ${lay.vars.join('×')}、排成 ${cols.length} 欄 ${rows.length} 列（應該 ${grid.cols}×${grid.rows}）、左邊空 ${Math.round(left)}／右邊空 ${Math.round(lay.width - right)}、${lay.cards.length} 張`,
        )
      }
      await shot(page, info, '01-選玩法')
      // 連點迷宮：只進一次
      k.behavior = '連點迷宮'
      await k.spam((await centerOf(page, '[data-pick="maze"]'))!, 6, '迷宮')
      let l = await waitLive(page, (x) => x === 'logic-maze', 5000)
      await k.wait(1200)
      l = (await snap(page)).live
      c.outcome('連點迷宮：進到迷宮', l === 'logic-maze', `到 ${l}`)
      await c.screenOk('迷宮')
      // 玩到一半返回：回選玩法；再返回：回首頁
      k.behavior = '返回'
      await holdHome(k, c, '迷宮 → 選玩法')
      c.outcome('迷宮點返回：回到選玩法', (await snap(page)).live === 'logic', String((await snap(page)).live))
      await settle(page, 4000)
      // 兩根手指一起點兩張：只進一個
      k.behavior = '兩根手指'
      // T-179：賽跑棋拿掉了，改點相鄰的積木和翻翻牌
      const a = (await centerOf(page, '[data-pick="blocks"]'))!
      const b = (await centerOf(page, '[data-pick="memory"]'))!
      await k.twoFinger([a], b, 120)
      l = await waitLive(page, (x) => x === 'logic-blocks' || x === 'logic-memory', 5000)
      await k.wait(1500)
      const l2 = (await snap(page)).live
      c.outcome('兩根手指一起點兩張：只進一個、不跳兩次', (l2 === 'logic-blocks' || l2 === 'logic-memory') && l2 === l, `${l} → ${l2}`)
      await holdHome(k, c, '玩法 → 選玩法')
      await settle(page, 4000)
      // 剛返回的 1 秒內同一個位置再點不算（lib/nav.ts 的 BACK_LOCK_MS，連點不多跳一層）：像孩子一樣停一下再點
      await k.wait(1500)
      await holdHome(k, c, '選玩法 → 首頁')
      c.outcome('選玩法點返回：回首頁', (await snap(page)).live === 'home', String((await snap(page)).live))
      // 連點返回鍵：不會多跳（首頁沒有上一層）
      await c.flush()
    } finally {
      finish(k, c, '選玩法')
    }
  })

  for (const g of ['sort', 'pattern'] as const) {
    const name = g === 'sort' ? '豆豆收拾' : '串珠珠'

    test(`${name}：第一次玩（示範中搶著點不算）→ 一起做 → 自己做 → 停在再一局`, async ({ page }, info) => {
      test.skip(!want() || SORT_PATTERN_HIDDEN, 'T-171：豆豆收拾、串珠珠不在孩子端選單')
      test.setTimeout(6 * 60_000)
      const { k, c } = await setup(page, info, `${name}第一次`)
      try {
        const m0 = await milestones(page)
        await k.tap((await centerOf(page, `[data-pick="${g}"]`))!, name)
        await waitLive(page, (x) => x === `logic-${g}`, 5000)
        // 1. 示範中搶著點：點選項、點東西、亂點，都只有圈圈，不算作答
        k.behavior = '示範中搶著點'
        let sawDemo = false
        const t0 = Date.now()
        while (Date.now() - t0 < 6000) {
          if (await inDemo(page)) {
            sawDemo = true
            break
          }
          await page.waitForTimeout(100)
        }
        c.outcome('第一次玩：手先示範', sawDemo, sawDemo ? '' : '6 秒內沒有示範')
        if (sawDemo) await shot(page, info, `02-${name}-示範`)
        for (let i = 0; i < 6 && (await inDemo(page)); i++) {
          const ids = await optIds(page, g)
          const p = await centerOf(page, optSel(g, ids[k.r.int(ids.length)]))
          if (p) await k.spam(p, 2 + k.r.int(3), '示範中點選項')
          if (g === 'sort') {
            const it = await centerOf(page, '.lg-item')
            if (it) await k.tap(it, '示範中點東西')
          }
          await k.wait(500)
        }
        const during = (await logicAttempts(page)).filter((a) => a.phase !== 'teach')
        c.outcome('示範中點的都不算作答', during.length === 0, during.length ? `多了 ${during.length} 筆：${during.map((a) => a.phase).join(',')}` : '')
        if (during.length) await c.once('demo-counted', '誤記作答', '示範中點了被記成作答', JSON.stringify(during))
        // 2. 一起做（手停在對的上面）、自己做：點對的，一個一個到底
        k.behavior = '一起做、自己做'
        await waitTurn(k)
        const handOn = await page.evaluate(() => !!document.querySelector('[data-logic-game] .demo-hand'))
        c.outcome('示範完，第 2 個手停在對的上面（一起做）', handOn, '')
        await shot(page, info, `03-${name}-一起做`)
        const done = await playOut(k, c, g)
        c.outcome('一局玩到底：停在再一局／回首頁', done, '')
        if (g === 'pattern') c.outcome('串完：豆豆戴上項鍊（或旁邊排著串好的三排）', await necklace(page), '')
        const s1 = await sceneOf(page, g)
        await k.wait(1200)
        await shot(page, info, `04-${name}-一局玩完`)
        const rows = await logicAttempts(page)
        const phases = rows.map((a) => a.phase).join(',')
        const expected = g === 'sort' ? 'teach,guided,quiz,quiz' : 'teach,guided,quiz'
        c.outcome('作答紀錄：示範、一起做、自己做', phases === expected, phases)
        if (phases !== expected) await c.once('phases', '誤記作答', `作答紀錄的階段不對：${phases}`, `應該是 ${expected}`)
        c.outcome('記成邏輯遊戲的技能', rows.every((a) => (g === 'sort' ? a.skill === 'sort:color' : a.skill.startsWith('pattern:ab'))), rows.map((a) => a.skill).join(','))
        // 3. 停著不動 8 秒：不自己接下一局、不自己走
        await k.wait(8000, '看再一局 8 秒，不點')
        const still = (await snap(page)).live === `logic-${g}` && (await resting(page))
        c.outcome('一局結束停著，不自己接下一局', still, String((await snap(page)).live))
        const m1 = await milestones(page)
        c.outcome('沒有多出里程碑貼紙', m1 === m0, `${m0} → ${m1}`)
        if (m1 !== m0) await c.once('milestone', '誤記作答', '邏輯遊戲給了里程碑貼紙', `${m0} → ${m1}`)
        // 4. 再一局：新的一局、不再示範
        k.behavior = '再一局'
        await k.tap((await centerOf(page, '[data-next="again"]'))!, '再一局')
        await k.wait(1500)
        const again = !(await resting(page)) && (await itemNo(page)) === 0
        c.outcome('點再一局：新的一局', again, '')
        const s2 = await sceneOf(page, g)
        c.outcome('再一局換了情境（不跟上一局一樣）', !!s1 && !!s2 && s1 !== s2, `${s1} → ${s2}`)
        await k.wait(1500)
        c.outcome('再一局不再示範', !(await inDemo(page)), '')
        // 5. 回首頁的大圖示：玩一局再點房子
        await playOut(k, c, g)
        await k.tap((await centerOf(page, '[data-next="home"]'))!, '回首頁')
        const l = await waitLive(page, (x) => x === 'home', 5000)
        c.outcome('點回首頁：回到首頁', l === 'home', String(l))
        await c.flush()
      } finally {
        finish(k, c, `${name}第一次`)
      }
    })

    test(`${name}：一直點錯（第 2 次亮、第 3 次手帶著）、發呆、亂點多指、中途返回`, async ({ page }, info) => {
      test.skip(!want() || SORT_PATTERN_HIDDEN, 'T-171：豆豆收拾、串珠珠不在孩子端選單')
      test.setTimeout(7 * 60_000)
      const { k, c } = await setup(page, info, `${name}點錯`, { taught: true })
      try {
        await k.tap((await centerOf(page, `[data-pick="${g}"]`))!, name)
        await waitLive(page, (x) => x === `logic-${g}`, 5000)
        // 1. 一直點錯：第 2 次對的亮起來、第 3 次手帶著放進去（記一起做）
        k.behavior = '一直點錯'
        await waitTurn(k)
        const i0 = await itemNo(page)
        await tapWrong(k, g)
        await waitTurn(k)
        c.outcome('點錯 1 次：東西回原位、還在同一個', (await itemNo(page)) === i0, '')
        await tapWrong(k, g)
        await k.wait(700)
        const glow = await page.evaluate(() => !!document.querySelector('[data-logic-game] .is-glow'))
        c.outcome('點錯 2 次：對的亮起來', glow, '')
        await shot(page, info, `05-${name}-錯兩次亮起來`)
        await waitTurn(k)
        await tapWrong(k, g)
        const end = Date.now() + 15_000
        while (Date.now() < end && (await itemNo(page)) === i0) await page.waitForTimeout(200)
        c.outcome('點錯 3 次：手帶著放進去、換下一個', (await itemNo(page)) !== i0, '')
        const rows = await logicAttempts(page)
        const last = rows[rows.length - 1]
        c.outcome('手帶著的記成一起做、不算第一次就對', !!last && last.phase === 'guided' && last.shown && !last.ok, JSON.stringify(last))
        if (!last || last.phase !== 'guided') await c.once('guided', '誤記作答', '手帶著放的沒有記成一起做', JSON.stringify(last))

        // 2. 拖到一半放手（豆豆收拾）：東西回中間，不算錯
        if (g === 'sort') {
          k.behavior = '拖到一半放手'
          await waitTurn(k)
          const before = (await logicAttempts(page)).length
          const i1 = await itemNo(page)
          const it = (await centerOf(page, '.lg-item'))!
          await k.drag([it, { x: it.x + 60, y: it.y + 30 }, { x: it.x + 140, y: it.y + 60 }, { x: it.x + 200, y: it.y + 40 }], { label: '拖到空白處放手' })
          await k.wait(900)
          const back = await page.evaluate(() => {
            const el = document.querySelector('.lg-item')
            return el ? getComputedStyle(el).transform : 'none'
          })
          const same = (await itemNo(page)) === i1 && (await logicAttempts(page)).length === before
          c.outcome('拖到空白處放手：東西回中間、不算作答', same && (back === 'none' || /matrix\(1, 0, 0, 1, 0, 0\)/.test(back)), `transform ${back}`)
          // 拖到對的籃子：放進去
          const a = (await answer(page))!
          const to = (await centerOf(page, optSel(g, a)))!
          const it2 = (await centerOf(page, '.lg-item'))!
          await k.drag([it2, { x: (it2.x + to.x) / 2, y: (it2.y + to.y) / 2 }, to], { label: '拖到對的籃子' })
          const end2 = Date.now() + 8000
          while (Date.now() < end2 && (await itemNo(page)) === i1 && !(await resting(page))) await page.waitForTimeout(200)
          c.outcome('拖到對的籃子放手：放進去', (await itemNo(page)) !== i1 || (await resting(page)), '')
        }

        // 3. 發呆：15 秒再念一次、再 15 秒手點一下答案
        if (!(await resting(page))) {
          k.behavior = '發呆'
          await waitTurn(k)
          await k.wait(33_000, '發呆 33 秒')
          const hint = await page.evaluate(() => !!document.querySelector('[data-logic-game] .demo-hand'))
          c.outcome('發呆 30 秒：手點一下答案', hint, '')
        }

        // 4. 亂點、連點、多指 20 秒：不壞
        k.behavior = '亂點多指'
        const t = Date.now()
        while (Date.now() - t < 20_000 && (await snap(page)).live === `logic-${g}`) {
          const x = 260 + k.r.int(860)
          const y = 180 + k.r.int(520)
          const r = k.r.int(4)
          if (r === 0) await k.spam({ x, y }, 3 + k.r.int(4), '連點')
          else if (r === 1) await k.twoFinger([{ x, y }], { x: 260 + k.r.int(860), y: 180 + k.r.int(520) }, 100)
          else await k.tap({ x, y }, '亂點')
          await k.wait(200 + k.r.int(400))
        }
        await c.screenOk(`${name}亂點後`)
        const l = (await snap(page)).live
        c.outcome('亂點多指之後還在遊戲裡（或已經玩完停著）', l === `logic-${g}`, String(l))
        // 5. 中途返回：1 步回選玩法
        await holdHome(k, c, `${name}中途返回`)
        c.outcome('中途返回：回選玩法', (await snap(page)).live === 'logic', String((await snap(page)).live))
        await c.flush()
      } finally {
        finish(k, c, `${name}點錯`)
      }
    })
  }

  // T-157：較高級（豆豆收拾第 3 級：種類、容器跟著種類換；串珠珠第 2 級：東西，可能是排隊的小動物），連玩三局情境都不一樣、不跟記著的最近兩局一樣
  for (const g of ['sort', 'pattern'] as const) {
    const name = g === 'sort' ? '豆豆收拾' : '串珠珠'
    test(`${name}：較高級連玩三局，情境每局換、不跟最近兩局一樣，中途連點、返回`, async ({ page }, info) => {
      test.skip(!want() || SORT_PATTERN_HIDDEN, 'T-171：豆豆收拾、串珠珠不在孩子端選單')
      test.setTimeout(7 * 60_000)
      const recent = g === 'sort' ? ['toys', 'farm'] : ['necklace', 'train']
      const lv = (level: number) => ({ level, recent: [], taught: Array.from({ length: level }, (_, i) => i + 1) })
      const { k, c } = await setup(page, info, `${name}換情境`, { progress: { sort: lv(3), pattern: lv(2), scenes: { sort: recent, pattern: recent } } })
      try {
        await k.tap((await centerOf(page, `[data-pick="${g}"]`))!, name)
        await waitLive(page, (x) => x === `logic-${g}`, 5000)
        const seen: string[] = [...recent]
        for (let round = 0; round < 3; round++) {
          k.behavior = `第 ${round + 1} 局`
          await waitTurn(k)
          const sc = (await sceneOf(page, g)) ?? ''
          c.outcome(`第 ${round + 1} 局（${sc}）不跟最近兩局一樣`, !!sc && !seen.slice(-2).includes(sc), `最近 ${seen.slice(-2).join('、')} → ${sc}`)
          seen.push(sc)
          c.outcome(`第 ${round + 1} 局不示範（這一級示範過了）`, !(await inDemo(page)), '')
          if (round === 0) await shot(page, info, `06-${name}-較高級-${sc}`)
          // 第 1 局：連點選項、兩根手指一起點（不壞、不多記）
          if (round === 0) {
            k.behavior = '連點、兩根手指'
            const ids = await optIds(page, g)
            const a = (await centerOf(page, optSel(g, ids[0])))!
            const b = (await centerOf(page, optSel(g, ids[ids.length - 1])))!
            await k.twoFinger([a], b, 80)
            await k.wait(1500)
            await waitTurn(k)
          }
          const done = await playOut(k, c, g)
          c.outcome(`第 ${round + 1} 局玩到底`, done, '')
          if (round === 0) {
            await k.wait(1200)
            await shot(page, info, `07-${name}-較高級-玩完-${sc}`)
          }
          if (round < 2) {
            await k.tap((await centerOf(page, '[data-next="again"]'))!, '再一局')
            await k.wait(1500)
          }
        }
        const rows = await logicAttempts(page)
        const bad = rows.filter((a) => (g === 'sort' ? !/^sort:(kind|color)$/.test(a.skill) : a.skill !== 'pattern:ab-obj'))
        c.outcome('作答紀錄的技能對得上這一級（豆豆收拾第 3 級：種類，或複習顏色；串珠珠第 2 級：東西）', bad.length === 0, bad.map((a) => a.skill).join(','))
        // 中途返回：1 步回選玩法
        await holdHome(k, c, `${name}較高級返回`)
        c.outcome('返回：回選玩法', (await snap(page)).live === 'logic', String((await snap(page)).live))
        await c.flush()
      } finally {
        finish(k, c, `${name}換情境`)
      }
    })
  }

  test('時間到：玩完這一局才進睡覺畫面', async ({ page }, info) => {
    // T-171：用豆豆收拾測「玩完這一局才睡覺」，豆豆收拾不在選單上就跳過（迷宮的時間到在 lib/session 同一套）
    test.skip(!want() || info.project.name !== 'tab1200' || SORT_PATTERN_HIDDEN, 'T-171：豆豆收拾不在孩子端選單')
    test.setTimeout(5 * 60_000)
    const { k, c } = await setup(page, info, '時間到', { taught: true, settings: { dailyMinutes: 1 } })
    try {
      await k.tap((await centerOf(page, '[data-pick="sort"]'))!, '豆豆收拾')
      await waitLive(page, (x) => x === 'logic-sort', 5000)
      await waitTurn(k)
      await tapRight(k, 'sort')
      // 等過 1 分鐘：還在玩，不被打斷
      await k.wait(62_000, '玩到時間到')
      const mid = (await snap(page)).live
      c.outcome('時間到了還在一局中間：不打斷', mid === 'logic-sort', String(mid))
      await playOut(k, c, 'sort')
      const l = await waitLive(page, (x) => x === 'bedtime', 10_000)
      c.outcome('玩完這一局：進睡覺畫面', l === 'bedtime', String(l))
      if (l !== 'bedtime') await c.once('bed', '小問題', '時間到了玩完一局沒有去睡覺', `停在 ${l}`)
      await c.flush()
    } finally {
      finish(k, c, '時間到')
    }
  })
  // T-171：翻翻牌的字母牌（大寫配小寫）、數字牌（數字配點點），跟圖輪流出。兩種都示範過、第 2 級（6 張）
  // T-184 改（PM 同意，產品變更 G2：遊戲角回到純玩）：遊戲角的翻翻牌只出圖的牌組，不再出字母牌、數字牌。
  // 進度裡照樣記著「輪到字母牌」（程式和輪流記錄留著），遊戲角還是出圖；連點、配錯、配完、再一局、中途返回照舊。
  test('翻翻牌（T-184 遊戲角只出圖）：進度輪到字母牌也出圖、連點只翻一張、配錯蓋回去、全部配完、再一局還是圖、中途返回', async ({ page }, info) => {
    test.skip(!want())
    test.setTimeout(5 * 60_000)
    const { k, c } = await setup(page, info, '翻翻牌字母數字')
    try {
      await kvSet(page, 'memory.progress', { level: 2, recent: [], taught: [1], streak: 0, themes: ['farm'], backs: [], pics: [], deck: 'letters', decks: ['letters', 'numbers'] })
      await k.tap((await centerOf(page, '[data-pick="memory"]'))!, '翻翻牌')
      await waitLive(page, (x) => x === 'logic-memory', 6000)
      await waitTurn(k)
      const cards = () =>
        page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>('[data-logic-game="memory"] [data-card]')].map((e) => ({ i: Number(e.dataset.card), pic: e.dataset.pic ?? '', pair: e.dataset.pair ?? '', state: e.dataset.state ?? '' })),
        )
      let cs = await cards()
      const deckOf = () => attr(page, '[data-logic-game]', 'data-deck')
      // T-184 改：以前這裡是字母牌（大寫配小寫、只用 A～H）
      const picsOnly = (xs: typeof cs) => xs.every((x) => !/^(abc|num):/.test(x.pic)) && [...new Set(xs.map((x) => x.pair))].every((p) => xs.filter((x) => x.pair === p).length === 2 && xs.filter((x) => x.pair === p).every((x) => x.pic === p))
      c.outcome('進度輪到字母牌，遊戲角照樣出圖：6 張、每一對是兩張一樣的圖、沒有字母數字', (await deckOf()) === 'pics' && cs.length === 6 && picsOnly(cs), `${await deckOf()}：${cs.map((x) => x.pic).join(',')}`)
      await shot(page, info, '20-翻翻牌遊戲角只出圖')
      // 1. 連點一張：只翻開它一張
      k.behavior = '連點一張牌'
      await k.spam((await centerOf(page, `[data-card="${cs[0].i}"]`))!, 6, '連點牌')
      await k.wait(500)
      cs = await cards()
      c.outcome('連點一張：只翻開一張', cs.filter((x) => x.state === 'open').length === 1, cs.map((x) => x.state).join(','))
      // 2. 配錯：第二張點不同一對的，停一下蓋回去
      const wrong = cs.find((x) => x.pair !== cs[0].pair)!
      await k.tap((await centerOf(page, `[data-card="${wrong.i}"]`))!, '翻錯的')
      await k.wait(2400)
      cs = await cards()
      c.outcome('配錯：兩張都蓋回去', cs.every((x) => x.state === 'closed'), cs.map((x) => x.state).join(','))
      // 3. 一對一對翻：配得起來
      const playAll = async () => {
        for (let guard = 0; guard < 12; guard++) {
          const left = (await cards()).filter((x) => x.state !== 'matched')
          if (!left.length) break
          const a = left[0]
          const b = left.find((x) => x.i !== a.i && x.pair === a.pair)!
          await waitTurn(k, 5000)
          await k.tap((await centerOf(page, `[data-card="${a.i}"]`))!, `翻 ${a.pic}`)
          await k.wait(500)
          await k.tap((await centerOf(page, `[data-card="${b.i}"]`))!, `翻 ${b.pic}`)
          await k.wait(700)
        }
        return (await attr(page, '[data-logic-game]', 'data-done')) === '1'
      }
      c.outcome('圖的牌：全部配完', await playAll(), '')
      c.outcome('玩完停在再一局', await (async () => {
        const end = Date.now() + 12_000
        while (Date.now() < end && !(await page.evaluate(() => !!document.querySelector('[data-next="again"]')))) await page.waitForTimeout(200)
        return page.evaluate(() => !!document.querySelector('[data-next="again"]'))
      })(), '')
      // 4. 再一局：還是圖（T-184 改：以前輪到數字牌，數字配點點、1～5）
      await k.tap((await centerOf(page, '[data-next="again"]'))!, '再一局')
      await k.wait(1200)
      await waitTurn(k)
      cs = await cards()
      c.outcome('再一局：還是圖，不出數字牌', (await deckOf()) === 'pics' && picsOnly(cs), `${await deckOf()}：${cs.map((x) => x.pic).join(',')}`)
      await shot(page, info, '21-翻翻牌第二局也是圖')
      c.outcome('第二局：全部配完', await playAll(), '')
      // 5. 再一局（還是圖），中途返回：1 步回選玩法
      const end = Date.now() + 12_000
      while (Date.now() < end && !(await page.evaluate(() => !!document.querySelector('[data-next="again"]')))) await page.waitForTimeout(200)
      await k.tap((await centerOf(page, '[data-next="again"]'))!, '再一局')
      await k.wait(1200)
      c.outcome('再一局：還是圖', (await deckOf()) === 'pics', String(await deckOf()))
      await holdHome(k, c, '翻翻牌中途返回')
      c.outcome('中途返回：回選玩法', (await snap(page)).live === 'logic', String((await snap(page)).live))
      await c.flush()
    } finally {
      finish(k, c, '翻翻牌字母數字')
    }
  })
})
