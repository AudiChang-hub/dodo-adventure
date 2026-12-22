// 朋友會長大（T-206）的存檔：kv 的 pals、buddy、pals.grew，開機時載入到記憶體，畫面用 onPals 訂閱。規則在 lib/pals.ts。
import { useSyncExternalStore } from 'react'
import { getKV, setKV, today } from './db'
import { requestSync } from './sync'
import { album } from './achievements'
import { todayFriend } from './friend-dex'
import { addTogether, grown, newborn, palOf, pickBuddy, type Buddy, type Corner, type Pal, type Pals, type Together } from './pals'
import { keep, sameReset } from './tab-keep'
import { mergePals } from './tab-merge'

export const PALS_KEY = 'pals'
export const BUDDY_KEY = 'buddy'
/** 上次播長大是哪一天（一天最多一位） */
export const GREW_KEY = 'pals.grew'

let pals: Pals = {}
const isPals = (p: unknown): p is Pals => !!p && typeof p === 'object' && !Array.isArray(p)
let buddy: Buddy | null = null
let grew: string | null = null
/** 今天孵的寶寶（friend.today 的那一位） */
let baby: { date: string; id: string } | null = null
const subs = new Set<() => void>()

export function onPals(fn: () => void) {
  subs.add(fn)
  return () => {
    subs.delete(fn)
  }
}
let ver = 0
const tell = () => {
  ver++
  subs.forEach((f) => f())
}

/** 另一個分頁剛寫的先合進來再存，誰的陪伴都不會被蓋掉（T-207） */
const kept = keep<Pals>({
  key: PALS_KEY,
  get: () => pals,
  set: (v) => {
    pals = v
    tell()
  },
  empty: () => ({}),
  parse: (raw) => (isPals(raw) ? raw : null),
  merge: mergePals,
  // 每次改都是換一份新的，不用複製
  copy: (v) => v,
})

/** 開機時載入（main.tsx，在 loadAchievements 之後） */
export async function loadPals() {
  // 家長區會再讀一次：別的分頁重置過了就不跟舊的合
  if (!(await sameReset())) return
  const [p, b, g, t] = await Promise.all([
    getKV<Pals | null>(PALS_KEY, null),
    getKV<Buddy | null>(BUDDY_KEY, null),
    getKV<string | null>(GREW_KEY, null),
    todayFriend(),
  ])
  pals = isPals(p) ? mergePals(kept.base(), pals, p) : {}
  kept.synced(isPals(p) ? p : {})
  buddy = b && typeof b.id === 'string' && typeof b.date === 'string' ? b : null
  grew = typeof g === 'string' ? g : null
  baby = t?.id ? { date: t.date, id: t.id } : null
  tell()
}

export const allPals = () => pals
export const getPal = (key: string) => palOf(pals, key)
export const savedBuddy = () => buddy
export const grewDay = () => grew
/** 上傳雲端（achieveForSync 多一個欄位） */
export const palsForSync = () => pals

function put(key: string, p: Pal) {
  pals = { ...pals, [key]: p }
  void kept.save()
  requestSync()
  tell()
}

/** 今天的寶寶是哪一位（孵出來、或日期換過之後找回那一天的） */
export const noteBaby = (key: string) => void (baby = { date: today(), id: key })

/** 今天的蛋孵出來：從寶寶開始（已經有紀錄的不動） */
export function bornPal(key: string) {
  noteBaby(key)
  if (!pals[key]) put(key, newborn())
}
/** 今天孵的寶寶（還沒孵是 null） */
export const babyToday = () => (baby && baby.date === today() ? baby.id : null)

/** 今天的夥伴是哪一位（圖鑑的 key；一位朋友都沒有是 null） */
export function currentBuddy(): string | null {
  const keys = album()
    .sort((a, b) => b.ts - a.ts)
    .map((s) => s.key)
  return pickBuddy(buddy, today(), babyToday() ?? undefined, keys)
}

/** 一起做了一件事（答對答錯、做一半都算） */
export function together(key: string | null | undefined, k: Together, x?: string) {
  if (key) put(key, addTogether(getPal(key), today(), k, x))
}

/** 看到它長大了：記下來。同一位同一天只算一次，叫幾次都一樣 */
export function markGrown(key: string) {
  const p = getPal(key)
  const next = grown(p, today())
  if (next === p) return
  grew = today()
  void setKV(GREW_KEY, grew)
  put(key, next)
}

export const setAcc = (key: string, acc: string) => put(key, { ...getPal(key), acc })
export const setCorner = (key: string, corner: Corner) => put(key, { ...getPal(key), corner })

/** 他選了今天的夥伴（一天可以換） */
export function setBuddy(id: string) {
  buddy = { date: today(), id }
  void setKV(BUDDY_KEY, buddy)
  tell()
}

/** 畫面用：養成紀錄或今天的夥伴有變動就重畫 */
export function usePals(): Pals {
  useSyncExternalStore(onPals, () => ver)
  return pals
}
