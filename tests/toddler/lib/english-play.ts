// 英文課選擇題新玩法（T-127：泡泡、餵豆豆）兩個 spec 共用的小工具：開 App、固定今天的玩法、直接從選擇題開始。
// T-174 A3：選擇題變成新骨架的「玩一玩」（data-phase="play"），後面接做出來（字母迷宮／積木框）、星星挑戰題、寫寫看；
// 這裡加了做出來、挑戰題的小工具（doMake、doStar），lesson-english.spec 走完一課也用。
import { expect, type Page, type TestInfo } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { attempts, boot } from './app'
import { Toddler, hashSeed } from './toddler'
import { Checker, doorAt, toHome, waitLive } from './flows'

const BASE_SEED = Number(process.env.TODDLER_SEED || 20261029)
const only = (process.env.TODDLER_GAMES ?? '').split(',').map((s) => s.trim()).filter(Boolean)
/** 跟 lesson-english.spec 用同一個名稱（--changed 改到英文課就跑） */
export const want = () => !only.length || only.includes('lesson-english')
export const LIVE = 'lesson-english'
export type Pt = { x: number; y: number }

/** 新骨架的段落（T-174 A3）；'quiz' 是舊的名字，當作 'play' */
export type EnStage = 'play' | 'make' | 'star' | 'write' | 'quiz'

/**
 * 開 App，固定選擇題的玩法（quiz），英文進度直接放到 stage（今天、還沒上完）。
 * 今天的世界固定成農場（截圖、版面每次一樣）。
 * T-174 A3：進度寫成新的格式（pv 2，段落照名字接回去）；make 可以固定做出來是字母迷宮還是積木框
 * （積木框只有直線的字母 E、F、H、I、L、T 才出得了，不然一律字母迷宮）；letter 可以固定今天的字母。
 */
export async function setup(
  page: Page,
  info: TestInfo,
  name: string,
  opts: { quiz?: 'cards' | 'bubbles' | 'feed' | 'flip'; stage: EnStage; make?: 'maze' | 'frame'; letter?: string },
) {
  const seed = hashSeed(BASE_SEED, 'lesson-english', name, info.project.name)
  const k = new Toddler(page, info, seed, info.project.name)
  const c = new Checker(k, page)
  k.where = `英文課／${name}`
  await page.addInitScript(
    ({ quiz, make }) => {
      localStorage.setItem('dodo:world', 'farm')
      if (quiz) localStorage.setItem('dodo:en-quiz', quiz)
      if (make) localStorage.setItem('dodo:variety:english.make', make)
    },
    { quiz: opts.quiz ?? null, make: opts.make ?? null },
  )
  await boot(page, seed, { to: 'home' })
  await k.init()
  await page.evaluate(
    ({ stage, L }) =>
      new Promise<void>((res) => {
        const d = new Date()
        const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
        const rq = indexedDB.open('dodo-adventure')
        rq.onsuccess = () => {
          const tx = rq.result.transaction('kv', 'readwrite')
          tx.objectStore('kv').put({ key: 'lesson.english', value: { idx: 0, date: today, done: false, good: false, stage, round: 0, pv: 2, ...(L ? { L } : {}) } })
          tx.oncomplete = () => {
            rq.result.close()
            res()
          }
        }
      }),
    { stage: opts.stage === 'quiz' ? 'play' : opts.stage, L: opts.letter ?? null },
  )
  return { k, c, seed }
}

/** 從首頁點英文課的門 */
export async function enter(k: Toddler, c: Checker) {
  if (!(await toHome(k, c))) return false
  const door = await doorAt(k.page, 'english')
  if (!door) return false
  await k.tap(door, '英文字母的門')
  const live = await waitLive(k.page, (l) => l === LIVE, 6000)
  if (live !== LIVE) await c.once('enter', '卡死', `點英文字母的門沒有進到英文課（停在 ${live}）`, '')
  return live === LIVE
}

export const stageOf = (page: Page) => page.evaluate(() => document.querySelector('.en-lesson')?.getAttribute('data-phase') ?? null)

/** 選擇題現在的樣子：要找哪一張（看豆豆頭上泡泡亮的那個）、每張選項的中心、狀態 */
export const quizNow = (page: Page) =>
  page.evaluate(() => {
    const box = document.querySelector('.en-options:not([data-accepting="false"])') ?? document.querySelector('.en-options')
    if (!box) return null
    // 字母題：泡泡裡亮的那個字母；聽字找圖（T-147）：泡泡上的 data-word（選項的 aria-label 是字的 id）
    // 挑戰題小寫找大寫（T-174 A3）：泡泡裡是小寫，答案在 data-want
    const want =
      document.querySelector('.en-ask-in[data-word]')?.getAttribute('data-word') ??
      document.querySelector('.en-ask-in[data-want]')?.getAttribute('data-want') ??
      document.querySelector('.en-ask-in b.on')?.textContent?.trim() ??
      null
    const opts = [...box.querySelectorAll<HTMLElement>('.en-opt')].map((el) => {
      const r = el.getBoundingClientRect()
      return { label: el.getAttribute('aria-label') ?? '', x: r.left + r.width / 2, y: r.top + r.height / 2, cls: el.className, wait: el.classList.contains('is-wait') }
    })
    const dodo = document.querySelector('.en-feed-dodo')?.getBoundingClientRect()
    return {
      accepting: box.getAttribute('data-accepting') !== 'false',
      demo: box.classList.contains('is-demo') || !!document.querySelector('.en-quiz .demo-hand'),
      solved: box.classList.contains('is-solved'),
      // 聽完才算（T-173）：題目還在念，選項淡淡的、點了不算（Listen first!）
      listening: box.classList.contains('lg-listening'),
      want,
      opts,
      dodo: dodo ? { x: dodo.left + dodo.width * 0.4, y: dodo.top + dodo.height * 0.5 } : null,
    }
  })

type Quiz = NonNullable<Awaited<ReturnType<typeof quizNow>>>
/** 兩次量到的選項位置一樣（泡泡飄完、卡片進場完）：選項還在動的時候量到的座標，點下去時選項已經不在那裡 */
const still = (a: Quiz | null, b: Quiz) =>
  !!a && a.opts.length === b.opts.length && a.opts.every((o, i) => o.label === b.opts[i].label && Math.hypot(o.x - b.opts[i].x, o.y - b.opts[i].y) < 1.5)

/**
 * 等到可以作答（選項出來、收作答、題目念完、停好不動）；回傳那一刻的樣子。
 * 題目念完（T-173 聽完才算）：念完以前點的不算（豆豆說 Listen first! 再念一次），所以要等選項「醒來」（沒有 lg-listening）。
 * 停好不動（T-127 泡泡修正）：泡泡從下面飄上來要 1 秒多，那時候已經收作答了；以前在飄的途中量座標，
 * 點錯、連點都點在泡泡下面（差了飄上來的 260 px），對的那一顆一直沒點到 → 誤報「記了不只一筆」「做不完」。
 * noDemo：還要等示範的手收起來（第一題的示範）；點錯以後手會留在答案上等他點（T-116），那時候不用等
 */
export async function untilTurn(page: Page, ms = 20_000, noDemo = false) {
  const end = Date.now() + ms
  let last: Quiz | null = null
  while (Date.now() < end) {
    const q = await quizNow(page)
    const ready = q && q.accepting && !q.listening && (!noDemo || !q.demo) && !q.solved && q.opts.length && q.opts.every((o) => !o.wait)
    if (ready && still(last, q)) return q
    last = ready ? q : null
    await page.waitForTimeout(200)
  }
  return null
}

/** 這一題對的那一張、錯的那一張 */
export function pickOf(q: NonNullable<Awaited<ReturnType<typeof quizNow>>>) {
  const right = q.opts.find((o) => o.label === q.want) ?? null
  const wrong = q.opts.find((o) => o.label !== q.want) ?? null
  return { right, wrong }
}

/** 等示範的手出來、而且選項也出來了（示範時搶著點用）；回傳那一刻的樣子 */
export async function untilDemo(page: Page, ms = 15_000) {
  const end = Date.now() + ms
  let last: Quiz | null = null
  while (Date.now() < end) {
    const q = await quizNow(page)
    const ready = q && q.demo && !q.solved && q.opts.length && q.opts.every((o) => !o.wait)
    // 一樣要等選項停好（泡泡飄完）才量座標
    if (ready && still(last, q)) return q
    last = ready ? q : null
    await page.waitForTimeout(100)
  }
  return null
}

/** 這一堂寫進的作答紀錄（某個 game） */
export const recordsOf = async (page: Page, game: string) => (await attempts(page)).filter((a) => a.game === game)

/** 等到下課（晚安道別或挑貼紙出來） */
export async function untilEnd(page: Page, ms = 60_000) {
  return !!(await page.waitForSelector('.cheer-scrim', { timeout: ms }).catch(() => null))
}

/** 截圖：TODDLER_SHOTS=資料夾 時，tab1200 的畫面存下來（docs/T-127-截圖/） */
export async function shot(page: Page, info: TestInfo, name: string) {
  const dir = process.env.TODDLER_SHOTS
  if (!dir || info.project.name !== 'tab1200') return
  fs.mkdirSync(dir, { recursive: true })
  await page.screenshot({ path: path.join(dir, `${name}.png`) })
}

export function finish(k: Toddler, c: Checker, name: string) {
  k.save(`lesson-english-${name}`, { screen: `英文課／${name}`, base: BASE_SEED, outcomes: c.outcomes, stats: c.stats, rules: c.rules })
  const serious = k.findings.filter((f) => f.severity === '卡死' || f.severity === '無法返回' || f.severity === '誤記作答')
  expect.soft(serious.map((f) => `${f.severity}：${f.title}`), '嚴重問題').toEqual([])
  expect.soft(k.findings.length, `全部問題：${k.findings.map((f) => f.title).join(' | ')}`).toBe(0)
}

/** 等到這一段（.en-lesson 的 data-phase） */
export async function waitStage(page: Page, want: string, ms = 60_000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if ((await stageOf(page)) === want) return true
    await page.waitForTimeout(250)
  }
  return false
}

/** 等到玩一玩做完、往下走（做出來、挑戰題、寫寫看）；回傳到了哪一段 */
export async function untilPastPlay(page: Page, ms = 90_000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const st = await stageOf(page)
    if (st && st !== 'play') return st
    await page.waitForTimeout(250)
  }
  return null
}

/** 字母迷宮現在的樣子：還要撿的字母（格子中心）、還剩幾個、做完了沒 */
const mazeNow = (page: Page) =>
  page.evaluate(() => {
    const root = document.querySelector('.en-maze')
    if (!root) return null
    const tgt = root.getAttribute('data-target')
    const pts = [...root.querySelectorAll<HTMLElement>('.en-maze-letter')].map((e) => {
      const r = e.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, label: e.getAttribute('data-label') ?? '', cell: Number(e.getAttribute('data-cell')) }
    })
    return { target: tgt, left: Number(root.getAttribute('data-left')), done: root.getAttribute('data-done') === '1', want: pts.filter((p) => p.label === tgt), other: pts.filter((p) => p.label !== tgt) }
  })

/** 積木框現在的樣子：三個框、對的那一個、積木堆、放了幾塊 */
const frameNow = (page: Page) =>
  page.evaluate(() => {
    const root = document.querySelector('.en-frames')
    if (!root) return null
    const ctr = (e: Element | null) => {
      if (!e) return null
      const r = e.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    }
    const frames = [...root.querySelectorAll('.en-frame')].map((e) => ({ ...ctr(e)!, label: e.getAttribute('data-letter') ?? '', mine: e.getAttribute('data-answer') === '1', listening: e.classList.contains('lg-listening') }))
    return { picked: root.classList.contains('is-picked'), placed: Number(root.getAttribute('data-placed')), done: root.getAttribute('data-done') === '1', frames, pile: ctr(root.querySelector('.en-frame-pile')) }
  })

/**
 * 做出來（T-174 A3）：字母迷宮就一個一個點要撿的字母（wrongFirst：先點一次別的字母，看會不會晃一下、不撿）；
 * 積木框就先點錯的框一次（wrongFirst）、再點對的框，然後一直點積木堆直到蓋好。回傳有沒有做完（離開做出來）。
 */
export async function doMake(k: Toddler, c: Checker, wrongFirst = false) {
  const page = k.page
  if (!(await waitStage(page, 'make', 30_000))) return false
  await page.waitForSelector('.en-maze, .en-frames', { timeout: 10_000 }).catch(() => null)
  const end = Date.now() + 120_000
  let tried = false
  // 題目（Pick up every C! / Build the E!）念完才收；先等一下
  await page.waitForTimeout(2500)
  while (Date.now() < end && (await stageOf(page)) === 'make') {
    const m = await mazeNow(page)
    if (m) {
      if (m.done) {
        await page.waitForTimeout(500)
        continue
      }
      if (wrongFirst && !tried && m.other.length) {
        tried = true
        const o = m.other[0]
        const before = await mazeNow(page)
        await k.tap(o, `迷宮裡別的字母 ${o.label}`)
        await page.waitForTimeout(3500)
        const after = await mazeNow(page)
        c.outcome('迷宮：走到別的字母不撿', !!after && !!before && after.left === before.left, `還剩 ${before?.left} → ${after?.left}`)
        continue
      }
      const w = m.want[0]
      if (!w) {
        await page.waitForTimeout(400)
        continue
      }
      await k.tap(w, `迷宮裡的 ${w.label}`)
      await page.waitForTimeout(2200)
      continue
    }
    const f = await frameNow(page)
    if (f) {
      if (f.done) {
        await page.waitForTimeout(500)
        continue
      }
      if (!f.picked) {
        const wrong = f.frames.find((x) => !x.mine)
        const right = f.frames.find((x) => x.mine)
        if (f.frames.some((x) => x.listening)) {
          await page.waitForTimeout(300)
          continue
        }
        if (wrongFirst && !tried && wrong) {
          tried = true
          await k.tap(wrong, `錯的框 ${wrong.label}`)
          await page.waitForTimeout(1500)
          const g = await frameNow(page)
          c.outcome('積木框：點錯的框不會選走', !!g && !g.picked)
          continue
        }
        if (right) await k.tap(right, `對的框 ${right.label}`)
        await page.waitForTimeout(1800)
        continue
      }
      if (f.pile) await k.tap(f.pile, '積木堆')
      await page.waitForTimeout(700)
      continue
    }
    await page.waitForTimeout(300)
  }
  return (await stageOf(page)) !== 'make'
}

/** 星星挑戰題（T-174 A3）：等題目（不示範），點對的；wrongFirst 先點錯一次（Tricky! Let's look together.、手指答案）。回傳有沒有做完 */
export async function doStar(k: Toddler, c: Checker, wrongFirst = false) {
  const page = k.page
  const st = await stageOf(page)
  if (st === 'write') return true
  if (st !== 'star' && !(await waitStage(page, 'star', 30_000))) return (await stageOf(page)) === 'write'
  const q = await untilTurn(page, 30_000)
  if (!q) {
    await c.once('star-ask', '卡死', '挑戰題沒有出現可以點的選項', '')
    return false
  }
  const mark = await page.$('.en-star-mark')
  c.outcome('挑戰題旁邊有一顆星', !!mark)
  const { right, wrong } = pickOf(q)
  if (wrongFirst && wrong) {
    await k.tap(wrong, `挑戰題點錯 ${wrong.label}`)
    await page.waitForTimeout(3500)
  }
  const now = await untilTurn(page, 15_000)
  const r = (now && pickOf(now).right) ?? right
  if (r) await k.tap(r, `挑戰題答案 ${r.label}`)
  return waitStage(page, 'write', 30_000)
}
