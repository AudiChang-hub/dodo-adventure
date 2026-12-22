// 今天的蛋（T-203）：讀或建立今天的那一顆、孵出來、往下一段、蓋印章。規則在 lib/friend-dex.ts（純函式）。
import { today, uid } from '../../lib/db'
import { friendByKey, hatchFriend } from '../../lib/achievements'
import { bornPal } from '../../lib/pals-store'
import { sameReset } from '../../lib/tab-keep'
import { EGG_FX, FAV_CATS } from '../../lib/sticker-pick'
import { advance, eggFor, favFriend, friendWord, loadDays, loadToday, saveToday, stamp, stkOf, type FriendToday, type Seg } from '../../lib/friend-dex'
import { artOf } from '../../content/sticker-art'
import { newSeed } from '../../content/sticker-look'
import { loadProgress, planFor, todayL } from '../english/plan'
import { chooseToday, loadLetterCtx } from '../english/today-plan'
import { letterOf } from '../english/abc'
import { todayNumber } from '../math/plan'

/** 今天的字母（照英文課的輪法；讀不到就 A） */
async function todayLetter(d: string): Promise<string> {
  try {
    const [p, ctx] = await Promise.all([loadProgress(), loadLetterCtx()])
    return todayL(chooseToday(planFor(p, d), p, ctx, d))
  } catch {
    return 'A'
  }
}

let making: { d: string; p: Promise<FriendToday> } | null = null

/** 讀今天的蛋；換了一天就建一顆新的（昨天沒孵的不留，不累積）。同時叫兩次也只做一顆 */
export function ensureToday(): Promise<FriendToday> {
  const d = today()
  if (making?.d === d) return making.p
  const p = readToday(d).finally(() => {
    if (making?.p === p) making = null
  })
  making = { d, p }
  return p
}

async function readToday(d: string): Promise<FriendToday> {
  const [saved, days] = await Promise.all([loadToday(), loadDays()])
  const same = saved?.date === d ? saved : days[d]?.date === d ? days[d] : null
  if (same) {
    // 日期調走又調回來：今天的蛋換回那一天的
    if (same !== saved) await saveToday(same).catch(() => {})
    // 上次孵到一半就關掉了：朋友已經在圖鑑裡，把剩下的補完
    if (!same.id && same.hid && friendByKey(same.hid)) return hatch(same)
    if (same.id) {
      // 記了「已孵」、圖鑑卻沒有（T-207）：用同一顆蛋補回來，今天才不會是空白格。同一個 id：在圖鑑裡就不動，不會多一位；
      // 已經有的陪伴、印章、上到哪一段都照舊
      hatchFriend(stkOf(same), same.id)
      bornPal(same.id)
    }
    return same
  }
  const L = await todayLetter(d)
  const x = letterOf(L)
  const fw = friendWord(x.words)
  const art = fw?.icon ?? favFriend()
  // 會動的特別朋友（T-191 的 fx）：跟貼紙蛋一樣約 1/8，只放在恐龍、車子、動物上；不說、不標、不能集
  const fx = FAV_CATS.includes(artOf(art)?.cat ?? 'toy') && Math.random() < EGG_FX ? ({ fx: 1 } as const) : {}
  const t = eggFor(saved, d, () => ({ art, seed: newSeed(), L, word: fw?.w ?? x.words[0].w, hid: uid(), ...fx }), days)
  await saveToday(t).catch(() => {})
  return t
}

/**
 * 孵出來：朋友進圖鑑（跟貼紙同一種紀錄），接著是英文段。孵過了就照舊。
 * 圖鑑、養成、今天的蛋是三筆紀錄：中間被關掉也沒關係，key 早就取好存著，再做一次還是同一位。
 */
export async function hatch(egg: FriendToday): Promise<FriendToday> {
  if (egg.id) return egg
  // 別的分頁重置過了（正在重新載入）：這一下不算，也不要把今天的蛋記成「已孵」（T-207）
  if (!(await sameReset().catch(() => true))) return egg
  const t = egg.hid ? egg : { ...egg, hid: uid() }
  if (t !== egg) await saveToday(t).catch(() => {})
  const m = hatchFriend(stkOf(t), t.hid!)
  // 從寶寶開始養（T-206）
  bornPal(m.id)
  const next = advance({ ...t, id: m.id }, 'en')
  await saveToday(next).catch(() => {})
  return next
}

/** 往下一段（只往前） */
export async function moveTo(t: FriendToday, seg: Seg): Promise<FriendToday> {
  const next = advance(t, seg)
  if (next !== t) await saveToday(next).catch(() => {})
  return next
}

/** 英文段做完：蓋今天的字母（英文課自己存的字母為準，讀不到用孵蛋時算的） */
export async function stampLetter(t: FriendToday): Promise<string> {
  let L = t.L
  try {
    const p = await loadProgress()
    if (p?.date === today() && typeof (p as { L?: unknown }).L === 'string') L = (p as { L: string }).L
  } catch {
    /* 用孵蛋時的 */
  }
  if (t.id) await stamp(t.id, 'L', L).catch(() => {})
  return L
}

/** 數字段做完：蓋今天的數字（今天沒有數學進度就不蓋） */
export async function stampNumber(t: FriendToday): Promise<number | null> {
  const n = await todayNumber().catch(() => null)
  if (n && t.id) await stamp(t.id, 'n', n).catch(() => {})
  return n
}
