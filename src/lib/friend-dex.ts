// 恐龍朋友圖鑑（T-203，T-202 大改版規劃方案 A，家長 2026-12-22 選定）：每天一顆蛋孵一位新朋友、朋友卡上的印章。
//
// 規則（規劃第四節「界線」，要寫進驗收）：
// - 蛋每天一定會來，不看答對幾題、不看有沒有上完；一天一顆，不累積、不能用學習換更多蛋。
// - 孵出來就進圖鑑（achievements 的 sticker 那一筆，跟貼紙一樣）；認識的段落中途離開，朋友照樣在。
// - 印章是做到哪蓋到哪：英文那一段做完蓋字母、數學那一段做完蓋數字；舊朋友一起玩過以後才開始蓋。
// - 沒有空格、剪影、「還差幾個」；朋友不會難過、不叫他別走。
//
// 朋友是誰：今天的字母的代表字裡，圖庫有的那一個（恐龍、車子、動物優先），朋友就是今天的代表字（*C… car!*）。
// 挑不到的字母：照他的偏好隨機一位最愛類型的朋友，代表字照課程原本的第一個字。
//
// 這個檔的上半部是純函式（scripts/test-friend-dex.ts 測），下半部讀寫 kv。
import { CAT_SEED, STICKER_ART, type ArtCat } from '../content/sticker-art'
import { FAV_CATS, type Stk } from './sticker-pick'
import { db, getKV, setKV, today } from './db'
import type { LessonRun } from './readiness'

// ── 純函式 ──────────────────────────────────────────────────

/** 認識新朋友走到哪一段：egg 還沒孵；en 英文段；math 數字段；stamp 蓋印章（之後問要不要和大人讀）；done 認識完了 */
export type Seg = 'egg' | 'en' | 'math' | 'stamp' | 'done'
export const SEGS: readonly Seg[] = ['egg', 'en', 'math', 'stamp', 'done']

export interface FriendToday {
  /** 哪一天的蛋（換一天就是新的蛋，昨天的不留、不累積） */
  date: string
  art: string
  seed: number
  fx?: 1
  /** 今天的字母（孵蛋那一刻照英文課的輪法算的） */
  L: string
  /** 朋友就是這個代表字（英文段的單字只念這一個） */
  word: string
  /** 蛋一做好就先取好孵出來的那一筆 key：孵到一半 App 被關掉，再孵一次還是同一位 */
  hid?: string
  /** 孵出來後圖鑑裡那一筆的 key（achievements 的 milestone id） */
  id?: string
  seg: Seg
}

/** 每位朋友卡背上的印章：字母、數字、一起玩過的小遊戲 */
export interface Stamp {
  L: string[]
  n: number[]
  g: string[]
  /** 舊朋友出來問的複習題：上次問的日子（間隔複習用） */
  asked?: string
}
export type Stamps = Record<string, Stamp>

const emptyStamp = (): Stamp => ({ L: [], n: [], g: [] })

/** 蓋一個印章（同一個不重複蓋）。回傳新的整份（不改原本的） */
export function addStamp(all: Stamps, id: string, kind: 'L' | 'n' | 'g', v: string | number): Stamps {
  const s = all[id] ?? emptyStamp()
  const list = s[kind] as (string | number)[]
  if (list.includes(v)) return all
  return { ...all, [id]: { ...s, [kind]: [...list, v] } }
}

/** 一張朋友卡的印章（沒有就是空的；壞掉的資料當成沒有） */
export function stampOf(all: Stamps | null | undefined, id: string): Stamp {
  const s = all?.[id]
  if (!s || typeof s !== 'object') return emptyStamp()
  const arr = <T,>(x: unknown, ok: (v: unknown) => v is T): T[] => (Array.isArray(x) ? x.filter(ok) : [])
  return {
    L: arr(s.L, (v): v is string => typeof v === 'string' && /^[A-Z]$/.test(v)),
    n: arr(s.n, (v): v is number => typeof v === 'number' && v >= 1 && v <= 10),
    g: arr(s.g, (v): v is string => typeof v === 'string'),
    ...(typeof s.asked === 'string' ? { asked: s.asked } : {}),
  }
}

type Word = { w: string; icon: string }
const ART = new Map(STICKER_ART.map((a) => [a.id, a]))
const isFav = (id: string) => FAV_CATS.includes(ART.get(id)?.cat as ArtCat)

/**
 * 今天的朋友是哪一個代表字（純函式）：
 * 1. 這個字母的單字裡，圖庫有的、最愛類型（恐龍、車子、動物）的第一個；
 * 2. 沒有最愛的：圖庫有的第一個；
 * 3. 都沒有：null（呼叫的地方另外挑一位最愛類型的朋友，代表字照課程原本的第一個）。
 */
export function friendWord(words: readonly Word[]): Word | null {
  const inArt = words.filter((w) => ART.has(w.icon))
  return inArt.find((w) => isFav(w.icon)) ?? inArt[0] ?? null
}

/** 字母挑不到朋友時：最愛類型裡隨機一位（照起始偏好的權重） */
export function favFriend(rnd: () => number = Math.random): string {
  const favs = STICKER_ART.filter((a) => FAV_CATS.includes(a.cat))
  const ws = favs.map((a) => 1 + (CAT_SEED[a.cat] ?? 0))
  let r = rnd() * ws.reduce((x, y) => x + y, 0)
  for (let i = 0; i < favs.length; i++) if ((r -= ws[i]) < 0) return favs[i].id
  return favs[favs.length - 1].id
}

/** 每一天的蛋（日期 → 那一天的蛋） */
export type EggDays = Record<string, FriendToday>

/**
 * 今天的蛋（純函式）：還是今天的就照舊；換了一天就換一顆新的（昨天沒孵的不留）。
 * days：以前每一天的蛋。平板日期調走再調回來，拿回那一天的同一顆，不會多孵一位；沒去過的日子照樣有蛋，不會卡住。
 */
export function eggFor(saved: FriendToday | null, day: string, make: () => Omit<FriendToday, 'date' | 'seg'>, days: EggDays = {}): FriendToday {
  for (const t of [saved, days[day]]) if (t && t.date === day && SEGS.includes(t.seg)) return t
  return { ...make(), date: day, seg: 'egg' }
}

/** 往下一段（只往前走，不倒退：同一天回來不會重新蓋、重新上） */
export function advance(t: FriendToday, to: Seg): FriendToday {
  return SEGS.indexOf(to) > SEGS.indexOf(t.seg) ? { ...t, seg: to } : t
}

/**
 * 遊戲角的門檻（家長 2026-12-22 第 3 題甲：認識完今天的新朋友就開）：
 * 今天英文、數學各有一筆上完的紀錄（朋友的兩段也照舊記 lesson-log）。中文是和大人共讀，不算在門檻裡。
 */
export const FRIEND_GATE: readonly LessonRun['subject'][] = ['english', 'math']
export function metToday(runs: readonly LessonRun[], day: string): boolean {
  return FRIEND_GATE.every((s) => runs.some((r) => r.subject === s && r.date === day && !!r.done))
}

/** 舊朋友出來複習的間隔（天）：蓋過字母的朋友，隔 1 天、3 天、7 天再出來問一次（之後每 7 天） */
export const REVIEW_GAPS = [1, 3, 7] as const
const dayNo = (d: string) => Math.round(Date.parse(`${d}T00:00:00Z`) / 86400000)

/**
 * 這位朋友今天要不要出來問一題複習（純函式）。first：這位朋友第一次蓋字母的那一天（朋友孵出來的那一天）。
 * 第 k 次問要在 first 之後 REVIEW_GAPS[k] 天（累加）以後；問過了同一天不再問。
 */
export function reviewDue(stamp: Stamp, first: string, day: string, asks: number): boolean {
  if (!stamp.L.length || stamp.asked === day) return false
  let need = 0
  for (let i = 0; i <= asks; i++) need += REVIEW_GAPS[Math.min(i, REVIEW_GAPS.length - 1)]
  return dayNo(day) - dayNo(first) >= need
}

// ── kv ──────────────────────────────────────────────────────

export const TODAY_KEY = 'friend.today'
/** 每一天的蛋（平板日期調來調去時找回那一天的） */
export const DAYS_KEY = 'friend.days'
export const STAMP_KEY = 'friend.stamps'
/** 舊朋友出來問過幾次複習（id → 次數） */
export const ASK_KEY = 'friend.asks'

export const loadToday = () => getKV<FriendToday | null>(TODAY_KEY, null).catch(() => null)
export const loadDays = () =>
  getKV<EggDays>(DAYS_KEY, {})
    .then((x) => (x && typeof x === 'object' ? x : {}))
    .catch(() => ({}) as EggDays)
/** 存今天的蛋，那一天的紀錄一起存（一次寫完：不會只存到一半） */
export const saveToday = (t: FriendToday) =>
  db.transaction('rw', db.kv, async () => {
    await setKV(DAYS_KEY, { ...(await getKV<EggDays>(DAYS_KEY, {})), [t.date]: t })
    await setKV(TODAY_KEY, t)
  })
export const loadStamps = () => getKV<Stamps>(STAMP_KEY, {}).catch(() => ({}) as Stamps)

/** 蓋印章（存回 kv）。同步：kv 跟著現有的同步走（lib/sync），不改 Firestore 的結構 */
export async function stamp(id: string, kind: 'L' | 'n' | 'g', v: string | number) {
  const all = await loadStamps()
  const next = addStamp(all, id, kind, v)
  if (next !== all) await setKV(STAMP_KEY, next)
  return next
}

/** 今天的朋友長什麼樣（Stk：主角＋種子） */
export const stkOf = (t: Pick<FriendToday, 'art' | 'seed' | 'fx'>): Stk => ({ art: t.art, seed: t.seed, ...(t.fx === 1 ? { fx: 1 as const } : {}) })

/** 今天（只算今天的） */
export async function todayFriend(): Promise<FriendToday | null> {
  const t = await loadToday()
  return t && t.date === today() ? t : null
}
