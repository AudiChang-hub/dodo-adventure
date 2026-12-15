// 恐龍推倒塔（T-185，src/games/blocks/topple-plan.ts）的單元測試。
// 執行：npx tsx scripts/test-topple.ts（npm run verify 的「單元：恐龍推倒塔」）
// 驗收：6 隻恐龍各一種推法、輪廓都在；輪流不連續同一隻、第一次一定是一般推法、驚喜約 1/6 而且不連兩輪；
// 倒法固定（同一座塔每次一樣）、全部落在底板範圍、1.5 秒內倒完淡出、塔越高飛越遠、減少動態只淡出；
// 平板橫向恐龍不擋底板、不擋「再蓋一個／回首頁」、點得到（≥ 2 公分），手機直式不跑版；
// 紀錄：logic-topple、phase explore、不進熟練判斷（concept、logicSummary、recordSkill 都不算）；台詞全部英文、≤ 6 個字、叫 buddy、不數數。
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { SPECIES } from '../src/games/draw/pictures-dino'
import { FREE_COLS, FREE_ROWS, dropFree } from '../src/games/blocks/plan'
import { freeGeo, TOUCH } from '../src/games/blocks/geometry'
import type { Brick } from '../src/games/blocks/bricks'
import {
  BIG_ROWS,
  CHOICES_W,
  FADE_S,
  FALL_MAX_S,
  MOVES,
  RECENT_DINOS,
  STILL_FADE_S,
  STYLE_LINE,
  SURPRISE_RATE,
  TOPPLE_DINOS,
  TOPPLE_GAME,
  TOPPLE_LINE_KEYS,
  TOPPLE_SKILL,
  babyOnBack,
  dinoBox,
  endLine,
  fallPlan,
  fallTotal,
  nextMemo,
  normalizeMemo,
  pickRound,
  rowsOf,
  seeded,
  toppleAttempt,
  type Surprise,
} from '../src/games/blocks/topple-plan'
import { countable } from '../src/lib/concept'
import { LOGIC_GAME_NAME, logicSkillLabel, logicSummary } from '../src/games/logic/report'
import { CORNER_GAMES } from '../src/games/logic/pick-grid'
import '../src/content/lines'
import { hasLine, line, segments } from '../src/content/lines'
import { clipName } from '../src/lib/clip'

let n = 0
const ok = (msg: string) => console.log(`ok ${++n} ${msg}`)

/** 隨機蓋一座塔（照自由蓋的掉落規則） */
function tower(r: () => number, count: number, narrow = false): Brick[] {
  const out: Brick[] = []
  for (let i = 0; i < count * 3 && out.length < count; i++) {
    const w = 1 + Math.floor(r() * 4)
    const x = narrow ? 4 + Math.floor(r() * 2) : Math.floor(r() * (FREE_COLS - w + 1))
    const nb = dropFree(out, { x: 0, z: 0, y: 0, w, d: 1, color: 'R', shape: 'brick' }, x)
    if (nb) out.push(nb)
  }
  return out
}

// ── 恐龍 ──
{
  assert.ok(TOPPLE_DINOS.length >= 4 && TOPPLE_DINOS.length <= 6, '4～6 隻')
  assert.equal(new Set(TOPPLE_DINOS.map((d) => d.id)).size, TOPPLE_DINOS.length)
  assert.equal(new Set(TOPPLE_DINOS.map((d) => d.style)).size, TOPPLE_DINOS.length, '每隻推法不一樣')
  for (const d of TOPPLE_DINOS) {
    assert.ok(SPECIES.some((s) => s.id === d.id), `著色本有這隻的輪廓：${d.id}`)
    assert.ok(MOVES[d.style], `有動作：${d.style}`)
    for (const c of [d.body, d.belly, d.accent]) assert.match(c, /^#[0-9A-F]{6}$/i)
    const m = MOVES[d.style]
    const lens = [m.hit.x, m.hit.y, m.hit.rotate, m.hit.scaleX, m.hit.scaleY].map((a) => a.length)
    assert.ok(lens.every((l) => l === lens[0] && l >= 2), `${d.style}：每個屬性的關鍵影格一樣多`)
    assert.ok(m.hitS > 0 && m.hitS <= 1.2 && m.impact > 0 && m.impact < 1, `${d.style}：推的動作 ≤ 1.2 秒`)
    // 推完回到原位（不會停在奇怪的姿勢）
    assert.equal(m.hit.x.at(-1), 0)
    assert.equal(m.hit.rotate.at(-1), 0)
    assert.equal(m.hit.scaleX.at(-1), 1)
  }
  ok(`${TOPPLE_DINOS.length} 隻恐龍、${TOPPLE_DINOS.length} 種推法，輪廓沿用著色本、動作推完回原位`)
}

// ── 輪流、驚喜 ──
{
  const r = seeded(7)
  let memo = normalizeMemo(null)
  assert.deepEqual(memo, { recent: [], lastSurprise: false, rounds: 0 })
  const first = pickRound(memo, () => 0)
  assert.equal(first.surprise, 'none', '第一次一定是一般推法')
  const seen = new Map<string, number>()
  const kinds = new Map<Surprise, number>()
  let surprises = 0
  let prevSurprise = false
  const hist: string[] = []
  const N = 6000
  for (let i = 0; i < N; i++) {
    const p = pickRound(memo, r)
    assert.ok(!hist.slice(-RECENT_DINOS).includes(p.dino), `第 ${i} 輪：最近 ${RECENT_DINOS} 隻不再來`)
    if (p.surprise !== 'none') {
      assert.ok(!prevSurprise, '驚喜不連兩輪')
      surprises++
    }
    kinds.set(p.surprise, (kinds.get(p.surprise) ?? 0) + 1)
    prevSurprise = p.surprise !== 'none'
    seen.set(p.dino, (seen.get(p.dino) ?? 0) + 1)
    hist.push(p.dino)
    memo = nextMemo(memo, p)
    assert.ok(memo.recent.length <= RECENT_DINOS)
  }
  const rate = surprises / N
  assert.ok(rate > SURPRISE_RATE * 0.6 && rate < SURPRISE_RATE * 1.1, `驚喜大約 1/6（不連兩輪會少一點）：${rate.toFixed(3)}`)
  assert.ok((kinds.get('baby') ?? 0) > N * 0.04 && (kinds.get('hiccup') ?? 0) > N * 0.04, '兩種驚喜都會出現')
  for (const d of TOPPLE_DINOS) assert.ok((seen.get(d.id) ?? 0) > N / TOPPLE_DINOS.length / 2, `每隻都會來：${d.id}`)
  // 存的東西壞掉、有不認得的恐龍：當作沒玩過
  assert.deepEqual(normalizeMemo({ recent: ['trex', 'nope', 3], lastSurprise: 'x', rounds: -2 }), { recent: ['trex'], lastSurprise: false, rounds: 0 })
  assert.deepEqual(normalizeMemo('garbage'), { recent: [], lastSurprise: false, rounds: 0 })
  ok(`輪流：最近 ${RECENT_DINOS} 隻不重複、6 隻都會來；驚喜 ${(rate * 100).toFixed(1)}%（約 1/6）、不連兩輪、第一次沒有；壞掉的紀錄不會當掉`)
}

// ── 倒法 ──
{
  const g = freeGeo(1200, 558, FREE_COLS, FREE_ROWS, 10, 9)!
  const bounds = { min: (g.board.x - g.ox) / g.u, max: (g.board.x + g.board.w - g.ox) / g.u }
  assert.ok(bounds.min <= 0 && bounds.max >= FREE_COLS, '底板整個都可以落')
  const r = seeded(11)
  let towers = 0
  for (let t = 0; t < 300; t++) {
    const bs = tower(r, 1 + Math.floor(r() * 40), t % 3 === 0)
    if (!bs.length) continue
    towers++
    for (const d of TOPPLE_DINOS) {
      const plan = fallPlan(bs, d.style, bounds)
      assert.equal(plan.length, bs.length)
      assert.deepEqual(fallPlan(bs, d.style, bounds), plan, '同一座塔每次倒得一樣')
      plan.forEach((f, i) => {
        const b = bs[i]
        for (const v of [f.dx, f.dz, f.rot, f.lift, f.delay, f.dur]) assert.ok(Number.isFinite(v), '數字都正常')
        assert.ok(b.x + f.dx >= bounds.min - 1e-9 && b.x + f.dx + b.w <= bounds.max + 1e-9, `${d.style}：落在底板範圍`)
        const z = b.z + f.dz
        assert.ok(z >= 0 && z <= 0.6 + 1e-9, `${d.style}：落在地上`)
        assert.ok(f.delay >= 0 && f.dur > 0.3 && f.delay + f.dur <= FALL_MAX_S - FADE_S + 1e-9, `${d.style}：${FALL_MAX_S - FADE_S} 秒內落地`)
        assert.ok(f.lift >= 0)
      })
      const total = fallTotal(plan)
      assert.ok(total <= FALL_MAX_S + 1e-9 && total > FADE_S, `${d.style}：1.5 秒內倒完、淡出（${total.toFixed(2)}）`)
      // 往塔左邊倒（坐下的往兩邊）：倒完的中心不會在塔的右邊太遠（恐龍站在右邊）
      if (d.style !== 'sit') {
        const right = Math.max(...bs.map((b) => b.x + b.w))
        plan.forEach((f, i) => assert.ok(bs[i].x + f.dx + bs[i].w <= right + 1e-9, `${d.style}：往恐龍的另一邊倒`))
      }
    }
    // 減少動態：不動，只淡出
    const still = fallPlan(bs, 'roar', bounds, true)
    assert.ok(still.every((f) => f.dx === 0 && f.dz === 0 && f.rot === 0 && f.lift === 0))
    assert.equal(fallTotal(still, true), STILL_FADE_S)
  }
  // 塔越高，飛得越遠（同樣站在中間的細高塔 vs 矮塔）
  const col = (h: number) => Array.from({ length: h }, (_, z) => ({ x: 6, z, y: 0, w: 1, d: 1, color: 'R' as const, shape: 'brick' as const }))
  const reach = (h: number) => {
    const p = fallPlan(col(h), 'sneeze', bounds)
    return Math.max(...p.map((f) => -f.dx))
  }
  assert.ok(reach(8) > reach(2) + 2, `高的塔飛得遠：${reach(2).toFixed(1)} → ${reach(8).toFixed(1)} 格`)
  // 坐下：往兩邊噴
  const wide = tower(seeded(3), 20)
  const sit = fallPlan(wide, 'sit', bounds)
  assert.ok(sit.some((f) => f.dx < 0) && sit.some((f) => f.dx > 0), '一屁股坐下：往兩邊倒')
  assert.equal(rowsOf([]), 0)
  assert.equal(rowsOf(col(BIG_ROWS)), BIG_ROWS)
  assert.equal(endLine(BIG_ROWS, () => 0.9), 'bk.tp.big', '高的塔說 big crash')
  assert.ok(['bk.tp.oops', 'bk.tp.fun'].includes(endLine(2, () => 0.1)) && endLine(2, () => 0.1) !== endLine(2, () => 0.9), '矮的塔兩句輪流')
  ok(`${towers} 座隨機的塔 × 6 種推法：倒法固定、落在底板、${FALL_MAX_S} 秒內倒完淡出、往恐龍的另一邊倒（坐下往兩邊）；越高飛越遠；減少動態只淡出`)
}

// ── 版面：恐龍站哪裡 ──
{
  for (const [W, H, tablet] of [
    [1200, 558, true],
    [1100, 560, true],
    [1280, 640, true],
    [390, 616, false],
    [800, 470, true],
  ] as const) {
    const g = freeGeo(W, H, FREE_COLS, FREE_ROWS, 10, 9)!
    const { dino, baby } = dinoBox(g)
    for (const b of [dino, baby]) {
      assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= W + 0.5 && b.y + b.h <= H + 0.5, `${W}×${H}：恐龍在作答區裡`)
      assert.ok(b.w >= TOUCH && b.h >= TOUCH * 0.6, `${W}×${H}：恐龍點得到`)
    }
    // 腳踩地面
    assert.ok(Math.abs(dino.y + dino.h - (g.portrait ? dino.y + dino.h : g.gy)) < 0.5)
    assert.ok(Math.abs(baby.y + baby.h - (dino.y + dino.h)) < 0.5, '寶寶跟媽媽踩在同一個地面')
    if (!g.portrait) {
      assert.ok(dino.x >= g.board.x + g.board.w, `${W}×${H}：恐龍不擋底板（塔）`)
      assert.ok(dino.x + dino.w <= W - CHOICES_W, `${W}×${H}：恐龍不擋「再蓋一個／回首頁」`)
      if (tablet && W >= 1100) assert.ok(dino.h >= 200, `${W}×${H}：恐龍夠大（${dino.h.toFixed(0)} px 高）`)
    } else {
      assert.ok(dino.y >= g.board.y + g.board.h - 0.5, '手機直式：恐龍在底板下面')
    }
    const back = babyOnBack(dino)
    assert.ok(back.x >= dino.x && back.x + back.w <= dino.x + dino.w && back.y >= dino.y - 0.5, '寶寶坐在媽媽背上（在媽媽的框裡）')
  }
  ok('恐龍：平板橫向站在底板右邊、不擋塔、不擋「再蓋一個／回首頁」、≥ 2 公分；手機直式在底板下面；寶寶同一個地面、坐得上媽媽的背')
}

// ── 作答紀錄 ──
{
  const a = toppleAttempt({ dino: 'trex', surprise: 'baby', bricks: 12, rows: 6, buildMs: 61234.4, toppleMs: 5400.6, taps: 2 })
  assert.equal(a.station, 'logic')
  assert.equal(a.game, TOPPLE_GAME)
  assert.equal(a.game, 'logic-topple')
  assert.equal(a.skill, TOPPLE_SKILL)
  assert.equal(a.phase, 'explore', '沒有對錯的值')
  assert.equal(a.itemId, 'trex')
  assert.equal(a.answer, 'roar')
  assert.equal(a.responseMs, 66635)
  assert.deepEqual(a.metrics, { bricks: 12, rows: 6, buildMs: 61234, toppleMs: 5401, surprise: 1, dinoTaps: 2 })
  assert.equal(toppleAttempt({ dino: 'long', surprise: 'hiccup', bricks: 1, rows: 1, buildMs: -5, toppleMs: 0, taps: 1 }).metrics?.surprise, 2)
  assert.equal(toppleAttempt({ dino: 'long', surprise: 'none', bricks: 1, rows: 1, buildMs: -5, toppleMs: 0, taps: 1 }).responseMs, 0, '時間不會是負的')
  // 不進熟練判斷：concept 只算 quiz；家長區總覽的「會了」只看 quiz；recordSkill 只在 quiz 呼叫（lib/record.ts）
  assert.equal(countable({ ...a, heard: undefined }), false, 'concept.ts 不算')
  const rows = Array.from({ length: 12 }, (_, i) => ({ ...a, date: `2026-12-${10 + (i % 5)}`, ts: i }))
  assert.equal(logicSummary(rows).length, 0, '家長區不列成「會了／還在學」')
  assert.equal(LOGIC_GAME_NAME['logic-topple'], '恐龍推倒塔')
  assert.ok(logicSkillLabel(TOPPLE_SKILL, 'logic'))
  // 家長區的「自己玩」：PHASE_NAME 是 Record<Phase, string>，少了 explore 型別檢查就不會過
  // 推倒塔是積木的一部分，不另外佔遊戲角的卡片
  assert.ok(!(CORNER_GAMES as readonly string[]).includes('topple'), '遊戲角選單沒有多一張')
  ok('紀錄：logic-topple、phase explore、一輪一筆（哪隻、怎麼推、驚喜、塔多大、玩多久）；不進熟練判斷；家長區有名字；選單不多一張')
}

// ── 台詞 ──
{
  const words = (s: string) => s.split(/\s+/).filter(Boolean).length
  for (const k of [...TOPPLE_LINE_KEYS, ...Object.values(STYLE_LINE)]) {
    assert.ok(hasLine(k), `台詞：${k}`)
    const t = line(k).text
    assert.ok(words(t.replace(/\|/g, ' ')) <= 6, `一句 ≤ 6 個字：${k}`)
    assert.ok(!/[一-鿿]/.test(t), `不念中文：${k}`)
    assert.ok(!/\b(one|two|three|four|five|six|seven|eight|nine|ten|count)\b/i.test(t), `不數數：${k}`)
    assert.ok(!/\b(sing|song|la la)\b/i.test(t), `不唱歌：${k}`)
  }
  assert.ok(line('bk.tp.hi').text.includes('buddy'), '叫孩子 buddy')
  ok(`台詞 ${TOPPLE_LINE_KEYS.length} 句：全部英文、≤ 6 個字、叫 buddy、不數數、不唱歌`)
  if (existsSync('public/audio')) {
    const miss = TOPPLE_LINE_KEYS.flatMap((k) => segments(line(k)).map((s) => clipName(line(k), s))).filter((f) => !existsSync(`public/audio/${f}.mp3`))
    assert.deepEqual(miss, [], `缺音檔：${miss.length} 個（python scripts/gen_audio.py --only bk.tp.）`)
    ok(`${TOPPLE_LINE_KEYS.length} 句台詞都有音檔`)
  } else ok('（跳過）沒有 public/audio，不檢查音檔')
}

console.log('ALL PASS')
