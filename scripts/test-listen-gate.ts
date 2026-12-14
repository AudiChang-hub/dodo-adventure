// 聽完才算（src/lib/listen-gate.ts，T-173 A1）的單元測試。
// 執行：npx tsx scripts/test-listen-gate.ts（npm run verify 的「單元：聽完才算」）
// 驗收（設計稿 2-3 節）：念完以前點的不判對錯；一題第一次搶點說 Listen first! 重念、之後只晃一下；念完照常判；換題重來；
// 次數寫進 metrics.early；開關關掉回到以前（一律照常判）；三堂課的題目元件都接上了、台詞有登記。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { ListenGate, LISTEN_FIRST, withMetrics } from '../src/lib/listen-gate'
import { hasLine, line } from '../src/content/lines'

// 1. 還沒開始念：照常判（null）
{
  const g = new ListenGate(true)
  assert.equal(g.listening, false)
  assert.equal(g.tap(), null)
  assert.equal(g.early, 0)
  console.log('ok 1 還沒開始念、沒在等：照常判對錯')
}

// 2. 念的時候點：第一次 remind（Listen first! 重念），之後 wiggle（只晃一下），都不判對錯
{
  const g = new ListenGate(true)
  g.listen()
  assert.equal(g.tap(), 'remind')
  // 重念題目：還在等
  g.listen()
  assert.equal(g.tap(), 'wiggle')
  assert.equal(g.tap(), 'wiggle')
  assert.equal(g.early, 3)
  assert.deepEqual(g.metrics(), { early: 3 })
  console.log('ok 2 一題最多提醒一次：第一次 Listen first! 重念，之後只晃一下')
}

// 3. 整句念完：醒來，照常判；early 留著寫進這一題的作答紀錄
{
  const g = new ListenGate(true)
  g.listen()
  g.tap()
  g.wake()
  assert.equal(g.listening, false)
  assert.equal(g.tap(), null)
  assert.deepEqual(g.metrics(), { early: 1 })
  console.log('ok 3 念完以後點的照常判對錯，搶點次數留在這一題')
}

// 4. 換題：重來（新的一題第一次搶點又會提醒）
{
  const g = new ListenGate(true)
  g.listen()
  g.tap()
  g.reset()
  assert.equal(g.early, 0)
  assert.deepEqual(g.metrics(), {})
  g.listen()
  assert.equal(g.tap(), 'remind')
  console.log('ok 4 換一題全部重來')
}

// 5. 開關關掉：念的時候點也照常判（回到 T-109）
{
  const g = new ListenGate(false)
  g.listen()
  assert.equal(g.listening, false)
  assert.equal(g.tap(), null)
  assert.equal(LISTEN_FIRST, true)
  console.log('ok 5 LISTEN_FIRST 關掉就不擋（現在是開的）')
}

// 6. metrics：沒有東西就不帶欄位（舊的紀錄格式不變）
{
  assert.deepEqual(withMetrics({}), {})
  assert.deepEqual(withMetrics({ early: 2 }), { metrics: { early: 2 } })
  assert.deepEqual(withMetrics({ shown: 1, early: 1 }), { metrics: { shown: 1, early: 1 } })
  console.log('ok 6 作答紀錄沒有搶點、沒有示範就不多一個 metrics')
}

// 7. 台詞：豆豆、波波各一句 Listen first!（英文、≤ 6 個字）；莫莫不用（中文課不出聲）
{
  for (const who of ['dodo', 'bobo']) {
    const k = `listen.first.${who}`
    assert.ok(hasLine(k), k)
    const l = line(k)
    assert.equal(l.speaker, who)
    assert.match(l.text, /^Listen first!$/)
  }
  assert.equal(hasLine('listen.first.momo'), false)
  console.log('ok 7 台詞登記了，中文課不出聲')
}

// 8. 三堂課：英文、數學的題目元件都接上了；中文課的陪玩小字提醒大人念完再請他點
{
  const read = (p: string) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
  for (const p of ['src/lessons/math/kit.tsx', 'src/lessons/math/Give.tsx', 'src/lessons/math/Load.tsx', 'src/lessons/english/Quiz.tsx', 'src/lessons/english/Pair.tsx']) {
    const s = read(p)
    assert.match(s, /useListenGate\(\)/, p)
    assert.match(s, /lg\.early\(/, `${p} 點選項時先問聽完了沒`)
    assert.match(s, /lg\.ask\(/, `${p} 念題目用 lg.ask`)
    assert.match(s, /lg\.gate\.(early|metrics)/, `${p} 作答紀錄帶 early`)
  }
  // T-172 只給比多少的 listenFirst 換成共用的了
  assert.doesNotMatch(read('src/lessons/math/kit.tsx'), /listenFirst/)
  assert.doesNotMatch(read('src/lessons/math/Compare.tsx'), /listenFirst/)
  assert.match(read('src/lessons/chinese/Lesson.tsx'), /念完再請他點/)
  console.log('ok 8 英文、數學的題目都接上聽完才算；中文課提醒大人')
}

console.log('ALL PASS')
