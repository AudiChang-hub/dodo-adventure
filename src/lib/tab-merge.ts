// 兩個分頁同時開（T-207）：achieve、pals 都是整份存，後寫的會蓋掉另一個分頁剛寫的。
// 寫入前把「平板上最新的那一份」（disk）和「這個分頁自己改了什麼」（mine 比 base 多的）合在一起，
// 朋友、貼紙、陪伴只增不減。存檔格式不變；只有一個分頁時 disk 就是 base，寫進去的跟以前一模一樣。
// 全部是純函式（scripts/test-tab-merge.ts 測）；讀寫在 updateKV（lib/db.ts）。
import { CARD_GOAL, type StarWhy, type Store, type Why } from './achievements'
import { DAY_MAX, DAYS_KEEP, ONCE, palOf, type Pal, type Pals, type Together } from './pals'

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)
const union = <T>(a: readonly T[], b: readonly T[]) => [...new Set([...a, ...b])]

type Day = { n: number; k: Together[] }
const EMPTY: Day = { n: 0, k: [] }
const daysOf = (p: Pal | undefined): Record<string, Day> => {
  const out: Record<string, Day> = {}
  const all = { ...p?.days, ...(p?.togetherDay ? { [p.togetherDay.d]: p.togetherDay } : {}) }
  for (const [d, x] of Object.entries(all)) if (x && Array.isArray(x.k)) out[d] = { n: Number(x.n) || 0, k: x.k }
  return out
}

/** 一位朋友：兩邊都改過。這個分頁多算的幾次加到最新的上面，一天的上限、一天一次的照舊 */
function mergePal(base: Pal | undefined, mine: Pal, disk: Pal): Pal {
  const [b, m, days] = [daysOf(base), daysOf(mine), daysOf(disk)]
  let added = 0
  for (const [d, x] of Object.entries(m)) {
    const was = b[d] ?? EMPTY
    const now = days[d] ?? EMPTY
    // 兩邊都餵了：一天只算一次
    const twice = x.k.filter((k) => ONCE.includes(k) && !was.k.includes(k) && now.k.includes(k)).length
    const more = Math.max(0, x.n - was.n - twice)
    if (!more && days[d]) {
      days[d] = { n: now.n, k: union(now.k, x.k) }
      continue
    }
    // 這個分頁沒多算、最新的那一份也沒有：是太久以前、已經丟掉的那一天
    if (!more) continue
    const n = Math.max(now.n, Math.min(DAY_MAX, now.n + more))
    added += n - now.n
    delete days[d]
    days[d] = { n, k: union(now.k, x.k) }
  }
  const day = (base && same(mine.togetherDay, base.togetherDay) ? disk : mine).togetherDay?.d ?? disk.togetherDay?.d
  const kept = Object.entries(days).filter(([d]) => d !== day)
  const grownOn = union(disk.grownOn ?? [], mine.grownOn ?? [])
  const pick = <K extends 'acc' | 'corner' | 'last'>(k: K) => {
    const v = same(mine[k], base?.[k]) ? disk[k] : mine[k]
    return v === undefined ? {} : { [k]: v }
  }
  return {
    ...disk,
    together: disk.together + added,
    shownStage: Math.max(disk.shownStage, mine.shownStage) as Pal['shownStage'],
    ...(day && days[day] ? { togetherDay: { d: day, ...days[day] }, days: Object.fromEntries([...kept.slice(-(DAYS_KEEP - 1)), [day, days[day]]]) } : {}),
    ...(grownOn.length ? { grownOn } : {}),
    ...pick('acc'),
    ...pick('corner'),
    ...pick('last'),
  }
}

export function mergePals(base: Pals, mine: Pals, disk: Pals): Pals {
  const out: Pals = { ...disk }
  let alone = Object.keys(disk).every((k) => k in mine)
  for (const [k, m] of Object.entries(mine)) {
    const [b, d] = [base[k], disk[k]]
    if (!d || same(d, b)) out[k] = m
    else if (same(m, b)) out[k] = d
    else out[k] = mergePal(b, palOf(mine, k), palOf(disk, k))
    if (out[k] !== m) alone = false
  }
  return alone ? mine : out
}

const WHY: readonly StarWhy[] = ['round', 'learn', 'fix', 'level']

export function mergeAchieve(base: Store, mine: Store, disk: Store): Store {
  if (same(disk, base)) return mine
  const ids = new Set(disk.log.map((m) => m.id))
  const best = { ...disk.best }
  for (const [g, lv] of Object.entries(mine.best)) best[g] = Math.max(best[g] ?? 0, lv)
  // 待選的貼紙：最新的那一份，拿掉這個分頁挑走的、加上這個分頁剛集滿的
  const id = (p: Store['picks'][number]) => `${p.ts}/${p.feature.art}/${p.feature.seed}`
  const [was, now, there] = [base, mine, disk].map((s) => new Set(s.picks.map(id)))
  const picks = [...disk.picks.filter((p) => !(was.has(id(p)) && !now.has(id(p)))), ...mine.picks.filter((p) => !was.has(id(p)) && !there.has(id(p)))]
  // 貼紙卡：兩邊都動過，星星加起來；加到滿就多一張待選
  let card = same(mine.card, base.card) ? disk.card : mine.card
  if (!same(mine.card, base.card) && !same(disk.card, base.card)) {
    const sum = (d: number, m: number, b: number) => Math.max(0, d + m - b)
    const why = Object.fromEntries(WHY.map((k) => [k, sum(disk.card.why[k], mine.card.why[k], base.card.why[k])])) as Why
    card = { ...disk.card, stars: sum(disk.card.stars, mine.card.stars, base.card.stars), why }
    if (card.stars >= CARD_GOAL) {
      picks.push({ ts: Date.now(), why, feature: card.feature })
      card = { stars: card.stars - CARD_GOAL, why: { round: 0, learn: 0, fix: 0, level: 0 }, feature: mine.card.feature }
    }
  }
  return {
    ...mine,
    ...disk,
    log: [...disk.log, ...mine.log.filter((m) => !ids.has(m.id))],
    seen: union(disk.seen, mine.seen),
    best,
    fixes: disk.fixes + Math.max(0, mine.fixes - base.fixes),
    picks,
    card,
  }
}
