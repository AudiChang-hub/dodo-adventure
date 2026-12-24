// 恐龍慶祝動作換著來（T-212，src/art/dino-cheer.ts、src/art/Dino.tsx）的單元測試。
// 執行：npx tsx scripts/test-dino-cheer.ts（npm run verify 的「單元：恐龍的慶祝動作」）
// 三隻各至少 4 種、連續兩次不一樣、同一次慶祝中途重畫不換；動作安靜（腳不離地、不閃）、1.35 秒內做完、做完回到原位；
// 平常、開心、睡覺、探頭和靜止的圖（故事插畫）跟改之前（738fa8e0）畫出來一模一樣：比對 scripts/fixtures/dino-moods.base.json。
// 之後真的要改恐龍的造型：npx tsx scripts/test-dino-cheer.ts --write-base 重存基準（造型沒有要改就不要重存）。
// 畫面上的部分（真的在動、減少動態不動、不重頭播、不超出範圍）在 scripts/check-dino-cheer.mjs。
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const BASE = 'scripts/fixtures/dino-moods.base.json'
const WHO = ['dodo', 'bobo', 'momo'] as const

let n = 0
const ok = (msg: string) => console.log(`ok ${++n} ${msg}`)

/** 只是包一層、好讓那個部位能轉的 <g>（沒有轉的時候看不出來）拿掉，留下真的畫出來的東西；motion 的 transform-origin 也一樣 */
function drawn(html: string) {
  const out: string[] = []
  const stack: boolean[] = []
  for (const t of html.match(/<[^>]+>/g) ?? []) {
    if (/^<g[\s>]/.test(t)) {
      const joint = /style="[^"]*transform-box:view-box/.test(t) && !/rotate|scale|skew|translate/.test(t)
      stack.push(joint)
      if (!joint) out.push(t)
    } else if (t === '</g>') {
      if (!stack.pop()) out.push(t)
    } else out.push(t.startsWith('<svg') ? t.replace(/transform-origin:[^;"]*;?/, '').replace(/;(?=")/, '') : t)
  }
  return out.join('\n')
}

async function moods() {
  const vite = await createServer({ configFile: false, appType: 'custom', logLevel: 'error', cacheDir: 'test-results/vite-cache/dino-cheer-unit', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } })
  try {
    const { Dino, DinoArt } = await vite.ssrLoadModule('/src/art/Dino.tsx')
    const res: Record<string, string> = {}
    const put = (k: string, el: Parameters<typeof renderToStaticMarkup>[0]) => (res[k] = createHash('sha256').update(drawn(renderToStaticMarkup(el))).digest('hex'))
    for (const who of WHO) {
      for (const mood of ['idle', 'happy', 'sleep', 'peek']) {
        put(`${who} ${mood}`, createElement(Dino, { who, mood }))
        put(`${who} ${mood} 轉向`, createElement(Dino, { who, mood, flip: true, size: '100%' }))
      }
      for (const mood of ['idle', 'happy', 'cheer', 'sleep', 'peek']) put(`${who} ${mood} 靜止`, createElement(DinoArt, { who, mood, still: true }))
    }
    return res
  } finally {
    await vite.close()
  }
}

if (process.argv.includes('--write-base')) {
  writeFileSync(BASE, `${JSON.stringify(await moods(), null, 1)}\n`)
  console.log(`存好 ${BASE}`)
  process.exit(0)
}

assert.ok(existsSync('src/art/dino-cheer.ts'), '還沒有 src/art/dino-cheer.ts')
const { CHEER_MOVES, cheerPose, cheerStep, nextCheer } = await import('../src/art/dino-cheer')

// ── 每隻至少 4 種 ──
for (const who of WHO) {
  const ms = CHEER_MOVES[who]
  assert.ok(ms.length >= 4, `${who} 只有 ${ms.length} 種`)
  assert.equal(new Set(ms).size, ms.length, `${who} 有重複的動作`)
  // 每一種真的不一樣（不是只有名字不同）
  assert.equal(new Set(ms.map((m) => JSON.stringify(cheerPose(who, m)))).size, ms.length, `${who} 有兩種動作做起來一樣`)
  ok(`${who} ${ms.length} 種：${ms.join('、')}`)
}

// ── 輪流：連續兩次不一樣、每一種都輪得到 ──
for (const who of WHO) {
  for (const first of [null, ...CHEER_MOVES[who]]) {
    let last = first
    const seen = new Set<string>()
    for (let i = 0; i < 60; i++) {
      const m = nextCheer(who, last)
      assert.notEqual(m, last, `${who} 第 ${i} 次跟上一次一樣`)
      seen.add(m)
      last = m
    }
    assert.equal(seen.size, CHEER_MOVES[who].length, `${who} 有輪不到的動作`)
  }
}
ok('不管從哪一種開始，連續 60 次都不重複、每一種都輪得到')

// ── 同一次慶祝不換 ──
for (const who of WHO) {
  const off = cheerStep(null, who, false, null)
  assert.equal(off.move, null, '沒有慶祝就沒有動作')
  let cur = cheerStep(off, who, true, null)
  const first = cur.move
  assert.ok(first, '開始慶祝就有動作')
  // 重畫很多次，中間「上一次做的」已經記成這一次的了
  for (let i = 0; i < 20; i++) {
    const again = cheerStep(cur, who, true, first)
    assert.equal(again, cur, `${who} 慶祝到一半重畫，動作換掉了`)
    cur = again
  }
  assert.equal(cheerStep(cur, who, false, first).move, null, '慶祝完就收起來')
  assert.notEqual(cheerStep(cheerStep(cur, who, false, first), who, true, first).move, first, `${who} 下一次慶祝還是一樣的動作`)
}
ok('同一次慶祝重畫 20 次都是同一個動作；結束後再慶祝就換')

// ── 安靜、溫和、便宜 ──
{
  const NEUTRAL: Record<string, number> = { rotate: 0, skewX: 0, scale: 0, scaleX: 1, scaleY: 1, y: 0 }
  for (const who of WHO)
    for (const m of CHEER_MOVES[who]) {
      const parts = Object.entries(cheerPose(who, m))
      assert.ok(parts.length, `${who} ${m} 沒有在動`)
      for (const [part, target] of parts) {
        const { transition, ...vals } = target as { transition: { duration: number; times?: number[] } } & Record<string, unknown>
        // 英文課答對只歡呼 1.4 秒：要在那以前做完
        assert.ok(transition.duration >= 0.9 && transition.duration <= 1.35, `${who} ${m} ${part} 做 ${transition.duration} 秒`)
        for (const [k, v] of Object.entries(vals)) {
          assert.ok(k in NEUTRAL, `${who} ${m} ${part} 動到 ${k}：只准用 transform`)
          const ks = (Array.isArray(v) ? v : [v]) as number[]
          if (transition.times && Array.isArray(v)) assert.equal(transition.times.length, ks.length, `${who} ${m} ${part} ${k} 的時間點數量不對`)
          // 做完回到原位：減少動態直接停在最後一格，就是現在的樣子
          assert.equal(ks.at(-1), NEUTRAL[k], `${who} ${m} ${part} ${k} 做完沒有回到原位`)
          // 腳不離地：整隻不往上跳
          if (k === 'y') assert.ok(ks.every((x) => x === 0), `${who} ${m} 會跳`)
          if (k === 'scaleY') assert.ok(ks.every((x) => x >= 0.9 && x <= 1.08), `${who} ${m} 伸縮太大`)
          // 不快速晃：來回一趟至少 0.4 秒
          const turns = ks.slice(1, -1).filter((x, i) => (x - ks[i]) * (ks[i + 2] - x) < 0).length
          assert.ok(turns / 2 / transition.duration <= 2.5, `${who} ${m} ${part} ${k} 晃太快`)
        }
      }
    }
  ok('只用 transform、腳不離地、來回一趟至少 0.4 秒、0.9～1.35 秒做完、做完回到原位')
}

// ── 其他樣子沒變 ──
{
  const base = JSON.parse(readFileSync(BASE, 'utf8')) as Record<string, string>
  const now = await moods()
  assert.deepEqual(Object.keys(now), Object.keys(base))
  for (const k of Object.keys(base)) assert.equal(now[k], base[k], `${k} 畫出來跟以前不一樣`)
  ok(`平常、開心、睡覺、探頭、靜止的圖共 ${Object.keys(base).length} 種，跟改之前一模一樣`)
}

console.log('ALL PASS')
process.exit(0)
