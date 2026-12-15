// 貼貼樂（T-187，src/screens/sticker-play.ts）的單元測試：
// 舊資料轉換後貼紙一張都不少、貼的位置存起來再讀回來一樣、壞掉的資料不會讓貼紙不見、拖曳的座標換算（含縮放、位移的容器）、
// 放開的地方怎麼判斷、亂點連點（隨機 3000 步）之後貼紙不多不少、場景一開始全部都有、台詞全英文、紀錄不算熟練。
// 執行：npx tsx scripts/test-sticker-play.ts（失敗就 exit 1）
import assert from 'node:assert/strict'
import {
  SCENES,
  SCENE_RATIO,
  STICKER_W,
  dropOf,
  emptyBoard,
  freshOf,
  fromScene,
  markKnown,
  newVisit,
  onScene,
  parseBoard,
  place,
  pocketGesture,
  pocketOf,
  reconcile,
  showScene,
  toScene,
  unplace,
  visitMetrics,
  type Board,
  type Box,
} from '../src/screens/sticker-play'

const { hasLine, line } = await import('../src/content/lines')
const { SCENE_LINE } = await import('../src/content/lines-stickers')
const { INTERJ } = await import('../src/content/interjections')

let n = 0
const ok = (name: string) => console.log(`ok ${++n} ${name}`)

/** 一份像 album() 的貼紙清單（最新的在前面）：挑過的貼紙用里程碑 id、v1 的舊貼紙用貼紙 id */
const owned = (k: number) => [
  ...Array.from({ length: k }, (_, i) => ({ key: `m-${k - 1 - i}`, ts: 1000 + (k - 1 - i) })),
  { key: 'letter-a', ts: 10 },
  { key: 'fix-3', ts: 5 },
]
const keysOf = (l: { key: string }[]) => l.map((s) => s.key)

/** 每一張不是在場景上就是在口袋裡，而且只在一個地方 */
function whole(list: { key: string }[], b: Board) {
  const pocket = keysOf(pocketOf(list, b))
  const on = b.placed.map((p) => p.key)
  assert.equal(new Set(on).size, on.length, '同一張貼了兩次')
  assert.deepEqual([...pocket, ...on].sort(), keysOf(list).sort(), '貼紙多了或少了')
}

// ── 舊資料（T-187 以前沒有 stickerPlay）──
{
  const list = owned(40)
  const b = parseBoard(null, keysOf(list))
  assert.equal(b.placed.length, 0)
  assert.equal(pocketOf(list, b).length, list.length)
  whole(list, b)
  // 舊貼紙都算看過：一打開不會 42 張一起亮
  assert.equal(freshOf(list, b).size, 0)
  assert.ok(SCENES.includes(b.scene))
  ok('舊資料：42 張（含 v1 的舊貼紙）全部在口袋裡，一張都不少，不會一起亮')
}

// ── 存起來再讀回來 ──
{
  const list = owned(12)
  let b = parseBoard(null, keysOf(list))
  b = place(b, 'm-3', 'dino', 0.25, 0.6, 111)
  b = place(b, 'm-7', 'road', 0.8, 0.4, 222)
  b = place(b, 'letter-a', 'dino', 0.5, 0.5, 333)
  b = place(b, 'm-3', 'dino', 0.31, 0.72, 444) // 移動
  b = showScene(b, 'road')
  const again = parseBoard(JSON.parse(JSON.stringify(b)), keysOf(list))
  assert.deepEqual(again, b)
  assert.deepEqual(
    onScene(again, 'dino').map((p) => [p.key, p.x, p.y]),
    [
      ['letter-a', 0.5, 0.5],
      ['m-3', 0.31, 0.72],
    ],
  )
  assert.equal(again.scene, 'road')
  whole(list, again)
  ok('貼的位置、上下順序、上次在哪個場景：存起來再讀回來一模一樣')
}

// ── 壞掉的資料：壞的那一筆丟掉，貼紙不會不見 ──
{
  const list = owned(5)
  for (const junk of [undefined, 0, 'x', [], { placed: 'no' }, { placed: [null, 3, {}] }]) {
    const b = parseBoard(junk, keysOf(list))
    assert.equal(b.placed.length, 0)
    whole(list, b)
  }
  const b = parseBoard(
    {
      v: 1,
      scene: 'moon',
      known: ['m-0'],
      placed: [
        { key: 'm-0', scene: 'sky', x: 0.5, y: 0.5, z: 1, at: 1 },
        { key: 'm-0', scene: 'dino', x: 0.1, y: 0.1, z: 2, at: 2 }, // 同一張兩次：留第一筆
        { key: 'm-1', scene: 'moon', x: 0.5, y: 0.5, z: 3, at: 3 }, // 沒有這個場景
        { key: 'm-2', scene: 'road', x: Number.NaN, y: 0.5, z: 4, at: 4 },
        { key: 'm-3', scene: 'beach', x: 7, y: -2, z: 5, at: 5 }, // 超出場景：拉回邊上
      ],
    },
    keysOf(list),
  )
  assert.equal(b.scene, SCENES[0])
  assert.deepEqual(
    b.placed.map((p) => [p.key, p.scene, p.x, p.y]),
    [
      ['m-0', 'sky', 0.5, 0.5],
      ['m-3', 'beach', 1, 0],
    ],
  )
  whole(list, b)
  ok('壞掉的資料：壞的那一筆丟掉、同一張只留一個位置、超出場景拉回邊上，貼紙一張都不少')
}

// ── 貼紙已經不在了（重置學習進度、資料被清）：場景上的拿掉，有的不動 ──
{
  const list = owned(6)
  let b = parseBoard(null, keysOf(list))
  b = place(b, 'm-1', 'garden', 0.3, 0.3)
  b = place(b, 'gone', 'garden', 0.6, 0.6)
  const r = reconcile(b, keysOf(list))
  assert.deepEqual(
    r.placed.map((p) => p.key),
    ['m-1'],
  )
  assert.equal(reconcile(r, keysOf(list)), r, '沒有變就回傳同一個')
  whole(list, r)
  ok('場景上的貼紙已經不在貼紙本裡就拿掉，有的一張都不動')
}

// ── 新拿到的：排在口袋最前面、亮一下；看過就不亮 ──
{
  const list = owned(4)
  const b0 = parseBoard(null, keysOf(list))
  const newer = [{ key: 'm-new', ts: 9999 }, ...list]
  assert.deepEqual([...freshOf(newer, b0)], ['m-new'])
  assert.equal(pocketOf(newer, b0)[0].key, 'm-new')
  const b1 = markKnown(b0, keysOf(newer))
  assert.equal(freshOf(newer, b1).size, 0)
  assert.equal(markKnown(b1, keysOf(newer)), b1)
  // 舊的照最新的在前面
  assert.deepEqual(keysOf(pocketOf(list, b1)), keysOf(list))
  ok('新拿到的排口袋最前面、亮一下；看過了下次不亮')
}

// ── 放回口袋 ──
{
  const list = owned(3)
  let b = place(parseBoard(null, keysOf(list)), 'm-0', 'sky', 0.5, 0.5)
  assert.equal(pocketOf(list, b).length, list.length - 1)
  b = unplace(b, 'm-0')
  assert.equal(pocketOf(list, b).length, list.length)
  assert.equal(unplace(b, 'm-0'), b)
  ok('拿下來放回口袋；放回不存在的不會出錯')
}

// ── 亂點、連點、拖到一半放手：隨機 3000 步，貼紙一直不多不少 ──
{
  const list = owned(25)
  let b = parseBoard(null, keysOf(list))
  let seed = 7
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31)
  const pickKey = () => list[Math.floor(rnd() * list.length)].key
  for (let i = 0; i < 3000; i++) {
    const r = rnd()
    if (r < 0.45) b = place(b, pickKey(), SCENES[Math.floor(rnd() * SCENES.length)], rnd() * 1.4 - 0.2, rnd() * 1.4 - 0.2, i)
    else if (r < 0.65) b = unplace(b, pickKey())
    else if (r < 0.75) b = showScene(b, SCENES[Math.floor(rnd() * SCENES.length)])
    // 剩下的：拖到一半放手、點空白處，資料不變
    whole(list, b)
    for (const p of b.placed) assert.ok(p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)
  }
  // 最後放上去的在最上面
  b = place(b, 'fix-3', 'dino', 0.5, 0.5)
  const top = onScene(b, 'dino').at(-1)
  assert.equal(top?.key, 'fix-3')
  whole(list, parseBoard(JSON.parse(JSON.stringify(b)), keysOf(list)))
  ok('隨機 3000 步（貼、移、拿下來、換場景、亂點）之後貼紙不多不少、都在場景裡；最後放的在最上面')
}

// ── 拖曳的座標：放開的地方就是手指放開的地方（容器縮放、位移、捲動都已經算在 getBoundingClientRect 裡）──
{
  const boxes: Box[] = [
    { left: 147, top: 92, width: 906, height: 906 / SCENE_RATIO }, // 平板橫向 1200×786
    { left: 147 * 0.92 + 30, top: 92 * 0.92 + 12, width: 906 * 0.92, height: (906 / SCENE_RATIO) * 0.92 }, // 轉場中縮小 0.92、位移
    { left: -340, top: 600, width: 347, height: 347 / SCENE_RATIO }, // 捲到畫面外面一半
    { left: 14, top: 300, width: 347, height: 347 / SCENE_RATIO }, // 手機直式
  ]
  for (const box of boxes) {
    for (const [fx, fy] of [
      [0.5, 0.5],
      [0.1, 0.9],
      [0.97, 0.03],
    ]) {
      const finger = fromScene(fx, fy, box)
      const at = toScene(finger.x, finger.y, box)
      assert.ok(Math.abs(at.x - fx) < 1e-9 && Math.abs(at.y - fy) < 1e-9)
      // 貼上去以後畫在場景上：中心 = 場景左上 + 比例 × 大小 → 回到手指放開的那一點（誤差 < 0.5 px）
      const b = place(emptyBoard(), 'k', 'dino', at.x, at.y)
      const drawn = fromScene(b.placed[0].x, b.placed[0].y, box)
      assert.ok(Math.hypot(drawn.x - finger.x, drawn.y - finger.y) < 0.5, `${JSON.stringify(box)} 差 ${Math.hypot(drawn.x - finger.x, drawn.y - finger.y)} px`)
    }
  }
  ok('拖曳落點：手指放開的那一點 → 存的比例 → 畫回來的中心，誤差 < 0.5 px（含縮放、位移、捲動的容器）')
}

// ── 放開的地方 ──
{
  const scene: Box = { left: 147, top: 92, width: 906, height: 510 }
  const pocket: Box = { left: 144, top: 618, width: 1032, height: 150 }
  assert.equal(dropOf(600, 300, scene, pocket), 'scene')
  assert.equal(dropOf(147, 92, scene, pocket), 'scene')
  assert.equal(dropOf(600, 700, scene, pocket), 'pocket')
  assert.equal(dropOf(600, 610, scene, pocket), 'pocket') // 口袋邊上 12 px 也算
  assert.equal(dropOf(60, 60, scene, pocket), 'back') // 返回鍵上
  assert.equal(dropOf(1130, 200, scene, pocket), 'back') // 場景小圖上
  assert.equal(dropOf(1130, 200, scene, null), 'back')
  ok('放開的地方：場景上貼上去、口袋上放回去、其他地方（返回鍵、小圖、外面）回到原來的地方')
}

// ── 口袋：往上拖拿起來、左右滑是捲口袋 ──
{
  assert.equal(pocketGesture(0, -20), 'lift')
  assert.equal(pocketGesture(8, -20), 'lift')
  assert.equal(pocketGesture(30, -10), 'scroll')
  assert.equal(pocketGesture(-30, 5), 'scroll')
  assert.equal(pocketGesture(3, -4), 'wait')
  assert.equal(pocketGesture(0, 30), 'wait') // 往下（手腕壓著往下滑）不拿起來
  ok('口袋：往上拖拿起來、左右滑捲口袋、往下或抖一下都不算')
}

// ── 場景一開始全部都有，不解鎖、沒有目標 ──
{
  assert.equal(SCENES.length, 5)
  let b = emptyBoard()
  for (const s of SCENES) {
    b = showScene(b, s)
    assert.equal(b.scene, s)
    b = place(b, `k-${s}`, s, 0.5, 0.5)
  }
  assert.deepEqual(Object.keys(emptyBoard()).sort(), ['known', 'placed', 'scene', 'v'], '存的資料多了解鎖、進度之類的欄位')
  assert.ok(STICKER_W * 906 >= 100, '平板上貼紙太小')
  ok('五個場景一開始就能換、能貼；存的資料沒有解鎖、進度、目標')
}

// ── 台詞：全英文、叫 buddy、短句 ──
{
  const keys = ['stk.play.hi', 'stk.play.more', 'stk.play.new', 'stk.play.held', 'stk.play.stuck.0', 'stk.play.stuck.1', 'stk.play.stuck.2', 'stk.play.pocket', 'stk.play.grab', ...Object.keys(SCENE_LINE).map((s) => `stk.scene.${s}`)]
  for (const s of SCENES) assert.ok(hasLine(`stk.scene.${s}`), `場景 ${s} 沒有名字`)
  for (const k of keys) {
    assert.ok(hasLine(k), k)
    const t = line(k).text
    assert.ok(!/[一-鿿]/.test(t), `${k} 有中文：${t}`)
    assert.equal(line(k).speaker, 'dodo')
    // `||` 前面是感嘆詞段，要是登記過的（interjections.ts 的 INTERJ），不然產生不了音檔
    if (t.includes('||')) assert.ok(t.split('||')[0].trim() in INTERJ, `${k} 的感嘆詞沒登記：${t}`)
    for (const part of t.split(/\|\||[.!?]/).map((x) => x.trim()).filter(Boolean)) assert.ok(part.split(/\s+/).length <= 6, `${k} 一句太長：${part}`)
    assert.ok(!/\b(all|full|collect|more stickers)\b/i.test(t), `${k} 在講目標：${t}`)
  }
  assert.ok(keys.some((k) => /buddy/.test(line(k).text)))
  ok(`貼貼樂的台詞 ${keys.length} 句：全英文、豆豆說、感嘆詞都有登記、一句 ≤ 6 個字、叫 buddy、不講「貼滿」「收集」`)
}

// ── 紀錄：打開、貼了幾張、待多久；不算熟練 ──
{
  const v = newVisit('dino')
  v.placed = 3
  v.moved = 2
  v.removed = 1
  v.taps = 4
  v.dropped = 1
  v.scenes.add('road').add('dino')
  const b = place(place(emptyBoard(), 'a', 'dino', 0.5, 0.5), 'b', 'road', 0.5, 0.5)
  assert.deepEqual(visitMetrics(v, 83_400, b, 10), { sec: 83, placed: 3, moved: 2, removed: 1, taps: 4, dropped: 1, scenes: 2, owned: 10, onScene: 2 })
  const { isQuiz } = await import('../src/lib/db')
  assert.equal(isQuiz({ phase: 'explore' }), false)
  ok('離開時的紀錄：待幾秒、貼了幾張、移動、拿下來、點了幾下、看了幾個場景；phase explore 不算答題')
}

console.log('ALL PASS')
