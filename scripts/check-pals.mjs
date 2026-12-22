// 朋友會長大（T-206）的實機檢查和截圖：node scripts/check-pals.mjs [輸出資料夾]
// 用 Playwright 的觸控照三歲的操作走：隔天打開先看長大、夥伴、餵（拖、點、拖到旁邊）、洗、床邊小角落、模仿、晚安。
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'
import { startVite } from './devserver/start.mjs'
import { baseKv, center, dragTo, getKv, go, noHScroll, open as openAt, overlap, pages, putKv, route, tapSel, todayStr, wait } from './devserver/dex-kit.mjs'

const OUT = path.resolve(process.argv[2] ?? path.join(process.cwd().replace(/[\\/]\.claude[\\/]worktrees[\\/][^\\/]+$/, ''), 'docs', 'T-203', '截圖'))
fs.mkdirSync(OUT, { recursive: true })
const vite = await startVite({ name: 'pals', portEnv: 'PALS_PORT', tail: '不合格 ? 項' })
const URL = `${vite.origin}/dodo-adventure/`
const results = []
const check = (name, pass, detail = '') => {
  results.push(!!pass)
  console.log(`${pass ? '✓' : '✗'} ${name}${detail ? `：${detail}` : ''}`)
}
const open = (vp, kv, del) => openAt(URL, browser, vp, kv, del)
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) })
const browser = await chromium.launch()
const TAB = { width: 1200, height: 786 }
const PHONE = { width: 390, height: 844 }
const D = todayStr()
const Y = todayStr(1)
const BABY = 'stk-test-13'
const OLD = 'stk-test-2'
/** 13 是今天的寶寶、12 小朋友（昨天滿了要長大與否看情境）、2 大朋友 */
const kvOf = (pals = {}, more = {}) => ({
  ...baseKv(14),
  'friend.today': { date: D, art: 'automobile', seed: 77, L: 'C', word: 'car', id: BABY, seg: 'done' },
  'friend.stamps': { [BABY]: { L: ['C'], n: [3], g: [] } },
  pals: { [BABY]: { together: 1, shownStage: 0, togetherDay: { d: D, n: 1, k: ['en'] } }, [OLD]: { together: 12, shownStage: 2, acc: 'crown' }, ...pals },
  buddy: { date: D, id: OLD },
  'pals.grew': D,
  ...more,
})
const DEL = ['lesson.log']
const done = async (o, what) => {
  check(`${what}：沒有錯誤`, o.errors.length === 0, o.errors.slice(0, 3).join(' | '))
  await o.ctx.close()
}

/** 睡一覺長大：寶寶→小朋友、小朋友→大朋友（挑配件），進首頁，今天不再播 */
const grow = async () => {
  for (const [from, together, tag] of [[0, 4, '小朋友'], [1, 12, '大朋友']]) {
    const o = await open(TAB, kvOf({ 'stk-test-5': { together, shownStage: from, togetherDay: { d: Y, n: 2, k: ['play'] } } }, { 'pals.grew': Y, buddy: { date: Y, id: 'stk-test-5' } }), DEL)
    const { page } = o
    await page.waitForSelector('.gu', { timeout: 15_000 })
    await shot(page, `30-平板-長大-${tag}-之前`)
    check(`長大（${tag}）：先是原來的樣子`, (await page.locator('.gu').getAttribute('data-stage')) === String(from))
    await wait(800)
    await tapSel(page, '.gu-friend')
    await wait(2200)
    check(`長大（${tag}）：點一下長大，記下來`, (await getKv(page, 'pals'))?.['stk-test-5']?.shownStage === from + 1 && (await getKv(page, 'pals.grew')) === D)
    if (from === 1) {
      check('大朋友有 6 個配件可以挑', (await page.locator('.gu-acc').count()) === 6)
      await tapSel(page, '.gu-acc[data-acc="ribbon"]')
      await wait(500)
      check('挑了就戴上', (await getKv(page, 'pals'))?.['stk-test-5']?.acc === 'ribbon')
      check('配件不壓下一步箭頭、不壓朋友', (await overlap(page, '.gu-accs .gu-acc:last-child', '.next-step')) !== true)
    }
    await shot(page, `31-平板-長大-${tag}-之後`)
    await page.waitForSelector('.next-step', { timeout: 15_000 })
    check('長大完停著等他點箭頭', (await page.locator('.gu').count()) === 1)
    await shot(page, `32-平板-長大-${tag}-下一步`)
    await tapSel(page, '.next-step')
    await page.waitForSelector('.fh', { timeout: 10_000 })
    await wait(800)
    const n = await page.evaluate(() => import('/dodo-adventure/src/lib/db.ts').then((m) => m.db.drawings.toArray()).then((x) => x.filter((d) => d.game === 'friend-grow' && d.thumb.length > 2000).length))
    check('長大合照存進作品', n === 1, `${n} 張`)
    await page.reload()
    await page.waitForSelector('.fh', { timeout: 20_000 })
    check('今天不再播第二次', (await page.locator('.gu').count()) === 0)
    await done(o, `長大（${tag}）`)
  }
}

/** 首頁：夥伴的位子、背包換夥伴、昨天的事、新的蛋 */
const home = async () => {
  const o = await open(TAB, kvOf({ [OLD]: { together: 12, shownStage: 2, acc: 'crown', last: { d: Y, k: 'feed', x: 'pizza' } } }), DEL)
  const { page } = o
  await page.waitForSelector('.fh-pal')
  check('月亮旁邊是今天的夥伴', (await page.locator('.fh-pal').getAttribute('data-pal')) === OLD)
  await shot(page, '33-平板-首頁-夥伴')
  await tapSel(page, '.sb-slot:nth-child(4) .sb-item')
  await wait(1100)
  check('點朋友：小背包和小拼圖都在、不疊在一起', (await overlap(page, '[data-come-tab]', '[data-play-tab]')) === false)
  await shot(page, '34-平板-首頁-帶它一起')
  await tapSel(page, '[data-come-tab]')
  await wait(500)
  const b = await getKv(page, 'buddy')
  check('點小背包就換成今天的夥伴（留在首頁）', b?.date === D && b?.id !== OLD && (await page.locator('.fh-pal').getAttribute('data-pal')) === b?.id && (await route(page)).name === 'home', b?.id)
  check('今天的夥伴不壓星星盒、月亮', (await overlap(page, '.fh-pal', '.fh-door.is-moon')) === false)
  await tapSel(page, '.fh-pal')
  await wait(1300)
  check('點夥伴進它的朋友卡', (await route(page)).name === 'friend-card')
  await done(o, '首頁夥伴')
  // 還沒孵：蛋露出一點點
  const e = await open(TAB, kvOf(), ['friend.today', 'lesson.log'])
  await e.page.waitForSelector('.fh-egg')
  check('蛋露出一點點', (await e.page.locator('.fh-egg [data-peek]').count()) === 1)
  await shot(e.page, '35-平板-首頁-蛋露出一點點')
  await done(e, '蛋')
}

/** 朋友卡：模仿、照顧列、大朋友的兩個小按鈕、配件 */
const card = async () => {
  const o = await open(TAB, kvOf(), DEL)
  const { page } = o
  await go(page, { name: 'friend-card', key: OLD })
  await page.waitForSelector('.fc-care .fc-game')
  await wait(1500)
  check('夥伴的朋友卡有飯碗、泡泡、枕頭', (await page.locator('[data-care-btn]').evaluateAll((x) => x.map((e) => e.dataset.careBtn).join())) === 'feed,wash,sleep')
  check('大朋友旁邊坐著今天的寶寶', (await page.locator('.fc-baby').count()) === 1)
  await shot(page, '36-平板-朋友卡-大朋友是夥伴')
  const box = await page.evaluate(() => ({ h: document.querySelector('.fc-card').scrollHeight, c: document.querySelector('.fc-card').clientHeight, b: Math.max(...[...document.querySelectorAll('.fc-game,.fc-mini')].map((e) => e.getBoundingClientRect().bottom)) }))
  check('朋友卡全部排在畫面裡', box.b <= 776, `最下面 ${Math.round(box.b)}`)
  const [x, y] = await center(page, '.fc-friend')
  for (let i = 0; i < 3; i++) {
    await page.touchscreen.tap(x, y)
    await wait(140)
  }
  await wait(900)
  check('點三下，它照著做（一次動作）', (await page.locator('.fc-friend').getAttribute('data-acts')) === '1')
  await wait(1500)
  await dragTo(page, Array.from({ length: 22 }, (_, i) => [x + 90 * Math.cos((i / 20) * 2 * Math.PI), y + 90 * Math.sin((i / 20) * 2 * Math.PI)]))
  await wait(300)
  check('畫圈它就轉圈', (await page.locator('.fc-friend').getAttribute('data-acts')) === '2')
  await tapSel(page, '[data-mini="acc"]')
  await wait(400)
  check('換配件', (await getKv(page, 'pals'))?.[OLD]?.acc === 'ribbon')
  // 枕頭一下不睡、兩下才睡
  await tapSel(page, '[data-care-btn="sleep"]')
  // 停 0.8 秒以上才算再點一次（連點不算，看 check-dex-guard.mjs）
  await wait(1000)
  check('枕頭點一下不會直接睡', (await route(page)).name === 'friend-card')
  await tapSel(page, '[data-care-btn="sleep"]')
  await wait(1200)
  check('枕頭再點一次去晚安', (await route(page)).name === 'bedtime')
  // 不是夥伴的：小背包
  await go(page, { name: 'friend-card', key: BABY })
  await page.waitForSelector('[data-care-btn="come"]')
  await wait(1500)
  await shot(page, '37-平板-朋友卡-寶寶')
  await tapSel(page, '[data-care-btn="come"]')
  await wait(500)
  check('朋友卡上也能帶它一起，馬上出現照顧；同一下不會誤進餵飯', (await page.locator('[data-care-btn="feed"]').count()) === 1 && (await route(page)).name === 'friend-card')
  await done(o, '朋友卡')
}

/** 餵、洗、床邊小角落 */
const care = async () => {
  const o = await open(TAB, kvOf(), DEL)
  const { page } = o
  await go(page, { name: 'friend-care', key: OLD, care: 'feed' })
  await page.waitForSelector('.care-plate')
  await wait(1500)
  check('六樣食物', (await page.locator('.care-plate[data-food]').count()) === 6)
  check('返回鍵不壓朋友', (await overlap(page, '.fc-back', '.care-pal')) === false)
  await shot(page, '38-平板-請它吃飯')
  const mouth = await center(page, '.care-pal')
  const p1 = await center(page, '.care-plate:nth-child(1)')
  await dragTo(page, [p1, [p1[0] + 10, p1[1] - 120]])
  await wait(600)
  check('拖到旁邊放開：回盤子，沒有吃', (await page.locator('.care-pal').getAttribute('data-ate')) === '0')
  await dragTo(page, [p1, mouth])
  await wait(700)
  check('拖到嘴邊就吃', (await page.locator('.care-pal').getAttribute('data-ate')) === '1')
  await shot(page, '39-平板-請它吃飯-反應')
  const seen = new Set()
  for (let i = 2; i <= 6; i++) {
    await wait(1100)
    await tapSel(page, `.care-plate:nth-child(${i})`)
    await wait(700)
    seen.add(await page.locator('.care-pal').getAttribute('data-taste'))
  }
  check('點一下也餵得到，反應有好幾種', (await page.locator('.care-pal').getAttribute('data-ate')) === '6' && seen.size >= 2, [...seen].join('、'))
  const after = (await getKv(page, 'pals'))?.[OLD]
  check('餵六次只算一次陪伴', after?.together === 13 && after?.togetherDay?.n === 1, `${after?.together}`)
  await go(page, { name: 'friend-care', key: OLD, care: 'wash' })
  await page.waitForSelector('.care-shower')
  await wait(1500)
  const [cx, cy] = await center(page, '.care-pal')
  await dragTo(page, [[cx - 140, cy - 90], [cx + 140, cy - 60], [cx - 140, cy], [cx + 140, cy + 50], [cx - 120, cy + 110]], 10)
  await wait(400)
  check('搓一搓有泡泡', Number(await page.locator('.care-pal').getAttribute('data-bubbles')) > 16)
  await shot(page, '40-平板-幫它洗澡')
  await tapSel(page, '.care-shower')
  await wait(1300)
  check('沖水後泡泡不見、亮晶晶', (await page.locator('.care-pal').getAttribute('data-clean')) === '1' && (await page.locator('.care-bub').count()) === 0)
  await shot(page, '41-平板-洗乾淨了')
  await go(page, { name: 'friend-care', key: OLD, care: 'corner' })
  await page.waitForSelector('.cp-opt')
  await wait(1500)
  await tapSel(page, '.cp-opt[data-opt="1"]')
  await tapSel(page, '.cp-part[data-part="toy"]')
  await wait(300)
  await tapSel(page, '.cp-opt[data-opt="2"]')
  await wait(400)
  const c = (await getKv(page, 'pals'))?.[OLD]?.corner
  check('床邊小角落：選了就記得', c?.bed === 1 && c?.toy === 2, JSON.stringify(c))
  await shot(page, '42-平板-床邊小角落')
  await tapSel(page, '.fc-back button')
  await wait(1200)
  check('照顧返回一步回朋友卡', (await route(page)).name === 'friend-card')
  await done(o, '照顧')
}

/** 晚安：找 → 蓋 → 睡；再進來直接是睡著的 */
const bed = async () => {
  const o = await open(TAB, kvOf(), DEL)
  const { page } = o
  await go(page, { name: 'bedtime' })
  await page.waitForSelector('.bed-spot')
  await wait(1500)
  check('晚安：先關燈找 3 位朋友', (await page.locator('.bedtime').getAttribute('data-phase')) === 'find' && (await page.locator('.bed-spot').count()) === 3)
  const pts = []
  for (let i = 1; i <= 3; i++) pts.push(await center(page, `.bed-spot:nth-child(${i}) .nap-pal`))
  await dragTo(page, [[600, 90], [pts[0][0], pts[0][1]]])
  await wait(300)
  check('手電筒照到一位', (await page.locator('.bedtime').getAttribute('data-found')) === '1')
  await shot(page, '43-平板-晚安-手電筒')
  await dragTo(page, [pts[0], pts[1], pts[2]])
  await wait(1400)
  check('都找到了：出現被子', (await page.locator('.bed-quilt').count()) === 3)
  await shot(page, '44-平板-晚安-蓋被子')
  // 一條拖、兩條點
  const q = await center(page, '.bed-quilt')
  await dragTo(page, [q, [q[0], q[1] - 120]])
  await wait(300)
  check('拖上去蓋好一位', (await page.locator('.bed-spot[data-tucked]').count()) === 1)
  for (let i = 0; i < 2; i++) {
    await tapSel(page, '.bed-quilt')
    await wait(350)
  }
  await wait(2000)
  check('點一下也蓋得好；大家睡著，停在這裡', (await page.locator('.bedtime').getAttribute('data-phase')) === 'night' && (await route(page)).name === 'bedtime')
  const st = await getKv(page, 'pals')
  check('哄睡算一次陪伴', st?.[OLD]?.togetherDay?.k?.includes('bed') && st?.[BABY]?.togetherDay?.k?.includes('bed'))
  await wait(2500)
  await shot(page, '13-平板-晚安-大家睡著')
  await go(page, { name: 'home' })
  await wait(1200)
  await go(page, { name: 'bedtime' })
  await wait(1200)
  check('同一天再進來：直接是睡著的樣子', (await page.locator('.bedtime').getAttribute('data-phase')) === 'night')
  await done(o, '晚安')
}

/** 認識新朋友：寶寶在旁邊、幫寶寶找、寶寶跟著描；恐龍動一動有夥伴 */
const meet = async () => {
  const o = await open(TAB, { ...kvOf(), 'friend.today': { date: D, art: 'tractor', seed: 669, L: 'C', word: 'car', id: BABY, seg: 'en' } }, DEL)
  const { page } = o
  await go(page, { name: 'friend' })
  await page.waitForSelector('.fm .en-lesson', { timeout: 30_000 })
  await wait(1500)
  check('認識：角落的朋友是寶寶（坐在蛋殼裡）', (await page.locator('.fm-buddy .is-s0').count()) >= 1)
  const L = await page.locator('.en-lesson').getAttribute('data-letter')
  // 認字母 → 描字：有「下一步」就點，描字時隨便畫一段放手（筆會帶著描完）
  const t0 = Date.now()
  while (Date.now() - t0 < 85_000 && !(await page.locator('[data-baby-trace]').count())) {
    if (await page.locator('.next-step').count()) await tapSel(page, '.next-step').catch(() => {})
    else {
      const b = await page.locator('.en-trace-svg').boundingBox({ timeout: 300 }).catch(() => null)
      if (b) await dragTo(page, [[b.x + b.width * 0.3, b.y + b.height * 0.3], [b.x + b.width * 0.6, b.y + b.height * 0.5]], 8).catch(() => {})
    }
    await wait(1000)
  }
  check('描完，寶寶跟著描一次', (await page.locator('[data-baby-trace]').count()) === 1, L ?? '')
  await wait(3200)
  await shot(page, '46-平板-認識-寶寶跟著描')
  check('寶寶那張紙不壓「下一步」', (await overlap(page, '.bt', '.next-step')) !== true)
  await go(page, { name: 'home' })
  await wait(800)
  check('認識的段落算陪伴', (await getKv(page, 'pals'))?.[BABY]?.togetherDay?.k?.includes('en'))
  await done(o, '認識')
}

const phone = async () => {
  const o = await open(PHONE, kvOf(), DEL)
  const { page } = o
  await page.waitForSelector('.fh-pal')
  await wait(600)
  check('手機：首頁沒有水平捲動', await noHScroll(page))
  await shot(page, '20-手機-首頁')
  const list = [
    [{ name: 'friend-card', key: OLD }, '.fc-care', '21-手機-朋友卡'],
    [{ name: 'friend-care', key: OLD, care: 'feed' }, '.care-plate', '25-手機-請它吃飯'],
    [{ name: 'friend-care', key: OLD, care: 'wash' }, '.care-shower', '26-手機-洗澡'],
    [{ name: 'friend-care', key: OLD, care: 'corner' }, '.cp-opt', '27-手機-床邊小角落'],
    [{ name: 'bedtime' }, '.bed-spot', '28-手機-晚安'],
  ]
  for (const [r, sel, name] of list) {
    await go(page, r)
    await page.waitForSelector(sel)
    await wait(900)
    check(`${name}：沒有水平捲動`, await noHScroll(page))
    await shot(page, name)
  }
  await done(o, '手機')
}

const only = process.env.ONLY?.split(',')
const parts = { grow, home, card, care, bed, phone, meet }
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
