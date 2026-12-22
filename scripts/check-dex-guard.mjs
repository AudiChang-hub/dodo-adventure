// 朋友圖鑑、朋友會長大的「重複、離開、時鐘」實機檢查（T-203 獨立驗收 B1～B5）：node scripts/check-dex-guard.mjs
// 每一項都是驗收抓到的情境：長大連跳兩階、複習題連點、玩完馬上離開、晚安出得來、時鐘調來調去、離開後舊畫面又講話。
// ONLY=grow,review,leave,bed,clock,stale,cut,mimic,newgames 只跑幾段
import { chromium } from '@playwright/test'
import { startVite } from './devserver/start.mjs'
import { baseKv, center, dragTo, getKv, go, open as openAt, overlap, pages, putKv, route, tapSel, todayStr, wait } from './devserver/dex-kit.mjs'

const vite = await startVite({ name: 'guard', portEnv: 'GUARD_PORT', tail: '不合格 ? 項' })
const URL = `${vite.origin}/dodo-adventure/`
const results = []
const check = (name, pass, detail = '') => {
  results.push(!!pass)
  console.log(`${pass ? '✓' : '✗'} ${name}${detail ? `：${detail}` : ''}`)
}
const browser = await chromium.launch()
const TAB = { width: 1200, height: 786 }
const open = (kv, del = ['lesson.log'], vp = TAB) => openAt(URL, browser, vp, kv, del)
const D = todayStr()
const Y = todayStr(1)
const BABY = 'stk-test-13'
const PAL = 'stk-test-5'
const kvOf = (more = {}) => ({
  ...baseKv(14),
  'friend.today': { date: D, art: 'automobile', seed: 77, L: 'C', word: 'car', id: BABY, seg: 'done' },
  'friend.stamps': { [BABY]: { L: ['C'], n: [3], g: [] }, [PAL]: { L: ['D'], n: [], g: [] } },
  pals: { [BABY]: { together: 1, shownStage: 0 }, [PAL]: { together: 5, shownStage: 1 } },
  buddy: { date: D, id: PAL },
  'pals.grew': D,
  ...more,
})
const attempts = (page) => page.evaluate(() => import('/dodo-adventure/src/lib/db.ts').then((m) => m.db.attempts.toArray()))
const palOf = async (page, k) => (await getKv(page, 'pals'))?.[k]
const done = async (o, what) => {
  check(`${what}：沒有錯誤`, o.errors.length === 0, o.errors.slice(0, 3).join(' | '))
  await o.ctx.close()
}
/** 今天算過幾次陪伴 */
const nToday = (p) => (p?.togetherDay?.d === D ? p.togetherDay.n : 0)

/** B1：招呼還沒說完就點，之後都不碰：只長一階 */
const grow = async () => {
  const kv = { ...kvOf(), pals: { [PAL]: { together: 3, shownStage: 0, togetherDay: { d: Y, n: 3, k: ['play'] } } }, 'pals.grew': Y, buddy: { date: Y, id: PAL } }
  const o = await open(kv)
  const { page } = o
  // 電腦上沒有這幾句的音檔，內建語音一下就結束：換成說 1.5 秒，點下去的時候招呼還在說
  await page.addInitScript(() => {
    window.speechSynthesis.speak = (u) => void setTimeout(() => u.onend?.(new Event('end')), 1500)
  })
  await page.reload()
  await page.waitForSelector('.gu')
  await page.touchscreen.tap(330, 20)
  await wait(500)
  const [x, y] = await center(page, '.gu-friend')
  await page.touchscreen.tap(x, y)
  await wait(400)
  check('B1 長大：招呼還在說就點，馬上長大', (await page.locator('.gu').getAttribute('data-stage')) === '1')
  await wait(7000)
  check('B1 長大：招呼沒說完就點，等 7 秒還是只長一階', (await palOf(page, PAL))?.shownStage === 1, `階段 ${(await palOf(page, PAL))?.shownStage}`)
  await page.evaluate((k) => import('/dodo-adventure/src/lib/pals-store.ts').then((m) => (m.markGrown(k), m.markGrown(k))), PAL)
  await wait(300)
  check('B1 資料層：同一位同一天叫幾次 markGrown 都只長一階', (await palOf(page, PAL))?.shownStage === 1, `階段 ${(await palOf(page, PAL))?.shownStage}`)
  await done(o, '長大')
}

/** B2：複習題連點正確答案 5 下 */
const review = async () => {
  const o = await open(kvOf())
  const { page } = o
  await go(page, { name: 'friend-play', key: PAL, game: 'review' })
  await page.waitForSelector('.fp-opt[data-right]')
  await wait(1500)
  const [x, y] = await center(page, '.fp-opt[data-right]')
  for (let i = 0; i < 5; i++) {
    await page.touchscreen.tap(x, y)
    await wait(110)
  }
  await page.waitForSelector('.fp-over', { timeout: 20_000 })
  await wait(2500)
  const a = (await attempts(page)).filter((t) => t.game === 'fd-review' && t.phase === 'quiz')
  check('B2 複習連點 5 下：作答只記一筆', a.length === 1, `${a.length} 筆`)
  check('B2 複習連點：問過的次數只加一', (await getKv(page, 'friend.asks'))?.[PAL] === 1, JSON.stringify(await getKv(page, 'friend.asks')))
  check('B2 複習連點：陪伴只算一次', nToday(await palOf(page, PAL)) === 1, `${nToday(await palOf(page, PAL))} 次`)
  await done(o, '複習')
}

/** B4：待超過 10 秒，做完最後一步馬上離開 */
const FINISH = {
  flip: async (page) => {
    const arts = await page.locator('.fp-card').evaluateAll((x) => x.map((e) => e.dataset.art))
    const pairs = [...new Set(arts)].map((a) => arts.flatMap((b, i) => (a === b ? [i] : [])))
    for (const [n, p] of pairs.entries()) {
      for (const i of p) {
        await tapSel(page, `.fp-card[data-card="${i}"]`)
        await wait(180)
      }
      if (n < pairs.length - 1) await wait(700)
    }
    await wait(400)
  },
  sort: async (page) => {
    for (;;) {
      const it = page.locator('.fp-tray [data-item]').first()
      if (!(await it.count())) return
      const cat = await it.getAttribute('data-cat')
      await tapSel(page, '.fp-tray [data-item]')
      await wait(150)
      await tapSel(page, `.fp-box[data-box="${cat}"]`)
      await wait(250)
    }
  },
  hide: async (page) => {
    await page.waitForSelector('.fp-opt[data-right]', { timeout: 20_000 })
    await tapSel(page, '.fp-opt[data-right]')
  },
  order: async (page) => {
    await tapSel(page, '.fp-opt[data-right]')
    await page.waitForSelector('[data-round="1"] .fp-opt[data-right]', { timeout: 20_000 })
    await wait(300)
    await tapSel(page, '.fp-opt[data-right]')
  },
  shadow: async (page) => FINISH.order(page),
  review: async (page) => tapSel(page, '.fp-opt[data-right]'),
  'zh-word': async (page) => {
    for (let r = 0; r < 2; r++) {
      await page.waitForSelector(`.fp-zh[data-round="${r}"]`, { timeout: 10_000 })
      await wait(300)
      const words = await page.locator('.fp-zh-card').evaluateAll((x) => x.map((e) => e.dataset.zh))
      // 有一樣的字的那兩張
      let hit = [0, 1]
      for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) if ([...words[i]].some((c) => words[j].includes(c))) hit = [i, j]
      for (const i of hit) {
        await tapSel(page, `.fp-zh-card:nth-child(${i + 1})`)
        await wait(150)
      }
    }
  },
}
const leave = async () => {
  await Promise.all(
    Object.entries(FINISH).map(async ([g, finish]) => {
      const o = await open(kvOf())
      const { page } = o
      await page.evaluate(() =>
        import('/dodo-adventure/src/lib/audio.ts').then((m) => {
          window.__said = []
          m.onSpeech((e) => (e.type === 'whole' || (e.type === 'seg' && e.seg === 0)) && window.__said.push(e.key))
          const d = m.sfx.done
          window.__done = 0
          m.sfx.done = () => (window.__done++, d())
        }),
      )
      await go(page, { name: 'friend-play', key: PAL, game: g })
      await page.waitForSelector('.fp-stage > *', { timeout: 20_000 })
      const t0 = Date.now()
      await wait(g === 'hide' ? 500 : 10_600)
      if (g === 'hide') {
        await page.waitForSelector('.fp-opt[data-right]', { timeout: 20_000 })
        await wait(Math.max(0, 10_600 - (Date.now() - t0)))
      }
      await finish(page)
      await tapSel(page, '.back-btn')
      await page.waitForFunction(() => import('/dodo-adventure/src/lib/nav.ts').then((m) => m.currentRoute().name === 'friend-card'), null, { timeout: 10_000 })
      await wait(4500)
      const st = await page.evaluate(() => ({ said: window.__said, done: window.__done }))
      const n = nToday(await palOf(page, PAL))
      const rec = (await attempts(page)).filter((t) => t.game === `fd-${g}` && t.phase === 'explore' && t.responseMs > 1000).length
      check(`B4 ${g}：做完馬上離開，陪伴只算一次`, n === 1, `${n} 次`)
      check(`B4 ${g}：玩了什麼只記一筆`, rec === 1, `${rec} 筆`)
      check(`B4 ${g}：回到朋友卡不再播完成音效、不說玩完的話`, !st.done && !st.said.includes('fd.play.done'), `音效 ${st.done}、${st.said.slice(-3).join()}`)
      await done(o, `離開 ${g}`)
    }),
  )
}

/** B3：晚安 */
const bed = async () => {
  const o = await open(kvOf())
  const { page } = o
  await page.waitForSelector('.fh-door.is-moon')
  await wait(600)
  const [mx, my] = await center(page, '.fh-door.is-moon')
  for (let i = 0; i < 6; i++) {
    await page.touchscreen.tap(mx, my)
    await wait(260)
  }
  await wait(900)
  check('B3 月亮連點 6 下不會去睡覺', (await route(page)).name === 'home', (await route(page)).name)
  await page.touchscreen.tap(mx, my)
  await wait(1400)
  check('B3 停一下再點才去睡覺', (await route(page)).name === 'bedtime')
  await go(page, { name: 'friend-card', key: PAL })
  await page.waitForSelector('[data-care-btn="sleep"]')
  await wait(1500)
  const [px, py] = await center(page, '[data-care-btn="sleep"]')
  for (let i = 0; i < 6; i++) {
    await page.touchscreen.tap(px, py)
    await wait(260)
  }
  await wait(900)
  check('B3 枕頭連點 6 下不會去睡覺', (await route(page)).name === 'friend-card', (await route(page)).name)

  const enter = async () => {
    await go(page, { name: 'home' })
    await wait(1200)
    await go(page, { name: 'bedtime' })
    await page.waitForSelector('.bedtime')
    await wait(1500)
  }
  await enter()
  check('B3 還有時間：找朋友的時候就有回首頁的房子', (await page.locator('.bedtime .back-btn').count()) === 1)
  if (await page.locator('.bedtime .back-btn').count()) await tapSel(page, '.bedtime .back-btn')
  await wait(1400)
  check('B3 點房子一步回首頁', (await route(page)).name === 'home', (await route(page)).name)
  await enter()
  await page.goBack().catch(() => {})
  await wait(1400)
  check('B3 Android 返回也回首頁', (await route(page)).name === 'home', (await route(page)).name)
  // 做完整套，隔一下再進來
  await enter()
  const pts = []
  for (let i = 1; i <= (await page.locator('.bed-spot').count()); i++) pts.push(await center(page, `.bed-spot:nth-child(${i}) .nap-pal`))
  await dragTo(page, [[600, 90], ...pts])
  await wait(1400)
  for (let i = 0; i < pts.length; i++) {
    await tapSel(page, '.bed-quilt')
    await wait(350)
  }
  await wait(2000)
  check('B3 大家睡著', (await page.locator('.bedtime').getAttribute('data-phase')) === 'night')
  check('B3 睡著的畫面有回首頁的房子，不壓朋友', (await page.locator('.bedtime .back-btn').count()) === 1 && (await overlap(page, '.bedtime .back-btn', '.bed-row')) === false)
  await enter()
  check('B3 同一天再進來直接是睡著的，一樣回得去', (await page.locator('.bedtime').getAttribute('data-phase')) === 'night' && (await page.locator('.bedtime .back-btn').count()) === 1)
  const menu = async (p) => {
    await p.evaluate(() => document.querySelector('.bedtime') && 0)
    // 家長角落按住 3 秒 → 閘門 → 選單：閘門的題目不在這裡測，直接看畫面上的字
    return p.locator('.bedtime').innerText()
  }
  check('B3 還有時間：畫面上沒有「時間用完」', !/用完/.test(await menu(page)) && (await page.locator('.bedtime').getAttribute('data-time')) === 'left', await page.locator('.bedtime').getAttribute('data-time'))
  await done(o, '晚安')

  // 時間真的用完：停在睡著的畫面
  const u = await open({ ...kvOf(), settings: { ...kvOf().settings, dailyMinutes: 1 }, [`usage:${D}`]: 3600 }, ['lesson.log'])
  await u.page.waitForSelector('.bedtime', { timeout: 15_000 })
  await wait(1500)
  check('B3 時間用完：沒有房子', (await u.page.locator('.bedtime .back-btn').count()) === 0)
  await u.page.goBack().catch(() => {})
  await wait(1400)
  check('B3 時間用完：Android 返回留在睡覺畫面', (await route(u.page)).name === 'bedtime', (await route(u.page)).name)
  check('B3 時間用完：畫面記著用完了', (await u.page.locator('.bedtime').getAttribute('data-time')) === 'up')
  await done(u, '時間用完')
}

/** B5：平板日期調前調後（只換 Date，不動其他的） */
const clock = async () => {
  const o = await open(kvOf(), ['lesson.log', 'friend.today'])
  const { page } = o
  const real = await page.evaluate(() => Date.now())
  const at = async (days) => {
    await page.clock.setFixedTime(new Date(real + days * 86_400_000))
    await page.reload()
    await page.waitForSelector('.screen', { timeout: 60_000 })
    await page.waitForSelector('.fh, .gu', { timeout: 30_000 })
    await wait(700)
  }
  const n = async () => (await getKv(page, 'achieve')).log.length
  const hatchHere = () =>
    page.evaluate(() => import('/dodo-adventure/src/lessons/friend/today.ts').then(async (m) => (await m.hatch(await m.ensureToday())).id))
  const play = () =>
    page.evaluate((k) => import('/dodo-adventure/src/lib/pals-store.ts').then((m) => { for (let i = 0; i < 5; i++) m.together(k, 'play') }), PAL)
  const n0 = await n()
  await at(0)
  const a = await hatchHere()
  await play()
  await at(-1)
  const b = await hatchHere()
  await play()
  const mid = [await n(), (await palOf(page, PAL)).together]
  await at(0)
  const a2 = await hatchHere()
  await play()
  await at(-1)
  const b2 = await hatchHere()
  await play()
  check('B5 日期調前調後：兩天只有兩位，回來還是同一位', (await n()) === n0 + 2 && a === a2 && b === b2, `多 ${(await n()) - n0} 位`)
  check('B5 日期調前調後：同一天的陪伴不重複算', (await palOf(page, PAL)).together === mid[1], `${mid[1]} → ${(await palOf(page, PAL)).together}`)
  await done(o, '時鐘')

  // 日期跑到未來再改回來：長大照樣看得到
  const f = await open({ ...kvOf(), pals: { [PAL]: { together: 6, shownStage: 0, togetherDay: { d: '2027-12-01', n: 1, k: ['play'] } } }, 'pals.grew': '2027-12-01' })
  await wait(500)
  check('B5 日期曾跑到未來：改回來之後照樣長大', (await f.page.locator('.gu').count()) === 1)
  await done(f, '未來的日期')
}

/** 離開首頁以後，舊的首頁不能又開口（字幕停在 This is a tractor!） */
// 首頁的招呼說 1.5 秒，中間不同的時候離開：被打斷的招呼不能在下一個畫面接著說、接著示範
const stale = async () => {
  for (const ms of [300, 900, 1500, 2100]) await staleAt(ms)
}
const staleAt = async (ms) => {
  const o = await open(kvOf())
  const { page } = o
  await page.addInitScript(() => {
    window.speechSynthesis.speak = (u) => void setTimeout(() => u.onend?.(new Event('end')), 1500)
  })
  await page.reload()
  await page.waitForSelector('.fh')
  await page.touchscreen.tap(600, 8)
  await wait(ms)
  await page.evaluate(() =>
    import('/dodo-adventure/src/lib/audio.ts').then((m) => {
      window.__said = []
      m.onSpeech((e) => (e.type === 'whole' || (e.type === 'seg' && e.seg === 0)) && window.__said.push(e.key))
    }),
  )
  await go(page, { name: 'friend-card', key: PAL })
  await wait(3500)
  const said = await page.evaluate(() => window.__said)
  check(`首頁招呼 ${ms} 毫秒時離開：朋友卡只說自己的話`, said.every((k) => k === 'fd.card.hi'), said.join())
  await done(o, '換畫面')
}

/** N7：朋友進了圖鑑、今天的蛋還沒記下來 App 就關掉：再打開還是同一位，不會多孵一位 */
const cut = async () => {
  const kv = kvOf()
  delete kv['friend.today']
  const o = await open(kv, ['lesson.log', 'friend.today', 'friend.days'])
  const { page } = o
  await page.waitForSelector('.fh')
  await wait(500)
  const count = () => getKv(page, 'achieve').then((a) => a.log.length)
  const n0 = await count()
  await page.evaluate(async () => {
    const t = await import('/dodo-adventure/src/lessons/friend/today.ts')
    const egg = await t.ensureToday()
    // 從這裡開始，今天的蛋和養成都寫不進去（像 App 剛好被關掉）
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (v, k) {
      if (['friend.today', 'friend.days', 'pals'].includes(v?.key)) throw new DOMException('cut', 'AbortError')
      return put.call(this, v, k)
    }
    await t.hatch(egg).catch(() => {})
  })
  await wait(600)
  check('N7 孵到一半關掉：朋友已經在圖鑑、今天的蛋還沒記', (await count()) === n0 + 1 && !(await getKv(page, 'friend.today'))?.id, `${n0} → ${await count()}`)
  // 寫不進去是故意的：這一段的錯誤不算
  o.errors.length = 0
  await page.reload()
  await page.waitForSelector('.fh')
  await wait(800)
  await page.evaluate(() => import('/dodo-adventure/src/lessons/friend/today.ts').then(async (t) => void (await t.hatch(await t.ensureToday()))))
  await wait(600)
  const t = await getKv(page, 'friend.today')
  const last = (await getKv(page, 'achieve')).log
  check('N7 再打開：還是同一位，沒有多孵', last.length === n0 + 1 && t?.id === last[last.length - 1].id, `${n0} → ${last.length}`)
  check('N7 再打開：從寶寶開始的紀錄補上了', (await palOf(page, t?.id))?.shownStage === 0)
  await done(o, '孵到一半')
}

/** N6：點 5 下，它跟著跳到一半就離開：跳的聲音要停 */
const mimic = async () => {
  const o = await open(kvOf())
  const { page } = o
  await page.evaluate(() =>
    import('/dodo-adventure/src/lib/audio.ts').then((m) => {
      const b = m.sfx.boing
      window.__boing = 0
      m.sfx.boing = () => (window.__boing++, b())
    }),
  )
  await go(page, { name: 'friend-card', key: PAL })
  await page.waitForSelector('.fc-friend')
  await wait(1500)
  const [x, y] = await center(page, '.fc-friend')
  for (let i = 0; i < 5; i++) {
    await page.touchscreen.tap(x, y)
    await wait(120)
  }
  await page.waitForSelector('.fc-friend[data-acts]')
  await wait(100)
  await go(page, { name: 'home' })
  const at = await page.evaluate(() => window.__boing)
  await wait(2500)
  const end = await page.evaluate(() => window.__boing)
  check('N6 學他做：跳到一半離開，聲音就停', at >= 1 && end === at, `離開時 ${at} 聲、之後 ${end} 聲`)
  await done(o, '學他做')
}

/** 複驗：畫路開車、消防車離開之後，舊畫面不能再有聲音（音效、台詞都算） */
const quiet = async (name, kv, act) => {
  const o = await open(kvOf(kv))
  const { page } = o
  await page.evaluate(async () => {
    const [a, g, n, d] = await Promise.all(['lib/audio.ts', 'games/kit/sound.ts', 'lib/nav.ts', 'lib/db.ts'].map((f) => import(`/dodo-adventure/src/${f}`)))
    // 小動物過馬路、去樹那裡：抽到的都固定
    Math.random = () => 0.1
    window.__log = []
    window.__leave = () => n.go({ name: 'logic' })
    window.__db = d.db
    const note = (k) => window.__log.push({ k, left: n.currentRoute().name !== 'logic-play' })
    for (const [who, set] of Object.entries({ sfx: a.sfx, gameSfx: g.gameSfx }))
      for (const k of Object.keys(set)) {
        const f = set[k]
        if (typeof f === 'function') set[k] = (...x) => (note(`${who}.${k}`), f(...x))
      }
    a.onSpeech((e) => (e.type === 'whole' || (e.type === 'seg' && e.seg === 0)) && note(e.key))
  })
  await act(page, o.ctx)
  await page.waitForFunction(() => import('/dodo-adventure/src/lib/nav.ts').then((m) => m.currentRoute().name === 'logic'), null, { timeout: 20_000 })
  await wait(3500)
  const log = await page.evaluate(() => window.__log)
  // 選單自己的台詞不算；遊戲的台詞（drv.、fr.）和任何音效都不行
  const bad = log.filter((x) => x.left && /^(sfx|gameSfx|drv|fr)\./.test(x.k)).map((x) => x.k)
  check(`新遊戲離開後沒有聲音：${name}`, !bad.length, bad.join() || `離開前 ${log.filter((x) => !x.left).length} 聲`)
  await done(o, name)
  return log
}
const seen = (page, k) => page.waitForFunction((k) => window.__log.some((x) => x.k === k), k, { timeout: 20_000 })
/** 這句台詞說了之後 ms 毫秒離開（在頁面裡計時，不受外面快慢影響） */
const leaveAfter = (page, k, ms) =>
  page.evaluate(
    ([k, ms]) =>
      import('/dodo-adventure/src/lib/audio.ts').then((a) => {
        let on = false
        a.onSpeech((e) => {
          if (on || e.key !== k) return
          on = true
          setTimeout(window.__leave, ms)
        })
      }),
    [k, ms],
  )
const pt = async (page, x, y) => {
  const b = await page.locator('.gb').boundingBox()
  return [b.x + (x / 1120) * b.width, b.y + (y / 600) * b.height]
}
const newgames = async () => {
  const D1 = { 'drive.state': { cars: [], weather: 'sun', rounds: 3 } }
  const F1 = { 'fire.state': { place: null, rounds: 3 } }
  await quiet('畫路開車，車停下讓小動物過馬路時返回', D1, async (page) => {
    await go(page, { name: 'logic-play', game: 'drive' })
    await page.waitForSelector('.drv-card')
    await wait(1500)
    await tapSel(page, '.drv-card')
    await page.waitForSelector('.drv-prop')
    await wait(300)
    for (const s of [[330, 300], [540, 390], [740, 260], [985, 190]]) {
      await page.touchscreen.tap(...(await pt(page, ...s)))
      await wait(120)
    }
    await wait(300)
    await tapSel(page, '.drv-go')
    await page.waitForSelector('.drv-view[data-guest="cross-busy"]', { timeout: 20_000 })
    // 用 Android 返回：畫面上的返回鍵自己有按鍵聲，會混在一起
    await page.goBack().catch(() => {})
  })
  for (const [game, key, first, D] of [['drive', 'drive.state', '畫路開車', D1], ['fire', 'fire.state', '消防車', F1]])
    await quiet(`${first}，存檔還在讀就返回`, D, async (page) => {
      await page.evaluate(
        ([game, key]) => {
          const get = window.__db.kv.get.bind(window.__db.kv)
          window.__db.kv.get = async (k) => {
            if (k === key) await new Promise((r) => setTimeout(r, 250))
            return get(k)
          }
          window.__go({ name: 'logic-play', game })
          setTimeout(window.__leave, 150)
        },
        [game, key],
      )
    })
  const a = await quiet('畫路開車，發呆提醒快到時返回', D1, async (page) => {
    await leaveAfter(page, 'drv.draw', 11_850)
    await go(page, { name: 'logic-play', game: 'drive' })
    await page.waitForSelector('.drv-card')
    await wait(1500)
    await tapSel(page, '.drv-card')
  })
  check('畫路開車，發呆提醒：離開前還沒提醒過', a.filter((x) => x.k === 'drv.draw' && !x.left).length === 1)
  const b = await quiet('消防車，發呆提醒快到時返回', F1, async (page) => {
    await leaveAfter(page, 'fr.bell', 8850)
    await go(page, { name: 'logic-play', game: 'fire' })
  })
  check('消防車，發呆提醒：離開前還沒提醒過', b.filter((x) => x.k === 'fr.bell' && !x.left).length === 1)
  await quiet('消防車，手還按著噴水時返回', F1, async (page, ctx) => {
    await go(page, { name: 'logic-play', game: 'fire' })
    await page.waitForSelector('.fr-truck-btn')
    await wait(1500)
    await tapSel(page, '.fr-truck-btn')
    await page.waitForSelector('.fr-view[data-phase="spray"]')
    await wait(1500)
    // 噴旁邊沒有煙的地方：一直按著也不會噴完
    const [x, y] = await pt(page, 1080, 560)
    const cdp = await ctx.newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await seen(page, 'gameSfx.spray')
    await wait(300)
    await page.evaluate(() => window.__leave())
  })
}

const only = process.env.ONLY?.split(',')
const parts = { grow, review, leave, bed, clock, stale, cut, mimic, newgames }
for (const [k, f] of Object.entries(parts)) if (!only || only.includes(k)) await f().catch((e) => check(`${k} 跑完`, false, String(e).slice(0, 300)))
await browser.close()
vite.kill()
const bad = results.filter((r) => !r).length
console.log(`\n共 ${results.length} 項，不合格 ${bad} 項`)
process.exit(bad ? 1 : 0)
