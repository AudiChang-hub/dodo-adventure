// 英文課的進度（家長定的規則，跟學校一樣）：
// - 一天一個新字母。孩子認得 A、B 但還不熟，所以從 A 開始；家長區有填孩子的英文名字（只存在裝置本機）的新帳號，名字裡的字母先上（A12）。
// - 同一天再進來：今天上完了就複習今天的字母（不往下走）；還沒上完（中途離開）就從離開的那一段接著上（T-95），
//   已經做過的段落不再來一次，描字大寫描過了就只描小寫。複習也一樣：複習到一半離開，同一天回來從離開的那一段接著複習（T-116）。
//   題目都做完了、還沒跟恐龍說完晚安就離開（慶祝、晚安道別的時候按返回）：同一天回來直接回到晚安道別（T-122），
//   回去過一次就清掉，再進來才是從頭複習。
// - 上完、而且字母題沒有錯很多：隔天換下一個字母；錯很多、或沒上完就離開：隔天重上同一個字母。
//   找圖的題目（kind word）是練習，不算進錯很多；描字也不算（A5）。T-147 以前是「哪個字是 A 開頭」（A6：音素要到 4～5 歲才穩），
//   家長 2026-11-14 改成聽字找圖（Where's the apple?，skill enword:apple）。舊進度 answers 裡的 word 題照樣讀得進來、一樣不算。
// - 一輪上完之後從頭再來一輪（複習）。
// - T-174 A3（設計稿第三節）：學校教到的字母（家長區設定，預設 A～H）還有沒熟練的，就輪流當今天的字母（./today-plan.ts）；
//   那幾天 idx 不往下走，都熟練了才照原本的順序（idx、seq）接著上。今天的字母記在 L（沒有 L 的舊進度：seq[idx]）。
//   一堂的骨架換成：認字母（含打招呼）→ 描字 → 單字 → 玩一玩 3 題 → 做出來 → 寫寫看（PV 2；星星挑戰題 T-203 拿掉）。
// 存在 IndexedDB 的 kv（key: lesson.english），跟其他進度一樣會備份；作答紀錄另外照常寫（lib/record.ts）。
import { getKV, setKV, today } from '../../lib/db'
import { getChildName } from '../../lib/child-name'
import { ORDER, orderFor } from './data'

export const KV_KEY = 'lesson.english'

export interface EnglishProgress {
  /** 現在這個字母在 seq 的位置 */
  idx: number
  /** 這一輪的字母順序。舊的進度沒有這一欄：照 A→Z（平板上已經上到一半的不會換順序） */
  seq?: string
  /** 上一次上這一課是哪一天 */
  date: string
  /** 那一天有沒有上完（叫過 onDone） */
  done: boolean
  /** 那一天上完時，字母題第一次就答對的比例夠不夠（不夠：隔天重上） */
  good: boolean
  /**
   * 走到哪一段、描字到第幾輪（同一天回來從這裡接著上；舊的進度沒有這兩欄）。
   * done 是 true 時是「複習」走到哪裡（T-116：以前複習不記，複習到一半離開，回來又從 Let's practice 重來）
   */
  stage?: LessonStage
  round?: number
  /** 選擇題已經答完的那幾題（round＝答完幾題；同一天回來從下一題接著問，最後一起算隔天重不重上，T-104） */
  answers?: QuizResult[]
  // ── T-174 A3 加的欄位（只加不刪；舊的進度沒有這幾欄）──
  /** 進度格式：2 是 A3 的骨架（stage 是 LessonStage 的名字）；沒有的是 T-147 的五段（stage 照 OLD_TO_NEW 換算） */
  pv?: number
  /** 今天的字母（學校的字母輪流時不是 seq[idx]）；沒有：seq[idx] */
  L?: string
  /** 今天帶的複習字母 */
  reviews?: string[]
  /** 玩一玩 3 題的結果（玩一玩做完以後留著，上完時算隔天重不重上） */
  rs?: QuizResult[]
  /** 字母迷宮的大小（0～3：3×3、4×3、4×4、5×4；跨天留著） */
  mz?: number
}

/**
 * 英文課的段落（index.tsx 的 STEPS，T-174 A3 的骨架）；end：題目都做完了、還沒說完晚安（T-122）。
 * 打招呼（今天的字母、今天的玩法預告）放在認字母的開頭，同一段。
 */
export type LessonStage = 'meet' | 'trace' | 'words' | 'play' | 'make' | 'write' | 'end'
/** 舊的進度（沒有 pv）存的段落名字：T-147 的 meet、trace、words、write、quiz、end */
export type OldStage = 'meet' | 'trace' | 'words' | 'write' | 'quiz' | 'end'
/** 進度格式的版本（A3 的骨架） */
export const PV = 2
/**
 * T-147 的段落對到 A3 的哪一段：寫寫看原本在選擇題前面，現在在最後，所以停在寫寫看（單字做完了）的從玩一玩接著上；
 * 停在選擇題的也從玩一玩開始（題目換了，舊的答案不帶過來；寫寫看之後會再寫一次）
 */
const OLD_TO_NEW: Record<OldStage, LessonStage> = { meet: 'meet', trace: 'trace', words: 'words', write: 'play', quiz: 'play', end: 'end' }
/** 一堂的段落順序（每天一樣，T-174 A3 設計稿 2-4）：寫寫看在最後（描字不縮） */
export const LESSON_STEPS = ['meet', 'trace', 'words', 'play', 'make', 'write'] as const
export const STAGES: readonly LessonStage[] = [...LESSON_STEPS, 'end']

/**
 * 存著的段落換成 A3 的段落（同一天回來接著上用）：pv 2 照名字；舊的（沒有 pv）照 OLD_TO_NEW，換了段落的從那一段的第 0 輪開始。
 * 認不得的名字：null（從頭上）
 */
export function resumeStage(p: Pick<EnglishProgress, 'stage' | 'round' | 'pv'>): { stage: LessonStage; round: number; same: boolean } | null {
  const st = p.stage as string | undefined
  if (!st) return null
  // 停在星星挑戰題的（T-203 拿掉，家長 2026-12-22）：接著上寫寫看
  if (p.pv === PV && st === 'star') return { stage: 'write', round: 0, same: false }
  if (p.pv === PV) return (STAGES as readonly string[]).includes(st) ? { stage: st as LessonStage, round: p.round ?? 0, same: true } : null
  const to = OLD_TO_NEW[st as OldStage]
  if (!to) return null
  const same = to === st
  return { stage: to, round: same ? (p.round ?? 0) : 0, same }
}

/** 新帳號的字母順序：孩子的英文名字（家長區填的，只存在裝置本機，lib/child-name.ts）裡的字母先，沒填就 A→Z */
export const nameOrder = () => orderFor(getChildName().en)

/** 錯很多：第一次就答對的不到一半 */
export const goodEnough = (right: number, total: number) => total === 0 || right / total >= 0.5

/** 一題的結果（Quiz 回傳） */
export interface QuizResult {
  /** word：聽字找圖（T-147 以前是找開頭音的圖；兩種都不算進隔天重不重上） */
  kind: 'big' | 'little' | 'word'
  first: boolean
  /** 點下去的時候題目的關鍵字念完了沒（T-109）；false 是用猜的。舊的進度沒有這一欄，當作聽完了 */
  heard?: boolean
}

/**
 * 決定隔天重不重上：只算字母題（大寫、小寫、複習的字母），找圖的題目不算（聽字找圖、舊進度的開頭音題）；
 * 沒聽完就點的（猜的，T-109）不算對、也不算錯
 */
export function lessonGood(rs: QuizResult[]) {
  const letters = rs.filter((r) => r.kind !== 'word' && r.heard !== false)
  return goodEnough(letters.filter((r) => r.first).length, letters.length)
}

export interface TodayPlan {
  /** 原本的順序走到哪裡（學校的字母輪流的日子不往下走） */
  idx: number
  /** 這一輪的字母順序 */
  seq: string
  /** 今天已經上完一次，這次是複習 */
  review: boolean
  /** 昨天（或之前）錯很多、沒上完，今天重上同一個字母 */
  repeat: boolean
  /** 今天中途離開過（上課或複習）：從這一段（描字從第幾輪）接著上 */
  resume?: { stage: LessonStage; round: number; answers?: QuizResult[] }
  // ── T-174 A3 ──
  /** 今天的字母（./today-plan.ts 的 chooseToday 填；沒有：seq[idx]） */
  L?: string
  /** 今天是學校的字母輪流（idx 不往下走） */
  school?: boolean
  /** 今天帶的 2 個複習字母 */
  reviews?: string[]
  /** 同一天回來：玩一玩已經做完的結果（算隔天重不重上） */
  rs?: QuizResult[]
  /** 字母迷宮的大小（0～3） */
  mz?: number
}

/** 今天的字母（大寫）：有 L 用 L，沒有就是原本的順序 seq[idx] */
export const todayL = (p: Pick<TodayPlan, 'L' | 'idx' | 'seq'>) => p.L ?? p.seq[Math.max(0, Math.min(p.seq.length - 1, p.idx))]
/**
 * 字母遊戲時間（Play.tsx）的「學過的字母」：原本的順序 idx 以前的，加上今天的字母（今天上完了才進得來）。
 * 學校的字母輪流的日子 seq[idx] 還沒上過，不算；今天的字母是 L
 */
export function playLearned(p: Pick<TodayPlan, 'L' | 'idx' | 'seq'>): string[] {
  const L = todayL(p)
  const before = [...p.seq.slice(0, Math.max(0, p.idx))]
  return before.includes(L) ? before : [...before, L]
}

/** 存著的進度的今天的字母 */
export const savedL = (p: Pick<EnglishProgress, 'L' | 'idx' | 'seq'>) => p.L ?? (p.seq ?? ORDER)[p.idx]

/** 進課的時候決定今天上哪一個字母（不寫入；上完或離開時才寫）。fresh：新帳號的順序（測試用，預設照名字） */
export function planFor(p: EnglishProgress | null, d = today(), fresh = nameOrder()): TodayPlan {
  if (!p) return { idx: 0, seq: fresh, review: false, repeat: false }
  const seq = p.seq ?? ORDER
  const mz = typeof p.mz === 'number' ? { mz: p.mz } : {}
  if (p.date === d) {
    // 上完了的那一天也看 stage：那是複習走到哪裡（T-116）。舊的段落名字換成 A3 的（resumeStage）
    const at = resumeStage(p)
    const resume =
      at && at.stage !== 'meet'
        ? { stage: at.stage, round: at.round, ...(at.stage === 'play' && at.same && p.answers?.length ? { answers: p.answers } : {}) }
        : undefined
    const keep = { ...(p.L ? { L: p.L } : {}), ...(p.reviews?.length ? { reviews: p.reviews } : {}), ...(p.rs?.length ? { rs: p.rs } : {}), ...mz }
    return { idx: p.idx, seq, review: p.done, repeat: false, ...(resume ? { resume } : {}), ...keep }
  }
  // 學校的字母輪流的那一天（L 不是 seq[idx]）原本的順序不往下走：./today-plan.ts 的 chooseToday 會照 idx 接著用
  if (p.done && p.good) return { idx: (p.idx + 1) % seq.length, seq, review: false, repeat: false, ...mz }
  return { idx: p.idx, seq, review: false, repeat: true, ...mz }
}

/** 首頁入口的一堂（T-210）：上 L 這個字母，從頭上、不重上也不複習；idx、seq 只拿來看以前上過哪些字母（不寫回去） */
export function freePlan(p: EnglishProgress | null, x: { L: string; mz: number }, d = today()): TodayPlan {
  const { idx, seq } = planFor(p, d)
  return { idx, seq, review: false, repeat: false, L: x.L, school: x.L !== seq[idx], mz: x.mz }
}

export const loadProgress = () => getKV<EnglishProgress | null>(KV_KEY, null)

/**
 * 進課就記下「今天上這個字母」（還沒上完）：中途離開，隔天重上同一個字母。
 * 今天已經上完的（複習）不改，免得複習沒上完把「上完了」蓋掉。
 */
export async function markStarted(plan: TodayPlan, d = today()) {
  const rec = startedRecord(plan, plan.review ? await loadProgress() : null, d)
  if (rec) await setKV(KV_KEY, rec)
}

/**
 * markStarted 要寫的進度（純函式，單元測試用）；null：不用寫。
 * 回到晚安道別（resume 是 end，T-122）的那一次把 end 清掉：再出去、再進來是從頭複習。
 */
export function startedRecord(plan: TodayPlan, old: EnglishProgress | null, d = today()): EnglishProgress | null {
  const r = plan.resume
  const at = r && r.stage !== 'end' ? { stage: r.stage, round: r.round, ...(r.answers ? { answers: r.answers } : {}), ...(plan.rs?.length ? { rs: plan.rs } : {}) } : {}
  if (plan.review) {
    // 複習：「今天上完了」和好不好照舊，只記複習走到哪裡（T-116）
    if (!old || old.date !== d || !old.done || old.idx !== plan.idx) return null
    const rest: EnglishProgress = { ...old }
    delete rest.stage
    delete rest.round
    delete rest.answers
    delete rest.rs
    return { ...rest, ...at, pv: PV }
  }
  return { idx: plan.idx, seq: plan.seq, date: d, done: false, good: false, pv: PV, ...a3(plan), ...at }
}

/** 要一起存的 A3 欄位（今天的字母、複習字母、迷宮大小） */
function a3(plan: TodayPlan): Partial<EnglishProgress> {
  return { ...(plan.L ? { L: plan.L } : {}), ...(plan.reviews?.length ? { reviews: plan.reviews } : {}), ...(typeof plan.mz === 'number' ? { mz: plan.mz } : {}) }
}

/**
 * 走到下一段（描字的下一輪、選擇題答完一題）時記下來：中途離開，同一天回來從這裡接著上。
 * 複習也記（T-116），「今天上完了」和好不好不動；複習上完時 markDone 會把這幾欄清掉，再進來又是從頭複習。
 */
export async function markStage(plan: TodayPlan, stage: LessonStage, round = 0, answers?: QuizResult[], d = today(), extra: Partial<EnglishProgress> = {}) {
  const old = await loadProgress()
  if (!old || old.date !== d || old.done !== plan.review || old.idx !== plan.idx) return
  const rest: EnglishProgress = { ...old }
  delete rest.answers
  await setKV(KV_KEY, { ...rest, ...extra, stage, round, pv: PV, ...(answers?.length ? { answers } : {}) } satisfies EnglishProgress)
}

/** 上完：記下錯得多不多（複習那一次只會把「好」改得更好，不會因為複習錯了就讓今天的字母不算） */
export async function markDone(plan: TodayPlan, good: boolean, d = today(), extra: Partial<EnglishProgress> = {}) {
  await setKV(KV_KEY, { ...doneRecord(plan, good, await loadProgress(), d), ...extra })
}

/**
 * markDone 要寫的進度（純函式，單元測試用）。stage 記成 end：還沒跟恐龍說完晚安（T-122，盲測 ca0d1e1 英文 seed 2：
 * 慶祝的時候按返回，這堂算上完了，同一天回來變成從 Let's practice 開始的複習）；同一天回來直接回到晚安道別。
 */
export function doneRecord(plan: TodayPlan, good: boolean, old: EnglishProgress | null, d = today()): EnglishProgress {
  const keep = plan.review && old?.date === d && old.done && old.good
  // 迷宮大小跨天留著（這一堂沒帶就照舊的）
  const mz = typeof plan.mz === 'number' ? plan.mz : old?.mz
  return { idx: plan.idx, seq: plan.seq, date: d, done: true, good: !!keep || good, stage: 'end', pv: PV, ...a3(plan), ...(typeof mz === 'number' ? { mz } : {}) }
}
