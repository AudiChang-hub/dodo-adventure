// 首頁三個入口（T-210）的實機檢查和截圖：node scripts/check-free-lessons.mjs [輸出資料夾]；ONLY=home,rounds,friend,old,phone,oldTab,fresh,twoFingers 只跑一段
// 用 Playwright 的觸控從首頁點進去，看畫面上的字母、數字、課文是不是真的換了；存檔（IndexedDB）裡每天的課有沒有被動到。
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'
import { startVite } from './devserver/start.mjs'
import { armed, baseKv, getKv, go, noHScroll, open as openAt, overlap, pages, putKv, route, tapSel, todayStr, wait } from './devserver/dex-kit.mjs'

const OUT = path.resolve(process.argv[2] ?? 'test-results/check-free-lessons')
fs.mkdirSync(OUT, { recursive: true })
const vite = await startVite({ name: 'free-lessons', portEnv: 'FREE_LESSONS_PORT', tail: '不合格 ? 項' })
const URL = `${vite.origin}/dodo-adventure/`
const results = []
const check = (name, pass, detail = '') => {
  results.push(!!pass)
  console.log(`${pass ? '✓' : '✗'} ${name}${detail ? `：${detail}` : ''}`)
}
const browser = await chromium.launch()
const TAB = { width: 1200, height: 786 }
const D = todayStr()
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const uniq = (xs) => new Set(xs).size === xs.length
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) })
const open = (vp, kv, del = ['lesson.log']) => openAt(URL, browser, vp, { ...baseKv(22), 'zhLesson:introSeen': true, ...kv }, del)
const done = async (o, what) => {
  check(`${what}：沒有錯誤`, o.errors.length === 0, o.errors.slice(0, 3).join(' | '))
  await o.ctx.close()
}
/** 每天的課和朋友看的存檔 */
const DAILY = ['lesson.english', 'lesson:math', 'zhLesson:course', 'zhLesson:log', 'zhLesson:old', 'lesson.log', 'variety', 'friend.today', 'friend.stamps', 'pals']
const daily = async (page) => Object.fromEntries(await Promise.all(DAILY.map(async (k) => [k, await getKv(page, k)])))
const logOf = async (page) => (await getKv(page, 'lesson.free.log')) ?? []

const READY = { english: '.en-lesson[data-letter]', math: '[data-lesson-part]', chinese: '.stage' }
/** 從首頁點門進去，等課出來；回傳畫面上看得到的內容 */
async function enter(page, subject) {
  await page.waitForSelector('.fh-class-door')
  await armed(page)
  await tapSel(page, `[data-class=${subject}]`)
  await page.waitForSelector(READY[subject], { timeout: 30_000 })
  // 舊的畫面淡出完，只剩這一堂
  await page.waitForFunction(() => !document.querySelector('.screen.fh'), null, { timeout: 15_000 })
  await wait(700)
  return page.evaluate((s) => (s === 'english' ? document.querySelector('.en-lesson').dataset.letter : document.querySelector('.stage').innerText.replace(/\s+/g, ' ').trim()), subject)
}
const home = async (page) => {
  await go(page, { name: 'home' })
  await page.waitForSelector('.fh-class-door')
}
/** 直接讓這一堂上完（跟真的上完走同一個 onDone） */
const finish = (page, sel) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel)
    let f = el[Object.keys(el).find((k) => k.startsWith('__reactFiber$'))]
    let hit = null
    for (; f; f = f.return) if (typeof f.memoizedProps?.onDone === 'function') hit = f.memoizedProps.onDone
    hit()
  }, sel)

async function homePart() {
  const o = await open(TAB, {})
  const { page } = o
  await page.waitForSelector('.fh-class-door')
  const boxes = await page.evaluate(() => [...document.querySelectorAll('.fh-class-door')].map((e) => e.getBoundingClientRect()).map((r) => ({ w: r.width, h: r.height, in: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight })))
  check('平板首頁：三個入口不捲動就看得到、每個 ≥ 90px', boxes.length === 3 && boxes.every((b) => b.in && b.w >= 90 && b.h >= 90), JSON.stringify(boxes))
  check('平板首頁：入口不壓到本子、左欄、陪玩小字、字幕', !(await overlap(page, '.fh-class', '.sb-album')) && !(await overlap(page, '.fh-class', '.fh-side')) && !(await overlap(page, '.fh-class', '.fh-coplay')) && !(await overlap(page, '.fh-class-door', '.subtitle')))
  const st = await page.evaluate(() => Math.min(...[...document.querySelectorAll('.sb-grid button')].slice(0, 8).map((e) => e.getBoundingClientRect().width)))
  check('平板首頁：貼紙沒有變小（≥ 116px）', st >= 116, `${Math.round(st)}px`)
  await shot(page, '平板首頁')
  const before = await daily(page)
  for (const [subject, name] of [['english', '英文'], ['math', '數字'], ['chinese', '中文']]) {
    const a = await enter(page, subject)
    await shot(page, `${name}-1`)
    // 中途離開：直接換新的
    await home(page)
    const b = await enter(page, subject)
    await shot(page, `${name}-2`)
    const [x, y] = (await logOf(page)).slice(-2)
    check(`${name}：蛋還沒敲就能進去；中途離開再進來換新的，畫面也不同`, x?.what !== y?.what && a !== b, `${x?.what} → ${y?.what}`)
    check(`${name}：記成兩堂、都沒上完`, x?.subject === subject && y?.subject === subject && !x.done && !y.done)
    if (subject === 'english') check('英文：畫面上的字母就是記下的那個', a === x.what && b === y.what, `${a} ${b}`)
    if (subject === 'english') {
      await finish(page, '.en-lesson')
      await page.waitForSelector('.fh-class-door', { timeout: 10_000 })
      check('上完回首頁，記成上完', (await logOf(page)).at(-1)?.done > 0)
    } else await home(page)
  }
  const after = await daily(page)
  const diff = DAILY.filter((k) => !same(before[k], after[k]))
  check('每天的課、今天的蛋、陪伴、上課紀錄都沒有動', diff.length === 0, diff.join(' '))
  check('遊戲角還是關著', (await page.locator('.fh').getAttribute('data-corner')) === 'locked')
  await go(page, { name: 'parent' })
  await page.waitForSelector('[data-free-lessons] tr', { timeout: 20_000 })
  const rows = await page.locator('[data-free-lessons] tr').allInnerTexts()
  check('家長區看得到入口上的課', rows.length === 6 && rows.some((r) => r.includes('上完')) && rows.some((r) => r.includes('中途離開')), rows[0])
  await done(o, '首頁')
}

/** 用真的存檔連進很多次（跟點門走同一個 openFree） */
async function rounds() {
  const o = await open(TAB, {})
  const { page } = o
  const many = (subject, n) =>
    page.evaluate(
      async ({ subject, n }) => {
        const { openFree } = await import('/dodo-adventure/src/lessons/free/store.ts')
        for (let i = 0; i < n; i++) await openFree({ name: 'lesson', subject, free: i + 1 }, subject, true)
      },
      { subject, n },
    )
  await many('english', 27)
  await many('math', 6)
  await many('chinese', 5)
  const log = await logOf(page)
  const of = (s) => log.filter((r) => r.subject === s).map((r) => r.what)
  const [en, ma, zh] = ['english', 'math', 'chinese'].map(of)
  check('同一天英文連進 27 次：前 26 個都不同、第 27 個不是剛剛那個', en.length === 27 && uniq(en.slice(0, 26)) && en[26] !== en[25], en.join(''))
  check('同一天數字連進 6 次：前 5 個都不同、第 6 個不是剛剛那個', ma.length === 6 && uniq(ma.slice(0, 5)) && ma[5] !== ma[4], ma.join(''))
  check('同一天中文連進 5 次都不同', zh.length === 5 && uniq(zh), zh.join(' '))
  const twice = await page.evaluate(async () => {
    const { openFree, freeRuns } = await import('/dodo-adventure/src/lessons/free/store.ts')
    const n = (await freeRuns()).length
    const r = { name: 'lesson', subject: 'english', free: 99 }
    const [a, b] = await Promise.all([openFree(r, 'english', true), openFree(r, 'english', true)])
    return { same: a === b, more: (await freeRuns()).length - n }
  })
  check('同一次點進去只用掉一個', twice.same && twice.more === 1, JSON.stringify(twice))
  // 玩法：同一天進兩次不一樣
  const vary = (await getKv(page, 'lesson.free')).vary
  check('數的東西每次換', vary.world.length >= 2 && vary.world[0] !== vary.world[1], vary.world.slice(0, 4).join(' '))
  // 重置學習進度
  await page.evaluate(() => import('/dodo-adventure/src/lib/reset.ts').then((m) => m.wipeLocal({ keepDrawings: true })))
  check('重置學習進度：入口的紀錄一起清掉', (await getKv(page, 'lesson.free')) === null && (await getKv(page, 'lesson.free.log')) === null)
  await page.reload()
  await page.waitForSelector('.fh-class-door')
  await page.touchscreen.tap(330, 20)
  await enter(page, 'chinese')
  check('重置以後從頭：中文第 1 篇', (await logOf(page)).map((r) => r.what).join() === '1')
  await done(o, '連進很多次')
}

async function friend() {
  // 先從入口上完英文、數字，再認識今天的朋友
  const o = await open(TAB, {}, ['lesson.log', 'friend.today', 'friend.stamps', 'lesson.free', 'lesson.free.log'])
  const { page } = o
  await page.waitForSelector('.fh-egg')
  const L = (await getKv(page, 'friend.today')).L
  for (const [s, sel] of [['english', '.en-lesson'], ['math', '[data-lesson-part]']]) {
    await enter(page, s)
    await finish(page, sel)
    await page.waitForSelector('.fh-class-door', { timeout: 10_000 })
  }
  check('入口上完英文和數字：遊戲角還是關著', (await page.locator('.fh').getAttribute('data-corner')) === 'locked')
  await armed(page)
  for (let i = 0; i < 3; i++) {
    await tapSel(page, '.fh-egg')
    await wait(250)
  }
  await page.waitForSelector('.fh-new', { timeout: 10_000 })
  await wait(1200)
  await tapSel(page, '.fh-new')
  await page.waitForSelector('.en-lesson[data-letter]', { timeout: 20_000 })
  check('敲蛋以後今天的朋友從英文段開始，字母是孵蛋時那個', (await page.locator('.fm').getAttribute('data-seg')) === 'en' && (await page.locator('.en-lesson').getAttribute('data-letter')) === L, L)

  // 認識到一半（描字）回首頁，去入口上一堂再回來
  await wait(500)
  const half = { ...(await getKv(page, 'lesson.english')), stage: 'words', round: 0 }
  await home(page)
  await putKv(page, { 'lesson.english': half })
  await enter(page, 'english')
  await home(page)
  await enter(page, 'math')
  await home(page)
  check('英文的進度沒有被入口動到', same(await getKv(page, 'lesson.english'), half))
  await armed(page)
  await tapSel(page, '.fh-new')
  await page.waitForSelector('.fm .en-lesson[data-letter]', { timeout: 20_000 })
  const en = page.locator('.fm .en-lesson')
  await page.waitForFunction(() => document.querySelector('.fm .en-lesson')?.dataset.phase === 'words', null, { timeout: 10_000 }).catch(() => {})
  check('回來接著原本那一段', (await en.getAttribute('data-letter')) === L && (await en.getAttribute('data-phase')) === 'words', `${await en.getAttribute('data-letter')} ${await en.getAttribute('data-phase')}`)
  await done(o, '今天的朋友')
}

async function old() {
  // 舊存檔：上過幾篇、家長今天挑了第 50 篇
  const kv = { 'zhLesson:done': [1, 2, 3], 'zhLesson:times': { 1: 2, 2: 1, 3: 1 }, 'zhLesson:pick': { date: D, day: 50 } }
  const o = await open(TAB, kv, ['lesson.log', 'lesson.free', 'lesson.free.log', 'zhLesson:course', 'zhLesson:log'])
  const { page } = o
  const n = await page.evaluate(() => document.querySelector('.fh-book').innerText.match(/(\d+)\s*位/)?.[1])
  check('舊存檔：22 位朋友都在', n === '22', n)
  await go(page, { name: 'parent' })
  for (let i = 0; i < 3; i++) {
    if (i || (await route(page)).name !== 'home') await home(page)
    await enter(page, 'chinese')
  }
  const zh = (await logOf(page)).map((r) => r.what)
  check('家長挑「今天上這篇」：當天第一次進去上它，之後照輪', zh.join() === '50,4,5', zh.join())
  // 朋友卡的「一起讀」也換下一篇，上完回朋友卡、記在上課紀錄
  await go(page, { name: 'lesson', subject: 'chinese', via: 'stk-test-2' })
  await page.waitForSelector('[data-buddy]', { timeout: 20_000 })
  await wait(1200)
  await finish(page, READY.chinese)
  await wait(1600)
  check('朋友卡的「一起讀」：用下一篇、記在原本的上課紀錄、上完回朋友卡', (await getKv(page, 'lesson.free')).chinese.last === 6 && (await getKv(page, 'lesson.log')).some((r) => r.subject === 'chinese' && r.done) && (await logOf(page)).length === 3 && (await route(page)).name === 'friend-card')
  // 真的念完一篇時課裡叫的那一個
  await page.evaluate(async () => {
    const { openFree } = await import('/dodo-adventure/src/lessons/free/store.ts')
    await (await openFree({ name: 'lesson', subject: 'chinese', free: 1 }, 'chinese', true)).mode.chinese.saveDone()
  })
  check('上完的篇加進「上過的篇」，舊的都在', same(await getKv(page, 'zhLesson:done'), [1, 2, 3, 7]) && same((await getKv(page, 'lesson.free')).chinese.fin, [7]))
  await done(o, '舊存檔')
}

async function phone() {
  const o = await open({ width: 390, height: 844 }, {})
  const { page } = o
  await page.waitForSelector('.fh-class-door')
  await wait(600)
  const ok = await page.evaluate(() => [...document.querySelectorAll('.fh-class-door')].every((e) => ((r) => r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.width >= 90 && r.height >= 90)(e.getBoundingClientRect())))
  check('手機直式：三個入口都在畫面裡、≥ 90px、沒有左右捲', ok && (await noHScroll(page)))
  check('手機直式：入口不壓到今天的朋友和本子', !(await overlap(page, '.fh-class', '.sb-album')) && !(await overlap(page, '.fh-class', '.fh-side')))
  await shot(page, '手機直式首頁')
  await enter(page, 'english')
  await done(o, '手機')
}

/** T-211：重置學習進度以前就開著的舊分頁，不能把入口的紀錄寫回來 */
async function oldTab() {
  const KEYS = ['lesson.free', 'lesson.free.log', 'zhLesson:done', 'zhLesson:times']
  const left = async (page) => {
    const v = await Promise.all(KEYS.map((k) => getKv(page, k)))
    return KEYS.filter((_, i) => v[i] !== null).join(' ')
  }
  const wipe = (page) => page.evaluate(() => import('/dodo-adventure/src/lib/reset.ts').then((m) => m.wipeLocal({ keepDrawings: true })))
  const o = await open(TAB, { 'zhLesson:done': [1, 2, 3], 'zhLesson:times': { 1: 1, 2: 1, 3: 1 } })
  const A = o.page
  const B = await o.ctx.newPage()
  B.on('pageerror', (e) => o.errors.push(String(e)))
  await B.goto(URL)
  for (const [subject, name] of [['english', '英文'], ['math', '數字'], ['chinese', '中文']]) {
    await B.bringToFront()
    await B.waitForSelector('.fh-class-door')
    await armed(B)
    await wait(600)
    await wipe(A)
    let loads = 0
    B.once('load', () => loads++)
    await tapSel(B, `[data-class=${subject}]`)
    await wait(3000)
    check(`重置後舊分頁點${name}入口：沒有寫回任何紀錄`, !(await left(A)), await left(A))
    await B.waitForSelector('.fh-class-door', { timeout: 20_000 })
    check(`重置後舊分頁點${name}入口：自己換成新的、停在首頁`, loads === 1 && (await route(B)).name === 'home', `載入 ${loads} 次`)
  }
  // 中文上到一半才重置：念完一篇時課裡叫的 saveDone、上完時叫的 finish
  await B.evaluate(async () => {
    const { openFree } = await import('/dodo-adventure/src/lessons/free/store.ts')
    window.__open = await openFree({ name: 'lesson', subject: 'chinese', free: 7 }, 'chinese', true)
  })
  check('中文先開好了', (await getKv(A, 'lesson.free.log'))?.length === 1)
  await wipe(A)
  await B.evaluate(() => void window.__open.mode.chinese.saveDone().then(() => window.__open.finish()))
  await wait(2500)
  check('中文上到一半被重置，上完：沒有寫回「上過」', !(await left(A)), await left(A))
  // 正在打開的那一瞬間重置：先後差 0、15 毫秒都一樣
  const bad = []
  for (const [subject, ms] of ['english', 'math', 'chinese'].flatMap((s) => [0, 15].map((ms) => [s, ms]))) {
    await B.waitForSelector('.fh-class-door', { timeout: 20_000 })
    await wait(700)
    await B.evaluate(
      async ([subject, ms]) => {
        const [{ openFree }, { wipeLocal }] = await Promise.all(['lessons/free/store', 'lib/reset'].map((f) => import(`/dodo-adventure/src/${f}.ts`)))
        void openFree({ name: 'lesson', subject, free: 8 }, subject, true)
          .then((x) => x.mode.chinese?.saveDone())
          .catch(() => {})
        setTimeout(() => void wipeLocal({ keepDrawings: true }), ms)
      },
      [subject, ms],
    )
    await wait(1200)
    const l = await left(A)
    if (l) bad.push(`${subject} ${ms}ms：${l}`)
    await wipe(A)
    await B.reload()
  }
  check('正在打開入口的那一瞬間重置：也不會寫回去', !bad.length, bad.join('；'))
  await done(o, '重置後的舊分頁')
}

/** T-211：從沒上過數學的孩子從入口進數字課：從 1 開始，題目只用上過的和這一堂的 */
async function fresh() {
  const walk = async (kv, n) => {
    const o = await open(TAB, kv, ['lesson.log', 'lesson.free', 'lesson.free.log', ...(kv['lesson:math'] ? [] : ['lesson:math'])])
    const xs = await o.page.evaluate(async (n) => {
      const { openFree } = await import('/dodo-adventure/src/lessons/free/store.ts')
      const out = []
      for (let i = 0; i < n; i++) out.push((await openFree({ name: 'lesson', subject: 'math', free: i + 1 }, 'math', true)).mode.math.lesson)
      return out
    }, n)
    await done(o, kv['lesson:math'] ? '上過數學的孩子' : '全新的孩子')
    return xs
  }
  const xs = await walk({}, 6)
  const bad = xs.filter((l, i) => Array.from({ length: l.max }, (_, k) => k + 1).some((k) => k !== l.n && !xs.slice(0, i).some((p) => p.n === k)))
  check('全新的孩子連進數字入口：題目用的數字都上過、或是這一堂的', !bad.length, xs.map((l) => `${l.n}（到 ${l.max}）`).join(' '))
  check('全新的孩子：前 5 次都不同、從 1 開始，第 6 次不是剛剛那個', xs[0].n === 1 && uniq(xs.slice(0, 5).map((l) => l.n)) && xs[5].n !== xs[4].n)
  // 每天的課上過的孩子照舊：1～5 隨便挑，不是照順序。20 個孩子的第一次，不會剛好都是 1、2
  const kids = []
  const o = await open(TAB, { 'lesson:math': { next: 4 } }, ['lesson.log', 'lesson.free', 'lesson.free.log'])
  for (let i = 0; i < 20; i++) {
    await putKv(o.page, {}, ['lesson.free'])
    kids.push(await o.page.evaluate(async (i) => (await (await import('/dodo-adventure/src/lessons/free/store.ts')).openFree({ name: 'lesson', subject: 'math', free: 100 + i }, 'math', true)).mode.math.lesson, i))
  }
  check('上過數學的孩子照舊：1～5 都抽得到，選項到教過的為止', kids.some((l) => l.n >= 4) && kids.every((l) => l.n >= 1 && l.n <= 5 && l.max === Math.max(l.n, 3)), kids.map((l) => l.n).join(' '))
  await done(o, '上過數學的孩子')
}

/** T-211：兩根手指同時按兩個入口：只進一堂、只記一堂 */
async function twoFingers() {
  const o = await open(TAB, {})
  const { page } = o
  const cdp = await o.ctx.newCDPSession(page)
  const send = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts })
  for (const [a, b, how] of [['english', 'math', '一起放開'], ['chinese', 'english', '一起放開'], ['math', 'chinese', '先後放開']]) {
    await page.waitForSelector('.fh-class-door')
    await armed(page)
    await wait(600)
    const n = (await logOf(page)).length
    const [p, q] = await Promise.all([a, b].map(async (s, id) => ((r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2, id }))(await page.locator(`[data-class=${s}]`).boundingBox())))
    await send('touchStart', p)
    await send('touchStart', p, q)
    if (how === '先後放開') await send('touchEnd', q)
    await send('touchEnd')
    await wait(3000)
    const runs = (await logOf(page)).slice(n)
    const r = await route(page)
    check(`兩指同時按 ${a}、${b}（${how}）：只記一堂，就是畫面上那一堂`, runs.length === 1 && r.name === 'lesson' && r.subject === runs[0].subject, `記了 ${runs.map((x) => x.subject).join('、')}，畫面是 ${r.subject ?? r.name}`)
    await home(page)
  }
  await done(o, '兩指同時按')
}

const parts = { home: homePart, rounds, friend, old, phone, oldTab, fresh, twoFingers }
const only = process.env.ONLY?.split(',')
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
