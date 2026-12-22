// 今天的蛋（T-203）：讀或建立今天的那一顆、孵出來、往下一段、蓋印章。規則在 lib/friend-dex.ts（純函式）。
import { today } from '../../lib/db'
import { hatchFriend } from '../../lib/achievements'
import { bornPal } from '../../lib/pals-store'
import { EGG_FX, FAV_CATS } from '../../lib/sticker-pick'
import { advance, eggFor, favFriend, friendWord, loadToday, saveToday, stamp, stkOf, type FriendToday, type Seg } from '../../lib/friend-dex'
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

/** 讀今天的蛋；換了一天就建一顆新的（昨天沒孵的不留，不累積） */
export async function ensureToday(): Promise<FriendToday> {
  const d = today()
  const saved = await loadToday()
  if (saved && saved.date === d) return saved
  const L = await todayLetter(d)
  const x = letterOf(L)
  const fw = friendWord(x.words)
  const art = fw?.icon ?? favFriend()
  // 會動的特別朋友（T-191 的 fx）：跟貼紙蛋一樣約 1/8，只放在恐龍、車子、動物上；不說、不標、不能集
  const fx = FAV_CATS.includes(artOf(art)?.cat ?? 'toy') && Math.random() < EGG_FX ? ({ fx: 1 } as const) : {}
  const t = eggFor(saved, d, () => ({ art, seed: newSeed(), L, word: fw?.w ?? x.words[0].w, ...fx }))
  await saveToday(t).catch(() => {})
  return t
}

/** 孵出來：朋友進圖鑑（跟貼紙同一種紀錄），接著是英文段。孵過了就照舊 */
export async function hatch(t: FriendToday): Promise<FriendToday> {
  if (t.id) return t
  const m = hatchFriend(stkOf(t))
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
