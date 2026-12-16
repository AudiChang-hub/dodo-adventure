#!/usr/bin/env node
// 不重疊檢查（T-177，家長 2026-12-15 拍照：中文小迷宮的字格壓到大字卡、打勾蓋住格子、下一步箭頭和手指蓋住終點格、腳印壓在格子邊上）。
// 平板橫向 1200×786（TCL NXTPAPER 11 Plus），在真的舞台（games/Shell）裡放中文課找一樣的字的小迷宮、翻翻牌（tests/layout/overlap.html），
// 從開始走到走完、停著等「下一步」（大箭頭和提示手指都出來），每個樣子量一次外框（scripts/overlap/measure.mjs）：
//   字格、大字卡、牌、打勾、腳印、終點旗、下一步按鈕、提示手指、返回鍵、星星列、陪玩提示、主持恐龍、名牌，互相不能壓到。
// T-189：再打開真的 App，量英文課玩一玩的泡泡在示範時、題目還沒念出來的樣子（scripts/overlap/app.mjs）：
//   那時候泡泡還停在下面等著飄上來，應該看不到（.is-wait）；以前示範時的淡化（.is-demo）蓋過它，G 泡泡半透明地露在畫面底部外面。
//   題目的語音載入慢的時候會停在這個樣子好幾秒：這裡把題目的語音先擋住，停在這個樣子量。
// 用法：node scripts/check-overlap.mjs [--shots DIR]（--shots：每個量過的樣子都存一張截圖）
// 結果最後一行：「共 N 個畫面，遮擋 M 個」；不是 0 就以 1 結束（npm run verify 的「不重疊」）。
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { measureOverlap, problemLine } from './overlap/measure.mjs'
import { openApp } from './overlap/app.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null)
const shots = opt('--shots')
const PORT = Number(process.env.OVERLAP_PORT || 4613)
const VIEWPORT = { width: 1200, height: 786 }
/** 量哪幾個畫面：迷宮三種大小（3×3、4×3、4×4）、翻翻牌兩種張數；換幾篇（字不一樣、筆畫多少不一樣） */
const SCENES = [
  ...[1, 60, 170].flatMap((day) => [1, 2, 3].map((level) => ({ kind: 'zh-maze', day, level }))),
  ...[1, 170].flatMap((day) => [1, 2].map((level) => ({ kind: 'zh-flip', day, level }))),
]

// 埠已經有人在用（上一次沒關掉的 vite、別的工作階段）：量到的會是別人的程式，直接停下來
try {
  await fetch(`http://localhost:${PORT}/`)
  console.log(`埠 ${PORT} 已經有程式在用：換 OVERLAP_PORT 再跑。遮擋 ? 個`)
  process.exit(1)
} catch {
  /* 沒人用，好 */
}
const vite = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'ignore', shell: process.platform === 'win32' })
// 結束前一定要等 taskkill 跑完（非同步的話 process.exit 先走，vite 留著佔住埠，下一次跑會連到舊的 vite、量到舊的程式）
const kill = () => {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(vite.pid), '/T', '/F'], { stdio: 'ignore' })
  else vite.kill()
}
process.on('exit', kill)
const url = `http://localhost:${PORT}/dodo-adventure/tests/layout/overlap.html`
const appUrl = `http://localhost:${PORT}/dodo-adventure/`
/** 英文課的根、框（英文課不用 Shell：自己的返回鍵、小石頭、豆豆；跟 overlap-audit.mjs 的 EN 一樣） */
const EN = {
  root: '.en-lesson',
  ignore: ['.en-world', '.en-back', '.en-steps', '.en-host', '.en-coplay'],
  chrome: [
    { name: '星星列', sel: '.en-steps' },
    { name: '主持恐龍', sel: '.en-host svg' },
    { name: '陪玩提示', sel: '.en-coplay', text: true },
  ],
}

/** 點一下（跟孩子的手指一樣是第一根手指；直接送到元素上，不管上面有沒有東西蓋著） */
const tap = (page, sel) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel)
    if (!el) return false
    const r = el.getBoundingClientRect()
    const o = { bubbles: true, cancelable: true, isPrimary: true, pointerId: 1, pointerType: 'touch', clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }
    el.dispatchEvent(new PointerEvent('pointerdown', o))
    el.dispatchEvent(new PointerEvent('pointerup', o))
    return true
  }, sel)

let code = 1
try {
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(url)).ok) break
    } catch {
      /* 還沒起來 */
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  // 英文課要真的念（字幕跟著播放走）：不用點過畫面也能放聲音
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
  const page = await browser.newPage({ viewport: VIEWPORT })
  await page.goto(url, { timeout: 180_000 })
  await page.waitForFunction(() => typeof window.overlapScene === 'function', null, { timeout: 120_000 })
  const all = []
  let measured = 0
  const look = async (name) => {
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(250)
    const r = await page.evaluate(measureOverlap, {})
    measured++
    for (const p of r.problems) all.push({ name, ...p })
    if (shots) {
      fs.mkdirSync(shots, { recursive: true })
      await page.screenshot({ path: path.join(shots, `${name}.png`) })
    }
    return r
  }
  for (const s of SCENES) {
    const info = await page.evaluate((s) => window.overlapScene(s), s)
    if (!info) {
      console.log(`  第 ${s.day} 篇第 ${s.level} 級出不了題，跳過`)
      continue
    }
    const tag = `${s.kind === 'zh-maze' ? `迷宮${info.cols}x${info.rows}` : `翻翻牌${info.cards}張`}-第${s.day}篇「${info.char}」`
    await page.waitForSelector('.wait-shield[data-accepting="true"]', { timeout: 15_000 })
    await look(`${tag}-開始`)
    if (s.kind === 'zh-maze') {
      // 走一步（腳印換格）、再走到終點
      await tap(page, '.zh-maze-cell[data-answer="1"]')
      await page.waitForTimeout(300)
      await look(`${tag}-走一步`)
      for (let k = 0; k < 20 && !(await page.$('.zh-maze.is-done')); k++) {
        await tap(page, '.zh-maze-cell[data-answer="1"]')
        await page.waitForTimeout(150)
      }
    } else {
      const chars = await page.evaluate(() => [...new Set([...document.querySelectorAll('.zh-flip-card')].map((e) => e.getAttribute('data-char')))])
      for (const ch of chars) {
        for (const i of await page.evaluate((ch) => [...document.querySelectorAll(`.zh-flip-card[data-char="${ch}"]`)].map((e) => e.getAttribute('data-card')), ch)) {
          await tap(page, `.zh-flip-card[data-card="${i}"]`)
          await page.waitForTimeout(250)
        }
        await page.waitForTimeout(1200)
      }
    }
    // 走完：打勾、停著等「下一步」（cue：一出來手就點一下）
    await page.waitForSelector('.next-step', { timeout: 15_000 })
    await page.waitForSelector('.next-step-hand .demo-hand', { timeout: 5000 })
    await look(`${tag}-走完等下一步`)
  }
  // ── 英文課玩一玩的泡泡：示範（Watch me!）念完、題目還沒念的時候（T-189）
  {
    let hold = false
    const held = []
    const { ctx, page: app } = await openApp(browser, {
      base: appUrl,
      viewport: VIEWPORT,
      local: { 'dodo:world': 'farm', 'dodo:en-quiz': 'bubbles' },
      kv: { 'lesson.english': { idx: 0, date: '@today', done: false, good: false, stage: 'play', round: 0, pv: 2 } },
      go: { name: 'lesson', subject: 'english' },
      // Watch me! 一開始念就把之後的語音（題目）擋住：示範停在念題目以前
      route: (ctx) => ctx.route('**/audio/**', (r) => (hold ? held.push(r) : r.continue())),
    })
    try {
      await app.waitForSelector('.en-bubbles', { timeout: 60_000 })
      await app.waitForFunction(() => /Watch\s*me/i.test(document.querySelector('.subtitle')?.textContent ?? ''), null, { timeout: 30_000 })
      hold = true
      await app.waitForSelector('.en-options.is-demo', { timeout: 30_000 })
      await app.evaluate(() => document.fonts.ready)
      await app.waitForTimeout(1500)
      const r = await app.evaluate(measureOverlap, EN)
      measured++
      const name = '英文玩一玩泡泡-示範念題目以前'
      for (const p of r.problems) all.push({ name, ...p })
      if (shots) await app.screenshot({ path: path.join(shots, `${name}.png`) })
    } finally {
      hold = false
      for (const r of held) await r.continue().catch(() => {})
      await ctx.close()
    }
  }
  await browser.close()
  const byScreen = new Map()
  for (const p of all) byScreen.set(p.name, [...(byScreen.get(p.name) ?? []), p])
  for (const [name, ps] of byScreen) {
    console.log(`✗ ${name}`)
    for (const p of ps) console.log(`    ${problemLine(p)}`)
  }
  console.log(`平板 1200×786：中文找一樣的字（小迷宮、翻翻牌）、英文泡泡示範共 ${measured} 個畫面，遮擋 ${all.length} 個`)
  code = all.length ? 1 : 0
} finally {
  kill()
}
process.exit(code)
