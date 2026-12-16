// 護眼休息「恐龍動一動」（T-195，src/ui/eyebreak-plan.ts、src/content/lines-eyebreak.ts）的單元測試。
// 執行：npx tsx scripts/test-eyebreak-move.ts（npm run verify 的「單元：恐龍動一動」）
// 驗收（T-193 設計稿第四節 T-193B）：至少 4 種動作輪流、連續兩次不一樣；全部是安靜的動作，不跺腳、不跳
// （家長 2026-12-16：住高樓層，跺腳、跳、蹦會吵到樓下；設計稿的跺腳換掉）；
// 先給 ≥ 2 秒看動作的大圖再變暗；休息長度照舊 20 秒、間隔照家長區的設定（0 是關閉）；陪玩小字有「跟他一起做 3 次」；
// 每次休息記一筆 explore（哪個動作、多久），不進熟練判斷；台詞全部英文、≤ 6 個字、叫 buddy、不念中文。
// 畫面上的部分（真的出現、變暗、減少動態不動、記到資料庫、平板不遮擋）在 scripts/check-together.mjs。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import '../src/content/lines'
import { hasLine, line, plainText } from '../src/content/lines'
import { DINO_MOVES, MOVE_LINE_KEYS } from '../src/content/lines-eyebreak'
import { DIM_OPACITY, LAST_KEY, MOVE_GAME, MOVE_SKILL, SECONDS, TIMES, TURN_KEY, breakDueAt, moveAttempt, moveHint, nextMove, pickMove } from '../src/ui/eyebreak-plan'
import { DEFAULTS } from '../src/lib/settings'
import { countable } from '../src/lib/concept'
import { LOGIC_GAME_NAME, logicSkillLabel, logicSummary } from '../src/games/logic/report'

let n = 0
const ok = (msg: string) => console.log(`ok ${++n} ${msg}`)

// ── 動作 ──
{
  const ids = DINO_MOVES.map((m) => m.id)
  assert.ok(ids.length >= 4, '至少 4 種動作')
  for (const id of ['stretch', 'roar', 'walk'] as const) assert.ok(ids.includes(id), `有 ${id}`)
  assert.equal(new Set(ids).size, ids.length, '不重複')
  ok(`${ids.length} 種動作：${ids.join('、')}`)
}

// ── 安靜的動作：不跺腳、不跳、不蹦（住高樓層，會吵到樓下） ──
{
  const NOISY_EN = /\b(stomps?|stomping|jumps?|jumping|hops?|hopping|bounces?|bouncing|leaps?|leaping|skips?|skipping|stamps?|stamping)\b/i
  const NOISY_ZH = /跺|跳|蹦|踩|踏/
  for (const m of DINO_MOVES) {
    assert.ok(!NOISY_EN.test(m.id), `動作清單有吵的動作：${m.id}`)
    assert.ok(!NOISY_EN.test(m.en), `台詞叫他做吵的動作：${m.id}「${m.en}」`)
    assert.ok(!NOISY_ZH.test(m.zh), `陪玩小字寫了吵的動作：${m.id}「${m.zh}」`)
    assert.ok(!NOISY_ZH.test(moveHint(m.id)), `陪玩小字寫了吵的動作：${m.id}`)
  }
  for (const k of MOVE_LINE_KEYS) assert.ok(!NOISY_EN.test(plainText(line(k))), `台詞有吵的動作：${k}`)
  // 豆豆自己也不示範跳（時間到是左右搖，不是跳一下）
  const css = readFileSync('src/ui/eyebreak.css', 'utf8')
  assert.ok(!/@keyframes eb-hop/.test(css), '豆豆時間到不跳')
  const tsx = readFileSync('src/ui/EyeBreak.tsx', 'utf8')
  assert.ok(!/case 'stomp'|NEAR\.stomp/.test(tsx), '畫面上沒有跺腳的動作')
  ok('動作清單不含跺腳、跳、蹦（id、英文台詞、陪玩小字都查），豆豆時間到也不跳')
}

// ── 輪流、連續兩次不一樣 ──
{
  // 照順序：每一種都會輪到，連續兩次不一樣
  let last: string | null = null
  const seen = new Set<string>()
  for (let i = 0; i < 200; i++) {
    const m = pickMove(i, last)
    assert.notEqual(m, last, `第 ${i} 次跟上一次一樣`)
    seen.add(m)
    last = m
  }
  assert.equal(seen.size, DINO_MOVES.length, '每一種都輪得到')
  // 輪的計數被清掉（重置、換瀏覽器）：從頭算也不會跟上一次一樣
  for (const m of DINO_MOVES) for (let i = 0; i < 20; i++) assert.notEqual(pickMove(i, m.id), m.id)
  // 怪的計數（負數、小數、很大）也拿得到動作
  for (const x of [-1, -7, 2.5, 1e9, Number.NaN]) assert.ok(DINO_MOVES.some((m) => m.id === pickMove(Number.isNaN(x) ? 0 : x, null)))
  ok('照順序輪流、每一種都輪得到；連續兩次不一樣（計數被清掉也一樣）')
}

// ── 記在 localStorage：一次一次接著輪；壞掉、存不了也不會連續一樣 ──
{
  const box = new Map<string, string>()
  const store = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) }
  const got: string[] = []
  for (let i = 0; i < 30; i++) got.push(nextMove(store))
  for (let i = 1; i < got.length; i++) assert.notEqual(got[i], got[i - 1], `第 ${i} 次`)
  assert.equal(box.get(TURN_KEY), '30')
  assert.equal(box.get(LAST_KEY), got.at(-1))
  // 有人把計數清掉，上一次的動作還在：不會又是同一個
  box.delete(TURN_KEY)
  assert.notEqual(nextMove(store), got.at(-1))
  // T-195 以前存的是看遠方的任務（tree、bird…）：照樣拿得到動作
  box.set(LAST_KEY, 'tree')
  const after = nextMove(store)
  assert.ok(DINO_MOVES.some((m) => m.id === after))
  // localStorage 不能用（私密視窗）：記在 App 裡，連續兩次也不一樣
  const broken = {
    getItem: () => {
      throw new Error('denied')
    },
    setItem: () => {
      throw new Error('denied')
    },
  }
  let prev = nextMove(broken)
  for (let i = 0; i < 20; i++) {
    const m = nextMove(broken)
    assert.notEqual(m, prev)
    prev = m
  }
  let prev2 = nextMove(null)
  for (let i = 0; i < 20; i++) {
    const m = nextMove(null)
    assert.notEqual(m, prev2)
    prev2 = m
  }
  ok('存在 localStorage 一次接一次輪；計數被清掉、舊資料、localStorage 不能用都不會連續一樣')
}

// ── 時間：長度照舊、先看 2 秒再變暗、做 3 次 ──
{
  assert.equal(SECONDS, 20, '休息長度照舊 20 秒')
  assert.ok(TIMES.UP < TIMES.SHOW && TIMES.SHOW < TIMES.DIM && TIMES.DIM < TIMES.AGAIN && TIMES.AGAIN < TIMES.LAST && TIMES.LAST < SECONDS, '照順序')
  assert.ok(TIMES.DIM - TIMES.SHOW >= 2, '先給 ≥ 2 秒看動作的大圖')
  assert.ok(TIMES.DIM <= 5, '很快就變暗（大部分時間不用看螢幕）')
  assert.ok((SECONDS - TIMES.DIM) / SECONDS >= 0.7, '變暗的時間 ≥ 7 成')
  assert.ok(TIMES.LAST - TIMES.AGAIN >= 4 && SECONDS - TIMES.LAST >= 4, '每一次之間留 ≥ 4 秒做動作')
  assert.ok(DIM_OPACITY >= 0.75, '畫面真的暗下來')
  ok(`20 秒：${TIMES.SHOW} 秒開始做給他看、${TIMES.DIM} 秒變暗、${TIMES.AGAIN} 秒再一次、${TIMES.LAST} 秒最後一次`)
}

// ── 出現的時機：照家長區的間隔（預設 10 分鐘），0 是關閉；只在首頁出現（App.tsx） ──
{
  assert.equal(DEFAULTS.eyeBreakEvery, 10, '預設每 10 分鐘')
  assert.equal(breakDueAt(599, 10), false)
  assert.equal(breakDueAt(600, 10), true)
  assert.equal(breakDueAt(299, 5), false)
  assert.equal(breakDueAt(300, 5), true)
  assert.equal(breakDueAt(899, 15), false)
  assert.equal(breakDueAt(900, 15), true)
  for (const s of [0, 60, 600, 36000]) assert.equal(breakDueAt(s, 0), false, '關閉就不休息')
  const session = readFileSync('src/lib/session.ts', 'utf8')
  assert.match(session, /breakDueAt\(sinceBreak, every\)/, 'session.ts 每秒照家長的間隔問')
  assert.match(session, /const every = getSettings\(\)\.eyeBreakEvery/, '間隔讀家長區的設定')
  const app = readFileSync('src/App.tsx', 'utf8')
  assert.match(app, /const showBreak = breakDue && r\.name === 'home'/, '只在首頁出現、不打斷題目')
  ok('間隔照家長區的設定（5、10、15 分鐘、關閉），預設 10 分鐘；只在首頁出現')
}

// ── 陪玩小字 ──
{
  for (const m of DINO_MOVES) {
    const h = moveHint(m.id)
    assert.ok(h.includes('跟他一起做 3 次'), `${m.id} 的小字`)
    assert.ok(h.includes(m.zh), `${m.id} 的小字寫了是什麼動作`)
  }
  ok('陪玩小字寫「跟他一起做 3 次」和那個動作')
}

// ── 紀錄 ──
{
  const a = moveAttempt({ move: 'roar', ms: 21534.4 })
  assert.equal(a.phase, 'explore', '沒有對錯')
  assert.equal(a.game, MOVE_GAME)
  assert.equal(a.skill, MOVE_SKILL)
  assert.equal(a.itemId, 'roar', '記哪個動作')
  assert.equal(a.responseMs, 21534, '記多久')
  assert.deepEqual(a.metrics, { sec: 22 })
  assert.equal(moveAttempt({ move: 'walk', ms: -3 }).responseMs, 0, '時間不會是負的')
  assert.equal(countable({ ...a, heard: undefined }), false, 'concept.ts 不算')
  const rows = Array.from({ length: 10 }, (_, i) => ({ ...a, date: `2026-12-${10 + (i % 5)}`, ts: i }))
  assert.equal(logicSummary(rows).length, 0, '家長區不列成「會了／還在學」')
  assert.ok(LOGIC_GAME_NAME[MOVE_GAME], '家長區的作答紀錄有名字')
  assert.ok(logicSkillLabel(MOVE_SKILL, 'logic'))
  ok('一次休息一筆：logic-move、phase explore、哪個動作、多久；不進熟練判斷，家長區有名字')
}

// ── 台詞 ──
{
  const words = (s: string) => s.split(/\s+/).filter(Boolean).length
  for (const k of MOVE_LINE_KEYS) {
    assert.ok(hasLine(k), `台詞：${k}`)
    const t = plainText(line(k))
    assert.ok(words(t) <= 6, `一句 ≤ 6 個字：${k}「${t}」`)
    assert.ok(!/[一-鿿]/.test(line(k).text), `不念中文：${k}`)
    assert.ok(!/\b(sing|song|la la)\b/i.test(t), `不唱歌：${k}`)
    assert.equal(line(k).speaker, 'dodo')
  }
  assert.ok(plainText(line('eye.mv.up')).includes('buddy'), '叫孩子 buddy')
  // 舊的看遠方台詞不再登記（音檔留著不影響）
  for (const k of ['eye.break', 'eye.find.tree', 'eye.keep.0', 'eye.move.blink', 'eye.again', 'eye.done']) assert.ok(!hasLine(k), `舊台詞還在：${k}`)
  ok(`台詞 ${MOVE_LINE_KEYS.length} 句：全部英文、≤ 6 個字、叫 buddy、不念中文；看遠方的舊台詞拿掉了`)
}

console.log('ALL PASS')
