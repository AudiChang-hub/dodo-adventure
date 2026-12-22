// 朋友會長大（T-206）的存檔：kv 的 pals、buddy、pals.grew，開機時載入到記憶體，畫面用 onPals 訂閱。規則在 lib/pals.ts。
import { useSyncExternalStore } from 'react'
import { getKV, setKV, today } from './db'
import { requestSync } from './sync'
import { addTogether, grown, newborn, palOf, type Buddy, type Corner, type Pal, type Pals, type Together } from './pals'

export const PALS_KEY = 'pals'
export const BUDDY_KEY = 'buddy'
/** 上次播長大是哪一天（一天最多一位） */
export const GREW_KEY = 'pals.grew'

let pals: Pals = {}
let buddy: Buddy | null = null
let grew: string | null = null
const subs = new Set<() => void>()

export function onPals(fn: () => void) {
  subs.add(fn)
  return () => {
    subs.delete(fn)
  }
}
const tell = () => subs.forEach((f) => f())

/** 開機時載入（main.tsx，在 loadAchievements 之後） */
export async function loadPals() {
  const [p, b, g] = await Promise.all([getKV<Pals | null>(PALS_KEY, null), getKV<Buddy | null>(BUDDY_KEY, null), getKV<string | null>(GREW_KEY, null)])
  pals = p && typeof p === 'object' && !Array.isArray(p) ? p : {}
  buddy = b && typeof b.id === 'string' && typeof b.date === 'string' ? b : null
  grew = typeof g === 'string' ? g : null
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
  void setKV(PALS_KEY, pals)
  requestSync()
  tell()
}

/** 今天的蛋孵出來：從寶寶開始（已經有紀錄的不動） */
export function bornPal(key: string) {
  if (!pals[key]) put(key, newborn())
}

/** 一起做了一件事（答對答錯、做一半都算） */
export function together(key: string | null | undefined, k: Together, x?: string) {
  if (key) put(key, addTogether(getPal(key), today(), k, x))
}

/** 長大的動畫播完了 */
export function markGrown(key: string) {
  grew = today()
  void setKV(GREW_KEY, grew)
  put(key, grown(getPal(key)))
}

export const setAcc = (key: string, acc: string) => put(key, { ...getPal(key), acc })
export const setCorner = (key: string, corner: Corner) => put(key, { ...getPal(key), corner })

/** 他選了今天的夥伴（一天可以換） */
export function setBuddy(id: string) {
  buddy = { date: today(), id }
  void setKV(BUDDY_KEY, buddy)
  tell()
}

/** 畫面用：全部朋友的養成紀錄（有變動就重畫） */
export const usePals = () => useSyncExternalStore(onPals, allPals)
