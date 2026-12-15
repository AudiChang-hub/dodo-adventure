// 遊戲角的挖恐龍化石（T-186，src/games/fossil）的單元測試。
// 執行：npx tsx scripts/test-fossil.ts（npm run verify 的「單元：挖恐龍化石」）
// 驗收：恐龍 8 種、每種 5～6 塊骨頭、每個部位剛好在一塊裡（骨頭一定拼得起來、拼好就是整隻恐龍）；
// 埋的位置在沙地裡、不重疊、不在下緣、夠大；亂點、連點、只點角落、刷來刷去、發呆，每次都挖得完、不會卡住；
// 拼好的恐龍在「再挖一次／回首頁」那一欄左邊、不超出沙地；這一局挑什麼（不跟最近 4 隻一樣、地點輪流、驚喜偶爾、不連續）；
// 作答紀錄（game、phase explore、沒有對錯、不進熟練判斷）；遊戲角選單有它、排法不留空格；台詞（英文、≤ 6 個字、叫 buddy、不數數、不念字母）。
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import {
  ASSIST_EVERY,
  DONE_COL,
  FOSSIL_DINOS,
  FOSSIL_GAME,
  FOSSIL_PHASE,
  FOSSIL_SKILL,
  FRESH,
  PLACES,
  RECENT_DINOS,
  SURPRISES,
  afterFossil,
  allOut,
  assembleFrame,
  assembledCenter,
  assist,
  boneBox,
  buryLayout,
  companionAt,
  coreBox,
  dig,
  digRadius,
  digState,
  dinoBox,
  fossilRecord,
  fossilRound,
  itemBox,
  nearestHidden,
  normalizeFossil,
  pathBox,
  safeArea,
  speciesOf,
  strokePoints,
  type Box,
  type FossilState,
} from '../src/games/fossil/plan'
import { FOSSIL_LINE_KEYS, nameKey } from '../src/games/fossil/lines'
import { CORNER_GAMES, PICK_GROUPS, cornerLayout } from '../src/games/logic/pick-grid'
import { LOGIC_GAME_NAME, logicSkillLabel, logicSummary } from '../src/games/logic/report'
import { readFileSync } from 'node:fs'
import { countable } from '../src/lib/concept'
import { conceptOf } from '../src/lib/forms'
import { isQuiz, type Attempt } from '../src/lib/db'
import '../src/content/lines'
import { hasLine, line, segments } from '../src/content/lines'
import { clipName } from '../src/lib/clip'

function seeded(seed: number) {
  let s = seed >>> 0 || 1
  return () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return ((s >>> 0) % 1_000_000) / 1_000_000
  }
}
const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const inside = (a: Box, b: Box, eps = 0.5) => a.x >= b.x - eps && a.y >= b.y - eps && a.x + a.w <= b.x + b.w + eps && a.y + a.h <= b.y + b.h + eps

/** 平板橫向 1200×786 的沙地（stage-main 1200×628，沙箱左右下各留 18 px）；另外小一點、大一點、手機直式 */
const TABLET = { W: 1164, H: 610 }
const SIZES = [TABLET, { W: 1060, H: 540 }, { W: 1300, H: 700 }, { W: 800, H: 480 }, { W: 340, H: 560 }]

function main() {
  // ── 1 恐龍和骨頭 ──
  {
    assert.ok(FOSSIL_DINOS.length >= 6 && FOSSIL_DINOS.length <= 8, `恐龍 ${FOSSIL_DINOS.length} 種（設計稿 6～8）`)
    assert.equal(new Set(FOSSIL_DINOS.map((d) => d.id)).size, FOSSIL_DINOS.length, '恐龍不重複')
    for (const d of FOSSIL_DINOS) {
      const sp = speciesOf(d.id)
      assert.ok(d.bones.length >= 5 && d.bones.length <= 6, `${d.id} 有 ${d.bones.length} 塊骨頭`)
      const parts = d.bones.flat()
      assert.equal(new Set(parts).size, parts.length, `${d.id} 一個部位只在一塊骨頭裡`)
      assert.deepEqual([...parts].sort(), sp.regions.map((r) => r.id).sort(), `${d.id} 每個部位都在骨頭裡（拼起來是整隻恐龍）`)
      assert.ok(sp.ink.length >= 1, `${d.id} 有眼睛`)
      for (let k = 0; k < d.bones.length; k++) {
        const b = boneBox(d, k)
        assert.ok(b.w >= 30 && b.h >= 20, `${d.id} 第 ${k} 塊不會太小（${b.w}×${b.h}）`)
      }
      const all = dinoBox(d)
      assert.ok(all.x >= 0 && all.y >= 0 && all.x + all.w <= 345 && all.y + all.h <= 250, `${d.id} 在恐龍框裡`)
      assert.ok(all.w >= 250, `${d.id} 是一整隻大恐龍`)
    }
    // 路徑外框：橢圓、圓角方形都包得住
    assert.deepEqual(pathBox('M10 20 L30 40 Z'), { x: 10, y: 20, w: 20, h: 20 })
    const e = pathBox('M90 100 a10 6 0 1 0 20 0 a10 6 0 1 0 -20 0 Z')
    assert.ok(e.x <= 90 && e.x + e.w >= 110 && e.y <= 94 && e.y + e.h >= 106, '橢圓包得住')
    console.log(`ok 1 恐龍 ${FOSSIL_DINOS.length} 種，每種 5～6 塊骨頭、每個部位剛好在一塊裡（骨頭一定拼得起來）`)
  }

  // ── 2 埋的位置 ──
  {
    let n = 0
    for (const sz of SIZES)
      for (let t = 0; t < 120; t++) {
        const rnd = seeded(t + 1)
        const d = FOSSIL_DINOS[t % FOSSIL_DINOS.length]
        const surprise = t % 3 === 0
        const L = buryLayout(sz.W, sz.H, d, surprise, rnd)
        const area = safeArea(sz.W, sz.H)
        assert.equal(L.items.length, d.bones.length + (surprise ? 1 : 0))
        const boxes = L.items.map(itemBox)
        boxes.forEach((b, i) => assert.ok(inside(b, area), `${sz.W}×${sz.H} ${d.id} 第 ${i} 樣在沙地裡、不在下緣（手腕）`))
        for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) assert.ok(!overlap(boxes[i], boxes[j]), `${d.id} 第 ${i}、${j} 樣不重疊`)
        // 每一塊骨頭轉一轉的大小不變（拼起來時用同一個比例尺）
        L.items.forEach((it) => {
          if (it.kind !== 'bone') return
          const b = boneBox(d, it.bone)
          assert.ok(Math.abs(it.w / b.w - L.scale) < 1e-6 && Math.abs(it.h / b.h - L.scale) < 1e-6, '同一個比例尺')
        })
        if (sz === TABLET) {
          const big = Math.max(...L.items.map((it) => Math.max(it.w, it.h)))
          assert.ok(big >= 140, `平板上最大的骨頭 ${Math.round(big)} px（看得清楚）`)
          L.items.forEach((it) => assert.ok(Math.max(it.w, it.h) >= 70, `平板上每一樣 ≥ 70 px（${Math.round(Math.max(it.w, it.h))}）`))
        }
        n++
      }
    console.log(`ok 2 埋的位置（${n} 局 × 5 種大小）：都在沙地裡、下緣留給手腕、不重疊、同一個比例尺；平板上每樣 ≥ 70 px`)
  }

  // ── 3 每次都挖得完、不會卡住 ──
  {
    const worst = { random: 0, corner: 0, brush: 0, idle: 0, burst: 0 }
    for (const sz of SIZES)
      for (let t = 0; t < 80; t++) {
        const rnd = seeded(1000 + t)
        const d = FOSSIL_DINOS[t % FOSSIL_DINOS.length]
        const fresh = () => digState(sz.W, sz.H, buryLayout(sz.W, sz.H, d, t % 2 === 0, seeded(t + 7)).items)
        const r = digRadius(sz.W, sz.H)
        // 三歲亂點：落點均勻分布（含邊緣、沙地外）
        let s = fresh()
        let k = 0
        while (!allOut(s) && k < 1000) {
          dig(s, rnd() * (sz.W + 40) - 20, rnd() * (sz.H + 40) - 20, r)
          k++
        }
        assert.ok(allOut(s), `亂點 ${k} 下還沒挖完`)
        worst.random = Math.max(worst.random, k)
        // 一直點同一個角落（什麼都沒有的地方）：最近的東西會自己露出來，一定挖得完
        s = fresh()
        k = 0
        while (!allOut(s) && k < 1000) {
          dig(s, 3, sz.H - 3, r)
          k++
        }
        assert.ok(allOut(s), `只點角落 ${k} 下還沒挖完`)
        worst.corner = Math.max(worst.corner, k)
        // 刷來刷去（亂畫）：每一筆沿路挖
        s = fresh()
        k = 0
        while (!allOut(s) && k < 400) {
          const x0 = rnd() * sz.W
          const y0 = rnd() * sz.H
          for (const p of strokePoints(x0, y0, x0 + (rnd() * 2 - 1) * 300, y0 + (rnd() * 2 - 1) * 300, r)) dig(s, p.x, p.y, r)
          k++
        }
        assert.ok(allOut(s), `刷 ${k} 筆還沒挖完`)
        worst.brush = Math.max(worst.brush, k)
        // 一直發呆：每次提醒都讓最近的一樣露出來，幾次就全部出來
        s = fresh()
        k = 0
        while (!allOut(s) && k < 100) {
          const i = nearestHidden(s, sz.W / 2, sz.H / 2)
          assert.ok(i != null, '還沒挖完就一定有下一樣可以提示')
          assist(s, i!)
          k++
        }
        assert.ok(allOut(s), `發呆 ${k} 次還沒挖完`)
        worst.idle = Math.max(worst.idle, k)
        // 連點（同一點一直點，像整隻手壓下去）：不會出錯、挖得完
        s = fresh()
        k = 0
        const px = rnd() * sz.W
        const py = rnd() * sz.H
        while (!allOut(s) && k < 1000) {
          dig(s, px, py, r)
          k++
        }
        assert.ok(allOut(s), `連點同一點 ${k} 下還沒挖完`)
        worst.burst = Math.max(worst.burst, k)
        // 挖完以後再挖：不出錯、不會又「挖出來」一次
        const ev = dig(s, sz.W / 2, sz.H / 2, r)
        assert.deepEqual([ev.touched, ev.revealed, ev.assisted], [[], [], null], '挖完以後再點不會再有事件')
      }
    assert.ok(worst.idle <= 3 * 7, '發呆提示每樣最多 3 次')
    console.log(`ok 3 每次都挖得完、不會卡住：亂點最多 ${worst.random} 下、只點角落 ${worst.corner} 下、亂畫 ${worst.brush} 筆、同一點連點 ${worst.burst} 下、一直發呆 ${worst.idle} 次提示；挖完再點不出錯`)
  }

  // ── 4 挖的回饋：碰到一點就叮，挖出來的只算一次；一直挖不到會自己露出來 ──
  {
    const sz = TABLET
    const d = FOSSIL_DINOS[0]
    const L = buryLayout(sz.W, sz.H, d, false, seeded(3))
    const s = digState(sz.W, sz.H, L.items)
    const r = digRadius(sz.W, sz.H)
    const it = L.items[0]
    const touched: number[] = []
    const revealed: number[] = []
    for (let k = 0; k < 40 && s.state[0] !== 2; k++) {
      const c = coreBox(it)
      const ev = dig(s, c.x + ((k * 37) % 100) / 100 * c.w, c.y + ((k * 53) % 100) / 100 * c.h, r)
      touched.push(...ev.touched)
      revealed.push(...ev.revealed)
      assert.ok(ev.ops.length >= 1, '每挖一下都有要擦掉的沙（每次觸碰都有回應）')
    }
    assert.equal(s.state[0], 2, '在骨頭上挖幾下就挖出來')
    assert.equal(touched.filter((k) => k === 0).length, 1, '叮一次')
    assert.equal(revealed.filter((k) => k === 0).length, 1, '挖出來只算一次')
    // 挖的地方離所有東西都很遠：每 ASSIST_EVERY 下，最近的一樣露出一點
    const s2 = digState(sz.W, sz.H, L.items)
    let firstAssist = -1
    for (let k = 1; k <= ASSIST_EVERY * 2 && firstAssist < 0; k++) if (dig(s2, 2, 2, 8).assisted != null) firstAssist = k
    assert.equal(firstAssist, ASSIST_EVERY, `挖 ${ASSIST_EVERY} 下都沒碰到，最近的自己露出來`)
    console.log(`ok 4 碰到一點就叮（一次）、挖出來只算一次；連續 ${ASSIST_EVERY} 下沒碰到東西，最近的一樣自己露出一點`)
  }

  // ── 5 拼起來 ──
  {
    for (const sz of SIZES.filter((z) => z.W > z.H))
      for (const d of FOSSIL_DINOS) {
        const f = assembleFrame(sz.W, sz.H, d)
        const b = dinoBox(d)
        const px = { x: f.ox + b.x * f.scale, y: f.oy + b.y * f.scale, w: b.w * f.scale, h: b.h * f.scale }
        assert.ok(px.x >= 0 && px.y >= 0, `${d.id} 拼好在沙地裡（${Math.round(px.x)}, ${Math.round(px.y)}）`)
        assert.ok(px.x + px.w <= sz.W - DONE_COL + 1, `${d.id} 拼好在「再挖一次／回首頁」左邊`)
        assert.ok(Math.abs(px.y + px.h - sz.H * 0.86) < 1, `${d.id} 腳踩在地面`)
        if (sz === TABLET) assert.ok(px.w >= 400, `${d.id} 拼好夠大（${Math.round(px.w)} px）`)
        // 每一塊骨頭拼好的位置：跟整隻恐龍的部位一致（不用孩子對位）
        d.bones.forEach((_, k) => {
          const c = assembledCenter(d, k, f)
          const bb = boneBox(d, k)
          assert.ok(Math.abs(c.x - (f.ox + (bb.x + bb.w / 2) * f.scale)) < 1e-6 && c.y >= px.y - 1 && c.y <= px.y + px.h + 1)
        })
        const cp = companionAt(sz.W, sz.H, d)
        assert.ok(cp.x > 0 && cp.x < px.x + px.w / 2 && cp.y < sz.H, `${d.id} 驚喜待在恐龍左下`)
      }
    console.log('ok 5 拼好的恐龍在沙地裡、在右邊那一欄左邊、腳踩地面；每塊骨頭自動飛到自己的位置（不是拼圖）')
  }

  // ── 6 這一局挑什麼 ──
  {
    let s: FossilState = { ...FRESH }
    const rnd = seeded(42)
    const seen = new Set<string>()
    let surprises = 0
    let prevSurprise = false
    const places: string[] = []
    const kinds = new Set<string>()
    for (let t = 0; t < 1200; t++) {
      const r = fossilRound(s, rnd)
      assert.ok(!s.recent.includes(r.dino.id), `第 ${t} 局：不跟最近 ${RECENT_DINOS} 隻一樣`)
      if (prevSurprise) assert.equal(r.surprise, null, '驚喜不連續兩次')
      prevSurprise = r.surprise != null
      if (r.surprise === 'crab') assert.equal(r.place, 'beach', '螃蟹只在海邊')
      if (r.surprise) {
        surprises++
        kinds.add(r.surprise)
      }
      places.push(r.place)
      seen.add(r.dino.id)
      s = afterFossil(s, r, t % 5 !== 0)
    }
    assert.equal(seen.size, FOSSIL_DINOS.length, '每一種都會出現')
    assert.deepEqual(places.slice(0, 8), [...PLACES, ...PLACES], '地點輪流')
    assert.ok(surprises / 1200 > 0.15 && surprises / 1200 < 0.4, `驚喜偶爾出現（${((surprises / 1200) * 100).toFixed(0)}%）`)
    assert.deepEqual([...kinds].sort(), [...SURPRISES].sort(), '三種驚喜都會出現')
    assert.ok(s.rounds > 900, '玩完的局數有記（中途離開的不算）')
    // 進度壞掉、舊格式
    assert.deepEqual(normalizeFossil(null), FRESH)
    assert.deepEqual(normalizeFossil({ recent: ['trex', 'nope', 3], place: 9, surprised: 'x', rounds: -1 }), { recent: ['trex'], place: -1, surprised: false, rounds: 0 })
    console.log(`ok 6 這一局挑什麼：${seen.size} 種恐龍都會出現、不跟最近 ${RECENT_DINOS} 隻一樣；地點輪流；驚喜 ${((surprises / 1200) * 100).toFixed(0)}%、不連續、三種都有；進度壞掉當新的`)
  }

  // ── 7 作答紀錄 ──
  {
    const r = fossilRound(FRESH, seeded(5))
    const rec = fossilRecord(r, { digs: 37, assists: 2, bones: r.dino.bones.length, surprise: 0, place: r.placeIndex, done: 1, ms: 95_432.4 })
    assert.equal(rec.station, 'logic')
    assert.equal(rec.game, FOSSIL_GAME)
    assert.equal(rec.game, 'logic-fossil')
    assert.equal(rec.skill, FOSSIL_SKILL)
    assert.equal(rec.phase, FOSSIL_PHASE)
    assert.equal(rec.phase, 'explore')
    assert.equal(rec.itemId, r.dino.id)
    assert.equal(rec.responseMs, 95432)
    assert.equal(rec.firstTryCorrect, true, '沒有答錯這回事')
    assert.equal(rec.attempts, 1)
    assert.equal(rec.hintUsed, true, '有自己露出來的（提示）')
    assert.deepEqual(rec.options, [])
    assert.deepEqual(rec.taps, [])
    assert.deepEqual(rec.metrics, { digs: 37, assists: 2, bones: r.dino.bones.length, surprise: 0, place: r.placeIndex, done: 1 })
    for (const v of Object.values(rec.metrics)) assert.ok(Number.isFinite(v), 'metrics 都是數字（家長區、雲端同步）')
    const a = { ...rec, id: 'x', ts: Date.now(), date: '2026-12-15', sessionId: 's', synced: 0 } as Attempt
    // 不接進熟練判斷：不是「自己答」、不是能算的作答、沒有概念；家長區的「會了什麼」也不列
    assert.equal(isQuiz(a), false)
    assert.equal(countable(a), false, 'lib/concept.ts 不算')
    assert.equal(conceptOf(a), null, '沒有概念')
    assert.deepEqual(logicSummary([a]), [], '家長區「會了什麼」不列（沒有對錯）')
    assert.equal(LOGIC_GAME_NAME[FOSSIL_GAME], '挖恐龍化石')
    assert.equal(logicSkillLabel(FOSSIL_SKILL, 'logic'), '挖恐龍化石（自己玩）')
    // 家長區的階段名稱（screens/parent/data.ts 會連到雲端同步，這裡讀原始碼）
    assert.match(readFileSync('src/screens/parent/data.ts', 'utf8'), /PHASE_NAME[^\n]*explore: '自己玩'/)
    const left = fossilRecord(r, { digs: 3, assists: 0, bones: 5, surprise: 0, place: 0, done: 0, ms: -5 })
    assert.equal(left.metrics.done, 0, '中途離開記 done 0')
    assert.equal(left.responseMs, 0)
    assert.equal(left.hintUsed, false)
    console.log('ok 7 作答紀錄：logic-fossil、fossil:dig、phase explore、沒有對錯；不算熟練（concept.ts、家長區會了什麼都不算）；中途離開記 done 0')
  }

  // ── 8 遊戲角選單 ──
  {
    assert.ok((CORNER_GAMES as readonly string[]).includes('fossil'), '遊戲角選單有挖化石')
    assert.equal(PICK_GROUPS.filter((g) => g.games.includes('fossil')).length, 0, '不放進 16 張的舊分類排法（只在遊戲角選單）')
    for (let n = 1; n <= 6; n++) {
      const g = cornerLayout(n)
      assert.ok(g.cols * g.rows >= n && g.cols * (g.rows - 1) < n, `${n} 張：${g.cols}×${g.rows} 放得下、沒有多一排`)
      assert.ok(g.pcols * g.prows >= n && g.pcols * (g.prows - 1) < n)
      // 不留空格：只有最後一排可能少，而且置中（flex-wrap、justify-content center）
      assert.ok(n - g.cols * (g.rows - 1) >= 1)
    }
    assert.deepEqual(cornerLayout(3), { cols: 3, rows: 1, pcols: 1, prows: 3 }, '三張平板排一排（T-179）')
    assert.deepEqual(cornerLayout(4), { cols: 2, rows: 2, pcols: 2, prows: 2 }, '四張 2×2，剛好沒有空格')
    console.log(`ok 8 遊戲角選單有挖化石（現在 ${CORNER_GAMES.length} 張，排 ${cornerLayout(CORNER_GAMES.length).cols} 欄）；3 張一排、4 張 2×2，不留空格`)
  }

  // ── 9 台詞 ──
  {
    const words = (s: string) => s.replace(/\|/g, ' ').trim().split(/\s+/).filter(Boolean).length
    for (const k of [...FOSSIL_LINE_KEYS, 'd.next.home']) assert.ok(hasLine(k), `台詞：${k}`)
    assert.equal(new Set(FOSSIL_LINE_KEYS).size, FOSSIL_LINE_KEYS.length)
    for (const d of FOSSIL_DINOS) assert.ok(FOSSIL_LINE_KEYS.includes(nameKey(d.id)), `${d.id} 有名字`)
    const NUMBER = /\b(one|two|three|four|five|six|seven|eight|nine|ten|first|second|third)\b|\d/i
    for (const k of FOSSIL_LINE_KEYS) {
      const t = line(k).text
      assert.ok(words(t) <= 6, `一句 ≤ 6 個字：${k}「${t}」`)
      assert.ok(!/[一-鿿]/.test(t), `不念中文：${k}`)
      assert.ok(!NUMBER.test(t), `不數數：${k}「${t}」`)
      // 念字母的台詞長這樣：Big | A!、Where is | B?（加重的單一個字母）；冠詞 A bone、I'm 不算
      assert.ok(!/\bletter/i.test(t) && !/\|\s*[A-Za-z]\s*[!?.]/.test(t) && !/\b(big|little)\s+\|?\s*[A-Za-z]\b/i.test(t), `不念字母：${k}「${t}」`)
      assert.ok(!/sing|song|♪/i.test(t), `不唱歌：${k}`)
      assert.equal(line(k).speaker, 'dodo')
    }
    assert.ok(FOSSIL_LINE_KEYS.filter((k) => k.startsWith('fs.intro.')).every((k) => /buddy/.test(line(k).text)), '叫孩子 buddy')
    console.log(`ok 9 台詞 ${FOSSIL_LINE_KEYS.length} 句：都有、英文、≤ 6 個字、叫 buddy、不數數、不念字母、不唱歌`)
  }

  // ── 10 音檔（新台詞的音檔由 PM 合併後 npm run audio 產生：這裡只報告缺幾個，缺檔由 verify 的「音檔」那一項擋） ──
  {
    if (existsSync('public/audio')) {
      const miss = FOSSIL_LINE_KEYS.flatMap((k) => segments(line(k)).map((s) => clipName(line(k), s))).filter((n) => !existsSync(`public/audio/${n}.mp3`))
      console.log(`ok 10 音檔：${FOSSIL_LINE_KEYS.length} 句台詞缺 ${miss.length} 個片段${miss.length ? '（npm run audio 產生）' : ''}`)
    } else console.log('ok 10 （跳過）沒有 public/audio，不檢查音檔')
  }

  console.log('ALL PASS')
}

main()
