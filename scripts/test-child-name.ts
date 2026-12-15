// 孩子的稱呼（T-176，src/lib/child-name.ts）的單元測試：只存在裝置本機的 localStorage。
// 讀取、整理空白、預設值、localStorage 不能用、JSON 壞掉；英文課新帳號的字母順序（nameOrder）讀本機的英文名字。
// 測試裡的名字都是假的（Ben、小明），不能寫孩子的真名。
// 執行：npx tsx scripts/test-child-name.ts（失敗就 exit 1）
import assert from 'node:assert/strict'
import { CHILD_NAME_KEY, DEFAULT_EN, DEFAULT_ZH, EN_MAX, ZH_MAX, cleanEn, cleanZh, getChildName, parseChildName, reloadChildName, saveChildName, skipChildName } from '../src/lib/child-name'
import { ORDER, orderFor } from '../src/lessons/english/data'
import { nameOrder, planFor } from '../src/lessons/english/plan'

let n = 0
const ok = (name: string) => console.log(`ok ${++n} ${name}`)

/** 假的 localStorage（只做 getItem／setItem） */
function fakeStorage(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init))
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    raw: m,
  }
}
const g = globalThis as { localStorage?: unknown }
/** 換一個 localStorage（undefined：拿掉），並且讓下一次讀重新讀 */
function useStorage(s: unknown) {
  if (s === undefined) delete g.localStorage
  else Object.defineProperty(g, 'localStorage', { value: s, configurable: true, writable: true })
  reloadChildName()
}

// ── 沒有 localStorage（Node 本來就沒有）：預設值、不丟錯 ──
useStorage(undefined)
assert.deepEqual(getChildName(), { zh: '', en: '', asked: false })
assert.equal(DEFAULT_ZH, '小朋友')
assert.equal(DEFAULT_EN, 'buddy')
assert.equal(nameOrder(), ORDER)
ok('沒有 localStorage：沒填、沒問過，英文課照 A→Z；預設稱呼是「小朋友」「buddy」')

// ── 讀取 ──
useStorage(fakeStorage({ [CHILD_NAME_KEY]: JSON.stringify({ zh: '小明', en: 'Ben', asked: true }) }))
assert.deepEqual(getChildName(), { zh: '小明', en: 'Ben', asked: true })
ok('讀得到存著的中文、英文、問過了')

// ── 整理空白、太長截掉 ──
assert.equal(cleanZh('  小   明 '), '小 明')
assert.equal(cleanEn('\tBen \n  Lee  '), 'Ben Lee')
assert.equal(cleanZh('一二三四五六七八九十十一'), '一二三四五六七八九十'.slice(0, ZH_MAX))
assert.equal(cleanEn('A'.repeat(40)).length, EN_MAX)
assert.deepEqual(parseChildName(JSON.stringify({ zh: '  小明 ', en: '  Ben   Lee ', asked: true })), { zh: '小明', en: 'Ben Lee', asked: true })
assert.deepEqual(parseChildName(JSON.stringify({ zh: '   ', en: '\n', asked: true })), { zh: '', en: '', asked: true })
ok('整理空白：頭尾去掉、連續空白變一個、只有空白當沒填；太長截掉（中文 10、英文 20）')

// ── JSON 壞掉或格式不對：當沒填 ──
for (const raw of ['{壞掉', 'null', '5', '"Ben"', '[]', JSON.stringify({ zh: 5, en: ['B'], asked: 'yes' })]) {
  assert.deepEqual(parseChildName(raw), { zh: '', en: '', asked: false }, raw)
  useStorage(fakeStorage({ [CHILD_NAME_KEY]: raw }))
  assert.deepEqual(getChildName(), { zh: '', en: '', asked: false }, raw)
}
assert.deepEqual(parseChildName(null), { zh: '', en: '', asked: false })
ok('JSON 壞掉、null、數字、字串、陣列、欄位型別不對：都當沒填，不丟錯')

// ── localStorage 不能用：讀、寫丟錯 ──
const broken = {
  getItem: () => {
    throw new Error('SecurityError')
  },
  setItem: () => {
    throw new Error('QuotaExceededError')
  },
}
useStorage(broken)
assert.deepEqual(getChildName(), { zh: '', en: '', asked: false })
assert.equal(nameOrder(), ORDER)
saveChildName({ zh: '小明', en: 'Ben' })
assert.deepEqual(getChildName(), { zh: '小明', en: 'Ben', asked: true })
ok('localStorage 讀寫都丟錯：讀的時候當沒填、存的時候不丟錯，這次開著照樣用')
// 存取 localStorage 本身就丟錯（有些瀏覽器封鎖儲存時）
Object.defineProperty(g, 'localStorage', {
  get() {
    throw new Error('SecurityError')
  },
  configurable: true,
})
reloadChildName()
assert.deepEqual(getChildName(), { zh: '', en: '', asked: false })
saveChildName({ zh: '', en: '' })
ok('連拿 localStorage 都丟錯：一樣當沒填、存的時候不丟錯')

// ── 存：整理過才存、存了就算問過；跳過保留原本的 ──
const s = fakeStorage()
useStorage(s)
saveChildName({ zh: ' 小明 ', en: '  Ben ' })
assert.deepEqual(JSON.parse(s.raw.get(CHILD_NAME_KEY)!), { zh: '小明', en: 'Ben', asked: true })
reloadChildName()
assert.deepEqual(getChildName(), { zh: '小明', en: 'Ben', asked: true })
const s2 = fakeStorage()
useStorage(s2)
skipChildName()
assert.deepEqual(JSON.parse(s2.raw.get(CHILD_NAME_KEY)!), { zh: '', en: '', asked: true })
ok('存的時候整理過、寫進 localStorage、算問過了；先跳過：名字空著、算問過了')

// ── 英文課：新帳號照本機的英文名字排字母 ──
useStorage(fakeStorage({ [CHILD_NAME_KEY]: JSON.stringify({ zh: '', en: 'Ben', asked: true }) }))
assert.equal(nameOrder(), orderFor('Ben'))
assert.equal(nameOrder().slice(0, 3), 'BEN')
assert.equal(planFor(null).seq.slice(0, 3), 'BEN')
saveChildName({ zh: '', en: '' })
assert.equal(nameOrder(), ORDER)
ok('nameOrder 讀本機的英文名字：Ben → B、E、N 先上；新帳號的計畫照這個順序；清掉名字回到 A→Z')

useStorage(undefined)
console.log('ALL PASS')
