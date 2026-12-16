// 去拿你的恐龍來（T-194，主 repo docs/T-193/方向.md 第四節 T-193A）的單元測試：
// 每天輪一類（連續兩天不一樣）、一天只請一次（第一堂從頭上的英文或數學）、同一天回來不再請但接著做、選的記得住、
// 60 秒再請一次、玩一玩少一題但一定還有考的題目、數學點太多不算錯、紀錄是 explore 不算熟練、台詞英文 ≤ 6 個字而且音檔清單找得到。
// 執行：npx tsx scripts/test-toy.ts（失敗就 exit 1）
import assert from 'node:assert/strict'
import '../src/content/lines'
import { hasLine, line } from '../src/content/registry'
import type { Attempt } from '../src/lib/db'
import { conceptReport } from '../src/lib/concept'
import { counts } from '../src/lib/readiness'
import { REASK_MS, TOY_ICON, TOY_KINDS, cleanToy, kindOf, litOf, planToy, playCount, withChoice, withDone, type ToyDay } from '../src/lessons/toy/plan'
import { LINE_MAX, TOY_LINE_KEYS, lineCount, manyKey } from '../src/lessons/toy/lines'
import { TOY_GAME, toyRecord } from '../src/lessons/toy/record'
import { askTip, drawTip, lineTip, ZH_TOY_TIP } from '../src/lessons/toy/coplay'
import { PLAY_N, playQs, taughtPool } from '../src/lessons/english/today-plan'
import { lessonGood, type QuizResult } from '../src/lessons/english/plan'
import { fewer } from '../src/lessons/math/topic-plan'
import { EMOJI } from '../src/art/emoji.generated'

let n = 0
const ok = (name: string) => console.log(`ok ${++n} ${name}`)
const days = (d: string, k: number) => {
  const out = [d]
  for (let i = 1; i < k; i++) {
    const [y, m, x] = out[i - 1].split('-').map(Number)
    const t = new Date(y, m - 1, x + 1)
    out.push(`${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`)
  }
  return out
}

// ── 1. 每天輪一類：連續兩天一定不一樣，三天裡三類都有 ─────────────
{
  const ds = days('2026-12-01', 400)
  for (let i = 1; i < ds.length; i++) assert.notEqual(kindOf(ds[i]), kindOf(ds[i - 1]), `${ds[i - 1]} → ${ds[i]} 一樣`)
  for (let i = 2; i < ds.length; i++) assert.equal(new Set([kindOf(ds[i - 2]), kindOf(ds[i - 1]), kindOf(ds[i])]).size, 3)
  for (const k of TOY_KINDS) assert.ok(EMOJI[TOY_ICON[k]], `${k} 的圖 ${TOY_ICON[k]} 要在圖庫裡`)
  ok('每天輪一類（恐龍、車子、動物）：400 天連續兩天都不一樣、每三天三類都有；三類的大圖都在圖庫裡')
}

// ── 2. 一天只請一次 ───────────────────────────────────────
{
  const d = '2026-12-17'
  // 今天第一堂從頭上的英文課：請，記下今天請過了
  const a = planToy(null, 'english', d, true)
  assert.equal(a.plan.ask, true)
  assert.equal(a.plan.active, true)
  assert.equal(a.plan.kind, kindOf(d))
  assert.equal(a.plan.demo, true, '第一次請：手示範')
  assert.ok(a.save && a.save.date === d && a.save.subject === 'english')
  // 同一天接著上同一堂（中途離開回來）：不再請，那一段照樣做（沒選過：用畫面上的恐龍）
  const b = planToy(a.save, 'english', d, false)
  assert.equal(b.plan.ask, false)
  assert.equal(b.plan.active, true)
  assert.equal(b.plan.done, false)
  assert.equal(b.plan.choice, 'dino')
  assert.equal(b.save, null)
  // 同一天回來時用他選的
  const picked = withChoice(a.save, d, 'english', 'toy')!
  assert.equal(planToy(picked, 'english', d, true).plan.choice, 'toy')
  assert.equal(planToy(picked, 'english', d, true).plan.ask, false, '同一天再進來（就算從頭上）不再請')
  // 同一天的數學課（第二堂）：不請、沒有用玩具那一段
  const m = planToy(picked, 'math', d, true)
  assert.equal(m.plan.ask, false)
  assert.equal(m.plan.active, false)
  // 那一段做完了：同一天回來不再做，玩一玩照樣少一題
  const done = withDone(picked, d, 'english')!
  const e = planToy(done, 'english', d, true)
  assert.equal(e.plan.ask, false)
  assert.equal(e.plan.active && e.plan.done, true)
  // 先上數學（從頭上）：數學請，英文就不請
  const mm = planToy(null, 'math', d, true)
  assert.equal(mm.plan.ask, true)
  assert.equal(planToy(mm.save, 'english', d, true).plan.ask, false)
  // 今天還沒請、但這一堂是接著上一半的（或上完再進來的）：不請、也不記，留給下一堂從頭上的
  const half = planToy(null, 'english', d, false)
  assert.equal(half.plan.ask, false)
  assert.equal(half.plan.active, false)
  assert.equal(half.save, null)
  // 隔天：再請一次，換一類；不是第一次就不示範
  const d2 = '2026-12-18'
  const next = planToy(done, 'math', d2, true)
  assert.equal(next.plan.ask, true)
  assert.notEqual(next.plan.kind, a.plan.kind)
  assert.equal(next.plan.demo, false)
  assert.equal(next.save!.asks, 2)
  // 選的、做完的只記在請的那一天那一堂
  assert.equal(withChoice(a.save, d2, 'english', 'toy'), null)
  assert.equal(withChoice(a.save, d, 'math', 'toy'), null)
  assert.equal(withDone(a.save, d, 'math'), null)
  ok('一天只請一次：第一堂從頭上的英文或數學請；同一天再進來（哪一科都一樣）不再請；請的那一堂回來接著做、用他選的；做完不再做；隔天換一類；第一次才示範')
}

// ── 3. 數學排玩具：第一次示範、之後不示範 ────────────────────
{
  const d = '2026-12-17'
  const a = planToy(null, 'math', d, true)
  assert.equal(a.plan.lineDemo, true)
  const done = withDone(a.save, d, 'math')!
  assert.equal(done.lined, true)
  assert.equal(planToy(done, 'math', '2026-12-18', true).plan.lineDemo, false, '排過一次以後不再示範')
  // 英文做完不算數學排過
  assert.ok(!withDone(planToy(null, 'english', d, true).save, d, 'english')!.lined)
  ok('數學排玩具：第一次先示範（手點第一格、Your turn!），排過一次以後不再示範')
}

// ── 4. 60 秒再請一次 ──────────────────────────────────────
{
  assert.equal(REASK_MS, 60_000)
  ok('60 秒沒點：恐龍再請一次（之後一直等，ToyAsk 不自己往下走）')
}

// ── 5. 玩一玩少一題，考的題目一定還在 ────────────────────────
{
  // T-198：T-197 已經把英文玩一玩縮成 2 題，用真玩具那一堂不再疊加少一題（以前只剩 1 題，答錯一題隔天就重上同一個字母）
  assert.equal(playCount(PLAY_N, true), 2, '英文用真玩具那一堂：玩一玩仍然 2 題')
  assert.equal(playCount(3, true), 2, 'T-197 以前的 3 題：用真玩具那一堂照 T-194 少一題成 2 題')
  assert.equal(playCount(PLAY_N, false), PLAY_N)
  assert.equal(playCount(1, true), 1, '至少留一題')
  // 數學：留今天的小主題那一題；沒有小主題留第一題；沒有用玩具照舊
  assert.deepEqual(fewer(['find', 'topic'], true), ['topic'])
  assert.deepEqual(fewer(['compare', 'find'], true), ['compare'])
  assert.deepEqual(fewer(['compare', 'find'], false), ['compare', 'find'])
  assert.deepEqual(fewer(['topic'], true), ['topic'])
  ok(`玩一玩：英文 ${PLAY_N} → ${playCount(PLAY_N, true)}（T-197 已經縮過，不疊加）、數學 2 → 1（留小主題那一題），至少留一題（不取代考）`)
}

// ── 5b. 英文用真玩具那一堂：玩一玩 2 題，答錯一題隔天不會重上（T-198） ─────
{
  const pool = taughtPool('C', [...'ABCDEFGH'], [])
  for (const look of ['bubbles', 'flip'] as const) {
    const { qs } = playQs('C', ['A', 'H'], pool, [], look, () => 0.3, playCount(PLAY_N, true))
    assert.deepEqual(
      qs.map((q) => q.L),
      ['C', 'A'],
      `${look}：今天的字母＋最優先的複習字母，跟沒有玩具的那一堂一樣`,
    )
  }
  // 隔天重不重上看玩一玩第一次就答對的比例（english/plan.ts 的 lessonGood，不到一半就重上）
  const r = (first: boolean): QuizResult => ({ kind: 'big', first, heard: true }) as QuizResult
  const rs = (n: number, wrong: number) => Array.from({ length: n }, (_, i) => r(i >= wrong))
  assert.equal(lessonGood(rs(playCount(PLAY_N, true), 1)), true, '用真玩具那一堂答錯一題：隔天不重上')
  assert.equal(lessonGood(rs(playCount(PLAY_N, false), 1)), true, '沒有玩具的那一堂答錯一題：隔天也不重上（兩堂一樣）')
  assert.equal(lessonGood(rs(playCount(PLAY_N, true), 2)), false, '兩題都錯：照舊重上')
  ok('英文用真玩具那一堂：玩一玩仍然 2 題（今天的字母＋複習字母），答錯一題隔天不會重上同一個字母，跟沒有玩具的那一堂一樣')
}

// ── 6. 數學：數的數量、點太多不算錯 ──────────────────────────
{
  for (let k = 1; k <= 5; k++) assert.equal(lineCount(k), k, '今天的數字 1～5 就排那麼多個')
  assert.equal(lineCount(7), LINE_MAX)
  assert.equal(lineCount(0), 1)
  assert.equal(litOf(2, 3), 2)
  assert.equal(litOf(3, 3), 3)
  assert.equal(litOf(9, 3), 3, '點太多：停在最後一格，不倒退、不算錯')
  for (const k of TOY_KINDS) for (let x = 1; x <= LINE_MAX; x++) assert.ok(hasLine(manyKey(k, x)))
  assert.match(line(manyKey('car', 3)).text, /Three cars!/)
  assert.match(line(manyKey('car', 1)).text, /One car!/)
  ok('數學排玩具：數的數量是今天的數字（1～5，6 以上排 5 個）；點太多停在最後一格；最後一格亮了說 Three cars!（1 個是單數）')
}

// ── 7. 紀錄：explore、不算熟練 ────────────────────────────
{
  const at = (r: ReturnType<typeof toyRecord>, i: number): Attempt => ({ ...r, id: `t${i}`, ts: Date.parse('2026-12-17T19:00:00') + i, date: '2026-12-17', sessionId: 's', synced: 0 }) as Attempt
  const recs = [
    toyRecord('english', 'bring', 'dino', 'toy', 12_000, { asked: 1 }),
    toyRecord('math', 'line', 'car', 'dino', 9000, { n: 3, extra: 2 }, '3'),
    toyRecord('english', 'draw', 'animal', 'toy', 7000, {}, 'C'),
  ]
  for (const r of recs) {
    assert.equal(r.phase, 'explore')
    assert.ok(r.skill.startsWith('toy:'))
    assert.ok(Object.values(TOY_GAME).includes(r.game as never))
    assert.ok(r.station === 'english' || r.station === 'math')
    assert.equal(r.hintUsed, false, '不算進每堂提示的次數')
  }
  assert.equal(recs[0].metrics?.toy, 1)
  assert.equal(recs[1].metrics?.toy, 0)
  assert.equal(recs[1].metrics?.extra, 2)
  // 熟練：加了這幾筆，每個概念的狀態都一樣（concept.ts 只看 quiz）
  const base: Attempt[] = days('2026-12-01', 8).map(
    (d, i) =>
      ({
        id: `a${i}`,
        ts: Date.parse(`${d}T10:00:00`),
        date: d,
        sessionId: 's',
        station: 'english',
        game: 'lesson-en-bubbles',
        itemId: 'letter:C',
        skill: 'letter:C',
        phase: 'quiz',
        level: 1,
        options: ['C', 'A', 'H'],
        answer: 'C',
        taps: [],
        firstTryCorrect: true,
        attempts: 1,
        responseMs: 1500,
        hintUsed: false,
        heard: true,
        synced: 0,
      }) as Attempt,
  )
  const view = (xs: Attempt[]) => JSON.stringify(conceptReport(xs))
  assert.equal(view([...base, ...recs.map(at)]), view(base))
  // skill 跟任何熟練的概念都不同名
  for (const r of recs) assert.ok(!/^(letter|num|qty|count|give|stretch|zh)/.test(r.skill))
  assert.equal(typeof counts, 'function')
  ok('紀錄：每一段一筆，phase 是 explore、skill 是 toy: 開頭、記他選了真玩具還是畫面上的；加進去熟練一樣')
}

// ── 8. 存檔壞掉 ─────────────────────────────────────────
{
  assert.equal(cleanToy(null), null)
  assert.equal(cleanToy('x'), null)
  assert.equal(cleanToy({ date: '12/17', subject: 'math', kind: 'car' }), null)
  assert.equal(cleanToy({ date: '2026-12-17', subject: 'chinese', kind: 'car' }), null)
  assert.equal(cleanToy({ date: '2026-12-17', subject: 'math', kind: 'robot' }), null)
  const good: ToyDay = { date: '2026-12-17', subject: 'math', kind: 'car', choice: 'toy', done: true, asks: 3, lined: true }
  assert.deepEqual(cleanToy({ ...good, junk: 1 }), good)
  assert.deepEqual(cleanToy({ ...good, choice: 'x', done: 'yes', asks: -1 }), { date: '2026-12-17', subject: 'math', kind: 'car', lined: true })
  ok('存檔壞掉、格式不對：當作沒有紀錄（照樣上課）；多的欄位丟掉')
}

// ── 9. 台詞：英文、≤ 6 個字、音檔清單找得到 ──────────────────
{
  const words = (t: string) => t.replace(/\|\|?/g, ' ').trim().split(/\s+/).filter((w) => /[A-Za-z]/.test(w))
  for (const k of TOY_LINE_KEYS) {
    assert.ok(hasLine(k), `沒有台詞 ${k}（content/lines.ts 要 import lessons/toy/lines，npm run audio 才產得到）`)
    const t = line(k).text
    assert.ok(words(t).length <= 6, `${k}「${t}」超過 6 個字`)
    assert.ok(!/[㐀-鿿]/.test(t), `${k} 有中文`)
  }
  // 沿用的：Watch me!、Your turn!、one～five
  for (const k of ['teach.watch.bobo', 'teach.turn.bobo', ...[1, 2, 3, 4, 5].map((x) => `m.num.${x}`)]) assert.ok(hasLine(k), k)
  assert.equal(line('toy.ask.dino.dodo').speaker, 'dodo')
  assert.equal(line('toy.ask.car.bobo').speaker, 'bobo')
  assert.equal(line('toy.line.3').speaker, 'bobo')
  assert.equal(line('toy.draw.C').speaker, 'dodo')
  ok(`台詞：新加 ${TOY_LINE_KEYS.length} 句都是英文、每句 ≤ 6 個字、說話的恐龍對；登記在台詞表裡（npm run audio 會產生）`)
}

// ── 10. 陪玩小字 ─────────────────────────────────────────
{
  for (const k of TOY_KINDS) {
    assert.ok(askTip(k).includes('拿'))
    assert.ok(lineTip(k, 3, 'toy').includes('3'))
    assert.ok(lineTip(k, 3, 'dino').includes('3'))
  }
  assert.ok(drawTip('C', 'toy').includes('C') && drawTip('C', 'toy').includes('玩具'))
  assert.ok(ZH_TOY_TIP.includes('演'))
  // 住高樓層（家長 2026-12-16）：台詞和陪玩小字都不叫他跑、跳、跺腳、蹦；去拿玩具用走的
  const loud = /\b(jump|hop|stomp|run|bounce|leap|dash)\w*|跳|跺|蹦|跑|衝/i
  const tips = [ZH_TOY_TIP, drawTip('C', 'toy'), drawTip('C', 'dino'), ...TOY_KINDS.flatMap((k) => [askTip(k), lineTip(k, 3, 'toy'), lineTip(k, 3, 'dino')])]
  for (const t of [...tips, ...TOY_LINE_KEYS.map((k) => line(k).text)]) assert.ok(!loud.test(t), `會吵到樓下：「${t}」`)
  for (const k of TOY_KINDS) assert.ok(askTip(k).includes('走'), '去拿玩具要說用走的')
  ok('陪玩小字：請他走去拿（台詞和小字都不叫他跑、跳、跺腳）、排玩具數、在空中畫、中文課拿玩具演課文（中文課 App 照舊不出聲）')
}

console.log('ALL PASS')
