#!/usr/bin/env node
// 不重疊檢查：T-184 的四個新畫面（平板橫向 1200×786，TCL NXTPAPER 11 Plus）。
// 在 tests/layout/corner.html 放真的元件（外面跟 App 一樣包著），每個樣子量一次外框（scripts/overlap/measure.mjs，跟 T-177 的 check-overlap 同一套規則）：
//   1. 今天最後一堂下課：恐龍說 Play time!、旁邊是遊戲角的大門（手指著大門的時候、手收起來以後）
//   2. 敲恐龍蛋：手來示範敲、敲兩下裂開、蛋裡跳出 3 張（手示範點一下）、選了一張（打勾出來）；
//      挑貼紙的字幕跟陪玩小字都在上面：每個樣子再說一次那時會說的台詞裡字幕最寬的兩句（stress，貼紙名字是隨機的，不能靠運氣）
//   3. 迷宮先選大小（小迷宮、大迷宮兩扇門）
//   4. 遊戲角選單：今天的樣子、新的一張有手指著（Something new!）
//   5. 蛋裡有一張會動的特別貼紙（T-191）：3 張攤開、選了特別的那一張
// 下課的畫面（1、2）字幕位置看有沒有 .stage-top（ui/subtitle.css：沒有在 22px，有就往下到 84px），兩種外框都量：
//   英文課（沒有 .stage-top）、數學課和中文課（games/Shell 包著，下課時課還在幕後面）、貼紙卡集滿（ui/Celebrate.tsx，遊戲在慶祝中）。
//   每個外框先確認 .stage-top 真的有（或真的沒有），不然算一個問題。
// 示範的手（.demo-hand）在 T-177 的規則裡不量（本來就要指著東西）；這裡把手當成「框」：
// 可以蓋在它指的那一個東西上，不能壓到別的按鈕、字、返回鍵、陪玩小字，也不能超出畫面。
// 挑貼紙的豆豆（.pk-host）也當成框，規則跟課裡的主持恐龍一樣（名字開頭是「主持恐龍」：站在地上，腳本來就在畫面外）。
// 用法：node scripts/check-overlap-corner.mjs [--shots DIR]（--shots：每個量過的樣子都存一張截圖）
// 結果最後一行：「共 N 個畫面，遮擋 M 個」；不是 0 就以 1 結束（npm run verify 的「不重疊（遊戲角入口、敲蛋、迷宮選大小、選單）」）。
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { measureOverlap, problemLine } from './overlap/measure.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null)
const shots = opt('--shots')
const PORT = Number(process.env.CORNER_OVERLAP_PORT || 4625)
const VIEWPORT = { width: 1200, height: 786 }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
/** 手、挑貼紙的豆豆當成框（見最上面的說明） */
const CHROME = [
  { name: '提示的手', sel: '.lb-hand .demo-hand svg, .pk-hand .demo-hand svg, .lg-pick-hand .demo-hand svg' },
  { name: '主持恐龍（挑貼紙的豆豆）', sel: '.pk-host > svg, .pk-host > * > svg' },
]

// 埠已經有人在用（上一次沒關掉的 vite、別的工作階段）：量到的會是別人的程式，直接停下來
try {
  await fetch(`http://localhost:${PORT}/`)
  console.log(`埠 ${PORT} 已經有程式在用：換 CORNER_OVERLAP_PORT 再跑。遮擋 ? 個`)
  process.exit(1)
} catch {
  /* 沒人用，好 */
}
const vite = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'ignore', shell: process.platform === 'win32' })
// 結束前一定要等 taskkill 跑完（不然 vite 留著佔住埠，下一次會量到舊的程式）
const kill = () => {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(vite.pid), '/T', '/F'], { stdio: 'ignore' })
  else vite.kill()
}
process.on('exit', kill)
const base = `http://localhost:${PORT}/dodo-adventure/tests/layout/corner.html`

/** 手指點一下（觸控，跟孩子一樣） */
const tap = async (page, sel) => {
  const el = await page.waitForSelector(sel, { timeout: 15_000 })
  const b = await el.boundingBox()
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2)
}

/** 敲蛋時會說的（第一顆說他做了什麼、之後的蛋 One more sticker）；蛋裡 3 張時會說的（再加上還沒說完的那一句） */
const EGG_LINES = ['stk.did.', 'stk.egg.tap', 'stk.pick.another']
const CHOOSE_LINES = ['stk.did.', 'stk.egg.open', 'stk.art.', 'stk.pick.again', 'stk.pick.idle.']

/** 每個畫面：一個新的瀏覽器分頁（本機資料庫是空的），照順序做動作、量；say：量完再說最寬的幾句，每句量一次 */
/** 最後一堂下課（name：外框的名字，放在每個樣子前面） */
const playSteps = (name) => [
  { name: `${name}-最後一堂下課-手指著大門`, act: async (p) => (await p.waitForSelector('.lb-hand .demo-hand', { timeout: 15_000 }), sleep(500)) },
  { name: `${name}-最後一堂下課-大門`, act: async (p) => (await p.waitForSelector('.lb-hand', { state: 'detached', timeout: 15_000 }), sleep(300)) },
]
/** 敲恐龍蛋 → 蛋裡 3 張 → 選了一張 */
const eggSteps = (name) => [
  { name: `${name}-敲恐龍蛋-手來示範`, say: EGG_LINES, act: async (p) => (await p.waitForSelector('.pk-egg .pk-hand .demo-hand', { timeout: 15_000 }), sleep(400)) },
  {
    name: `${name}-敲恐龍蛋-敲兩下`,
    act: async (p) => {
      await p.waitForSelector('.pk-egg .pk-hand', { state: 'detached', timeout: 15_000 })
      await tap(p, '.pk-egg')
      await sleep(300)
      await tap(p, '.pk-egg')
      await p.waitForSelector('.pk-egg[data-egg="2"]', { timeout: 5000 })
      await sleep(500)
    },
  },
  {
    name: `${name}-蛋裡3張-手示範`,
    act: async (p) => {
      await tap(p, '.pk-egg')
      await p.waitForSelector('.pk-opt .pk-hand .demo-hand', { timeout: 15_000 })
      await sleep(400)
    },
  },
  {
    name: `${name}-蛋裡3張-選了一張`,
    say: CHOOSE_LINES,
    act: async (p) => {
      await p.waitForSelector('.pk-opt .pk-hand', { state: 'detached', timeout: 15_000 })
      await tap(p, '.pk-opt')
      await p.waitForSelector('.pk-btn.is-ok', { timeout: 5000 })
      await sleep(1200)
    },
  },
]

/**
 * T-191：蛋裡有一張會動的特別貼紙（約 1/8 的蛋）。敲第三下之前把 Math.random 固定在 0.01（< 1/8，一定有特別的），
 * 3 張跳出來就還原；量 3 張攤開、選了特別的那一張，並確認它真的在動（CSS 動畫在跑）。
 */
const fxEggSteps = (name) => [
  {
    name: `${name}-特別貼紙-蛋裡3張`,
    act: async (p) => {
      await p.waitForSelector('.pk-egg .pk-hand .demo-hand', { timeout: 15_000 })
      await p.waitForSelector('.pk-egg .pk-hand', { state: 'detached', timeout: 15_000 })
      await tap(p, '.pk-egg')
      await sleep(300)
      await tap(p, '.pk-egg')
      await p.waitForSelector('.pk-egg[data-egg="2"]', { timeout: 5000 })
      await p.evaluate(() => {
        window.__random = Math.random
        Math.random = () => 0.01
      })
      await tap(p, '.pk-egg')
      await p.waitForSelector('.pk-opt[data-fx] svg.fx', { timeout: 15_000 })
      await p.evaluate(() => (Math.random = window.__random))
      await p.waitForSelector('.pk-opt .pk-hand .demo-hand', { timeout: 15_000 })
      await sleep(400)
      const moving = await p.evaluate(() => document.getAnimations().filter((a) => a.effect?.target?.closest?.('.pk-opt[data-fx] .fx')).length)
      if (!moving) throw new Error('特別貼紙沒有在動')
    },
  },
  {
    name: `${name}-特別貼紙-選了它`,
    say: CHOOSE_LINES,
    act: async (p) => {
      await p.waitForSelector('.pk-opt .pk-hand', { state: 'detached', timeout: 15_000 })
      await tap(p, '.pk-opt[data-fx]')
      await p.waitForSelector('.pk-btn.is-ok', { timeout: 5000 })
      await sleep(1200)
    },
  },
]

/** 每個畫面：一個新的瀏覽器分頁（本機資料庫是空的），照順序做動作、量；say：量完再說最寬的幾句，每句量一次；top：應不應該有 .stage-top */
const SCENES = [
  { s: 'play', top: false, steps: playSteps('英文課') },
  { s: 'play-math', top: true, steps: playSteps('數學課') },
  { s: 'play-zh', top: true, steps: playSteps('中文課') },
  { s: 'egg', top: false, steps: eggSteps('英文課') },
  { s: 'egg-math', top: true, steps: eggSteps('數學課') },
  { s: 'egg-zh', top: true, steps: eggSteps('中文課') },
  { s: 'egg-cheer', top: true, steps: eggSteps('貼紙卡集滿') },
  { s: 'egg-fx', top: false, steps: fxEggSteps('英文課') },
  { s: 'maze-size', steps: [{ name: '迷宮選大小', act: async (p) => (await p.waitForSelector('[data-maze-size] [data-size="big"]', { timeout: 15_000 }), sleep(800)) }] },
  { s: 'pick', steps: [{ name: '遊戲角選單', act: async (p) => (await p.waitForSelector('[data-logic-pick] [data-pick]', { timeout: 15_000 }), sleep(1200)) }] },
  { s: 'pick-hand', steps: [{ name: '遊戲角選單-新的一張有手', act: async (p) => (await p.waitForSelector('.lg-pick-hand .demo-hand', { timeout: 20_000 }), sleep(400)) }] },
]

let code = 1
try {
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(base)).ok) break
    } catch {
      /* 還沒起來 */
    }
    await sleep(500)
  }
  const browser = await chromium.launch()
  const all = []
  let measured = 0
  const missing = []
  for (const sc of SCENES) {
    const ctx = await browser.newContext({ viewport: VIEWPORT, hasTouch: true, serviceWorkers: 'block', locale: 'zh-TW', timezoneId: 'Asia/Taipei' })
    const page = await ctx.newPage()
    const errs = []
    page.on('pageerror', (e) => errs.push(String(e)))
    await page.goto(`${base}?s=${sc.s}`, { timeout: 180_000 })
    await page.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 120_000 })
    if (sc.top != null) {
      const has = await page.evaluate(() => !!document.querySelector('.stage-top'))
      if (has !== sc.top) missing.push(`${sc.s}：外框應該${sc.top ? '有' : '沒有'} .stage-top，實際${has ? '有' : '沒有'}`)
    }
    for (const st of sc.steps) {
      try {
        await st.act(page)
      } catch (e) {
        // 等不到那個樣子（例如手沒出來）：算一個問題，不是通過
        missing.push(`${st.name}：等不到這個樣子（${String(e.message ?? e).split('\n')[0]}）`)
        continue
      }
      const look = async (name) => {
        await page.evaluate(() => document.fonts.ready)
        const r = await page.evaluate(measureOverlap, { root: '.screen', chrome: CHROME })
        measured++
        for (const p of r.problems) all.push({ name, ...p })
        if (shots) {
          fs.mkdirSync(shots, { recursive: true })
          await page.screenshot({ path: path.join(shots, `${name}.png`) })
        }
      }
      await look(st.name)
      for (const key of st.say ? await page.evaluate((p) => window.longestLines(p), st.say) : []) {
        await page.evaluate((k) => window.cornerSay(k), key)
        await sleep(900)
        await look(`${st.name}-字幕「${key}」`)
      }
    }
    for (const e of errs) missing.push(`${sc.s}：頁面錯誤 ${e}`)
    await ctx.close()
  }
  await browser.close()
  const byScreen = new Map()
  for (const p of all) byScreen.set(p.name, [...(byScreen.get(p.name) ?? []), p])
  for (const [name, ps] of byScreen) {
    console.log(`✗ ${name}`)
    for (const p of ps) console.log(`    ${problemLine(p)}`)
  }
  for (const m of missing) console.log(`✗ ${m}`)
  console.log(`平板 1200×786：遊戲角入口、敲恐龍蛋（含特別貼紙）、迷宮選大小、選單上的手 共 ${measured} 個畫面，遮擋 ${all.length + missing.length} 個`)
  code = all.length || missing.length ? 1 : 0
} finally {
  kill()
}
process.exit(code)
