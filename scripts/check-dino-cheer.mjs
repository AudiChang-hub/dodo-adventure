// 恐龍慶祝動作（T-212）的畫面檢查：node scripts/check-dino-cheer.mjs [輸出資料夾]
// 在白底的檢查頁（tests/layout/dino-cheer.html）放真的 art/Dino，時間用 Playwright 的時鐘一格一格走，每次結果都一樣：
//   連續兩次不一樣、每個動作每一格都在原本留給恐龍的範圍裡、做到一半重畫或被點（點一下頭）不換不重頭播、
//   做到一半被切掉會回到原位、減少動態完全不動。每一格存成圖，給人看手腳有沒有斷開。
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { chromium } from '@playwright/test'
import { startVite } from './devserver/start.mjs'

const OUT = path.resolve(process.argv[2] ?? 'test-results/check-dino-cheer')
fs.mkdirSync(OUT, { recursive: true })
const vite = await startVite({ name: 'dino-cheer', portEnv: 'DINO_CHEER_PORT', tail: '不合格 ? 項' })
const results = []
const check = (name, pass, detail = '') => {
  results.push(!!pass)
  console.log(`${pass ? '✓' : '✗'} ${name}${detail ? `：${detail}` : ''}`)
}
const WHO = { dodo: 6, bobo: 5, momo: 5 }
/** 看幾個時間點（毫秒）；英文課 1.4 秒就收起來 */
/** 一格畫面 16 毫秒：都走 16 的倍數，每一次才會停在同一格 */
const STEP = 112
const FRAMES = 13
const SIZE = 230

const browser = await chromium.launch()
async function open(opts = {}) {
  const page = await browser.newPage({ viewport: { width: 500, height: 420 }, ...opts })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.clock.install()
  await page.goto(`${vite.origin}/dodo-adventure/tests/layout/dino-cheer.html`)
  await page.waitForFunction(() => window.dinos)
  await page.clock.pauseAt(Date.now() + 60_000)
  return { page, errors }
}
const show = (page, who, mood, more = {}) => page.evaluate((d) => window.dinos([d]), { who, mood, size: SIZE, ...more })
const moveOf = (page) => page.evaluate(() => document.querySelector('.box svg').dataset.cheerMove ?? null)
/** 整隻和每個部位現在的位置（點一下頭的那一層另外拿） */
const pose = (page) =>
  page.evaluate(() => {
    const svg = document.querySelector('.box svg')
    const at = (e) => getComputedStyle(e).transform
    const parts = [...svg.querySelectorAll('g')].filter((g) => g.style.transformBox === 'view-box' && !g.querySelector(':scope > ellipse[fill="#7A3E3A"]')).map(at)
    const nod = [...svg.querySelectorAll('g')].find((g) => g.style.transformBox === 'fill-box')
    return { body: at(svg), parts, nod: at(nod) }
  })
const still = (m) => m === 'none' || m.match(/-?[\d.e-]+/g).map(Number).every((v, i) => Math.abs(v - [1, 0, 0, 1, 0, 0][i]) < 0.002)

const { page, errors } = await open()
const seen = {}
for (const [who, count] of Object.entries(WHO)) {
  const moves = []
  const out = []
  for (let i = 0; i < count * 2 + 1; i++) {
    await show(page, who, 'idle')
    await page.clock.runFor(1600)
    await show(page, who, 'cheer')
    const move = await moveOf(page)
    moves.push(move)
    if (i >= count) continue
    // 第一輪：每一種看每一格
    const poses = []
    for (let f = 0; f <= FRAMES; f++) {
      if (f) await page.clock.runFor(STEP)
      const file = path.join(OUT, `${who}-${move}-${String(f).padStart(2, '0')}.png`)
      const png = await page.screenshot({ path: file, animations: 'allow' })
      poses.push(JSON.stringify(await pose(page)))
      const box = await page.evaluate(() => document.querySelector('.box').getBoundingClientRect().toJSON())
      const { info } = await sharp(png).flatten({ background: '#fff' }).trim({ background: '#fff', threshold: 12 }).toBuffer({ resolveWithObject: true })
      const [l, t] = [-info.trimOffsetLeft, -info.trimOffsetTop]
      const over = Math.max(box.left - l, box.top - t, l + info.width - box.right, t + info.height - box.bottom)
      if (over > 1) out.push(`${move} 第 ${f * STEP} 毫秒超出 ${over.toFixed(1)}px`)
    }
    await page.clock.runFor(STEP)
    poses.push(JSON.stringify(await pose(page)))
    check(`${who} ${move}：真的在動，1.45 秒時已經停下來`, new Set(poses).size >= 8 && poses.at(-1) === poses.at(-2), `${new Set(poses).size} 種姿勢`)
  }
  seen[who] = moves
  check(`${who}：連續 ${moves.length} 次慶祝，沒有兩次一樣，${count} 種都出現`, moves.every((m, i) => m && m !== moves[i - 1]) && new Set(moves).size === count, moves.join('、'))
  check(`${who}：每一格都在原本留給恐龍的範圍裡`, out.length === 0, out.slice(0, 4).join('；'))
}

// 同一次慶祝：一直重畫、被點了點一下頭，都跟沒有打擾的那一次走得一模一樣
for (const [who, count] of Object.entries(WHO)) {
  const plain = {}
  for (const poke of [false, true])
    for (let i = 0; i < count; i++) {
      await show(page, who, 'idle')
      await page.clock.runFor(1600)
      await show(page, who, 'cheer')
      const move = await moveOf(page)
      const line = []
      let changed = false
      let nodded = false
      for (let f = 0; f < 7; f++) {
        if (poke) {
          await show(page, who, 'cheer', { size: SIZE + (f % 2) * 0.01 })
          if (f === 2) await page.evaluate(() => window.dinoNod())
        }
        await page.clock.runFor(STEP)
        const p = await pose(page)
        nodded ||= !still(p.nod)
        changed ||= (await moveOf(page)) !== move
        line.push(JSON.stringify([p.body, p.parts]))
      }
      if (!poke) plain[move] = line.join()
      else check(`${who} ${move}：做到一半重畫 7 次、被點一次，不換也不重頭播，點頭照樣有`, !changed && nodded && plain[move] === line.join())
    }
  // 做到一半被切掉（換下一段）：回到原位，不會歪著
  await show(page, who, 'idle')
  await page.clock.runFor(1600)
  let bad = ''
  for (let i = 0; i < count; i++) {
    await show(page, who, 'cheer')
    const move = await moveOf(page)
    await page.clock.runFor(448)
    await show(page, who, 'idle')
    await page.clock.runFor(2560)
    const p = await pose(page)
    if (![p.body, ...p.parts].every(still)) bad += `${move} `
  }
  check(`${who}：做到一半換成平常的樣子，會回到原位`, !bad, bad)
}
check('沒有錯誤', errors.length === 0, errors.slice(0, 3).join(' | '))
await page.close()

// 減少動態：從頭到尾同一個樣子
{
  const { page, errors } = await open({ reducedMotion: 'reduce' })
  for (const [who, count] of Object.entries(WHO)) {
    const poses = new Set()
    for (let i = 0; i < count; i++) {
      await show(page, who, 'idle')
      await page.clock.runFor(500)
      await show(page, who, 'cheer')
      await page.clock.runFor(50)
      for (let f = 0; f < 8; f++) {
        const p = await pose(page)
        poses.add(JSON.stringify([p.body, p.parts.filter((m) => !/matrix\(0, 0, 0, 0/.test(m))]))
        await page.clock.runFor(170)
      }
    }
    check(`${who}：減少動態時 ${count} 種都不動`, poses.size === 1, `${poses.size} 種姿勢`)
  }
  check('減少動態：沒有錯誤', errors.length === 0, errors.slice(0, 3).join(' | '))
}

await browser.close()
vite.kill()
const bad = results.filter((r) => !r).length
console.log(`共 ${results.length} 項，不合格 ${bad} 項`)
process.exit(bad ? 1 : 0)
