// 朋友會長大（T-206 養成設計，家長 2026-12-22 選定）：陪伴幾次 → 寶寶、小朋友、大朋友；今天的夥伴；每位朋友的個性。
//
// 界線（養成設計 3-3，跟 2026-10-31 停做的「成長系統」不同）：
// - 只有朋友的樣子和反應會變；不鎖、不開任何內容，不看答對幾題，不會退步、不會過期。
// - 這個檔不讀寫課程的進度和難度：concept.ts、today-plan.ts、stage4.ts 都不接 pals（scripts/test-pals.ts 檢查）。
// - 孩子的畫面上沒有進度條、次數、「還差幾次」；陪伴次數只有家長區看得到。
//
// 這裡全部是純函式（scripts/test-pals.ts 測）；記憶體裡的一份、存檔在 lib/pals-store.ts。
import { FAV_FOODS_BY_CAT, FOODS, type FoodId } from '../content/pal-foods'
import { artOf, type ArtCat } from '../content/sticker-art'
import { fnv1a } from './hash'

// ── 階段 ─────────────────────────────────────────────────────
/** 0 寶寶（坐在蛋殼裡）、1 小朋友、2 大朋友 */
export type Stage = 0 | 1 | 2
export const STAGE_ZH = ['寶寶', '小朋友', '大朋友'] as const
/** 陪伴滿幾次是小朋友、大朋友（累積）：3 次，之後再 8 次（家長 2026-12-22 第 4 題；調門檻不用改存檔） */
export const GROW_AT = [3, 11] as const
/** 同一位朋友一天最多算幾次陪伴（家長第 1 題） */
export const DAY_MAX = 3
/** 每位朋友記住最近玩過的幾天 */
export const DAYS_KEEP = 60
/** 遊戲玩到一半離開：待了這麼久就算一起玩過（毫秒） */
export const STAY_MS = 10_000

/** 陪伴做的事：認識的英文段、數字段；遊戲角、朋友卡的小遊戲；餵、洗、哄睡；恐龍動一動 */
export type Together = 'en' | 'math' | 'play' | 'feed' | 'wash' | 'bed' | 'move'
/** 一天只算一次的（照顧、上課）；玩可以算好幾次，一樣受 DAY_MAX 限制 */
export const ONCE: readonly Together[] = ['en', 'math', 'feed', 'wash', 'bed', 'move']

export interface Corner {
  bed: number
  quilt: number
  lamp: number
  toy: number
}
export interface Pal {
  /** 累積的陪伴次數 */
  together: number
  /** 今天（d）算過幾次、做過哪些 */
  togetherDay?: { d: string; n: number; k: Together[] }
  /** 每一天各算過幾次、做過哪些（最近玩過的 DAYS_KEEP 天）：平板日期調前調後，回到同一天接著算，不重新給 3 次 */
  days?: Record<string, { n: number; k: Together[] }>
  /** 哪幾天長大過（最多兩筆）：同一天不會再長一次，日期調來調去也一樣 */
  grownOn?: string[]
  /** 已經播過長大動畫的階段：畫面上就是這個階段 */
  shownStage: Stage
  /** 大朋友的配件（content/pal-look.ts） */
  acc?: string
  /** 大朋友的床邊小角落 */
  corner?: Corner
  /** 最後一次一起做的事：x 是哪一個遊戲、吃了什麼（隔天打開時說一句，養成設計第五節 #6） */
  last?: { d: string; k: Together; x?: string }
}
export type Pals = Record<string, Pal>

/** 沒有紀錄的朋友：這一版以前拿到的貼紙，從小朋友開始（家長第 3 題甲） */
const legacy = (): Pal => ({ together: GROW_AT[0], shownStage: 1 })
export const newborn = (): Pal => ({ together: 0, shownStage: 0 })

const num = (x: unknown, fb: number) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.floor(x) : fb)

/** 一位朋友的養成紀錄（壞掉的欄位用預設補，不會整筆不見） */
export function palOf(all: Pals | null | undefined, key: string): Pal {
  const p = all?.[key]
  if (!p || typeof p !== 'object') return legacy()
  const s = num(p.shownStage, 1)
  return { ...p, together: num(p.together, GROW_AT[0]), shownStage: (s > 2 ? 2 : s) as Stage }
}

/** 陪伴這麼多次該是哪個階段 */
export const stageFor = (together: number): Stage => (together >= GROW_AT[1] ? 2 : together >= GROW_AT[0] ? 1 : 0)

/** 這一天算過的陪伴（還沒有就是 0 次） */
function dayOf(p: Pal, day: string): { d: string; n: number; k: Together[] } {
  if (p.togetherDay?.d === day) return p.togetherDay
  const x = p.days?.[day]
  return x && Array.isArray(x.k) ? { d: day, n: num(x.n, 0), k: x.k } : { d: day, n: 0, k: [] }
}

/** 算一次陪伴（純函式）：答對答錯都一樣。一天最多 DAY_MAX 次；上課、照顧同一種一天只算一次。last 不管有沒有算都會記 */
export function addTogether(p: Pal, day: string, k: Together, x?: string): Pal {
  const t = dayOf(p, day)
  const last = { d: day, k, ...(x ? { x } : {}) }
  if (t.n >= DAY_MAX || (ONCE.includes(k) && t.k.includes(k))) return { ...p, last }
  const now = { n: t.n + 1, k: t.k.includes(k) ? t.k : [...t.k, k] }
  // 今天的放最後面：超過 DAYS_KEEP 天就丟掉最久沒玩的那一天
  const old = Object.entries({ ...p.days, ...(p.togetherDay ? { [p.togetherDay.d]: { n: p.togetherDay.n, k: p.togetherDay.k } } : {}) }).filter(([d]) => d !== day)
  return { ...p, together: p.together + 1, togetherDay: { d: day, ...now }, days: Object.fromEntries([...old.slice(-(DAYS_KEEP - 1)), [day, now]]), last }
}

/**
 * 今天以前就滿了、還沒播長大的：睡一覺才看到（今天的陪伴不算，家長第 2 題甲）。
 * 只扣「今天」這一天：平板日期曾經跑到未來、再改回來的，那幾次照算，不用等到那個未來的日期。
 */
export function readyToGrow(p: Pal, day: string): boolean {
  if (p.shownStage >= 2) return false
  const before = p.together - dayOf(p, day).n
  return stageFor(before) > p.shownStage
}

/** 今天打開要播哪一位長大：一天最多一位，其他的排到下一天。先是上次的夥伴，再來是陪伴最多的 */
export function whoGrows(all: Pals, keys: readonly string[], day: string, grewDay: string | null, buddy?: string): string | null {
  // 今天已經有人長大過了（看每位朋友自己記的日子：日期調走再調回來也算）；未來的日期不算，不會卡到那一天
  if (grewDay === day || Object.values(all).some((p) => hasGrown(p, day))) return null
  const ready = keys.filter((k) => all[k] && readyToGrow(palOf(all, k), day))
  if (!ready.length) return null
  if (buddy && ready.includes(buddy)) return buddy
  return [...ready].sort((a, b) => palOf(all, b).together - palOf(all, a).together)[0]
}

const hasGrown = (p: Pal | undefined, day: string) => Array.isArray(p?.grownOn) && p.grownOn.includes(day)
/** 長大一階（一次只長一階）。給了日子：同一天已經長過就原封不動 */
export function grown(p: Pal, day?: string): Pal {
  if (p.shownStage >= 2 || (day && hasGrown(p, day))) return p
  return { ...p, shownStage: (p.shownStage + 1) as Stage, ...(day ? { grownOn: [...(Array.isArray(p.grownOn) ? p.grownOn : []), day] } : {}) }
}

// ── 今天的夥伴 ───────────────────────────────────────────────
export interface Buddy {
  date: string
  id: string
}
/** 今天的夥伴：他今天選的 → 今天的新寶寶 → 上次的夥伴 → 最新的朋友。keys 由新到舊 */
export function pickBuddy(b: Buddy | null, day: string, baby: string | undefined, keys: readonly string[]): string | null {
  if (b && b.date === day && keys.includes(b.id)) return b.id
  if (baby && keys.includes(baby)) return baby
  if (b && keys.includes(b.id)) return b.id
  return keys[0] ?? null
}

const dayNo = (d: string) => Math.round(Date.parse(`${d}T00:00:00Z`) / 86400000)
/** 昨天一起做過事的朋友（打開時說一句）：先看上次的夥伴 */
export function yesterdayPal(all: Pals, keys: readonly string[], day: string, buddy?: string): { id: string; k: Together; x?: string } | null {
  const hit = (id: string) => {
    const l = all[id]?.last
    return l && typeof l.d === 'string' && dayNo(day) - dayNo(l.d) === 1 ? { id, k: l.k, ...(l.x ? { x: l.x } : {}) } : null
  }
  if (buddy && keys.includes(buddy) && hit(buddy)) return hit(buddy)
  for (const id of keys) {
    const h = hit(id)
    if (h) return h
  }
  return null
}

// ── 個性 ─────────────────────────────────────────────────────
export const PAL_COLORS = ['red', 'blue', 'yellow', 'green', 'purple', 'orange'] as const
export type PalColor = (typeof PAL_COLORS)[number]
export interface Persona {
  /** 最喜歡的兩樣 */
  loves: FoodId[]
  /** 不喜歡的兩樣（好笑的表情，不是難過，家長第 5 題甲） */
  yucks: FoodId[]
  color: PalColor
  /** 招牌叫聲：台詞 pal.call.<類別>.<0|1> */
  call: 0 | 1
}

/** 個性自己的亂數：跟 sticker-look 的 lookOf 完全分開，不會動到外觀 */
function prng(seed: number) {
  let a = (seed ^ 0x5bd1e995) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 個性從種子算出來，不用存：同一位朋友永遠一樣 */
export function personaOf(seed: number, cat?: ArtCat): Persona {
  const r = prng(seed)
  const pull = (from: FoodId[]) => from.splice(Math.floor(r() * from.length), 1)[0]
  // 第一樣最愛照牠的類別（恐龍愛肉、兔子類愛蔬菜…），第二樣隨機
  const first = [...(FAV_FOODS_BY_CAT[cat ?? 'toy'] ?? FOODS.map((f) => f.id))]
  const a = pull(first)
  const rest = FOODS.map((f) => f.id).filter((f) => f !== a && f !== 'hot-pepper')
  const b = pull(rest)
  return { loves: [a, b], yucks: [pull(rest), pull(rest)], color: PAL_COLORS[Math.floor(r() * PAL_COLORS.length)], call: r() < 0.5 ? 0 : 1 }
}

/** 個性用的種子：挑選式貼紙用自己的 seed；早期的圓形貼紙沒有 seed，用 key 的字串算 */
export const palSeed = (key: string, seed?: number) => (seed != null ? seed : parseInt(fnv1a(key), 36) >>> 0)

/** 吃一口的反應（最喜歡、普通、不喜歡、辣） */
export type Taste = 'love' | 'ok' | 'yuck' | 'hot'
export const tasteOf = (p: Persona, f: FoodId): Taste => (f === 'hot-pepper' ? 'hot' : p.loves.includes(f) ? 'love' : p.yucks.includes(f) ? 'yuck' : 'ok')

/** 桌上的 6 樣：一定有最喜歡的一樣、不喜歡的一樣，其他隨機（偶爾有辣椒），順序打亂 */
export function menuFor(p: Persona, rnd: () => number = Math.random): FoodId[] {
  const pull = (from: FoodId[]) => from.splice(Math.floor(rnd() * from.length), 1)[0]
  const out = [pull([...p.loves]), pull([...p.yucks])]
  if (rnd() < 0.4) out.push('hot-pepper')
  const rest = FOODS.map((f) => f.id).filter((f) => !out.includes(f) && f !== 'hot-pepper')
  while (out.length < 6) out.push(pull(rest))
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** 家長區：這位朋友是哪一類 */
export const catOfArt = (art?: string): ArtCat | undefined => (art ? artOf(art)?.cat : undefined)
