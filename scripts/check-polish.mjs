// T-207 大改版驗收後的小問題：每一項的實機重現檢查。node scripts/check-polish.mjs [輸出資料夾]
// ONLY=memory,choices,tabs,midnight,late,hold,first,phone,close,maze,mazeEnd,eggReset,lostFriend,leaveSay,leaveLessons,stepGap,stepEdge,stepSweep,closePlay,leaveIdle,phoneEn,backTwice,partBoot,holdBack 只跑幾段（leaveLessons 是 leaveSay 裡離開三堂課的那一半，stepEdge、stepSweep 是 stepGap 裡下一步剛掛上來的那一刻、淡出結束前後的時間點）
// 照時間點離開、點擊的都在頁面裡計時（不受 Playwright 來回快慢影響）。
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'
import { startVite } from './devserver/start.mjs'
import { armed, baseKv, center, dragTo, getKv, go, gone, noHScroll, open as openAt, overlap, pages, putKv, route, tapSel, todayStr, wait } from './devserver/dex-kit.mjs'

const OUT = path.resolve(process.argv[2] ?? 'test-results/check-polish')
fs.mkdirSync(OUT, { recursive: true })
const vite = await startVite({ name: 'polish', portEnv: 'POLISH_PORT', tail: '不合格 ? 項' })
const URL = `${vite.origin}/dodo-adventure/`
const results = []
const check = (name, pass, detail = '') => {
  results.push(!!pass)
  console.log(`${pass ? '✓' : '✗'} ${name}${detail ? `：${detail}` : ''}`)
}
const browser = await chromium.launch()
const TAB = { width: 1200, height: 786 }
const PHONE = { width: 390, height: 844 }
const D = todayStr()
const BABY = 'stk-test-13'
const PAL = 'stk-test-5'
const kvOf = (more = {}) => ({
  ...baseKv(14, { freePlay: 'always' }),
  'friend.today': { date: D, art: 'automobile', seed: 77, L: 'C', word: 'car', id: BABY, seg: 'done' },
  'friend.stamps': { [BABY]: { L: ['C'], n: [3], g: [] } },
  pals: { [BABY]: { together: 1, shownStage: 0 }, [PAL]: { together: 5, shownStage: 1 } },
  buddy: { date: D, id: PAL },
  'pals.grew': D,
  ...more,
})
const open = (kv, vp = TAB, del = ['lesson.log', 'drive.state', 'fire.state']) => openAt(URL, browser, vp, kv, del)
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) })
const done = async (o, what) => {
  check(`${what}：沒有錯誤`, o.errors.length === 0, o.errors.slice(0, 3).join(' | '))
  await o.ctx.close()
}

/** 聲音都記下來：k 台詞或音效、left 是不是已經離開 from 那個畫面、t 時間；語音被切掉記 stop */
const spy = (page, from) =>
  page.evaluate(async (from) => {
    const [a, g, f, n] = await Promise.all(['lib/audio.ts', 'games/kit/sound.ts', 'games/fossil/sound.ts', 'lib/nav.ts'].map((x) => import(`/dodo-adventure/src/${x}`).catch(() => ({}))))
    window.__log = []
    window.__to = (r, back) => n.go(r, back ? { back: true } : {})
    const note = (k) => window.__log.push({ k, left: n.currentRoute().name !== from, t: performance.now() })
    for (const [who, set] of Object.entries({ sfx: a.sfx, gameSfx: g.gameSfx, fossilSfx: f.fossilSfx }))
      for (const k of Object.keys(set ?? {})) {
        const fn = set[k]
        if (typeof fn === 'function') set[k] = (...x) => (note(`${who}.${k}`), fn(...x))
      }
    a.onSpeech((e) => {
      if (e.type === 'whole' || (e.type === 'seg' && e.seg === 0)) note(e.key)
      if (e.type === 'stop') note('stop')
      if (e.type === 'end') note(`end:${e.key}`)
    })
  }, from)
const log = (page) => page.evaluate(() => window.__log)
const heard = (page, k, n = 1) => page.waitForFunction(([k, n]) => window.__log.filter((x) => x.k === k).length >= n, [k, n], { timeout: 60_000 })
/** 聽到第 n 次 k 之後 ms 毫秒，換到 to */
const leaveAt = (page, k, ms, to, { n = 1, back = true } = {}) =>
  page.evaluate(
    ([k, ms, to, n, back]) => {
      const id = setInterval(() => {
        if (window.__log.filter((x) => x.k === k).length < n) return
        clearInterval(id)
        const at = window.__log.filter((x) => x.k === k)[n - 1].t
        setTimeout(() => window.__to(to, back), Math.max(0, at + ms - performance.now()))
      }, 5)
    },
    [k, ms, to, n, back],
  )
/** 翻翻牌：把每一對翻開（從第一對到最後一對） */
const flipAll = async (page) => {
  await page.waitForSelector('.mm[data-turn], .mm:not([data-hold])', { timeout: 20_000 })
  const keys = await page.locator('.mm-card').evaluateAll((x) => x.map((e) => e.dataset.pair))
  for (const p of new Set(keys))
    for (const i of keys.flatMap((q, i) => (q === p ? [i] : []))) {
      await tapSel(page, `.mm-card[data-card="${i}"]`)
      await wait(160)
    }
}
const memKv = (level) => ({ 'memory.progress': { level, recent: [], taught: [1], streak: 0, themes: [], backs: [], pics: [], deck: 'pics', decks: [] } })

/** 1. 翻翻牌玩完：再一局、回首頁不蓋到牌 */
const memory = async () => {
  for (const [level, n] of [[1, 4], [2, 6], [3, 8], [4, 10], [5, 12]]) {
    const o = await open(kvOf(memKv(level)))
    const { page } = o
    await go(page, { name: 'logic-play', game: 'memory' })
    await page.waitForSelector('.mm-card', { timeout: 20_000 })
    await armed(page)
    await flipAll(page)
    await page.waitForSelector('[data-next="home"]', { timeout: 20_000 })
    await wait(1400)
    const r = await page.evaluate(() => {
      const box = (e) => e.getBoundingClientRect()
      const cards = [...document.querySelectorAll('.mm-card')].map(box)
      const hit = []
      for (const b of document.querySelectorAll('[data-next]')) {
        const c = box(b)
        // 圓鈕外面還有 10px 的黃圈、牌外面有 9px 的框
        cards.forEach((k, i) => k.right + 9 > c.left - 10 && k.left - 9 < c.right + 10 && k.bottom + 9 > c.top - 10 && k.top - 9 < c.bottom + 10 && hit.push(`${b.dataset.next}×${i}`))
      }
      const apart = cards.every((a, i) => cards.every((b, j) => i === j || a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top))
      return { n: cards.length, hit, apart, min: Math.round(Math.min(...cards.map((c) => c.width))), out: cards.some((c) => c.left < 0 || c.top < 0) }
    })
    await shot(page, `01-翻翻牌-玩完-${n}張`)
    check(`翻翻牌 ${n} 張玩完：再一局、回首頁沒有蓋到牌`, r.n === n && !r.hit.length, r.hit.join(' '))
    check(`翻翻牌 ${n} 張玩完：牌不互相疊、在畫面裡、還有 100px 寬`, r.apart && !r.out && r.min >= 100, `${r.min}px`)
    check(`翻翻牌 ${n} 張玩完：牌不壓返回鍵`, (await overlap(page, '.back-btn', '.mm-card')) !== true)
    await done(o, `翻翻牌 ${n} 張`)
  }
}

/** 2. 玩完停在「再玩一次／回首頁」：離開之後不再接著說；沒離開的照舊 */
const choices = async () => {
  for (const [how, to] of [['點小房子', null], ['返回', { name: 'logic' }]]) {
    const o = await open(kvOf(memKv(1)))
    const { page } = o
    await go(page, { name: 'logic-play', game: 'memory' })
    await page.waitForSelector('.mm-card', { timeout: 20_000 })
    await wait(1500)
    await spy(page, 'logic-play')
    if (to) await leaveAt(page, 'mm.again', 350, to)
    await flipAll(page)
    if (!to) {
      await heard(page, 'mm.again')
      await wait(350)
      await tapSel(page, '[data-next="home"]')
    }
    await gone(page, to?.name ?? 'home')
    await wait(2500)
    const l = await log(page)
    check(`玩完畫面${how}：第一句真的說到一半`, l.some((x) => x.k === 'mm.again' && !x.left) && !l.some((x) => x.k === 'end:mm.again'))
    check(`玩完畫面${how}離開：不再說 Or go home?`, !l.some((x) => x.k === 'd.next.home'), l.filter((x) => x.left).map((x) => x.k).join())
    await done(o, `玩完畫面${how}`)
  }
  // 沒離開：兩句照順序說，9 秒沒選再說一次、只再說一次；點畫面再說一次；再一局照舊
  const o = await open(kvOf(memKv(1)))
  const { page } = o
  await go(page, { name: 'logic-play', game: 'memory' })
  await page.waitForSelector('.mm-card', { timeout: 20_000 })
  await wait(1500)
  await spy(page, 'logic-play')
  await flipAll(page)
  await heard(page, 'd.next.home', 2)
  await wait(13_000)
  const said = (await log(page)).filter((x) => x.k === 'mm.again' || x.k === 'd.next.home').map((x) => x.k)
  check('玩完畫面沒離開：兩句照順序，9 秒後再說一次，不一直唸', said.join() === 'mm.again,d.next.home,mm.again,d.next.home', said.join())
  await page.touchscreen.tap(600, 700)
  await heard(page, 'd.next.home', 3)
  check('玩完畫面沒離開：點畫面再說一次', true)
  await wait(1500)
  await tapSel(page, '[data-next="again"]')
  await wait(900)
  check('玩完畫面：再一局照舊', (await page.locator('.mm').getAttribute('data-matched')) === '0')
  await done(o, '玩完畫面沒離開')
}

/** 3. 兩個分頁同時開：誰後寫都不能蓋掉另一邊的 */
const mod = (page, file, fn, arg) => page.evaluate(`(async (arg) => { const m = await import('/dodo-adventure/src/${file}'); return (${fn})(m, arg) })(${JSON.stringify(arg ?? null)})`)
const tabs = async () => {
  const kv = kvOf()
  delete kv['friend.today']
  kv.achieve = { ...kv.achieve, seen: kv.achieve.seen.slice(0, 13) }
  const o = await open(kv, TAB, ['lesson.log', 'friend.today', 'friend.days'])
  const A = o.page
  const B = await o.ctx.newPage()
  B.on('pageerror', (e) => o.errors.push(String(e)))
  await B.goto(URL)
  await B.waitForSelector('.fh')
  await wait(900)
  const id = await mod(A, 'lessons/friend/today.ts', 'async (m) => (await m.hatch(await m.ensureToday())).id')
  await mod(A, 'lib/pals-store.ts', '(m, k) => { m.together(k, "play"); m.together(k, "feed") }', PAL)
  await wait(400)
  // B 還是舊的記憶體：點一張發光的貼紙、陪伴別人、也陪同一位
  await mod(B, 'lib/achievements.ts', '(m) => m.markSeen(m.album().find((s) => s.fresh))')
  await mod(B, 'lib/pals-store.ts', '(m, k) => { m.together(k, "feed"); m.together("stk-test-3", "play") }', PAL)
  await wait(500)
  let a = await getKv(A, 'achieve')
  let p = await getKv(A, 'pals')
  check('兩個分頁：A 孵的朋友，B 寫入之後還在', a.log.some((m) => m.id === id) && a.log.length === 15, `${a.log.length} 位`)
  check('兩個分頁：B 點過的貼紙記下來', a.seen.includes(BABY))
  check('兩個分頁：A 孵的寶寶養成紀錄還在', p[id]?.shownStage === 0)
  check('兩個分頁：同一位朋友兩邊的陪伴都算；餵一天只算一次', p[PAL].together === 7 && p[PAL].togetherDay?.n === 2, `陪伴 ${p[PAL].together}、今天 ${p[PAL].togetherDay?.n}`)
  check('兩個分頁：B 陪的另一位也在', p['stk-test-3']?.together === 4)
  // 反過來：B 再寫，A 再寫；一天最多 3 次照舊
  await mod(B, 'lib/pals-store.ts', '(m, k) => { m.together(k, "play"); m.together(k, "play") }', PAL)
  await wait(300)
  await mod(A, 'lib/pals-store.ts', '(m, k) => { m.together(k, "play"); m.together(k, "play") }', PAL)
  await mod(A, 'lib/pals-store.ts', '(m, k) => m.setAcc(k, "crown")', 'stk-test-3')
  await wait(300)
  p = await getKv(A, 'pals')
  check('兩個分頁：同一位一天還是最多 3 次', p[PAL].together === 8 && p[PAL].togetherDay?.n === 3, `陪伴 ${p[PAL].together}、今天 ${p[PAL].togetherDay?.n}`)
  check('兩個分頁：挑配件不蓋掉陪伴', p['stk-test-3'].together === 4 && p['stk-test-3'].acc === 'crown')
  // 兩邊同時（不等對方寫完）
  await Promise.all([A, B].map((pg, i) => mod(pg, 'lib/pals-store.ts', '(m, k) => m.together(k, "play")', `stk-test-${8 + i}`)))
  await wait(300)
  p = await getKv(A, 'pals')
  check('兩個分頁：同時寫，兩位都在', p['stk-test-8']?.together === 4 && p['stk-test-9']?.together === 4)
  a = await getKv(A, 'achieve')
  check('存檔格式不變', a.v === 2 && Object.keys(a).sort().join() === Object.keys(kv.achieve).sort().join(), Object.keys(a).sort().join())
  await A.reload()
  await A.waitForSelector('.fh')
  await wait(900)
  check('重新整理：剛孵的朋友在圖鑑裡', (await A.locator('.sb-slot').count()) === 15, `${await A.locator('.sb-slot').count()} 位`)
  await B.close()
  // 一個分頁連著存好幾次（不等寫完）：一次都不多、一次都不少
  const keys = Array.from({ length: 5 }, (_, i) => `stk-test-${i + 8}`)
  const was = await getKv(A, 'pals')
  await mod(A, 'lib/pals-store.ts', '(m, ks) => { for (const k of ks) { m.together(k, "bed"); m.together(k, "wash"); m.setAcc(k, "crown") } }', keys)
  await mod(A, 'lib/achievements.ts', '(m) => { for (let i = 0; i < 4; i++) m.hatchFriend({ art: "lion", seed: 40 + i }, `many-${i}`) }')
  await wait(500)
  p = await getKv(A, 'pals')
  a = await getKv(A, 'achieve')
  const plus = keys.map((k) => p[k].together - (was[k]?.together ?? 3))
  check('一個分頁連著存：陪伴不多不少、朋友都在', plus.join() === '2,2,2,2,2' && a.log.length === 19 && (await mod(A, 'lib/achievements.ts', '(m) => m.album().length')) === 19, `${plus.join()}、${a.log.length} 位`)
  // 玩、星星、修好次數一天可以算好幾次，重複加就看得出來
  const stars = (s) => s.picks.length * 5 + s.card.stars
  const [s0, f0, p0] = [stars(a), a.fixes, p['stk-test-7']?.together ?? 3]
  await A.evaluate(async () => {
    const [m, q] = await Promise.all(['achievements', 'pals-store'].map((f) => import(`/dodo-adventure/src/lib/${f}.ts`)))
    for (let i = 0; i < 3; i++) {
      m.beginRound('ph-start')
      m.noteAttempt({ game: 'ph-start', itemId: 'x', skill: 'x', answer: 'x', level: 1, phase: 'quiz', firstTryCorrect: false, attempts: 2, hintUsed: false, metrics: { fixed: 1 } }, false)
      m.endRound('ph-start')
      q.together('stk-test-7', 'play')
    }
  })
  await wait(600)
  a = await getKv(A, 'achieve')
  p = await getKv(A, 'pals')
  check('一個分頁連著玩 3 次：星星、修好次數、玩都剛好', stars(a) - s0 === 6 && a.fixes - f0 === 3 && p['stk-test-7'].together - p0 === 3, `星星 +${stars(a) - s0}、修好 +${a.fixes - f0}、玩 +${p['stk-test-7'].together - p0}`)
  // 重置學習進度（清本機那一步）：另一個還開著的分頁不會把舊的寫回來
  const C = await o.ctx.newPage()
  C.on('pageerror', (e) => o.errors.push(String(e)))
  await C.goto(URL)
  await C.waitForSelector('.fh')
  await wait(900)
  await mod(A, 'lib/reset.ts', '(m) => m.wipeLocal({ keepDrawings: true })')
  await A.reload()
  await A.waitForSelector('.fh')
  await wait(900)
  const now = await mod(A, 'lessons/friend/today.ts', 'async (m) => (await m.hatch(await m.ensureToday())).id')
  await wait(400)
  // 舊分頁：真的用手點一隻以前的朋友，再陪牠玩
  const slot = await C.locator('.sb-slot').nth(2).boundingBox()
  await C.touchscreen.tap(slot.x + slot.width / 2, slot.y + slot.height / 2)
  await mod(C, 'lib/pals-store.ts', '(m, k) => { m.together(k, "play"); m.together(k, "feed") }', PAL).catch(() => {})
  await mod(C, 'lib/achievements.ts', '(m) => m.hatchFriend({ art: "lion", seed: 77 }, "old-tab")').catch(() => {})
  await wait(1500)
  await C.waitForSelector('.fh')
  await mod(A, 'lib/pals-store.ts', '(m, k) => m.together(k, "play")', now)
  await wait(500)
  a = await getKv(A, 'achieve')
  p = await getKv(A, 'pals')
  check('重置後：舊分頁不會把舊貼紙、舊陪伴寫回來，新的朋友還在', a.log.map((m) => m.id).join() === now && Object.keys(p).join() === now && p[now].together === 1, `${a.log.length} 位、養成 ${Object.keys(p).length} 位`)
  check('重置後：舊分頁自己換成新的，不卡住', (await C.locator('.sb-slot').count()) === 1, `${await C.locator('.sb-slot').count()} 位`)
  await done(o, '兩個分頁')
}

/** 重置之後，另一個還沒孵蛋的舊分頁用手敲蛋：重新載入後今天那一格不是空白、孵得出來、點得進去 */
const eggReset = async () => {
  const kv = kvOf()
  delete kv['friend.today']
  const o = await open(kv, TAB, ['lesson.log', 'friend.today', 'friend.days'])
  const A = o.page
  const B = await o.ctx.newPage()
  B.on('pageerror', (e) => o.errors.push(String(e)))
  await B.goto(URL)
  await B.waitForSelector('.fh-egg')
  await wait(900)
  await mod(A, 'lib/reset.ts', '(m) => m.wipeLocal({ keepDrawings: true })')
  let loads = 0
  B.on('load', () => loads++)
  // 平板重新載入比較慢：舊的這一頁還會再活一下，寫到一半的都存得進去（太快的話，修之前也量不到空白格）
  await B.route(URL, async (r) => {
    await wait(800)
    await r.continue()
  })
  const knock = async (n) => {
    for (let i = 0; i < n && (await B.locator('.fh-egg').count()); i++) {
      await tapSel(B, '.fh-egg')
      await wait(700)
    }
  }
  await knock(3)
  for (let i = 0; i < 100 && !loads; i++) await wait(50)
  await B.waitForSelector('.fh-egg, .fh-new')
  await wait(900)
  const filled = async () => (await B.locator('.fh-egg, .fh-new-art > *').count()) > 0
  await shot(B, 'egg-reset')
  check('重置後舊分頁敲蛋：重新載入，今天那一格不是空白', loads === 1 && (await filled()), `載入 ${loads} 次`)
  await knock(3)
  await B.waitForSelector('.fh-new', { timeout: 10_000 })
  await wait(1200)
  const t = await getKv(B, 'friend.today')
  const ids = (await getKv(B, 'achieve'))?.log.map((m) => m.id) ?? []
  check('重置後舊分頁敲蛋：今天的朋友在圖鑑裡，只有一位', !!t?.id && ids.join() === t.id && (await filled()), `${ids.length} 位`)
  await tapSel(B, '.fh-new')
  await gone(B, 'friend')
  check('重置後舊分頁敲蛋：今天的朋友點得進去', true)
  await done(o, '重置後舊分頁敲蛋')
}

/** 今天的蛋記了「已孵」、圖鑑卻沒有這一位：打開首頁自己補回來，點得進朋友卡 */
const lostFriend = async () => {
  const lost = { date: D, art: 'lion', seed: 77, L: 'C', word: 'lion', hid: 'lost-1', id: 'lost-1', seg: 'done' }
  const o = await open(kvOf({ 'friend.today': lost, 'friend.stamps': { 'lost-1': { L: ['C'], n: [3], g: [] } } }))
  const { page } = o
  await page.waitForSelector('.fh-new')
  await wait(900)
  const a = await getKv(page, 'achieve')
  check('今天的朋友不在圖鑑：補回來，不是空白格', (await page.locator('.fh-new-art > *').count()) > 0 && a.log.length === 15 && a.log.filter((m) => m.id === 'lost-1').length === 1, `${a.log.length} 位`)
  check('今天的朋友不在圖鑑：印章還在', (await page.locator('.fh-new-marks').innerText()).replace(/\s/g, '') === 'C3')
  await tapSel(page, '.fh-new')
  await gone(page, 'friend-card')
  await wait(900)
  await shot(page, 'lost-friend-card')
  check('今天的朋友不在圖鑑：朋友卡有東西', (await page.locator('.fc[data-key="lost-1"] .fc-card').count()) === 1)
  await done(o, '今天的朋友不在圖鑑')
}

/** 迷宮走完，正在說 A bigger maze? 就離開：不再說 Another maze? */
const mazeEnd = async () => {
  const o = await open(kvOf({ 'maze.progress': { level: 2, recent: [], taught: [1, 2, 3, 4], sigs: [], theme: 'fish', goal: 'apple' } }))
  const { page } = o
  await go(page, { name: 'logic-play', game: 'maze' })
  await page.waitForSelector('.mz .mz-cell', { timeout: 20_000 })
  await armed(page)
  await spy(page, 'logic-play')
  await leaveAt(page, 'mz.harder', 300, { name: 'home' })
  for (let i = 0; i < 80; i++) {
    const nx = await page.locator('.mz').getAttribute('data-next')
    if (nx === '-1') break
    await tapSel(page, `.mz-cell[data-cell="${nx}"]`)
    await wait(260)
  }
  await gone(page, 'home')
  await wait(2500)
  const l = await log(page)
  check('迷宮走完：A bigger maze? 真的說到一半', l.some((x) => x.k === 'mz.harder' && !x.left) && !l.some((x) => x.k === 'end:mz.harder'), l.map((x) => (x.left ? '（離開後）' : '') + x.k).join())
  check('迷宮走完說到一半離開：不再多說一句', !l.some((x) => x.left && /^mz\./.test(x.k)) && !l.some((x) => x.left && x.k === 'd.next.home'), l.filter((x) => x.left).map((x) => x.k).join())
  await done(o, '迷宮走完離開')
}

/** 4. 時間用完停在睡著畫面，螢幕亮著過午夜 */
const midnight = async () => {
  const o = await open({ ...kvOf(), settings: { ...kvOf().settings, dailyMinutes: 1 }, [`usage:${D}`]: 3600 }, TAB, ['lesson.log'])
  const { page } = o
  await page.waitForSelector('.bedtime', { timeout: 15_000 })
  await wait(1200)
  // 家長按住右上角 3 秒 → 算一題 → 選單
  const c = await page.locator('.parent-corner').boundingBox()
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2)
  await page.mouse.down()
  await page.waitForSelector('.gate .q', { timeout: 8000 })
  await page.mouse.up()
  const [x, y] = (await page.locator('.gate .q').innerText()).match(/\d+/g).map(Number)
  for (const k of String(x + y)) await page.locator(`.keypad button[aria-label="${k}"]`).click()
  await page.locator('.keypad button', { hasText: '確定' }).click()
  await page.waitForSelector('.gate .stack')
  const menu = () => page.locator('.gate').innerText()
  check('過午夜以前：沒有房子、選單寫用完、可以延長', (await page.locator('.bedtime .back-btn').count()) === 0 && /已經用完/.test(await menu()) && /再玩 10 分鐘/.test(await menu()))
  const now = await page.evaluate(() => Date.now())
  const next = new Date(now)
  next.setHours(24, 0, 30, 0)
  await page.clock.setFixedTime(next)
  await wait(12_000)
  check('過午夜：選單自己換成還沒用完', /還沒用完/.test(await menu()) && !/再玩 10 分鐘/.test(await menu()), (await menu()).replace(/\s+/g, ' '))
  await page.getByRole('button', { name: '維持休息' }).click()
  await wait(700)
  check('過午夜：回首頁的房子出來了、下面的小字也換了', (await page.locator('.bedtime .back-btn').count()) === 1 && /還有時間/.test(await page.locator('.bedtime .note').innerText()))
  await shot(page, '04-睡著畫面-過午夜')
  if (await page.locator('.bedtime .back-btn').count()) {
    await tapSel(page, '.bedtime .back-btn')
    await wait(1500)
  }
  check('過午夜：點房子回得去首頁', (await route(page)).name === 'home', (await route(page)).name)
  await done(o, '過午夜')
}

/** 5. 推倒塔、挖化石：等待之後已經離開就不出聲 */
const lateFossil = async (what, act) => {
  const o = await open(kvOf())
  const { page } = o
  await page.evaluate(() => (Math.random = ((n) => () => [0.9, 0.3, 0.6][n++ % 3])(0)))
  await go(page, { name: 'logic-play', game: 'fossil' })
  await page.waitForSelector('.fs[data-items]:not([data-items="0"])', { timeout: 20_000 })
  await wait(1500)
  await spy(page, 'logic-play')
  await act(page)
  const b = await page.locator('.fs-world').boundingBox()
  const pts = []
  for (let y = b.y + 30, i = 0; y < b.y + b.height - 10; y += 48, i++) pts.push(...(i % 2 ? [[b.x + b.width - 20, y], [b.x + 20, y]] : [[b.x + 20, y], [b.x + b.width - 20, y]]))
  await dragTo(page, pts, 4)
  await gone(page, 'logic')
  await wait(3000)
  const l = await log(page)
  const bad = l.filter((x) => x.left && /^(sfx|gameSfx|fossilSfx|fs)\./.test(x.k)).map((x) => x.k)
  check(`挖化石${what}離開：不再出聲`, !bad.length, bad.join() || `離開前 ${l.filter((x) => !x.left).length} 聲`)
  await done(o, `挖化石${what}`)
}
const late = async () => {
  await lateFossil('骨頭飛過去時', (page) => leaveAt(page, 'fossilSfx.click', 200, { name: 'logic' }, { n: 2 }))
  await lateFossil('拼好了要說 Who is it 之前', (page) =>
    page.evaluate(() => {
      const id = setInterval(() => {
        if (document.querySelector('.fs')?.dataset.phase !== 'show') return
        clearInterval(id)
        window.__to({ name: 'logic' }, true)
      }, 5)
    }),
  )
  const o = await open(kvOf({ 'blocks.topple': { recent: [], lastSurprise: false, rounds: 3 } }))
  const { page } = o
  await go(page, { name: 'logic-play', game: 'blocks' })
  await page.waitForSelector('[data-blocks-pick] [data-pick="free"]', { timeout: 20_000 })
  await wait(1200)
  await tapSel(page, '[data-blocks-pick] [data-pick="free"]')
  await page.waitForSelector('[data-logic-game="blocks-free"]', { timeout: 15_000 })
  await wait(2500)
  for (const [s, at] of [['brick-2', 0.3], ['brick-3', 0.55]]) {
    const g = await page.evaluate(() => {
      const r = document.querySelector('.bk-free .bk-board > g').getBoundingClientRect()
      return { x: r.left, w: r.width, y: r.bottom - Math.min(60, r.height * 0.5) }
    })
    await tapSel(page, `[data-shape="${s}"]`)
    await wait(250)
    await page.touchscreen.tap(g.x + g.w * at, g.y)
    await wait(500)
  }
  await spy(page, 'logic-play')
  // 這一輪固定是打嗝：恐龍 0.05、驚喜 0.05（有）、0.9（打嗝）
  await page.evaluate(() => (Math.random = ((n) => () => [0.05, 0.05, 0.9][n++ % 3])(0)))
  await tapSel(page, '.bk-free [aria-label="完成"]')
  await page.waitForSelector('[data-topple="ready"]', { timeout: 20_000 })
  check('推倒塔：這一輪是打嗝', (await page.locator('.tp').getAttribute('data-topple-surprise')) === 'hiccup')
  // 第二聲嗝說完：停 0.45 秒、擺姿勢 0.35 秒，第三聲之前離開
  await leaveAt(page, 'end:bk.tp.hic', 600, { name: 'logic' }, { n: 2 })
  await wait(500)
  await tapSel(page, '[data-topple-dino] .tp-dino-art')
  await gone(page, 'logic')
  await wait(3000)
  const l = await log(page)
  const bad = l.filter((x) => x.left && /^(sfx\.|bk\.)/.test(x.k)).map((x) => x.k)
  check('推倒塔第三聲嗝之前離開：不再出聲', !bad.length, bad.join() || `離開前 ${l.filter((x) => !x.left).length} 聲`)
  await done(o, '推倒塔')
}

/** 6. 手還按著就離開：在淡出的舊畫面放開、移動都不算 */
const holdOne = async (name, game, ready, from, moves) => {
  const o = await open(kvOf({ 'drive.state': { cars: [], weather: 'sun', rounds: 3 }, 'fire.state': { place: null, rounds: 3 } }), TAB, ['lesson.log'])
  const { page } = o
  await page.evaluate(() => (Math.random = () => 0.1))
  await go(page, { name: 'logic-play', game })
  await ready(page)
  await spy(page, 'logic-play')
  const [x, y] = await from(page)
  // 要滑過去的地方先量好：離開後舊畫面只再留 0.4 秒，那時候才量，電腦忙的時候板子已經不在了（會等到逾時）
  const path = moves ? await moves(page) : []
  const cdp = await o.ctx.newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] })
  await wait(150)
  await page.evaluate(() => window.__to({ name: 'logic' }, true))
  await gone(page, 'logic')
  const still = await page.locator('.drv-view, .fr-view').count()
  // 照順序連著送，不一步一步等：放開的時候舊畫面要還在
  await Promise.all([
    ...path.map((p) => cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p[0], y: p[1], id: 1 }] })),
    cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }),
  ])
  const phase = await page.evaluate(() => document.querySelector('.drv-view, .fr-view')?.dataset.phase)
  await wait(2500)
  const l = await log(page)
  const bad = l.filter((x) => x.left && /^(sfx|gameSfx|drv|fr)\./.test(x.k)).map((x) => x.k)
  check(`${name}：手還按著就離開，放開不算`, still === 1 && !bad.length, `${bad.join() || '安靜'}（放開時舊畫面${still ? `還在 ${phase}` : '不在了'}）`)
  await done(o, name)
}
const pt = async (page, x, y) => {
  const b = await page.locator('.gb').boundingBox()
  return [b.x + (x / 1120) * b.width, b.y + (y / 600) * b.height]
}
const hold = async () => {
  const cars = async (page) => (await page.waitForSelector('.drv-card'), await wait(1500))
  const drawing = async (page) => (await cars(page), await tapSel(page, '.drv-card'), await page.waitForSelector('.drv-prop'), await wait(400))
  const road = async (page) => {
    await drawing(page)
    for (const s of [[330, 300], [540, 390]]) (await page.touchscreen.tap(...(await pt(page, ...s))), await wait(150))
    await wait(300)
  }
  await holdOne('畫路：選車', 'drive', cars, (p) => center(p, '.drv-card'))
  await holdOne('畫路：畫到車庫', 'drive', road, (p) => pt(p, 740, 260), async (p) => [await pt(p, 860, 220), await pt(p, 940, 200), await pt(p, 985, 190), await pt(p, 1010, 190)])
  await holdOne('畫路：放小橋', 'drive', road, (p) => center(p, '[data-prop-btn="bridge"]'))
  await holdOne('畫路：重畫', 'drive', road, (p) => center(p, '.drv-redo'))
  await holdOne('畫路：出發', 'drive', road, (p) => center(p, '.drv-go'))
  const station = async (page) => (await page.waitForSelector('.fr-truck-btn'), await wait(1500))
  const spraying = async (page) => (await station(page), await tapSel(page, '.fr-truck-btn'), await page.waitForSelector('.fr-view[data-phase="spray"]'), await wait(1500))
  await holdOne('消防車：出發', 'fire', station, (p) => center(p, '.fr-truck-btn'))
  await holdOne('消防車：噴水拖到煙', 'fire', spraying, (p) => pt(p, 1080, 560), async (p) => {
    const s = await p.evaluate(() => import('/dodo-adventure/src/games/fire/plan.ts').then((m) => m.SCENES[document.querySelector('.fr-view').dataset.place].smokes))
    return Promise.all(s.map((q) => pt(p, q.x, q.y - 50)))
  })
  await holdOne('消防車：梯子', 'fire', async (page) => {
    await spraying(page)
    const s = await page.evaluate(() => import('/dodo-adventure/src/games/fire/plan.ts').then((m) => m.SCENES[document.querySelector('.fr-view').dataset.place].smokes))
    for (const q of s) for (let j = 0; j < 7; j++) (await page.touchscreen.tap(...(await pt(page, q.x, q.y - 50))), await wait(130))
    await page.waitForSelector('.fr-ladder')
    await wait(800)
  }, (p) => center(p, '.fr-ladder'))
}

/** 7. 新畫面的第一句不能被舊畫面卸載時切掉 */
const firstLine = async (name, kv, from, to, key, back) => {
  const o = await open(kvOf(kv))
  const { page } = o
  await go(page, from.route)
  await page.waitForSelector(from.sel, { timeout: 30_000 })
  await wait(2500)
  await spy(page, from.route.name)
  await page.evaluate(([to, back]) => window.__to(to, back), [to, back])
  await heard(page, key)
  await wait(2500)
  const l = await log(page)
  const at = l.findIndex((x) => x.k === key && x.left)
  const cut = l.slice(at + 1).find((x) => x.k === 'stop')
  check(`${name}：第一句沒有被切掉`, at >= 0 && !cut && l.some((x) => x.k === `end:${key}`), cut ? `說了 ${Math.round(cut.t - l[at].t)} 毫秒就停` : '')
  await done(o, name)
}
const first = async () => {
  const seen = { 'corner.seen': ['blocks', 'fossil', 'drive', 'fire', 'maze', 'memory'], 'drive.state': { cars: [], weather: 'sun', rounds: 3 }, 'fire.state': { place: null, rounds: 3 } }
  await firstLine('中文課回朋友卡', {}, { route: { name: 'lesson', subject: 'chinese', via: BABY }, sel: '.zh-buddy' }, { name: 'friend-card', key: BABY }, 'fd.card.hi', true)
  await firstLine('遊戲角進畫路開車', seen, { route: { name: 'logic' }, sel: '[data-pick]' }, { name: 'logic-play', game: 'drive' }, 'drv.pick', false)
  await firstLine('遊戲角進消防車', seen, { route: { name: 'logic' }, sel: '[data-pick]' }, { name: 'logic-play', game: 'fire' }, 'fr.bell', false)
  // 選單說 Pick a game! 的時候就走：Something new! 不能跑到首頁說
  const o = await open(kvOf({ 'corner.seen': ['blocks', 'fossil', 'maze', 'memory'] }))
  const { page } = o
  await spy(page, 'logic')
  await leaveAt(page, 'lg.pick.intro', 300, { name: 'home' })
  await go(page, { name: 'logic' })
  await heard(page, 'lg.pick.intro')
  await gone(page, 'home')
  await wait(2500)
  const l = (await log(page)).map((x) => x.k)
  check('選單說到一半回首頁：不說 Something new!', !l.includes('lg.pick.new'), l.join())
  await done(o, '選單說到一半回首頁')
}

/**
 * T-208：離開一個畫面之後，舊畫面不再說話，下一個畫面的第一句說得完。
 * 每一段走兩次：舊畫面第一句說到一半（300 毫秒）就離開；安靜的時候離開。都從首頁重新進去，同一個分頁一段接一段走。
 * [名稱, 從哪裡, 等到什麼出現, 到哪裡, 往回, 下一個畫面的第一句（null：下一個畫面不說話）, 舊畫面的台詞, 只走一次時：聽到什麼之後幾毫秒離開]
 */
const HOME = { name: 'home' }
const LOGIC = { name: 'logic' }
const PLAY_FREE = { name: 'play', game: 'd-free', station: 'draw' }
const PLAY_COLOR = { name: 'play', game: 'd-color', station: 'draw', pic: 'fish' }
const corner = (game) => ({ name: 'logic-play', game })
const PICK_HOPS = [
  ['畫畫選單回首頁', { name: 'draw' }, '[data-draw-pick]', HOME, true, null, /^d\.pick/],
  ['畫畫選單進著色本', { name: 'draw' }, '[data-draw-pick]', { name: 'coloring' }, false, /^d\.book/, /^d\.pick/],
  ['畫畫選單進自由畫', { name: 'draw' }, '[data-draw-pick]', PLAY_FREE, false, /^d\.intro/, /^d\.pick/],
  ['自由畫回畫畫選單', PLAY_FREE, '.tool-room', { name: 'draw' }, true, /^d\.pick/, /^d\.(intro|free|idea)/],
]
const COLOR_HOPS = [
  // 第一次玩有示範：手正要開始塗、Scribble, scribble! 之前走掉
  ['塗一張圖示範到一半回著色本', PLAY_COLOR, '[data-paper]', { name: 'coloring' }, true, /^d\.book/, /^(d\.(intro|color)|teach)/, [/^sfx\.pop$/, 800]],
  ['著色本回畫畫選單', { name: 'coloring' }, '[data-coloring-book]', { name: 'draw' }, true, /^d\.pick/, /^d\.book/],
  ['著色本進一張圖', { name: 'coloring' }, '[data-coloring-book]', PLAY_COLOR, false, /^(d\.(intro|color)|teach)/, /^d\.book/],
  ['塗一張圖回著色本', PLAY_COLOR, '[data-paper]', { name: 'coloring' }, true, /^d\.book/, /^(d\.(intro|color)|teach)/],
]
const CORNER_HOPS = [
  ['積木回遊戲角', corner('blocks'), '[data-blocks-pick]', LOGIC, true, /^lg\.pick/, /^bk\./],
  ['畫路開車回遊戲角', corner('drive'), '.drv-card', LOGIC, true, /^lg\.pick/, /^drv\./],
  ['消防車回遊戲角', corner('fire'), '.fr-truck-btn', LOGIC, true, /^lg\.pick/, /^fr\./],
  ['挖化石回遊戲角', corner('fossil'), '.fs[data-items]:not([data-items="0"])', LOGIC, true, /^lg\.pick/, /^fs\./],
]
/** 台詞（不是音效、不是說完、不是停） */
const isLine = (x) => !/^(end:|stop$|sfx\.|gameSfx\.|fossilSfx\.)/.test(x.k)
/** 說完以前就聽到 stop 的台詞 */
const cutOf = (l) => l.filter((x, i) => isLine(x) && l.slice(i + 1).find((y) => y.k === 'stop' || y.k === `end:${x.k}`)?.k === 'stop')
const hops = async (what, list, kv = {}) => {
  const o = await open(kvOf(kv))
  const { page } = o
  await wait(2000)
  await spy(page, '')
  for (const mid of [true, false])
    for (const [name, from, sel, to, back, key, old, once] of list) {
      if (once && !mid) continue
      const [re, ms] = once ?? (mid ? [old, 300] : [null, 1800])
      await page.evaluate((r) => ((window.__log = []), window.__to(r)), from)
      await page.waitForSelector(sel, { timeout: 20_000 })
      if (re) await page.waitForFunction((re) => window.__log.some((x) => new RegExp(re).test(x.k)), re.source, { timeout: 20_000 })
      const t = await page.evaluate(
        async ([to, back, ms]) => {
          await new Promise((r) => setTimeout(r, ms))
          const at = performance.now()
          window.__to(to, back)
          return at
        },
        [to, back, ms],
      )
      await gone(page, to.name)
      await wait(1800)
      const l = (await log(page)).filter((x) => x.t > t)
      const tag = once ? name : `${name}（${mid ? '說到一半' : '安靜時'}離開）`
      const seq = l.map((x) => `${x.k}@${Math.round(x.t - t)}`).join(' ')
      if (key) check(`${tag}：下一個畫面的第一句沒有被切掉`, l.some((x) => key.test(x.k)) && !cutOf(l).length, seq)
      check(`${tag}：舊畫面不再說話`, !l.some((x) => isLine(x) && old.test(x.k)), seq)
      await page.evaluate((r) => window.__to(r, true), HOME)
      await gone(page, 'home')
      await wait(700)
    }
  await done(o, what)
}
/** 畫完在慶祝的時候按返回：選單的第一句說得完，I love it! 不跟過去 */
const cheerBack = async () => {
  const o = await open(kvOf())
  const { page } = o
  await go(page, PLAY_FREE)
  await page.waitForSelector('.tool-room')
  await armed(page)
  const [x, y] = await center(page, '.tool-room')
  await dragTo(page, [[x - 150, y], [x + 150, y + 60], [x - 100, y + 120]])
  // 剛放開畫紙的那一下不算完成
  await wait(1500)
  await spy(page, 'play')
  await tapSel(page, '[aria-label="完成"]')
  await page.waitForSelector('.cheer', { timeout: 20_000 })
  await wait(500)
  await tapSel(page, '.back-btn')
  await gone(page, 'draw')
  await wait(1800)
  const l = (await log(page)).filter((x) => x.left)
  check('自由畫慶祝時按返回：畫畫選單的第一句沒有被切掉', l.some((x) => x.k === 'd.pick.intro') && !cutOf(l).length, l.map((x) => x.k).join(' '))
  await done(o, '自由畫慶祝時按返回')
}
/** 積木：選好的當下 Copy, or build? 就停，不跟進去 */
const blocksPick = async () => {
  const o = await open(kvOf())
  const { page } = o
  await spy(page, 'logic-play')
  await go(page, corner('blocks'))
  await heard(page, 'bk.pick')
  await armed(page)
  await tapSel(page, '[data-blocks-pick] [data-pick="free"]')
  await heard(page, 'bk.free.intro')
  await wait(1800)
  const l = await log(page)
  const at = l.findIndex((x) => x.k === 'bk.free.intro')
  check('積木選好自由蓋：進去的第一句沒有被切掉', at >= 0 && !cutOf(l.slice(at)).length, l.map((x) => x.k).join(' '))
  await done(o, '積木選好自由蓋')
}
/**
 * 從首頁的門進一堂課（真的點），說到一半或安靜的時候回首頁：首頁的第一句說得完、課不再說話。
 * 首頁的第一句每次打開 App 只說一次。平板用手指第一次按下去的時候聲音還沒解鎖（要放開才算），
 * 所以點門的那一下首頁來不及說，回來才說 Look! A new egg for you!；這裡把解鎖延後 0.9 秒照著演。
 */
const slowUnlock = () => {
  const state = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state').get
  const fn = AudioContext.prototype.resume
  let on = false
  Object.defineProperty(BaseAudioContext.prototype, 'state', {
    configurable: true,
    get() {
      return on ? state.call(this) : 'suspended'
    },
  })
  AudioContext.prototype.resume = async function () {
    await new Promise((r) => setTimeout(r, 900))
    on = true
    return fn.call(this)
  }
}
/** 等到真的安靜：最後一句說完、1.5 秒沒有新的 */
const quiet = (page) =>
  page.waitForFunction(
    () => {
      const last = window.__log.filter((x) => !/^(sfx|gameSfx|fossilSfx)\./.test(x.k)).at(-1)
      return !!last && /^(end:|stop$)/.test(last.k) && performance.now() - last.t > 1500
    },
    null,
    { timeout: 60_000, polling: 50 },
  )
const DOOR_READY = { english: '.en-lesson[data-letter]', math: '[data-lesson-part]', chinese: '.stage-main > *' }
const doorBack = async (subject, name, mid) => {
  const kv = kvOf({ 'zhLesson:introSeen': true })
  delete kv['friend.today']
  const o = await open(kv, TAB, ['lesson.log', 'friend.today', 'lesson.free', 'lesson.english', 'lesson:math'])
  const { page } = o
  await page.addInitScript(slowUnlock)
  await page.reload()
  await page.waitForSelector('.fh-class-door')
  await armed(page)
  await spy(page, 'lesson')
  await tapSel(page, `[data-class=${subject}]`)
  await page.waitForSelector(DOOR_READY[subject], { timeout: 30_000 })
  // 中文課 App 不出聲：說到一半跟安靜一樣，只走安靜的
  if (mid) await page.waitForFunction(() => window.__log.some((x) => /^(hi|ph|ma)\./.test(x.k)), null, { timeout: 20_000 })
  if (mid) await wait(300)
  else await wait(1500).then(() => quiet(page))
  const t = await page.evaluate(() => performance.now())
  await tapSel(page, '.back-btn')
  await gone(page, 'home')
  await wait(3500)
  const l = (await log(page)).filter((x) => x.t > t)
  const seq = l.map((x) => `${x.k}@${Math.round(x.t - t)}`).join(' ')
  const tag = `從首頁的門進${name}（${mid ? '說到一半' : '安靜時'}離開）`
  check(`${tag}：首頁的第一句沒有被切掉`, l.some((x) => x.k === 'end:fd.egg.hi') && !cutOf(l).length, seq)
  check(`${tag}：課裡不再說話`, !l.some((x) => isLine(x) && !/^(fd|pal)\./.test(x.k)), seq)
  await done(o, tag)
}
/**
 * 英文、數學課的每一步：聽到第 1、2、3 句的時候各離開一次，回到首頁課不再說話。
 * [名稱, 科目, 存檔（停在哪一步）, 玩法（localStorage）, 要先做什麼]
 */
const enAt = (stage, L = 'L') => ({ 'lesson.english': { idx: 11, seq: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', date: D, done: false, good: false, L, pv: 2, ...(stage ? { stage, round: 0 } : {}) } })
const MA_PARTS = ['warm', 'count', 'game', 'make', 'write']
const maAt = (part) => ({ 'lesson:math': { next: 3, day: D, n: 3, mode: 'new', max: 3, pv: 3, part: MA_PARTS.indexOf(part), partId: part, asked: 0, missed: 0 } })
const STEP_TABS = [
  [
    ['英文認字母', 'english', enAt(null)],
    ['英文單字', 'english', enAt('words')],
    ['英文描字', 'english', enAt('trace')],
    ['英文寫寫看', 'english', enAt('write')],
  ],
  [
    ['英文點泡泡', 'english', enAt('play'), { 'dodo:en-quiz': 'bubbles' }],
    ['英文餵豆豆', 'english', enAt('play'), { 'dodo:en-quiz': 'feed' }],
    ['英文翻翻牌', 'english', enAt('play'), { 'dodo:en-quiz': 'flip' }],
    ['英文字母迷宮', 'english', enAt('make'), { 'dodo:variety:english.make': 'maze' }],
    ['英文積木框', 'english', enAt('make'), { 'dodo:variety:english.make': 'frame' }],
    ['英文泡泡派對', 'english', enAt('write'), {}, 'party'],
  ],
  [
    ['數學數一數', 'math', maAt('count')],
    ['數學玩一玩', 'math', maAt('game')],
    ['數學寫數字', 'math', maAt('write')],
    ...['hop', 'fingers', 'find'].map((w) => [`數學暖身 ${w}`, 'math', maAt('warm'), { 'dodo:variety:math.warm': w }]),
    ...['give', 'train', 'plant', 'stack', 'hop'].map((g) => [`數學做出來 ${g}`, 'math', maAt('make'), { 'dodo:variety:math.give': g }]),
  ],
]
const lessonSteps = async (what, list) => {
  const o = await open(kvOf())
  const { page } = o
  await wait(2500)
  await spy(page, 'lesson')
  for (const [name, subject, kv, ls = {}, first] of list) {
    const bad = []
    const late = []
    const heardNs = []
    for (const n of [1, 2, 3]) {
      await putKv(page, kv)
      await page.evaluate(
        ([ls, r]) => {
          for (const k of Object.keys(localStorage)) if (k.startsWith('dodo:variety:') || k === 'dodo:en-quiz') localStorage.removeItem(k)
          for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v)
          window.__log = []
          window.__to(r)
        },
        [ls, { name: 'lesson', subject }],
      )
      await page.waitForSelector(DOOR_READY[subject], { timeout: 20_000 })
      if (first === 'party') {
        // 寫寫看直接算描完（跟真的描完走同一個 onDone）
        await page.waitForFunction(() => window.__log.some((x) => /^en\./.test(x.k)), null, { timeout: 20_000 })
        await finishStep(page)
        await page.waitForSelector('.en-lesson[data-phase="party"]', { timeout: 10_000 })
        await page.evaluate(() => (window.__log = []))
      }
      // 在頁面裡等、離開，外面再問結果（evaluate 等很久的 Promise 偶爾會被瀏覽器收走，錯誤看起來像頁面重新載入）
      await page.evaluate((n) => {
        window.__leftAt = undefined
        const t0 = performance.now()
        const id = setInterval(() => {
          const heard = window.__log.filter((x) => !/^(end:|stop$|sfx\.|gameSfx\.|fossilSfx\.)/.test(x.k)).length >= n
          if (!heard && performance.now() - t0 < 6000) return
          clearInterval(id)
          if (!heard) return void (window.__leftAt = null)
          setTimeout(() => {
            window.__leftAt = performance.now()
            window.__to({ name: 'home' }, true)
          }, 300)
        }, 10)
      }, n)
      await page.waitForFunction(() => window.__leftAt !== undefined, null, { timeout: 20_000 })
      const t = await page.evaluate(() => window.__leftAt)
      if (t == null) await page.evaluate(() => window.__to({ name: 'home' }, true))
      await gone(page, 'home')
      await wait(1100)
      if (t == null) break
      heardNs.push(n)
      const after = (await log(page)).filter((x) => x.t > t)
      const l = after.filter((x) => isLine(x) && !/^(fd|pal)\./.test(x.k))
      // 換頁當下 App 停一次；之後舊畫面卸載時再停，就會切掉首頁的第一句
      late.push(...after.filter((x) => x.k === 'stop').slice(1).map((x) => `第${n}句：stop@${Math.round(x.t - t)}`))
      bad.push(...l.map((x) => `第${n}句：${x.k}@${Math.round(x.t - t)}`))
    }
    check(`${name}說到一半離開：課裡不再說話`, heardNs.length > 0 && !bad.length, bad.join(' ') || `量了 ${heardNs.length} 次`)
    check(`${name}說到一半離開：卸載時不再停語音（不切首頁的第一句）`, heardNs.length > 0 && !late.length, late.join(' '))
  }
  await done(o, what)
}
/** 直接讓畫面上這一步做完（跟真的做完走同一個 onDone） */
const finishStep = (page) =>
  page.evaluate(() => {
    const el = document.querySelector('.en-pane').firstElementChild
    let f = el[Object.keys(el).find((k) => k.startsWith('__reactFiber$'))]
    while (f && typeof f.memoizedProps?.onDone !== 'function') f = f.return
    f.memoizedProps.onDone()
  })
/** 課裡換步驟：上一步還在說的照舊停掉，不跟到下一步 */
const stepStop = async () => {
  const o = await open(kvOf(enAt(null)))
  const { page } = o
  await spy(page, 'lesson')
  await go(page, { name: 'lesson', subject: 'english' })
  await heard(page, 'ph.l.big')
  await finishStep(page)
  await page.waitForSelector('.next-step')
  await armed(page)
  await wait(700)
  // 點大箭頭的時候還在說 And this is little l!／L says…
  await page.waitForFunction(() => /^ph\./.test(window.__log.filter((x) => !/^(sfx|gameSfx|fossilSfx)\./.test(x.k)).at(-1)?.k ?? ''), null, { polling: 20 })
  await tapSel(page, '.next-step')
  const t = await page.evaluate(() => performance.now())
  await page.waitForSelector('.en-lesson[data-phase="trace"] canvas', { timeout: 10_000 })
  await wait(1500)
  const l = (await log(page)).filter((x) => x.t > t)
  const at = l.findIndex((x) => x.k === 'stop')
  check('英文課換到下一步：上一步說到一半的停掉、不跟過去', at >= 0 && !l.slice(at).some((x) => /^ph\./.test(x.k)), l.map((x) => `${x.k}@${Math.round(x.t - t)}`).join(' '))
  await done(o, '英文課換到下一步')
}
const leaveSay = async () => {
  const games = { 'corner.seen': ['blocks', 'fossil', 'drive', 'fire', 'maze', 'memory'], 'drive.state': { cars: [], weather: 'sun', rounds: 3 }, 'fire.state': { place: null, rounds: 3 } }
  await Promise.all([hops('離開畫畫選單、自由畫', PICK_HOPS), hops('離開著色本', COLOR_HOPS), hops('離開遊戲', CORNER_HOPS, games), cheerBack(), blocksPick()])
  await leaveLessons()
}
const leaveLessons = async () => {
  await Promise.all([doorBack('english', '英文', true), doorBack('math', '數字', true), stepStop()])
  await Promise.all([doorBack('english', '英文', false), doorBack('math', '數字', false), doorBack('chinese', '中文', false)])
  await Promise.all(STEP_TABS.map((list, i) => lessonSteps(`離開課的每一步 ${i + 1}`, list).catch((e) => check(`離開課的每一步 ${i + 1} 跑完`, false, String(e).slice(0, 300)))))
}

/**
 * 按了大箭頭、下一步還沒掛上來（舊的先淡出 0.3 秒）就按返回：下一步不能在首頁開口、卸載時也不能再停語音。
 * 大箭頭真的用手指點；返回鍵在頁面裡計時，離按下大箭頭剛好 ms 毫秒（Playwright 一來一回的時間不固定）。
 */
const backAfter = (page, ms, when) =>
  page.evaluate(
    ([ms, when]) => {
      window.__leftAt = undefined
      const leave = () => {
        window.__fromAt = performance.now()
        setTimeout(() => {
          const b = document.querySelector('.back-btn')
          const r = b.getBoundingClientRect()
          const at = { bubbles: true, pointerId: 99, pointerType: 'mouse', isPrimary: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }
          window.__leftAt = performance.now()
          b.dispatchEvent(new PointerEvent('pointerdown', at))
          b.dispatchEvent(new PointerEvent('pointerup', at))
        }, ms)
      }
      if (!when) return void document.querySelector('.next-step').addEventListener('pointerdown', leave, { once: true })
      const id = setInterval(() => document.querySelector(when) && (clearInterval(id), leave()), 5)
    },
    [ms, when],
  )
/**
 * 下一步 render 和換路由撞在一起的三種時機，直接在頁面裡卡住，不靠運氣（pane：換步驟時換掉的那一塊）。
 * - batch：舊的淡完、React 已經排好要掛下一步但還沒 render 就換路由，兩件事在同一次 render 做
 * - commit：下一步 render 完、正要放進畫面（它的 effect 還沒跑）就換路由
 * - timer：下一步的 effect 排好「馬上開場」的計時器（setTimeout 0）、還沒開口就換路由
 * window.__edge 記下是不是真的撞上：before 是換路由以前下一步在不在畫面上，after 是緊接著的那一次 render 之後在不在
 */
const backEdge = (page, kind, pane) =>
  page.evaluate(
    ([kind, pane]) => {
      window.__leftAt = undefined
      window.__edge = undefined
      const old = document.querySelector(pane)
      const box = old.parentElement
      const fresh = () => [...document.querySelectorAll(pane)].some((e) => e !== old)
      const micro = async (n) => {
        for (let i = 0; i < n; i++) await null
      }
      const leave = () => {
        const before = fresh()
        window.__leftAt = performance.now()
        window.__to({ name: 'home' }, true)
        void micro(50).then(() => (window.__edge = { before, after: fresh() }))
      }
      if (kind === 'batch') {
        // 淡出是瀏覽器的動畫：排在 motion 自己的 onfinish 後面聽，它的收尾（都是 microtask）做完就輪到這裡，React 的 render 還在下一個 task
        old.animate = function (...x) {
          const a = Element.prototype.animate.apply(this, x)
          queueMicrotask(() => a.addEventListener('finish', leave, { once: true }))
          return a
        }
        return
      }
      if (kind === 'timer') {
        const set = window.setTimeout
        window.setTimeout = (f, ms, ...x) => {
          const id = set(f, ms, ...x)
          if (!ms && fresh()) {
            window.setTimeout = set
            leave()
          }
          return id
        }
        return
      }
      for (const m of ['appendChild', 'insertBefore'])
        box[m] = function (n, ...x) {
          const r = Node.prototype[m].call(this, n, ...x)
          if (n !== old && n instanceof Element && n.matches(pane)) {
            delete box.appendChild
            delete box.insertBefore
            leave()
          }
          return r
        }
    },
    [kind, pane],
  )
const EDGE = { batch: '下一步掛上來的同一次 render', commit: '下一步剛 render 完、effect 還沒跑', timer: '下一步排好開場、還沒開口' }
/** when 是毫秒或 EDGE 的其中一種 */
const whenName = (when) => (EDGE[when] ? `${EDGE[when]}的時候返回` : `${when} 毫秒返回`)
const edgeHit = async (page, tag, when) => {
  if (!EDGE[when]) return
  const e = await page.evaluate(() => window.__edge)
  check(`${tag}：真的撞在一起`, !!e && e.before === (when !== 'batch') && e.after, JSON.stringify(e))
}
const leftLog = async (page) => {
  await page.waitForFunction(() => window.__leftAt !== undefined, null, { timeout: 20_000 })
  await gone(page, 'home')
  await wait(3500)
  const t = await page.evaluate(() => window.__leftAt)
  const l = (await log(page)).filter((x) => x.t > t)
  return { l, seq: l.map((x) => `${x.k}@${Math.round(x.t - t)}`).join(' ') }
}
/** 換頁當下 App 停一次；再多的就是課卸載時停的 */
const quietAfter = (tag, l, seq) => {
  check(`${tag}：課裡不再說話`, !l.some((x) => isLine(x) && !/^(fd\.|pal\.(?!help))/.test(x.k)), seq)
  check(`${tag}：課不再停語音`, l.filter((x) => x.k === 'stop').length <= 1, seq)
}
/** 直接讓數字課這一段做完（跟真的做完走同一個 ctx.done） */
const finishPart = (page) =>
  page.evaluate(() => {
    const el = [...document.querySelectorAll('.ma-fill')].at(-1).firstElementChild
    let f = el[Object.keys(el).find((k) => k.startsWith('__reactFiber$'))]
    while (f && !f.memoizedProps?.ctx) f = f.return
    f.memoizedProps.ctx.done(0, 0)
  })
const nextReady = async (page) => {
  await page.waitForSelector('.next-step', { timeout: 60_000 })
  await wait(700)
}
/** 從首頁的門進去（聲音慢慢解鎖，跟 doorBack 一樣），第一段真的上完；skip 是中間直接算做完的段落，最後一次點大箭頭之後 when 返回（毫秒或 EDGE 的時機） */
const gapBack = async (subject, name, skip, when) => {
  const kv = kvOf()
  delete kv['friend.today']
  const o = await open(kv, TAB, ['lesson.log', 'friend.today', 'lesson.free', 'lesson.english', 'lesson:math'])
  const { page } = o
  // 玩一玩固定泡泡：抽到翻翻牌的話，做完要再答題才有大箭頭
  if (skip.includes(PLAY)) await page.evaluate(() => localStorage.setItem('dodo:en-quiz', 'bubbles'))
  await page.addInitScript(slowUnlock)
  await page.reload()
  await page.waitForSelector('.fh-class-door')
  await armed(page)
  await spy(page, 'lesson')
  await tapSel(page, `[data-class=${subject}]`)
  await nextReady(page)
  for (const sel of skip) {
    await tapSel(page, '.next-step')
    await page.waitForSelector(sel, { timeout: 10_000 })
    await wait(900)
    await (subject === 'math' ? finishPart : finishStep)(page)
    await nextReady(page)
  }
  await (EDGE[when] ? backEdge(page, when, '.en-pane') : backAfter(page, when))
  await tapSel(page, '.next-step')
  const { l, seq } = await leftLog(page)
  const tag = `${name}，點大箭頭後${EDGE[when] ? '，' : ' '}${whenName(when)}`
  await edgeHit(page, tag, when)
  check(`${tag}：首頁的第一句完整說完`, l.some((x) => x.k === 'end:fd.egg.hi') && !cutOf(l).length, seq)
  quietAfter(tag, l, seq)
  await done(o, tag)
}
/**
 * 認識新朋友：英文段上完、換到數字段的那 0.3 秒返回；when 沒給是不離開，數字段照常開口。
 * 返回的從首頁點今天的朋友進去（聲音慢慢解鎖，跟 gapBack 一樣），首頁回來才說第一句，要說得完。
 * first 是 false：首頁已經說過、回去是安靜的，課偷說的話不會被首頁的第一句蓋掉
 */
const friendGap = async (when, first = when !== undefined) => {
  const o = await open(kvOf({ 'friend.today': { date: D, art: 'automobile', seed: 77, L: 'C', word: 'car', id: BABY, seg: 'en' }, ...enAt('write', 'C') }))
  const { page } = o
  if (first) {
    await page.addInitScript(slowUnlock)
    await page.reload()
    await page.waitForSelector('.fh-new')
    await armed(page)
  }
  await spy(page, 'friend')
  await (first ? tapSel(page, '.fh-new') : go(page, { name: 'friend' }))
  await page.waitForSelector('.fm[data-seg="en"] .en-lesson[data-phase="write"]', { timeout: 30_000 })
  await wait(1500)
  await finishStep(page)
  await page.waitForSelector('.en-lesson[data-phase="party"]', { timeout: 10_000 })
  await wait(900)
  if (when === undefined) {
    await finishStep(page)
    await page.waitForSelector('.fm [data-lesson-part="open"]', { timeout: 20_000 })
    await heard(page, 'end:hi.bobo')
    check('認識新朋友英文段換數字段，沒有離開：數字段照常開口', true)
    return done(o, '認識新朋友換段沒有離開')
  }
  await (EDGE[when] ? backEdge(page, when, '.fm-pane') : backAfter(page, when, '.fm[data-seg="math"]'))
  await finishStep(page)
  const { l, seq } = await leftLog(page)
  const tag = `認識新朋友英文段換數字段，${whenName(when)}`
  await edgeHit(page, tag, when)
  if (first) check(`${tag}：首頁的第一句完整說完`, l.some((x) => x.k === 'end:fd.home.hello') && !cutOf(l).length, seq)
  quietAfter(tag, l, seq)
  await done(o, tag)
}
const TRACE = '.en-lesson[data-phase="trace"] canvas'
const WORDS = '.en-lesson[data-phase="words"] .en-pane > *'
const PLAY = '.en-lesson[data-phase="play"] .en-pane > *'
/** 下一步剛掛上來的那一刻返回：時機在頁面裡卡住，跟電腦快慢無關，可以一起跑 */
const stepEdge = async () => {
  for (const when of ['batch', 'commit'])
    await Promise.all(
      [
        ['英文認字母換描字', () => gapBack('english', '英文認字母換描字', [], when)],
        ['英文玩一玩換做出來', () => gapBack('english', '英文玩一玩換做出來', [TRACE, WORDS, PLAY], when)],
        ['認識新朋友換段', () => friendGap(when)],
      ].map(([what, f]) => f().catch((e) => check(`${what}（${EDGE[when]}）跑完`, false, String(e).slice(0, 300)))),
    )
  // 首頁安靜的時候（第一句說過了）再量一次；馬上開場的只有描字、數字課
  await Promise.all([
    gapQuiet('英文認字母換描字', null, ['batch', 'commit', 'timer']),
    gapQuiet('英文玩一玩換做出來', 'play', ['batch', 'commit']),
    friendGap('timer', false),
  ])
}
/** 從 stage 那一步點大箭頭、when 返回（毫秒或 EDGE 的時機），同一頁重複量；首頁的第一句已經說過了 */
const gapPage = async () => {
  const o = await open(kvOf())
  const { page } = o
  await wait(2500)
  await spy(page, 'lesson')
  const once = async (stage, when) => {
    await putKv(page, enAt(stage))
    await page.evaluate(() => {
      localStorage.setItem('dodo:en-quiz', 'bubbles')
      window.__log = []
      window.__to({ name: 'lesson', subject: 'english' })
    })
    await page.waitForSelector(`.en-lesson[data-phase="${stage ?? 'meet'}"] .en-pane > *`, { timeout: 20_000 })
    await wait(900)
    await finishStep(page)
    await nextReady(page)
    await (EDGE[when] ? backEdge(page, when, '.en-pane') : backAfter(page, when))
    await tapSel(page, '.next-step')
    await page.waitForFunction(() => window.__leftAt !== undefined, null, { timeout: 20_000 })
    await gone(page, 'home')
    await wait(1300)
    const [from, t] = await page.evaluate(() => [window.__fromAt, window.__leftAt])
    const l = (await log(page)).filter((x) => x.t > t)
    return { gap: Math.round(t - from), l, seq: l.map((x) => `${x.k}@${Math.round(x.t - t)}`).join(' ') }
  }
  return { o, page, once }
}
const gapQuiet = async (name, stage, whens) => {
  const { o, page, once } = await gapPage()
  for (const when of whens) {
    const { l, seq } = await once(stage, when)
    const tag = `${name}，點大箭頭後，${whenName(when)}（首頁安靜）`
    await edgeHit(page, tag, when)
    quietAfter(tag, l, seq)
  }
  await done(o, `${name}（首頁安靜）`)
}
/** 淡出結束前後（280～360 毫秒，每 10 毫秒一點）返回；間隔用頁面裡量到的，差太多的重來 */
const SWEEP = Array.from({ length: 9 }, (_, i) => 280 + i * 10)
const gapSweep = async (name, stage) => {
  const { o, once } = await gapPage()
  const got = []
  const bad = []
  const late = []
  for (const ms of SWEEP)
    for (let i = 0; i < 6; i++) {
      const { gap, l, seq } = await once(stage, ms)
      // 不管量到幾毫秒，出問題就算
      if (l.some((x) => isLine(x) && !/^(fd\.|pal\.(?!help))/.test(x.k))) bad.push(`隔${gap}：${seq}`)
      if (l.filter((x) => x.k === 'stop').length > 1) late.push(`隔${gap}：${seq}`)
      got.push(gap)
      if (Math.abs(gap - ms) <= 6) break
    }
  const tag = `${name}，點大箭頭後 280～360 毫秒返回`
  check(`${tag}：每 10 毫秒都量到`, SWEEP.every((ms) => got.some((g) => Math.abs(g - ms) <= 6)), got.join(' '))
  check(`${tag}：課裡不再說話`, !bad.length, bad.join(' | '))
  check(`${tag}：課不再停語音（不切首頁的第一句）`, !late.length, late.join(' | '))
  await done(o, tag)
}
const stepSweep = async () => {
  await gapSweep('英文認字母換描字', null)
  await gapSweep('英文玩一玩換做出來', 'play')
}
const stepGap = async () => {
  await stepEdge()
  await stepSweep()
  for (const ms of [30, 200]) {
    await gapBack('english', '英文認字母換描字', [], ms)
    await gapBack('english', '英文單字換玩一玩', [TRACE, WORDS], ms)
    await gapBack('math', '數字開場換暖身', [], ms)
    await gapBack('math', '數字暖身換數一數', ['[data-lesson-part="warm"]'], ms)
    await friendGap(ms)
  }
  // 沒有離開：換步驟照舊停掉上一句，下一步照常開口
  await stepStop()
  await friendGap()
}

/** 8. 手機直式首頁：字幕折兩行也不壓到下面的東西 */
const phone = async () => {
  for (const vp of [PHONE, { width: 360, height: 760 }]) {
    const o = await open(kvOf(), vp)
    const { page } = o
    await page.waitForSelector('.sb-grid')
    await wait(3500)
    // 首頁會說的，挑最長的幾句
    const keys = await page.evaluate(() =>
      Promise.all(['content/lines.ts'].map((f) => import(`/dodo-adventure/src/${f}`))).then(([m]) => {
        const len = (k) => m.plainText(m.line(k)).length
        return ['fd.home.hello', 'fd.egg.hi', 'pal.egg.who', 'fd.meet.go', 'fd.corner.first', 'home.corner.open', 'fd.sleep.ask', 'fd.hatch'].sort((a, b) => len(b) - len(a))
      }),
    )
    const bad = []
    let max = 0
    for (const k of keys) {
      await page.evaluate((k) => void import('/dodo-adventure/src/lib/audio.ts').then((m) => m.say(k)), k)
      await wait(700)
      const r = await page.evaluate(() => {
        const p = [...document.querySelectorAll('.sub-pill:not([data-gone])')].at(-1)?.getBoundingClientRect()
        if (!p) return null
        const hit = [...document.querySelectorAll('.fh-today, .fh-door, .fh-pal, .sb-slot')].filter((e) => {
          const b = e.getBoundingClientRect()
          return !(b.right <= p.left || p.right <= b.left || b.bottom <= p.top || p.bottom <= b.top)
        })
        return { h: Math.round(p.height), bottom: Math.round(p.bottom), hit: hit.map((e) => `${e.className}@${Math.round(e.getBoundingClientRect().top)}`) }
      })
      if (!r) bad.push(`${k}：沒有字幕`)
      else {
        if (r.h > max) (max = r.h, await shot(page, `08-手機-首頁-${vp.width}`))
        if (r.hit.length) bad.push(`${k}（到 ${r.bottom}）壓到 ${r.hit.join()}`)
      }
    }
    check(`手機直式 ${vp.width}：首頁的字幕不壓到遊戲、畫畫、今天的朋友`, !bad.length, bad.join('；') || `最高 ${max}px`)
    check(`手機直式 ${vp.width}：量到折兩行的`, max > 55, `${max}px`)
    check(`手機直式 ${vp.width}：沒有水平捲動`, await noHScroll(page))
    await done(o, `手機直式 ${vp.width}`)
  }
}

/** 9. 上課中直接關 App：待了一會兒的那一段照樣算陪伴，不重複算 */
const close = async () => {
  const lesson = { ...kvOf(), 'friend.today': { date: D, art: 'automobile', seed: 77, L: 'C', word: 'car', id: BABY, seg: 'en' } }
  const enter = async () => {
    const o = await open(lesson, TAB, ['lesson.log', 'lesson.english'])
    await go(o.page, { name: 'friend' })
    await o.page.waitForSelector('.fm[data-seg="en"]', { timeout: 30_000 })
    return o
  }
  const n = async (page) => (await getKv(page, 'pals'))[BABY]
  const hide = (page, on) =>
    page.evaluate((on) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (on ? 'hidden' : 'visible') })
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => on })
      document.dispatchEvent(new Event('visibilitychange'))
    }, on)
  const o = await enter()
  await wait(3000)
  await hide(o.page, true)
  await wait(400)
  check('上課 3 秒就切走：還不算', (await n(o.page)).together === 1)
  await hide(o.page, false)
  await wait(8500)
  await hide(o.page, true)
  await wait(400)
  check('上課超過 10 秒切到背景（關 App 前一定會經過）：算一次', (await n(o.page)).together === 2 && (await n(o.page)).togetherDay?.k.join() === 'en', JSON.stringify(await n(o.page)))
  await hide(o.page, false)
  await wait(300)
  await hide(o.page, true)
  await hide(o.page, false)
  await go(o.page, { name: 'home' })
  await wait(1500)
  check('切走又回來、再離開：同一段還是一次', (await n(o.page)).together === 2 && (await n(o.page)).togetherDay?.n === 1)
  await done(o, '上課切到背景')

  // 真的把分頁關掉
  const c = await enter()
  await wait(11_500)
  await c.page.close({ runBeforeUnload: true })
  await wait(600)
  const again = await c.ctx.newPage()
  await again.goto(URL)
  await again.waitForSelector('.screen')
  await wait(500)
  check('上課超過 10 秒直接關掉：再打開已經算了一次', (await n(again)).together === 2, `陪伴 ${(await n(again)).together}`)
  await c.ctx.close()
}

/** T-208：朋友卡小遊戲玩到一半直接關 App，待滿 10 秒的那一局照樣算陪伴；一局只算一次、一天最多 3 次不變 */
const closePlay = async () => {
  const enter = async () => {
    const o = await open(kvOf())
    await go(o.page, { name: 'friend-play', key: PAL, game: 'shadow' })
    await o.page.waitForSelector('.fp-opt[data-right]', { timeout: 30_000 })
    return o
  }
  const pal = async (page) => (await getKv(page, 'pals'))[PAL]
  const finish = async (page) => {
    for (const r of [0, 1]) {
      await page.waitForSelector(`[data-round="${r}"] .fp-opt[data-right]`, { timeout: 20_000 })
      await wait(500)
      await tapSel(page, '.fp-opt[data-right]')
    }
    await page.waitForSelector('[data-next="again"]', { timeout: 20_000 })
    await wait(400)
  }
  const killed = async (ms, want, what) => {
    const o = await enter()
    await wait(ms)
    await o.page.close({ runBeforeUnload: true })
    await wait(600)
    const again = await o.ctx.newPage()
    await again.goto(URL)
    await again.waitForSelector('.screen')
    await wait(500)
    const p = await pal(again)
    check(what, p.together === want && (p.togetherDay?.n ?? 0) === want - 5, `陪伴 ${p.together}`)
    await o.ctx.close()
  }
  const left = async (ms, want, what) => {
    const o = await enter()
    await wait(ms)
    await go(o.page, { name: 'friend-card', key: PAL })
    await wait(1500)
    check(what, (await pal(o.page)).together === want, `陪伴 ${(await pal(o.page)).together}`)
    await done(o, what)
  }
  const long = async () => {
    const o = await enter()
    const { page } = o
    await wait(10_500)
    await finish(page)
    check('小遊戲玩超過 10 秒才做完：這一局只算一次', (await pal(page)).together === 6, `陪伴 ${(await pal(page)).together}`)
    await wait(10_500)
    check('小遊戲停在玩完的畫面：不再算', (await pal(page)).together === 6, `陪伴 ${(await pal(page)).together}`)
    await done(o, '小遊戲玩久一點')
  }
  const rounds = async () => {
    const o = await enter()
    const { page } = o
    const n = []
    for (let i = 0; i < 4; i++) {
      await finish(page)
      n.push((await pal(page)).together)
      if (i < 3) await tapSel(page, '[data-next="again"]')
    }
    check('小遊戲很快做完連玩四局：一局一次，一天最多還是 3 次', n.join() === '6,7,8,8' && (await pal(page)).togetherDay.n === 3, n.join())
    await done(o, '小遊戲連玩四局')
  }
  await Promise.all([
    killed(11_500, 6, '小遊戲玩超過 10 秒直接關掉：再打開已經算了一次'),
    killed(5000, 5, '小遊戲玩 5 秒就關掉：不算'),
    left(11_500, 6, '小遊戲玩超過 10 秒離開：算一次'),
    left(5000, 5, '小遊戲玩 5 秒離開：不算'),
    long(),
    rounds(),
  ])
}

/** 11. 字母迷宮看今天上的字母（學校的字母輪流時記在 L，不是順序裡的那一個）；迷宮的進度不動 */
const maze = async () => {
  const mz = { level: 9, recent: ['a'], taught: [1], sigs: ['s'], theme: 'fish', goal: 'apple' }
  const en = { idx: 0, seq: 'ABCDEFGH', date: D, done: true, good: true, L: 'C' }
  const o = await open(kvOf({ 'maze.progress': mz, 'lesson.english': en }))
  const read = () => mod(o.page, 'games/maze/progress.ts', 'async (m) => (await m.loadMazeLinks()).letter ?? null')
  check('字母迷宮：今天上 C，迷宮就放 C', (await read()) === 'C', String(await read()))
  await o.page.evaluate((v) => import('/dodo-adventure/src/lib/db.ts').then((m) => m.setKV('lesson.english', v)), { ...en, date: todayStr(1) })
  check('字母迷宮：今天還沒上課就不指定', (await read()) === null)
  check('字母迷宮：迷宮的進度原封不動', JSON.stringify(await getKv(o.page, 'maze.progress')) === JSON.stringify(mz))
  await done(o, '字母迷宮')
}

/**
 * T-211：這一段的「馬上開場」（setTimeout 0）一排好就離開，它在首頁到點的時候不能開口。
 * 在頁面裡卡住時機，不靠運氣：sel 出現在畫面上之後第一次排 0 毫秒的計時器，當下就換到 to。
 */
const leaveOnBoot = (page, sel, to = HOME) =>
  page.evaluate(
    ([sel, to]) => {
      window.__leftAt = undefined
      const set = window.setTimeout
      window.setTimeout = (f, ms, ...x) => {
        const id = set(f, ms, ...x)
        if (!ms && window.__leftAt === undefined && document.querySelector(sel)) {
          window.setTimeout = set
          window.__leftAt = performance.now()
          window.__to(to, true)
        }
        return id
      }
    },
    [sel, to],
  )
/** 離開之後說的話（首頁自己的不算） */
const leftLines = async (page, ms = 1300) => {
  await page.waitForFunction(() => window.__leftAt !== undefined, null, { timeout: 20_000 })
  await gone(page, 'home')
  await wait(ms)
  const t = await page.evaluate(() => window.__leftAt)
  return (await log(page)).filter((x) => x.t > t && isLine(x) && !/^(fd\.|pal\.(?!help))/.test(x.k)).map((x) => `${x.k}@${Math.round(x.t - t)}`)
}
/**
 * T-211：積木離開之後 0.4 秒舊畫面還在淡出，發呆提醒（15 秒）剛好這時候到點：不再說話。
 * 記下 15 秒的計時器，離開 100 毫秒後還沒被清掉的就讓它到點（不用真的等 15 秒）。
 */
const idleLeave = async (page) => {
  await page.evaluate((to) => {
    const t = window.__idles?.at(-1)
    window.__leftAt = performance.now()
    window.__to(to, true)
    setTimeout(() => {
      window.__hit = !!t && !t.cleared
      if (window.__hit) t.f()
    }, 100)
  }, HOME)
  const said = await leftLines(page)
  return { said, hit: await page.evaluate(() => window.__hit) }
}
const blocksTab = async (what, act) => {
  const o = await open(kvOf({ 'blocks.progress': { level: 1, recent: [], taught: [1, 2, 3, 4], models: [] }, 'blocks.topple': { recent: [], lastSurprise: false, rounds: 3 } }))
  const { page } = o
  await wait(2500)
  await spy(page, 'logic-play')
  await page.evaluate(() => {
    window.__idles = []
    const [set, clear] = [window.setTimeout, window.clearTimeout]
    window.setTimeout = (f, ms, ...x) => {
      const id = set(f, ms, ...x)
      if (ms === 15_000) window.__idles.push({ id, f })
      return id
    }
    window.clearTimeout = (id) => {
      for (const t of window.__idles) if (t.id === id) t.cleared = true
      clear(id)
    }
  })
  const enter = async (pick) => {
    await page.evaluate((r) => ((window.__log = []), (window.__idles.length = 0), window.__to(r)), corner('blocks'))
    await page.waitForSelector(`[data-blocks-pick] [data-pick="${pick}"]`, { timeout: 20_000 })
    await armed(page)
    await wait(300)
  }
  const result = async (name) => {
    const { said, hit } = await idleLeave(page)
    check(`${name}離開後發呆提醒才到點：真的到點了`, hit)
    check(`${name}離開後發呆提醒才到點：不再說話`, !said.length, said.join(' '))
  }
  const start = async (pick, sel, intro) => {
    await enter(pick)
    await tapSel(page, `[data-blocks-pick] [data-pick="${pick}"]`)
    await page.waitForSelector(sel, { timeout: 15_000 })
    await heard(page, `end:${intro}`)
    await wait(300)
  }
  await act({ page, enter, start, result })
  await done(o, what)
}
const blocksIdle = async ({ start, result }) => {
  await start('copy', '[data-logic-game="blocks"]', 'bk.intro')
  await result('積木照圖蓋')
  await start('free', '[data-logic-game="blocks-free"]', 'bk.free.intro')
  await result('積木自由蓋')
}
const toppleIdle = async ({ page, start, result }) => {
  await start('free', '[data-logic-game="blocks-free"]', 'bk.free.intro')
  const g = await page.evaluate(() => {
    const r = document.querySelector('.bk-free .bk-board > g').getBoundingClientRect()
    return { x: r.left + r.width * 0.4, y: r.bottom - Math.min(60, r.height * 0.5) }
  })
  await tapSel(page, '[data-shape="brick-2"]')
  await wait(250)
  await page.touchscreen.tap(g.x, g.y)
  await wait(500)
  await tapSel(page, '.bk-free [aria-label="完成"]')
  await page.waitForSelector('[data-topple="ready"]', { timeout: 30_000 })
  await heard(page, 'end:bk.tp.hi')
  await wait(300)
  await result('推倒塔')
}
/** 剛進去、還沒開口就離開 */
const blocksBoot = async ({ page, enter }) => {
  for (const [name, pick, sel] of [
    ['積木照圖蓋', 'copy', '[data-logic-game="blocks"]'],
    ['積木自由蓋', 'free', '[data-logic-game="blocks-free"]'],
  ]) {
    await enter(pick)
    await page.evaluate(() => (window.__log = []))
    await leaveOnBoot(page, sel)
    await tapSel(page, `[data-blocks-pick] [data-pick="${pick}"]`)
    const said = await leftLines(page)
    check(`${name}剛進去、還沒開口就離開：不再說話`, !said.length, said.join(' '))
  }
}
const leaveIdle = () => Promise.all([blocksTab('積木離開後', blocksIdle), blocksTab('推倒塔離開後', toppleIdle), blocksTab('積木還沒開口就離開', blocksBoot)])

/** T-211：手機直式的英文課，字幕不壓到左上角的房子；平板橫向照舊在正中間 */
const phoneEn = async () => {
  const one = async ([vp, name]) => {
    const o = await open(kvOf(enAt(null)), vp)
    const { page } = o
    await go(page, { name: 'lesson', subject: 'english' })
    await page.waitForSelector('.en-lesson[data-letter] .en-pane > *', { timeout: 30_000 })
    await wait(1500)
    // 英文課會說的：最長的 6 句、最短的 2 句
    const keys = await page.evaluate(async () => {
      const m = await import('/dodo-adventure/src/content/lines.ts')
      const len = (k) => m.plainText(m.line(k)).length
      const all = m.allLines().map((x) => (Array.isArray(x) ? x[0] : x.key)).filter((k) => /^(en|ph|hi\.dodo|teach\..*dodo|pal\.help)/.test(k)).sort((a, b) => len(b) - len(a))
      return [...all.slice(0, 6), ...all.slice(-2)]
    })
    const bad = []
    const mid = []
    let max = 0
    for (const k of keys) {
      const pill = '.sub-pill:not([data-gone])'
      const was = await page.evaluate((pill) => document.querySelector(pill)?.dataset.line ?? '', pill)
      await page.evaluate((k) => void import('/dodo-adventure/src/lib/audio.ts').then((m) => m.say(k)), k)
      // 等這一句的字幕換上來再量：剛開機、音檔還沒載好時會超過 0.7 秒
      await page.waitForFunction(([pill, was]) => [...document.querySelectorAll(pill)].some((e) => e.dataset.line !== was), [pill, was], { timeout: 10_000 }).catch(() => {})
      await wait(700)
      const r = await page.evaluate(() => {
        const p = [...document.querySelectorAll('.sub-pill:not([data-gone])')].at(-1)?.getBoundingClientRect()
        const b = document.querySelector('.en-back .back-btn').getBoundingClientRect()
        if (!p) return null
        return { hit: !(b.right <= p.left || p.right <= b.left || b.bottom <= p.top || p.bottom <= b.top), out: p.left < 0 || p.right > innerWidth, x: (p.left + p.right) / 2, top: p.top, bottom: Math.round(p.bottom), box: [p.left, p.top, p.right, p.bottom].map(Math.round).join() }
      })
      if (!r) bad.push(`${k}：沒有字幕`)
      else {
        if (r.bottom > max) (max = r.bottom, await shot(page, `T211-英文課字幕-${vp.width}`))
        if (r.hit) bad.push(`${k} 壓到房子（${r.box}）`)
        if (r.out) bad.push(`${k} 超出畫面（${r.box}）`)
        mid.push(Math.abs(r.x - vp.width / 2) <= 1 && Math.abs(r.top - 22) <= 1)
      }
    }
    check(`${name}：英文課的字幕不壓到房子、不超出畫面`, !bad.length, bad.join('；') || `${keys.length} 句，最低到 ${max}px`)
    if (vp === TAB) check('平板橫向：英文課的字幕還是在正中間、離上面 22px', mid.length === keys.length && mid.every(Boolean))
    await done(o, `英文課字幕 ${name}`)
  }
  await Promise.all([[PHONE, '手機直式 390'], [{ width: 360, height: 760 }, '手機直式 360'], [TAB, '平板橫向']].map(one))
}

/** T-211：同一個畫面 go 兩次（連點、重試）之後，返回照樣有反應 */
const backTwice = async () => {
  const o = await open(kvOf())
  const { page } = o
  await wait(1500)
  const to = (r, back) => page.evaluate(([r, back]) => window.__to(r, back), [r, back])
  await spy(page, '')
  // 先把 nav 留在頁面上再直接叫：在 evaluate 裡等 import() 的 Promise 偶爾會被瀏覽器回收，Playwright 會誤報成換頁
  await page.evaluate(() => void import('/dodo-adventure/src/lib/nav.ts').then((m) => (window.__nav = m)))
  await page.waitForFunction(() => !!window.__nav)
  const back = () => page.evaluate(() => void window.__nav.back())
  const at = () => page.evaluate(() => window.__nav.currentRoute().name)
  const BED = { name: 'bedtime' }
  const goesHome = async (what) => {
    await wait(1500)
    const now = await at()
    check(`${what}：回首頁`, now === 'home', `停在 ${now}`)
    if (now !== 'home') await to(HOME, true)
    await wait(1500)
  }
  await to(BED)
  await wait(1500)
  await to(BED)
  await wait(300)
  await tapSel(page, '.bed-home .back-btn')
  await goesHome('睡覺畫面 go 兩次，按左上角的房子')
  await to(BED)
  await to(BED)
  await wait(1500)
  await back()
  await goesHome('睡覺畫面連著 go 兩次，Android 返回')
  await to(BED)
  await wait(1500)
  await to(HOME, true)
  await wait(100)
  await to(BED)
  await wait(1500)
  await back()
  await goesHome('睡覺畫面還在淡出就又進去，Android 返回')

  await to(corner('blocks'))
  await page.waitForSelector('[data-blocks-pick] [data-pick="copy"]', { timeout: 20_000 })
  await armed(page)
  await wait(300)
  await tapSel(page, '[data-blocks-pick] [data-pick="copy"]')
  await page.waitForSelector('[data-logic-game="blocks"]', { timeout: 15_000 })
  await to(corner('blocks'))
  await wait(1500)
  await back()
  await wait(1200)
  check('積木 go 兩次，Android 返回：先回選照圖蓋還是自由蓋，不多跳一層', (await at()) === 'logic-play' && (await page.locator('[data-blocks-pick]').count()) === 1, await at())
  await to(HOME, true)
  await wait(1500)

  // 睡覺畫面剛 render 完、effect 還沒跑就回首頁：它的返回不能記在首頁上
  const r = await page.evaluate(async () => {
    const nav = window.__nav
    const P = Node.prototype
    const old = { appendChild: P.appendChild, insertBefore: P.insertBefore }
    let hit = false
    for (const m of Object.keys(old))
      P[m] = function (n, ...x) {
        const out = old[m].call(this, n, ...x)
        if (!hit && n instanceof Element && this.isConnected && n.querySelector('.bed-home')) {
          hit = true
          Object.assign(P, old)
          nav.go({ name: 'home' })
        }
        return out
      }
    nav.go({ name: 'bedtime' })
    await new Promise((r) => setTimeout(r, 100))
    Object.assign(P, old)
    return { hit, at: nav.currentRoute().name, took: nav.back() }
  })
  check('睡覺畫面剛掛上來就回首頁：真的撞在一起', r.hit && r.at === 'home', JSON.stringify(r))
  check('睡覺畫面剛掛上來就回首頁：首頁的返回不會被它接走', r.took === false, JSON.stringify(r))
  await done(o, '同一個畫面 go 兩次')
}

/**
 * T-211：數字課每一段一掛上來就排好開場（setTimeout 0），還沒開口就離開：不在首頁開口。
 * [名稱, 哪一段, 固定的玩法, 今天的數字, 另外的存檔]；教過 2 個以內的那天，玩一玩直接出小主題
 */
const GATES4 = { 'lesson.math.stage4': { firm: true, 'math-sub': { opened: '2026-10-01' }, 'math-path': { opened: '2026-10-02' }, sub: { level: 1, since: 0, demoed: true } } }
const topicOf = (topic, kind) => ({ 'math.topic': topic, [`math.topic.${topic}`]: kind })
const BOOTS = [
  ['暖身：青蛙跳', 'warm', { 'math.warm': 'hop' }],
  ['暖身：數字小路', 'warm', { 'math.warm': 'path' }, 3, GATES4],
  ['數一數', 'count', {}],
  ['玩一玩：氣球（選擇題）', 'game', { 'math.game3': 'boat+balloon' }],
  ['玩一玩：一眼看出', 'game', { 'math.game': 'boat+dots', 'math.warm': 'hop' }, 3, GATES4],
  ['玩一玩：比多少的示範', 'game', { ...topicOf('compare', 'choose'), 'math.cmp': 'more' }, 2],
  ['玩一玩：放放看', 'game', topicOf('pos', 'make'), 2],
  ['玩一玩：收拾大小', 'game', topicOf('size', 'make'), 2],
  ['做出來：拿給波波', 'make', { 'math.give': 'give' }],
  ['做出來：小火車', 'make', { 'math.give': 'train' }],
  ['做出來：積木', 'make', { 'math.give': 'stack' }],
  ['寫數字', 'write', {}],
]
const bootTab = async (list) => {
  const o = await open(kvOf())
  const { page } = o
  await wait(2500)
  await spy(page, 'lesson')
  for (const [name, part, ls, n = 3, kv = {}] of list) {
    const at = maAt(part)
    await putKv(page, { ...at, 'lesson:math': { ...at['lesson:math'], next: n, n, max: n }, ...kv }, kv === GATES4 ? [] : ['lesson.math.stage4'])
    await page.evaluate((ls) => {
      for (const k of Object.keys(localStorage)) if (k.startsWith('dodo:variety:')) localStorage.removeItem(k)
      for (const [k, v] of Object.entries(ls)) localStorage.setItem(`dodo:variety:${k}`, v)
      window.__log = []
      window.__to({ name: 'lesson', subject: 'math' })
    }, ls)
    await page.waitForSelector('[data-lesson-part="open"]', { timeout: 20_000 })
    await armed(page)
    await wait(600)
    await leaveOnBoot(page, `[data-lesson-part="${part}"]`)
    // 開場時點大數字：直接開始這一段
    await tapSel(page, '.ma-hero')
    const said = await leftLines(page)
    check(`數字課${name}，還沒開口就離開：不再說話`, !said.length, said.join(' '))
  }
  await done(o, '數字課每一段還沒開口就離開')
}
/** 時機卡在頁面裡，分三頁一起跑 */
const partBoot = () => Promise.all([0, 1, 2].map((k) => bootTab(BOOTS.filter((_, i) => i % 3 === k))))

/**
 * T-211：認識新朋友換段（英文段 → 數字段 → 蓋印章）時，手指按在返回鍵上、放開以前那一塊剛好被換掉：按一次就要回首頁。
 * 手指是真的觸控（CDP）：換段開始淡出就按下去，等舊的返回鍵真的被拆掉之後才放開。
 */
const holdBack = async () => {
  const touch = (cdp) => (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id = 1]) => ({ x, y, id })) })
  /** 走到 seg 快做完；回傳按住返回鍵、等它被拆掉的函式 */
  const ready = async (seg) => {
    const today = { date: D, art: 'automobile', seed: 77, L: 'C', word: 'car', id: BABY, seg }
    const o = await open(kvOf({ 'friend.today': today, ...(seg === 'en' ? enAt('write', 'C') : maAt('write')) }))
    const { page } = o
    await wait(2000)
    await spy(page, 'friend')
    await go(page, { name: 'friend' })
    if (seg === 'en') {
      await page.waitForSelector('.fm[data-seg="en"] .en-lesson[data-phase="write"]', { timeout: 30_000 })
      await wait(1500)
      await finishStep(page)
      await page.waitForSelector('.en-lesson[data-phase="party"]', { timeout: 10_000 })
      await wait(900)
    } else {
      await page.waitForSelector('.fm [data-lesson-part="open"]', { timeout: 30_000 })
      await wait(1500)
    }
    const at = await center(page, '.back-btn')
    const send = touch(await o.ctx.newCDPSession(page))
    // 換段開始後 ms 毫秒按下去（按住），記下按在哪一顆上
    const press = async (ms = 0) => {
      await page.evaluate(() => {
        window.__old = document.querySelector('.back-btn')
        window.__old.addEventListener('touchstart', () => (window.__pressed = true))
      })
      if (seg === 'en') await finishStep(page)
      else
        await page.evaluate(() => {
          const el = document.querySelector('[data-lesson-part]')
          let f = el[Object.keys(el).find((k) => k.startsWith('__reactFiber$'))]
          // 數字段最外層的 onDone（課裡面各段沒有）
          let hit = null
          for (; f; f = f.return) if (typeof f.memoizedProps?.onDone === 'function') hit ??= f.memoizedProps.onDone
          hit()
        })
      const next = seg === 'en' ? 'math' : 'stamp'
      await page.waitForFunction((s) => document.querySelector('.fm')?.dataset.seg === s, next, { polling: 5, timeout: 20_000 })
      if (ms) await wait(ms)
      await send('touchStart', at)
    }
    const swapped = async () => {
      await page.waitForFunction(() => !window.__old.isConnected, null, { polling: 5, timeout: 10_000 })
      check(`${tag(seg)}：真的按在被換掉的那一顆返回鍵上`, await page.evaluate(() => window.__pressed === true))
    }
    return { o, page, at, send, press, swapped }
  }
  const tag = (seg) => (seg === 'en' ? '英文段換數字段' : '數字段換蓋印章')
  const stay = async (page) => {
    await wait(2000)
    return (await route(page)).name
  }

  const once = async (seg, ms, held) => {
    const { o, page, send, press, swapped } = await ready(seg)
    await press(ms)
    await swapped()
    if (held) await wait(held)
    const n = await page.evaluate(() => (window.__log = []).length)
    await send('touchEnd')
    const at = await stay(page)
    check(`${tag(seg)}，按住返回${ms ? `（換段後 ${ms} 毫秒按下）` : ''}、換掉之後才放開：回首頁`, at === 'home', `停在 ${at}`)
    const l = (await log(page)).slice(n)
    check(`${tag(seg)}，按住返回、換掉之後才放開：首頁沒有課的聲音`, !l.some((x) => x.left && isLine(x) && !/^(fd\.|pal\.(?!help))/.test(x.k)), l.map((x) => x.k).join())
    await done(o, `${tag(seg)}按住返回 ${ms}`)
  }

  // 按住的時候已經到別的畫面了：放開不能再多跳一層
  const moved = async () => {
    const { o, page, send, press, swapped } = await ready('en')
    await press()
    await swapped()
    await page.evaluate(() => window.__to({ name: 'draw' }))
    await gone(page, 'draw')
    await wait(1300)
    await send('touchEnd')
    const at = await stay(page)
    check('按住返回的時候已經換到別的畫面：放開不多跳一層', at === 'draw', `停在 ${at}`)
    await done(o, '按住返回時換畫面')
  }
  // 滑走了、整隻手壓下去：照舊不算
  const slid = async () => {
    const { o, page, at: [x, y], send, press, swapped } = await ready('en')
    await press()
    await swapped()
    await send('touchMove', [x + 90, y + 60])
    await send('touchEnd')
    check('換段時按住返回、滑走才放開：照舊不算', (await stay(page)) === 'friend')
    await done(o, '按住返回滑走')
  }
  const palm = async () => {
    const { o, page, at: [x, y], send, press, swapped } = await ready('en')
    await press()
    await swapped()
    await send('touchStart', [x, y], [600, 500, 2], [700, 500, 3])
    await send('touchEnd')
    check('換段時整隻手壓在返回鍵上：照舊不算', (await stay(page)) === 'friend')
    await done(o, '換段時整隻手壓著')
  }
  // 按下去要趕在 0.3 秒的淡出裡：一次最多兩頁
  await Promise.all([once('en', 0, 0), once('en', 200, 80)])
  await Promise.all([once('math', 0, 0), moved()])
  await Promise.all([slid(), palm()])
}

const only = process.env.ONLY?.split(',')
const parts = { memory, choices, tabs, midnight, late, hold, first, phone, close, maze, mazeEnd, eggReset, lostFriend, leaveSay, stepGap, closePlay, leaveIdle, phoneEn, backTwice, partBoot, holdBack }
const run = (k) => (!only || only.includes(k)) && parts[k]().catch((e) => check(`${k} 跑完`, false, String(e).slice(0, 300)))
// 跟時間點無關的同時跑；照時間點離開、按住、聽第一句的一個一個跑（電腦忙的時候不準）
const together = ['memory', 'tabs', 'midnight', 'phone', 'close', 'closePlay', 'maze', 'eggReset', 'lostFriend', 'leaveIdle', 'phoneEn', 'backTwice', 'partBoot']
// 一次最多 3 段，一段跑完補下一段：9 段一起載入頁面，電腦忙的時候會超過 30 秒
const queue = [...together]
const worker = async () => {
  while (queue.length) await run(queue.shift())
}
await Promise.all([worker(), worker(), worker()])
for (const k of Object.keys(parts)) if (!together.includes(k)) await run(k)
for (const [k, f] of Object.entries({ stepEdge, stepSweep })) if (only?.includes(k)) await f().catch((e) => check(`${k} 跑完`, false, String(e).slice(0, 300)))
if (only?.includes('leaveLessons')) await leaveLessons().catch((e) => check('leaveLessons 跑完', false, String(e).slice(0, 300)))
let k = 0
for (const p of pages) await p.screenshot({ path: path.join(OUT, `沒跑完-${++k}.png`) }).catch(() => {})
await browser.close()
vite.kill()
const bad = results.filter((r) => !r).length
console.log(`\n共 ${results.length} 項，不合格 ${bad} 項。截圖在 ${OUT}`)
process.exit(bad ? 1 : 0)
