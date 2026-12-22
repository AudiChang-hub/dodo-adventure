// 數學課的進度與每一段的題目（純資料，不碰畫面）。家長定的規則（2026-10-31）：
// - 一天一個新數字；同一天再進來就複習；錯很多就隔天重上同一個數字。
// - 10 之後做 1～10 的混合複習，數量可以大一點（11～20 這次不做）。
// 2026-11-02 照 guides/全球幼教指引-3到4歲.md（MA-2、NEXT-1，現況對照 A1）：
// - 1～5 一天一個；5 上完以後要「1～5 的有幾個」熟練（countReady）才開 6，還沒熟練就在 1～5 裡混合複習。不看年齡，看熟練。
// - 寫數字的結果不算進「錯很多隔天重上」（A5：描得好不好不代表數學會不會）。
import { db, getKV, phaseOf, setKV, today, type Attempt } from '../../lib/db'
import { isNew, skill } from '../../lib/adaptive'
import { pick, rand, shuffle } from '../../lib/random'
import { getTodayWorld } from '../../lib/today-world'

export const LAST = 10
/** 先學熟的範圍：1～5 熟練了才開 6 */
export const FIRM = 5
const KV_KEY = 'lesson:math'

/**
 * new：今天的新數字；review：今天上完了又進來（同一個數字再練一次，不換新的）；
 * mix：混著複習教過的數字，每天挑一個當今天的數字（1～10 都上完了，或 1～5 上完了、還在等熟練）
 */
export type Mode = 'new' | 'review' | 'mix'

/**
 * 一堂課的六段（T-174 A2，設計稿第五節的新骨架；每天一樣的順序、每天換的玩法）：
 * 玩著數數（warmup.ts）→ 數數 1 回合、數完問 How many?（學一學）→ 玩一玩 2 題（數字 1 題＋今天的小主題 1 題，topic-plan.ts）
 * → 做出來 1 回合（拿給波波、小火車、種花、積木蓋 N 層、賽跑棋走 N 步輪流，plays.ts）→ 星星挑戰題（答錯不算）→ 寫數字（描兩次，家長要求不縮）。
 * T-147 的五段是 warm、count、give、game、write（PV 2）：give 改名 make、順序換到 game 後面。
 */
export const PARTS = ['warm', 'count', 'game', 'make', 'star', 'write'] as const
export type Part = (typeof PARTS)[number]
/** 進度格式的版本：3 是 T-174 A2 的 PARTS；2 是 T-147 的（partId 是那時候的名字） */
const PV = 3
/** T-147 的段落名字（PV 2 的 partId）對到現在的哪一段 */
const PV2_TO_NOW: Record<string, Part> = { warm: 'warm', count: 'count', give: 'make', game: 'game', write: 'write' }
/** T-147 的五段（PV 2 的 part 是這個的位置） */
const PV2_PARTS = ['warm', 'count', 'give', 'game', 'write'] as const
/** T-147 以前的五段（進度沒有 pv 的時候，part 是這個的位置） */
const OLD_PARTS = ['count', 'give', 'compare', 'write', 'review'] as const
/** 舊的段落在新流程裡對到哪一段（設計稿 3-4 案 A）：比多少、小複習 → 小遊戲；拿給波波 → 做出來；其他同名 */
const OLD_TO_NEW: Record<(typeof OLD_PARTS)[number], Part> = { count: 'count', give: 'make', compare: 'game', write: 'write', review: 'game' }

interface Progress {
  /** 下一個要教的新數字；LAST + 1 表示 1～10 都教過了 */
  next: number
  /** 1～5 熟練過了（開了 6 以後就一直開著，不會因為後來答錯又關掉） */
  firm?: boolean
  /** 今天這一堂：哪一天、今天的數字、哪一種課、上到第幾段（PARTS.length 是上完了） */
  day?: string
  n?: number
  mode?: Mode
  /** 今天這一堂的「教過的最大數字」（1～5 混合複習時是 5） */
  max?: number
  part?: number
  /** 進度格式（PV）；沒有的是 T-147 以前寫的，part 要照 OLD_PARTS 換算 */
  pv?: number
  /** 下一段的名字（PARTS 的一個；上完了是 'done'）：換 PARTS 的時候對得回來 */
  partId?: Part | 'done'
  /** 今天這一堂自己答了幾題、幾題不是一次就對（決定明天要不要重上同一個數字；不含寫數字） */
  asked?: number
  missed?: number
}

export interface Lesson {
  mode: Mode
  /** 今天的數字 */
  n: number
  /** 教過的最大數字（複習、干擾選項只用教過的） */
  max: number
  /** 從第幾段開始（中途離開、同一天再進來：接著上） */
  part: number
  /** 1～5 還沒熟練時，還沒自己答對過的數量（countReady 的 missing）：拿給波波先挑這些（T-172） */
  need?: number[]
}

/** 存著的進度（給 resumePart 換算用的欄位） */
export type SavedPart = Pick<Progress, 'part' | 'pv' | 'partId'>

/**
 * 存著的進度上到第幾段（新 PARTS 的位置，PARTS.length 是上完了）。
 * T-147 以前寫的（沒有 pv）：part 是舊的五段的位置，換成名字再對到新流程（比多少、小複習 → 小遊戲；寫數字 → 寫數字）。
 */
export function resumePart(p: SavedPart): number {
  const at = p.part ?? 0
  if (p.pv === PV) {
    if (p.partId === 'done') return PARTS.length
    const i = p.partId ? PARTS.indexOf(p.partId as Part) : -1
    return i >= 0 ? i : Math.min(Math.max(0, at), PARTS.length)
  }
  // T-147 的進度（PV 2）：照段落的名字對到新骨架（拿給波波 → 做出來）
  if (p.pv === 2) {
    if (p.partId === 'done' || at >= PV2_PARTS.length) return PARTS.length
    const name = p.partId && p.partId in PV2_TO_NOW ? p.partId : PV2_PARTS[Math.max(0, at)]
    return PARTS.indexOf(PV2_TO_NOW[name])
  }
  if (at >= OLD_PARTS.length) return PARTS.length
  return PARTS.indexOf(OLD_TO_NEW[OLD_PARTS[Math.max(0, at)]])
}

let prog: Progress = { next: 1 }

// ── 1～5 熟練了沒（NEXT-1） ─────────────────────────────────

/** 熟練判斷用到的作答欄位 */
export type FirmAttempt = Pick<Attempt, 'skill' | 'options' | 'firstTryCorrect' | 'date' | 'ts' | 'phase'> & Partial<Pick<Attempt, 'heard'>>

/** 1～5 的「有幾個」：小複習的 How many?（count:N）和拿給波波（give:N） */
const FIRM_SKILLS = range(1, FIRM).flatMap((n) => [`count:${n}`, `give:${n}`])

/**
 * 1～5 熟練了沒（guides/全球幼教指引-3到4歲.md 第七章「什麼叫熟練」）：
 * - 只算自己答的、3 選 1 以上的題目（2 選 1 用猜的也有一半；數數那一段每一下都算對，選項是空的，不算）；
 *   波波還沒說完要幾個就點的（heard: false，T-109）是用猜的，也不算。
 * - 最近 10 題至少 8 題第一次就對，而且分布在至少 3 個不同的日子。
 * - 1～5 每一個都至少有一次第一次就答對。
 */
export function countReady(atts: readonly FirmAttempt[]): { ready: boolean; recent: number; right: number; days: number; missing: number[] } {
  const pool = atts
    .filter((a) => phaseOf(a) === 'quiz' && a.heard !== false && a.options.length >= 3 && FIRM_SKILLS.includes(a.skill))
    .sort((x, y) => y.ts - x.ts)
  const last = pool.slice(0, 10)
  const right = last.filter((a) => a.firstTryCorrect).length
  const days = new Set(last.map((a) => a.date)).size
  const missing = range(1, FIRM).filter((n) => !pool.some((a) => a.firstTryCorrect && (a.skill === `count:${n}` || a.skill === `give:${n}`)))
  return { ready: last.length >= 10 && right >= 8 && days >= 3 && missing.length === 0, recent: last.length, right, days, missing }
}

async function firmNow(): Promise<ReturnType<typeof countReady> | null> {
  try {
    return countReady(await db.attempts.where('skill').anyOf(FIRM_SKILLS).toArray())
  } catch {
    return null
  }
}

/** 進教室：決定今天上什麼（同一天沒上完就接著上，上完了就複習） */
export async function openLesson(): Promise<Lesson> {
  prog = await getKV<Progress>(KV_KEY, { next: 1 })
  const d = today()
  const next = Math.min(Math.max(1, prog.next || 1), LAST + 1)
  if (prog.day === d && prog.n && prog.mode) {
    const n = prog.n
    const max = prog.max ?? Math.max(n, Math.min(LAST, next - 1))
    const at = resumePart(prog)
    if (at < PARTS.length) {
      // 舊格式的進度換成新的寫回去（之後 partDone 照新的 PARTS 記）
      if (prog.pv !== PV) {
        prog = { ...prog, pv: PV, part: at, partId: PARTS[at] }
        void setKV(KV_KEY, prog)
      }
      return { mode: prog.mode!, n, max, part: at }
    }
    prog = { ...prog, next, day: d, n, mode: prog.mode === 'new' ? 'review' : prog.mode, max, part: 0, pv: PV, partId: PARTS[0], asked: 0, missed: 0 }
    void setKV(KV_KEY, prog)
    return { mode: prog.mode!, n, max, part: 0 }
  }
  // 1～5 都上過了：熟練了才開 6（開了就一直開著）
  const check = !prog.firm && next > FIRM ? await firmNow() : null
  const firm = !!prog.firm || !!check?.ready
  const waiting = next > FIRM && !firm
  const mode: Mode = next > LAST || waiting ? 'mix' : 'new'
  const max = mode === 'new' ? next : waiting ? FIRM : LAST
  // 混合複習：每天挑一個當今天的數字，不跟上一次一樣
  const n = mode === 'mix' ? pick(range(1, max).filter((x) => x !== prog.n)) : next
  prog = { next, firm, day: d, n, mode, max, part: 0, pv: PV, partId: PARTS[0], asked: 0, missed: 0 }
  void setKV(KV_KEY, prog)
  return { mode, n, max, part: 0, ...(waiting && check?.missing.length ? { need: check.missing } : {}) }
}

/**
 * 數學課現在數到哪裡（T-172，給積木自由蓋「一起數有幾塊」用）：教過的最大數字；1～5 還沒熟練就最多到 5。
 * 還沒上過數學課也至少數到 3（指引 MA-2：3 歲一個一個點數 1～5，從小的數開始）。
 */
export const COUNT_FLOOR = 3
export function countTop(p: { next?: number; firm?: boolean }): number {
  const taught = Math.min(LAST, Math.max(1, p.next || 1) - 1)
  return Math.max(COUNT_FLOOR, p.firm ? taught : Math.min(FIRM, taught))
}
export async function loadCountTop(): Promise<number> {
  try {
    return countTop(await getKV<Progress>(KV_KEY, { next: 1 }))
  } catch {
    return COUNT_FLOOR
  }
}

/** 1～5 熟練過了（openLesson 以後讀；4 歲內容的門要看，./stage4-store.ts） */
export const firmSaved = () => !!prog.firm

/** 一段上完：記下上到哪裡（中途離開再進來就從下一段開始）和這一段的成績 */
export function partDone(part: number, asked: number, missed: number) {
  // 寫數字描得好不好不影響明天上什麼（A5）；星星挑戰題比他的程度難一點，答錯不算（T-174 A2）
  const counted = PARTS[part] === 'write' || PARTS[part] === 'star' ? { asked: 0, missed: 0 } : { asked, missed }
  const at = part + 1
  prog = { ...prog, part: at, pv: PV, partId: at < PARTS.length ? PARTS[at] : 'done', asked: (prog.asked ?? 0) + counted.asked, missed: (prog.missed ?? 0) + counted.missed }
  // 新數字上完了：錯很多（一半以上、至少 3 題）就明天重上同一個數字，不然明天教下一個（5 之後要不要開 6，明天進教室時看熟練）
  if (prog.part! >= PARTS.length && prog.mode === 'new') {
    const again = (prog.missed ?? 0) >= 3 && prog.missed! * 2 >= (prog.asked ?? 0)
    if (!again) prog.next = Math.min(LAST + 1, (prog.n ?? prog.next) + 1)
  }
  return setKV(KV_KEY, prog)
}

// ── 每一段的題目 ───────────────────────────────────────────

export function range(a: number, b: number) {
  return Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i)
}

/** 數數用的東西：恐龍、車子、動物、食物，一回合一種（lines-math-lesson.ts 的 COUNT_NOUNS 每一個都有一句「Let's count the …!」） */
const COUNT_SETS: string[][] = [
  ['t-rex', 'sauropod'],
  ['automobile', 'racing-car', 'bus', 'fire-engine'],
  ['dog-face', 'cat-face', 'rabbit-face', 'baby-chick', 'turtle'],
  ['red-apple', 'strawberry', 'banana', 'cookie'],
]

/**
 * 每一回合用不同的東西。
 * - 有今天的世界（T-127，lib/today-world.ts）：從世界的東西裡挑，k 個盡量不重複（今天在農場就數牛、豬、小雞）。
 * - 沒有（世界關掉）：照舊，第一回合恐龍、第二回合車子…，每天的開頭類別輪著換。
 */
export function countIcons(k: number, date?: Date): string[] {
  const world = getTodayWorld(date)
  if (world) {
    const order = shuffle([...world.things])
    return Array.from({ length: k }, (_, i) => order[i % order.length])
  }
  const start = rand(COUNT_SETS.length)
  return Array.from({ length: k }, (_, i) => pick(COUNT_SETS[(start + i) % COUNT_SETS.length]))
}

export interface CountRound {
  n: number
  icon: string
  /** 波波先示範一次（新的數字，或從來沒數過這麼多） */
  demo: boolean
}

/** 混合複習時「有幾個」挑的數量：開了 6 以後大一點（4～），還在 1～5 時就是 2～5 */
const mixPool = (l: Lesson) => (l.max > FIRM ? range(4, l.max) : range(2, l.max))

/**
 * 數數：一回合（T-174 A2 新骨架，以前兩回合），數完問 How many?（Count.tsx）。
 * 新數字、複習數今天的數字；混合複習數別的數字。從來沒數過這麼多的，波波先示範（示範的那一回合不問 How many?）
 */
export function countRounds(l: Lesson): CountRound[] {
  const [a] = countIcons(1)
  const n = l.mode === 'mix' ? (pick(mixPool(l).filter((x) => x !== l.n)) ?? l.n) : l.n
  return [{ n, icon: a, demo: isNew(`count:${n}`) }]
}

/**
 * 數數時東西怎麼擺（MA-2：先排好再打散）：
 * - 5 個以內、而且這個數量已經熟了：撒開（原本的做法）。
 * - 還沒熟的、或 6 個以上：排好——5 個以內一排；6 個以上第一排 5 個、第二排是多出來的（「5 和 1」的樣子）。
 */
export const lineUp = (n: number, known: boolean) => n > FIRM || !known

export interface GiveRound {
  /** 波波要幾個 */
  n: number
  icon: string
  /** 左邊放幾個可以拿（比要的多 2 個，最多 7 個） */
  supply: number
}

/**
 * 拿給波波：一回合，「Give me three!」孩子把東西一個一個點進盤子、點勾勾交給波波（Give-N，MA-2）。
 * 數量只用 1～5（「拿 N 個」超過 5 是 4 歲的內容）：今天的數字在 5 以內就拿今天的數字，不然從教過的 2～5 挑；
 * 1～5 還沒熟練、有還沒自己答對過的（l.need）就先挑那些（T-172：以前只挑 3～5，give:2 永遠不會自己答，1～5 永遠熟練不了）。
 * 要不要先示範由玩法決定（plays.ts 的 needsGiveDemo）。
 */
export function giveRounds(l: Lesson): GiveRound[] {
  const [icon] = countIcons(1)
  const top = Math.min(FIRM, l.max)
  const need = (l.need ?? []).filter((x) => x >= 2 && x <= top)
  const n = l.mode !== 'mix' && l.n <= FIRM ? l.n : pick(need.length ? need : range(Math.min(2, top), top))
  return [{ n, icon, supply: Math.min(7, n + 2) }]
}

/** 比多少問什麼：多、少、一樣多（T-172：家長說只問「多」很單調） */
export type CompareAsk = 'more' | 'less' | 'same'
export interface CompareQ {
  a: number
  b: number
  ask: CompareAsk
  /** 先由手示範一次（第一次問「多」「少」或「一樣多」，Compare.tsx 的 CompareDemo） */
  teach: boolean
  /** 一樣多：波波泡泡裡的那一堆有幾個（a、b 裡剛好一堆跟它一樣多） */
  ref?: number
  /** 挑戰題：答錯不算（不算進「錯很多隔天重上」，T-172 的一樣多） */
  challenge?: boolean
}

/**
 * 比多少的另一邊：1～cap 裡面離 base 的差距最接近 gap 的（一樣接近的隨便挑一個，三題才不會都一樣）。
 * easy（剛教完的那一題）：只挑至少差兩倍的（2 比 6 比 4 比 8 好分）。前面出過一樣的兩堆就盡量換一個。
 */
const pairKey = (a: number, b: number) => `${Math.min(a, b)}v${Math.max(a, b)}`
function otherSide(base: number, gap: number, cap: number, easy: boolean, used: ReadonlySet<string>) {
  const ratio = (x: number) => Math.max(x, base) / Math.min(x, base)
  const all = range(1, cap).filter((x) => x !== base)
  const cands = shuffle(easy && all.some((x) => ratio(x) >= 2) ? all.filter((x) => ratio(x) >= 2) : all)
  // 跟前一題一模一樣的兩堆排到後面
  const off = (x: number) => Math.abs(Math.abs(x - base) - gap) + (used.has(pairKey(base, x)) ? 0.5 : 0)
  return cands.sort((x, y) => off(x) - off(y))[0] ?? (base > 1 ? 1 : 2)
}

/**
 * 比多少：兩題（T-112：以前三題，換成多寫一次數字），數量差距先大後小。先只問「哪邊比較多」；「多」熟了才問「哪邊比較少」，第一次問「少」前先示範「這邊比較少」。
 * 一邊盡量是今天的數字（數過、寫過的那個數量）；數量不超過開放的範圍（還沒開 6 就在 5 以內）。
 */
/**
 * 比多少只有左右兩堆（MA-5：各國 3～4 歲都是比兩堆），用猜的也有一半會對；所以「多」熟了沒不用一般的熟練度（3 次就算），
 * 要連續 6 次第一次就對（猜中的機會不到 2%）才開始問「少」。
 */
export const COMPARE_STREAK = 6
export const moreFirm = () => skill('compare:more').streak >= COMPARE_STREAK

export function compareQs(l: Lesson): CompareQ[] {
  const moreOk = moreFirm()
  const cap = Math.min(LAST, Math.max(FIRM, l.max))
  const gaps = l.mode === 'mix' ? [3, 1] : [4, 2]
  const asks: CompareQ['ask'][] = moreOk ? ['more', 'less'] : ['more', 'more']
  const taught = new Set<string>()
  const used = new Set<string>()
  return gaps.map((g, i) => {
    const ask = asks[i]
    const key = `compare:${ask}`
    const teach = isNew(key) && !taught.has(key)
    if (teach) taught.add(key)
    // 剛教的那一題差很多
    const gap = teach ? Math.max(g, 4) : g
    const base = l.mode === 'mix' && i > 0 ? 1 + rand(cap) : l.n
    const other = otherSide(base, gap, cap, teach || i === 0, used)
    used.add(pairKey(base, other))
    const pair = shuffle([base, other])
    return { a: pair[0], b: pair[1], ask, teach }
  })
}

/**
 * 寫數字：描幾次（A5，AI 小男生測試 #2）：一律兩次，第二次換一個樣子（Write.tsx 的 LOOKS），每一次描完就慶祝。
 * T-112（家長：「手寫的比例可以多一些」）：新的數字以前只描一次，改成兩次，比多少少一題來換，一堂不變長。
 * T-147 照舊兩次（家長 2026-11-14：描數字也是很重要的練習；一堂太長先縮開場或小遊戲，不縮描數字）。
 * 寫數字不是 3 歲的目標（MA-9），描得好不好不影響明天上什麼（partDone）。
 */
export const writeReps = (_l: Lesson) => 2

export interface ReviewQ {
  kind: 'find' | 'howmany'
  n: number
  options: number[]
  icon: string
}

/** 長得像、同一題不一起出的數字 */
const LOOKALIKE: Record<number, number[]> = { 6: [9], 9: [6], 1: [7], 7: [1] }

/**
 * 干擾的數字：只用教過的（不教不考，家長 2026-11-02；離答案遠一點的優先，一眼分得出來）。
 * 教過的不夠就少一個選項：第一天只教了 1，「Where is one?」只有 1 一個選項，點它就好。
 */
export function distractors(n: number, k: number, max: number): number[] {
  const bad = [n, ...(LOOKALIKE[n] ?? [])]
  const far = (x: number) => Math.abs(x - n) >= 2
  return shuffle(range(1, max).filter((x) => !bad.includes(x)))
    .sort((x, y) => Number(far(y)) - Number(far(x)))
    .slice(0, k)
}

/** 小複習要教過 3 個數字才出（不然選項湊不到 3 個，又不能用還沒教的數字） */
export const REVIEW_FROM = 3

/**
 * 數完問有幾個（T-173 A1，設計稿第五節「學一學」）：最後一回合自己數完，波波不先說「There are three!」，
 * 改問「How many?」，點數字 3 選 1（數到最後一個數字就是有幾個，MA-2；數數本身每一下都算對，不算證據）。
 * 只用教過的數字當選項；教過的不到 3 個（前兩天）湊不到 3 選 1，不問，回傳 null。選項一定有答案。
 */
export function countHowMany(l: Lesson, n: number): number[] | null {
  if (l.max < REVIEW_FROM) return null
  return shuffle([n, ...distractors(n, 2, Math.max(l.max, n))])
}

/**
 * 小複習：兩題。「Where is N?」（找出今天的數字）和「How many?」（數一數、點數字）。一律 3 選 1
 * （AI 小男生測試 #8：2 選 1 用猜的也有一半，會高估程度；熟練只算 3 選 1 以上的題目）。
 * 只教了 1、2 的那兩天：選項湊不到 3 個（不能用還沒教的數字），不出小複習——那兩天的數字「拿給波波」已經考過（index.tsx 跳過這一段）。
 */
export function reviewQs(l: Lesson): ReviewQ[] {
  if (l.max < REVIEW_FROM) return []
  const k = 2
  const [icon] = countIcons(1)
  const pool = l.mode === 'mix' ? mixPool(l) : range(1, l.max)
  const other = l.mode === 'new' ? l.n : pick(pool.filter((x) => x !== l.n)) ?? l.n
  const q = (kind: ReviewQ['kind'], n: number): ReviewQ => ({ kind, n, icon, options: shuffle([n, ...distractors(n, k, l.max)]) })
  return [q('find', l.n), q('howmany', other)]
}

/**
 * 小遊戲（T-147，設計稿 3-1）：比多少和找數字各 1 題，包成遊戲（換皮不換題，3-4 案 A）：
 * - 比多少：「哪艘船的魚多？」兩艘船，skill 照舊 compare:more|less（compareQs 的第一題，第一次問先示範）。
 * - 找數字：「Pop the three!」三顆氣球，skill 照舊 num:N、3 選 1（reviewQs 的 Where is N?）。只教了 1、2 的那兩天湊不到 3 選 1，只有比多少。
 * T-172（ADAPT-5，1～5 裡面換變化）：
 * - 有幾個（How many?，count:N、3 選 1、上面那一堆打散排）放回來，跟船、氣球三種輪兩種（stage4.ts 的 BASE_SETS）。
 * - 比多少：「多」熟了以後（moreFirm）多、少、一樣多輪流問（compareAsks、gameCompare），不再每天都是「多」。
 */
export interface GameQs {
  compare: CompareQ
  find: ReviewQ | null
  howmany: ReviewQ | null
}
/**
 * 小遊戲的比多少今天可以問什麼（T-172，MA-5）：3 歲先會「多」、「少」比較晚，所以「多」熟了（moreFirm）才問「少」和「一樣多」。
 * - 少：指引 MA-5 列在 3 歲的目標裡（只是比「多」晚），所以是一般題，照常算熟練、答錯照常算。
 * - 一樣多：3 歲的目標沒有列（4 歲才「用數的來比」），所以是挑戰題：答錯不算，只有 1～3 個、另一堆差兩倍以上，一眼看得出來。
 */
export const compareAsks = (): CompareAsk[] => (moreFirm() ? ['more', 'less', 'same'] : ['more'])
/** 一樣多的那一堆最多幾個（MA-1：3 歲一眼看得出 1～3 個） */
export const SAME_TOP = 3

/** 小遊戲的「少」「一樣多」：只有一題，差很多（至少差兩倍，MA-5 的 3 歲目標：2 比 6），不出差 1 的 */
function gameCompare(l: Lesson, ask: 'less' | 'same'): CompareQ {
  const cap = Math.min(LAST, Math.max(FIRM, l.max))
  const teach = isNew(`compare:${ask}`)
  if (ask === 'less') {
    const base = l.mode === 'mix' ? 1 + rand(Math.min(cap, FIRM)) : l.n
    const pair = shuffle([base, otherSide(base, 4, cap, true, new Set())])
    return { a: pair[0], b: pair[1], ask, teach }
  }
  const ref = 1 + rand(SAME_TOP)
  const pair = shuffle([ref, otherSide(ref, 3, cap, true, new Set())])
  return { a: pair[0], b: pair[1], ask, teach, ref, challenge: true }
}

/** ask：今天問什麼（index.tsx 用 lib/variety.ts 輪流挑）；沒給就從 compareAsks() 隨便挑；「多」還沒熟一律問多 */
export function gameQs(l: Lesson, ask?: CompareAsk): GameQs {
  const cq = compareQs(l)
  const rq = reviewQs(l)
  const asks = compareAsks()
  const a = ask && asks.includes(ask) ? ask : pick(asks) ?? 'more'
  return {
    compare: a === 'more' ? cq[0] : gameCompare(l, a),
    find: rq.find((q) => q.kind === 'find') ?? null,
    howmany: rq.find((q) => q.kind === 'howmany') ?? null,
  }
}

/**
 * 有幾個的那一堆打散排（T-172，MA-2：先排好再打散；ADAPT-5：會了就換樣子）：
 * 5 欄 × 2 列的格子隨便挑 n 格，每一個在格子裡再歪一點，不會疊在一起、不會超出那一塊。
 * aspect 是那一塊的寬／高（math.css 的 .ma-pile 是 1.9）。回傳每一個的中心（x 是寬的百分比、y 是高的百分比）和邊長（寬的百分比）。
 */
export const PILE_COLS = 5
export const PILE_ROWS = 2
export const PILE_ASPECT = 1.9
export function pilePos(n: number, rnd: () => number = Math.random, aspect = PILE_ASPECT): { x: number; y: number; size: number }[] {
  const cols = Math.max(PILE_COLS, Math.ceil(n / PILE_ROWS))
  const cw = 100 / cols
  const ch = 100 / PILE_ROWS
  const size = Math.min(cw, ch / aspect) * 0.72
  const cells = range(0, cols * PILE_ROWS - 1)
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1)) % (i + 1)
    ;[cells[i], cells[j]] = [cells[j], cells[i]]
  }
  // 格子裡可以歪的範圍：格子剩下的空間的八成，相鄰兩格的東西不會碰到
  const jx = ((cw - size) / 2) * 0.8
  const jy = ((ch - size * aspect) / 2) * 0.8
  return cells.slice(0, n).map((c) => ({
    x: ((c % cols) + 0.5) * cw + (rnd() - 0.5) * 2 * jx,
    y: (Math.floor(c / cols) + 0.5) * ch + (rnd() - 0.5) * 2 * jy,
    size,
  }))
}

// ── 星星挑戰題（T-174 A2，設計稿 2-5）──────────────────────
// 每堂一題，比他的程度難一點，但只出 3 歲範圍裡的樣子（ADAPT-5 第 3 步）：5 個打散的數一數、4 選 1 找數字。
// 答錯不記進熟練、不影響明天上什麼（skill 是 stretch: 開頭，partDone 也不算這一段）。

export interface StarQ {
  kind: 'find4' | 'count5'
  n: number
  options: number[]
  icon: string
}

/** 今天的挑戰題；教過的數字不到 4 個（湊不出 4 選 1）就沒有 */
export function starQ(l: Lesson, rnd: () => number = Math.random): StarQ | null {
  const top = Math.min(FIRM, l.max)
  if (top < 4) return null
  const [icon] = countIcons(1)
  if (top >= 5 && rnd() < 0.5) return { kind: 'count5', n: 5, options: shuffle([5, ...distractors(5, 3, top)]), icon }
  const n = 1 + Math.floor(rnd() * top)
  return { kind: 'find4', n, options: shuffle([n, ...distractors(n, 3, top)]), icon }
}

/** 這一堂有沒有星星挑戰題（T-197）：今天是出挑戰題的日子（../star-day.ts，隔天一次），而且教過的數字湊得出 4 選 1 */
export const hasStar = (l: Pick<Lesson, 'max'>, starOn: boolean) => starOn && Math.min(FIRM, l.max) >= 4

/**
 * 下一段要上第幾段（T-197）：沒有挑戰題的那一堂跳過 star（不停在空白的畫面等大箭頭）。
 * from 是本來要上的那一段（PARTS 的位置，PARTS.length 是上完了）
 */
export const skipStar = (from: number, star: boolean) => (!star && PARTS[from] === 'star' ? from + 1 : from)

/** 挑戰題的 skill：stretch: 開頭，只用來決定什麼時候加深（不算新熟練、不算 countReady） */
export const starSkill = (q: StarQ) => (q.kind === 'find4' ? `stretch:num:${q.n}` : `stretch:count:${q.n}`)

/** 今天上的數字（恐龍朋友圖鑑的數字印章用，T-203）：今天還沒開過數學課是 null */
export async function todayNumber(d = today()): Promise<number | null> {
  const p = await getKV<Progress | null>(KV_KEY, null).catch(() => null)
  return p && p.day === d && typeof p.n === 'number' ? p.n : null
}
