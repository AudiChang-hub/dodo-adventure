// 推倒塔：你一下、我一下（T-196，src/games/blocks/together.ts、geometry.ts 的 freeGeo two、topple-plan.ts 的 toppleAttempt two）的單元測試。
// 執行：npx tsx scripts/test-together.ts（npm run verify 的「單元：推倒塔你一下我一下」）
// 驗收（T-193 設計稿第四節 T-193C）：一個人／兩個人兩張大圖、上次選的預設亮；輪到的那一邊亮、從托盤放一塊才換人，
// 點錯邊不算錯、不擋、不換人；兩隻手顏色不同、在底板兩邊、≥ 2 公分、不壓到底板和工具欄；
// 不出數字、不數層數；台詞只有 Your turn!、Ready... go! 這類短句；紀錄標明兩個人、多久；
// 一個人玩照舊：版面、紀錄跟 T-185 一模一樣，遊戲角選單不多一張。
// 畫面上的部分（真的輪流、示範、恐龍、紀錄寫進資料庫、平板不遮擋、手機直式）在 scripts/check-together.mjs。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import '../src/content/lines'
import { hasLine, line, plainText } from '../src/content/lines'
import { FIRST_SIDE, HANDS, TOGETHER_KEY, TWO_LINE_KEYS, afterDrop, normalizeWho, otherSide, tapHand, turnLine, type Side } from '../src/games/blocks/together'
import { TOUCH, freeGeo } from '../src/games/blocks/geometry'
import { FREE_COLS, FREE_ROWS } from '../src/games/blocks/plan'
import { FREE_COLORS } from '../src/games/blocks/bricks'
import { TOPPLE_GAME, TOPPLE_SKILL, TOPPLE_TWO_SKILL, toppleAttempt } from '../src/games/blocks/topple-plan'
import { BLOCKS_COPLAY } from '../src/games/blocks/coplay'
import { countable } from '../src/lib/concept'
import { logicSkillLabel, logicSummary } from '../src/games/logic/report'
import { CORNER_GAMES } from '../src/games/logic/pick-grid'

let n = 0
const ok = (msg: string) => console.log(`ok ${++n} ${msg}`)

// ── 選一個人還是兩個人 ──
{
  assert.equal(normalizeWho('two'), 'two')
  for (const v of ['one', null, undefined, 2, 'TWO', {}, '']) assert.equal(normalizeWho(v), 'one', `沒選過、壞資料：${String(v)}`)
  assert.equal(TOGETHER_KEY, 'blocks.together')
  const src = readFileSync('src/games/blocks/Blocks.tsx', 'utf8')
  assert.match(src, /id: 'free' as const, who: 'one'/, '一個人自由蓋的那張')
  assert.match(src, /id: 'together' as const, who: 'two'/, '兩個人輪流蓋的那張')
  assert.match(src, /c\.who && c\.who === last \? ' is-last'/, '上次選的那張亮')
  assert.match(src, /setKV\(TOGETHER_KEY, c\.who\)/, '選了就記起來')
  // 選玩法那一頁的卡片只有圖（aria-label 給讀螢幕的，不畫在畫面上）
  assert.ok(!/<span|<p\b|label}<\//.test(src.slice(src.indexOf('function BlocksPick'))), '卡片上沒有字')
  ok('一個人／兩個人兩張大圖：沒選過、壞資料都當一個人；上次選的那張亮、選了就記起來')
}

// ── 輪流 ──
{
  assert.equal(FIRST_SIDE, 'kid', '孩子先')
  assert.equal(otherSide('kid'), 'big')
  assert.equal(otherSide('big'), 'kid')
  // 從托盤放一塊才換人；拖走底板上的、放不上去都不換
  assert.equal(afterDrop('kid', true, true), 'big')
  assert.equal(afterDrop('big', true, true), 'kid')
  assert.equal(afterDrop('kid', true, false), 'kid', '把放好的積木挪一挪不換人')
  assert.equal(afterDrop('kid', false, true), 'kid', '放不上去（滿了、沒放在底板上）不換人')
  assert.equal(afterDrop('big', false, false), 'big')
  // 模擬一輪：孩子放、大人放、孩子挪、孩子放、放歪了、大人放
  let s: Side = FIRST_SIDE
  const seen: Side[] = []
  for (const [placed, fresh] of [
    [true, true],
    [true, true],
    [true, false],
    [true, true],
    [false, true],
    [true, true],
  ] as const) {
    s = afterDrop(s, placed, fresh)
    seen.push(s)
  }
  assert.deepEqual(seen, ['big', 'kid', 'kid', 'big', 'big', 'kid'])
  // 點錯邊：不算錯、不擋、不換人（點手不會改輪到誰：tapHand 只回答要怎麼回應）
  assert.equal(tapHand('kid', 'kid'), 'mine')
  assert.equal(tapHand('kid', 'big'), 'wait')
  assert.equal(tapHand('big', 'kid'), 'wait')
  const free = readFileSync('src/games/blocks/Free.tsx', 'utf8')
  const tapFn = free.slice(free.indexOf('const tapTurn'), free.indexOf('const tapTurn') + 700)
  assert.ok(!/setTurn|turnRef\.current =|notYet|logAttempt/.test(tapFn), '點手不換人、不算錯、不記錯')
  assert.match(tapFn, /sfx\.gentle\(\)/, '點錯邊輕輕一聲')
  assert.match(free, /passTurn\(ok, d\.from == null\)/, '拖托盤的積木放上去才換人')
  assert.match(free, /passTurn\(drop\(pieceOf\(lifted\), p\), true\)/, '點托盤再點底板放上去也換人')
  ok('孩子先；從托盤放一塊才換人（挪、放不上去不換）；點錯邊輕輕一聲、不算錯、不擋、不換人')
}

// ── 兩隻手 ──
{
  assert.notEqual(HANDS.kid.fill, HANDS.big.fill, '顏色不同')
  assert.notEqual(HANDS.kid.ring, HANDS.big.ring)
  assert.ok(HANDS.big.scale > HANDS.kid.scale, '大人的手大一點')
  ok('兩隻手顏色不同（孩子橘色、大人藍色），大人的手大一點')
}

// ── 版面：手在底板兩邊、≥ 2 公分、不壓到東西；一個人玩版面不變 ──
{
  type C = { x: number; y: number; w: number; h: number }
  const apart = (a: C, b: C) => Math.abs(a.x - b.x) >= (a.w + b.w) / 2 - 0.5 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2 - 0.5
  for (const [W, H] of [
    [1200, 558],
    [1200, 640],
    [1280, 640],
    [1024, 600],
    [390, 616],
    [360, 560],
  ]) {
    const one = freeGeo(W, H, FREE_COLS, FREE_ROWS, FREE_COLORS.length, 9)!
    const two = freeGeo(W, H, FREE_COLS, FREE_ROWS, FREE_COLORS.length, 9, true)!
    assert.equal(one.turn, undefined, '一個人玩沒有手')
    assert.deepEqual(freeGeo(W, H, FREE_COLS, FREE_ROWS, FREE_COLORS.length, 9, false), one, '一個人玩的版面跟以前一樣')
    const t = two.turn!
    assert.ok(t, '兩個人玩有兩隻手')
    const tablet = W > H
    const others: C[] = [...two.colors, ...two.shapes, two.check, two.clear]
    // 底板（整塊作答的地方，積木會疊到的範圍）
    const plate: C = { x: two.ox + (FREE_COLS * two.u) / 2, y: two.gy - (FREE_ROWS * two.u) / 2, w: FREE_COLS * two.u, h: (FREE_ROWS + 0.6) * two.u }
    for (const [k, c] of Object.entries(t)) {
      assert.ok(c.x - c.w / 2 >= -1 && c.x + c.w / 2 <= W + 1 && c.y - c.h / 2 >= -1 && c.y + c.h / 2 <= H + 1, `${k} 的手超出作答區（${W}×${H}）`)
      for (const o of others) assert.ok(apart(c, o), `${k} 的手壓到按鍵或托盤（${W}×${H}）`)
      if (tablet) {
        assert.ok(c.w >= TOUCH - 0.01 && c.h >= TOUCH - 0.01, `${k} 的手 ≥ 2 公分`)
        assert.ok(apart(c, plate), `${k} 的手壓到底板（${W}×${H}）`)
      }
    }
    assert.ok(apart(t.kid, t.big), '兩隻手不疊')
    if (tablet) {
      assert.ok(t.kid.x < plate.x - plate.w / 2 && t.big.x > plate.x + plate.w / 2, '平板：一隻在底板左邊、一隻在右邊')
      // 目標裝置（1200 寬以上）底板一格 ≥ 40 px，跟一個人玩的要求一樣（test-blocks）；更窄的平板只要求放得下、不重疊
      if (W >= 1200) assert.ok(two.u >= 40, `底板一格 ≥ 40 px（${two.u.toFixed(1)}）`)
      for (const c of two.colors) assert.ok(c.w >= TOUCH - 0.01, '顏色格子照樣 ≥ 2 公分')
      for (const c of others) assert.ok(c.x - c.w / 2 >= -1 && c.x + c.w / 2 <= W + 1)
    }
  }
  ok('平板橫向（1024～1280 寬）：小手在底板左邊、大手在右邊，≥ 2 公分、不壓到底板和工具欄，1200 寬以上底板一格 ≥ 40 px；手機直式也放得下；一個人玩版面完全不變')
}

// ── 紀錄：標明兩個人、玩多久；一個人玩照舊 ──
{
  const base = { dino: 'trex', surprise: 'none' as const, bricks: 8, rows: 4, buildMs: 61234, toppleMs: 5401, taps: 1 }
  const one = toppleAttempt(base)
  assert.equal(one.skill, TOPPLE_SKILL, '一個人玩的 skill 不變')
  assert.deepEqual(one.metrics, { bricks: 8, rows: 4, buildMs: 61234, toppleMs: 5401, surprise: 0, dinoTaps: 1 }, '一個人玩的紀錄跟以前一樣')
  const two = toppleAttempt({ ...base, two: { turns: 7 } })
  assert.equal(two.game, TOPPLE_GAME)
  assert.equal(two.skill, TOPPLE_TWO_SKILL, '標明是兩個人')
  assert.equal(two.phase, 'explore')
  assert.equal(two.metrics?.players, 2)
  assert.equal(two.metrics?.turns, 7)
  assert.equal(two.responseMs, 66635, '玩多久')
  assert.equal(toppleAttempt({ ...base, two: { turns: -2 } }).metrics?.turns, 0)
  assert.equal(countable({ ...two, heard: undefined }), false, 'concept.ts 不算')
  const rows = Array.from({ length: 10 }, (_, i) => ({ ...two, date: `2026-12-${10 + (i % 5)}`, ts: i }))
  assert.equal(logicSummary(rows).length, 0, '不進熟練判斷')
  assert.ok(logicSkillLabel(TOPPLE_TWO_SKILL, 'logic')?.includes('你一下'), '家長區看得出是兩個人玩')
  assert.ok(!(CORNER_GAMES as readonly string[]).includes('together'), '遊戲角選單不多一張')
  ok('紀錄：兩個人玩是 topple:two、players 2、換了幾次、多久，explore 不進熟練；一個人玩的紀錄一模一樣；遊戲角選單不多一張')
}

// ── 台詞、陪玩小字：英文短句、不數數、不出字母和數字 ──
{
  const words = (s: string) => s.split(/\s+/).filter(Boolean).length
  for (const k of TWO_LINE_KEYS) {
    assert.ok(hasLine(k), `台詞：${k}`)
    const t = plainText(line(k))
    assert.ok(words(t) <= 6, `一句 ≤ 6 個字：${k}「${t}」`)
    assert.ok(!/[一-鿿]/.test(line(k).text), `不念中文：${k}`)
    assert.ok(!/\d|\b(one|two|three|four|five|six|seven|eight|nine|ten|count|first|second)\b/i.test(t), `不數數：${k}`)
    assert.ok(!/\b[A-Z]\b(?!')/.test(t.replace(/\bI\b/g, '')), `不出字母：${k}`)
  }
  assert.equal(turnLine('kid'), 'bk.two.kid')
  assert.equal(turnLine('big'), 'bk.two.big')
  assert.match(plainText(line('bk.two.kid')), /your turn/i)
  assert.match(plainText(line('bk.two.go')), /ready.*go/i)
  assert.ok(plainText(line('bk.two.kid')).includes('buddy'), '叫孩子 buddy')
  for (const h of [BLOCKS_COPLAY.two, BLOCKS_COPLAY.twoTopple]) assert.ok(h.length > 10 && !/\d/.test(h), '陪玩小字不寫數字')
  // 推倒的時候：兩個人玩說 Tap me together!、Ready... go!（不數層數）
  const top = readFileSync('src/games/blocks/Topple.tsx', 'utf8')
  assert.match(top, /const hiLine = two \? 'bk\.two\.tap' : 'bk\.tp\.hi'/)
  assert.match(top, /say\(two \? 'bk\.two\.go' : STYLE_LINE\[d\.style\]\)/)
  ok(`台詞 ${TWO_LINE_KEYS.length} 句：Your turn, buddy!、Grown-up's turn!、Tap me together!、Ready... go!，≤ 6 個字、不數數、不出字母；陪玩小字不寫數字`)
}

console.log('ALL PASS')
