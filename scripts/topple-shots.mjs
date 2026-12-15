// 恐龍推倒塔（T-185）的截圖和遮擋檢查：node scripts/topple-shots.mjs [輸出資料夾]
// 自己用 vite 的 API 開一個 dev server（不用另外開），Playwright 照三歲的操作蓋一座塔、按完成、點恐龍、看倒下來，
// 平板橫向 1200×786（一般推法、恐龍寶寶叫媽媽、打嗝、減少動態、蓋好按返回）和手機直式 390×844。
// 每個畫面量：恐龍、塔、返回鍵、陪玩小字、字幕、「再蓋一個／回首頁」有沒有互相蓋住，寫進 checks.json；有問題就以 1 結束。
// 預設寫到主 repo 的 docs/T-185/（worktree 裡的 docs/ 不會留下來）。
import fs from 'node:fs'
import path from 'node:path'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const OUT = path.resolve(process.argv[2] ?? path.join(process.cwd().replace(/[\\/]\.claude[\\/]worktrees[\\/][^\\/]+$/, ''), 'docs', 'T-185'))
fs.mkdirSync(OUT, { recursive: true })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

const server = await createServer({ server: { port: 5297, strictPort: false, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' })
await server.listen()
const URL = `${server.resolvedUrls.local[0]}`
console.log('dev server', URL)

/** 固定的「亂數」：r 是每次 Math.random 回傳的值（決定哪隻恐龍、有沒有驚喜） */
async function open(browser, viewport, { r = 0.5, memo = { recent: [], lastSurprise: false, rounds: 3 }, reduced = false } = {}) {
  const ctx = await browser.newContext({ viewport, reducedMotion: reduced ? 'reduce' : 'no-preference' })
  await ctx.addInitScript((v) => {
    Math.random = () => v
  }, r)
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(URL)
  await page.waitForSelector('.scene', { timeout: 60_000 })
  await page.evaluate(
    async ({ memo }) => {
      await new Promise((res, rej) => {
        const rq = indexedDB.open('dodo-adventure')
        rq.onerror = () => rej(rq.error)
        rq.onsuccess = () => {
          const tx = rq.result.transaction('kv', 'readwrite')
          const st = tx.objectStore('kv')
          st.put({ key: 'settings', value: { freePlay: 'always', eyeBreakEvery: 60, dailyMinutes: 120, defaultsV: 5 } })
          st.put({ key: 'blocks.topple', value: memo })
          tx.oncomplete = () => {
            rq.result.close()
            res()
          }
          tx.onerror = () => rej(tx.error)
        }
      })
      sessionStorage.setItem('dodo.resume', 'logic')
    },
    { memo },
  )
  await page.reload()
  await page.waitForSelector('[data-logic-pick]', { timeout: 60_000 })
  await wait(1200)
  return { page, ctx, errors }
}

async function tapEl(page, sel) {
  await page.locator(sel).first().waitFor({ timeout: 20_000 })
  await wait(300)
  const b = await page.locator(sel).first().boundingBox()
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
}

/** 進自由蓋，蓋一座 cols 欄、每欄 rows 層的塔（點積木拿起來、再點底板放） */
async function build(page, rows, cols = [0.35, 0.5]) {
  await tapEl(page, '[data-pick="blocks"]')
  await page.waitForSelector('[data-blocks-pick]')
  // 新畫面剛換上來的那一下會被防連點擋掉（ui/Scenes.tsx 的 Gate）：等一下再點
  await wait(1000)
  await tapEl(page, '[data-blocks-pick] [data-pick="free"]')
  await page.waitForSelector('[data-logic-game="blocks-free"]', { timeout: 15_000 }).catch(async (e) => {
    await shot(page, '_debug-進不去自由蓋')
    throw e
  })
  await wait(1200)
  const play = await page.locator('.bk-free .bk-play').boundingBox()
  const board = await page.evaluate(() => {
    const p = document.querySelector('.bk-free .bk-play').getBoundingClientRect()
    const chk = document.querySelector('.bk-free [aria-label="完成"]')?.getBoundingClientRect()
    const portrait = p.height > p.width * 1.05
    // 手機直式：底板在上面、整個寬；平板橫向：底板在左邊、完成鍵的左邊
    return { left: p.left, top: p.top, right: portrait ? p.right - 20 : (chk?.left ?? p.right) - 20, y: portrait ? chk.top - 40 : p.top + p.height * 0.5 }
  })
  const shapes = ['brick-2', 'brick-3', 'brick-1', 'brick-2', 'round-1', 'brick-4']
  const swatches = await page.locator('.bk-swatch').count()
  let k = 0
  for (let z = 0; z < rows; z++)
    for (const c of cols) {
      if (k % 2 === 0 && swatches) {
        const sw = page.locator('.bk-swatch').nth((k * 3) % swatches)
        const b = await sw.boundingBox()
        await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
      }
      const s = page.locator(`[data-shape="${shapes[k % shapes.length]}"]`).first()
      const sb = await s.boundingBox()
      await page.mouse.click(sb.x + sb.width / 2, sb.y + sb.height / 2)
      await wait(120)
      const x = board.left + (board.right - board.left) * c + ((z % 2) - 0.5) * 30
      await page.mouse.click(x, board.y)
      await wait(160)
      k++
    }
  // 放好了就放下手上的積木
  return Number(await page.locator('[data-logic-game="blocks-free"]').getAttribute('data-bricks'))
}

const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) })

/** 量畫面上的東西：哪些互相蓋住 */
async function measure(page) {
  return page.evaluate(() => {
    const r = (el) => {
      if (!el) return null
      const b = el.getBoundingClientRect()
      const st = getComputedStyle(el)
      if (!b.width || !b.height || st.visibility === 'hidden' || st.display === 'none' || Number(st.opacity) === 0) return null
      return { x: b.left, y: b.top, w: b.width, h: b.height }
    }
    const scene = [...document.querySelectorAll('.scene')].filter((e) => !e.inert).pop() ?? document
    const dinos = [...document.querySelectorAll('[data-topple-dino]')].map((e) => ({ tag: e.getAttribute('data-topple-dino'), box: r(e.querySelector('.tp-dino-art')) }))
    const bricks = [...document.querySelectorAll('.tp-brick')].map((e) => r(e)).filter(Boolean)
    const tower = bricks.length
      ? { x: Math.min(...bricks.map((b) => b.x)), y: Math.min(...bricks.map((b) => b.y)), w: Math.max(...bricks.map((b) => b.x + b.w)) - Math.min(...bricks.map((b) => b.x)), h: Math.max(...bricks.map((b) => b.y + b.h)) - Math.min(...bricks.map((b) => b.y)) }
      : null
    const sub = [...document.querySelectorAll('.subtitle')].map(r).filter(Boolean)
    return {
      vw: innerWidth,
      vh: innerHeight,
      phase: document.querySelector('[data-topple]')?.getAttribute('data-topple') ?? null,
      dinoId: document.querySelector('[data-topple-dino-id]')?.getAttribute('data-topple-dino-id') ?? null,
      surprise: document.querySelector('[data-topple-surprise]')?.getAttribute('data-topple-surprise') ?? null,
      dinos,
      tower,
      back: r(scene.querySelector('[data-back]')),
      hint: r(scene.querySelector('.coplay-hint')),
      subtitle: sub[0] ?? null,
      choices: [...document.querySelectorAll('[data-next]')].map((e) => ({ k: e.getAttribute('data-next'), box: r(e) })),
      // 恐龍正中間點下去，最上面是不是恐龍自己（沒有被別的東西蓋住）
      dinoOnTop: [...document.querySelectorAll('[data-topple-dino]')].map((e) => {
        const b = e.getBoundingClientRect()
        const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height * 0.55)
        return !!hit && e.contains(hit)
      }),
    }
  })
}

const overlap = (a, b, pad = 0) => !!a && !!b && a.x < b.x + b.w - pad && b.x < a.x + a.w - pad && a.y < b.y + b.h - pad && b.y < a.y + a.h - pad
const problems = []
const results = {}
function check(name, m, { choices = false } = {}) {
  const p = []
  for (const d of m.dinos) {
    if (!d.box) continue
    if (d.box.x < -1 || d.box.y < -1 || d.box.x + d.box.w > m.vw + 1 || d.box.y + d.box.h > m.vh + 1) p.push(`${d.tag} 恐龍超出畫面`)
    if (overlap(d.box, m.tower, 4)) p.push(`${d.tag} 恐龍蓋到塔`)
    if (overlap(d.box, m.back)) p.push(`${d.tag} 恐龍蓋到返回鍵`)
    if (overlap(d.box, m.hint)) p.push(`${d.tag} 恐龍蓋到陪玩小字`)
    if (overlap(d.box, m.subtitle, 6)) p.push(`${d.tag} 恐龍蓋到字幕`)
    if (choices) for (const c of m.choices) if (overlap(d.box, c.box)) p.push(`${d.tag} 恐龍蓋到 ${c.k}`)
  }
  if (overlap(m.tower, m.back)) p.push('塔蓋到返回鍵')
  if (m.dinoOnTop.some((x) => !x)) p.push('恐龍被別的東西蓋住，點不到')
  results[name] = { ...m, problems: p }
  for (const x of p) problems.push(`${name}：${x}`)
  console.log(`${p.length ? '✗' : '✓'} ${name}${m.dinoId ? `（${m.dinoId}${m.surprise && m.surprise !== 'none' ? `，${m.surprise}` : ''}）` : ''}${p.length ? `：${p.join('、')}` : ''}`)
}

const browser = await chromium.launch()
const TAB = { width: 1200, height: 786 }
const PHONE = { width: 390, height: 844 }
const tapDino = async (page, tag = 'mom') => tapEl(page, `[data-topple-dino="${tag}"]`)
try {
  // 1. 一般推法：蓋 6 層兩欄（好高的塔）→ 拍照 → 恐龍走進來 → 點 → 倒 → 停在再蓋一個
  for (const [i, r] of [0.5, 0.2, 0.8].entries()) {
    const { page, ctx, errors } = await open(browser, TAB, { r, memo: { recent: i === 2 ? ['trex', 'trike', 'long'] : [], lastSurprise: true, rounds: 3 } })
    const n = await build(page, i === 1 ? 3 : 6, i === 1 ? [0.45] : [0.3, 0.55])
    const tag = `平板-${i + 1}`
    await shot(page, `${tag}-a-蓋好了（${n}塊）`)
    await tapEl(page, '.bk-free [aria-label="完成"]')
    await wait(120)
    await shot(page, `${tag}-b-喀嚓拍照`)
    await page.waitForSelector('[data-topple="ready"]', { timeout: 20_000 })
    await wait(400)
    check(`${tag} 恐龍等他點`, await measure(page))
    await shot(page, `${tag}-c-恐龍等他點`)
    await tapDino(page)
    await page.waitForSelector('[data-topple="fall"]', { timeout: 15_000 })
    await wait(450)
    check(`${tag} 倒下來`, await measure(page))
    await shot(page, `${tag}-d-倒下來`)
    await page.waitForSelector('[data-logic-game="blocks-free"].is-resting', { timeout: 15_000 })
    await wait(1500)
    check(`${tag} 倒完停在再蓋一個`, await measure(page), { choices: true })
    await shot(page, `${tag}-e-倒完停在再蓋一個`)
    // 倒完點恐龍：咯咯笑（有回應、不離開）
    await tapDino(page)
    await wait(300)
    const giggle = await page.locator('[data-topple-dino="mom"]').getAttribute('data-act')
    if (giggle !== 'giggle') problems.push(`${tag}：倒完點恐龍沒有反應（${giggle}）`)
    // 再蓋一個：回到空的底板
    await tapEl(page, '[data-next="again"]')
    await wait(800)
    const again = await page.evaluate(() => ({ bricks: document.querySelector('[data-logic-game="blocks-free"]')?.getAttribute('data-bricks'), tp: !!document.querySelector('[data-topple]') }))
    if (again.bricks !== '0' || again.tp) problems.push(`${tag}：再蓋一個沒有回到空的底板 ${JSON.stringify(again)}`)
    if (errors.length) problems.push(`${tag}：頁面錯誤 ${errors.join(' | ')}`)
    // 紀錄：一輪一筆 logic-topple、phase explore
    const rec = await page.evaluate(
      () =>
        new Promise((res) => {
          const rq = indexedDB.open('dodo-adventure')
          rq.onsuccess = () => {
            const g = rq.result.transaction('attempts').objectStore('attempts').getAll()
            g.onsuccess = () => res(g.result.filter((a) => a.game === 'logic-topple').map(({ game, phase, skill, station, itemId, metrics }) => ({ game, phase, skill, station, itemId, metrics })))
          }
        }),
    )
    results[`${tag} 紀錄`] = rec
    if (rec.length !== 1 || rec[0].phase !== 'explore' || rec[0].station !== 'logic' || rec[0].skill !== 'topple:play') problems.push(`${tag}：紀錄不對 ${JSON.stringify(rec)}`)
    await ctx.close()
  }

  // 2. 驚喜：恐龍寶寶推不倒、叫媽媽來
  {
    const { page, ctx, errors } = await open(browser, TAB, { r: 0.05, memo: { recent: [], lastSurprise: false, rounds: 3 } })
    await build(page, 4, [0.4])
    await tapEl(page, '.bk-free [aria-label="完成"]')
    await page.waitForSelector('[data-topple="ready"]', { timeout: 20_000 })
    await wait(300)
    check('平板-寶寶 等他點', await measure(page))
    await shot(page, '平板-寶寶-a-恐龍寶寶來了')
    await tapDino(page, 'baby')
    await wait(700)
    await shot(page, '平板-寶寶-b-推不倒')
    await page.waitForFunction(() => document.querySelector('[data-topple="ready"]') && document.querySelector('[data-topple-dino="mom"]'), null, { timeout: 25_000 })
    await wait(800)
    check('平板-寶寶 媽媽來了', await measure(page))
    await shot(page, '平板-寶寶-c-媽媽來了（寶寶在背上）')
    await tapDino(page, 'mom')
    await page.waitForSelector('[data-logic-game="blocks-free"].is-resting', { timeout: 20_000 })
    await wait(1500)
    check('平板-寶寶 倒完', await measure(page), { choices: true })
    await shot(page, '平板-寶寶-d-倒完')
    if (errors.length) problems.push(`寶寶：頁面錯誤 ${errors.join(' | ')}`)
    await ctx.close()
  }

  // 3. 驚喜：打嗝
  {
    const { page, ctx, errors } = await open(browser, TAB, { r: 0.6, memo: { recent: [], lastSurprise: false, rounds: 3 } })
    // r 固定 0.6 不會有驚喜：改用 0.05 一次、0.9 一次輪流（第一次 → 選恐龍、第二次 → 有驚喜、第三次 → 打嗝）
    await page.evaluate(() => {
      const seq = [0.1, 0.05, 0.9]
      let i = 0
      Math.random = () => seq[i++ % seq.length]
    })
    await build(page, 5, [0.35])
    await tapEl(page, '.bk-free [aria-label="完成"]')
    await page.waitForSelector('[data-topple="ready"]', { timeout: 20_000 })
    const s = await page.locator('[data-topple-surprise]').getAttribute('data-topple-surprise')
    await tapDino(page)
    await wait(250)
    await shot(page, `平板-打嗝-a-嗝（${s}）`)
    await page.waitForSelector('[data-logic-game="blocks-free"].is-resting', { timeout: 25_000 })
    await wait(1200)
    check('平板-打嗝 倒完', await measure(page), { choices: true })
    if (s !== 'hiccup') problems.push(`打嗝：驚喜是 ${s}`)
    if (errors.length) problems.push(`打嗝：頁面錯誤 ${errors.join(' | ')}`)
    await ctx.close()
  }

  // 4. 減少動態：只淡出
  {
    const { page, ctx } = await open(browser, TAB, { r: 0.5, reduced: true })
    await build(page, 3, [0.4])
    await tapEl(page, '.bk-free [aria-label="完成"]')
    await page.waitForSelector('[data-topple="ready"]', { timeout: 20_000 })
    await tapDino(page)
    await page.waitForSelector('[data-topple="fall"]', { timeout: 15_000 })
    await wait(250)
    const moved = await page.evaluate(() => [...document.querySelectorAll('.tp-brick')].some((e) => /translate|rotate/.test(e.style.transform ?? '') && !/translate[XY]?\(0(px)?\)/.test(e.style.transform)))
    await shot(page, '平板-減少動態-淡出中')
    results['減少動態 積木有沒有移動'] = moved
    if (moved) problems.push('減少動態：積木還是飛出去了')
    await page.waitForSelector('[data-logic-game="blocks-free"].is-resting', { timeout: 15_000 })
    await ctx.close()
  }

  // 5. 隨時一步回上一層：恐龍走進來、等他點、倒到一半各按一次返回
  for (const at of ['enter', 'ready', 'fall']) {
    const { page, ctx, errors } = await open(browser, TAB, { r: 0.5 })
    await build(page, 3, [0.4])
    await tapEl(page, '.bk-free [aria-label="完成"]')
    await page.waitForSelector(`[data-topple="${at === 'fall' ? 'ready' : at}"]`, { timeout: 20_000 })
    if (at === 'fall') {
      await tapDino(page)
      await page.waitForSelector('[data-topple="fall"]', { timeout: 15_000 })
    }
    const t = Date.now()
    await tapEl(page, '[data-back]')
    const ok = await page.waitForSelector('[data-blocks-pick]', { timeout: 3000 }).then(() => true).catch(() => false)
    results[`返回（${at}）`] = { ok, ms: Date.now() - t }
    if (!ok) problems.push(`在 ${at} 按返回沒有回到積木選單`)
    // 回去以後不會還在說推倒塔的台詞、不會再跳回來
    await wait(2500)
    const still = await page.evaluate(() => !!document.querySelector('[data-topple]'))
    if (still) problems.push(`在 ${at} 按返回以後推倒塔還在`)
    if (errors.length) problems.push(`返回（${at}）：頁面錯誤 ${errors.join(' | ')}`)
    await ctx.close()
  }

  // 6. 手機直式：不跑版
  {
    const { page, ctx } = await open(browser, PHONE, { r: 0.5 })
    await build(page, 4, [0.4])
    await tapEl(page, '.bk-free [aria-label="完成"]')
    await page.waitForSelector('[data-topple="ready"]', { timeout: 20_000 })
    await wait(300)
    const m = await measure(page)
    results['手機直式'] = m
    const scrollW = await page.evaluate(() => document.documentElement.scrollWidth)
    if (scrollW > PHONE.width + 1) problems.push(`手機直式：水平捲動（${scrollW}）`)
    for (const d of m.dinos) if (d.box && (d.box.x < -1 || d.box.x + d.box.w > PHONE.width + 1)) problems.push('手機直式：恐龍超出畫面')
    await shot(page, '手機-恐龍等他點')
    await tapDino(page)
    await page.waitForSelector('[data-logic-game="blocks-free"].is-resting', { timeout: 15_000 })
    await wait(1200)
    await shot(page, '手機-倒完')
    await ctx.close()
  }
} finally {
  await browser.close()
  await server.close()
  fs.writeFileSync(path.join(OUT, 'checks.json'), JSON.stringify({ problems, results }, null, 2))
}
console.log(problems.length ? `問題 ${problems.length} 個：\n- ${problems.join('\n- ')}` : '沒有問題')
console.log('截圖：', OUT)
process.exit(problems.length ? 1 : 0)
