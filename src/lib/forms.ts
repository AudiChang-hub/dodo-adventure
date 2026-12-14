// 每一筆作答是哪一種「玩法」、哪一種「種類」、證明的是哪一個「概念」（T-173 A1，設計稿 2-2 節）。
// 新的熟練（lib/concept.ts）要看「換個樣子還會」「自己做得出來」，所以每個遊戲 id 都要標上玩法和種類；
// 舊的作答照這張表也能算（作答紀錄不轉換）。純資料、純函式，單元測試在 scripts/test-concept.ts。
//
// - 種類 choose（點選）：從幾個裡選一個；要 3 選 1 以上才能拿來判斷（2 選 1 只當練習）。
// - 種類 make（做出來）：自己做出答案（拿 N 個、坐滿 N 節車廂……），不是從幾個裡選。
// - 家裡（家長按「他會」）不算玩法：⑥ 家裡也會，家長 12/14 取消。
// 遊戲角（station logic）的作答一律不算課的證據：遊戲角可以一直重玩同一個，會灌水（設計稿第六節）。
// 沒列在這裡的遊戲（教學卡、描字、聽開頭……）不算新熟練的證據。
import type { Attempt } from './db'

export type FormKind = 'choose' | 'make'

export interface Form {
  /** 玩法的 id：同一種玩法換皮（找數字的卡片和氣球）算同一種 */
  id: string
  kind: FormKind
  /** 家長看的名字 */
  name: string
}

/** 遊戲 id → 玩法。值是 null：這種作答每一下都算對（數數），不是證據 */
export const FORMS: Readonly<Record<string, Form | null>> = {
  // 英文（豆豆）：找字母的三種玩法（T-127）
  'lesson-en': { id: 'en-cards', kind: 'choose', name: '找卡片' },
  'lesson-en-bubbles': { id: 'en-bubbles', kind: 'choose', name: '泡泡' },
  'lesson-en-feed': { id: 'en-feed', kind: 'choose', name: '餵豆豆' },
  // T-174 A3：翻翻牌配完問 Tap the C!（點選）、字母迷宮撿字母、積木框（做出來）
  'en-flip': { id: 'en-flip', kind: 'choose', name: '翻翻牌找字母' },
  'en-maze': { id: 'en-maze', kind: 'make', name: '字母迷宮' },
  'en-frame': { id: 'en-frame', kind: 'make', name: '積木框' },
  // 數學（波波）
  'm-count': null,
  'm-count-many': { id: 'm-howmany', kind: 'choose', name: '數一數、點數字（How many?）' },
  'm-match': { id: 'm-howmany', kind: 'choose', name: '數一數、點數字（How many?）' },
  'm-find': { id: 'm-find', kind: 'choose', name: '找數字（卡片、氣球）' },
  'm-give': { id: 'm-give', kind: 'make', name: '拿給波波' },
  'm-train': { id: 'm-train', kind: 'make', name: '小火車' },
  'm-plant': { id: 'm-plant', kind: 'make', name: '種花' },
  // T-174 A2：做出來加積木蓋 N 層、賽跑棋走 N 步
  'm-stack': { id: 'm-stack', kind: 'make', name: '積木蓋 N 層' },
  'm-hop': { id: 'm-hop', kind: 'make', name: '賽跑棋走 N 步' },
  // T-174 A2 小主題（lessons/math/topic-plan.ts）：比一比的船是 2 選 1，只當練習（countable 會擋掉）
  'm-compare': { id: 'm-boat', kind: 'choose', name: '比多少的船' },
  'm-tower': { id: 'm-tower', kind: 'make', name: '積木比一比' },
  'm-place': { id: 'm-place', kind: 'make', name: '放放看' },
  'm-where': { id: 'm-where', kind: 'choose', name: '在哪裡' },
  'm-sort': { id: 'm-sort', kind: 'make', name: '收拾大小' },
  'm-tap-size': { id: 'm-tap-size', kind: 'choose', name: '點大小長短高矮' },
  'm-train-len': { id: 'm-train-len', kind: 'make', name: '積木排長長' },
  'm-pick-shape': { id: 'm-pick-shape', kind: 'make', name: '撿形狀' },
  'm-tap-shape': { id: 'm-tap-shape', kind: 'choose', name: '點形狀' },
  // 中文（莫莫）：找一樣的字（T-117，App 不出聲）
  'zh-glyph': { id: 'zh-card', kind: 'choose', name: '字卡找一樣的' },
  // T-174 A3：翻翻牌、迷宮找一樣的字（App 不出聲）。迷宮也標 choose：第 1 級只有 2 個字，不能當證據
  'zh-flip': { id: 'zh-flip', kind: 'choose', name: '翻翻牌找一樣的字' },
  'zh-maze': { id: 'zh-maze', kind: 'choose', name: '找一樣的字迷宮' },
}


/** 這一筆作答的玩法；沒列的遊戲、遊戲角回傳 null */
export function formOf(a: Pick<Attempt, 'game' | 'station'>): Form | null {
  if (a.station === 'logic') return null
  return FORMS[a.game] ?? null
}

/**
 * 概念：要確認他懂的最小單位（設計稿 2-2 節）。
 * - 英文 letter:C：大寫字母（小寫先不列為熟練條件，指引 EN-4 小寫是 4 歲的「一些」）；
 * - 數學 qty:3：數量（有幾個 count:3、拿 3 個 give:3 都是它）；num:3：數字的樣子（找數字）；
 * - 中文 zhsame:2：找一樣的字的第 2 級（比的是字的樣子，不是認字，ZH-6）。
 */
export function conceptOfSkill(skill: string, level = 1): string | null {
  const [kind, v = ''] = skill.split(':')
  if (kind === 'letter') return /^[A-Z]$/.test(v) ? `letter:${v}` : null
  if (kind === 'count' || kind === 'give') return /^\d+$/.test(v) ? `qty:${v}` : null
  if (kind === 'num') return /^\d+$/.test(v) ? `num:${v}` : null
  if (kind === 'zhglyph') return `zhsame:${level}`
  // T-174 A2 小主題：skill 就是概念
  if (kind === 'compare') return ['more', 'less', 'same'].includes(v) ? skill : null
  if (kind === 'pos') return ['on', 'under', 'in', 'front', 'behind'].includes(v) ? skill : null
  if (kind === 'size') return ['big', 'small'].includes(v) ? skill : null
  if (kind === 'len') return ['long', 'short', 'tall', 'low'].includes(v) ? skill : null
  if (kind === 'shape') return ['circle', 'square', 'triangle'].includes(v) ? skill : null
  return null
}

/** 一筆作答的概念（課裡的作答才有；遊戲角、沒列的遊戲回傳 null） */
export function conceptOf(a: Pick<Attempt, 'game' | 'station' | 'skill' | 'level'>): string | null {
  if (a.station === 'logic' || !(a.game in FORMS)) return null
  return conceptOfSkill(a.skill, a.level)
}

/** 這個概念要不要「做出來」才算熟練：字母（迷宮、積木框）和數量要；數字的樣子、中文找一樣的字不要（設計稿第三～五節） */
export const needsMake = (concept: string) => ['letter:', 'qty:', 'compare:', 'pos:', 'size:', 'len:', 'shape:'].some((p) => concept.startsWith(p))

/** 小主題概念的中文名字 */
const TOPIC_WORD: Record<string, string> = {
  'compare:more': '比較多',
  'compare:less': '比較少',
  'compare:same': '一樣多',
  'pos:on': '上面',
  'pos:under': '下面',
  'pos:in': '裡面',
  'pos:front': '前面',
  'pos:behind': '後面',
  'size:big': '大',
  'size:small': '小',
  'len:long': '長',
  'len:short': '短',
  'len:tall': '高',
  'len:low': '矮',
  'shape:circle': '圓形',
  'shape:square': '正方形',
  'shape:triangle': '三角形',
}

/** 家長看的名字 */
export function conceptLabel(concept: string): string {
  const [kind, v = ''] = concept.split(':')
  if (kind === 'letter') return v
  if (kind === 'qty') return `${v} 個`
  if (kind === 'num') return `數字 ${v}`
  if (kind === 'zhsame') return `第 ${v} 級`
  return TOPIC_WORD[concept] ?? concept
}
