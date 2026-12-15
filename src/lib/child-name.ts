// 孩子的稱呼（T-176，家長 2026-12-15 選方案 A）：家長在家長區填，只存在這台裝置的 localStorage。
// 不進打包（以前從 .env.local 的 VITE_CHILD_NAME_* 讀，Vite 會把名字寫死在公開的 JS 裡）、不同步到雲端、不產生語音
// （語音是預先產生的，台詞一律不念名字）。重置學習進度不會清掉（reset.ts 只清 IndexedDB）。
import { useSyncExternalStore } from 'react'

export const CHILD_NAME_KEY = 'dodo.childName'
/** 沒填的時候畫面上的稱呼 */
export const DEFAULT_ZH = '小朋友'
export const DEFAULT_EN = 'buddy'
export const ZH_MAX = 10
export const EN_MAX = 20

export interface ChildName {
  zh: string
  en: string
  /** 家長看過「孩子的稱呼」卡片（填了或按了先跳過）：家長區就不再把它擺在最上面 */
  asked: boolean
}

const EMPTY: ChildName = { zh: '', en: '', asked: false }

/** 整理輸入：去頭尾空白、連續空白變一個、太長截掉 */
export const cleanZh = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, ZH_MAX)
export const cleanEn = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, EN_MAX)

/** 讀存著的字串：沒有 localStorage（Node、舊瀏覽器）或讀的時候丟錯（私密瀏覽、被封鎖）都當沒填 */
function readRaw(): string | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(CHILD_NAME_KEY)
  } catch {
    return null
  }
}

/** 讀出來的東西壞掉（別的版本、手動改過）就當沒填 */
export function parseChildName(raw: string | null): ChildName {
  if (!raw) return EMPTY
  try {
    const v = JSON.parse(raw) as Partial<ChildName>
    return {
      zh: typeof v.zh === 'string' ? cleanZh(v.zh) : '',
      en: typeof v.en === 'string' ? cleanEn(v.en) : '',
      asked: v.asked === true,
    }
  } catch {
    return EMPTY
  }
}

let cache: ChildName | null = null
const subs = new Set<() => void>()

export function getChildName(): ChildName {
  return (cache ??= parseChildName(readRaw()))
}

/** 下次讀的時候重新從 localStorage 讀（另一個分頁改了；單元測試換假的 localStorage） */
export function reloadChildName() {
  cache = null
}

/** 存稱呼（空字串＝沒填，用預設的稱呼）；存了就算問過了 */
export function saveChildName(p: { zh: string; en: string }) {
  const next: ChildName = { zh: cleanZh(p.zh), en: cleanEn(p.en), asked: true }
  cache = next
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(CHILD_NAME_KEY, JSON.stringify(next))
  } catch {
    // 私密瀏覽或空間滿了：這次開著的時候照樣用，下次打開再問
  }
  subs.forEach((f) => f())
}

/** 先跳過：不填名字，家長區不再擺在最上面（設定與同步裡隨時可以填） */
export const skipChildName = () => saveChildName({ zh: getChildName().zh, en: getChildName().en })

function subscribe(f: () => void) {
  subs.add(f)
  // 另一個分頁改了（家長區開在另一個分頁）
  const onStorage = (e: StorageEvent) => {
    if (e.key !== CHILD_NAME_KEY) return
    reloadChildName()
    f()
  }
  if (typeof window !== 'undefined') window.addEventListener('storage', onStorage)
  return () => {
    subs.delete(f)
    if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage)
  }
}

export function useChildName(): ChildName {
  return useSyncExternalStore(subscribe, getChildName, getChildName)
}
