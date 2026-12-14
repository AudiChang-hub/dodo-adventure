import { test, expect, type Page } from '@playwright/test'
import { attempts, boot, homeButton, settle, snap } from './lib/app'
import { Toddler, hashSeed, type Pt } from './lib/toddler'
import { Checker, alive, audit, checkDoubleRecords, doorAt, grabDuringTeach, ignoreNext, linesSince, pressBack, toHome, toddlerStep, waitLive } from './lib/flows'
import type { GameDef } from './catalog'

/**
 * 學校的數學課（src/lessons/math/，波波帶）：開場 → 玩著數數（青蛙、手指、找找看輪流，T-147）→ 數數 → 拿給波波 → 小遊戲（船、氣球）→ 寫數字 → 貼紙。
 * 三歲孩子會做的事：連點門進來、亂點、連點、示範時搶著點和畫、上到一半按返回（返回鍵、Android 返回）再進來、同一天再上一次。
 * 一邊亂玩一邊把課往下上（點東西數、挑一張、沿著跑道描），每一段都要走得到、不卡住、不誤記作答。
 */
const BASE_SEED = Number(process.env.TODDLER_SEED || 20261029)
const only = (process.env.TODDLER_GAMES ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const want = () => !only.length || only.some((s) => s === 'screens' || s === 'lesson-math' || s === 'math')

/** grabDuringTeach 只用到 id（記錄用） */
const LESSON = { id: 'lesson-math', station: 'math', kind: 'lesson', title: '數學課' } as unknown as GameDef

/** 「拿給波波」那一段的玩法（T-127，src/lessons/math/plays.ts）：每天輪流，測試指定一種（localStorage 的 dodo:variety:math.give） */
type GivePlay = 'give' | 'train' | 'plant' | 'stack' | 'hop'
/** 開場「玩著數數」的三種玩法（T-147，src/lessons/math/warmup.ts） */
type WarmPlay = 'hop' | 'fingers' | 'find'
/** 小遊戲 3 歲那一組（T-172，src/lessons/math/stage4.ts 的 BASE_SETS） */
type Game3 = 'boat+balloon' | 'boat+count' | 'count+balloon'

async function setup(page: Page, info: Parameters<Parameters<typeof test>[2]>[1], name: string, lessonSticker?: boolean, autoNext = true, play: GivePlay = 'give', warm?: WarmPlay, game3: Game3 = 'boat+balloon') {
  const seed = hashSeed(BASE_SEED, 'lesson-math', name, info.project.name)
  const k = new Toddler(page, info, seed, info.project.name)
  const c = new Checker(k, page)
  k.where = `數學課／${name}`
  // 原本的測試都是測「拿給波波」：固定用那一種（不然每天輪到小火車、種花，.ma-give-plate 那些就找不到）
  await page.addInitScript((play) => localStorage.setItem('dodo:variety:math.give', play), play)
  // 開場玩著數數（T-147）：要測某一種就固定那一種，不然照 app 自己輪
  if (warm) await page.addInitScript((warm) => localStorage.setItem('dodo:variety:math.warm', warm), warm)
  // 小遊戲 3 歲那一組（T-172：船、氣球、數一數三種輪兩種）：原本的測試固定船＋氣球，要測數一數再指定
  await page.addInitScript((g) => localStorage.setItem('dodo:variety:math.game3', g), game3)
  // 玩一玩的第 2 題是今天的小主題（T-174 A2，topic-plan.ts）：原本的測試都是測比多少的船，固定「比一比」的點選（船）
  await page.addInitScript(() => {
    localStorage.setItem('dodo:variety:math.topic', 'compare')
    localStorage.setItem('dodo:variety:math.topic.compare', 'choose')
  })
  await boot(page, seed, { to: 'home', lessonSticker, autoNext })
  await k.init()
  // 今天的數字：每個 seed 不一樣（1～10），10 是兩筆的「10」。
  // firm：1～5 已經熟練（不然 6 以上的數字還不會開，會變成 1～5 的混合複習；熟練的判斷在 scripts/test-math-plan.ts 測）
  const n = 1 + (seed % 10)
  await setMath(page, { next: n, firm: true })
  // firm（1～5 熟練了）會開 4 歲內容的門（T-150 M）：3 歲的測試照 3 歲的上，先暫停；4 歲的測試（open4）再打開
  await putKV(page, 'stage4.paused.math', true)
  return { k, c, n }
}

function finish(k: Toddler, c: Checker, name: string) {
  k.save(`lesson-math-${name}`, { screen: name, base: BASE_SEED, outcomes: c.outcomes, stats: c.stats, rules: c.rules })
  const serious = k.findings.filter((f) => f.severity === '卡死' || f.severity === '無法返回' || f.severity === '誤記作答')
  expect.soft(serious.map((f) => `${f.severity}：${f.title}`), '嚴重問題').toEqual([])
  expect.soft(k.findings.length, `全部問題：${k.findings.map((f) => f.title).join(' | ')}`).toBe(0)
}

type MathKV = { next: number; firm?: boolean; day?: string; n?: number; mode?: string; max?: number; part?: number; pv?: number; partId?: string; asked?: number; missed?: number }

const kvRW = (page: Page, value?: MathKV) =>
  page.evaluate(
    (value) =>
      new Promise<MathKV | null>((res) => {
        const rq = indexedDB.open('dodo-adventure')
        rq.onsuccess = () => {
          const db = rq.result
          const st = db.transaction('kv', 'readwrite').objectStore('kv')
          const g = value ? st.put({ key: 'lesson:math', value }) : st.get('lesson:math')
          g.onsuccess = () => {
            db.close()
            res(value ? value : ((g.result as { value?: MathKV } | undefined)?.value ?? null))
          }
          g.onerror = () => res(null)
        }
        rq.onerror = () => res(null)
      }),
    value,
  )
const setMath = (page: Page, v: MathKV) => kvRW(page, v)
/** 直接寫一筆進 IndexedDB（例如技能：「多」熟了），寫完要重新載入 adaptive 才讀得到 */
const putRow = (page: Page, store: string, row: Record<string, unknown>) =>
  page.evaluate(
    ({ store, row }) =>
      new Promise<void>((res, rej) => {
        const rq = indexedDB.open('dodo-adventure')
        rq.onsuccess = () => {
          const db = rq.result
          const tx = db.transaction(store, 'readwrite')
          tx.objectStore(store).put(row)
          tx.oncomplete = () => (db.close(), res())
          tx.onerror = () => rej(tx.error)
        }
      }),
    { store, row },
  )
const getMath = (page: Page) => kvRW(page)

/** 今天（YYYY-MM-DD，照瀏覽器的時區，跟 app 的 today() 一樣） */
const today = (page: Page) =>
  page.evaluate(() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  })

/** 開場、一段做完：右下角的「下一步」大箭頭（ui/NextStep），沒有就是 null */
const nextArrow = (page: Page) =>
  page.evaluate(() => {
    const e = document.querySelector('[data-next-step]')
    const b = e?.getBoundingClientRect()
    return b && b.width > 4 ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null
  })

/** 作答紀錄（含 skill、選項：lib/app 的 attempts 沒有這兩欄；T-147 要看開場、氣球記成什麼） */
const records = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ game: string; phase: string; skill: string; options: string[]; metrics?: Record<string, number> }[]>((res) => {
        const rq = indexedDB.open('dodo-adventure')
        rq.onsuccess = () => {
          const db = rq.result
          const g = db.transaction('attempts').objectStore('attempts').getAll()
          g.onsuccess = () => {
            db.close()
            res((g.result as { game: string; phase?: string; skill: string; options?: string[]; metrics?: Record<string, number> }[]).map((a) => ({ game: a.game, phase: a.phase ?? 'quiz', skill: a.skill, options: a.options ?? [], metrics: a.metrics })))
          }
          g.onerror = () => res([])
        }
        rq.onerror = () => res([])
      }),
  )

/**
 * 舊格式（T-147 以前）的五段：setMath 寫的進度沒有 pv，part 是這個的位置；app 會換到新流程（比多少、小複習 → 小遊戲），
 * 所以下面直接寫舊格式的進度，順便測舊進度相容（plan.ts 的 resumePart）
 */
const PARTS = ['count', 'give', 'compare', 'write', 'review']
/** 課裡現在是哪一段（open、warm、count、game、make、star、write、over），不在課裡是 null（T-174 A2 的六段） */
const PARTS_NOW = ['warm', 'count', 'game', 'make', 'star', 'write']
const partNow = (page: Page) =>
  page.evaluate(() => {
    const s = [...document.querySelectorAll('.scene')].filter((e) => !(e as HTMLElement).inert).pop()
    const l = [...(s?.querySelectorAll('[data-lesson-part]') ?? [])].pop()
    return l?.getAttribute('data-lesson-part') ?? null
  })
/** 下課畫面出來了（挑貼紙，或沒有貼紙的那堂的 LessonBye：貼紙平均每 3～4 堂一次、不固定） */
const lessonEnd = (page: Page) => page.evaluate(() => !!document.querySelector('.cheer-scrim'))
const stickerUp = (page: Page) => page.evaluate(() => !!document.querySelector('.cheer-scrim .picker'))

/** 把課往下上一步：數下一個、拿給波波（盤子裡不夠就拿、太多就拿回來、剛好就點勾勾）、點發光的（沒有就隨便挑一張）、沿著跑道描 */
async function solve(k: Toddler) {
  const page = k.page
  const s = await page.evaluate(() => {
    const live = [...document.querySelectorAll('.scene')].filter((e) => !(e as HTMLElement).inert).pop()
    if (!live) return null
    const c = (el: Element | null | undefined) => {
      if (!el) return null
      const r = el.getBoundingClientRect()
      return r.width > 4 ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null
    }
    // 拿給波波：要幾個（大數字）、盤子裡有幾個（拿回…的那幾個）
    const want = Number(live.querySelector('.ma-give-num')?.textContent ?? 0)
    const inPlate = [...live.querySelectorAll('.ma-give-thing')].filter((e) => e.getAttribute('aria-label')?.startsWith('拿回'))
    const inPile = [...live.querySelectorAll('.ma-give-thing')].filter((e) => !e.getAttribute('aria-label')?.startsWith('拿回'))
    const give = want
      ? inPlate.length < want
        ? c(inPile[0])
        : inPlate.length > want
          ? c(inPlate[inPlate.length - 1])
          : c(live.querySelector('.ma-give-done'))
      : null
    const thing = [...live.querySelectorAll('.ma-thing:not(.on):not(.ma-give-thing)')].map(c).filter(Boolean)
    const hint = c(live.querySelector('.ma-tile.hint'))
    const tiles = [...live.querySelectorAll('.ma-tile:not(.correct)')].map(c).filter(Boolean)
    // 寫數字：現在這一筆（有進度的那條跑道）的點，換成螢幕座標
    let stroke: { x: number; y: number }[] | null = null
    const papers = [...live.querySelectorAll('.ma-paper')]
    const paper = papers[papers.length - 1]
    const p = paper && [...paper.querySelectorAll('svg.ma-lane path[stroke-dasharray]')].find((x) => !/3 3/.test(x.getAttribute('stroke-dasharray') ?? ''))
    const svg = paper?.querySelector('svg.ma-lane') as SVGSVGElement | null
    if (p && svg) {
      const m = svg.getScreenCTM()!
      const path = p as SVGPathElement
      const len = path.getTotalLength()
      stroke = Array.from({ length: 31 }, (_, i) => {
        const q = path.getPointAtLength((len * i) / 30)
        return { x: m.a * q.x + m.e, y: m.d * q.y + m.f }
      })
    }
    // 開場玩著數數（T-147）：找找看點下一個要找的；青蛙、手指點畫面中間
    const warm = live.querySelector('[data-warm]:not([data-warm-done])')
    const warmAt = !warm ? null : warm.getAttribute('data-warm') === 'find' ? c(warm.querySelector('.ma-spot[data-target]:not(.on)')) : c(warm.querySelector('.ma-frog, .ma-hands'))
    // 數字小路（T-150 M）：還有步數點小恐龍，不然點骰子
    const path = live.querySelector('.ma-path:not([data-path-done])')
    const pathAt = !path || path.hasAttribute('data-path-rolling') ? null : Number(path.getAttribute('data-path-left')) > 0 ? c(path.querySelector('.ma-path-dino')) : c(path.querySelector('.ma-path-die'))
    return { give, thing: thing[0] ?? null, hint, tiles, stroke, warmAt, pathAt }
  })
  if (!s) return
  if (s.pathAt) return k.tap(s.pathAt as Pt, '數字小路')
  if (s.warmAt) return k.tap(s.warmAt as Pt, '開場數一下')
  if (s.give) return k.tap(s.give as Pt, '拿給波波')
  if (s.thing) return k.tap(s.thing as Pt, '數下一個')
  if (s.hint) return k.tap(s.hint as Pt, '點發光的')
  if (s.tiles.length) return k.tap(k.r.pick(s.tiles) as Pt, '挑一張')
  if (s.stroke) return k.drag(s.stroke, { stepMs: 12, label: '沿著跑道描' })
}

/**
 * 一邊亂玩一邊上課，直到 stop（某一段開始、下課的貼紙出現）或逾時。
 * 示範中（波波在數、筆在描）就搶著點、搶著畫（grabDuringTeach），每一段第一次出現時量一次版面（audit）。
 */
async function play(k: Toddler, c: Checker, stop: (part: string | null) => Promise<boolean> | boolean, opts: { budget?: number; mess?: number; seen?: Set<string> } = {}) {
  const page = k.page
  const seen = opts.seen ?? new Set<string>()
  const end = Date.now() + (opts.budget ?? 5 * 60_000)
  let last = ''
  let still = Date.now()
  while (Date.now() < end) {
    const part = await partNow(page)
    if (await stop(part)) return true
    if (part && part !== last) {
      k.behavior = `數學課：${part}`
      k.act(`→ ${part}`)
      still = Date.now()
      last = part
    }
    if (part && !seen.has(part)) {
      seen.add(part)
      await c.screenOk(`數學課 ${part}`)
      if (part !== 'open' && part !== 'over') await audit(k, c, `數學課 ${part}`)
      await c.flush()
    }
    const sn = await snap(page)
    // 示範中搶著點、搶著畫（數數的手、寫數字的筆）
    if (sn.teaching === 'demo' && !seen.has(`grab:${part}`)) {
      seen.add(`grab:${part}`)
      await grabDuringTeach(k, c, LESSON)
      continue
    }
    if (k.r.chance(opts.mess ?? 0.35)) await toddlerStep(k, c, { drawing: part === 'write', fading: part === 'write' })
    else await solve(k)
    await k.wait(250 + k.r.int(400))
    // 同一段停太久：看看是不是卡住了（一直點都沒反應）
    if (Date.now() - still > 60_000) {
      if (!(await alive(k, c, `數學課 ${part}`))) return false
      still = Date.now()
    }
  }
  await c.once(`slow:${last}`, '卡死', `數學課停在「${last}」太久，上不完`, `超過 ${Math.round((opts.budget ?? 5 * 60_000) / 1000)} 秒`)
  return false
}

/** 從首頁進數學課（spam 就連點門） */
async function enter(k: Toddler, c: Checker, spam = false) {
  const page = k.page
  if (!(await toHome(k, c))) return false
  await settle(page)
  await k.wait(500)
  const door = (await doorAt(page, 'math'))!
  if (spam) await k.spam(door, 5 + k.r.int(4), '數學數字')
  else await k.tap(door, '數學數字')
  const live = await waitLive(page, (l) => l === 'lesson-math', 5000)
  if (live !== 'lesson-math') await c.once('enter', '困惑', `${spam ? '連點' : '點'}「數學數字」沒有進到數學課`, `停在 ${live}`)
  return live === 'lesson-math'
}

/** 等開場說完，回傳開始上的那一段 */
async function firstPart(page: Page, ms = 15_000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const p = await partNow(page)
    if (p && p !== 'open') return p
    await page.waitForTimeout(250)
  }
  return partNow(page)
}

/**
 * 描到一半再描（2026-11-01，track.ts 的 penDown）：沿著現在這一筆（虛線）描到一半，
 * restart＝被手掌打斷（touchcancel）、再從綠點從頭描；continue＝抬筆、從斷掉的地方接著描。
 * 回傳這一筆有沒有描完（換到下一筆、或這一次描完了）；還不能畫、找不到這一筆時回傳 null。
 */
async function halfThenAgain(k: Toddler, how: 'restart' | 'continue', sel: { board: string; done: string }) {
  const page = k.page
  const now = () =>
    page.evaluate((sel) => {
      const boards = [...document.querySelectorAll(sel.board)]
      const b = boards[boards.length - 1]
      const p = b?.querySelector<SVGPathElement>('path[stroke-dasharray="3 3"]')
      const done = document.querySelectorAll(sel.done).length
      if (!p) return { d: null as string | null, done, pts: [] as { x: number; y: number }[] }
      const m = p.getScreenCTM()!
      const len = p.getTotalLength()
      const n = Math.max(8, Math.round(len / 4))
      const pts = Array.from({ length: n + 1 }, (_, i) => {
        const q = p.getPointAtLength((len * i) / n)
        const s = new DOMPoint(q.x, q.y).matrixTransform(m)
        return { x: s.x, y: s.y }
      })
      return { d: p.getAttribute('d'), done, pts }
    }, sel)
  const a = await now()
  if (!a.d || a.pts.length < 4) return null
  const mid = Math.round(a.pts.length * 0.55)
  await k.drag(a.pts.slice(0, mid), { stepMs: 16, cancel: how === 'restart', label: how === 'restart' ? '描到一半被手掌打斷' : '描到一半抬筆' })
  await k.wait(700)
  await k.drag(how === 'restart' ? a.pts : a.pts.slice(mid - 1), { stepMs: 16, label: how === 'restart' ? '從綠點重描' : '從斷掉的地方接著描' })
  await k.wait(900)
  const b = await now()
  return b.d !== a.d || b.done > a.done
}

test.describe('數學課', () => {

  test('開場說完不點大箭頭（T-118）：亂點、連點、手掌壓、發呆 30 秒，不會自己開始、返回鍵點得到；點了才往下', async ({ page }, info) => {
    test.skip(!want())
    test.setTimeout(3 * 60_000)
    const { k, c } = await setup(page, info, '不點大箭頭', false, false)
    try {
      if (!(await enter(k, c))) return
      await ignoreNext(k, c, '開場說完', () =>
        page.evaluate(() => {
          const sc = [...document.querySelectorAll<HTMLElement>('.scene')].filter((e) => !e.inert).pop()
          return [...(sc?.querySelectorAll('[data-lesson-part]') ?? [])].pop()?.getAttribute('data-lesson-part') ?? null
        }),
      )
      await c.flush()
    } finally {
      finish(k, c, '不點大箭頭')
    }
  })

  // T-104（第一、四次盲測）：拿給波波按完打勾，同一個位置馬上冒出別的功能（下一段的教學卡「再聽一次」），他一直點、聽到重播，看不懂。
  // 按完打勾後在同一個位置連點：不能觸發別的功能（T-135 起比多少第一次是手的示範：示範要照常做完、不能被記成作答）；停一下點答案才算作答
  test('拿給波波：按完打勾連點同一個位置，不會觸發別的功能', async ({ page }, info) => {
    test.skip(!want())
    // T-174 A2 新骨架：拿給波波（做出來）之後接的是星星挑戰題、寫數字，不再是比多少的示範（比多少在做出來之前的玩一玩）。
    // 這個測試要改寫成「做出來之後連點不觸發星星題」，家長要求跑三歲測試時再改寫、跑過再拿掉 fixme
    test.fixme(true, 'T-174 A2：拿給波波之後不再接比多少，待改寫')
    test.setTimeout(3 * 60_000)
    const { k, c } = await setup(page, info, '打勾後連點')
    try {
      const day = await page.evaluate(() => {
        const d = new Date()
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      })
      // 同一天從「拿給波波」接著上，今天的數字 1（新的：比多少會先由手示範）
      await setMath(page, { next: 2, firm: false, day, n: 1, mode: 'new', part: 1, asked: 0, missed: 0 })
      if (!(await enter(k, c))) return
      const ready = await page
        .waitForFunction(() => !!document.querySelector('.ma-give') && !document.querySelector('.ma-give [data-accepting="false"]') && !document.querySelector('[data-demo="1"]'), null, { timeout: 60_000 })
        .then(() => true)
        .catch(() => false)
      if (!ready) return void (await c.once('no-give', '卡死', '沒有走到拿給波波（或一直不能拿）', `停在 ${await partNow(page)}`))
      await k.wait(500)
      const at = (sel: string) =>
        page.evaluate((sel) => {
          const r = document.querySelector(sel)?.getBoundingClientRect()
          return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null
        }, sel)
      k.behavior = '拿一個給波波、按打勾'
      await k.tap((await at('.ma-give-thing'))!, '拿一個')
      await k.wait(700)
      const ok = (await at('.ma-give-done'))!
      const before = (await attempts(page)).length
      await k.tap(ok, '打勾')
      // 按完打勾，在同一個位置一直點（三歲：按了好像就好了，再點點看）
      k.behavior = '打勾後連點同一個位置'
      // 一直連點到比多少手的示範做完、輪到他選（最多 22 秒）。輪到他選以後還在連點，點到的那一堆就是他選的（選擇題本來就這樣，T-108）
      const end = Date.now() + 22_000
      let seenDemo = false
      while (Date.now() < end) {
        await k.tap(ok, '同一個位置')
        await k.wait(300)
        const d = await page.evaluate(() => !!document.querySelector('[data-teach-demo]'))
        if (d) seenDemo = true
        else if (seenDemo) break
      }
      const st = await page.evaluate(() => ({ part: [...document.querySelectorAll('[data-lesson-part]')].pop()?.getAttribute('data-lesson-part') ?? null, demo: !!document.querySelector('[data-teach-demo]') }))
      const rows = (await attempts(page)).slice(before).filter((a) => a.game === 'm-compare')
      const taught = rows.some((a) => a.phase === 'teach')
      const answered = rows.filter((a) => a.phase !== 'teach').length
      const held = st.part === 'game' && taught && answered === 0
      c.outcome('連點不會觸發別的功能（比多少手的示範照常做完、沒有被記成作答）', held, `${st.part}，示範${taught ? '做完了' : st.demo ? '還在' : '沒有做'}，作答 ${answered} 筆`)
      if (!held) await c.once('carry-tap', '困惑', '按完打勾後連點同一個位置，比多少的示範被跳過或被記成作答', `停在 ${st.part}，示範${taught ? '做完了' : '沒做完'}，作答 ${answered} 筆`)
      // 停一下、點答案：照常作答（原本的功能還在）
      if (held) {
        k.behavior = '停一下再點答案'
        // 比多少要先聽完題目才收（T-172）：等選項外面的淡黃框亮了再點
        await page.waitForFunction(() => !!document.querySelector('.ma-quiz .ma-tile.cue'), null, { timeout: 15_000 }).catch(() => {})
        await k.wait(300)
        await k.tap((await at('.ma-quiz .ma-tile[data-answer]'))!, '點答案')
        let got = false
        for (let i = 0; i < 20 && !got; i++) {
          await k.wait(250)
          got = (await attempts(page)).slice(before).some((a) => a.game === 'm-compare' && a.phase !== 'teach')
        }
        c.outcome('停一下再點答案：記一筆作答', got, got ? '' : '點了沒有反應')
        if (!got) await c.once('compare-dead', '卡死', '比多少停一下再點答案沒有反應', '')
      }
    } finally {
      await c.flush().catch(() => {})
      finish(k, c, '打勾後連點')
    }
  })

  // 第一、四、五次盲測：拿給波波按完打勾，他說「不知道要幹嘛，好久喔」。按完打勾到下一個能動手的時候（比多少教學卡念完、等他點）
  // 舊版大約 16 秒，中間只能看、聽；他在這段時間點畫面，教學卡只有很小的跳一下，看不出「現在是聽的時候、等一下」。
  // 按完打勾後每 1.5 秒點一下畫面（不是連點）：要在 13 秒內就能動手（舊版 16.2 秒），而且每一下都有「等一下、先看」的回應（看這裡的圈圈）
  test('拿給波波：按完打勾很快就能動手，等的時候點畫面看得出要等一下', async ({ page }, info) => {
    test.skip(!want())
    // T-174 A2 新骨架：拿給波波（做出來）之後接的是星星挑戰題、寫數字，不再是比多少的示範（比多少在做出來之前的玩一玩）。
    // 這個測試要改寫成「做出來之後連點不觸發星星題」，家長要求跑三歲測試時再改寫、跑過再拿掉 fixme
    test.fixme(true, 'T-174 A2：拿給波波之後不再接比多少，待改寫')
    test.setTimeout(3 * 60_000)
    const { k, c } = await setup(page, info, '打勾後多久能動手')
    try {
      const day = await page.evaluate(() => {
        const d = new Date()
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      })
      // 同一天從「拿給波波」接著上，今天的數字 1（新的：比多少會先出教學卡），跟盲測一樣
      await setMath(page, { next: 2, firm: false, day, n: 1, mode: 'new', part: 1, asked: 0, missed: 0 })
      if (!(await enter(k, c))) return
      const ready = await page
        .waitForFunction(() => !!document.querySelector('.ma-give') && !document.querySelector('.ma-give [data-accepting="false"]') && !document.querySelector('[data-demo="1"]'), null, { timeout: 60_000 })
        .then(() => true)
        .catch(() => false)
      if (!ready) return void (await c.once('no-give', '卡死', '沒有走到拿給波波（或一直不能拿）', `停在 ${await partNow(page)}`))
      await k.wait(500)
      const at = (sel: string) =>
        page.evaluate((sel) => {
          const r = document.querySelector(sel)?.getBoundingClientRect()
          return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null
        }, sel)
      k.behavior = '拿一個給波波、按打勾'
      await k.tap((await at('.ma-give-thing'))!, '拿一個')
      await k.wait(700)
      const ok = (await at('.ma-give-done'))!
      const t0 = await page.evaluate(() => performance.now())
      await k.tap(ok, '打勾')
      // 能動手了：比多少出來、擋板收掉（手的示範中點「多」的那一堆就換他，T-135）
      // 等 1.5 秒（中間一能動手就記下那一刻，用頁面裡的時間）
      const canAct = () =>
        page
          .waitForFunction(
            () => {
              const part = [...document.querySelectorAll('[data-lesson-part]')].pop()?.getAttribute('data-lesson-part')
              const can = part === 'game' && !!document.querySelector('.ma-lesson [data-accepting="true"]')
              return can ? performance.now() : false
            },
            null,
            { timeout: 1500, polling: 50 },
          )
          .then((h) => h.jsonValue() as Promise<number>)
          .catch(() => null)
      k.behavior = '按完打勾，每 1.5 秒點一下畫面'
      let waited = -1
      let taps = 0
      let answered = 0
      const silent: string[] = []
      /** T-124：交出去以後勾勾變灰；等的時候點畫面，勾勾晃一下（還沒好） */
      let grey = false
      let shook = 0
      let tapsInGive = 0
      const end = Date.now() + 30_000
      while (Date.now() < end) {
        const now = await canAct()
        if (now) {
          waited = now - t0
          if (process.env.TODDLER_SHOTS && info.project.name === 'tab1280') {
            await k.wait(600)
            await page.screenshot({ path: `${process.env.TODDLER_SHOTS}/比多少能動手.png` })
          }
          break
        }
        // 點一下打勾原本的位置：要有「看這裡、等一下」的圈圈
        const before = await page.evaluate(() => performance.now())
        const inGive = await page.evaluate(() => !!document.querySelector('.ma-give-done.is-done:not(.is-gone)'))
        await k.tap(ok, '等的時候點一下')
        taps++
        if (inGive) {
          tapsInGive++
          const look = await page.evaluate(() => {
            const b = document.querySelector('.ma-give-done')
            return { grey: !!b?.classList.contains('is-used'), moving: (b?.getAnimations() ?? []).some((a) => a.playState === 'running') }
          })
          if (look.grey) grey = true
          if (look.moving) shook++
        }
        const ring = await page
          .waitForFunction((t) => [...document.querySelectorAll('.not-yet')].length > 0 && performance.now() - t < 900, before, { timeout: 600 })
          .then(() => true)
          .catch(() => false)
        if (ring) answered++
        if (!ring) silent.push(`${((before - t0) / 1000).toFixed(1)}s ${await page.evaluate(() => (document.querySelector('[data-teach-demo]') ? '比多少示範' : ([...document.querySelectorAll('[data-lesson-part]')].pop()?.getAttribute('data-lesson-part') ?? '?')))}`)
      }
      const heard = await page.evaluate((t) => window.__toddler.voices.filter((v) => v.t >= t && v.text).map((v) => `${((v.t - t) / 1000).toFixed(1)}s ${v.text}`), t0)
      const secs = waited < 0 ? -1 : Math.round(waited / 100) / 10
      c.outcome('按完打勾 13 秒內就能動手', secs > 0 && secs <= 13, `${secs < 0 ? '30 秒內都不能動手' : `${secs} 秒`}；聽到：${heard.join('、')}`)
      if (!(secs > 0 && secs <= 13)) await c.once('give-wait', '困惑', '拿給波波按完打勾，要等很久才能動手', `${secs} 秒；聽到：${heard.join('、')}`)
      c.outcome('等的時候點畫面，每一下都有「等一下」的圈圈', taps > 0 && answered === taps, `${answered}/${taps}${silent.length ? `；沒有回應：${silent.join('、')}` : ''}`)
      // 交出去以後、波波道謝的時候（盲測 f255333 數學 3/3：點了擋板看不到反應）：勾勾變灰、點了晃一下
      c.outcome('道謝的時候：勾勾變灰、點畫面勾勾晃一下（T-124）', tapsInGive === 0 || (grey && shook === tapsInGive), `點了 ${tapsInGive} 下，變灰：${grey ? '有' : '沒有'}，晃了 ${shook} 次`)
      if (tapsInGive > 0 && !(grey && shook === tapsInGive)) await c.once('give-nope', '困惑', '交給波波以後點畫面，勾勾沒有變灰或沒有晃（看不出還沒好）', `點了 ${tapsInGive} 下，變灰：${grey ? '有' : '沒有'}，晃了 ${shook} 次`)
      if (taps > 0 && answered < taps) await c.once('give-silent', '困惑', '按完打勾等的時候點畫面，看不出要等一下（沒有「看這裡」的圈圈）', `${answered}/${taps}；沒有回應：${silent.join('、')}`)
    } finally {
      await c.flush().catch(() => {})
      finish(k, c, '打勾後多久能動手')
    }
  })

  // T-106（第六次盲測第 7、8 步，報告標「要再確認」）：按完打勾（手多點一下），下一個動作是從恐龍拖到盤子，程式記到的卻是「再聽一次」。
  // 重現：按完打勾後 0.3～2 秒內點同一個位置、點附近、從恐龍拖到盤子 → 不能觸發「再聽一次」（下一段的教學卡要停在等他點），每一下都有「等一下」的回應。
  // 再照盲測的時間點（AI 小男生的大腦想了 11 秒：截圖在打勾後 2 秒，拖的時候已經是打勾後約 13 秒）拖一次，記下那時候手指落在什麼上面。
  test('拿給波波：按完打勾 0.3～2 秒內再點、再拖，不會跳過比多少的示範', async ({ page }, info) => {
    test.skip(!want())
    // T-174 A2 新骨架：拿給波波（做出來）之後接的是星星挑戰題、寫數字，不再是比多少的示範（比多少在做出來之前的玩一玩）。
    // 這個測試要改寫成「做出來之後連點不觸發星星題」，家長要求跑三歲測試時再改寫、跑過再拿掉 fixme
    test.fixme(true, 'T-174 A2：拿給波波之後不再接比多少，待改寫')
    test.setTimeout(3 * 60_000)
    const { k, c } = await setup(page, info, '打勾後馬上再點')
    try {
      const day = await page.evaluate(() => {
        const d = new Date()
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      })
      // 跟盲測一樣：同一天從「拿給波波」接著上，今天的數字 1（新的：比多少會先由手示範）
      await setMath(page, { next: 2, firm: false, day, n: 1, mode: 'new', part: 1, asked: 0, missed: 0 })
      if (!(await enter(k, c))) return
      const ready = await page
        .waitForFunction(() => !!document.querySelector('.ma-give') && !document.querySelector('.ma-give [data-accepting="false"]') && !document.querySelector('[data-demo="1"]'), null, { timeout: 60_000 })
        .then(() => true)
        .catch(() => false)
      if (!ready) return void (await c.once('no-give', '卡死', '沒有走到拿給波波（或一直不能拿）', `停在 ${await partNow(page)}`))
      await k.wait(500)
      const at = (sel: string) =>
        page.evaluate((sel) => {
          const r = document.querySelector(sel)?.getBoundingClientRect()
          return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null
        }, sel)
      /** 這一點現在是什麼（aria-label 或 class） */
      const what = (p: Pt) =>
        page.evaluate(({ x, y }) => {
          const e = document.elementFromPoint(x, y)?.closest('[aria-label],button,[class]')
          return e?.getAttribute('aria-label') ?? e?.getAttribute('class')?.split(' ')[0] ?? '?'
        }, p)
      k.behavior = '拿一個給波波、按打勾（手多點一下）'
      await k.tap((await at('.ma-give-thing'))!, '拿一個')
      await k.wait(700)
      const ok = (await at('.ma-give-done'))!
      // 盲測他想再拿的那一隻：盤子外面還沒拿的第二個
      const pile = await page.evaluate(() => {
        const r = [...document.querySelectorAll('.ma-give-thing')].filter((e) => !e.getAttribute('aria-label')?.startsWith('拿回'))[1]?.getBoundingClientRect()
        return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null
      })
      const plate = await page.evaluate(() => {
        const r = document.querySelector('.ma-give-plate')!.getBoundingClientRect()
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
      })
      const t0 = await page.evaluate(() => performance.now())
      await k.tap(ok, '打勾')
      await k.wait(60)
      await k.tap(ok, '手多點一下')
      // 0.3～2 秒內：點同一個位置、點附近、從恐龍拖到盤子
      k.behavior = '按完打勾 0.3～2 秒內再點、再拖'
      const plan: { ms: number; how: string; p: Pt; drag?: Pt[] }[] = [
        { ms: 300, how: '點同一個位置', p: ok },
        { ms: 650, how: '點附近（右下 30 px）', p: { x: ok.x + 30, y: ok.y + 30 } },
        { ms: 1000, how: '點同一個位置', p: ok },
        { ms: 1300, how: '點附近（上面 40 px）', p: { x: ok.x, y: ok.y - 40 } },
        // 拖一次要 1 秒多，放最後：2 秒內按下去
        { ms: 1700, how: '從恐龍拖到盤子', p: pile!, drag: [pile!, plate] },
      ]
      const early: string[] = []
      let answered = 0
      for (const s of plan) {
        const now = await page.evaluate(() => performance.now())
        if (now - t0 < s.ms) await k.wait(s.ms - (now - t0))
        const t = await page.evaluate(() => performance.now())
        const hit = await what(s.p)
        // 先開始看有沒有「等一下」的圈圈（拖的時候圈圈在按下去那一刻出來，拖完可能已經淡掉）
        await page.evaluate(() => document.querySelectorAll('.not-yet').forEach((e) => e.setAttribute('data-seen', '')))
        const watch = page
          .waitForFunction(() => !!document.querySelector('.not-yet:not([data-seen])'), null, { timeout: 2500, polling: 30 })
          .then(() => true)
          .catch(() => false)
        if (s.drag) await k.drag(s.drag, { stepMs: 8, label: s.how })
        else await k.tap(s.p, s.how)
        const ring = await watch
        if (ring) answered++
        early.push(`${((t - t0) / 1000).toFixed(1)}s ${s.how}→${hit}${ring ? '（等一下的圈圈）' : ''}`)
      }
      // 等比多少手的示範做完、輪到他選（T-135）：早先那幾下不能把示範跳過，也不能被記成作答
      const demoEnd = await page
        .waitForFunction(() => (!document.querySelector('[data-teach-demo]') && document.querySelector('.ma-quiz .ma-tile') ? performance.now() : false), null, { timeout: 30_000, polling: 50 })
        .then((h) => h.jsonValue() as Promise<number>)
        .catch(() => null)
      const voices = () => page.evaluate((t) => window.__toddler.voices.filter((v) => v.t >= t && v.text).map((v) => `${((v.t - t) / 1000).toFixed(1)}s ${v.text}`), t0)
      const rows = (await attempts(page)).filter((a) => a.game === 'm-compare')
      const shown = rows.some((a) => a.phase === 'teach')
      const picked = rows.filter((a) => a.phase !== 'teach').length
      const heard = await voices()
      const held = !!demoEnd && shown && picked === 0 && heard.some((v) => /This side has (more|fewer)/.test(v))
      c.outcome('0.3～2 秒內的點擊不會跳過比多少的示範（手點了多的那一堆、念了 This side has more）', held, `${early.join('、')}；示範做完是打勾後 ${demoEnd ? ((demoEnd - t0) / 1000).toFixed(1) : '?'} 秒；作答 ${picked} 筆；聽到：${heard.join('、')}`)
      if (!held) await c.once('give-early-skip', '困惑', '按完打勾 0.3～2 秒內的點擊，跳過了比多少的示範或被記成作答', early.join('、'))
      c.outcome('0.3～2 秒內每一下都有「等一下」的回應', answered === plan.length, `${answered}/${plan.length}`)
      if (answered < plan.length) await c.once('give-early-silent', '困惑', '按完打勾 0.3～2 秒內點畫面，看不出要等一下', `${answered}/${plan.length}：${early.join('、')}`)
    } finally {
      await c.flush().catch(() => {})
      finish(k, c, '打勾後馬上再點')
    }
  })

  // T-99（盲測三次都碰到）：下課畫面剛出來時，左上角的房子還看得到，點下去卻沒反應。
  // 同一天停在最後一段（T-147 以後是寫數字，舊格式的進度 part 3）：描完兩次就下課，很快就走到下課畫面。
  for (const sticker of [false, true]) {
    test(`下課畫面一出現就點左上角的房子 → 回首頁（${sticker ? '有' : '沒有'}貼紙）`, async ({ page }, info) => {
      test.skip(!want())
      test.setTimeout(4 * 60_000)
      const { k, c } = await setup(page, info, `下課點左上角-${sticker ? '貼紙' : '沒貼紙'}`, sticker)
      try {
        const day = await page.evaluate(() => {
          const d = new Date()
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
        })
        await setMath(page, { next: 2, firm: false, day, n: 1, mode: 'new', part: PARTS.indexOf('write'), asked: 0, missed: 0 })
        k.behavior = '進數學課'
        if (!(await enter(k, c))) return
        // 描完兩次（不亂點）：下課畫面一出來 play 就停
        await play(k, c, async () => lessonEnd(page), { mess: 0, budget: 3 * 60_000 })
        const end = await page.waitForSelector('.cheer-scrim', { timeout: 5_000 }).catch(() => null)
        c.outcome('走到下課畫面', !!end, end ? ((await stickerUp(page)) ? '挑貼紙' : '沒有貼紙的下課') : '沒有走到下課')
        if (!end) return void (await c.once('end', '卡死', '寫數字描完沒有下課', `停在 ${await partNow(page)}`))
        // 一出現就點左上角：返回鍵原本的位置（Shell 的 stage-top、英文課的 en-back 都在這裡）
        k.behavior = '下課畫面一出現就點左上角的房子'
        const corner = await page.evaluate(() => {
          const hits = document.elementsFromPoint(72, 64)
          const top = hits[0] as HTMLElement | undefined
          return { top: top?.closest('[data-back]') ? 'back' : (top?.className?.toString() ?? '') }
        })
        // C1（T-147）：沒有貼紙的下課畫面，右上角給大人一句在家可以做的事（看得到、沒被遮住）
        const tip = sticker
          ? null
          : await page.evaluate(() => {
              const e = document.querySelector('[data-home-tip]')
              if (!e) return { text: '', top: false }
              // 小字不接收點擊（elementsFromPoint 找不到它）：改看它在畫面裡、而且疊在下課遮罩（z-index 40）上面
              const b = e.getBoundingClientRect()
              const cs = getComputedStyle(e)
              const scrim = document.querySelector('.cheer-scrim')
              const inView = b.width > 20 && b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight
              const above = cs.position === 'fixed' && Number(cs.zIndex) > Number(scrim ? getComputedStyle(scrim).zIndex : 0) && e.parentElement === document.body
              return { text: e.textContent ?? '', top: inView && above && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.5 }
            })
        await k.tap({ x: 72, y: 64, nav: true }, '左上角的房子')
        if (tip) {
          c.outcome('下課給大人一句在家可以做的事（C1）', !!tip.text && tip.top, tip.text || '沒有')
          if (!tip.text || !tip.top) await c.once('home-tip', '困惑', '下課畫面沒有給大人的一句在家可以做的事，或被蓋住了', tip.text || '沒有')
        }
        const home = await waitLive(page, (l) => l === 'home', 4000)
        c.outcome('點左上角 → 首頁', home === 'home', `到 ${home}（最上面的是 ${corner.top}）`)
        if (home !== 'home') await c.once('end-corner', '無法返回', '下課畫面左上角的房子看得到卻點不動', `停在 ${home}，左上角最上面是 ${corner.top}`)
      } finally {
        await c.flush().catch(() => {})
        finish(k, c, `下課點左上角-${sticker ? '貼紙' : '沒貼紙'}`)
      }
    })
  }

  test('上完一堂：連點門、亂點、連點、示範時搶著點和畫', async ({ page }, info) => {
    test.skip(!want())
    test.setTimeout(12 * 60_000)
    // 這一堂指定有貼紙：要測挑貼紙時按返回（沒有貼紙的下課畫面在英文課測）
    const { k, c, n } = await setup(page, info, '上完一堂', true)
    try {
      k.behavior = '連點「數學數字」'
      if (!(await enter(k, c, true))) return
      await c.screenOk('進數學課')
      // 每一段出現過就記下來（T-108 之後開場、示範都可以搶，搶著點的時候數數可能整段就做完了，play() 看不到）
      await page.evaluate(() => {
        const w = window as unknown as { __parts?: string[] }
        w.__parts = []
        setInterval(() => {
          const p = [...document.querySelectorAll('[data-lesson-part]')].pop()?.getAttribute('data-lesson-part')
          if (p && !w.__parts!.includes(p)) w.__parts!.push(p)
        }, 100)
      })
      // 開場（今天的數字）一進來就搶著點
      k.behavior = '開場搶著點'
      await grabDuringTeach(k, c, LESSON)

      const seen = new Set<string>()
      const done = await play(k, c, async () => lessonEnd(page), { seen })
      for (const p of await page.evaluate(() => (window as unknown as { __parts?: string[] }).__parts ?? [])) seen.add(p)
      // T-174 A2：六段每天都有（星星挑戰題湊不出 4 選 1 的日子直接往下，但那一段照樣會經過）
      const want = PARTS_NOW
      const parts = want.filter((p) => seen.has(p))
      c.outcome(`${want.length} 段都走得到`, parts.length === want.length, `走過：${[...seen].filter((s) => !s.startsWith('grab:')).join(' → ')}`)
      const pick = done && (await stickerUp(page))
      c.outcome('上完有貼紙', pick, pick ? '貼紙出現' : done ? '出現的是沒有貼紙的下課畫面' : '沒有走到下課')
      if (done && parts.length < want.length) await c.once('skip-part', '困惑', '有一段沒上到就下課了', `走過：${parts.join('、')}`)

      // 貼紙出來時按 Android 返回：回首頁（貼紙留著下次挑）
      k.behavior = '貼紙時按 Android 返回'
      if (done) {
        await k.wait(1200)
        await page.evaluate(() => history.back())
        const live = await waitLive(page, (l) => l === 'home', 5000)
        c.outcome('貼紙時 Android 返回 → 首頁', live === 'home', `到 ${live}`)
        if (live !== 'home') await c.once('pick-back', '無法返回', '下課挑貼紙時按返回沒有回首頁', `停在 ${live}`)
      }

      // 進度：上完了；沒錯很多就明天教下一個
      const kv = await getMath(page)
      const again = (kv?.missed ?? 0) >= 3 && (kv?.missed ?? 0) * 2 >= (kv?.asked ?? 0)
      const nextOk = kv?.part === PARTS_NOW.length && kv.partId === 'done' && kv.pv === 3 && kv.n === n && kv.next === (again ? n : Math.min(11, n + 1))
      c.outcome('進度記下了', !done || nextOk, JSON.stringify(kv))
      if (done && !nextOk) await c.once('progress', '誤記作答', '上完一堂之後進度不對', `今天 ${n}，記成 ${JSON.stringify(kv)}`, false)

      // 作答紀錄：每一段都有、連點不重複記。
      // 拿給波波：新的數字那一天先示範（plan.ts 的 giveRounds，demo），手剛示範過同一個數量再交出去記成一起練（guided，T-111），
      // 所以只看「有沒有記」（quiz 或 guided），不只看 quiz（T-123：以前只看 quiz，新數字那天一定少 m-give，報告一直打 ❌）
      const rows = (await attempts(page)).filter((a) => a.phase === 'quiz' || a.phase === 'guided')
      const games = [...new Set(rows.map((a) => a.game))]
      const byPhase = (ph: string) => [...new Set(rows.filter((a) => a.phase === ph).map((a) => a.game))].join('、') || '無'
      const recOk = ['m-count', 'm-give', 'm-compare', 'd-glyph'].every((g) => games.includes(g))
      c.outcome('作答寫進紀錄', !done || recOk, `${rows.length} 筆；自己答：${byPhase('quiz')}；一起練：${byPhase('guided')}`)
      if (done && !recOk) await c.once('records', '誤記作答', '上完一堂，有一段沒有寫進作答紀錄', `有記的：${games.join('、')}`, false)
      const all = await records(page)
      // 開場玩著數數（T-147）：只記一筆教學（warm:<玩法>），不記作答；氣球（找數字）照舊記成 num:N
      const warms = all.filter((a) => a.game.startsWith('m-warm-'))
      const warmOk = warms.length === 1 && warms[0].phase === 'teach' && warms[0].skill.startsWith('warm:')
      c.outcome('開場只記一筆教學', !done || warmOk, warms.map((a) => `${a.phase} ${a.skill}`).join('、') || '沒有')
      if (done && !warmOk) await c.once('warm-record', '誤記作答', '開場玩著數數的紀錄不對（應該只有一筆 teach、warm:<玩法>）', JSON.stringify(warms.map((a) => [a.phase, a.skill])), false)
      const finds = all.filter((a) => a.game === 'm-find')
      const findOk = n < 3 ? finds.length === 0 : finds.length === 1 && finds[0].skill === `num:${n}` && finds[0].options.length === 3
      c.outcome('氣球記成找數字（換皮不換題）', !done || findOk, finds.map((a) => `${a.skill} ${a.options.join('/')}`).join('、') || '沒有')
      if (done && !findOk) await c.once('find-record', '誤記作答', '氣球沒有記成找數字 num:N、3 選 1', JSON.stringify(finds.map((a) => [a.skill, a.options])), false)
      await checkDoubleRecords(k, c)
      await c.flush()
    } finally {
      finish(k, c, '上完一堂')
    }
  })

  test('上到一半返回再進來、同一天再上是複習', async ({ page }, info) => {
    test.skip(!want())
    test.setTimeout(12 * 60_000)
    const { k, c, n } = await setup(page, info, '中途返回')
    try {
      // 數完、拿給波波上完就按返回鍵：回首頁；再進來從小遊戲接著上
      k.behavior = '數數上完按返回'
      if (!(await enter(k, c))) return
      const seen = new Set<string>()
      if (!(await play(k, c, (p) => p === 'game', { mess: 0.2, seen, budget: 3 * 60_000 }))) return
      await k.wait(800)
      const h = await homeButton(page)
      if (h) await pressBack(k, h)
      let live = await waitLive(page, (l) => l === 'home', 4000)
      c.outcome('上到一半按返回鍵 → 首頁', live === 'home', `到 ${live}`)
      if (live !== 'home') await c.once('mid-back', '無法返回', '數學課上到一半按返回鍵沒有回首頁', `停在 ${live}`)

      k.behavior = '再進來'
      if (!(await enter(k, c))) return
      let p = await firstPart(page)
      c.outcome('再進來接著上（小遊戲）', p === 'game', `從 ${p} 開始`)
      if (p !== 'game') await c.once('resume', '困惑', '上到一半離開，再進來沒有接著上', `應該從小遊戲開始，實際是 ${p}`)

      // 寫數字的示範中按 Android 返回：回首頁，再進來從寫數字開始
      k.behavior = '寫數字示範中按 Android 返回'
      if (!(await play(k, c, (p) => p === 'write', { mess: 0.2, seen, budget: 3 * 60_000 }))) return
      for (let i = 0; i < 20 && (await snap(page)).teaching !== 'demo'; i++) await k.wait(250)
      await page.evaluate(() => history.back())
      live = await waitLive(page, (l) => l === 'home', 4000)
      c.outcome('寫數字示範中 Android 返回 → 首頁', live === 'home', `到 ${live}`)
      if (live !== 'home') await c.once('demo-back', '無法返回', '寫數字示範中按 Android 返回沒有回首頁', `停在 ${live}`)
      await k.wait(1500)
      await c.flush()

      k.behavior = '再進來上完'
      if (!(await enter(k, c, true))) return
      p = await firstPart(page)
      c.outcome('再進來接著上（寫數字）', p === 'write', `從 ${p} 開始`)
      if (p !== 'write') await c.once('resume2', '困惑', '寫數字到一半離開，再進來沒有接著上', `應該從寫數字開始，實際是 ${p}`)
      const done = await play(k, c, async () => lessonEnd(page), { mess: 0.2, seen, budget: 4 * 60_000 })
      if (done) {
        await k.wait(1000)
        await page.evaluate(() => history.back())
        await waitLive(page, (l) => l === 'home', 5000)
      }

      // 同一天再進來：複習同一個數字（不教新的）
      k.behavior = '同一天再上一次'
      if (!(await enter(k, c))) return
      p = await firstPart(page)
      const kv = await getMath(page)
      const ok = p === 'warm' && kv?.mode === 'review' && kv.n === n
      c.outcome('同一天再進來是複習', !done || ok, `從 ${p} 開始，${JSON.stringify(kv)}`)
      if (done && !ok) await c.once('review', '困惑', '同一天再上數學課沒有變成複習', `從 ${p} 開始，進度 ${JSON.stringify(kv)}`)
      // 複習也亂玩一下，再連點返回鍵 6 下：只回首頁
      await play(k, c, (p) => p === 'count', { mess: 0.5, seen, budget: 2 * 60_000 })
      k.behavior = '複習中連點返回鍵'
      const h2 = await homeButton(page)
      if (h2) await k.spam(h2, 6, h2.label)
      await k.wait(2000)
      await settle(page)
      live = (await snap(page)).live
      c.outcome('連點返回鍵 6 下 → 首頁', live === 'home', `到 ${live}`)
      if (live !== 'home') await c.once('spam-back', '無法返回', '數學課連點返回鍵沒有停在首頁', `到 ${live}`)
      await checkDoubleRecords(k, c)
      await c.flush()
    } finally {
      finish(k, c, '中途返回')
    }
  })

  // T-147：開場玩著數數（動作數數、手指數數、找找看，src/lessons/math/Warm.tsx）。三種各測一次：
  // 波波說題目時搶著點（算第一下、停掉題目）、連點、多指一起壓（兩下之間至少隔一下，只算一下）、點不是要找的、點已經數過的（找找看不算）、
  // 數到一半返回回首頁、再進來從開場重來；發呆 7 秒手出來指；數到今天的數字就停（多點不會超過），說總數、停著等大箭頭，只記一筆教學 warm:<玩法>
  for (const warm of ['hop', 'fingers', 'find'] as const) {
    const title = { hop: '動作數數（青蛙）', fingers: '手指數數', find: '找找看' }[warm]
    test(`開場${title}（T-147）：搶著點、連點、多指、點錯、發呆、數到一半返回，數到今天的數字就停、只記一筆教學`, async ({ page }, info) => {
      test.skip(!want())
      test.setTimeout(5 * 60_000)
      const { k, c, n: seedN } = await setup(page, info, `開場-${warm}`, false, false, 'give', warm)
      // 找找看要數的 ≤ 5：今天的數字 2～5；其他 2～7（6、7 測兩排荷葉、兩隻手）
      const n = warm === 'find' ? 2 + (seedN % 4) : 2 + (seedN % 6)
      await setMath(page, { next: n, firm: true })
      const st = () =>
        page.evaluate(() => {
          const w = document.querySelector('.ma-lesson [data-warm]')
          const box = (e: Element | null | undefined) => {
            if (!e) return null
            const b = e.getBoundingClientRect()
            return b.width > 4 ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null
          }
          return {
            kind: w?.getAttribute('data-warm') ?? null,
            count: Number(w?.getAttribute('data-warm-count') ?? -1),
            goal: Number(w?.getAttribute('data-warm-goal') ?? -1),
            done: w?.hasAttribute('data-warm-done') ?? false,
            hand: !!w?.querySelector('.demo-hand'),
            main: box(w?.querySelector('.ma-frog, .ma-hands') ?? null),
            next: box(w?.querySelector('.ma-spot[data-target]:not(.on)') ?? null),
            seen: box(w?.querySelector('.ma-spot[data-target].on') ?? null),
            other: box(w?.querySelector('.ma-spot:not([data-target])') ?? null),
          }
        })
      /** 開場說完：點大箭頭進玩著數數（這個測試自己點，autoNext 關掉） */
      const toWarm = async () => {
        for (let i = 0; i < 40; i++) {
          if ((await partNow(page)) === 'warm') return true
          const arrow = await nextArrow(page)
          if (arrow) await k.tap(arrow, '下一步')
          await k.wait(500)
        }
        return (await partNow(page)) === 'warm'
      }
      /** 數一下要點的地方：找找看是下一個還沒找到的，其他是青蛙、大手 */
      const spot = async () => {
        const s = await st()
        return s.kind === 'find' ? s.next : s.main
      }
      try {
        if (!(await enter(k, c))) return
        let ok = await toWarm()
        c.outcome('開場說完點大箭頭 → 玩著數數', ok, `${await partNow(page)}`)
        if (!ok) return void (await c.once('to-warm', '卡死', '開場之後沒有進到玩著數數', `${await partNow(page)}`))
        let s = await st()
        c.outcome(`今天是${title}`, s.kind === warm, `${s.kind}`)
        await audit(k, c, `數學課 開場${title}`)
        const before = (await records(page)).length

        // 波波說題目的時候搶著點：算第一下（題目停掉）
        k.behavior = '說題目時搶著點'
        await k.wait(600)
        const p1 = await spot()
        if (p1) await k.tap(p1, '搶著點')
        await k.wait(300)
        s = await st()
        c.outcome('說題目時點了算第一下', s.count === 1, `數到 ${s.count}`)
        if (s.count !== 1) await c.once('warm-grab', '困惑', '波波說題目時點了沒有算', `數到 ${s.count}`)

        // 連點、多指一起壓：只算一下（節奏慢而穩）
        k.behavior = '連點、多指'
        await k.wait(800)
        const p2 = await spot()
        if (p2) {
          const before2 = (await st()).count
          const ts = Date.now()
          await k.spam(p2, 5, '連點')
          const ms = Date.now() - ts
          await k.wait(150)
          const after = (await st()).count
          // 兩下之間至少隔 0.65 秒（warmup.ts 的 COUNT_GAP_MS）：連點 5 下花了多久，最多就只能算幾下
          const cap = 1 + Math.floor(ms / 650)
          c.outcome(`連點 5 下（${ms}ms）最多算 ${cap} 下`, after - before2 <= cap, `${before2} → ${after}`)
          if (after - before2 > cap) await c.once('warm-spam', '困惑', '連點一下子數了好幾下', `${before2} → ${after}（連點 ${ms}ms）`)
        }
        // 找找看：點已經數過的、點不是要找的，都不算
        if (warm === 'find') {
          await k.wait(800)
          s = await st()
          const c0 = s.count
          if (s.seen) await k.tap(s.seen, '點已經數過的')
          await k.wait(800)
          if (s.other) await k.tap(s.other, '點不是要找的')
          await k.wait(300)
          const c1 = (await st()).count
          c.outcome('點過的、不是要找的不算', c1 === c0, `${c0} → ${c1}`)
          if (c1 !== c0) await c.once('find-recount', '誤記作答', '找找看點過的或不是要找的被算進去了', `${c0} → ${c1}`)
        }

        // 數到一半按返回：回首頁；再進來從開場重來（還沒數完不算上過）
        s = await st()
        if (s.count < s.goal) {
          k.behavior = '數到一半按返回'
          const h = await homeButton(page)
          if (h) await pressBack(k, h)
          const live = await waitLive(page, (l) => l === 'home', 4000)
          c.outcome('數到一半按返回 → 首頁', live === 'home', `到 ${live}`)
          if (live !== 'home') return void (await c.once('warm-back', '無法返回', '開場數到一半按返回沒有回首頁', `停在 ${live}`))
          await k.wait(1200)
          if (!(await enter(k, c))) return
          ok = await toWarm()
          s = await st()
          c.outcome('再進來從開場重來', ok && s.count === 0, `${await partNow(page)} 數到 ${s.count}`)
          if (!ok) return void (await c.once('warm-resume', '困惑', '開場數到一半離開，再進來沒有從開場開始', `${await partNow(page)}`))
        }

        // 發呆：7 秒後手出來指（今天的數字小、已經數完了就不用）
        k.behavior = '發呆'
        await page.waitForFunction(() => !!document.querySelector('[data-warm] .demo-hand'), null, { timeout: 4000 }).catch(() => {})
        if ((await st()).count === 0) {
          const p3 = await spot()
          if (p3) await k.tap(p3, '數一下')
          await k.wait(800)
        }
        if (!(await st()).done) {
          const handBack = await page.waitForFunction(() => !!document.querySelector('[data-warm] .demo-hand'), null, { timeout: 11_000 }).then(() => true).catch(() => false)
          c.outcome('發呆一下手出來指', handBack, '')
          if (!handBack) await c.once('warm-idle', '困惑', '開場發呆很久沒有提示要點哪裡', '')
        }

        // 一下一下數到今天的數字，再多點幾下：不會超過
        k.behavior = '數到今天的數字'
        for (let i = 0; i < 16; i++) {
          s = await st()
          if (s.done) break
          const p = await spot()
          if (p) await k.tap(p, '數一下')
          await k.wait(800)
        }
        s = await st()
        c.outcome(`數到 ${s.goal} 就停`, s.done && s.count === s.goal, `數到 ${s.count}／${s.goal}`)
        if (!s.done) return void (await c.once('warm-done', '卡死', '開場數不完', `數到 ${s.count}／${s.goal}`))
        if (warm !== 'find') c.outcome('數到今天的數字', s.goal === n, `${s.goal}`)
        const main = s.main ?? s.seen
        if (main) await k.spam(main, 4, '數完了還一直點')
        await k.wait(600)
        const over = (await st()).count
        c.outcome('數完了多點不會再數', over === s.goal, `${over}`)
        if (over !== s.goal) await c.once('warm-over', '誤記作答', '數完了多點還在數', `${over}／${s.goal}`)

        // 說完總數：停著等大箭頭，只記一筆教學
        const arrow = await page.waitForFunction(() => !!document.querySelector('[data-next-step]'), null, { timeout: 15_000 }).then(() => true).catch(() => false)
        const p = await partNow(page)
        c.outcome('說完總數停著等大箭頭', arrow && p === 'warm', `${p}`)
        if (!arrow) await c.once('warm-arrow', '卡死', '開場數完沒有出大箭頭', `${p}`)
        const said = await page.evaluate(() => window.__toddler.voices.slice(-6).map((v) => v.text ?? ''))
        const totalOk = said.some((v) => /(jumps?|fingers?|ducks?|ladybugs?|butterfl(y|ies)|chicks?|snails?)!$/i.test(v))
        c.outcome('數完說總數', totalOk, said.join('、'))
        if (!totalOk) await c.once('warm-total', '困惑', '開場數完沒有說總數', said.join('、'))
        const recs = (await records(page)).slice(before)
        const recOk = recs.length === 1 && recs[0].phase === 'teach' && recs[0].skill === `warm:${warm}`
        c.outcome(`只記一筆教學 warm:${warm}`, recOk, JSON.stringify(recs.map((a) => [a.game, a.phase, a.skill])))
        if (!recOk) await c.once('warm-rec', '誤記作答', '開場記了作答，或沒記教學', JSON.stringify(recs.map((a) => [a.game, a.phase, a.skill])), false)
        let counting = false
        for (let i = 0; i < 4 && !counting; i++) {
          await k.wait(900)
          const go = await nextArrow(page)
          if (go) await k.tap(go, '下一步')
          counting = await page
            .waitForFunction(() => [...document.querySelectorAll('[data-lesson-part]')].pop()?.getAttribute('data-lesson-part') === 'count', null, { timeout: 3000 })
            .then(() => true)
            .catch(() => false)
        }
        c.outcome('點大箭頭 → 數數', counting, `${await partNow(page)}`)
        if (!counting) await c.once('warm-next', '卡死', '開場數完點大箭頭沒有到數數', `${await partNow(page)}`)
        await c.flush()
      } finally {
        finish(k, c, `開場-${warm}`)
      }
    })
  }

  test('波波數到一半按返回：回到首頁就不再數（T-92）', async ({ page }, info) => {
    test.skip(!want())
    test.setTimeout(4 * 60_000)
    const { k, c, n: seedN } = await setup(page, info, '數到一半返回')
    // 今天的新數字（3～6）：數數第一回合波波先示範，手指一個一個點、邊點邊數
    const n = 3 + (seedN % 4)
    // T-147 開場先玩著數數：直接從數數開始（舊格式的進度，part 0 是數數）
    const day = await today(page)
    await setMath(page, { next: n, firm: true, day, n, mode: 'new', max: n, part: 0, asked: 0, missed: 0 })
    // 字幕會留著上一句（「One! Two!」），所以看結尾：波波數的數字（大寫開頭）、或「There are four!」
    const NUM = /\b(One|Two|Three|Four|Five|Six|Seven|Eight|Nine|Ten)!$|There (are|is)/
    try {
      if (!(await enter(k, c))) return
      // 舊畫面淡出要一下子才卸載：剛數完一個數字、下一個還沒開始（波波的手指移到下一個）時按 Android 返回最容易出事
      for (let round = 0; round < 2; round++) {
        k.behavior = `示範數數中按 Android 返回（第 ${round + 1} 次）`
        const back = await page.evaluate(
          (src) =>
            new Promise<number | null>((res) => {
              const re = new RegExp(src)
              const end = performance.now() + 30_000
              const tick = () => {
                const now = performance.now()
                const vs = window.__toddler.voices
                const last = vs[vs.length - 1]
                const over = last ? (last.stopped ?? last.end) : Infinity
                if (last?.text && re.test(last.text) && !/There (are|is)/.test(last.text) && over <= now && now - over < 80) {
                  history.back()
                  return res(performance.now())
                }
                if (now > end) return res(null)
                setTimeout(tick, 15)
              }
              tick()
            }),
          NUM.source,
        )
        const heard = back == null ? await page.evaluate(() => window.__toddler.voices.slice(-12).map((v) => v.text ?? '（沒有字幕）').join('、')) : ''
        c.outcome('等到波波數數', back != null, back == null ? `30 秒內沒聽到數字：${heard}` : '')
        if (back == null) break
        const live = await waitLive(page, (l) => l === 'home', 4000)
        c.outcome('數數中 Android 返回 → 首頁', live === 'home', `到 ${live}`)
        if (live !== 'home') await c.once('count-back', '無法返回', '波波數數時按 Android 返回沒有回首頁', `停在 ${live}`)
        await k.wait(2500)
        const late = await page.evaluate(
          ({ t, src }) => window.__toddler.voices.filter((v) => v.t > t + 30 && v.text && new RegExp(src).test(v.text)).map((v) => `${Math.round(v.t - t)}ms ${v.text}`),
          { t: back, src: NUM.source },
        )
        c.outcome('返回後波波不再數', !late.length, late.join('、'))
        if (late.length) await c.once('count-after-back', '困惑', '波波數數時按返回，回到首頁還在數', late.join('、'))
        await c.flush()
        // 再進來一次（同一天、同一個數字），再試一次
        if (round === 0 && !(await enter(k, c))) return
      }
    } finally {
      finish(k, c, '數到一半返回')
    }
  })

  // T-106（第六次盲測描小 s 快描完還說「不知道對不對」）：寫數字跟英文描字一樣——
  // 描到四成放手：剩下的那一段有會動的引導、終點有星星；接著描到 66%（盲測小 s 放手的地方）放手：帶著描完
  test('寫數字：描到一半看得到還剩哪一段，描過六成多放手就帶著描完', async ({ page }, info) => {
    test.skip(!want())
    test.setTimeout(3 * 60_000)
    const { k, c } = await setup(page, info, '描數字快完')
    try {
      const day = await page.evaluate(() => {
        const d = new Date()
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      })
      // 今天的數字 2（一筆、起點終點不在同一個地方），同一天從寫數字接著上
      await setMath(page, { next: 2, firm: true, day, n: 2, mode: 'review', part: PARTS.indexOf('write'), asked: 0, missed: 0 })
      if (!(await enter(k, c))) return
      const p = await firstPart(page)
      if (p !== 'write') return void (await c.once('to-write', '困惑', '沒有從寫數字開始', `從 ${p} 開始`))
      const ready = await page
        .waitForFunction(() => !![...document.querySelectorAll('.ma-paper canvas[data-accepting="true"]')].length, null, { timeout: 30_000 })
        .then(() => true)
        .catch(() => false)
      if (!ready) return void (await c.once('write-ready', '卡死', '寫數字一直不能畫', ''))
      await k.wait(400)
      const along = (from: number, to: number, n = 12) =>
        page.evaluate(
          ({ from, to, n }) => {
            const p = [...document.querySelectorAll('.ma-paper')].pop()!.querySelector<SVGPathElement>('path[stroke-dasharray="3 3"]')!
            const m = p.getScreenCTM()!
            const len = p.getTotalLength()
            return Array.from({ length: n + 1 }, (_, i) => {
              const q = p.getPointAtLength(len * (from + ((to - from) * i) / n))
              return new DOMPoint(q.x, q.y).matrixTransform(m)
            }).map((s) => ({ x: s.x, y: s.y }))
          },
          { from, to, n },
        )
      k.behavior = '寫 2 描到四成放手'
      await k.drag(await along(0, 0.4), { stepMs: 16, label: '描 2 到四成' })
      await k.wait(900)
      const guide = await page.evaluate(() => {
        const b = [...document.querySelectorAll('.ma-paper')].pop()
        const box = (e: Element | null | undefined) => {
          const r = e?.getBoundingClientRect()
          return !!r && r.width > 2 && r.height > 2
        }
        return { rest: box(b?.querySelector('[data-trace-rest]')), goal: box(b?.querySelector('[data-trace-goal]')) }
      })
      if (process.env.TODDLER_SHOTS && info.project.name === 'tab1280') await page.screenshot({ path: `${process.env.TODDLER_SHOTS}/寫數字描到四成放手.png` })
      c.outcome('描到四成放手：看得到剩下的那一段（會動的引導）和終點', guide.rest && guide.goal, `引導${guide.rest ? '有' : '沒有'}、終點記號${guide.goal ? '有' : '沒有'}`)
      if (!(guide.rest && guide.goal)) await c.once('write-rest', '困惑', '寫數字描到一半放手，剩下的那一段看不出還要描哪裡、描到哪裡算好', `引導${guide.rest ? '有' : '沒有'}、終點記號${guide.goal ? '有' : '沒有'}`)
      k.behavior = '從斷掉的地方接著描到 66% 放手'
      await k.drag(await along(0.38, 0.66, 8), { stepMs: 16, label: '接著描到 66%' })
      const ok = await page
        .waitForFunction(() => !!document.querySelector('.ma-paper [data-trace-finished]'), null, { timeout: 2500 })
        .then(() => true)
        .catch(() => false)
      c.outcome('描過六成多放手：帶著描完', ok, ok ? '' : '還在等他描剩下的')
      if (!ok) await c.once('write-almost', '困惑', '寫數字描過六成多放手，沒有帶著描完，還要他自己描剩下的', '')
    } finally {
      await c.flush().catch(() => {})
      finish(k, c, '描數字快完')
    }
  })

  test('寫數字：描到一半抬筆，再從綠點重描', async ({ page }, info) => {
    test.skip(!want())
    test.setTimeout(6 * 60_000)
    const { k, c, n } = await setup(page, info, '描到一半')
    try {
      // 今天的數字已經上到寫數字（中途離開過）：一進來就從寫數字開始。用複習（描兩次）才有第二次可以再描
      const day = await page.evaluate(() => {
        const d = new Date()
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      })
      await setMath(page, { next: n, firm: true, day, n, mode: 'review', part: PARTS.indexOf('write'), asked: 0, missed: 0 })
      if (!(await enter(k, c))) return
      const p = await firstPart(page)
      if (p !== 'write') return void (await c.once('to-write', '困惑', '沒有從寫數字開始', `從 ${p} 開始`))
      const ready = async () => {
        for (let i = 0; i < 80; i++) {
          if (await page.evaluate(() => !![...document.querySelectorAll('.ma-paper canvas[data-accepting="true"]')].length)) return true
          await k.wait(250)
        }
        return false
      }
      for (const how of ['restart', 'continue', 'restart'] as const) {
        // 兩次都描完、換到小複習了：不是卡住
        if ((await partNow(page)) !== 'write') break
        k.behavior = how === 'restart' ? '描到一半被打斷，從綠點重描' : '描到一半抬筆，接著描'
        if (!(await ready())) {
          await c.once('write-ready', '卡死', '寫數字一直不能畫', '')
          break
        }
        await k.wait(300)
        const ok = await halfThenAgain(k, how, { board: '.ma-paper', done: '.ma-reps i.on' })
        if (ok === null) continue
        c.outcome(k.behavior, ok, `今天的數字 ${n}`)
        if (!ok) await c.once(`half:${how}`, '卡死', `寫數字${how === 'restart' ? '描到一半被打斷，從綠點重描' : '描到一半抬筆再接著描'}，這一筆描不完`, `今天的數字 ${n}`)
        await c.flush()
      }
    } finally {
      finish(k, c, '描到一半')
    }
  })
  // ── T-135（盲測 becf39a 數學 2、9792b5d 數學 2：比多少「一直點都不知道要幹嘛」離開）────────────────
  // 比多少第一次：手先點「多」的那一堆給他看（不靠英文）；示範中點空白、點另一堆不會跳過示範；點「多」的那一堆就換他；
  // 輪到他選 10 秒沒點：手再指一次答案、再念一次題目，那一下算一起練
  /** 同一天從比多少接著上（今天的數字 1，比多少第一次：先由手示範）；回傳示範有沒有出來 */
  async function toCompareDemo(page: Page, k: Toddler, c: Checker) {
    const day = await page.evaluate(() => {
      const d = new Date()
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    })
    await setMath(page, { next: 2, firm: false, day, n: 1, mode: 'new', part: PARTS.indexOf('compare'), asked: 0, missed: 0 })
    if (!(await enter(k, c))) return false
    const ok = await page
      .waitForFunction(() => !!document.querySelector('[data-teach-demo]'), null, { timeout: 30_000 })
      .then(() => true)
      .catch(() => false)
    if (!ok) await c.once('no-demo', '困惑', '比多少第一次沒有手的示範', `停在 ${await partNow(page)}`)
    return ok
  }
  const box = (page: Page, sel: string) =>
    page.evaluate((sel) => {
      const r = [...document.querySelectorAll(sel)].pop()?.getBoundingClientRect()
      return r && r.width > 2 ? { x: r.left + r.width / 2, y: r.top + r.height / 2, l: r.left, t: r.top, r: r.right, b: r.bottom } : null
    }, sel)

  test('比多少第一次（T-135）：手先點多的那一堆；示範中亂點不會跳過；10 秒沒點手再指一次', async ({ page }, info) => {
    test.skip(!want())
    test.setTimeout(3 * 60_000)
    const { k, c } = await setup(page, info, '比多少示範')
    try {
      if (!(await toCompareDemo(page, k, c))) return
      const t0 = await page.evaluate(() => performance.now())
      // 兩堆出來（念題目）以後：點空白、點另一堆（少的那一堆）——都只有「看這裡」的圈圈，示範照常做
      await page.waitForFunction(() => [...document.querySelectorAll('.ma-teach .ma-tile')].some((e) => getComputedStyle(e).opacity === '1'), null, { timeout: 10_000 }).catch(() => {})
      k.behavior = '示範中點空白、點另一堆'
      const other = await box(page, '.ma-teach .ma-tile:not([data-answer])')
      const ring = () =>
        page
          .waitForFunction(() => !!document.querySelector('.not-yet'), null, { timeout: 900, polling: 30 })
          .then(() => true)
          .catch(() => false)
      let rings = 0
      // 示範畫面裡、兩堆上面的空白（離兩堆都超過 NEAR_PX）
      const blank = await page.evaluate(() => {
        const t = [...document.querySelectorAll('.ma-teach .ma-tile')].map((e) => e.getBoundingClientRect())
        const top = Math.min(...t.map((r) => r.top))
        return { x: (t[0].right + t[1].left) / 2, y: top - 50 }
      })
      await k.tap(blank, '示範中點空白')
      if (await ring()) rings++
      await k.wait(400)
      if (other) {
        await k.tap({ x: other.x, y: other.y }, '示範中點另一堆')
        if (await ring()) rings++
      }
      const still = await page.evaluate(() => !!document.querySelector('[data-teach-demo]'))
      c.outcome('示範中點空白、點另一堆：示範照常做、有「看這裡」的圈圈', still && rings === 2, `示範${still ? '還在' : '被跳過了'}，圈圈 ${rings}/2`)
      if (!still) await c.once('demo-skipped', '困惑', '比多少的示範被亂點跳過了（他沒看到手點多的那一堆）', '')
      // 手移到「多」的那一堆、點下去：那一堆亮綠框（不用聽懂英文）
      let onPile = false
      const lit = await page
        .waitForFunction(() => !!document.querySelector('.ma-teach .ma-tile[data-answer].correct'), null, { timeout: 12_000, polling: 50 })
        .then(() => true)
        .catch(() => false)
      const hand = await box(page, '.ma-teach .demo-hand')
      const pile = await box(page, '.ma-teach .ma-tile[data-answer]')
      if (hand && pile) onPile = hand.x >= pile.l && hand.x <= pile.r && hand.y >= pile.t - 40 && hand.y <= pile.b + 40
      if (process.env.TODDLER_SHOTS && info.project.name === 'tab1280') await page.screenshot({ path: `${process.env.TODDLER_SHOTS}/比多少示範-手點多的那一堆.png` })
      c.outcome('手點了多的那一堆、那一堆亮起來', lit && onPile, `亮${lit ? '了' : '沒有'}，手${onPile ? '在那一堆上' : hand ? '不在那一堆上' : '不見了'}`)
      if (!(lit && onPile)) await c.once('demo-hand', '困惑', '比多少的示範看不出手點的是哪一堆', '')
      // 示範做完換題目：記一筆教學、還沒有作答
      const quiz = await page
        .waitForFunction(() => !document.querySelector('[data-teach-demo]') && !!document.querySelector('.ma-quiz .ma-tile.cue'), null, { timeout: 15_000, polling: 50 })
        .then(() => true)
        .catch(() => false)
      const tq = await page.evaluate(() => performance.now())
      const rows = (await attempts(page)).filter((a) => a.game === 'm-compare')
      c.outcome('示範做完換他選：記一筆教學、沒有作答', quiz && rows.some((a) => a.phase === 'teach') && !rows.some((a) => a.phase !== 'teach'), `${quiz ? '換題目了' : '沒有換題目'}；紀錄：${rows.map((a) => a.phase).join('、') || '沒有'}；示範 ${((tq - t0) / 1000).toFixed(1)} 秒`)
      if (!quiz) return void (await c.once('demo-stuck', '卡死', '比多少示範做完沒有換題目', ''))
      // 發呆：10 秒沒點，手再指一次答案（答案亮起來）、再念一次題目
      k.behavior = '輪到他選，發呆'
      const nudged = await page
        .waitForFunction(() => (document.querySelector('.ma-quiz .ma-tile.hint') && document.querySelector('.ma-quiz .demo-hand') ? performance.now() : false), null, { timeout: 16_000, polling: 100 })
        .then((h) => h.jsonValue() as Promise<number>)
        .catch(() => null)
      const secs = nudged ? (nudged - tq) / 1000 : -1
      c.outcome('輪到他選 10 秒沒點：手再指一次答案', secs >= 8 && secs <= 13, secs < 0 ? '16 秒內手都沒有出來' : `${secs.toFixed(1)} 秒`)
      if (!(secs >= 8 && secs <= 13)) await c.once('compare-nudge', '困惑', '比多少發呆時，手沒有在 10 秒左右再指一次答案', `${secs.toFixed(1)} 秒`)
      // 照著手點答案：算一起練（不是自己答的）
      await k.tap((await box(page, '.ma-quiz .ma-tile[data-answer]'))!, '照著手點答案')
      let row: { phase: string } | undefined
      for (let i = 0; i < 20 && !row; i++) {
        await k.wait(250)
        row = (await attempts(page)).find((a) => a.game === 'm-compare' && a.phase !== 'teach')
      }
      c.outcome('照著手點答案：記成一起練', row?.phase === 'guided', row ? row.phase : '沒有記')
      if (row?.phase !== 'guided') await c.once('compare-led', '誤記作答', '比多少照著發呆手點的答案沒有記成一起練', row?.phase ?? '沒有記')
    } finally {
      await c.flush().catch(() => {})
      finish(k, c, '比多少示範')
    }
  })

  test('比多少第一次（T-135）：示範中點多的那一堆，直接換他', async ({ page }, info) => {
    test.skip(!want())
    test.setTimeout(3 * 60_000)
    const { k, c } = await setup(page, info, '比多少示範搶點')
    try {
      if (!(await toCompareDemo(page, k, c))) return
      // 兩堆出來就點「多」的那一堆（看手學會了）
      await page.waitForFunction(() => [...document.querySelectorAll('.ma-teach .ma-tile[data-answer]')].some((e) => getComputedStyle(e).opacity === '1'), null, { timeout: 10_000 }).catch(() => {})
      k.behavior = '示範中點多的那一堆'
      const t1 = await page.evaluate(() => performance.now())
      await k.tap((await box(page, '.ma-teach .ma-tile[data-answer]'))!, '示範中點多的那一堆')
      const quiz = await page
        .waitForFunction(() => (!document.querySelector('[data-teach-demo]') && document.querySelector('.ma-quiz .ma-tile') ? performance.now() : false), null, { timeout: 4000, polling: 50 })
        .then((h) => h.jsonValue() as Promise<number>)
        .catch(() => null)
      const rows = (await attempts(page)).filter((a) => a.game === 'm-compare')
      c.outcome('示範中點多的那一堆：直接換他（不等示範念完、不記成作答）', !!quiz && rows.some((a) => a.phase === 'teach') && !rows.some((a) => a.phase !== 'teach'), quiz ? `${((quiz - t1) / 1000).toFixed(1)} 秒換題目` : '4 秒內沒有換題目')
      if (!quiz) await c.once('demo-grab', '困惑', '比多少示範中點了多的那一堆，還要等示範念完', '')
      // 題目照常可以答
      if (quiz) {
        await page.waitForFunction(() => !!document.querySelector('.ma-quiz .ma-tile.cue'), null, { timeout: 10_000 }).catch(() => {})
        await k.tap((await box(page, '.ma-quiz .ma-tile[data-answer]'))!, '點答案')
        let got = false
        for (let i = 0; i < 20 && !got; i++) {
          await k.wait(250)
          got = (await attempts(page)).some((a) => a.game === 'm-compare' && a.phase !== 'teach')
        }
        c.outcome('換他以後照常作答', got, got ? '' : '點了沒有反應')
        if (!got) await c.once('compare-dead', '卡死', '比多少示範被搶掉以後，點答案沒有反應', '')
      }
    } finally {
      await c.flush().catch(() => {})
      finish(k, c, '比多少示範搶點')
    }
  })

  // ── T-172：比多少先聽完再點；小遊戲多一種「數一數」────────────────
  test('比多少先聽完再點（T-172、T-173）：念題目時連點、多指不算作答，波波說一次 Listen first! 再問，聽完才收', async ({ page }, info) => {
    test.skip(!want())
    test.setTimeout(3 * 60_000)
    const { k, c } = await setup(page, info, '比多少先聽完')
    try {
      if (!(await toCompareDemo(page, k, c))) return
      // 示範中點多的那一堆：直接換他（T-135），題目馬上開始念
      await page.waitForFunction(() => [...document.querySelectorAll('.ma-teach .ma-tile[data-answer]')].some((e) => getComputedStyle(e).opacity === '1'), null, { timeout: 10_000 }).catch(() => {})
      await k.tap((await box(page, '.ma-teach .ma-tile[data-answer]'))!, '示範中點多的那一堆')
      const quiz = await page
        .waitForFunction(() => !document.querySelector('[data-teach-demo]') && [...document.querySelectorAll('.ma-quiz .ma-tile')].some((e) => getComputedStyle(e).opacity === '1'), null, { timeout: 6000, polling: 30 })
        .then(() => true)
        .catch(() => false)
      if (!quiz) return void (await c.once('listen-quiz', '卡死', '比多少示範收掉以後沒有出題目', ''))
      // 念題目的時候：連點答案、兩指一起壓兩堆
      k.behavior = '念題目時搶著點'
      const tEarly = await page.evaluate(() => performance.now())
      let early = 0
      for (let i = 0; i < 3; i++) {
        if (await page.evaluate(() => !!document.querySelector('.ma-quiz .ma-tile.cue'))) break
        const ans = await box(page, '.ma-quiz .ma-tile[data-answer]')
        const other = await box(page, '.ma-quiz .ma-tile:not([data-answer])')
        if (i === 1 && ans && other) await k.twoFinger([ans], other, 150)
        else if (ans) await k.tap(ans, '念題目時點答案')
        early++
        await k.wait(120)
      }
      const rows0 = (await attempts(page)).filter((a) => a.game === 'm-compare' && a.phase !== 'teach')
      // 聽完才算（T-173）：第一次搶點波波說 Listen first! 再問一次；之後只晃一下、不再重問（一題最多一次）
      await k.wait(1500)
      const said = (await page.evaluate((t) => window.__toddler.voices.filter((v) => v.t >= t && v.text).map((v) => v.text!), tEarly)).filter((v) => /Listen first!/.test(v))
      c.outcome('念題目時點的不算作答、Listen first! 只說一次', early === 0 || (rows0.length === 0 && said.length === 1), `點了 ${early} 下，作答 ${rows0.length} 筆，Listen first! ${said.length} 次`)
      if (early && said.length > 1) await c.once('listen-loop', '困惑', '比多少念題目時連點，Listen first! 說了不只一次', `${said.length} 次`)
      if (early && rows0.length) await c.once('listen-early', '誤記作答', '比多少題目還沒念完就點，被記成作答', JSON.stringify(rows0))
      // 念完：黃框亮了，點答案照常作答（聽完才答）
      const cue = await page.waitForFunction(() => !!document.querySelector('.ma-quiz .ma-tile.cue'), null, { timeout: 10_000 }).then(() => true).catch(() => false)
      if (!cue) return void (await c.once('listen-cue', '卡死', '比多少念完題目，選項沒有亮起來', ''))
      await k.tap((await box(page, '.ma-quiz .ma-tile[data-answer]'))!, '聽完點答案')
      let rows: Awaited<ReturnType<typeof records>> = []
      for (let i = 0; i < 20 && !rows.length; i++) {
        await k.wait(250)
        rows = (await records(page)).filter((a) => a.game === 'm-compare' && a.phase !== 'teach')
      }
      c.outcome('聽完點答案：記一筆自己答', rows.length === 1 && rows[0].phase === 'quiz', JSON.stringify(rows))
      if (!rows.length) await c.once('listen-dead', '卡死', '比多少聽完點答案沒有反應', '')
      // 連點不重複記；1 步回首頁
      await checkDoubleRecords(k, c)
      const h = await homeButton(page)
      if (h) await pressBack(k, h)
      const live = await waitLive(page, (l) => l === 'home', 4000)
      c.outcome('比多少按返回 → 首頁', live === 'home', `到 ${live}`)
      if (live !== 'home') await c.once('listen-back', '無法返回', '比多少按返回沒有回首頁', `停在 ${live}`)
      await c.flush()
    } finally {
      finish(k, c, '比多少先聽完')
    }
  })

  test('小遊戲數一數（T-172）：亂點、連點、多指、發呆，記成 count:N、3 選 1；下一步到氣球、1 步回首頁', async ({ page }, info) => {
    test.skip(!want())
    test.setTimeout(4 * 60_000)
    const { k, c, n: seedN } = await setup(page, info, '小遊戲數一數', false, false, 'give', 'hop', 'count+balloon')
    const n = 3 + (seedN % 3)
    await setMath(page, { next: n, firm: true, day: await today(page), n, mode: 'new', max: n, part: 3, pv: 2, partId: 'game', asked: 0, missed: 0 })
    try {
      if (!(await enter(k, c, true))) return
      for (let i = 0; i < 40 && (await partNow(page)) !== 'game'; i++) {
        const arrow = await nextArrow(page)
        if (arrow) await k.tap(arrow, '下一步')
        await k.wait(500)
      }
      const stage = () => page.evaluate(() => [...document.querySelectorAll('[data-game-stage]')].pop()?.getAttribute('data-game-stage') ?? null)
      const on = await page.waitForFunction(() => [...document.querySelectorAll('[data-game-stage]')].pop()?.getAttribute('data-game-stage') === 'count', null, { timeout: 15_000 }).then(() => true).catch(() => false)
      c.outcome('小遊戲第一題是數一數', on, `${await stage()}`)
      if (!on) return void (await c.once('howmany-on', '困惑', '指定數一數＋氣球，第一題不是數一數', `${await stage()}`))
      await audit(k, c, '數學課 數一數')
      // 示範中（第一次出這種題型，手先做一次）搶著點；之後亂點、連點、多指
      k.behavior = '搶在示範時點'
      await grabDuringTeach(k, c, LESSON)
      k.behavior = '數一數亂點'
      for (let i = 0; i < 14; i++) {
        const recs = (await records(page)).filter((a) => a.game === 'm-match')
        if (recs.length) break
        const ans = await box(page, '.ma-quiz .ma-tile[data-answer]')
        const wrong = await box(page, '.ma-quiz .ma-tile:not([data-answer]):not(.wrong)')
        if (i === 0 && wrong) await k.spam(wrong, 3, '連點錯的')
        else if (i === 1 && ans && wrong) await k.twoFinger([wrong], ans, 150)
        else if (i === 2) await k.wait(3000)
        else if (ans) await k.tap(ans, '點對的')
        await k.wait(700)
      }
      const recs = (await records(page)).filter((a) => a.game === 'm-match')
      const recOk = recs.length === 1 && recs[0].skill === `count:${n}` && recs[0].options.length === 3
      c.outcome('數一數記一筆 count:N、3 選 1', recOk, JSON.stringify(recs))
      if (!recOk) await c.once('howmany-record', '誤記作答', '小遊戲數一數的紀錄不對', JSON.stringify(recs), false)
      // 下一步到氣球
      let balloon = false
      for (let i = 0; i < 6 && !balloon; i++) {
        const arrow = await nextArrow(page)
        if (arrow) await k.tap(arrow, '下一步')
        balloon = await page.waitForFunction(() => [...document.querySelectorAll('[data-game-stage]')].pop()?.getAttribute('data-game-stage') === 'balloon', null, { timeout: 3000 }).then(() => true).catch(() => false)
      }
      c.outcome('下一步到氣球', balloon, `${await stage()}`)
      if (!balloon) await c.once('howmany-next', '卡死', '數一數答完點下一步沒有到氣球', '')
      await checkDoubleRecords(k, c)
      const h = await homeButton(page)
      if (h) await pressBack(k, h)
      const live = await waitLive(page, (l) => l === 'home', 4000)
      c.outcome('數一數按返回 → 首頁', live === 'home', `到 ${live}`)
      if (live !== 'home') await c.once('howmany-back', '無法返回', '數一數按返回沒有回首頁', `停在 ${live}`)
      await c.flush()
    } finally {
      finish(k, c, '小遊戲數一數')
    }
  })

  // ── T-173 A1：數完問 How many?、拿給波波聽完才收 ────────────────
  test('數完問 How many?（T-173）：數完不先說總數；念題目時搶點只說一次 Listen first!、不記；點錯、點對記 count:N 3 選 1；下一步到玩一玩、1 步回首頁', async ({ page }, info) => {
    test.skip(!want())
    test.setTimeout(4 * 60_000)
    const { k, c, n: seedN } = await setup(page, info, '數完問有幾個')
    // 新的數字 3～5：數數只有 1 回合（T-174 A2）。新的數字波波先示範、他再數，數完問 How many?（教過 3 個以上才有 3 選 1）；
    // 剛看波波數過，記成一起練（guided、shown）
    const n = 3 + (seedN % 3)
    await setMath(page, { next: n, firm: true, day: await today(page), n, mode: 'new', max: n, part: 1, pv: 2, partId: 'count', asked: 0, missed: 0 })
    try {
      if (!(await enter(k, c, true))) return
      const counting = await page.waitForFunction(() => [...document.querySelectorAll('[data-lesson-part]')].pop()?.getAttribute('data-lesson-part') === 'count', null, { timeout: 20_000 }).then(() => true).catch(() => false)
      if (!counting) return void (await c.once('howmany-count', '卡死', '指定從數數開始，沒有到數數', `停在 ${await partNow(page)}`))
      // 數數：照著數（示範中也搶著點一下），直到出現 How many? 的題目
      let quizAt = 0
      for (let i = 0; i < 120 && !quizAt; i++) {
        const q = await page.evaluate(() => !!document.querySelector('[data-lesson-part="count"] .ma-quiz .ma-tile'))
        if (q) {
          quizAt = await page.evaluate(() => performance.now())
          break
        }
        await solve(k)
        await k.wait(450)
      }
      c.outcome('數完出現 How many?（3 張數字卡）', !!quizAt, '')
      if (!quizAt) return void (await c.once('howmany-none', '卡死', '數完沒有問 How many?', `停在 ${await partNow(page)}`))
      await audit(k, c, '數學課 數完問有幾個')
      // 數完到題目出來之間：波波只念最後一個數字，不先說「There are three!」（不然就把答案講出來了）
      const before = await page.evaluate((t) => window.__toddler.voices.filter((v) => v.t >= t - 2500 && v.t <= t && v.text).map((v) => v.text!), quizAt)
      c.outcome('數完不先說總數', !before.some((v) => /There (are|is)/.test(v)), before.join('、'))
      if (before.some((v) => /There (are|is)/.test(v))) await c.once('howmany-total', '困惑', '數完先說了 There are N，How many? 等於把答案講出來', before.join('、'))
      const tiles = await page.evaluate(() => document.querySelectorAll('[data-lesson-part="count"] .ma-quiz .ma-tile').length)
      c.outcome('3 選 1', tiles === 3, `${tiles} 張`)
      // 念 How many? 的時候：連點答案、兩指一起壓
      k.behavior = '念題目時搶著點'
      const tEarly = await page.evaluate(() => performance.now())
      let early = 0
      for (let i = 0; i < 3; i++) {
        if (await page.evaluate(() => !!document.querySelector('.ma-quiz .ma-tile.cue'))) break
        const ans = await box(page, '.ma-quiz .ma-tile[data-answer]')
        const other = await box(page, '.ma-quiz .ma-tile:not([data-answer])')
        if (i === 1 && ans && other) await k.twoFinger([ans], other, 150)
        else if (ans) await k.tap(ans, '念題目時點答案')
        early++
        await k.wait(120)
      }
      const rows0 = (await records(page)).filter((a) => a.game === 'm-count-many')
      c.outcome('念題目時點的不算作答', rows0.length === 0, JSON.stringify(rows0))
      if (early && rows0.length) await c.once('howmany-early', '誤記作答', 'How many? 還沒念完就點，被記成作答', JSON.stringify(rows0))
      // 等念完（黃框亮）：先點錯的、再點對的
      const cue = await page.waitForFunction(() => !!document.querySelector('.ma-quiz .ma-tile.cue'), null, { timeout: 12_000 }).then(() => true).catch(() => false)
      if (!cue) return void (await c.once('howmany-cue', '卡死', 'How many? 念完，數字卡沒有亮起來', ''))
      const said = (await page.evaluate((t) => window.__toddler.voices.filter((v) => v.t >= t && v.text).map((v) => v.text!), tEarly)).filter((v) => /Listen first!/.test(v))
      c.outcome('搶點：Listen first! 最多一次', early === 0 || said.length === 1, `點了 ${early} 下，Listen first! ${said.length} 次`)
      if (said.length > 1) await c.once('howmany-loop', '困惑', 'How many? 念題目時連點，Listen first! 說了不只一次', `${said.length} 次`)
      k.behavior = '點錯再點對'
      const wrong = await box(page, '.ma-quiz .ma-tile:not([data-answer])')
      if (wrong) await k.tap(wrong, '點錯的數字')
      await k.wait(2500)
      let rows: Awaited<ReturnType<typeof records>> = []
      for (let i = 0; i < 16 && !rows.length; i++) {
        if (i % 4 === 0) {
          const a = await box(page, '.ma-quiz .ma-tile[data-answer]')
          if (a) await k.tap(a, '點對的數字')
        }
        await k.wait(500)
        rows = (await records(page)).filter((a) => a.game === 'm-count-many')
      }
      // 波波先示範數過這一堆（新的數字）：記成一起練（T-174 A2）
      const recOk = rows.length === 1 && rows[0].skill === `count:${n}` && rows[0].options.length === 3 && rows[0].phase === 'guided' && rows[0].metrics?.shown === 1
      c.outcome('記一筆 m-count-many、count:N、3 選 1、示範過記成一起練', recOk, JSON.stringify(rows))
      if (!recOk) await c.once('howmany-rec', '誤記作答', '數完問有幾個的紀錄不對', JSON.stringify(rows), false)
      // 數數本身照舊記 m-count（每一下都對，不是證據）
      const counts = (await records(page)).filter((a) => a.game === 'm-count' && a.phase === 'quiz')
      c.outcome('數數照舊記 m-count', counts.length >= 1, `${counts.length} 筆`)
      // 下一步 → 玩一玩（T-174 A2 新骨架：數數之後是玩一玩，做出來在後面）
      const give = await page.waitForFunction(() => [...document.querySelectorAll('[data-lesson-part]')].pop()?.getAttribute('data-lesson-part') === 'game', null, { timeout: 15_000 }).then(() => true).catch(() => false)
      c.outcome('答完到玩一玩', give, `${await partNow(page)}`)
      if (!give) await c.once('howmany-next', '卡死', 'How many? 答完沒有往下到玩一玩', `停在 ${await partNow(page)}`)
      await checkDoubleRecords(k, c)
      const h = await homeButton(page)
      if (h) await pressBack(k, h)
      const live = await waitLive(page, (l) => l === 'home', 4000)
      c.outcome('按返回 → 首頁', live === 'home', `到 ${live}`)
      if (live !== 'home') await c.once('howmany-back', '無法返回', '數完問有幾個之後按返回沒有回首頁', `停在 ${live}`)
      await c.flush()
    } finally {
      finish(k, c, '數完問有幾個')
    }
  })

  test('比多少一樣多（T-172）：「多」熟了才問；示範中搶點、念題目時連點、點錯、多指；答錯不算；1 步回首頁', async ({ page }, info) => {
    test.skip(!want())
    test.setTimeout(4 * 60_000)
    // 今天的比多少指定問「一樣多」（lib/variety.ts，localStorage 的 dodo:variety:math.cmp）
    await page.addInitScript(() => localStorage.setItem('dodo:variety:math.cmp', 'same'))
    const { k, c, n: seedN } = await setup(page, info, '比多少一樣多', false, false, 'give', 'hop')
    const n = 3 + (seedN % 3)
    await setMath(page, { next: n, firm: true, day: await today(page), n, mode: 'new', max: n, part: 3, pv: 2, partId: 'game', asked: 0, missed: 0 })
    // 「多」熟了（連續 6 次第一次就對，plan.ts 的 COMPARE_STREAK）才會問一樣多；重新載入 adaptive 才讀得到
    await putRow(page, 'skills', { key: 'compare:more', box: 3, seen: 8, firstTry: 8, streak: 6, lastTs: 1 })
    await page.reload()
    await page.waitForSelector('.scene')
    try {
      if (!(await enter(k, c, true))) return
      for (let i = 0; i < 40 && (await partNow(page)) !== 'game'; i++) {
        const arrow = await nextArrow(page)
        if (arrow) await k.tap(arrow, '下一步')
        await k.wait(500)
      }
      // 第一次問一樣多：手先示範（泡泡裡 2 個，點左邊 2 個的那艘）
      const demo = await page.waitForFunction(() => document.querySelector('[data-teach-demo]')?.getAttribute('data-teach-demo') === 'same', null, { timeout: 20_000 }).then(() => true).catch(() => false)
      c.outcome('第一次問一樣多先示範', demo, `${await page.evaluate(() => document.querySelector('[data-teach-demo]')?.getAttribute('data-teach-demo') ?? null)}`)
      if (!demo) return void (await c.once('same-demo', '困惑', '指定一樣多、多已經熟了，沒有一樣多的示範', `停在 ${await partNow(page)}`))
      await audit(k, c, '數學課 一樣多示範')
      k.behavior = '搶在示範時點'
      await grabDuringTeach(k, c, LESSON)
      const quiz = await page.waitForFunction(() => !document.querySelector('[data-teach-demo]') && !!document.querySelector('.ma-quiz .ma-cue[data-cue="same"]'), null, { timeout: 30_000 }).then(() => true).catch(() => false)
      c.outcome('示範完出一樣多的題目（泡泡裡一小堆）', quiz, '')
      if (!quiz) return void (await c.once('same-quiz', '卡死', '一樣多示範完沒有出題目', `停在 ${await partNow(page)}`))
      // 念題目時連點答案：不算作答
      k.behavior = '念題目時搶著點'
      const ans0 = await box(page, '.ma-quiz .ma-tile[data-answer]')
      if (ans0 && !(await page.evaluate(() => !!document.querySelector('.ma-quiz .ma-tile.cue')))) await k.spam(ans0, 3, '念題目時連點')
      const early = (await records(page)).filter((a) => a.game === 'm-compare' && a.phase !== 'teach')
      c.outcome('念題目時點的不算作答', early.length === 0 || (await page.evaluate(() => !!document.querySelector('.ma-quiz .ma-tile.cue'))) === false, JSON.stringify(early))
      await page.waitForFunction(() => !!document.querySelector('.ma-quiz .ma-tile.cue'), null, { timeout: 10_000 }).catch(() => {})
      // 聽完：先點錯的那艘、兩指一起壓，再點對的
      k.behavior = '一樣多點錯、多指'
      const wrong = await box(page, '.ma-quiz .ma-tile:not([data-answer])')
      const ans = await box(page, '.ma-quiz .ma-tile[data-answer]')
      if (wrong) await k.tap(wrong, '點錯的那艘')
      await k.wait(2500)
      if (wrong && ans) await k.twoFinger([ans], wrong, 150)
      let rows: Awaited<ReturnType<typeof records>> = []
      for (let i = 0; i < 16 && !rows.length; i++) {
        await k.wait(500)
        rows = (await records(page)).filter((a) => a.game === 'm-compare' && a.phase !== 'teach')
        if (!rows.length && i % 4 === 3) {
          const a = await box(page, '.ma-quiz .ma-tile[data-answer]')
          if (a) await k.tap(a, '點對的')
        }
      }
      const ok = rows.length === 1 && rows[0].skill === 'compare:same' && rows[0].options.length === 2
      c.outcome('一樣多記一筆 compare:same、兩個選項', ok, JSON.stringify(rows))
      if (!ok) await c.once('same-record', '誤記作答', '一樣多的作答紀錄不對', JSON.stringify(rows), false)
      // 答錯不算：這一段的「錯」不加（挑戰題）
      const kv = await getMath(page)
      c.outcome('一樣多答錯不算進錯幾題', (kv?.missed ?? 0) === 0, JSON.stringify(kv))
      await checkDoubleRecords(k, c)
      const h = await homeButton(page)
      if (h) await pressBack(k, h)
      const live = await waitLive(page, (l) => l === 'home', 4000)
      c.outcome('一樣多按返回 → 首頁', live === 'home', `到 ${live}`)
      if (live !== 'home') await c.once('same-back', '無法返回', '一樣多按返回沒有回首頁', `停在 ${live}`)
      await c.flush()
    } finally {
      finish(k, c, '比多少一樣多')
    }
  })

  test('寫數字（T-135）：沒描好兩次，筆帶著描完、算過關；第二遍不說 One more time', async ({ page }, info) => {
    test.skip(!want())
    test.setTimeout(3 * 60_000)
    const { k, c } = await setup(page, info, '描數字沒描好')
    try {
      const day = await page.evaluate(() => {
        const d = new Date()
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      })
      // 今天的數字 1（盲測描的就是 1），同一天從寫數字接著上
      await setMath(page, { next: 2, firm: true, day, n: 1, mode: 'review', part: PARTS.indexOf('write'), asked: 0, missed: 0 })
      if (!(await enter(k, c))) return
      const p = await firstPart(page)
      if (p !== 'write') return void (await c.once('to-write', '困惑', '沒有從寫數字開始', `從 ${p} 開始`))
      const ready = () =>
        page
          .waitForFunction(() => !![...document.querySelectorAll('.ma-paper canvas[data-accepting="true"]')].length && !document.querySelector('[data-demo="1"]'), null, { timeout: 30_000 })
          .then(() => true)
          .catch(() => false)
      if (!(await ready())) return void (await c.once('write-ready', '卡死', '寫數字一直不能畫', ''))
      await k.wait(400)
      const along = (from: number, to: number, n = 10) =>
        page.evaluate(
          ({ from, to, n }) => {
            const p = [...document.querySelectorAll('.ma-paper')].pop()!.querySelector<SVGPathElement>('path[stroke-dasharray="3 3"]')!
            const m = p.getScreenCTM()!
            const len = p.getTotalLength()
            return Array.from({ length: n + 1 }, (_, i) => {
              const q = p.getPointAtLength(len * (from + ((to - from) * i) / n))
              return new DOMPoint(q.x, q.y).matrixTransform(m)
            }).map((s) => ({ x: s.x, y: s.y }))
          },
          { from, to, n },
        )
      const finished = () => page.evaluate(() => !!document.querySelector('.ma-paper [data-trace-finished]'))
      // 第一次：描到三成放手（沒描好一次：綠點等他接著描，不帶著描完）
      k.behavior = '描到三成放手'
      await k.drag(await along(0, 0.3), { stepMs: 16, label: '描 1 到三成' })
      await k.wait(1500)
      const first = await finished()
      c.outcome('沒描好一次：還讓他自己描', !first, first ? '第一次就帶著描完了' : '')
      // 第二次：從斷掉的地方再描一點又放手 → 筆帶著描完、照樣慶祝
      k.behavior = '接著描一點又放手'
      await k.drag(await along(0.28, 0.45), { stepMs: 16, label: '接著描到四成五放手' })
      const t2 = Date.now()
      const done = await page
        .waitForFunction(() => !!document.querySelector('.ma-paper [data-trace-finished]'), null, { timeout: 5000 })
        .then(() => true)
        .catch(() => false)
      c.outcome('沒描好兩次：筆帶著描完、慶祝（算過關）', done, done ? `${((Date.now() - t2) / 1000).toFixed(1)} 秒` : '5 秒內沒有描完')
      if (!done) await c.once('write-twice', '困惑', '寫數字沒描好兩次，還要他一直描', '')
      let row: { ok: boolean } | undefined
      for (let i = 0; i < 12 && !row; i++) {
        await k.wait(250)
        row = (await attempts(page)).find((a) => a.game === 'd-glyph' && a.phase !== 'teach')
      }
      c.outcome('筆帶著描完的記成沒有自己描好', !!row && !row.ok, row ? (row.ok ? '記成描好' : '記成筆帶著的') : '沒有記')
      if (row?.ok) await c.once('write-helped', '誤記作答', '寫數字筆帶著描完，記成自己描好', '')
      // 第二遍（點下一步之後）：開頭說 Let's write one!，不說 One more time!（聽起來像沒描好要重來）
      const t3 = await page.evaluate(() => performance.now())
      if (!(await ready())) return void (await c.once('write-ready2', '卡死', '第二遍一直不能畫', ''))
      const said = await page.evaluate((t) => window.__toddler.voices.filter((v) => v.t >= t && v.text).map((v) => v.text ?? ''), t3)
      const okLine = said.some((v) => /write/i.test(v)) && !said.some((v) => /one more time/i.test(v))
      c.outcome('第二遍開頭說 Let’s write one!、不說 One more time', okLine, said.join('、'))
      if (!okLine) await c.once('write-again-line', '困惑', '寫數字第二遍的開頭聽起來像沒描好要重來', said.join('、'))
    } finally {
      await c.flush().catch(() => {})
      finish(k, c, '描數字沒描好')
    }
  })

  // T-139（盲測 9792b5d 2:31、becf39a 1:24、61ee1cf 1:09，數學 2 都在這裡離開）：小火車按勾勾交出去、火車開走以後，
  // 左邊剩下的東西、灰色的勾勾還留在畫面上，看起來像還有一題要做；他一直點、只有圈圈，「我一直點都不對，不知道要幹嘛」按返回。
  // 交出去以後：剩下的東西收起來、勾勾不留著讓他點，要幾個的數字念完也收起來；點畫面看得出等一下；很快就出現下一步的大箭頭
  test('小火車開走（T-139）：交出去以後沒有看起來還要做的東西，點了看得出等一下，很快就能往下', async ({ page }, info) => {
    test.skip(!want())
    test.setTimeout(3 * 60_000)
    const { k, c } = await setup(page, info, '火車開走', false, true, 'train')
    try {
      const day = await page.evaluate(() => {
        const d = new Date()
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      })
      // 跟盲測一樣：今天的數字 1、從「拿給波波」那一段接著上，抽到小火車
      await setMath(page, { next: 2, firm: false, day, n: 1, mode: 'new', part: 1, asked: 0, missed: 0 })
      if (!(await enter(k, c))) return
      const ready = await page
        .waitForFunction(() => !!document.querySelector('.ma-load .ma-give-thing:not(.is-on)') && !document.querySelector('.ma-load [data-accepting="false"]') && !document.querySelector('[data-demo="1"]'), null, { timeout: 60_000 })
        .then(() => true)
        .catch(() => false)
      if (!ready) return void (await c.once('no-train', '卡死', '沒有走到小火車（或一直不能放）', `停在 ${await partNow(page)}`))
      await k.wait(500)
      const at = (sel: string) =>
        page.evaluate((sel) => {
          const r = document.querySelector(sel)?.getBoundingClientRect()
          return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null
        }, sel)
      k.behavior = '放一個上火車、按勾勾（手多點一下）'
      const left = (await at('.ma-load .ma-give-thing:not(.is-on)'))!
      await k.tap(left, '放一個上火車')
      await k.wait(800)
      const ok = (await at('.ma-give-done'))!
      const t0 = await page.evaluate(() => performance.now())
      await k.tap(ok, '按勾勾')
      await k.wait(60)
      await k.tap(ok, '手多點一下')
      await k.wait(1000)
      /** 畫面上還看得到（不透明度 0.3 以上）的：剩下的東西、勾勾、要幾個的數字 */
      const look = () =>
        page.evaluate(() => {
          const vis = (e: Element | null) => !!e && Number(getComputedStyle(e).opacity) > 0.3 && (e as HTMLElement).getBoundingClientRect().width > 2
          const root = [...document.querySelectorAll('.ma-load')].pop()
          return {
            left: [...(root?.querySelectorAll('.ma-give-thing:not(.is-on)') ?? [])].filter(vis).length,
            check: vis(root?.querySelector('.ma-give-done') ?? null),
            want: vis(root?.querySelector('.ma-give-want') ?? null),
          }
        })
      const l1 = await look()
      if (process.env.TODDLER_SHOTS && info.project.name === 'tab1280') await page.screenshot({ path: `${process.env.TODDLER_SHOTS}/小火車開走-1秒.png` })
      c.outcome('火車開走 1 秒：剩下的東西收起來、勾勾不留著讓他點', l1.left === 0 && !l1.check, `剩下的東西還看得到 ${l1.left} 個，勾勾${l1.check ? '還在' : '收起來了'}`)
      if (l1.left > 0 || l1.check) await c.once('train-leftover', '困惑', '小火車開走以後，剩下的東西、勾勾還在畫面上，看起來像還有一題要做', `剩下 ${l1.left} 個，勾勾${l1.check ? '還在' : '不在'}`)
      // 點剛剛剩下的東西那裡：要有「看這裡、等一下」的圈圈
      k.behavior = '火車開走的時候點剩下的東西'
      const before = await page.evaluate(() => performance.now())
      await k.tap(left, '點剛剛剩下的東西那裡')
      const ring = await page
        .waitForFunction((t) => [...document.querySelectorAll('.not-yet')].length > 0 && performance.now() - t < 900, before, { timeout: 600 })
        .then(() => true)
        .catch(() => false)
      c.outcome('火車開走的時候點畫面：有「等一下」的圈圈', ring, '')
      if (!ring) await c.once('train-silent', '困惑', '小火車開走的時候點畫面沒有反應', '')
      // 下一步的大箭頭：多久出來；那時候要幾個的數字也收起來了
      const arrow = await page
        .waitForFunction(() => {
          const b = document.querySelector('.next-step')
          return b && b.getBoundingClientRect().width > 4 ? performance.now() : false
        }, null, { timeout: 15_000, polling: 50 })
        .then((h) => h.jsonValue() as Promise<number>)
        .catch(() => null)
      const secs = arrow ? (arrow - t0) / 1000 : -1
      // 箭頭出來 0.6 秒內（收起來的淡出做完）。自動點箭頭是出來 1.5 秒以後
      await k.wait(600)
      const l2 = await look()
      const heard = await page.evaluate((t) => window.__toddler.voices.filter((v) => v.t >= t && v.text).map((v) => `${((v.t - t) / 1000).toFixed(1)}s ${v.text}`), t0)
      c.outcome('按勾勾後 4 秒內出現下一步的大箭頭', secs > 0 && secs <= 4, `${secs < 0 ? '15 秒內都沒有' : `${secs.toFixed(1)} 秒`}；聽到：${heard.join('、')}`)
      if (!(secs > 0 && secs <= 4)) await c.once('train-wait', '困惑', '小火車開走以後要等很久才能往下', `${secs.toFixed(1)} 秒`)
      c.outcome('大箭頭出來時：畫面上只剩火車開走的樣子（要幾個的數字、剩下的東西、勾勾都收起來）', !l2.want && l2.left === 0 && !l2.check, JSON.stringify(l2))
      if (l2.want || l2.left > 0 || l2.check) await c.once('train-end', '困惑', '小火車做完、出現大箭頭時，畫面上還有看起來要做的東西', JSON.stringify(l2))
    } finally {
      await c.flush().catch(() => {})
      finish(k, c, '火車開走')
    }
  })

  // T-140（盲測 73d57c7 數學 2，第 4 次在這裡離開）：T-139 把剩下的東西、勾勾收掉以後，火車開走、還在念 There is one!，
  // 畫面上只剩恐龍、空鐵軌和要幾個的數字，大箭頭還沒出來（截圖 007：「東西都不見了，我不知道要幹嘛，好無聊」按返回）。
  // 照盲測的順序：示範的手指著第一個時搶著點、按勾勾（手多點一下）；之後每 0.1 秒看一次畫面：
  // 不能有「火車已經開出畫面、大箭頭還沒出來」的時候；火車一開走，大箭頭和指著它的手 1 秒內就出來
  test('小火車開走（T-140）：照盲測的順序，畫面不會空著沒有下一步，火車開走時手指著大箭頭', async ({ page }, info) => {
    test.skip(!want())
    test.setTimeout(3 * 60_000)
    const { k, c } = await setup(page, info, '火車開走空畫面', false, true, 'train')
    try {
      const day = await page.evaluate(() => {
        const d = new Date()
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      })
      // 盲測：今天的數字 1、從「拿給波波」那一段接著上、第一次玩小火車（有手的示範）
      await setMath(page, { next: 2, firm: false, day, n: 1, mode: 'new', part: 1, asked: 0, missed: 0 })
      if (!(await enter(k, c))) return
      const hand = await page
        .waitForFunction(() => !!document.querySelector('.ma-load .demo-hand') && !!document.querySelector('[data-demo="1"]'), null, { timeout: 60_000 })
        .then(() => true)
        .catch(() => false)
      if (!hand) return void (await c.once('no-train-demo', '卡死', '沒有走到小火車的示範', `停在 ${await partNow(page)}`))
      const at = (sel: string) =>
        page.evaluate((sel) => {
          const r = document.querySelector(sel)?.getBoundingClientRect()
          return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null
        }, sel)
      // 第 5 步：手在指第一個的時候搶著點它
      k.behavior = '示範的手指著第一個時搶著點'
      await k.tap((await at('.ma-load .ma-give-thing:not(.is-on)'))!, '搶著點第一個')
      const on = await page
        .waitForFunction(() => !!document.querySelector('.ma-load .ma-give-thing.is-on') && !document.querySelector('[data-demo="1"]'), null, { timeout: 10_000 })
        .then(() => true)
        .catch(() => false)
      if (!on) return void (await c.once('train-grab', '卡死', '小火車示範中搶著點，東西沒有坐上火車', ''))
      await k.wait(1500)
      // 第 6 步：點綠色的勾勾（手多點一下）
      k.behavior = '按勾勾（手多點一下）'
      const ok = (await at('.ma-give-done'))!
      const t0 = await page.evaluate(() => performance.now())
      await k.tap(ok, '按勾勾')
      await k.wait(60)
      await k.tap(ok, '手多點一下')
      // 之後 5 秒，每 0.1 秒看一次：火車在不在畫面上、大箭頭和指著它的手出來了沒
      const frames = await page.evaluate(async (t0) => {
        const out: { t: number; give: boolean; train: boolean; arrow: boolean; hand: boolean }[] = []
        const vis = (e: Element | null) => {
          if (!e) return false
          const r = e.getBoundingClientRect()
          return r.width > 4 && r.left < innerWidth - 8 && r.right > 8 && Number(getComputedStyle(e).opacity) > 0.3
        }
        for (let i = 0; i < 50; i++) {
          const root = [...document.querySelectorAll('.ma-load')].pop()
          const arrow = document.querySelector('.next-step')
          // 大箭頭旁邊的手（NextStep 的手：箭頭裡的 .demo-hand）
          const part = [...document.querySelectorAll('[data-lesson-part]')].pop()?.getAttribute('data-lesson-part')
          out.push({ t: performance.now() - t0, give: part === 'give', train: vis(root?.querySelector('.ma-engine') ?? null), arrow: vis(arrow), hand: !!document.querySelector('.next-step-hand .demo-hand, .next-step .demo-hand, [data-next-hand]') })
          await new Promise((r) => setTimeout(r, 100))
        }
        return out
      }, t0)
      // 只看還在這一段的時候（自動點大箭頭以後換到比多少，不算）
      const empty = frames.filter((f) => f.give && !f.train && !f.arrow)
      const leftAt = frames.find((f) => !f.train)?.t ?? null
      const arrowAt = frames.find((f) => f.arrow)?.t ?? null
      const handAt = frames.find((f) => f.hand)?.t ?? null
      const fmt = (ms: number | null) => (ms == null ? '沒有' : `${(ms / 1000).toFixed(1)} 秒`)
      const heard = await page.evaluate((t) => window.__toddler.voices.filter((v) => v.t >= t && v.text).map((v) => `${((v.t - t) / 1000).toFixed(1)}s ${v.text}`), t0)
      const detail = `火車開出畫面 ${fmt(leftAt)}、大箭頭 ${fmt(arrowAt)}、指著箭頭的手 ${fmt(handAt)}；聽到：${heard.join('、')}`
      c.outcome('畫面不會空著：火車開出畫面以前，大箭頭就出來了', empty.length === 0, empty.length ? `空著 ${(empty.length / 10).toFixed(1)} 秒（從 ${fmt(empty[0].t)} 開始）；${detail}` : detail)
      if (empty.length) await c.once('train-empty', '困惑', '小火車開走以後畫面空空的、還沒有下一步的大箭頭（盲測 73d57c7「東西都不見了，我不知道要幹嘛」）', detail)
      const pointed = handAt != null && arrowAt != null && handAt - arrowAt <= 1000
      c.outcome('大箭頭一出來，手 1 秒內就指著它', pointed, detail)
      if (!pointed) await c.once('train-arrow-hand', '困惑', '小火車開走、大箭頭出來時沒有手指著它', detail)
    } finally {
      await c.flush().catch(() => {})
      finish(k, c, '火車開走空畫面')
    }
  })

  // ── T-127：拿給波波的另外兩種玩法（小火車 Train.tsx、種花 Plant.tsx，流程在 Load.tsx）────────────────
  // 三歲的操作全部做一次：示範時搶點、連點同一個、多指（手掌）、拖到一半放手、多拿（小火車）、空的就按勾勾、發呆、
  // 返回再進來（同一天同一種玩法、接著上）、做完記成 give:N（選項照拿給波波）、往下一段走得到。
  for (const play of ['train', 'plant'] as const) {
    const title = play === 'train' ? '小火車' : '種花'
    test(`${title}（T-127）：示範時搶點、連點、多指、拖到一半放手、發呆、返回再進來，做完記成 give:N`, async ({ page }, info) => {
      test.skip(!want())
      test.setTimeout(6 * 60_000)
      const lite = !!info.project.metadata?.lite
      const { k, c } = await setup(page, info, title, false, true, play)
      try {
        const day = await page.evaluate(() => {
          const d = new Date()
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
        })
        // 同一天從「拿給波波」那一段接著上，今天的數字 3（第一次拿 3 個、第一次玩這種：先示範）
        const N = 3
        await setMath(page, { next: N + 1, firm: false, day, n: N, mode: 'new', part: 1, asked: 0, missed: 0 })
        k.behavior = '連點「數學數字」進來'
        if (!(await enter(k, c, true))) return

        const st = () =>
          page.evaluate(() => {
            const root = [...document.querySelectorAll('.ma-load')].pop()
            if (!root) return null
            const c = (el: Element | null | undefined) => {
              if (!el) return null
              const r = el.getBoundingClientRect()
              return r.width > 4 ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null
            }
            const things = [...root.querySelectorAll('.ma-give-thing')]
            const taken = (e: Element) => (e.getAttribute('aria-label') ?? '').startsWith('拿回')
            const slots = [...root.querySelectorAll('.ma-slot')]
            return {
              play: root.getAttribute('data-play'),
              want: Number(root.querySelector('.ma-give-num')?.textContent ?? 0),
              dots: root.querySelectorAll('.ma-give-dots i').length,
              slots: slots.length,
              filled: slots.filter((e) => e.classList.contains('is-full')).length,
              free: things.filter((e) => !taken(e)).map(c).filter(Boolean) as { x: number; y: number }[],
              taken: things.filter(taken).map(c).filter(Boolean) as { x: number; y: number }[],
              done: c(root.querySelector('.ma-give-done')),
              extra: root.querySelectorAll('.is-extra').length,
              demo: !!document.querySelector('[data-demo="1"]'),
              glad: !!root.querySelector('.ma-give-done.is-done'),
            }
          })
        type St = NonNullable<Awaited<ReturnType<typeof st>>>
        const until = async (pred: (s: St) => boolean, ms: number) => {
          const end = Date.now() + ms
          while (Date.now() < end) {
            const s = await st()
            if (s && pred(s)) return s
            await k.wait(150)
          }
          return null
        }

        // 1. 示範（第一次玩這種）：手在放的時候搶著點一個 → 示範收掉、那一下照常算（放進去 1 個）
        const demo = await until((s) => s.demo && s.free.length > 0, 25_000)
        c.outcome(`${title}：第一次玩先示範（熟練前不考）`, !!demo, demo ? '' : '沒有看到示範')
        if (!demo) await c.once(`${play}-no-demo`, '困惑', `第一次玩${title}沒有先示範`, '')
        const first = await st()
        const mute = !!first && first.want === N && first.dots === N && first.slots === N
        c.outcome(`${title}：靜音也看得懂（大數字、點點、${play === 'train' ? '車廂' : '洞'}都是 ${N} 個）`, mute, JSON.stringify(first && { want: first.want, dots: first.dots, slots: first.slots }))
        if (!mute) await c.once(`${play}-mute`, '困惑', `${title}看不出要幾個（數字、點點、位置數不一樣）`, JSON.stringify(first))
        if (demo) {
          k.behavior = '示範時搶著點'
          await k.wait(600)
          const s0 = (await st())!
          const target = s0.free[s0.free.length - 1]
          if (target) await k.tap(target, '搶點一個')
          const after = await until((s) => !s.demo, 3000)
          await k.wait(500)
          const s1 = await st()
          const ok = !!after && !!s1 && s1.filled === 1
          c.outcome(`${title}：示範時搶點 → 示範收掉、放進 1 個`, ok, JSON.stringify(s1 && { demo: s1.demo, filled: s1.filled }))
          if (!ok) await c.once(`${play}-grab`, '困惑', `${title}示範時搶點，示範沒收掉或那一下沒算`, JSON.stringify(s1))
        }

        // 2. 連點同一個：放進去、拿出來，不會亂（位置數不超過 N、沒有卡住）
        k.behavior = '連點同一個'
        let s = await until((s) => !s.demo && s.free.length > 0, 10_000)
        if (s) {
          await k.spam(s.free[0], 5, '連點同一個')
          await k.wait(700)
          s = (await st())!
          c.outcome(`${title}：連點同一個不會亂`, s.filled <= N, `放了 ${s.filled} 個`)
          if (s.filled > N) await c.once(`${play}-spam`, '困惑', `${title}連點以後放了超過 ${N} 個`, JSON.stringify(s))
        }

        // 3. 手掌壓（多指）：只算第一根手指，最多多放一個
        k.behavior = '手掌壓在東西上'
        s = (await st())!
        if (s.free.length >= 2) {
          const before = s.filled
          await k.palm(s.free.slice(0, 3), 400)
          await k.wait(700)
          s = (await st())!
          const ok = Math.abs(s.filled - before) <= 1
          c.outcome(`${title}：多指只算一根手指`, ok, `${before} → ${s.filled}`)
          if (!ok) await c.once(`${play}-palm`, '困惑', `${title}手掌一壓放了好幾個`, `${before} → ${s.filled}`)
        }

        // 4. 拖到一半放手（touchcancel）：不會卡住，之後照樣點得動
        k.behavior = '拖到一半放手'
        s = (await st())!
        if (s.free[0]) {
          const a = s.free[0]
          await k.drag([a, { x: a.x + 80, y: a.y + 60 }, { x: a.x + 160, y: a.y + 120 }], { cancel: true, label: '拖到一半手指滑走' })
          await k.wait(700)
          s = (await st())!
          c.outcome(`${title}：拖到一半放手不會亂`, s.filled <= N, `放了 ${s.filled} 個`)
        }

        // 5. 返回：回首頁；再進來同一種玩法、接著上這一段（同一天不換玩法）
        k.behavior = '上到一半按返回'
        const h = await homeButton(page)
        if (h) await pressBack(k, h)
        const live = await waitLive(page, (l) => l === 'home', 4000)
        c.outcome(`${title}：上到一半按返回 → 首頁`, live === 'home', `到 ${live}`)
        if (live !== 'home') await c.once(`${play}-back`, '無法返回', `${title}上到一半按返回沒有回首頁`, `停在 ${live}`)
        await k.wait(800)
        if (!(await enter(k, c))) return
        const again = await until((s) => s.free.length > 0, 30_000)
        const part = await partNow(page)
        c.outcome(`${title}：再進來還是同一種玩法、接著上`, !!again && again.play === play && part === 'give', `${part}，${again?.play}`)
        if (!again || again.play !== play || part !== 'give') await c.once(`${play}-resume`, '困惑', `${title}上到一半離開，再進來換了玩法或沒接著上`, `${part}，${again?.play}`)
        await until((s) => !s.demo, 25_000)

        // 6. 空的就按勾勾：不算錯、不記錄，再說一次要幾個（放了東西的話先全部拿出來）
        k.behavior = '空的就按勾勾'
        for (let i = 0; i < 8; i++) {
          s = (await st())!
          if (!s.taken.length) break
          await k.tap(s.taken[0], '拿出來')
          await k.wait(500)
        }
        s = (await st())!
        if (s.done && s.filled === 0) {
          await k.tap(s.done, '空的按勾勾')
          await k.wait(1500)
        }
        // 示範看完會記一筆教學（teach），那不是作答
        const rows0 = (await attempts(page)).filter((a) => a.game === `m-${play}` && a.phase !== 'teach')
        c.outcome(`${title}：空的按勾勾不記錄`, rows0.length === 0, `${rows0.length} 筆`)
        if (rows0.length) await c.once(`${play}-empty`, '誤記作答', `${title}空的按勾勾就記了作答`, JSON.stringify(rows0))

        // 7. 發呆：15 秒重說一次要幾個、30 秒手出來指下一步，之後照樣點得動
        if (!lite) {
          k.behavior = '發呆'
          const t0 = await page.evaluate(() => performance.now())
          let hand = false
          const end = Date.now() + 34_000
          while (Date.now() < end) {
            if (await page.evaluate(() => !!document.querySelector('.ma-load .demo-hand'))) hand = true
            await k.wait(500)
          }
          const vs = (await linesSince(page, t0)).map((v) => Math.round((v.t - t0) / 1000))
          const ok = vs.some((t) => t >= 12 && t <= 18) && hand
          c.outcome(`${title}：發呆時重說、手出來指`, ok, `語音 ${vs.join('s ')}s；手${hand ? '有' : '沒有'}`)
          if (!ok) await c.once(`${play}-idle`, '困惑', `${title}發呆時沒有重說或沒有手來指`, `語音 ${vs.join('、')} 秒；手${hand ? '有' : '沒有'}`)
        }

        // 8. 放夠；小火車再多拿一個（搖一搖、不會多坐一個）；按勾勾：火車開走／花長大，記成 give:N
        k.behavior = '放夠、按勾勾'
        for (let i = 0; i < 12; i++) {
          s = (await st())!
          if (s.filled >= N || !s.free.length) break
          await k.tap(s.free[0], '放一個')
          await k.wait(600)
        }
        s = (await st())!
        if (play === 'train' && s.free.length) {
          await k.tap(s.free[0], '坐滿了還拿一個')
          await k.wait(300)
          const x = (await st())!
          const ok = x.filled === N && x.extra === 1
          c.outcome('小火車：坐滿了還拿 → 搖一搖、不會多坐', ok, `坐了 ${x.filled}，搖 ${x.extra}`)
          if (!ok) await c.once('train-over', '困惑', '小火車坐滿了還拿，看不出多了', JSON.stringify(x))
          await k.wait(1400)
          s = (await st())!
        }
        c.outcome(`${title}：放夠了`, s.filled === N, `放了 ${s.filled}`)
        if (s.done) await k.tap(s.done, '按勾勾')
        const fin = await until((s) => s.glad, 4000)
        c.outcome(`${title}：按勾勾 → 完成（勾勾變綠）`, !!fin, '')
        if (!fin) await c.once(`${play}-done`, '卡死', `${title}放夠了按勾勾沒有完成`, JSON.stringify(await st()))
        await k.wait(1500)
        const recs = await page.evaluate(
          () =>
            new Promise<{ game: string; skill: string; options: string[]; phase: string; ok: boolean }[]>((res) => {
              const rq = indexedDB.open('dodo-adventure')
              rq.onsuccess = () => {
                const g = rq.result.transaction('attempts').objectStore('attempts').getAll()
                g.onsuccess = () => {
                  rq.result.close()
                  res((g.result as { game: string; skill: string; options: string[]; phase: string; firstTryCorrect: boolean }[]).map((a) => ({ game: a.game, skill: a.skill, options: a.options, phase: a.phase, ok: a.firstTryCorrect })))
                }
              }
            }),
        )
        const mine = recs.filter((r) => r.game === `m-${play}` && r.phase !== 'teach')
        const r0 = mine[0]
        // 示範過、又被手指過（發呆）：記成一起練（guided），不計入熟練（熟練前不考）
        const recOk = mine.length === 1 && r0.skill === `give:${N}` && r0.options.join(',') === '0,1,2,3,4,5' && r0.phase === 'guided'
        c.outcome(`${title}：記成一筆 give:${N}、選項跟拿給波波一樣、示範過記成一起練`, recOk, JSON.stringify(mine))
        if (!recOk) await c.once(`${play}-record`, '誤記作答', `${title}的作答紀錄不對`, JSON.stringify(mine), false)

        // 9. 往下一段（比多少）走得到
        k.behavior = '等下一段'
        const next = await page
          .waitForFunction(() => [...document.querySelectorAll('[data-lesson-part]')].pop()?.getAttribute('data-lesson-part') === 'game', null, { timeout: 30_000 })
          .then(() => true)
          .catch(() => false)
        c.outcome(`${title}：做完往下一段（比多少）`, next, `停在 ${await partNow(page)}`)
        if (!next) await c.once(`${play}-next`, '卡死', `${title}做完沒有往下一段`, `停在 ${await partNow(page)}`)
        await checkDoubleRecords(k, c)
        await c.flush()
      } finally {
        await c.flush().catch(() => {})
        finish(k, c, title)
      }
    })
  }
})

// ── 4 歲內容（T-150 M，src/lessons/math/stage4.ts）：門開了才有一眼看出（小遊戲）、數字小路（開場） ─────────────

/** 寫一個 kv（數學 4 歲內容的門 lesson.math.stage4） */
const putKV = (page: Page, key: string, value: unknown) =>
  page.evaluate(
    ({ key, value }) =>
      new Promise<void>((res) => {
        const rq = indexedDB.open('dodo-adventure')
        rq.onsuccess = () => {
          const db = rq.result
          const g = db.transaction('kv', 'readwrite').objectStore('kv').put({ key, value })
          g.onsuccess = () => {
            db.close()
            res()
          }
          g.onerror = () => res()
        }
        rq.onerror = () => res()
      }),
    { key, value },
  )
const getKV4 = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ sub?: { level: number; demoed?: boolean } } | null>((res) => {
        const rq = indexedDB.open('dodo-adventure')
        rq.onsuccess = () => {
          const db = rq.result
          const g = db.transaction('kv').objectStore('kv').get('lesson.math.stage4')
          g.onsuccess = () => {
            db.close()
            res((g.result as { value?: { sub?: { level: number; demoed?: boolean } } } | undefined)?.value ?? null)
          }
          g.onerror = () => res(null)
        }
        rq.onerror = () => res(null)
      }),
  )
/** 一眼看出的作答（skill sub:N） */
const subRecs = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ phase: string; skill: string; options: string[]; first: boolean; level: number }[]>((res) => {
        const rq = indexedDB.open('dodo-adventure')
        rq.onsuccess = () => {
          const db = rq.result
          const g = db.transaction('attempts').objectStore('attempts').getAll()
          g.onsuccess = () => {
            db.close()
            type A = { phase?: string; skill: string; options?: string[]; firstTryCorrect: boolean; level: number }
            res((g.result as A[]).filter((a) => a.skill.startsWith('sub:')).map((a) => ({ phase: a.phase ?? 'quiz', skill: a.skill, options: a.options ?? [], first: a.firstTryCorrect, level: a.level })))
          }
          g.onerror = () => res([])
        }
        rq.onerror = () => res([])
      }),
  )

/** 門開著（開了很久，不是剛開）：一眼看出（第幾級、示範過沒）、數字小路 */
async function open4(page: Page, o: { sub?: { level: number; demoed: boolean }; path?: boolean; warm?: string; game?: string }) {
  await putKV(page, 'stage4.paused.math', false)
  const kv: Record<string, unknown> = { firm: true }
  if (o.sub) Object.assign(kv, { 'math-sub': { opened: '2026-01-01' }, sub: { level: o.sub.level, since: 0, demoed: o.sub.demoed } })
  if (o.sub && o.sub.level >= 3) kv['math-sub45'] = { opened: '2026-01-02' }
  if (o.path) kv['math-path'] = { opened: '2026-01-01' }
  await putKV(page, 'lesson.math.stage4', kv)
  await page.evaluate(
    ({ warm, game }) => {
      if (warm) localStorage.setItem('dodo:variety:math.warm', warm)
      if (game) localStorage.setItem('dodo:variety:math.game', game)
    },
    { warm: o.warm, game: o.game },
  )
}

/** 一眼看出現在的樣子 */
const subNow = (page: Page) =>
  page.evaluate(() => {
    const sc = [...document.querySelectorAll<HTMLElement>('.scene')].filter((e) => !e.inert).pop()
    const w = sc?.querySelector('[data-sub]')
    const box = (e: Element | null | undefined) => {
      if (!e) return null
      const b = e.getBoundingClientRect()
      return b.width > 4 ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null
    }
    return {
      on: !!w,
      n: Number(w?.getAttribute('data-sub') ?? 0),
      ask: w?.hasAttribute('data-sub-ask') ?? false,
      cloth: w?.querySelector('[data-sub-cloth]')?.getAttribute('data-sub-cloth') ?? null,
      board: box(w?.querySelector('.ma-sub-board')),
      right: box(w?.querySelector('.ma-tile[data-answer]')),
      wrong: box(w?.querySelector('.ma-tile:not([data-answer])')),
      tiles: w?.querySelectorAll('.ma-tile').length ?? 0,
      stage: [...(sc?.querySelectorAll('[data-game-stage]') ?? [])].pop()?.getAttribute('data-game-stage') ?? null,
    }
  })

/** 數字小路現在的樣子 */
const pathNow = (page: Page) =>
  page.evaluate(() => {
    const sc = [...document.querySelectorAll<HTMLElement>('.scene')].filter((e) => !e.inert).pop()
    const w = sc?.querySelector('.ma-path')
    const box = (e: Element | null | undefined) => {
      if (!e) return null
      const b = e.getBoundingClientRect()
      return b.width > 4 ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null
    }
    return {
      on: !!w,
      pos: Number(w?.getAttribute('data-path-pos') ?? -1),
      left: Number(w?.getAttribute('data-path-left') ?? -1),
      rolling: w?.hasAttribute('data-path-rolling') ?? false,
      done: w?.hasAttribute('data-path-done') ?? false,
      dino: box(w?.querySelector('.ma-path-dino')),
      die: box(w?.querySelector('.ma-path-die')),
      empty: box(w?.querySelector('.ma-path-cell[data-cell="10"]')),
    }
  })

/** 點大箭頭往下，直到某一段（這幾個測試自己點，autoNext 關掉） */
async function toPart(k: Toddler, want: string, tries = 60) {
  for (let i = 0; i < tries; i++) {
    if ((await partNow(k.page)) === want) return true
    const arrow = await nextArrow(k.page)
    if (arrow) await k.tap(arrow, '下一步')
    await k.wait(500)
  }
  return (await partNow(k.page)) === want
}

/** 進度直接放在小遊戲（同一天上到一半）：今天的數字 n */
const atGame = async (page: Page, n: number) =>
  setMath(page, { next: n, firm: true, day: await today(page), n, mode: 'new', max: n, part: 3, pv: 2, partId: 'game', asked: 0, missed: 0 })

/** 按返回：1 步回首頁 */
async function backHome(k: Toddler, c: Checker, ctx: string) {
  const h = await homeButton(k.page)
  if (h) await pressBack(k, h)
  const live = await waitLive(k.page, (l) => l === 'home', 4000)
  c.outcome(`${ctx}按返回 → 首頁`, live === 'home', `到 ${live}`)
  if (live !== 'home') await c.once(`back:${ctx}`, '無法返回', `${ctx}按返回沒有回首頁`, `停在 ${live}`)
  return live === 'home'
}

test.describe('數學課 4 歲內容（T-150 M）', () => {
  test('一眼看出第一次：閃的時候亂點、多指，搶在示範時點，記成一起練；1 步回首頁', async ({ page }, info) => {
    test.skip(!want())
    test.setTimeout(4 * 60_000)
    const { k, c, n: seedN } = await setup(page, info, '4歲-一眼看出示範', false, false, 'give', 'hop')
    const n = 3 + (seedN % 6)
    await atGame(page, n)
    await open4(page, { sub: { level: 2, demoed: false }, game: 'dots+balloon' })
    try {
      if (!(await enter(k, c, true))) return
      const ok = await toPart(k, 'game')
      if (!ok) return void (await c.once('to-game', '卡死', '開場之後沒有到小遊戲', `${await partNow(page)}`))
      let s = await subNow(page)
      c.outcome('小遊戲第一題是一眼看出', s.on && s.stage === 'dots', `${s.stage}`)
      if (!s.on) return void (await c.once('sub-on', '困惑', '門開了，小遊戲沒有出一眼看出', `${s.stage}`))
      await audit(k, c, '數學課 一眼看出（閃）')
      // 閃的時候：連點板子、兩指一起壓，不會怎樣、不記作答
      k.behavior = '閃的時候亂點'
      if (s.board) {
        await k.spam(s.board, 4, '連點板子')
        await k.twoFinger([s.board], { x: s.board.x + 120, y: s.board.y + 160 }, 300)
      }
      c.outcome('閃的時候點了不記作答', (await subRecs(page)).length === 0, '')
      // 示範中搶著點
      await page.waitForFunction(() => !!document.querySelector('[data-sub-ask]'), null, { timeout: 8000 }).catch(() => {})
      await audit(k, c, '數學課 一眼看出（問）')
      k.behavior = '搶在示範時點'
      await grabDuringTeach(k, c, LESSON)
      for (let i = 0; i < 12; i++) {
        s = await subNow(page)
        if ((await subRecs(page)).length) break
        const t = i === 0 ? s.wrong : s.right
        if (t) await k.tap(t, i === 0 ? '點錯的' : '點對的')
        await k.wait(900)
      }
      const recs = await subRecs(page)
      const recOk = recs.length === 1 && recs[0].phase === 'guided' && recs[0].skill === `sub:${s.n}` && recs[0].options.length === 3
      c.outcome('第一次記一筆一起練（guided、3 選 1）', recOk, JSON.stringify(recs))
      if (!recOk) await c.once('sub-guided', '誤記作答', '一眼看出第一次（示範）的紀錄不對', JSON.stringify(recs), false)
      const arrow = await page.waitForFunction(() => !!document.querySelector('[data-next-step]'), null, { timeout: 15_000 }).then(() => true).catch(() => false)
      c.outcome('數完停著等大箭頭', arrow, '')
      if (!arrow) await c.once('sub-arrow', '卡死', '一眼看出答完沒有出大箭頭', '')
      const kv = await getKV4(page)
      c.outcome('示範過記下來', kv?.sub?.demoed === true, JSON.stringify(kv?.sub))
      await backHome(k, c, '一眼看出答完')
      await checkDoubleRecords(k, c)
      await c.flush()
    } finally {
      finish(k, c, '4歲-一眼看出示範')
    }
  })

  test('一眼看出（第 1 級 2 選 1）：蓋著點板子不掀開、點錯掀開布、連點只記一筆、下一步到氣球', async ({ page }, info) => {
    test.skip(!want())
    test.setTimeout(4 * 60_000)
    const { k, c, n: seedN } = await setup(page, info, '4歲-一眼看出', false, false, 'give', 'hop')
    const n = 3 + (seedN % 6)
    await atGame(page, n)
    await open4(page, { sub: { level: 1, demoed: true }, game: 'dots+balloon' })
    try {
      if (!(await enter(k, c))) return
      if (!(await toPart(k, 'game'))) return void (await c.once('to-game', '卡死', '開場之後沒有到小遊戲', `${await partNow(page)}`))
      await page.waitForFunction(() => document.querySelector('[data-sub-cloth]')?.getAttribute('data-sub-cloth') === 'cover' && !!document.querySelector('[data-sub-ask]'), null, { timeout: 10_000 }).catch(() => {})
      let s = await subNow(page)
      c.outcome('閃完蓋起來、出題', s.cloth === 'cover' && s.ask, `${s.cloth} ${s.ask}`)
      c.outcome('第 1 級是 2 選 1', s.tiles === 2, `${s.tiles} 張`)
      // 蓋著點板子：不會掀開
      k.behavior = '蓋著點布'
      if (s.board) await k.spam(s.board, 3, '點布')
      await k.wait(400)
      s = await subNow(page)
      c.outcome('蓋著點布不會掀開', s.cloth === 'cover', `${s.cloth}`)
      if (s.cloth !== 'cover') await c.once('cloth', '困惑', '布蓋著的時候點布就掀開了（可以偷看）', `${s.cloth}`)
      // 發呆一下
      await k.wait(5000, '發呆')
      // 點錯：布掀開
      k.behavior = '點錯'
      if (s.wrong) await k.tap(s.wrong, '點錯的')
      await k.wait(700)
      s = await subNow(page)
      c.outcome('點錯布掀開', s.cloth === 'open', `${s.cloth}`)
      // 連點對的：只記一筆，不是第一次就對
      k.behavior = '連點對的'
      await k.wait(1500)
      if (s.right) await k.spam(s.right, 5, '連點對的')
      await page.waitForFunction(() => !!document.querySelector('[data-next-step]'), null, { timeout: 15_000 }).catch(() => {})
      const recs = await subRecs(page)
      const recOk = recs.length === 1 && recs[0].phase === 'quiz' && recs[0].first === false && recs[0].options.length === 2 && recs[0].level === 1
      c.outcome('只記一筆 sub:N（點錯過：不是第一次就對）', recOk, JSON.stringify(recs))
      if (!recOk) await c.once('sub-rec', '誤記作答', '一眼看出的紀錄不對', JSON.stringify(recs), false)
      // 大箭頭 → 氣球
      let balloon = false
      for (let i = 0; i < 4 && !balloon; i++) {
        const a = await nextArrow(page)
        if (a) await k.tap(a, '下一步')
        balloon = await page.waitForFunction(() => [...document.querySelectorAll('[data-game-stage]')].pop()?.getAttribute('data-game-stage') === 'balloon', null, { timeout: 3000 }).then(() => true).catch(() => false)
      }
      c.outcome('下一步到氣球', balloon, `${(await subNow(page)).stage}`)
      if (!balloon) await c.once('sub-next', '卡死', '一眼看出答完點下一步沒有到氣球', '')
      await backHome(k, c, '氣球')
      await checkDoubleRecords(k, c)
      await c.flush()
    } finally {
      finish(k, c, '4歲-一眼看出')
    }
  })

  test('數字小路：沒擲就點小恐龍、擲的時候連點、連點小恐龍不會走超過、走到一半返回、走到 10 就停、只記一筆教學', async ({ page }, info) => {
    test.skip(!want())
    test.setTimeout(6 * 60_000)
    const { k, c } = await setup(page, info, '4歲-數字小路', false, false, 'give', 'hop')
    await open4(page, { path: true, warm: 'path' })
    try {
      if (!(await enter(k, c, true))) return
      let ok = await toPart(k, 'warm')
      let p = await pathNow(page)
      c.outcome('開場是數字小路', ok && p.on, `${await partNow(page)}`)
      if (!p.on) return void (await c.once('path-on', '困惑', '門開了、輪到數字小路，開場沒有出來', `${await partNow(page)}`))
      await audit(k, c, '數學課 數字小路')
      const before = (await records(page)).length
      // 還沒擲就點小恐龍：不走
      k.behavior = '沒擲就點小恐龍'
      await k.wait(800)
      if (p.dino) await k.spam(p.dino, 3, '點小恐龍')
      await k.wait(300)
      p = await pathNow(page)
      c.outcome('沒擲骰子點小恐龍不會走', p.pos === 0, `${p.pos}`)
      // 擲（說話的時候搶著點），轉的時候連點骰子：只擲一次
      k.behavior = '擲的時候連點'
      if (p.die) await k.spam(p.die, 5, '連點骰子')
      await page.waitForFunction(() => !document.querySelector('[data-path-rolling]'), null, { timeout: 4000 }).catch(() => {})
      await k.wait(200)
      p = await pathNow(page)
      c.outcome('擲出 1 或 2', p.left === 1 || p.left === 2, `left ${p.left}`)
      // 連點小恐龍、多指：走的格數不超過骰子點數
      k.behavior = '連點小恐龍'
      const left0 = p.left
      if (p.dino) {
        await k.spam(p.dino, 6, '連點小恐龍')
        await k.twoFinger([p.dino], p.empty ?? p.dino, 200)
      }
      await k.wait(800)
      if (p.dino) await k.spam(p.dino, 4, '再連點')
      await k.wait(400)
      p = await pathNow(page)
      c.outcome(`走的格數不超過骰子（${left0}）`, p.pos <= left0 && p.pos >= 0, `走到 ${p.pos}`)
      if (p.pos > left0) await c.once('path-over', '誤記作答', '數字小路走超過骰子的點數', `骰子 ${left0}，走到 ${p.pos}`)
      // 走到一半按返回：回首頁；再進來從頭
      if (!(await backHome(k, c, '數字小路走到一半'))) return
      await k.wait(1200)
      if (!(await enter(k, c))) return
      ok = await toPart(k, 'warm')
      p = await pathNow(page)
      c.outcome('再進來從起點開始', ok && p.on && p.pos === 0, `${p.pos}`)
      // 走到 10：一直點（偶爾發呆讓手出來）
      k.behavior = '走到 10'
      for (let i = 0; i < 80; i++) {
        p = await pathNow(page)
        if (p.done || !p.on) break
        if (p.rolling) {
          await k.wait(300)
          continue
        }
        const t = p.left > 0 ? p.dino : p.die
        if (t) await k.tap(t, p.left > 0 ? '點小恐龍' : '點骰子')
        await k.wait(p.left > 0 ? 750 : 1300)
        if (i === 6) await k.wait(7500, '發呆')
      }
      p = await pathNow(page)
      c.outcome('走到 10 就停', p.done && p.pos === 10, `走到 ${p.pos}`)
      if (!p.done) return void (await c.once('path-done', '卡死', '數字小路走不到 10', `走到 ${p.pos}`))
      if (p.dino) await k.spam(p.dino, 4, '走完還一直點')
      await k.wait(500)
      c.outcome('走完多點不會再走', (await pathNow(page)).pos === 10, '')
      const arrow = await page.waitForFunction(() => !!document.querySelector('[data-next-step]'), null, { timeout: 15_000 }).then(() => true).catch(() => false)
      c.outcome('走完停著等大箭頭', arrow, '')
      if (!arrow) await c.once('path-arrow', '卡死', '數字小路走完沒有出大箭頭', '')
      const recs = (await records(page)).slice(before)
      const recOk = recs.length === 1 && recs[0].phase === 'teach' && recs[0].skill === 'warm:path'
      c.outcome('只記一筆教學 warm:path', recOk, JSON.stringify(recs.map((a) => [a.game, a.phase, a.skill])))
      if (!recOk) await c.once('path-rec', '誤記作答', '數字小路記了作答，或沒記教學', JSON.stringify(recs.map((a) => [a.game, a.phase, a.skill])), false)
      const counting = await toPart(k, 'count', 8)
      c.outcome('點大箭頭 → 數數', counting, `${await partNow(page)}`)
      if (!counting) await c.once('path-next', '卡死', '數字小路走完點大箭頭沒有到數數', `${await partNow(page)}`)
      await checkDoubleRecords(k, c)
      await c.flush()
    } finally {
      finish(k, c, '4歲-數字小路')
    }
  })

  test('4 歲內容開著上完一堂：連點門、亂點、連點、示範時搶著點', async ({ page }, info) => {
    test.skip(!want())
    test.setTimeout(14 * 60_000)
    const { k, c, n: seedN } = await setup(page, info, '4歲-上完一堂')
    const n = 3 + (seedN % 6)
    await setMath(page, { next: n, firm: true })
    await open4(page, { sub: { level: 3, demoed: false }, path: true, warm: 'path', game: 'boat+dots' })
    try {
      if (!(await enter(k, c, true))) return
      await grabDuringTeach(k, c, LESSON)
      const seen = new Set<string>()
      const done = await play(k, c, async () => lessonEnd(page), { seen, budget: 9 * 60_000 })
      c.outcome('上完一堂', done, [...seen].filter((s) => !s.startsWith('grab:')).join(' → '))
      const all = await records(page)
      const warms = all.filter((a) => a.game.startsWith('m-warm-'))
      c.outcome('開場只記一筆 warm:path', !done || (warms.length === 1 && warms[0].skill === 'warm:path'), JSON.stringify(warms.map((a) => [a.phase, a.skill])))
      const subs = await subRecs(page)
      const subOk = subs.length === 1 && subs[0].options.length === 3
      c.outcome('小遊戲記一筆一眼看出（3 選 1）', !done || subOk, JSON.stringify(subs))
      if (done && !subOk) await c.once('sub-lesson', '誤記作答', '4 歲內容開著上完一堂，一眼看出的紀錄不對', JSON.stringify(subs), false)
      await checkDoubleRecords(k, c)
      await c.flush()
    } finally {
      finish(k, c, '4歲-上完一堂')
    }
  })
})
