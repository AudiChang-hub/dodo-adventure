// 英文課 A3 的新骨架要決定的事（T-174 A3，主 repo docs/T-173-課程好玩與真的懂-設計稿.md 第三節；家長 2026-12-14 選案 A）：
// - 今天的字母：學校教到的字母（家長區設定，預設 A～H）還有沒熟練的，就輪流當今天的字母（沒熟練、最久沒碰的先）；
//   都熟練了才照原本的順序（plan.ts 的 idx、seq）。昨天錯很多、沒上完：重上同一個字母（照舊）。
// - 每堂帶 2 個複習字母：學校的字母裡「快會了」「練習中」的先。
// - 玩一玩 3 題（今天的字母 1 題＋複習字母各 1 題），一律 3 選 1；泡泡、餵豆豆、翻翻牌每天輪流（lib/variety.ts）。
//   T-197（T-193D）起一堂只出 PLAY_N＝2 題（今天的字母＋最優先的複習字母），讓一堂縮短；翻翻牌照舊翻 3 對。
// - 做出來 1 回合：字母迷宮（./letter-maze.ts）或積木框（只有直線的字母 E、F、H、I、L、T），輪流。
// - 星星挑戰題：小寫找大寫（Find big C!）或 4 選 1，skill 是 stretch: 開頭，答錯不算熟練。
// - 小驚喜（設計稿 2-6）：這一堂練到的字母剛變成新熟練，下課前字母牆那一格亮起來（You know C now!）。
// 「熟練」用新熟練（lib/concept.ts 的 conceptReport，跟家長區試算同一套：家長按過「還不會」的只看之後、舊規則熟練過算快會了都一樣；字母的做出來只有字母迷宮、積木框）。
// 純函式在上面（scripts/test-en-a3.ts 直接測），讀資料庫的在最下面。
import { db, type Attempt } from '../../lib/db'
import { conceptReport, type ConceptState } from '../../lib/concept'
import { allChecks, type Check } from '../../lib/parent-check'
import { getSettings, schoolLettersOf } from '../../lib/settings'
import { ORDER } from './data'
import { like, type Question } from './quiz-plan'
import type { EnglishProgress, TodayPlan } from './plan'

type Rnd = () => number

/** 照 rnd 打散（測試可以固定） */
export function shuf<T>(a: readonly T[], rnd: Rnd = Math.random): T[] {
  const r = [...a]
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rnd() * (i + 1)))
    ;[r[i], r[j]] = [r[j], r[i]]
  }
  return r
}

const uniq = (xs: readonly string[]) => [...new Set(xs)]
const byABC = (xs: readonly string[]) => [...xs].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))

/** 每個大寫字母的新熟練狀態（沒有的當 none）、最後一次碰的日子（沒碰過：沒有） */
export interface LetterCtx {
  /** 學校教到的字母（照 A～Z 排好） */
  school: readonly string[]
  states: Readonly<Record<string, ConceptState>>
  last: Readonly<Record<string, string>>
}

const stateOf = (ctx: LetterCtx, L: string): ConceptState => ctx.states[L] ?? 'none'

/** 原本的順序裡上過的字母（今天以前；新帳號第一天：沒有） */
export const learnedOf = (idx: number, seq: string) => [...seq.slice(0, Math.max(0, idx))]

/** 這一天是學校的字母輪流（存著的今天的字母不是 seq[idx]） */
export const schoolDay = (p: Pick<EnglishProgress, 'L' | 'idx' | 'seq'> | null) => !!p?.L && p.L !== (p.seq ?? ORDER)[p.idx]

/**
 * 今天的字母（純函式）。pl 是 plan.ts 的 planFor 算好的（idx 已經照原本的規則往下走、或重上）。
 * - 同一天再進來（接著上、複習）：照存著的 L。
 * - 昨天是學校的字母輪流：原本的順序不往下走（idx 用昨天的）。
 * - 昨天錯很多、沒上完：重上昨天的字母。
 * - 學校的字母還有沒熟練的：沒熟練、最久沒碰的先（從來沒碰過的最先；一樣就照 A～Z）。
 * - 都熟練了（或家長把學校的字母都關掉）：原本的順序 seq[idx]。
 */
export function chooseToday(pl: TodayPlan, p: EnglishProgress | null, ctx: LetterCtx, d: string): TodayPlan {
  if (p && p.date === d) return { ...pl, L: p.L ?? pl.seq[pl.idx], school: schoolDay(p) }
  const idx = p && schoolDay(p) ? p.idx : pl.idx
  if (p && pl.repeat) {
    const L = p.L ?? pl.seq[idx]
    return { ...pl, idx, L, school: L !== pl.seq[idx] }
  }
  const open = ctx.school.filter((L) => stateOf(ctx, L) !== 'mastered')
  if (open.length) {
    const L = [...open].sort((a, b) => (ctx.last[a] ?? '').localeCompare(ctx.last[b] ?? '') || ORDER.indexOf(a) - ORDER.indexOf(b))[0]
    return { ...pl, idx, L, school: L !== pl.seq[idx] }
  }
  return { ...pl, idx, L: pl.seq[idx], school: false }
}

/** 教過的字母（出題、干擾選項只用這些）：學校教到的＋原本的順序上過的＋今天的 */
export const taughtPool = (L: string, school: readonly string[], learned: readonly string[]) => byABC(uniq([L, ...school, ...learned]))

/** 複習字母的優先：快會了 → 練習中 → 見過 → 熟練了的（換個樣子複習）→ 還沒在 App 裡碰過的 */
const REVIEW_RANK: Record<ConceptState, number> = { almost: 0, practice: 1, seen: 2, mastered: 3, none: 4 }

/**
 * 每堂帶的複習字母（純函式）：學校的字母先（「快會了」「練習中」的最先），不夠再用原本的順序上過的字母；
 * 同一級的最久沒碰的先。不挑今天的字母、跟今天的字母長得像的（E 和 F 不放在同一堂，一起出現在選項裡分不清是哪一題）。
 */
export function pickReviews(L: string, ctx: LetterCtx, learned: readonly string[], n = 2): string[] {
  const inSchool = (x: string) => ctx.school.includes(x)
  const pool = uniq([...ctx.school, ...learned]).filter((x) => x !== L && !like(x, L))
  // 還沒在 App 裡碰過、也不是學校教的：不拿來複習（不教不考）
  const ok = pool.filter((x) => inSchool(x) || stateOf(ctx, x) !== 'none')
  return [...ok]
    .sort(
      (a, b) =>
        REVIEW_RANK[stateOf(ctx, a)] - REVIEW_RANK[stateOf(ctx, b)] ||
        Number(!inSchool(a)) - Number(!inSchool(b)) ||
        (ctx.last[a] ?? '').localeCompare(ctx.last[b] ?? '') ||
        ORDER.indexOf(a) - ORDER.indexOf(b),
    )
    .slice(0, n)
}

// ── 玩一玩 ─────────────────────────────────────────────────

/** 玩一玩的三種玩法（每天輪流）：泡泡、餵豆豆（T-127 現有）、翻翻牌（先翻開配對，再問 Tap the C!） */
export type PlayLook = 'bubbles' | 'feed' | 'flip'
export const PLAY_LOOKS: readonly PlayLook[] = ['bubbles', 'feed', 'flip']
/** lib/variety.ts 的課名（跟 T-127 的選擇題同一個，輪替接著走） */
export const PLAY_VARIETY = 'english'

/** X 當干擾選項可以嗎：不是答案、不像答案；X（像打叉）要原本的順序上過才放 */
const okOther = (c: string, ans: string, learned: readonly string[]) => c !== ans && !like(c, ans) && (c !== 'X' || learned.includes('X'))

/** 干擾選項：教過的字母裡挑 n 個（先挑 prefer 裡的，翻翻牌用同一組牌） */
export function others(ans: string, pool: readonly string[], learned: readonly string[], n: number, rnd: Rnd = Math.random, prefer: readonly string[] = []): string[] {
  const good = pool.filter((c) => okOther(c, ans, learned))
  const first = shuf(good.filter((c) => prefer.includes(c)), rnd)
  const rest = shuf(good.filter((c) => !prefer.includes(c)), rnd)
  return [...first, ...rest].slice(0, n)
}

/** 一題字母題（大寫，3 選 1）：泡泡、餵豆豆念 Big C!；翻翻牌念 Tap the C! */
export function letterQ(X: string, opts: readonly string[], look: PlayLook): Question {
  const x = X.toLowerCase()
  const ask = look === 'flip' ? `en.tap.${X}` : `ph.${x}.big`
  return {
    kind: 'big',
    L: X,
    prompt: [ask],
    answer: X,
    options: opts.map((c) => ({ id: c, text: c })),
    skill: `letter:${X}`,
    yes: [`ph.${x}.sound`],
    echo: [ask],
  }
}

/**
 * 翻翻牌的牌（純函式）：今天的字母和 2 個複習字母，一個字母一對（兩張一樣的大寫）；不到 3 個用教過的字母補。
 * 配完以後 3 題都從這 3 個字母裡找（3 選 1）
 */
export function flipLetters(L: string, reviews: readonly string[], pool: readonly string[], learned: readonly string[], rnd: Rnd = Math.random): string[] {
  const base = uniq([L, ...reviews])
  const fill = pool.filter((c) => !base.includes(c) && base.every((b) => okOther(c, b, learned)))
  return [...base, ...shuf(fill, rnd)].slice(0, 3)
}

/** 一堂的玩一玩出幾題（T-197，T-193D：從 3 題改 2 題，太長先縮玩一玩、不縮描字）；用真玩具那一堂也是 2 題，不再疊加少一題（T-198，toy/plan.ts 的 playCount） */
export const PLAY_N = 2

/**
 * 玩一玩的 3 題（純函式；n 是出幾題，課裡用 PLAY_N）：今天的字母 1 題＋複習字母各 1 題，都是 3 選 1（教過的字母不夠才會少）。
 * 泡泡、餵豆豆：每一題的干擾選項另外挑；翻翻牌：3 題都用翻開的那 3 個字母（cards 是牌面，給 FlipMatch）。
 * 3 題的順序：今天的字母先（剛教完，先成功一次），複習的接著。
 */
export function playQs(L: string, reviews: readonly string[], pool: readonly string[], learned: readonly string[], look: PlayLook, rnd: Rnd = Math.random, n = 3): { qs: Question[]; cards: string[] } {
  const targets = uniq([L, ...reviews]).slice(0, Math.max(1, Math.min(3, n)))
  if (look === 'flip') {
    const cards = flipLetters(L, reviews, pool, learned, rnd)
    return { qs: targets.map((X) => letterQ(X, shuf(cards, rnd), look)), cards }
  }
  return { qs: targets.map((X) => letterQ(X, shuf([X, ...others(X, pool, learned, 2, rnd)], rnd), look)), cards: [] }
}

/** 今天的玩法預告（打招呼的時候說）：翻翻牌說 Today: cards!；做出來說 Today: maze!／Today: blocks! */
export function previewLines(look: PlayLook, make: MakeKind): string[] {
  return [...(look === 'flip' ? ['en.preview.cards'] : []), make === 'frame' ? 'en.preview.blocks' : 'en.preview.maze']
}

// ── 做出來 ─────────────────────────────────────────────────

export type MakeKind = 'maze' | 'frame'
export const MAKE_KINDS: readonly MakeKind[] = ['maze', 'frame']
export const MAKE_VARIETY = 'english.make'
/** 作答紀錄的 game（lib/forms.ts 要標成 make） */
export const MAKE_GAME: Record<MakeKind, string> = { maze: 'en-maze', frame: 'en-frame' }
/** 翻翻牌配完的 Tap the C!（lib/forms.ts 要標成 choose） */
export const FLIP_GAME = 'en-flip'
/** 星星挑戰題 */
export const STAR_GAME = 'en-star'

/** 積木框只用直線的字母（設計稿第三節：E、F、H、I、L、T；A～H 裡是 E、F、H） */
export const STRAIGHT = 'EFHILT'

/**
 * 積木框的三個框（純函式）：今天的字母是直線的字母，而且教過的直線字母還有 2 個，才出積木框；不然 null（用字母迷宮）。
 * 三個框的順序打散。E、F 長得像，這裡就是要他分（設計稿的例子就是 E、F、H）
 */
export function frameLetters(L: string, pool: readonly string[], rnd: Rnd = Math.random): string[] | null {
  if (!STRAIGHT.includes(L)) return null
  const rest = shuf(pool.filter((c) => c !== L && STRAIGHT.includes(c)), rnd).slice(0, 2)
  return rest.length < 2 ? null : shuf([L, ...rest], rnd)
}

/** 一條積木（3 × 5 格的框裡，x、y 是左上角，w、h 是寬高；照寫字的順序排） */
export interface Bar {
  x: number
  y: number
  w: number
  h: number
}
export const FRAME_W = 3
export const FRAME_H = 5
/** 直線字母的積木：一條直的、幾條橫的（E 4 條、F 3 條、H 3 條、I 3 條、L 2 條、T 2 條） */
export const FRAME_BARS: Record<string, readonly Bar[]> = {
  E: [{ x: 0, y: 0, w: 1, h: 5 }, { x: 1, y: 0, w: 2, h: 1 }, { x: 1, y: 2, w: 2, h: 1 }, { x: 1, y: 4, w: 2, h: 1 }],
  F: [{ x: 0, y: 0, w: 1, h: 5 }, { x: 1, y: 0, w: 2, h: 1 }, { x: 1, y: 2, w: 2, h: 1 }],
  H: [{ x: 0, y: 0, w: 1, h: 5 }, { x: 2, y: 0, w: 1, h: 5 }, { x: 1, y: 2, w: 1, h: 1 }],
  I: [{ x: 0, y: 0, w: 3, h: 1 }, { x: 1, y: 1, w: 1, h: 3 }, { x: 0, y: 4, w: 3, h: 1 }],
  L: [{ x: 0, y: 0, w: 1, h: 5 }, { x: 1, y: 4, w: 2, h: 1 }],
  T: [{ x: 0, y: 0, w: 3, h: 1 }, { x: 1, y: 1, w: 1, h: 4 }],
}

/** 做出來今天用哪一種（純函式）：積木框出得了就照輪流的，出不了一律字母迷宮 */
export const makeKind = (frame: readonly string[] | null, turn: MakeKind): MakeKind => (frame ? turn : 'maze')

// ── 星星挑戰題 ─────────────────────────────────────────────

/** 星星挑戰題的兩種：小寫找大寫（看 c，Find big C!，3 選 1）、4 選 1（Big C!，4 個大寫） */
export type StarKind = 'case' | 'four'

/**
 * 星星挑戰題（純函式）：今天的字母。教過的字母湊得出 4 選 1 就兩種輪流（rnd），不然只出小寫找大寫；連 3 選 1 都湊不出：null。
 * 大小寫只差大小的字母（C、O、S…）看小寫找大寫太簡單：這些字母 4 選 1 優先。
 * skill 是 stretch: 開頭（不算熟練、不算進度），game en-star，答錯說 Tricky! Let's look together.、手指出答案。
 */
export function starQ(L: string, pool: readonly string[], learned: readonly string[], rnd: Rnd = Math.random): Question | null {
  const four = others(L, pool, learned, 3, rnd)
  const sameShape = 'CKOPSUVWXZ'.includes(L)
  const kind: StarKind | null = four.length >= 3 && (sameShape || rnd() < 0.5) ? 'four' : four.length >= 2 ? 'case' : null
  if (!kind) return null
  const x = L.toLowerCase()
  const opts = kind === 'four' ? [L, ...four] : [L, ...four.slice(0, 2)]
  const ask = kind === 'four' ? `ph.${x}.big` : `en.find.big.${L}`
  return {
    kind: 'big',
    L,
    prompt: [ask],
    answer: L,
    options: shuf(opts, rnd).map((c) => ({ id: c, text: c })),
    skill: kind === 'four' ? `stretch:letter:${L}` : `stretch:case:${L}`,
    yes: [`ph.${x}.sound`],
    echo: [ask],
    game: STAR_GAME,
    miss: ['en.star.miss'],
    ...(kind === 'case' ? { cue: 'little' as const } : {}),
    stretch: true,
  }
}

// ── 小驚喜：剛變成熟練的字母 ───────────────────────────────

/** 這一堂練到的字母裡，剛變成新熟練的第一個（上課前不是熟練、現在是）；沒有：null */
export function newlyKnown(letters: readonly string[], before: Readonly<Record<string, ConceptState>>, after: Readonly<Record<string, ConceptState>>): string | null {
  return letters.find((L) => after[L] === 'mastered' && before[L] !== 'mastered') ?? null
}

/** 字母牆亮起來時放哪些字母：這個字母一定在，再放學校的字母（最多 8 個，照 A～Z） */
export const knowWall = (L: string, school: readonly string[]) => byABC([L, ...uniq(school.filter((c) => c !== L)).slice(0, 7)])

// ── 讀資料庫 ───────────────────────────────────────────────

/** 從作答紀錄算每個大寫字母的狀態、最後一次碰的日子（純函式；家長按過「還不會」的只看那之後的作答，「他會」不算證據） */
export function letterStates(attempts: readonly Attempt[], checks: Readonly<Record<string, Check>> = {}): { states: Record<string, ConceptState>; last: Record<string, string> } {
  const group = conceptReport(attempts, checks).find((g) => g.id === 'letters')
  const states: Record<string, ConceptState> = {}
  for (const v of group?.items ?? []) states[v.concept.slice('letter:'.length)] = v.state
  const last: Record<string, string> = {}
  for (const a of attempts) {
    const m = /^letter:([A-Z])$/.exec(a.skill)
    if (m && (!last[m[1]] || a.date > last[m[1]])) last[m[1]] = a.date
  }
  return { states, last }
}

/** 學校教到的字母（家長區設定；讀不到照預設 A～H） */
export const schoolNow = () => schoolLettersOf(getSettings())

/** 今天要用的：學校的字母、每個字母的狀態（讀不到資料庫：都當沒碰過，照樣上課） */
export async function loadLetterCtx(): Promise<LetterCtx> {
  const school = schoolNow()
  try {
    const atts = await db.attempts.where('station').equals('english').toArray()
    return { school, ...letterStates(atts, allChecks()) }
  } catch {
    return { school, states: {}, last: {} }
  }
}
