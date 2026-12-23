// T-209 英文課的單字不斷行（bus 不會變成上下兩行 b／us）：node scripts/check-en-word.mjs [截圖資料夾]
// 量打包後的版本：同名 class 誰蓋誰看 CSS 打包的先後，dev 的順序不一定一樣。
// 今天的字母在字首、字中、字尾，加上長的字；平板橫向、手機直式。故事配對字卡、新單字卡的樣子也一起看。
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { chromium } from '@playwright/test'
import { build, preview } from 'vite'
import { baseKv, open as openAt, tapSel, todayStr, wait } from './devserver/dex-kit.mjs'

const OUT = path.resolve(process.argv[2] ?? 'test-results/check-en-word')
fs.mkdirSync(OUT, { recursive: true })
const results = []
const check = (name, pass, detail = '') => {
  results.push(!!pass)
  console.log(`${pass ? '✓' : '✗'} ${name}${detail ? `：${detail}` : ''}`)
}
// 打包到系統暫存（自己的資料夾，不碰 dist/）
const t0 = Date.now()
const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'dodo-en-word-'))
await build({ logLevel: 'error', build: { outDir: dist, emptyOutDir: false } })
const server = await preview({ logLevel: 'error', build: { outDir: dist }, preview: { port: 0, host: 'localhost' } })
const URL = `http://localhost:${server.httpServer.address().port}/dodo-adventure/`
const built = Date.now()
const browser = await chromium.launch()
const D = todayStr()
const ID = 'stk-test-13'
const VIEWS = { 平板: { width: 1200, height: 786 }, 手機直式: { width: 390, height: 844 } }
/** 打包版沒有 window.__go：放好今天的朋友和上到哪一段，從首頁點進去 */
const enter = async (vp, L, word, stage) => {
  const kv = {
    ...baseKv(14),
    'friend.today': { date: D, art: 'bus', seed: 77, L, word, id: ID, seg: 'en' },
    'friend.stamps': {},
    'lesson.english': { idx: 0, seq: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', date: D, done: false, good: false, L, pv: 2, ...(stage ? { stage, round: 0 } : {}) },
    pals: { [ID]: { together: 1, shownStage: 0 } },
    'pals.grew': D,
  }
  const o = await openAt(URL, browser, vp, kv, ['lesson.log'])
  await wait(900)
  await tapSel(o.page, '.fh-new')
  return o
}
/** 每個字母（文字）在畫面上的框：同一行的話上下幾乎一樣，由左到右 */
const measure = (page, sel) =>
  page.evaluate((sel) => {
    const e = document.querySelector(sel)
    const rects = []
    const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT)
    for (let n = walk.nextNode(); n; n = walk.nextNode())
      for (let i = 0; i < n.length; i++) {
        const r = document.createRange()
        r.setStart(n, i)
        r.setEnd(n, i + 1)
        const b = r.getBoundingClientRect()
        rects.push({ mid: (b.top + b.bottom) / 2, l: b.left, r: b.right, h: b.height })
      }
    const card = e.closest('button').getBoundingClientRect()
    const mids = rects.map((r) => r.mid)
    return {
      text: e.textContent,
      line: Math.max(...mids) - Math.min(...mids) < rects[0].h * 0.4 && rects.every((r, i) => !i || r.l >= rects[i - 1].l),
      off: Math.round(Math.max(...mids) - Math.min(...mids)),
      inside: rects.every((r) => r.l >= card.left && r.r <= card.right && r.l >= 0 && r.r <= innerWidth),
      size: getComputedStyle(e).fontSize,
    }
  }, sel)
const one = (what, m) => check(`${what}：${m.text} 在同一行、不超出卡片`, m.line && m.inside, `上下差 ${m.off}px、字 ${m.size}${m.inside ? '' : '、超出卡片'}`)

/** 單字那一段：字首 b、a（長）、w（長），字尾 x；字中的字母課裡沒有，借同一張卡換成 taxi */
const words = async (view, L, word) => {
  const o = await enter(VIEWS[view], L, word, 'words')
  const sel = '.en-words .en-word'
  await o.page.waitForSelector(sel, { timeout: 30_000 })
  await wait(900)
  one(`${view} 單字`, await measure(o.page, sel))
  await o.page.screenshot({ path: path.join(OUT, `T-209-${view}-單字-${word}.png`) })
  if (word === 'fox') {
    await o.page.evaluate((s) => (document.querySelector(s).innerHTML = 'ta<b>x</b>i'), sel)
    one(`${view} 單字（字中）`, await measure(o.page, sel))
    await cards(view, o.page)
  }
  check(`${view} 單字 ${word}：沒有錯誤`, !o.errors.length, o.errors.slice(0, 2).join(' | '))
  await o.ctx.close()
}
/** 認字母那一段：字母旁邊的代表字 */
const meet = async (view, L, word) => {
  const o = await enter(VIEWS[view], L, word, null)
  const sel = '.en-meet .en-word'
  await o.page.waitForFunction((s) => Number(getComputedStyle(document.querySelector(s)?.closest('button') ?? document.body).opacity) > 0.95 && document.querySelector(s), sel, { timeout: 40_000 })
  one(`${view} 認字母`, await measure(o.page, sel))
  await o.page.screenshot({ path: path.join(OUT, `T-209-${view}-認字母-${L}.png`) })
  await o.ctx.close()
}
/** 孩子平常走不到的兩種卡：放一樣的標籤進打包好的頁面，看樣式沒變 */
const cards = async (view, page) => {
  const s = await page.evaluate(() => {
    const host = document.querySelector('.en-stage')
    host.innerHTML =
      '<div class="en-new"><button class="en-word-card en-new-card"><span><svg viewBox="0 0 10 10"></svg></span><span class="en-word" style="--fit:1">b<b>u</b>s</span></button></div>'
    // 配對字卡在故事裡，不在英文課裡：放到英文課外面
    const story = document.body.appendChild(document.createElement('div'))
    story.style.cssText = 'position:fixed;left:0;right:0;bottom:0;height:45%;z-index:99'
    story.innerHTML =
      '<div class="en-match"><div class="en-match-top"><span class="en-word is-target">rabbit</span><span class="en-word is-slot"></span></div><div class="en-match-options"><button class="en-word is-option">rabbit</button><button class="en-word is-option">tree</button></div></div>'
    const css = (q, keys) => {
      const c = getComputedStyle(document.querySelector(q))
      return Object.fromEntries((keys ?? [...c]).map((k) => [k, keys ? c[k] : c.getPropertyValue(k)]))
    }
    // 全部樣式也留一份：改 CSS 前後拿來逐項比
    const all = Object.fromEntries(['.en-new-card .en-word', '.en-new-card b', '.en-match .is-target', '.en-match .is-slot', '.en-match .is-option'].map((q) => [q, css(q)]))
    const keys = ['display', 'minWidth', 'padding', 'borderRadius', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'boxShadow', 'position', 'backgroundColor', 'color']
    return { all, fresh: css('.en-new-card .en-word', keys), target: css('.en-match .is-target', keys), slot: css('.en-match .is-slot', keys), option: css('.en-match .is-option', keys) }
  })
  one(`${view} 新單字卡`, await measure(page, '.en-new-card .en-word'))
  await page.screenshot({ path: path.join(OUT, `T-209-${view}-配對字卡.png`) })
  fs.writeFileSync(path.join(OUT, `T-209-${view}-樣式.json`), JSON.stringify(s.all, null, 1))
  check(`${view} 新單字卡：沒有底色、陰影、內距`, s.fresh.boxShadow === 'none' && s.fresh.padding === '0px' && s.fresh.display !== 'grid')
  const t = s.target
  check(`${view} 故事配對字卡：還是一張卡（置中、有底、圓角、陰影、留白）`, t.display === 'grid' && t.minWidth === '34%' && t.borderRadius === '22px' && t.boxShadow !== 'none' && parseFloat(t.padding) > 8 && s.option.position === 'relative')
  check(`${view} 故事配對字卡：空格沒有底、沒有陰影`, s.slot.boxShadow === 'none' && s.slot.backgroundColor === 'rgba(0, 0, 0, 0)' && s.slot.display === 'grid')
}
// 最久的（認字母要等圖出來）先開始，六頁同時
const each = (f) => Object.keys(VIEWS).map((v) => () => f(v))
const jobs = [
  ...each((v) => meet(v, 'B', 'bus')),
  ...each((v) => words(v, 'X', 'fox')),
  ...each((v) => words(v, 'B', 'bus')),
  ...each((v) => words(v, 'A', 'ambulance')),
  ...each((v) => words(v, 'W', 'watermelon')),
]
await Promise.all(Array.from({ length: 6 }, async () => {
  while (jobs.length) await jobs.shift()().catch((e) => check('跑完', false, String(e).slice(0, 300)))
}))
await browser.close()
await new Promise((r) => server.httpServer.close(r))
// 只刪自己剛才建的暫存資料夾
fs.rmSync(dist, { recursive: true, force: true })
const bad = results.filter((r) => !r).length
console.log(`\n共 ${results.length} 項，不合格 ${bad} 項。截圖在 ${OUT}（打包 ${Math.round((built - t0) / 1000)} 秒、量 ${Math.round((Date.now() - built) / 1000)} 秒）`)
process.exit(bad ? 1 : 0)
