// 朋友卡的小遊戲：出題（純函式，scripts/test-friend-dex.ts 測）。T-203 A3／A5，家長 2026-12-22 第 7 題。
// 記憶、邏輯是好玩的練習，不是訓練（規劃 2-3）：沒有分數、沒有計時、答錯再試一次；作答紀錄記 explore，不進熟練判斷。
// 用他自己的朋友當圖（規劃「有意義」：他的興趣當材料）。中班（任何一科的 4 歲內容開了，stage4）才加難：
// 翻翻牌 3 對 → 4 對、躲起來 3 個 → 4 個、排隊 ABAB → AAB、分組加「規則換了」（先種類、再顏色），中文加詞的組合。
import { STICKER_ART, type ArtCat } from '../content/sticker-art'
import type { FriendGame } from './nav'

type Rnd = () => number

export const shuffle = <T,>(a: readonly T[], rnd: Rnd = Math.random): T[] => {
  const out = [...a]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** 一個字串的雜湊（每位朋友、每天固定一組小遊戲） */
export function hashOf(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}
/** 固定種子的亂數（同一位朋友同一天，卡片上的小遊戲一樣） */
export function seeded(seed: number): Rnd {
  let x = seed || 1
  return () => {
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    return ((x >>> 0) % 100000) / 100000
  }
}

/** 朋友卡上一次放幾個小遊戲（規劃：2～3 個） */
export const CARD_GAMES = 3
export const GAME_POOL: readonly FriendGame[] = ['flip', 'sort', 'hide', 'order', 'shadow']

/**
 * 這位朋友今天卡上的小遊戲（純函式）：五種裡固定挑 3 種（同一位朋友、同一天一樣；換一天換一組，玩法每天不一樣）。
 * zh4：中文的 4 歲內容開了，加上詞的組合（第 4 個，大人念）。
 */
export function cardGames(key: string, day: string, zh4 = false): FriendGame[] {
  const pick = shuffle(GAME_POOL, seeded(hashOf(`${key}|${day}`))).slice(0, CARD_GAMES)
  return zh4 ? [...pick, 'zh-word'] : pick
}

/** 圖庫的主角 → 類型 */
const CAT = new Map(STICKER_ART.map((a) => [a.id, a.cat]))
export const catOf = (art: string): ArtCat | undefined => CAT.get(art)

/** 他的朋友（主角不重複），不夠的話用圖庫補（恐龍、車子、動物先）：小遊戲的圖 */
export function friendPool(arts: readonly string[], need: number, rnd: Rnd = Math.random): string[] {
  const own = [...new Set(arts.filter((a) => CAT.has(a)))]
  if (own.length >= need) return own
  const fill = shuffle(
    STICKER_ART.filter((a) => !own.includes(a.id) && (a.cat === 'dino' || a.cat === 'car' || a.cat === 'animal')).map((a) => a.id),
    rnd,
  )
  return [...own, ...fill.slice(0, need - own.length)]
}

/** 從池子挑 n 個（一定有 me），不重複 */
function withMe(me: string, pool: readonly string[], n: number, rnd: Rnd): string[] {
  const others = shuffle(
    pool.filter((a) => a !== me),
    rnd,
  ).slice(0, n - 1)
  return shuffle([me, ...others], rnd)
}

// ── 翻翻牌 ──────────────────────────────────────────────
export const flipPairs = (stage4: boolean) => (stage4 ? 4 : 3)
/** 牌：每個主角兩張（一定有這位朋友），位置打亂 */
export function flipDeck(me: string, pool: readonly string[], pairs: number, rnd: Rnd = Math.random): string[] {
  const faces = withMe(me, pool, pairs, rnd)
  return shuffle([...faces, ...faces], rnd)
}

// ── 幫朋友分組 ──────────────────────────────────────────
/** 兩種顏色的底（規則換了的那一輪照顏色分） */
export const SORT_COLORS = ['red', 'blue'] as const
export type SortColor = (typeof SORT_COLORS)[number]
export interface SortItem {
  art: string
  cat: ArtCat
  color: SortColor
}
export interface SortRound {
  /** 兩個籃子的類型（第一輪照種類分） */
  cats: [ArtCat, ArtCat]
  items: SortItem[]
  /** 中班：第一輪分完，規則換成顏色，同一批再分一次 */
  then: 'color' | null
}

/**
 * 分組（純函式）：兩種他最常見的類型（恐龍、車子、動物裡挑兩種），每種 3 個（中班 4 個）；
 * 每種裡紅、藍各半，規則換成顏色時兩個籃子都放得到（同一個東西換一個規則就換籃子，指引 CG-3、哈佛 3～5 歲 EF 活動）。
 */
export function sortRound(pool: readonly string[], stage4: boolean, rnd: Rnd = Math.random): SortRound {
  const cats = shuffle(['dino', 'car', 'animal'] as ArtCat[], rnd).slice(0, 2) as [ArtCat, ArtCat]
  const per = stage4 ? 4 : 3
  const items: SortItem[] = []
  for (const c of cats) {
    const own = shuffle(
      pool.filter((a) => CAT.get(a) === c),
      rnd,
    )
    const lib = shuffle(
      STICKER_ART.filter((a) => a.cat === c && !own.includes(a.id)).map((a) => a.id),
      rnd,
    )
    const arts = [...own, ...lib].slice(0, per)
    arts.forEach((art, i) => items.push({ art, cat: c, color: SORT_COLORS[i % 2] }))
  }
  return { cats, items: shuffle(items, rnd), then: stage4 ? 'color' : null }
}
/** 這一個放對了沒：照種類（第一輪）或照顏色（規則換了） */
export const sortRight = (x: SortItem, rule: 'cat' | 'color', box: string) => (rule === 'cat' ? x.cat === box : x.color === box)

// ── 誰躲起來了 ──────────────────────────────────────────
export const hideCount = (stage4: boolean) => (stage4 ? 4 : 3)
export interface HideRound {
  shown: string[]
  /** 躲起來的那一個（不一定是這位朋友：它是主持人，躲起來的是它的朋友） */
  hidden: string
  /** 選項：躲起來的那一個＋沒出現過的 2 個（不從還看得到的裡面選，答案唯一） */
  options: string[]
}
export function hideRound(me: string, pool: readonly string[], stage4: boolean, rnd: Rnd = Math.random): HideRound {
  const n = hideCount(stage4)
  const rest = shuffle(
    pool.filter((a) => a !== me),
    rnd,
  )
  const shown = rest.slice(0, n)
  const hidden = shown[Math.floor(rnd() * shown.length)]
  const extra = rest.slice(n, n + 2)
  return { shown, hidden, options: shuffle([hidden, ...extra], rnd) }
}

// ── 排朋友的隊（規律） ──────────────────────────────────
export interface OrderRound {
  /** 排好的隊，最後一格是空的（要他接） */
  row: string[]
  answer: string
  options: string[]
  kind: 'AB' | 'AAB'
}
/** 小班 ABAB 接下一個；中班 AAB（MA-7、CG-3） */
export function orderRound(me: string, pool: readonly string[], stage4: boolean, rnd: Rnd = Math.random): OrderRound {
  const b = shuffle(
    pool.filter((a) => a !== me),
    rnd,
  )[0]
  const kind = stage4 ? 'AAB' : 'AB'
  const unit = kind === 'AB' ? [me, b] : [me, me, b]
  const len = kind === 'AB' ? 5 : 6
  const seq = Array.from({ length: len }, (_, i) => unit[i % unit.length])
  return { row: seq.slice(0, len - 1), answer: seq[len - 1], options: shuffle([me, b], rnd), kind }
}

// ── 影子配對 ────────────────────────────────────────────
export interface ShadowRound {
  /** 影子是誰（這位朋友） */
  answer: string
  options: string[]
}
/** 選項：這位朋友＋兩個別的（中班 3 個別的）；別的盡量是不同類型（輪廓看得出不一樣） */
export function shadowRound(me: string, pool: readonly string[], stage4: boolean, rnd: Rnd = Math.random): ShadowRound {
  const n = stage4 ? 4 : 3
  const others = shuffle(
    pool.filter((a) => a !== me),
    rnd,
  )
  const diff = others.filter((a) => CAT.get(a) !== CAT.get(me))
  const pick = [...diff, ...others.filter((a) => !diff.includes(a))].slice(0, n - 1)
  return { answer: me, options: shuffle([me, ...pick], rnd) }
}

// ── 複習（舊朋友出來問：C 在哪裡？） ─────────────────────
export function reviewOptions(L: string, learned: readonly string[], rnd: Rnd = Math.random): string[] {
  const pool = learned.filter((x) => x !== L)
  const fill = 'ABCDEFGH'.split('').filter((x) => x !== L && !pool.includes(x))
  const others = shuffle([...shuffle(pool, rnd), ...shuffle(fill, rnd)].slice(0, 2), rnd)
  return shuffle([L, ...others], rnd)
}

// ── 詞的組合（中班中文，大人念；App 不出聲） ────────────────
export interface ZhWord {
  zh: string
  icon: string
}
/** 每一組：一樣的那個字、有那個字的詞（都有圖） */
export const ZH_GROUPS: readonly { ch: string; words: readonly ZhWord[] }[] = [
  { ch: '火', words: [{ zh: '火車', icon: 'locomotive' }, { zh: '火山', icon: 'volcano' }, { zh: '火箭', icon: 'rocket' }] },
  { ch: '車', words: [{ zh: '汽車', icon: 'automobile' }, { zh: '公車', icon: 'bus' }, { zh: '腳踏車', icon: 'bicycle' }] },
  { ch: '蛋', words: [{ zh: '雞蛋', icon: 'egg' }, { zh: '蛋糕', icon: 'birthday-cake' }] },
  { ch: '雨', words: [{ zh: '雨傘', icon: 'umbrella' }, { zh: '下雨', icon: 'cloud-with-rain' }] },
  { ch: '牛', words: [{ zh: '牛奶', icon: 'glass-of-milk' }, { zh: '公牛', icon: 'ox' }] },
  { ch: '海', words: [{ zh: '海豚', icon: 'dolphin' }, { zh: '海魚', icon: 'tropical-fish' }] },
  { ch: '大', words: [{ zh: '大象', icon: 'elephant' }, { zh: '大樹', icon: 'deciduous-tree' }] },
]
export interface ZhRound {
  ch: string
  /** 三張圖：兩張有一樣的字（answer 的兩個 index），一張沒有 */
  cards: ZhWord[]
  answer: [number, number]
}
/** 詞的組合（純函式）：哪兩個有一樣的字？干擾的那一個跟答案的兩個詞沒有共同的字 */
export function zhRound(rnd: Rnd = Math.random): ZhRound {
  const groups = ZH_GROUPS
  const g = groups[Math.floor(rnd() * groups.length)]
  const two = shuffle(g.words, rnd).slice(0, 2)
  const shared = (a: string, b: string) => [...a].some((c) => b.includes(c))
  const others = shuffle(
    groups.flatMap((x) => (x === g ? [] : x.words)).filter((w) => !two.some((t) => shared(t.zh, w.zh) || t.icon === w.icon)),
    rnd,
  )
  const cards = shuffle([...two, others[0]], rnd)
  const idx = two.map((t) => cards.indexOf(t)).sort((a, b) => a - b) as [number, number]
  return { ch: g.ch, cards, answer: idx }
}
