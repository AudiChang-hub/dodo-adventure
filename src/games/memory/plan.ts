// 翻翻牌找一樣的（T-160，家長 2026-11-17 要求；指引 CG-3 記憶、CG-1 找一樣的）：出題、升降級。純函式，scripts/test-match.ts 直接測；畫面在 ./Memory.tsx。
// 牌蓋著，翻兩張：一樣的配成一對留下來，不一樣的停一下再慢慢蓋回去。翻開時念圖的英文名字。
// 張數：4 → 6 → 8 → 10 → 12（2～6 對），熟練了才加。每一局一個主題（../match/catalog.ts，22 個主題、400 多種圖），牌背 10 種（./backs.tsx）。
import { stepLevel, type LevelState } from '../logic/sort-plan'
import { MATCH_PICS, MATCH_THEMES, type MatchPic, type MatchThemeId } from '../match/catalog'
import { NUM_MIN, SCHOOL_LETTERS } from '../school'

/**
 * 牌組（T-171，家長 2026-12-14：第一次就對 97%，太簡單；把學校在教的放進來）：三種輪流出，張數都照同一套升降級。
 * - pics：一樣的兩張圖（原本的）。
 * - letters：大寫配小寫（A 配 a），字母用學校教到的 A～H（../school.ts）。
 * - numbers：數字配數量（3 配三個點，點排成五格一排的樣子），數字跟著數學課教到哪（至少 1～5、最多 10）。
 */
export type MemoryDeck = 'pics' | 'letters' | 'numbers'
export const MEMORY_DECKS: readonly MemoryDeck[] = ['pics', 'letters', 'numbers']
/**
 * 遊戲角只出圖的牌組（T-184，T-181 設計稿第二節 G2：遊戲角回到純玩）。字母、數字牌組的程式和進度留著（deck 照舊輪流記），
 * 只是遊戲角不出；課裡用的是各課自己的翻翻牌（english/FlipMatch、chinese/ZhFlip），不受影響。
 */
export const CORNER_MEMORY_DECK: MemoryDeck = 'pics'
export const nextDeck = (d: MemoryDeck): MemoryDeck => MEMORY_DECKS[(MEMORY_DECKS.indexOf(d) + 1) % MEMORY_DECKS.length]

/**
 * 牌上的東西：pics 是圖的 id；字母牌 abc:A:big／abc:A:small；數字牌 num:3:digit／num:3:dots。
 * 配成一對看 pairKey（圖：自己；字母、數字：去掉最後一段）。
 */
export const pairKey = (card: string) => (card.startsWith('abc:') || card.startsWith('num:') ? card.split(':').slice(0, 2).join(':') : card)
export type CardFace = { kind: 'pic'; id: string } | { kind: 'letter'; letter: string; big: boolean } | { kind: 'digit'; n: number } | { kind: 'dots'; n: number }
export function faceOf(card: string): CardFace {
  const [k, v, f] = card.split(':')
  if (k === 'abc' && v) return { kind: 'letter', letter: v, big: f === 'big' }
  if (k === 'num' && v) return f === 'dots' ? { kind: 'dots', n: Number(v) } : { kind: 'digit', n: Number(v) }
  return { kind: 'pic', id: card }
}

export type MemoryLevel = 1 | 2 | 3 | 4 | 5
export const MEMORY_MAX: MemoryLevel = 5
/** 每一級幾對（牌是兩倍） */
export const PAIRS: Record<MemoryLevel, number> = { 1: 2, 2: 3, 3: 4, 4: 5, 5: 6 }
/** 每一級牌怎麼排（平板橫向）：4 → 2×2、6 → 3×2、8 → 4×2、10 → 5×2、12 → 6×2（排成兩排牌比較大；直的螢幕畫面自己改排） */
export const MEMORY_GRID: Record<MemoryLevel, { cols: number; rows: number }> = { 1: { cols: 2, rows: 2 }, 2: { cols: 3, rows: 2 }, 3: { cols: 4, rows: 2 }, 4: { cols: 5, rows: 2 }, 5: { cols: 6, rows: 2 } }
/** 作答紀錄的技能：memory:4、memory:6…memory:12 */
export const memorySkill = (level: MemoryLevel) => `memory:${PAIRS[level] * 2}`
export const MEMORY_GAME = 'logic-memory'

/** 牌背的樣式數（./backs.tsx 畫） */
export const BACK_COUNT = 10
/** 記住最近幾局的主題、牌背：新的一局不挑一樣的 */
export const RECENT_THEMES = 4
export const RECENT_BACKS = 3
/** 記住最近翻過的圖：新的一局盡量不出現 */
export const RECENT_PICS = 30

/**
 * 「記得」的失誤（slip）：翻開第一張時，它的另一半之前已經翻開看過了，第二張卻翻錯。剛開始兩張都沒看過的翻錯是在找、不算。
 * 一局順利：slip ≤ 這個數、沒有手帶著翻（第 3 次 slip 同一對）。
 */
export const okSlips = (level: MemoryLevel) => Math.max(1, Math.floor(PAIRS[level] / 2))
/** 升級：連續幾局順利 */
export const UP_AFTER = 2

type Rnd = () => number

const shuffle = <T,>(a: readonly T[], rnd: Rnd): T[] => {
  const o = [...a]
  for (let i = o.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1)) % (i + 1)
    ;[o[i], o[j]] = [o[j], o[i]]
  }
  return o
}

/** 這個主題的圖（同一組長得像的、英文名字一樣的，一局只留一樣） */
export const themePics = (theme: MatchThemeId) => MATCH_PICS.filter((p) => p.theme === theme)

/** 挑主題：不在最近幾局裡 */
export function pickTheme(recent: readonly string[], rnd: Rnd = Math.random): MatchThemeId {
  const last = recent.slice(-RECENT_THEMES)
  let pool = MATCH_THEMES.filter((t) => !last.includes(t.id))
  if (!pool.length) pool = MATCH_THEMES.filter((t) => t.id !== recent[recent.length - 1])
  return pool[Math.floor(rnd() * pool.length) % pool.length].id
}

/** 挑 n 樣：同一個主題、不在最近翻過的裡（不夠才用）、長得像的一組只挑一樣、名字不重複 */
export function pickPics(theme: MatchThemeId, n: number, recent: readonly string[], rnd: Rnd = Math.random): MatchPic[] {
  const all = themePics(theme)
  const fresh = shuffle(all.filter((p) => !recent.includes(p.id)), rnd)
  const used = shuffle(all.filter((p) => recent.includes(p.id)), rnd)
  const out: MatchPic[] = []
  for (const p of [...fresh, ...used]) {
    if (out.length >= n) break
    if (out.some((q) => q.en === p.en || (p.look && q.look === p.look))) continue
    out.push(p)
  }
  return out
}

/** 挑牌背：不跟最近幾局一樣 */
export function pickBack(recent: readonly number[], rnd: Rnd = Math.random): number {
  const last = recent.slice(-RECENT_BACKS)
  const pool = Array.from({ length: BACK_COUNT }, (_, i) => i).filter((i) => !last.includes(i))
  return pool[Math.floor(rnd() * pool.length) % pool.length]
}

export interface MemoryCard {
  /** 這張牌的位置（左上 0，往右、往下數） */
  slot: number
  pic: string
}

export interface MemoryRound {
  level: MemoryLevel
  /** 哪一種牌組（T-171；舊的沒有：pics） */
  deck: MemoryDeck
  /** 圖的主題；字母牌 abc、數字牌 num */
  theme: MatchThemeId | 'abc' | 'num'
  back: number
  cols: number
  rows: number
  /** 第 i 個位置放的牌（圖每樣兩張；字母、數字每對兩張不一樣的，見 pairKey） */
  cards: string[]
}

/** 牌的順序：洗牌；每一對都剛好左右相鄰（一看就知道規律）的話重洗 */
export function deal(pics: readonly string[], rnd: Rnd = Math.random): string[] {
  return dealDeck(pics.flatMap((p) => [p, p]), rnd)
}
/** 洗一副牌（每一對兩張，pairKey 一樣） */
export function dealDeck(deck: readonly string[], rnd: Rnd = Math.random): string[] {
  const keys = [...new Set(deck.map(pairKey))]
  for (let k = 0; k < 50; k++) {
    const o = shuffle(deck, rnd)
    // 每一對都剛好左右相鄰（同一列）：重洗
    const allNext = keys.every((p) => {
      const i = o.findIndex((c) => pairKey(c) === p)
      return o[i + 1] !== undefined && pairKey(o[i + 1]) === p
    })
    if (!allNext) return o
  }
  return shuffle(deck, rnd)
}

/** 從 pool 挑 n 個：沒出現過的先；出現過的，越久以前的越先（recent 由舊到新） */
function freshFirst<T>(pool: readonly T[], n: number, recent: readonly string[], key: (x: T) => string, rnd: Rnd): T[] {
  const fresh = shuffle(pool.filter((x) => !recent.includes(key(x))), rnd)
  const used = shuffle(pool.filter((x) => recent.includes(key(x))), rnd).sort((a, b) => recent.lastIndexOf(key(a)) - recent.lastIndexOf(key(b)))
  return [...fresh, ...used].slice(0, n)
}

export interface RoundOpts {
  /** 哪一種牌組（沒給：pics） */
  deck?: MemoryDeck
  /** 數字牌到幾（../school.ts 的 numMaxOf；沒給：5） */
  numMax?: number
}

/**
 * 出一局。字母牌、數字牌：對數照這一級（字母最多 A～H 8 對；數字最多到數學教過的數字，對數不夠就少幾對，牌排成兩排），
 * 不跟上一局一樣的字母、數字先挑。
 */
export function memoryRound(level: MemoryLevel, s: Pick<MemoryState, 'themes' | 'backs' | 'pics'>, rnd: Rnd = Math.random, opts: RoundOpts = {}): MemoryRound {
  const deck = opts.deck ?? 'pics'
  const back = pickBack(s.backs, rnd)
  if (deck === 'letters') {
    const ls = freshFirst(SCHOOL_LETTERS.split(''), PAIRS[level], s.pics, (l) => `abc:${l}`, rnd)
    return { level, deck, theme: 'abc', back, ...gridFor(level, ls.length), cards: dealDeck(ls.flatMap((l) => [`abc:${l}:big`, `abc:${l}:small`]), rnd) }
  }
  if (deck === 'numbers') {
    const max = Math.max(NUM_MIN, Math.floor(opts.numMax ?? NUM_MIN))
    const ns = freshFirst(Array.from({ length: max }, (_, i) => i + 1), PAIRS[level], s.pics, (n) => `num:${n}`, rnd)
    return { level, deck, theme: 'num', back, ...gridFor(level, ns.length), cards: dealDeck(ns.flatMap((n) => [`num:${n}:digit`, `num:${n}:dots`]), rnd) }
  }
  const theme = pickTheme(s.themes, rnd)
  const pics = pickPics(theme, PAIRS[level], s.pics, rnd)
  const { cols, rows } = MEMORY_GRID[level]
  return { level, deck, theme, back, cols, rows, cards: deal(pics.map((p) => p.id), rnd) }
}
/** 牌怎麼排：對數跟這一級一樣就照 MEMORY_GRID；少幾對（數字只到 5）就排成兩排、每排 pairs 張 */
const gridFor = (level: MemoryLevel, pairs: number) => (pairs === PAIRS[level] ? MEMORY_GRID[level] : { cols: pairs, rows: 2 })

// ── 進度 ─────────────────────────────────────────────────────

export interface MemoryState extends LevelState {
  /** 這一級連續順利幾局 */
  streak: number
  /** 最近的主題、牌背、圖（新的在後面） */
  themes: string[]
  backs: number[]
  pics: string[]
  /** 下一局出哪一種牌組（T-171：圖 → 字母 → 數字輪流）。舊的進度沒有：玩過的從字母牌開始（新東西先來），新的從圖開始 */
  deck?: MemoryDeck
  /** 示範過的牌組（字母牌、數字牌第一次各示範一次） */
  decks?: MemoryDeck[]
}

export function normalizeMemory(raw: unknown): MemoryState {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Partial<MemoryState>
  const level = Number.isInteger(o.level) ? Math.min(MEMORY_MAX, Math.max(1, o.level as number)) : 1
  const recent = Array.isArray(o.recent) ? o.recent.filter((x) => x && typeof x.date === 'string').map((x) => ({ date: x.date, ok: !!x.ok })) : []
  const taught = Array.isArray(o.taught) ? o.taught.filter((x) => Number.isInteger(x)) : []
  const strs = (v: unknown, n: number) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(-n) : [])
  const backs = Array.isArray(o.backs) ? o.backs.filter((x) => Number.isInteger(x) && x >= 0 && x < BACK_COUNT).slice(-RECENT_BACKS) : []
  const streak = Number.isInteger(o.streak) && (o.streak as number) > 0 ? (o.streak as number) : 0
  const themes = strs(o.themes, RECENT_THEMES)
  const isDeck = (x: unknown): x is MemoryDeck => MEMORY_DECKS.includes(x as MemoryDeck)
  const deck: MemoryDeck = isDeck(o.deck) ? o.deck : themes.length ? 'letters' : 'pics'
  const decks = Array.isArray(o.decks) ? [...new Set(o.decks.filter(isDeck))] : []
  return { level, recent, taught, streak, themes, backs, pics: strs(o.pics, RECENT_PICS), deck, decks }
}

/** 這一局要不要先示範：第一次玩（第 1 級沒教過），或第一次出字母牌、數字牌 */
export const needsMemoryDemo = (s: Pick<MemoryState, 'taught' | 'decks'>, deck: MemoryDeck) => !s.taught.includes(1) || (deck !== 'pics' && !(s.decks ?? []).includes(deck))

/**
 * 玩完一局：記住主題、牌背、圖；照結果升降級。
 * - counted false（第一次的示範局、發呆時手帶著翻的）：不算升降級。
 * - 連續 UP_AFTER 局順利：升一級（最多 MEMORY_MAX）。
 * - 退級照邏輯遊戲同一套（sort-plan 的 stepLevel：最近 6 局順利 ≤ 3 局退一級）。
 */
export function afterMemory(s: MemoryState, r: { round: MemoryRound; date: string; slips: number; shown: boolean; counted: boolean }): MemoryState {
  // 字母牌、數字牌記 abc:A、num:3（下一局先挑沒出過的）；主題只記圖的
  const ids = [...new Set(r.round.cards.map(pairKey))]
  const deck = r.round.deck ?? 'pics'
  const base = {
    ...s,
    // T-171：玩完一局就換下一種牌組（中途離開的不換）
    deck: nextDeck(deck),
    themes: deck === 'pics' ? [...s.themes, r.round.theme].slice(-RECENT_THEMES) : s.themes,
    backs: [...s.backs, r.round.back].slice(-RECENT_BACKS),
    pics: [...s.pics.filter((p) => !ids.includes(p)), ...ids].slice(-RECENT_PICS),
  }
  if (!r.counted) return base
  const ok = r.slips <= okSlips(r.round.level) && !r.shown
  const streak = ok ? s.streak + 1 : 0
  if (ok && streak >= UP_AFTER && s.level < MEMORY_MAX) return { ...base, level: s.level + 1, recent: [], streak: 0 }
  const lv = stepLevel(s, { date: r.date, first: ok, counted: true }, MEMORY_MAX)
  return { ...base, level: lv.level, recent: lv.recent, streak: lv.level !== s.level ? 0 : streak }
}
