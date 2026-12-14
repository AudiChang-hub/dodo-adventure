// 新的熟練（T-173 A1，設計稿 2-2 節、一頁結論表 ①～⑥；家長 2026-12-14 選案 A）。
// A1 只在家長區「試算」：給家長對照兩週，孩子端的開放、進度、複習照舊用 readiness.mastery／countReady／adaptive 的盒子。
// 純函式，從作答紀錄算，不另外存狀態；單元測試在 scripts/test-concept.ts。
//
// 每一個概念（lib/forms.ts：一個大寫字母、一個數量、一個數字、找一樣的字的一級）分開算：
//   ① 聽完才算：題目念完以前點的不寫作答紀錄（lib/listen-gate.ts）；舊紀錄 heard: false 的也不算。
//   ② 換個樣子還會：至少 MIN_FORMS 種不同玩法第一次就答對過（家裡的「他會」算一種）。
//   ③ 做得出來：字母、數量要有一種是做出來的（拿、坐火車、種花、家裡）；數字的樣子、中文找一樣的字不用。
//   ④ 夠穩：能算的最近 WINDOW 次，至少 NEED 次第一次就對，分在 MIN_DAYS 天以上。
//   ⑤ 隔幾天還會：有一次是隔 GAP_DAYS 天以上沒碰、再出還第一次就對。
// 能算的作答：自己答的（不是教學卡、一起做、手指著答案）、點選要 3 選 1 以上、星星挑戰題不算、遊戲角不算。
// 狀態：見過（教過、還沒有能算的）→ 練習中 → 快會了（只差一項；或舊規則熟練過，家長決定第 3 題）→ 熟練。
import { isLed, phaseOf, type Attempt } from './db'
import { choicesOf } from './heard'
import { HOME_FORM, conceptOf, conceptOfSkill, formOf, needsMake, type Form } from './forms'
import { mastery } from './readiness'
import { afterChecks, type Check } from './parent-check'

/** 開關：A1 只給家長區試算；A3 接管時孩子端才讀（改 false 家長區就不顯示試算） */
export const CONCEPT_ON = true

// ── 設計值（之後看實際資料調）──
/** 看最近幾次能算的 */
export const WINDOW = 6
/** 其中至少幾次第一次就對 */
export const NEED = 5
/** 分在幾天以上 */
export const MIN_DAYS = 3
/** 隔幾天沒碰、再出還對，才算記得住 */
export const GAP_DAYS = 2
/** 至少幾種玩法答對過 */
export const MIN_FORMS = 2
/** 點選至少幾選一 */
export const MIN_OPTIONS = 3

export type ConceptState = 'none' | 'seen' | 'practice' | 'almost' | 'mastered'

export const STATE_NAME: Record<ConceptState, string> = { none: '還沒上過', seen: '見過', practice: '練習中', almost: '快會了', mastered: '熟練' }

/** 一筆證據 */
export interface Evidence {
  concept: string
  form: Form
  ok: boolean
  date: string
  ts: number
}

export interface ConceptView {
  concept: string
  state: ConceptState
  /** 還差什麼（家長看的話）；熟練時是空的 */
  lacks: string[]
  /** 第一次就答對過的玩法（家長看的名字） */
  forms: string[]
  /** 最近 WINDOW 次能算的：幾次、對幾次、分在幾天 */
  recent: number
  right: number
  days: number
  retained: boolean
  made: boolean
  /** 舊規則（readiness.mastery）熟練過：至少算「快會了」 */
  old: boolean
}

const dayNo = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000)
}

const dateOf = (ts: number) => {
  const d = new Date(ts)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 這一筆能不能拿來判斷新的熟練（概念、玩法另外看） */
export function countable(a: Pick<Attempt, 'phase' | 'options' | 'skill' | 'heard' | 'metrics' | 'game' | 'station'>): boolean {
  const f = formOf(a)
  if (!f || phaseOf(a as Attempt) !== 'quiz' || a.heard === false || isLed(a)) return false
  // 星星挑戰題（A2 才有；比多少的「一樣多」挑戰題已經有 metrics.challenge）不算
  if (a.metrics?.challenge || a.metrics?.stretch) return false
  if (f.kind === 'choose') return choicesOf({ skill: a.skill, options: a.options ?? [] }) >= MIN_OPTIONS
  return true
}

/** 作答紀錄 → 每個概念的證據（能算的）和碰過的日子（教學卡、一起做也算碰過） */
export function collect(attempts: readonly Attempt[]): { evidence: Map<string, Evidence[]>; touched: Map<string, Attempt[]> } {
  const evidence = new Map<string, Evidence[]>()
  const touched = new Map<string, Attempt[]>()
  for (const a of [...attempts].sort((x, y) => x.ts - y.ts)) {
    const c = conceptOf(a)
    if (!c) continue
    touched.set(c, [...(touched.get(c) ?? []), a])
    if (!countable(a)) continue
    evidence.set(c, [...(evidence.get(c) ?? []), { concept: c, form: formOf(a)!, ok: a.firstTryCorrect, date: a.date, ts: a.ts }])
  }
  return { evidence, touched }
}

/** 家裡的證據：家長按「他會」的技能（parent-check 的 check:learned）→ 那個概念多一種玩法（也算做出來） */
export function homeEvidence(checks: Readonly<Record<string, Check>>): Map<string, Evidence[]> {
  const out = new Map<string, Evidence[]>()
  for (const [skill, c] of Object.entries(checks)) {
    if (!c?.ok) continue
    const concept = conceptOfSkill(skill)
    if (!concept) continue
    out.set(concept, [...(out.get(concept) ?? []), { concept, form: HOME_FORM, ok: true, date: dateOf(c.at), ts: c.at }])
  }
  return out
}

/**
 * 一個概念的狀態。app：課裡能算的證據；home：家裡的證據；touched：這個概念所有的作答（含教學卡，算「碰過」）；
 * old：舊規則熟練過（至少「快會了」）。
 */
export function conceptState(concept: string, app: readonly Evidence[], home: readonly Evidence[], touched: readonly Pick<Attempt, 'date' | 'ts' | 'phase'>[], old = false): ConceptView {
  const sorted = [...app].sort((x, y) => x.ts - y.ts)
  const last = sorted.slice(-WINDOW)
  const right = last.filter((e) => e.ok).length
  const days = new Set(last.map((e) => e.date)).size
  // ⑤ 隔幾天還會：這一次之前最近一次碰（不同天）是 GAP_DAYS 天以前，這一次還是第一次就對
  const seenDays = [...new Set(touched.map((a) => a.date))].sort()
  const retained = sorted.some((e) => {
    if (!e.ok) return false
    const prev = seenDays.filter((d) => d < e.date).pop()
    return !!prev && dayNo(e.date) - dayNo(prev) >= GAP_DAYS
  })
  const good = [...sorted, ...home].filter((e) => e.ok)
  const forms = [...new Map(good.map((e) => [e.form.id, e.form.name])).values()]
  const made = !needsMake(concept) || good.some((e) => e.form.kind === 'make')

  const lacks: string[] = []
  if (last.length < WINDOW) lacks.push(`能算的只有 ${last.length} 次（要最近 ${WINDOW} 次）`)
  else if (right < NEED) lacks.push(`最近 ${WINDOW} 次對 ${right} 次（要 ${NEED} 次）`)
  if (days < MIN_DAYS) lacks.push(`分在 ${days} 天（要 ${MIN_DAYS} 天）`)
  if (!retained) lacks.push(`還沒有隔 ${GAP_DAYS} 天再答對`)
  if (forms.length < MIN_FORMS) lacks.push(`答對過 ${forms.length} 種玩法（要 ${MIN_FORMS} 種）`)
  if (!made) lacks.push('還沒有自己做出來（拿、蓋、在家裡）')

  const state: ConceptState = !lacks.length
    ? 'mastered'
    : old
      ? 'almost'
      : !sorted.length && !home.length
        ? touched.length
          ? 'seen'
          : 'none'
        : lacks.length === 1
          ? 'almost'
          : 'practice'
  return { concept, state, lacks, forms, recent: last.length, right, days, retained, made, old }
}

/** 舊規則（readiness.mastery）用到的技能：字母 letter:C；數量看「有幾個」或「拿 N 個」其中一個熟練；數字 num:N；找一樣的字照級數 */
function oldMastered(attempts: readonly Attempt[], concept: string): boolean {
  const [kind, v] = concept.split(':')
  if (kind === 'letter') return mastery(attempts, `letter:${v}`).ok
  if (kind === 'qty') return mastery(attempts, `count:${v}`).ok || mastery(attempts, `give:${v}`).ok
  if (kind === 'num') return mastery(attempts, `num:${v}`).ok
  if (kind === 'zhsame') {
    const lv = Number(v)
    const mine = attempts.filter((a) => a.skill.startsWith('zhglyph:') && a.level === lv).map((a) => ({ ...a, skill: concept }))
    return mine.length > 0 && mastery(mine, concept).ok
  }
  return false
}

export interface ConceptGroup {
  id: 'letters' | 'qty' | 'num' | 'zhsame' | 'compare' | 'pos' | 'size' | 'shape'
  title: string
  /** 一句話：這一科的概念要什麼 */
  rule: string
  items: ConceptView[]
}

const range = (a: number, b: number) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i)

/** 學校先教的字母（設計稿第三節：家長區可以填，預設 A～H；A3 才做填的地方） */
export const SCHOOL_LETTERS = [...'ABCDEFGH']

/**
 * 家長區的試算：四組概念的狀態。家長按過「還不會」的技能只看那之後的作答（照 T-109），「他會」算家裡的證據。
 * 一定列出：A～H、數量 1～5、數字 1～5、找一樣的字第 2～3 級；其他的有作答才列（例如上到 T 的字母、開了 6 以後的數量）。
 */
export function conceptReport(all: readonly Attempt[], checks: Readonly<Record<string, Check>> = {}): ConceptGroup[] {
  const attempts = afterChecks(all, checks)
  const { evidence, touched } = collect(attempts)
  const home = homeEvidence(checks)
  const view = (c: string) => conceptState(c, evidence.get(c) ?? [], home.get(c) ?? [], touched.get(c) ?? [], oldMastered(attempts, c))
  const has = (c: string) => touched.has(c) || home.has(c)
  const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].filter((L) => SCHOOL_LETTERS.includes(L) || has(`letter:${L}`))
  const nums = (kind: string) => range(1, 10).filter((n) => n <= 5 || has(`${kind}:${n}`))
  // 找一樣的字第 1 級是 2 選 1（只當練習，永遠不算證據），不列；第 4 級是 4 歲的門開了才有
  const levels = [2, 3, 4].filter((l) => l <= 3 || has(`zhsame:${l}`))
  const topicList = (cs: readonly string[], always: number) => cs.filter((c, i) => i < always || has(c)).map(view)
  return [
    { id: 'letters', title: '英文：大寫字母', rule: '兩種玩法答對過，其中一種是自己找出來或做出來（字母迷宮、積木框在下一批才有；家裡指認也算）', items: letters.map((L) => view(`letter:${L}`)) },
    { id: 'qty', title: '數學：數量（有幾個）', rule: '兩種玩法答對過，其中一種是做出來（拿給波波、小火車、種花、積木蓋 N 層、賽跑棋走 N 步、家裡）', items: nums('qty').map((n) => view(`qty:${n}`)) },
    { id: 'num', title: '數學：數字的樣子', rule: '兩種玩法答對過（找數字的卡片和氣球算同一種；翻翻牌、數字小迷宮在下一批才有）', items: nums('num').map((n) => view(`num:${n}`)) },
    { id: 'zhsame', title: '中文：找一樣的字（每一級）', rule: '兩種玩法答對過（字卡；翻翻牌、迷宮在下一批才有）。只比字的樣子，不考認字', items: levels.map((l) => view(`zhsame:${l}`)) },
    // T-174 A2 數學小主題：一直列著前面幾個詞，後開的（一樣多、前後、長短高矮）有作答才列
    { id: 'compare', title: '數學：比一比', rule: '兩種玩法答對過，其中一種是做出來（積木比一比、家裡）；比多少的船是 2 選 1，只當練習', items: topicList(['compare:more', 'compare:less', 'compare:same'], 2) },
    { id: 'pos', title: '數學：位置', rule: '兩種玩法答對過，其中一種是放放看（做出來）或家裡；上面、下面、裡面都熟練了才開前面、後面', items: topicList(['pos:on', 'pos:under', 'pos:in', 'pos:front', 'pos:behind'], 3) },
    { id: 'size', title: '數學：大小、長短、高矮', rule: '兩種玩法答對過，其中一種是做出來（收拾大小、排長長、家裡）；大小到快會了才開長短，長短到快會了才開高矮', items: topicList(['size:big', 'size:small', 'len:long', 'len:short', 'len:tall', 'len:low'], 2) },
    { id: 'shape', title: '數學：形狀', rule: '兩種玩法答對過，其中一種是撿形狀（做出來）或家裡；一律正放', items: topicList(['shape:circle', 'shape:square', 'shape:triangle'], 3) },
  ]
}
