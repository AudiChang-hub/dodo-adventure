// 數學課「玩一玩」的第 2 題：今天的小主題（T-174 A2，主 repo docs/T-173-課程好玩與真的懂-設計稿.md 第五之二節，家長 2026-12-14 同意第 9 題）。
// 小主題照這個順序每天輪一個：比一比 → 位置 → 大小長短高矮 → 形狀（lib/variety.ts，連續幾天不重複）；一堂只出一個主題、一個新詞（ADAPT-3）。
// 每個主題有「點選」和「做出來」兩種玩法，也是每天輪流（同一個主題連續兩次一定換一種）。
// 一次只比一個維度、兩樣東西是同一種東西而且差很多（準則 LOAD-4）；形狀一律正放、顏色不固定。
// 出哪一個詞：解鎖的詞裡挑新熟練（lib/concept.ts）最不熟的；前一組到「快會了」才開下一組（多 → 少 → 一樣多沿用 T-172 的 compareAsks）。
// 作答紀錄：skill 就是概念（pos:under、size:big……），lib/forms.ts 標玩法和種類；選項一律 ≥ 3 個才算新熟練的證據。
import { db, type Attempt } from '../../lib/db'
import { collect, conceptState, type ConceptState } from '../../lib/concept'
import { pickVariety } from '../../lib/variety'
import { shuffle } from '../../lib/random'
import type { CompareAsk } from './plan'
import type { GameKind } from './stage4'

export const TOPICS = ['compare', 'pos', 'size', 'shape'] as const
export type Topic = (typeof TOPICS)[number]
export const TOPIC_VARIETY = 'math.topic'
export const TOPIC_NAME: Record<Topic, string> = { compare: '比一比', pos: '位置', size: '大小長短', shape: '形狀' }

export type PosWord = 'on' | 'under' | 'in' | 'front' | 'behind'
/** big／small：同一種球大小差很多；long／short：橫的火車、繩子；tall／low：直的塔（高矮，長短之後才開） */
export type SizeWord = 'big' | 'small' | 'long' | 'short' | 'tall' | 'low'
export type Shape = 'circle' | 'square' | 'triangle'
export const SHAPES: readonly Shape[] = ['circle', 'square', 'triangle']

/** 位置：先上面、下面、裡面；三個都熟練了才開前面、後面（指引 MA-8、準則 LOAD-4） */
export const POS_FIRST: readonly PosWord[] = ['on', 'under', 'in']
export const POS_LATER: readonly PosWord[] = ['front', 'behind']
/** 大小 → 長短 → 高矮：前一組兩個詞都到「快會了」才開下一組 */
export const SIZE_STEPS: readonly (readonly SizeWord[])[] = [
  ['big', 'small'],
  ['long', 'short'],
  ['tall', 'low'],
]
/** 每個詞的概念（作答紀錄的 skill）：高矮另外一組（len:tall、len:low），不跟長短混在一起算 */
export const sizeConcept = (w: SizeWord) => (w === 'big' || w === 'small' ? `size:${w}` : `len:${w}`)

export type TopicKind = 'choose' | 'make'
export const KINDS: readonly TopicKind[] = ['choose', 'make']

/**
 * 一題小主題。每一種玩法一個 kind（畫面在 Topic.tsx 分派）：
 * - boat：比多少的船（現有的 Compare.tsx），點選 2 選 1，只當練習
 * - tower：積木比一比（MakeCount.tsx）。波波先蓋 base 塊，他蓋自己的：more 要比較高、less 要比較矮、same 一樣高（一塊對一塊排好比，不用數）
 * - place：放放看（Place.tsx）。點小鴨（前後是小兔子）、再點大東西的那個位置
 * - where：在哪裡（TopicChoose.tsx）。3 張圖，同一隻貓在不同位置，點說的那一張
 * - sort：收拾大小（PickAll.tsx）。4 顆球（2 大 2 小）只撿說的那種進箱子；撿錯的晃一下、不收
 * - tapsize：點大的／小的／長的／短的／高的／矮的（TopicChoose.tsx），3 選 1
 * - trainlen：積木排長長（MakeCount.tsx）。波波排了 base 節，他排得比較長（long）或比較短（short）
 * - pickshape：形狀撿撿看（PickAll.tsx）。6 個形狀只撿說的那種
 * - tapshape：點形狀（TopicChoose.tsx），3 選 1
 */
export type TopicQ =
  | { kind: 'boat'; topic: 'compare'; concept: string; ask: CompareAsk }
  | { kind: 'tower'; topic: 'compare'; concept: string; ask: CompareAsk; base: number }
  | { kind: 'place'; topic: 'pos'; concept: string; word: PosWord; spots: PosWord[] }
  | { kind: 'where'; topic: 'pos'; concept: string; word: PosWord; options: PosWord[] }
  | { kind: 'sort'; topic: 'size'; concept: string; word: 'big' | 'small'; items: ('big' | 'small')[] }
  | { kind: 'tapsize'; topic: 'size'; concept: string; word: SizeWord; options: SizeWord[] }
  | { kind: 'trainlen'; topic: 'size'; concept: string; word: 'long' | 'short'; base: number }
  | { kind: 'pickshape'; topic: 'shape'; concept: string; word: Shape; items: Shape[] }
  | { kind: 'tapshape'; topic: 'shape'; concept: string; word: Shape; options: Shape[] }

/** 作答紀錄的 game（lib/forms.ts 用這些標玩法和種類） */
export const TOPIC_GAME: Record<TopicQ['kind'], string> = {
  boat: 'm-compare',
  tower: 'm-tower',
  place: 'm-place',
  where: 'm-where',
  sort: 'm-sort',
  tapsize: 'm-tap-size',
  trainlen: 'm-train-len',
  pickshape: 'm-pick-shape',
  tapshape: 'm-tap-shape',
}

/** 積木比一比、排長長能蓋的最多塊數（托盤） */
export const MAKE_CAP = 7

const RANK: Record<ConceptState, number> = { none: 0, seen: 1, practice: 2, almost: 3, mastered: 4 }
/** 到「快會了」以上（開下一組的門） */
export const ready = (s: ConceptState | undefined) => !!s && RANK[s] >= RANK.almost

export type States = Readonly<Record<string, ConceptState>>

/** 解鎖的詞裡挑最不熟的（一樣熟就隨便挑一個） */
function leastKnown<W extends string>(words: readonly W[], concept: (w: W) => string, states: States, rnd: () => number): W {
  const rank = (w: W) => RANK[states[concept(w)] ?? 'none']
  const low = Math.min(...words.map(rank))
  const pool = words.filter((w) => rank(w) === low)
  return pool[Math.min(pool.length - 1, Math.floor(rnd() * pool.length))]
}

/** 位置：解鎖了哪些詞 */
export function posWords(states: States): PosWord[] {
  const first = POS_FIRST.every((w) => states[`pos:${w}`] === 'mastered')
  return first ? [...POS_FIRST, ...POS_LATER] : [...POS_FIRST]
}

/** 大小長短高矮：解鎖了哪幾組（第一組一定有） */
export function sizeWords(states: States): SizeWord[] {
  const out: SizeWord[] = [...SIZE_STEPS[0]]
  for (let i = 1; i < SIZE_STEPS.length; i++) {
    if (!SIZE_STEPS[i - 1].every((w) => ready(states[sizeConcept(w)]))) break
    out.push(...SIZE_STEPS[i])
  }
  return out
}

/** 同一組的另一個詞（big ↔ small、long ↔ short、tall ↔ low） */
export const opposite = (w: SizeWord): SizeWord => ({ big: 'small', small: 'big', long: 'short', short: 'long', tall: 'low', low: 'tall' })[w] as SizeWord

/**
 * 純函式：今天的小主題出哪一題。
 * topic、kind 由 variety 挑好；ask 是比一比今天問多、少還是一樣多（T-172 的 pickCompareAsk）；states 是各概念的新熟練狀態。
 */
export function topicQ(topic: Topic, kind: TopicKind, ask: CompareAsk, states: States, rnd: () => number = Math.random): TopicQ {
  const mix = <T>(a: readonly T[]) => shuffle(a)
  if (topic === 'compare') {
    const concept = `compare:${ask}`
    if (kind === 'choose') return { kind: 'boat', topic, concept, ask }
    // 波波的塔 2～4 塊：比較矮至少能蓋 1 塊，比較高最多 7 塊也蓋得出來；一樣高最多 4 塊（設計稿）
    return { kind: 'tower', topic, concept, ask, base: 2 + Math.floor(rnd() * 3) }
  }
  if (topic === 'pos') {
    const words = posWords(states)
    const word = leastKnown(words, (w) => `pos:${w}`, states, rnd)
    const concept = `pos:${word}`
    // 前後（小兔子和樹）只有前、後兩個位置，第三個用「上面」湊 3 選 1（樹上面）
    const group: PosWord[] = word === 'front' || word === 'behind' ? ['front', 'behind', 'on'] : [...POS_FIRST]
    if (kind === 'make') return { kind: 'place', topic, concept, word, spots: group }
    return { kind: 'where', topic, concept, word, options: mix(group) }
  }
  if (topic === 'size') {
    const words = sizeWords(states)
    const word = leastKnown(words, sizeConcept, states, rnd)
    const concept = sizeConcept(word)
    if (kind === 'make' && (word === 'big' || word === 'small')) {
      return { kind: 'sort', topic, concept, word, items: mix(['big', 'big', 'small', 'small'] as const) }
    }
    if (kind === 'make' && (word === 'long' || word === 'short')) return { kind: 'trainlen', topic, concept, word, base: 3 }
    // 3 選 1：1 個是要的、2 個是另一種（高矮沒有做出來的版本，兩天都是點選）
    return { kind: 'tapsize', topic, concept, word, options: mix([word, opposite(word), opposite(word)]) }
  }
  const word = leastKnown(SHAPES, (s) => `shape:${s}`, states, rnd)
  const concept = `shape:${word}`
  const others = SHAPES.filter((s) => s !== word)
  if (kind === 'make') return { kind: 'pickshape', topic, concept, word, items: mix([word, word, ...others, ...others]) }
  return { kind: 'tapshape', topic, concept, word, options: mix([word, ...others]) }
}

/** 作答紀錄的選項欄位（新熟練只算 ≥ 3 個選項的；做出來的記能交出去的那幾種結果） */
export function topicOptions(q: TopicQ): string[] {
  switch (q.kind) {
    case 'boat':
      return ['left', 'right']
    case 'tower':
    case 'trainlen':
      return Array.from({ length: MAKE_CAP }, (_, i) => String(i + 1))
    case 'place':
      return [...q.spots]
    case 'where':
    case 'tapsize':
    case 'tapshape':
      return q.options.map((o, i) => `${i}:${o}`)
    case 'sort':
    case 'pickshape':
      return q.items.map((o, i) => `${i}:${o}`)
  }
}

/** 小主題相關的概念（讀狀態用） */
export const TOPIC_PREFIXES = ['compare:', 'pos:', 'size:', 'len:', 'shape:']

/** 從作答紀錄算各概念的狀態（只看小主題的概念） */
export function topicStates(attempts: readonly Attempt[]): Record<string, ConceptState> {
  const { evidence, touched } = collect(attempts)
  const out: Record<string, ConceptState> = {}
  for (const c of new Set([...evidence.keys(), ...touched.keys()])) {
    if (!TOPIC_PREFIXES.some((p) => c.startsWith(p))) continue
    out[c] = conceptState(c, evidence.get(c) ?? [], touched.get(c) ?? []).state
  }
  return out
}

/** 今天的小主題、玩法（同一天再進來沿用；讀不到資料庫照樣給一題） */
export async function pickTopic(ask: CompareAsk, date?: Date): Promise<TopicQ> {
  const topic = await pickVariety<Topic>(TOPIC_VARIETY, TOPICS, date)
  const kind = await pickVariety<TopicKind>(`${TOPIC_VARIETY}.${topic}`, KINDS, date)
  let states: Record<string, ConceptState> = {}
  try {
    const atts = await db.attempts.where('station').equals('math').toArray()
    states = topicStates(atts.filter((a) => TOPIC_PREFIXES.some((p) => a.skill.startsWith(p))))
  } catch {
    states = {}
  }
  return topicQ(topic, kind, ask, states)
}

/**
 * T-174 A2 新骨架：玩一玩 = 數字 1 題（氣球、數一數、點點，照原本的輪流挑第一個不是船的）＋今天的小主題 1 題（topic-plan.ts）。
 * 船（比多少）變成小主題「比一比」的點選玩法。教過的數字湊不出 3 選 1（只教了 1、2）的日子只有小主題。
 * 沒給小主題（讀不到）就照原本的兩題。
 */
export function playKinds(kinds: readonly GameKind[], topic: TopicQ | null | undefined): (GameKind | 'topic')[] {
  if (!topic) return [...kinds]
  const num = kinds.find((k) => k !== 'compare')
  return num ? [num, 'topic'] : ['topic']
}

/**
 * 用真玩具那一堂（T-194，../toy/plan.ts）玩一玩少一題：留今天的小主題那一題（數數剛用玩具練過），沒有小主題就留第一題。
 * 純函式（scripts/test-toy.ts 測；Game.tsx、index.tsx 用）
 */
export function fewer<K extends string>(kinds: readonly K[], few: boolean): K[] {
  if (!few || kinds.length <= 1) return [...kinds]
  return [kinds.includes('topic' as K) ? ('topic' as K) : kinds[0]]
}
