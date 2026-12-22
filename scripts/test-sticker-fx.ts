// T-191 會動的特別貼紙（T-181 設計稿 5-3 S2，家長 2026-12-16 選 B 案）的單元測試。
// 執行：npx tsx scripts/test-sticker-fx.ts（npm run verify 的「單元：會動的特別貼紙」，失敗就 exit 1）
// 驗收：
// - 比例：每顆蛋約 1/8 有一張特別貼紙、一顆最多一張、不固定；T-184 的「3 張、至少 2 張最愛、蓋著的那一張在裡面」照舊。
// - 存檔：收下特別的那張才多記 fx: 1，一般的跟以前一樣；不升版。
// - 舊存檔：T-187 時的 achieve、stickerPlay 讀進來，貼紙一張不少、順序不變、沒有一張會動；場景上的位置一張不少；壞掉的 fx 當成沒有。
// - 畫法：一般貼紙的 SVG 跟 T-191 以前一模一樣；特別的照類型動（恐龍眨眼、車子冒煙…），煙在貼紙的格子裡。
// - 減少動態：sticker-fx.css 在 prefers-reduced-motion 時全部不動、煙不出現；只動 transform 和 opacity。
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
;(globalThis as unknown as { window: unknown }).window = { addEventListener() {}, removeEventListener() {} }

const { EGG_FAVS, EGG_FX, EGG_OPTIONS, FAV_CATS, eggOptions, featureFor, recommend } = await import('../src/lib/sticker-pick')
const { STICKER_ART } = await import('../src/content/sticker-art')
const { stickerSvg, toSticker } = await import('../src/content/sticker-look')
const { EYE_TAG, SMOKE, fxKindOf, hasEye } = await import('../src/content/sticker-fx')
const { EMOJI } = await import('../src/art/emoji.generated')
const { albumOf, isFx, restoreStore, stickerMilestone, stickerOfMilestone } = await import('../src/lib/achievements')
type Store = import('../src/lib/achievements').Store
type Milestone = import('../src/lib/achievements').Milestone
const { parseBoard, pocketOf, reconcile } = await import('../src/screens/sticker-play')

let n = 0
const ok = (name: string, fn: () => void) => {
  fn()
  console.log(`ok ${++n} - ${name}`)
}
/** 亂數（固定種子，結果每次一樣） */
const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0
  return seed / 4294967296
}
const catOf = new Map(STICKER_ART.map((a) => [a.id, a.cat]))
const hist = [[], ['t-rex', 't-rex', 'bus'], ['panda', 'rainbow', 'red-apple', 'butterfly'], STICKER_ART.map((a) => a.id)]

// ── 比例 ─────────────────────────────────────────────

ok('比例：20 萬顆蛋，有特別貼紙的約 1/8（12.5% ± 0.5%），一顆最多一張', () => {
  const r = rng(191)
  const N = 200_000
  let fx = 0
  for (let i = 0; i < N; i++) {
    const b = eggOptions(hist[i % hist.length], undefined, r)
    const k = b.filter((x) => x.fx === 1).length
    assert.ok(k <= 1, '一顆蛋裡不能有兩張特別的')
    fx += k
  }
  const p = fx / N
  assert.equal(EGG_FX, 1 / 8)
  assert.ok(Math.abs(p - 1 / 8) < 0.005, `比例 ${(p * 100).toFixed(2)}%`)
})
ok('比例：集滿卡片時蓋著的那一張在蛋裡也一樣是約 1/8', () => {
  const r = rng(8)
  const N = 100_000
  let fx = 0
  for (let i = 0; i < N; i++) {
    const b = eggOptions([], { art: 'lion', seed: 5 }, r)
    assert.ok(b.some((x) => x.art === 'lion' && x.seed === 5), '蓋著的那一張要在裡面')
    fx += b.filter((x) => x.fx === 1).length
  }
  assert.ok(Math.abs(fx / N - 1 / 8) < 0.006, `比例 ${((fx / N) * 100).toFixed(2)}%`)
})
ok('不固定：兩顆特別的蛋之間隔幾顆每次不一樣（不是每 8 顆一次）', () => {
  const r = rng(42)
  const gaps = new Set<number>()
  let last = -1
  for (let i = 0; i < 4000; i++) {
    if (eggOptions([], undefined, r).some((x) => x.fx === 1)) {
      if (last >= 0) gaps.add(i - last)
      last = i
    }
  }
  assert.ok(gaps.size >= 10, `只有 ${gaps.size} 種間隔`)
  assert.ok(gaps.has(1) || gaps.has(2), '偶爾也會連著出現')
})
ok('特別的那一張放在恐龍、車子、動物上；T-184 的 3 張、主角不重複、至少 2 張最愛照舊', () => {
  const r = rng(3)
  let seen = 0
  for (let i = 0; i < 40_000; i++) {
    const b = eggOptions(hist[i % hist.length], i % 2 ? { art: 'snowman', seed: 9 } : undefined, r)
    assert.equal(b.length, EGG_OPTIONS)
    assert.equal(new Set(b.map((x) => x.art)).size, EGG_OPTIONS)
    assert.ok(b.filter((x) => FAV_CATS.includes(catOf.get(x.art)!)).length >= EGG_FAVS)
    for (const x of b.filter((x) => x.fx === 1)) {
      seen++
      assert.ok(FAV_CATS.includes(catOf.get(x.art)!), `${x.art} 不是最愛的類型`)
    }
    // 一般的那幾張不會帶著 fx 這個欄位（存檔跟以前一模一樣）
    for (const x of b.filter((x) => x.fx !== 1)) assert.ok(!('fx' in x))
  }
  assert.ok(seen > 0)
})
ok('只有敲蛋才有特別的：舊的 6 選 1、卡片上蓋著的那一張都不帶 fx', () => {
  const r = rng(11)
  for (let i = 0; i < 5000; i++) {
    assert.ok(recommend([], new Set(), undefined, r).every((x) => !('fx' in x)))
    assert.ok(!('fx' in featureFor([], r)))
  }
})

// ── 存檔 ─────────────────────────────────────────────

const WHY = { round: 1, learn: 0, fix: 0, level: 0 }
const AT = { id: 'm-new', ts: 1765900000000, date: '2026-12-16' }

ok('收下：特別的那張多記 fx: 1；一般的那筆跟以前一模一樣（沒有 fx 這個欄位）', () => {
  assert.deepEqual(stickerMilestone({ art: 't-rex', seed: 3, fx: 1 }, WHY, AT), { ...AT, kind: 'sticker', art: 't-rex', seed: 3, why: WHY, fx: 1 })
  const plain = stickerMilestone({ art: 't-rex', seed: 3 }, WHY, AT)
  assert.deepEqual(plain, { ...AT, kind: 'sticker', art: 't-rex', seed: 3, why: WHY })
  assert.ok(!('fx' in plain))
})
ok('存起來再讀回來（JSON，跟 IndexedDB、Firestore 一樣）：特別的還是特別的，貼紙本畫成會動的', () => {
  const m = JSON.parse(JSON.stringify(stickerMilestone({ art: 'bus', seed: 77, fx: 1 }, WHY, AT))) as Milestone
  assert.equal(isFx(m), true)
  const [s] = albumOf({ log: [m], since: 0, seen: [] })
  assert.equal(s.def.fx, 1)
  assert.match(stickerSvg(s.def.art!, s.def.seed!, false, true), /class="fx fx-smoke"/)
  assert.equal(stickerOfMilestone(m)?.fx, 1)
})

const FIX = JSON.parse(readFileSync(new URL('./fixtures/achieve-t187.json', import.meta.url), 'utf8'))
const BASE = { v: 2, log: [], best: {}, fixes: 0, seen: [], card: { stars: 0, why: WHY, feature: { art: 't-rex', seed: 1 } }, picks: [], since: 0 } as unknown as Store

ok('舊存檔（T-187 的 achieve）：照原樣讀、不升版、不用轉換，原本的每一個欄位都在', () => {
  const r = restoreStore(BASE, FIX.achieve, 1)
  assert.equal(r.upgraded, false)
  assert.equal(r.store.v, 2)
  assert.deepEqual(r.store.log, FIX.achieve.log)
  assert.deepEqual(r.store.picks, FIX.achieve.picks)
  assert.deepEqual(r.store.card, FIX.achieve.card)
  assert.equal(r.store.since, FIX.achieve.since)
})
ok('舊存檔：貼紙本一張不少、順序不變（v1 的 4 張舊貼紙＋挑過的 5 張），沒有一張會動', () => {
  const list = albumOf(restoreStore(BASE, FIX.achieve, 1).store)
  assert.deepEqual(
    list.map((s) => s.key),
    ['phonics:s', 'num:3', 'count:3', 'fixes:3', 'm-st-1', 'm-st-2', 'm-st-3', 'm-st-4', 'm-st-5'],
  )
  assert.ok(list.every((s) => s.def.fx == null))
  for (const s of list.filter((s) => s.def.art)) assert.ok(!stickerSvg(s.def.art!, s.def.seed!, false, s.def.fx === 1).includes('fx'), `${s.key} 不應該會動`)
})
ok('舊存檔：貼貼樂（stickerPlay）場景上的 3 張還在原來的位置，口袋＋場景剛好是全部', () => {
  const keys = albumOf(restoreStore(BASE, FIX.achieve, 1).store).map((s) => s.key)
  const b = reconcile(parseBoard(FIX.stickerPlay, keys), keys)
  assert.deepEqual(b.placed, FIX.stickerPlay.placed)
  const pocket = pocketOf(keys.map((key) => ({ key })), b).map((s) => s.key)
  assert.deepEqual([...pocket, ...b.placed.map((p) => p.key)].sort(), [...keys].sort())
})
ok('舊存檔加上新收下的特別貼紙：舊的照舊，新的那一張會動，張數多一張', () => {
  const st = restoreStore(BASE, FIX.achieve, 1).store
  const m = stickerMilestone({ art: 't-rex', seed: 9, fx: 1 }, WHY, AT)
  const list = albumOf({ ...st, log: [...st.log, m] })
  assert.equal(list.length, 10)
  assert.deepEqual(
    list.filter((s) => s.def.fx === 1).map((s) => s.key),
    ['m-new'],
  )
})
ok('壞掉的 fx（"yes"、2、true、0、null）一律當成一般貼紙，不會讓貼紙不見', () => {
  const bad = ['yes', 2, true, 0, null].map((fx, i) => ({ ...stickerMilestone({ art: 'lion', seed: i }, WHY, { ...AT, id: `bad-${i}`, ts: AT.ts + i }), fx }) as unknown as Milestone)
  const list = albumOf({ log: bad, since: 0, seen: [] })
  assert.equal(list.length, bad.length)
  assert.ok(bad.every((m) => !isFx(m)))
  assert.ok(list.every((s) => s.def.fx == null))
})
ok('v1 的舊存檔照舊升到 v2（T-191 沒有改這一段）', () => {
  const r = restoreStore(BASE, { ...FIX.achieve, v: 1 }, 123)
  assert.equal(r.upgraded, true)
  assert.equal(r.store.since, 123)
  assert.equal(r.store.log.length, FIX.achieve.log.length)
})

// ── 畫法 ─────────────────────────────────────────────

ok('一般貼紙的 SVG 跟 T-191 以前一模一樣（72 個主角 × 5 個種子，一般和蓋著的）', () => {
  const all = createHash('sha256')
  // T-203 在圖庫後面加了朋友圖鑑的主角：這一項只比 T-191 那時候的 72 個（新的主角沒有「以前的樣子」可以比）
  for (const a of STICKER_ART.slice(0, 72)) for (const sd of [1, 5, 77, 123456, 4294967295]) all.update(stickerSvg(a.id, sd)).update(stickerSvg(a.id, sd, true))
  // 改之前（main 86cd86bb 的 sticker-look.ts）算出來的
  assert.equal(all.digest('hex').slice(0, 32), '9fde7604a6131068265e74878e54c120')
})
ok('特別的貼紙：外框、底色、主角都一樣，只多包一層會動的；蓋著的不會動', () => {
  for (const a of STICKER_ART) {
    const plain = stickerSvg(a.id, 321)
    const fx = stickerSvg(a.id, 321, false, true)
    assert.notEqual(fx, plain)
    assert.match(fx, new RegExp(`class="fx fx-${fxKindOf(a.id)}" data-fx="${fxKindOf(a.id)}"`))
    assert.match(fx, /<g class="fx-body">/)
    // 外框路徑一樣（同一個形狀）
    const shape = (s: string) => /<path d="([^"]+)" fill="#FFFDF8"/.exec(s)?.[1]
    assert.equal(shape(fx), shape(plain))
    assert.equal(stickerSvg(a.id, 321, true, true), stickerSvg(a.id, 321, true))
  }
})
ok('動法照類型：恐龍眨眼、車子冒煙（不會冒煙的飄）、動物跳、海裡游、天空閃、蟲拍翅膀、其他搖一搖', () => {
  const want = { dino: ['blink'], car: ['smoke', 'float'], animal: ['hop'], sea: ['swim'], sky: ['twinkle'], bug: ['flutter'], fruit: ['wiggle'], treat: ['wiggle'], toy: ['wiggle'] } as const
  for (const a of STICKER_ART) assert.ok((want[a.cat] as readonly string[]).includes(fxKindOf(a.id)), `${a.id}：${fxKindOf(a.id)}`)
  for (const id of ['airplane', 'helicopter', 'sailboat', 'bicycle']) assert.equal(fxKindOf(id), 'float')
})
ok('恐龍眨眼：9 隻都量得到眼睛（剛好一塊深色），眨的就是那一塊；量不到的改成踩踩', () => {
  const dinos = STICKER_ART.filter((a) => a.cat === 'dino')
  assert.equal(dinos.length, 9)
  for (const a of dinos) {
    assert.equal(EMOJI[a.id].b.split(EYE_TAG).length - 1, 1, `${a.id} 的眼睛`)
    assert.ok(hasEye(a.id))
    assert.equal(stickerSvg(a.id, 5, false, true).split('class="fx-eye"').length - 1, 1)
  }
  // 找不到眼睛的恐龍（以後加的）：上下踩踩
  assert.equal(hasEye('not-an-emoji'), false)
})
ok('車子冒煙：3 朵煙；飄到最遠也還在貼紙的格子裡（任何種子、翻轉、旋轉）', () => {
  // 跟 sticker-fx.css 的 fx-puff-* 一樣：往哪裡飄（煙的大小的幾倍）、最後放大幾倍
  const DRIFT = { back: [0.85, -1.1], up: [0.25, -1.5], down: [-0.85, 0.9] } as const
  const css = readFileSync(new URL('../src/ui/sticker-fx.css', import.meta.url), 'utf8')
  for (const [dir, [dx, dy]] of Object.entries(DRIFT)) assert.ok(css.includes(`translate(${Math.round(dx * 100)}%, ${Math.round(dy * 100)}%) scale(1.25)`), `css 的 ${dir} 跟測試不一樣`)
  for (const [art, [x, y, dir]] of Object.entries(SMOKE)) {
    const svg = stickerSvg(art, 1, false, true)
    assert.equal(svg.split('class="fx-puff ').length - 1, 3, art)
    for (let i = 0; i < 3; i++) {
      const r = 1.3 + i * 0.25
      const d = r * 2
      const [mx, my] = DRIFT[dir]
      const cx = x + mx * d
      const cy = y - i * 0.4 + my * d
      const R = r * 1.25 + 0.25
      for (let sd = 0; sd < 300; sd++) {
        for (const [px, py] of [[cx - R, cy], [cx + R, cy], [cx, cy - R], [cx, cy + R]]) {
          const [u, v] = toSticker(art, sd * 7919, px, py)
          assert.ok(u >= 0 && u <= 120 && v >= 0 && v <= 120, `${art} 種子 ${sd * 7919} 的煙飄到 ${u.toFixed(1)},${v.toFixed(1)}`)
        }
      }
    }
  }
})

// ── 減少動態 ─────────────────────────────────────────

ok('減少動態：每一個會動的（主角、眼睛、煙）在 prefers-reduced-motion 時 animation: none，煙不出現', () => {
  const css = readFileSync(new URL('../src/ui/sticker-fx.css', import.meta.url), 'utf8')
  const reduce = /@media \(prefers-reduced-motion: reduce\) \{([\s\S]*)\}\s*$/.exec(css)?.[1] ?? ''
  assert.ok(reduce, '沒有 prefers-reduced-motion 的區塊')
  const animated = new Set<string>()
  for (const m of css.matchAll(/([^{}]+)\{[^{}]*animation-name:/g)) for (const sel of m[1].split(',')) animated.add(/\.(fx-body|fx-eye|fx-puff)\b/.exec(sel)?.[1] ?? sel.trim())
  assert.deepEqual([...animated].sort(), ['fx-body', 'fx-eye', 'fx-puff'], '有不在減少動態清單裡的動畫')
  for (const c of animated) assert.match(reduce, new RegExp(`\\.fx \\.${c}[^{]*\\{[^}]*animation: none`), c)
  assert.match(reduce, /\.fx \.fx-puff \{\s*display: none;/)
  // 沒有動畫的時候煙本來就看不到
  assert.match(css, /\.fx \.fx-puff \{\s*opacity: 0;/)
})
ok('只動 transform、opacity（不改大小、位置，不閃爍顏色）', () => {
  const css = readFileSync(new URL('../src/ui/sticker-fx.css', import.meta.url), 'utf8')
  for (const m of css.matchAll(/@keyframes ([\w-]+) \{([\s\S]*?)\n\}/g)) {
    const props = [...m[2].matchAll(/([a-z-]+):/g)].map((x) => x[1])
    assert.ok(props.length && props.every((p) => p === 'transform' || p === 'opacity'), `${m[1]}：${props.join(',')}`)
  }
})

console.log(`\n${n} 項全部通過 ALL PASS`)
