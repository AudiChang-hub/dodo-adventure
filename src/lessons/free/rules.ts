// 首頁三個入口的課（T-210，家長 2026-12-23 選方案 A）：每次點進去都換，輪完一輪才重複。
// 這個檔全部是純函式（scripts/test-free-lessons.ts 測）；存取在 ./store.ts。
//
// 規則：
// - 英文 26 個字母、數字 1～5（熟練了加 6～10）：這一輪還沒上過的隨便挑一個；一輪上完才重來，新的一輪不會馬上又是剛剛那一個。
// - 中文照課文順序，還沒上過的下一篇；家長今天挑的那篇當天第一次進去先上，之後照輪。
// - 點進去就算用掉一個（中途離開也一樣），下次進來一定是別的。
// - 今天的朋友正在學的那個字母、數字排到這一輪後面一點，剛學完不會馬上又是它。
import { nextKind } from '../../lib/variety'
import { FIRM, LAST, range, type Lesson } from '../math/plan'

/** 這兩個 kv 存什麼：./store.ts */
export const FREE_KEY = 'lesson.free'
export const FREE_LOG_KEY = 'lesson.free.log'

type Rnd = () => number

/** 一輪：這一輪上過的（最新的在最後）、剛剛上的那一個 */
export interface Round<T> {
  seen: T[]
  last?: T
}

/** 下一個：這一輪還沒上過的隨便挑一個；avoid 有別的可以挑就先不挑 */
export function nextInRound<T>(pool: readonly T[], r: Round<T> | undefined, avoid?: T, rnd: Rnd = Math.random): { pick: T; round: Round<T> } {
  let seen = r?.seen ?? []
  let left = pool.filter((x) => !seen.includes(x))
  if (!left.length) {
    seen = []
    left = pool.filter((x) => x !== r?.last)
    if (!left.length) left = [...pool]
  }
  const others = left.filter((x) => x !== avoid)
  const from = others.length ? others : left
  const pick = from[Math.min(from.length - 1, Math.floor(rnd() * from.length))]
  return { pick, round: { seen: [...seen, pick], last: pick } }
}

/** 數字入口可以出的數字：1～5；熟練了（math/plan.ts 的 firm、countReady）才加 6～10 */
export const numberPool = (firm: boolean) => range(1, firm ? LAST : FIRM)

/**
 * 這一次可以挑哪些數字（T-211）。
 * - 每天的課上過數學了（taught ≥ 1）：numberPool 全部，照舊。
 * - 從沒上過數學的孩子：從 1 開始一個一個開，只到入口上過的最大數字（top）的下一個；直接跳到 4、5，選項就會考到沒教過的 2、3（不教不考）。
 */
export const openNumbers = (firm: boolean, taught: number, top: number) => numberPool(firm).filter((n) => taught > 0 || n <= top + 1)

/**
 * 從入口上的數學課（math/plan.ts 的 Lesson）：今天的數字就是挑到的 n，從頭上，每一段都跟平常一樣。
 * taught：教過的最大數字（每天的課教到的、入口上過的）；選項只用教過的。
 */
export const freeMathLesson = (n: number, taught: number): Lesson => ({ mode: 'review', n, max: Math.max(n, Math.min(LAST, taught)), part: 0 })

// ── 中文 ─────────────────────────────────────────────────────

/** 家長區「今天上這篇」（progress.ts 的 zhLesson:pick）；at 是按下去的時間（T-210 加的，同一天再挑同一篇分得出來） */
export type ParentPick = { date: string; day: number; at?: number } | null

export interface ZhRound extends Round<number> {
  /** 從哪一篇開始往下找（照順序上的上一篇；家長挑的不動它） */
  from?: number
  /** 180 篇都上過了、又從頭來：之後只看這一輪的 seen，不看以前上過的 */
  again?: true
  /** 已經上過的「家長挑的那一次」 */
  pick?: string
  /** 上完的篇，照順序（結尾小複習用） */
  fin?: number[]
}

const pickId = (p: NonNullable<ParentPick>) => `${p.date}:${p.day}:${p.at ?? ''}`

/** 家長今天挑的、還沒上的那一篇；沒有是 null */
export const pendingPick = (order: readonly number[], z: ZhRound | undefined, pick: ParentPick, date: string): number | null =>
  pick && pick.date === date && order.includes(pick.day) && pickId(pick) !== z?.pick ? pick.day : null

/**
 * 下一篇：家長今天挑的先；不然從 from（沒有就 start：每天的排課排到的那一篇）往下找第一篇還沒上過的，找到底從頭找。
 * done：以前上完的篇（zhLesson:done）。
 */
export function nextText(order: readonly number[], z: ZhRound | undefined, done: ReadonlySet<number>, start: number, pick: ParentPick, date: string): { day: number; picked: boolean; z: ZhRound } {
  const old: ZhRound = z ?? { seen: [] }
  const add = (seen: number[], day: number) => (seen.includes(day) ? seen : [...seen, day])
  const mine = pendingPick(order, z, pick, date)
  if (mine != null) return { day: mine, picked: true, z: { ...old, seen: add(old.seen, mine), last: mine, from: old.from ?? start, pick: pickId(pick!) } }
  const from = Math.max(0, order.indexOf(old.from ?? start))
  const ring = [...order.slice(from), ...order.slice(0, from)]
  let next = { ...old }
  let day = ring.find((d) => !old.seen.includes(d) && (old.again || !done.has(d)))
  if (day == null) {
    next = { ...old, seen: [], again: true }
    day = ring.find((d) => d !== old.last) ?? ring[0]
  }
  return { day, picked: false, z: { ...next, seen: add(next.seen, day), last: day, from: day } }
}

/** 結尾小複習的篇：前 1 次、前 7 次上完的（跟每天的課一樣，course.ts 的 REVIEW_BACK）；跟這一篇同一篇的不出 */
export function reviewOf(finished: readonly number[], day: number, backs: readonly number[]): number[] {
  const out: number[] = []
  for (const k of backs) {
    const d = finished[finished.length - k]
    if (d != null && d !== day && !out.includes(d)) out.push(d)
  }
  return out
}

// ── 玩法 ─────────────────────────────────────────────────────

/** 每一段最近用過的玩法，最新的在前面 */
export type Vary = Record<string, string[]>
const KEEP = 12

/** 這一段下一種玩法：每進來一次就換（lib/variety.ts 的 nextKind：最近用過的都輪完才重複）。before：入口還沒用過時，今天每天的課用的 */
export function varyEach<K extends string>(v: Vary, part: string, kinds: readonly K[], before: readonly string[] = [], rnd: Rnd = Math.random): { kind: K; vary: Vary } {
  const recent = v[part] ?? before
  const kind = nextKind(kinds, recent, rnd)
  return { kind, vary: { ...v, [part]: [kind, ...recent].slice(0, KEEP) } }
}

interface WorldLike {
  id: string
  things: readonly string[]
}
/** 下一個可以挑的世界：東西跟剛剛那個世界都不一樣的（農場、工地都有拖拉機，接在一起就會又數到同一種） */
export function otherWorlds(worlds: readonly WorldLike[], last: string | undefined): string[] {
  const was = worlds.find((w) => w.id === last)
  return worlds.filter((w) => w.id !== last && !was?.things.some((t) => w.things.includes(t))).map((w) => w.id)
}
