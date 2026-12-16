// 迷宮（T-156，家長 2026-11-16 要求「每次打開都不一樣」）：產生迷宮、級數、進度。只有純函式，scripts/test-puzzle-maze.ts 直接測；畫面在 ./Maze.tsx。
// 每次用程式隨機產生（深度優先挖洞的「完美迷宮」：任兩格之間剛好一條路，一定走得到終點），不照任何現成 App 的關卡。
// T-152 設計稿原本因為「規劃路線是 4 歲目標」不做迷宮；家長這次明確要求，難度從 3 歲做得到的開始：3×3、走道很寬、岔路最多 1 個。
import { stepLevel, type LevelState } from '../logic/sort-plan'
import type { Speaker } from '../../content/registry'
import { NUM_MIN, NUM_TOP, SCHOOL_LETTERS, numMaxOf } from '../school'
import { SHAPE_ORDER, maxShapeCols, shapeCols, shapeMask, type ShapeId } from './shapes'
export { SHAPE_ORDER, type ShapeId }

/** 上、右、下、左 */
export const DX = [0, 1, 0, -1]
export const DY = [-1, 0, 1, 0]
const BIT = [1, 2, 4, 8]
const OPP = [2, 3, 0, 1]

export type MazeLevel = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12
export const MAZE_MAX: MazeLevel = 12
/** 最大的格子（T-171：第 10 級以上不再放大格子，用「要找的東西」增加難度） */
export const BIG_LEVEL: MazeLevel = 10
/** 4～5 歲的玩法（只在最高幾級）：key 先拿鑰匙才打得開終點、stars 沿路收集星星才到得了終點 */
export type MazeExtra = 'key' | 'stars'

/**
 * 三種迷宮輪流出（T-171，家長 2026-12-14）：plain 一般的（第 9 級以上有鑰匙、星星）、numbers 數字小路（照順序踩 1、2、3… 才開門）、
 * letters 字母迷宮（一路撿字母）。大小都照現在的等級。
 */
export type MazeMode = 'plain' | 'numbers' | 'letters'
export const MAZE_MODES: readonly MazeMode[] = ['plain', 'numbers', 'letters']
/** 字母迷宮用的字母（學校教到 H，2026-12-14；../school.ts 的 SCHOOL_LETTERS，之後學校教得更多改那裡） */
export const MAZE_LETTERS = SCHOOL_LETTERS
/** 數字小路：至少到 5；數學課開到 6 以上（教過的最大數字），這裡跟著開，最多 10（../school.ts） */
export { NUM_MIN, NUM_TOP, numMaxOf }
/** 數字小路每一級最多幾顆石頭（再看數學教到哪裡）：小迷宮放不下 5 顆，從 3 顆開始 */
export const NUM_CAP: Record<MazeLevel, number> = { 1: 3, 2: 3, 3: 4, 4: 4, 5: 5, 6: 10, 7: 10, 8: 10, 9: 10, 10: 10, 11: 10, 12: 10 }
/** 字母迷宮每一級撿幾個字母 */
export const LETTER_CAP: Record<MazeLevel, number> = { 1: 2, 2: 2, 3: 3, 4: 3, 5: 3, 6: 4, 7: 4, 8: 4, 9: 5, 10: 5, 11: 6, 12: 6 }
/**
 * 「找東西」的難度：要找的東西有多少放在岔路裡（不在起點到終點的那條路上）。第 1～5 級全部在路上（3 歲：沿著路走就會踩到）；
 * 第 6 級以上越來越多要轉進岔路找；第 11、12 級（格子跟第 10 級一樣大）大部分在岔路裡、而且離路 ≥ 2 格。
 */
export const OFF_SHARE: Record<MazeLevel, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0.25, 7: 0.3, 8: 0.4, 9: 0.5, 10: 0.5, 11: 0.7, 12: 0.85 }
export interface MazeLevelSpec {
  cols: number
  rows: number
  /** 路上岔路（走錯也走得進去的路口數）最多幾個 */
  choices: number
  /** 路上岔路至少幾個（第 6 級以上：越高死路越多） */
  minChoices?: number
  /** 從起點到終點至少經過幾格（含頭尾） */
  minLen: number
  /** 路上至少轉幾個彎 */
  minTurns?: number
  /** 挖洞時多常跳回之前的格子另外開一條路（0 = 一路挖到底，長走廊；越大岔路、死路越多） */
  branchy?: number
  /** 走完算「第一次就對」可以多走幾步（走進岔路再回來） */
  detour: number
  extra?: MazeExtra
  /** extra 是 stars 的時候收集幾顆（沒寫：STAR_COUNT） */
  stars?: number
}
/** 第一次就對可以多走幾步（第 1～5 級） */
export const DETOUR = 2
/**
 * 每一級：幾欄幾列、岔路幾個、路至少多長、至少幾個彎。橫的平板：欄 ≥ 列。
 * 1～5 級（T-156，3 歲）：最大 5×5、岔路最多 3 個。
 * 6～10 級（T-158，家長 2026-11-16：「迷宮太簡單了，大概可以玩到 4 歲或 5 歲的」）：長方形排滿橫的平板，最大 10×7（平板上一格約 75px）；
 * 岔路、死路、轉彎越來越多，路越來越長；第 9 級先拿鑰匙、第 10 級收集 3 顆星星。
 * 11～12 級（T-171，家長 2026-12-14：他喜歡大迷宮、一直按「難一點」到最大）：格子不再放大（跟第 10 級一樣 10×7），
 * 岔路多一點、星星 4 顆、5 顆；數字小路、字母迷宮的東西大多藏在岔路裡（OFF_SHARE）。
 */
export const MAZE_LEVELS: Record<MazeLevel, MazeLevelSpec> = {
  1: { cols: 3, rows: 3, choices: 1, minLen: 5, detour: DETOUR },
  2: { cols: 4, rows: 3, choices: 1, minLen: 6, detour: DETOUR },
  3: { cols: 4, rows: 4, choices: 2, minLen: 7, detour: DETOUR },
  4: { cols: 5, rows: 4, choices: 2, minLen: 8, detour: DETOUR },
  5: { cols: 5, rows: 5, choices: 3, minLen: 9, detour: DETOUR },
  6: { cols: 6, rows: 5, minChoices: 2, choices: 5, minLen: 12, minTurns: 6, branchy: 0.25, detour: 4 },
  7: { cols: 7, rows: 5, minChoices: 3, choices: 6, minLen: 15, minTurns: 8, branchy: 0.25, detour: 4 },
  8: { cols: 8, rows: 5, minChoices: 4, choices: 7, minLen: 17, minTurns: 9, branchy: 0.25, detour: 6 },
  9: { cols: 9, rows: 6, minChoices: 4, choices: 8, minLen: 18, minTurns: 10, branchy: 0.25, detour: 6, extra: 'key' },
  10: { cols: 10, rows: 7, minChoices: 5, choices: 10, minLen: 20, minTurns: 11, branchy: 0.25, detour: 8, extra: 'stars' },
  11: { cols: 10, rows: 7, minChoices: 6, choices: 11, minLen: 21, minTurns: 11, branchy: 0.3, detour: 10, extra: 'stars', stars: 4 },
  12: { cols: 10, rows: 7, minChoices: 6, choices: 12, minLen: 22, minTurns: 12, branchy: 0.3, detour: 12, extra: 'stars', stars: 5 },
}
/** 收集幾顆星星（第 10 級） */
export const STAR_COUNT = 3
/** 鑰匙、星星離主要的路至少幾格（要繞進岔路才拿得到） */
export const ITEM_OFF = 2
export const MAZE_GAME = 'logic-maze'
/** 作答紀錄的技能：maze:3x3、maze:4x3… */
export const mazeSkill = (level: MazeLevel) => `maze:${MAZE_LEVELS[level].cols}x${MAZE_LEVELS[level].rows}`
/** 記住最近幾個迷宮：新的不跟這幾個一樣 */
export const RECENT_MAZES = 5

/** 終點：恐龍（或小動物）要去拿的東西（Fluent Emoji，App 已經有的那一套）。T-158（家長：圖片太少）從 8 種加到 25 種 */
export type GoalId =
  | 'apple'
  | 'strawberry'
  | 'banana'
  | 'watermelon'
  | 'cookie'
  | 'cupcake'
  | 'eggs'
  | 'carrot'
  | 'grapes'
  | 'cherries'
  | 'peach'
  | 'pear'
  | 'donut'
  | 'icecream'
  | 'lollipop'
  | 'cake'
  | 'pizza'
  | 'milk'
  | 'bread'
  | 'rocket'
  | 'planet'
  | 'teddy'
  | 'gift'
  | 'balloon'
  | 'umbrella'
export const GOALS: Record<GoalId, { icon: string; find: string; got: string }> = {
  apple: { icon: 'red-apple', find: 'Find the apple!', got: 'Yum! An apple!' },
  strawberry: { icon: 'strawberry', find: 'Find the strawberry!', got: 'Yum! A strawberry!' },
  banana: { icon: 'banana', find: 'Find the banana!', got: 'Yum! A banana!' },
  watermelon: { icon: 'watermelon', find: 'Find the watermelon!', got: 'Yum! Watermelon!' },
  cookie: { icon: 'cookie', find: 'Find the cookie!', got: 'Yum! A cookie!' },
  cupcake: { icon: 'cupcake', find: 'Find the cupcake!', got: 'Yum! A cupcake!' },
  eggs: { icon: 'nest-with-eggs', find: 'Find the eggs!', got: 'The eggs! Hooray!' },
  carrot: { icon: 'carrot', find: 'Find the carrot!', got: 'Yum! A carrot!' },
  grapes: { icon: 'grapes', find: 'Find the grapes!', got: 'Yum! Grapes!' },
  cherries: { icon: 'cherries', find: 'Find the cherries!', got: 'Yum! Cherries!' },
  peach: { icon: 'peach', find: 'Find the peach!', got: 'Yum! A peach!' },
  pear: { icon: 'pear', find: 'Find the pear!', got: 'Yum! A pear!' },
  donut: { icon: 'doughnut', find: 'Find the donut!', got: 'Yum! A donut!' },
  icecream: { icon: 'ice-cream', find: 'Find the ice cream!', got: 'Yum! Ice cream!' },
  lollipop: { icon: 'lollipop', find: 'Find the lollipop!', got: 'Yum! A lollipop!' },
  cake: { icon: 'birthday-cake', find: 'Find the cake!', got: 'Yum! A cake!' },
  pizza: { icon: 'pizza', find: 'Find the pizza!', got: 'Yum! Pizza!' },
  milk: { icon: 'glass-of-milk', find: 'Find the milk!', got: 'Yum! Milk!' },
  bread: { icon: 'bread', find: 'Find the bread!', got: 'Yum! Bread!' },
  rocket: { icon: 'rocket', find: 'Find the rocket!', got: 'The rocket! Hooray!' },
  planet: { icon: 'ringed-planet', find: 'Find the planet!', got: 'The planet! Hooray!' },
  teddy: { icon: 'teddy-bear', find: 'Find the teddy bear!', got: 'My teddy bear! Hooray!' },
  gift: { icon: 'wrapped-gift', find: 'Find the present!', got: 'A present! Hooray!' },
  balloon: { icon: 'balloon', find: 'Find the balloon!', got: 'A balloon! Hooray!' },
  umbrella: { icon: 'umbrella', find: 'Find the umbrella!', got: 'The umbrella! Hooray!' },
}
export const GOAL_IDS = Object.keys(GOALS) as GoalId[]

/**
 * 主題（T-158，家長：圖片太少）：4 種加到 12 種。每種：牆縫裡的裝飾（Fluent Emoji，4～6 樣隨機擺）、終點會出現的東西（對得上主題的）。
 * 底色、牆、路的顏色在 ./Maze.tsx 的 THEME_LOOK。裝飾不用星星、鑰匙（第 9、10 級要拿的東西），也不用這個主題終點的東西。
 */
export type ThemeId = 'forest' | 'sea' | 'snow' | 'garden' | 'desert' | 'space' | 'city' | 'farm' | 'dino' | 'candy' | 'rain' | 'night'
export const THEMES: Record<ThemeId, { deco: string[]; goals: GoalId[] }> = {
  forest: { deco: ['deciduous-tree', 'evergreen-tree', 'mushroom', 'herb', 'leaf-fluttering-in-wind', 'hedgehog'], goals: ['apple', 'strawberry', 'pear', 'cherries', 'grapes'] },
  sea: { deco: ['tropical-fish', 'octopus', 'crab', 'dolphin', 'jellyfish', 'spouting-whale'], goals: ['watermelon', 'icecream', 'banana', 'peach'] },
  snow: { deco: ['snowman', 'snowflake', 'evergreen-tree', 'penguin', 'ice'], goals: ['cookie', 'milk', 'gift', 'cupcake'] },
  garden: { deco: ['tulip', 'sunflower', 'blossom', 'seedling', 'butterfly', 'honeybee'], goals: ['strawberry', 'carrot', 'peach', 'cherries', 'apple'] },
  desert: { deco: ['sun-with-face', 'rock', 'lizard', 'snake', 'footprints'], goals: ['watermelon', 'banana', 'icecream', 'milk'] },
  space: { deco: ['flying-saucer', 'crescent-moon', 'robot', 'sun'], goals: ['rocket', 'planet', 'cookie', 'icecream'] },
  city: { deco: ['taxi', 'bus', 'vertical-traffic-light', 'bus-stop', 'police-car', 'house'], goals: ['pizza', 'donut', 'balloon', 'bread', 'icecream'] },
  farm: { deco: ['cow', 'pig', 'chicken', 'tractor', 'ewe', 'horse'], goals: ['eggs', 'carrot', 'milk', 'apple', 'bread'] },
  dino: { deco: ['sauropod', 't-rex', 'volcano', 'footprints', 'rock', 'herb'], goals: ['eggs', 'banana', 'grapes', 'watermelon'] },
  candy: { deco: ['soft-ice-cream', 'popcorn', 'party-popper', 'yo-yo', 'balloon'], goals: ['lollipop', 'donut', 'cupcake', 'cake', 'cookie'] },
  rain: { deco: ['cloud-with-rain', 'droplet', 'snail', 'frog', 'rainbow', 'duck'], goals: ['umbrella', 'cupcake', 'milk', 'cookie'] },
  night: { deco: ['crescent-moon', 'owl', 'zzz', 'candle', 'mouse-face'], goals: ['teddy', 'cookie', 'milk', 'gift', 'balloon'] },
}
export const THEME_IDS = Object.keys(THEMES) as ThemeId[]
export const THEME_DECO = Object.fromEntries(THEME_IDS.map((t) => [t, THEMES[t].deco])) as Record<ThemeId, string[]>

/**
 * 走迷宮的角色：三隻恐龍（App 的主角），T-158 加上故事繪本裡 App 自己畫的小動物，隨機出現。
 * emoji：同一隻動物的 Fluent Emoji，這一隻在走的時候牆縫裡不放（不會看到兩隻一樣的）。
 */
export type AnimalId = 'cat' | 'rabbit' | 'turtle' | 'pig' | 'chicken' | 'frog'
export type WalkerId = Speaker | AnimalId
export const DINOS: Speaker[] = ['dodo', 'bobo', 'momo']
export const ANIMALS: Record<AnimalId, { emoji: string[] }> = {
  cat: { emoji: ['cat', 'cat-face'] },
  rabbit: { emoji: ['rabbit', 'rabbit-face'] },
  turtle: { emoji: ['turtle'] },
  pig: { emoji: ['pig', 'pig-face'] },
  chicken: { emoji: ['chicken'] },
  frog: { emoji: ['frog'] },
}
export const WALKERS: WalkerId[] = [...DINOS, ...(Object.keys(ANIMALS) as AnimalId[])]
export const isDino = (w: WalkerId): w is Speaker => (DINOS as string[]).includes(w)
/** 這個主題、這個角色、這個終點的時候，牆縫裡可以放哪些裝飾 */
export const decoFor = (theme: ThemeId, walker: WalkerId, goalId: GoalId) => {
  const no = new Set([GOALS[goalId].icon, ...(isDino(walker) ? [] : ANIMALS[walker].emoji)])
  return THEMES[theme].deco.filter((d) => !no.has(d))
}

export interface Maze {
  level: MazeLevel
  cols: number
  rows: number
  /** 每一格往哪幾個方向是通的（位元：1 上、2 右、4 下、8 左）；格子編號 = 列 × cols + 欄 */
  links: number[]
  start: number
  goal: number
  /** 最短的路（起點到終點，含頭尾） */
  path: number[]
  /** 第 9 級以上的一般迷宮：鑰匙 key、星星 stars（數字小路、字母迷宮沒有） */
  extra?: MazeExtra
  /** 哪一種迷宮（T-171）；舊的沒有這一欄：plain */
  mode: MazeMode
  /** 外形（T-180）：square 是原本的方形；其他的只在 inside 那幾格有路 */
  shape: ShapeId
  /** 有外形的時候：哪幾格在形狀裡（方形沒有這一欄：每一格都是） */
  inside?: boolean[]
  /** 要先拿到的東西在哪幾格（鑰匙 1 格、星星幾格、數字石頭、字母；沒有：空陣列） */
  items: number[]
  /** 數字小路、字母迷宮：每一格上的字（跟 items 同順序；數字小路照 1、2、3… 排好） */
  labels?: string[]
  /** 要照 items 的順序拿（數字小路） */
  ordered?: boolean
  /** 拿完全部 items 再到終點最少要走幾步（沒有 items：path.length − 1） */
  tour: number
  theme: ThemeId
  goalId: GoalId
  /** 走迷宮的角色（恐龍或小動物） */
  dino: WalkerId
  /** 同一個迷宮（大小、牆、起點、終點都一樣）才一樣 */
  sig: string
}

type Rnd = () => number
const ri = (n: number, rnd: Rnd) => Math.floor(rnd() * n) % n
const pick = <T,>(a: readonly T[], rnd: Rnd): T => a[ri(a.length, rnd)]

/** 往 d 走一步到哪一格（出界：-1） */
export function step(cols: number, rows: number, cell: number, d: number): number {
  const x = (cell % cols) + DX[d]
  const y = Math.floor(cell / cols) + DY[d]
  return x < 0 || y < 0 || x >= cols || y >= rows ? -1 : y * cols + x
}

/** a、b 相鄰而且中間沒有牆 */
export function linked(m: Pick<Maze, 'cols' | 'rows' | 'links'>, a: number, b: number): boolean {
  for (let d = 0; d < 4; d++) if (step(m.cols, m.rows, a, d) === b) return (m.links[a] & BIT[d]) !== 0
  return false
}

/** a 到 b 是哪個方向（不相鄰：-1） */
export function dirOf(cols: number, rows: number, a: number, b: number): number {
  for (let d = 0; d < 4; d++) if (step(cols, rows, a, d) === b) return d
  return -1
}

/** 外形的遮罩（T-180）：哪幾格在形狀裡、每一格往哪幾個方向可以開路 */
export interface ShapeMask {
  inside: boolean[]
  open: number[]
  /** 在形狀裡的格子 */
  cells: number[]
  /** 起點、終點至少隔多遠（直線，格）：形狀裡最遠兩格的一半 */
  span: number
}
const maskCache = new Map<string, ShapeMask>()
/** cols × rows 的格子蓋上 shape 的遮罩（同樣的算一次就好） */
export function maskOf(shape: ShapeId, cols: number, rows: number): ShapeMask {
  const k = `${shape}:${cols}x${rows}`
  let m = maskCache.get(k)
  if (!m) {
    const { inside, open } = shapeMask(shape, cols, rows)
    const cells = inside.flatMap((v, c) => (v ? [c] : []))
    let far = 0
    for (const a of cells) for (const b of cells) far = Math.max(far, apart(cols, a, b))
    m = { inside, open, cells, span: far / 2 }
    maskCache.set(k, m)
  }
  return m
}
/** 這一級的外形用幾欄幾列（列數照這一級；欄數照形狀的寬高比，平板上一格不比這一級的方形小） */
export function shapeGrid(level: MazeLevel, shape: ShapeId): { cols: number; rows: number } {
  const L = MAZE_LEVELS[level]
  if (shape === 'square') return { cols: L.cols, rows: L.rows }
  return { cols: shapeCols(shape, L.rows, maxShapeCols(L.cols, L.rows)), rows: L.rows }
}

export const degree = (links: number[], c: number) => BIT.filter((b) => links[c] & b).length

/**
 * 挖洞：從隨機一格出發，每一格都走得到、任兩格之間剛好一條路。
 * branchy = 0：深度優先（一路挖到底，長走廊、岔路少）；branchy > 0（T-158）：有這個機率改從之前挖過的任一格再開一條路，岔路、死路比較多。
 */
export function carve(cols: number, rows: number, rnd: Rnd = Math.random, branchy = 0, mask?: ShapeMask): number[] {
  const links = Array<number>(cols * rows).fill(0)
  const seen = Array<boolean>(cols * rows).fill(false)
  // 有外形（T-180）：只在形狀裡挖，形狀外面的格子沒有路
  const cells = mask ? mask.cells : null
  const first = cells ? pick(cells, rnd) : ri(cols * rows, rnd)
  const stack = [first]
  seen[first] = true
  while (stack.length) {
    const at = branchy > 0 && rnd() < branchy ? ri(stack.length, rnd) : stack.length - 1
    const c = stack[at]
    const opts = [0, 1, 2, 3].filter((d) => {
      const nb = step(cols, rows, c, d)
      return nb >= 0 && !seen[nb] && (!mask || (mask.open[c] & BIT[d]) !== 0)
    })
    if (!opts.length) {
      stack.splice(at, 1)
      continue
    }
    const d = pick(opts, rnd)
    const nb = step(cols, rows, c, d)
    links[c] |= BIT[d]
    links[nb] |= BIT[OPP[d]]
    seen[nb] = true
    stack.push(nb)
  }
  return links
}

/** 從 from 出發每一格要走幾步（走不到：-1） */
export function distances(m: Pick<Maze, 'cols' | 'rows' | 'links'>, from: number): number[] {
  const dist = Array<number>(m.cols * m.rows).fill(-1)
  dist[from] = 0
  const q = [from]
  while (q.length) {
    const c = q.shift()!
    for (let d = 0; d < 4; d++) {
      if (!(m.links[c] & BIT[d])) continue
      const nb = step(m.cols, m.rows, c, d)
      if (nb >= 0 && dist[nb] < 0) {
        dist[nb] = dist[c] + 1
        q.push(nb)
      }
    }
  }
  return dist
}

/** 最短的路（含頭尾）；走不到是空陣列 */
export function shortest(m: Pick<Maze, 'cols' | 'rows' | 'links'>, a: number, b: number): number[] {
  const dist = distances(m, b)
  if (dist[a] < 0) return []
  const out = [a]
  let c = a
  while (c !== b) {
    let nx = -1
    for (let d = 0; d < 4; d++) {
      const nb = step(m.cols, m.rows, c, d)
      if (nb >= 0 && m.links[c] & BIT[d] && dist[nb] === dist[c] - 1) nx = nb
    }
    if (nx < 0) return []
    out.push(nx)
    c = nx
  }
  return out
}

/** 現在在 from，往終點的下一格（發呆提示「往這裡走」）；已經在終點：-1 */
export function nextToward(m: Pick<Maze, 'cols' | 'rows' | 'links' | 'goal'>, from: number): number {
  const p = shortest(m, from, m.goal)
  return p.length > 1 ? p[1] : -1
}

/** 路上有幾個岔路：路上每一格（終點除外）除了來的路、往前的路，還多幾個開口 */
export function choicesOf(links: number[], path: number[]): number {
  let n = 0
  for (let i = 0; i < path.length - 1; i++) n += Math.max(0, degree(links, path[i]) - (i === 0 ? 1 : 2))
  return n
}

export const sigOf = (cols: number, rows: number, links: number[], start: number, goal: number) => `${cols}x${rows}:${links.map((x) => x.toString(16)).join('')}:${start}>${goal}`

/** 路上轉幾個彎 */
export function turnsOf(cols: number, rows: number, path: number[]): number {
  let n = 0
  for (let i = 1; i < path.length - 1; i++) if (dirOf(cols, rows, path[i - 1], path[i]) !== dirOf(cols, rows, path[i], path[i + 1])) n++
  return n
}

/** 每一格離 path 幾格、從 path 上哪一格岔出去（完美迷宮是一棵樹：每一格都走得到） */
export function offPath(m: Pick<Maze, 'cols' | 'rows' | 'links'>, path: number[]): { off: number[]; root: number[] } {
  const n = m.cols * m.rows
  const off = Array<number>(n).fill(-1)
  const root = Array<number>(n).fill(-1)
  const q = [...path]
  for (const c of path) {
    off[c] = 0
    root[c] = c
  }
  while (q.length) {
    const c = q.shift()!
    for (let d = 0; d < 4; d++) {
      if (!(m.links[c] & BIT[d])) continue
      const nb = step(m.cols, m.rows, c, d)
      if (nb >= 0 && off[nb] < 0) {
        off[nb] = off[c] + 1
        root[nb] = root[c]
        q.push(nb)
      }
    }
  }
  return { off, root }
}

/** 所有排列（items 最多 3 個） */
function perms<T>(a: T[]): T[][] {
  if (a.length <= 1) return [a]
  return a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p]))
}

/** 從 from 出發，拿完 items（順序不拘）再到 goal 最少幾步，和最好的順序 */
export function bestTour(m: Pick<Maze, 'cols' | 'rows' | 'links'>, from: number, items: number[], goal: number): { len: number; order: number[] } {
  const dist = new Map<number, number[]>()
  const d = (a: number, b: number) => {
    if (!dist.has(a)) dist.set(a, distances(m, a))
    return dist.get(a)![b]
  }
  let best = { len: Infinity, order: [] as number[] }
  for (const order of perms(items)) {
    let len = 0
    let c = from
    for (const x of [...order, goal]) {
      len += d(c, x)
      c = x
    }
    if (len < best.len) best = { len, order }
  }
  return best
}

/** 照順序走過 order 再到 goal 要幾步 */
export function orderLen(m: Pick<Maze, 'cols' | 'rows' | 'links'>, from: number, order: readonly number[], goal: number): number {
  let len = 0
  let c = from
  for (const x of [...order, goal]) {
    len += distances(m, c)[x]
    c = x
  }
  return len
}

/** 還沒拿的東西（got：已經拿到的格子） */
export const leftItems = (m: Pick<Maze, 'items'>, got: readonly number[]) => m.items.filter((c) => !got.includes(c))
/** 東西都拿到了：走到終點就算走完 */
export const readyFor = (m: Pick<Maze, 'items'>, got: readonly number[]) => leftItems(m, got).length === 0
/** 數字小路：下一顆要踩的石頭（格子；都踩完了、或不用照順序：-1） */
export const nextInOrder = (m: Pick<Maze, 'items' | 'ordered'>, got: readonly number[]) => (m.ordered ? (leftItems(m, got)[0] ?? -1) : -1)
/** 走到 c 能不能拿：是還沒拿的東西，而且（數字小路）是下一顆 */
export const canTake = (m: Pick<Maze, 'items' | 'ordered'>, got: readonly number[], c: number) => m.items.includes(c) && !got.includes(c) && (!m.ordered || nextInOrder(m, got) === c)

/** 現在要去哪一格：還有東西沒拿就去最順路的那一個（數字小路：下一顆），拿完了去終點 */
export function targetOf(m: Pick<Maze, 'cols' | 'rows' | 'links' | 'goal' | 'items' | 'ordered'>, at: number, got: readonly number[]): number {
  const left = leftItems(m, got)
  if (!left.length) return m.goal
  if (m.ordered) return left[0]
  // 東西很多（第 11、12 級的字母 6 個）：排列太多，先去最近的
  if (left.length > 6) {
    const d = distances(m, at)
    return left.reduce((a, b) => (d[b] < d[a] ? b : a))
  }
  return bestTour(m, at, left, m.goal).order[0]
}

/** 發呆提示、示範「往這裡走」：往現在要去的那一格走的下一格；已經在終點而且東西都拿了：-1 */
export function nextStep(m: Pick<Maze, 'cols' | 'rows' | 'links' | 'goal' | 'items' | 'ordered'>, at: number, got: readonly number[]): number {
  const p = shortest(m, at, targetOf(m, at, got))
  return p.length > 1 ? p[1] : -1
}

/**
 * 第 9、10 級要先拿的東西放哪：不在主要的路上（離路 ≥ ITEM_OFF 格，要轉進岔路才拿得到），從路上起點、終點以外的地方岔出去；
 * 盡量放在死路的盡頭。星星彼此至少隔 3 格。放不下：null（換一個迷宮）。
 */
export function placeItems(m: Pick<Maze, 'cols' | 'rows' | 'links'>, path: number[], extra: MazeExtra, rnd: Rnd, stars?: number): number[] | null {
  const { off, root } = offPath(m, path)
  const start = path[0]
  const goal = path[path.length - 1]
  const cells = Array.from({ length: m.cols * m.rows }, (_, c) => c).filter((c) => off[c] >= ITEM_OFF && root[c] !== start && root[c] !== goal)
  const ends = cells.filter((c) => degree(m.links, c) === 1)
  const need = extra === 'key' ? 1 : (stars ?? STAR_COUNT)
  const pool = ends.length >= need ? ends : cells
  if (extra === 'key') return pool.length ? [pick(pool, rnd)] : null
  const out: number[] = []
  const left = [...pool]
  while (out.length < need && left.length) {
    const c = left.splice(ri(left.length, rnd), 1)[0]
    if (out.every((x) => distances(m, x)[c] >= 3)) out.push(c)
  }
  return out.length === need ? out : null
}

/** 這一個符不符合這一級的設定：路夠長、岔路和轉彎在範圍內 */
export function fitsLevel(level: MazeLevel, m: Pick<Maze, 'cols' | 'rows' | 'links' | 'path'>): boolean {
  const L = MAZE_LEVELS[level]
  const ch = choicesOf(m.links, m.path)
  return m.path.length >= L.minLen && ch <= L.choices && ch >= (L.minChoices ?? 0) && turnsOf(m.cols, m.rows, m.path) >= (L.minTurns ?? 0)
}

/** 數字小路、字母迷宮這一級要找幾個、幾個放在岔路裡（第 6 級以上至少 1 個） */
export function findPlan(level: MazeLevel, mode: 'numbers' | 'letters', numMax = NUM_MIN): { count: number; off: number; minOff: number } {
  const count = mode === 'numbers' ? Math.min(numCap(numMax), NUM_CAP[level]) : Math.min(MAZE_LETTERS.length, LETTER_CAP[level])
  const share = OFF_SHARE[level]
  const off = share > 0 ? Math.max(1, Math.min(count, Math.round(count * share))) : 0
  return { count, off, minOff: level > BIG_LEVEL ? 2 : 1 }
}
const numCap = (n: number) => Math.min(NUM_TOP, Math.max(NUM_MIN, Math.floor(n)))

/**
 * 字母迷宮撿哪幾個字母（MAZE_LETTERS 裡、不重複，照 ABC 排好）。今天英文課上的字母在 MAZE_LETTERS 裡：一定有它。
 * 不跟上一次完全一樣（字母 ≥ 一半的時候盡量換掉一個）。
 */
export function pickLetters(count: number, rnd: Rnd = Math.random, today?: string, last?: readonly string[]): string[] {
  const pool = MAZE_LETTERS.split('')
  const n = Math.min(count, pool.length)
  const t = today?.toUpperCase()
  for (let k = 0; k < 8; k++) {
    const out = t && pool.includes(t) ? [t] : []
    const rest = pool.filter((l) => !out.includes(l))
    while (out.length < n) out.push(rest.splice(ri(rest.length, rnd), 1)[0])
    out.sort()
    if (!last || out.join('') !== [...last].sort().join('') || n >= pool.length) return out
  }
  return pool.slice(0, n)
}

/**
 * 數字小路、字母迷宮的東西放哪（不放在起點、終點）：off 個放在岔路裡（離路 ≥ minOff 格，盡量是死路的盡頭），其他放在起點到終點的路上；
 * 彼此至少隔 2 格，放不下就放寬成不同格就好；岔路不夠就放回路上。
 * 回傳的格子照「一路走過去會先遇到的順序」排好（路上的先後、同一條岔路裡近的先）：數字小路 1、2、3… 就照這個順序，踩起來是順路的。
 */
export function placeFinds(m: Pick<Maze, 'cols' | 'rows' | 'links'>, path: number[], count: number, off: number, minOff: number, rnd: Rnd): number[] {
  const { off: offBy, root } = offPath(m, path)
  const start = path[0]
  const goal = path[path.length - 1]
  const n = Math.min(count, m.cols * m.rows - 2)
  const dists = new Map<number, number[]>()
  const dist = (a: number, b: number) => {
    if (!dists.has(a)) dists.set(a, distances(m, a))
    return dists.get(a)![b]
  }
  const out: number[] = []
  const take = (pool: number[], want: number, gap: number) => {
    const left = pool.filter((c) => !out.includes(c))
    while (want > 0 && left.length) {
      const c = left.splice(ri(left.length, rnd), 1)[0]
      if (out.every((x) => dist(x, c) >= gap)) {
        out.push(c)
        want--
      }
    }
  }
  const all = Array.from({ length: m.cols * m.rows }, (_, c) => c).filter((c) => c !== start && c !== goal)
  const offCells = all.filter((c) => offBy[c] >= minOff)
  const ends = offCells.filter((c) => degree(m.links, c) === 1)
  const onPath = path.slice(1, -1)
  const wantOff = Math.min(off, n)
  take(ends, wantOff, 2)
  take(offCells, wantOff - out.length, 2)
  take(onPath, n - out.length, 2)
  take(onPath, n - out.length, 1)
  take(all.filter((c) => offBy[c] >= 1), n - out.length, 2)
  take(all, n - out.length, 1)
  const at = new Map(path.map((c, i) => [c, i]))
  return out.sort((a, b) => at.get(root[a])! - at.get(root[b])! || offBy[a] - offBy[b])
}

/**
 * 出一個迷宮：大小照級數，路夠長、岔路和轉彎在這一級的範圍內，不跟最近幾個一樣；起點、終點、主題、終點的東西、恐龍都隨機
 * （主題、終點的東西不跟上一次一樣）。第 9、10 級另外放鑰匙／星星。找不到完全符合的（極少見）：用最接近的那一個。
 */
export interface MazeOpts {
  /** 哪一種（沒給：plain） */
  mode?: MazeMode
  /** 數字小路到幾（numMaxOf，沒給：5） */
  numMax?: number
  /** 今天英文課上的字母（字母迷宮一定放它） */
  letter?: string
  /** 上一次字母迷宮撿的字母（不要完全一樣） */
  lastLetters?: readonly string[]
  /** 外形（T-180，只給一般的迷宮；沒給：square）。這一級放不下的外形換成輪替裡下一個放得下的 */
  shape?: ShapeId
}

export function makeMaze(level: MazeLevel, recent: { sigs?: readonly string[]; theme?: string; goal?: string } = {}, rnd: Rnd = Math.random, opts: MazeOpts = {}): Maze {
  const L = MAZE_LEVELS[level]
  const mode = opts.mode ?? 'plain'
  // 數字小路、字母迷宮不放鑰匙、星星（一次只找一種東西，LOAD-1）
  const extra = mode === 'plain' ? L.extra : undefined
  // 外形（T-180）：只給一般的迷宮；數字小路、字母迷宮照舊是方形
  const shape = mode === 'plain' ? shapeFor(level, opts.shape ?? 'square') : 'square'
  const { cols, rows } = shapeGrid(level, shape)
  const mask = shape === 'square' ? undefined : maskOf(shape, cols, rows)
  const { choices, minLen } = L
  // 第 9、10 級的 sig 後面多了鑰匙、星星的位置：比的時候只比迷宮本身
  const avoid = new Set((recent.sigs ?? []).slice(-RECENT_MAZES).map((x) => x.split(':').slice(0, 3).join(':')))
  /** 差多少才符合（0 = 符合；路長在挑終點時就保證了） */
  const miss = (links: number[], path: number[]) => {
    const ch = choicesOf(links, path)
    return Math.max(0, ch - choices) + Math.max(0, (L.minChoices ?? 0) - ch) + Math.max(0, (L.minTurns ?? 0) - turnsOf(cols, rows, path))
  }
  let best: { links: number[]; start: number; goal: number; path: number[]; items: number[]; score: number; gap: number } | null = null
  /** 有外形：已經找到幾個符合這一級的 */
  let fits = 0
  // 有外形的格子比較少，排得出這一級的路的比例低一點：多試幾次
  const tries = (level > 5 ? 1500 : 400) * (mask ? 3 : 1)
  for (let k = 0; k < tries; k++) {
    const links = carve(cols, rows, rnd, L.branchy ?? 0, mask)
    const start = mask ? farEnd({ cols, rows, links }, mask.cells, rnd) : ri(cols * rows, rnd)
    const dist = distances({ cols, rows, links }, start)
    // 有外形：起點、終點在形狀的兩頭（直線距離也要夠遠，不會繞一大圈又回到旁邊）
    const far = dist.map((d, c) => [d, c] as const).filter(([d, c]) => d + 1 >= minLen && (!mask || apart(cols, start, c) >= mask.span))
    if (!far.length) continue
    const goal = pick(far, rnd)[1]
    const path = shortest({ cols, rows, links }, start, goal)
    const sig = sigOf(cols, rows, links, start, goal)
    if (avoid.has(sig)) continue
    const score = miss(links, path)
    if (mask) {
      // 有外形（T-180）：只收符合這一級的；符合的多找幾個（shapePicks），挑路長、岔路、轉彎、拿完東西再到終點的步數
      // 都最接近這一級方形的那一個（形狀裡格子少，不挑的話路短、星星離路近，會比方形簡單）
      if (score > 0) continue
      let items: number[] = []
      if (extra) {
        const placed = spreadItems({ cols, rows, links }, path, extra, rnd, L.stars, squareNorm(level).tour)
        if (!placed) continue
        items = placed
      }
      const gap = offNorm(level, { cols, rows, links }, path, items)
      if (!best || gap < best.gap) best = { links, start, goal, path, items, score, gap }
      if (++fits >= shapePicks(level) || best.gap <= SHAPE_CLOSE) break
      continue
    }
    if (best && score >= best.score) continue
    let items: number[] = []
    if (extra) {
      const placed = placeItems({ cols, rows, links }, path, extra, rnd, L.stars)
      if (!placed) continue
      items = placed
    }
    best = { links, start, goal, path, items, score, gap: 0 }
    if (score === 0) break
  }
  // 有外形但找不到符合這一級的（測試裡每種外形各 200 個都找得到）：改出方形，難度不跟著變
  if (mask && !best) return makeMaze(level, recent, rnd, { ...opts, shape: 'square' })
  // 理論上一定找得到；保險：一條直直的蛇形路（沒有岔路，第 9、10 級就不放鑰匙、星星）
  if (!best) {
    const links = Array<number>(cols * rows).fill(0)
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        const c = y * cols + x
        if (x < cols - 1) (links[c] |= 2), (links[c + 1] |= 8)
      }
    for (let y = 0; y < rows - 1; y++) {
      const x = y % 2 ? 0 : cols - 1
      links[y * cols + x] |= 4
      links[(y + 1) * cols + x] |= 1
    }
    const goal = (rows - 1) * cols + (rows % 2 ? cols - 1 : 0)
    best = { links, start: 0, goal, path: shortest({ cols, rows, links }, 0, goal), items: [], score: 0, gap: 0 }
  }
  const theme = pick(THEME_IDS.filter((t) => t !== recent.theme), rnd)
  // 終點的東西：對得上主題的那幾樣裡挑，不跟上一次一樣
  const goalId = pick(THEMES[theme].goals.filter((g) => g !== recent.goal), rnd)
  const { links, start, goal, path } = best
  let items = best.items
  let labels: string[] | undefined
  if (mode !== 'plain') {
    const fp = findPlan(level, mode, opts.numMax)
    items = placeFinds({ cols, rows, links }, path, fp.count, fp.off, fp.minOff, rnd)
    if (mode === 'numbers') labels = items.map((_, i) => String(i + 1))
    else {
      // 字母：放的位置隨機（不用照順序撿）
      const ls = pickLetters(items.length, rnd, opts.letter, opts.lastLetters)
      const shuffled = [...ls]
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = ri(i + 1, rnd)
        ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
      }
      labels = shuffled
    }
  }
  const ordered = mode === 'numbers'
  const tour = !items.length ? path.length - 1 : ordered ? orderLen({ cols, rows, links }, start, items, goal) : items.length > 6 ? greedyLen({ cols, rows, links }, start, items, goal) : bestTour({ cols, rows, links }, start, items, goal).len
  return {
    level,
    cols,
    rows,
    links,
    start,
    goal,
    path,
    ...(items.length && extra ? { extra } : {}),
    mode,
    shape,
    ...(mask ? { inside: mask.inside } : {}),
    items,
    ...(labels ? { labels } : {}),
    ...(ordered ? { ordered } : {}),
    tour,
    theme,
    goalId,
    dino: pick(WALKERS, rnd),
    sig: sigOf(cols, rows, links, start, goal) + (items.length ? `:${items.join('.')}` : ''),
  }
}

/**
 * 有外形的時候起點放哪（T-180）：從隨便一格走到最遠的那幾格（樹的一頭）裡挑一格。形狀裡格子少，隨便挑的起點常常排不出這一級要的長路；
 * 從一頭出發，路才排得出跟方形一樣長，起點、終點也自然在形狀的兩頭。
 */
function farEnd(m: Pick<Maze, 'cols' | 'rows' | 'links'>, cells: readonly number[], rnd: Rnd): number {
  const d = distances(m, pick(cells, rnd))
  const top = Math.max(...cells.map((c) => d[c]))
  return pick(
    cells.filter((c) => d[c] >= top - 1),
    rnd,
  )
}

/**
 * 有外形的迷宮先找幾個符合這一級的，再挑最像方形的。第 9 級以上（鑰匙、星星）格子跟方形差最多、要比的也多一樣（拿完東西的步數），多找一些。
 * 已經很像了（差距 ≤ SHAPE_CLOSE）就不用再找。
 */
export const shapePicks = (level: MazeLevel) => (MAZE_LEVELS[level].extra ? 40 : 12)
const SHAPE_CLOSE = 0.12

/** 這一級方形迷宮平常的樣子（路長、岔路、轉彎、拿完東西再到終點的步數，60 個的平均；固定的種子，每一級算一次） */
const normCache = new Map<MazeLevel, { len: number; choices: number; turns: number; tour: number }>()
export function squareNorm(level: MazeLevel) {
  let n = normCache.get(level)
  if (!n) {
    let s = 9001 + level
    const rnd = () => {
      s ^= s << 13
      s ^= s >>> 17
      s ^= s << 5
      return ((s >>> 0) % 1_000_000) / 1_000_000
    }
    const N = 60
    n = { len: 0, choices: 0, turns: 0, tour: 0 }
    for (let i = 0; i < N; i++) {
      const m = makeMaze(level, {}, rnd, { shape: 'square' })
      n.len += m.path.length / N
      n.choices += choicesOf(m.links, m.path) / N
      n.turns += turnsOf(m.cols, m.rows, m.path) / N
      n.tour += m.tour / N
    }
    normCache.set(level, n)
  }
  return n
}

/**
 * 跟這一級方形平常的樣子差多少：路長、岔路、轉彎、拿完東西再到終點的步數，各自用比例算，加起來。
 * 比方形短（簡單）的那一邊多算一倍：形狀裡格子少，容易偏簡單，寧可挑稍微長一點的。
 */
function offNorm(level: MazeLevel, m: Pick<Maze, 'cols' | 'rows' | 'links'>, path: number[], items: number[]): number {
  const n = squareNorm(level)
  const tour = items.length ? bestTour(m, path[0], items, path[path.length - 1]).len : path.length - 1
  const rel = (v: number, want: number) => (v < want ? 2 : 1) * (Math.abs(v - want) / Math.max(1, want))
  return rel(path.length, n.len) + Math.abs(choicesOf(m.links, path) - n.choices) / Math.max(1, n.choices) + rel(turnsOf(m.cols, m.rows, path), n.turns) + (items.length ? 2 * rel(tour, n.tour) : 0)
}

/** 從 set 裡任一格出發，每一格要走幾步（走不到：-1） */
function distFromSet(m: Pick<Maze, 'cols' | 'rows' | 'links'>, set: Iterable<number>): number[] {
  const dist = Array<number>(m.cols * m.rows).fill(-1)
  const q: number[] = []
  for (const c of set) {
    dist[c] = 0
    q.push(c)
  }
  for (let i = 0; i < q.length; i++) {
    const c = q[i]
    for (let d = 0; d < 4; d++) {
      if (!(m.links[c] & BIT[d])) continue
      const nb = step(m.cols, m.rows, c, d)
      if (nb >= 0 && dist[nb] < 0) {
        dist[nb] = dist[c] + 1
        q.push(nb)
      }
    }
  }
  return dist
}

/**
 * 有外形的時候鑰匙、星星放哪（T-180）：規則跟 placeItems 一樣（離路 ≥ ITEM_OFF 格、不從起點終點岔出去、盡量是死路的盡頭、星星彼此隔 ≥ 3 格），
 * 但一顆一顆挑「離已經要走的路最遠」的那一格（分散到不同的岔路、走到最深的地方），不是隨便放；
 * 形狀裡格子少，隨便放的話星星常常擠在同一條岔路，拿完再到終點的步數只有方形的六、七成。
 * 每一顆在最遠的那幾格裡隨機挑（jitter），放幾次，挑拿完再到終點的步數最接近 want（這一級方形平常的步數）的。放不下：null。
 */
export function spreadItems(m: Pick<Maze, 'cols' | 'rows' | 'links'>, path: number[], extra: MazeExtra, rnd: Rnd, stars: number | undefined, want: number): number[] | null {
  const { off, root } = offPath(m, path)
  const start = path[0]
  const goal = path[path.length - 1]
  const cells = Array.from({ length: m.cols * m.rows }, (_, c) => c).filter((c) => m.links[c] && off[c] >= ITEM_OFF && root[c] !== start && root[c] !== goal)
  const ends = cells.filter((c) => degree(m.links, c) === 1)
  const need = extra === 'key' ? 1 : (stars ?? STAR_COUNT)
  const pool = ends.length >= need ? ends : cells
  if (pool.length < need) return null
  const from = new Map<number, number[]>()
  const dist = (a: number) => {
    if (!from.has(a)) from.set(a, distances(m, a))
    return from.get(a)!
  }
  let best: { items: number[]; miss: number } | null = null
  for (let k = 0; k < 6; k++) {
    // 第一次最分散（每一顆都挑最遠的），之後放寬一點（最遠的 jitter 格以內隨機），步數才有得挑
    const jitter = k === 0 ? 0 : 1 + ri(3, rnd)
    const tree = new Set(path)
    const out: number[] = []
    while (out.length < need) {
      const reach = distFromSet(m, tree)
      const ok = pool.filter((c) => !out.includes(c) && out.every((x) => dist(x)[c] >= 3))
      if (!ok.length) break
      const top = Math.max(...ok.map((c) => reach[c]))
      const c = pick(
        ok.filter((x) => reach[x] >= top - jitter),
        rnd,
      )
      out.push(c)
      // 這一顆到路上的那一段也算「要走的路」，下一顆離它遠一點
      for (let x = c; !tree.has(x); ) {
        tree.add(x)
        const r = reach[x]
        let nx = -1
        for (let d = 0; d < 4 && nx < 0; d++) {
          const nb = step(m.cols, m.rows, x, d)
          if (nb >= 0 && m.links[x] & BIT[d] && reach[nb] === r - 1) nx = nb
        }
        if (nx < 0) break
        x = nx
      }
    }
    if (out.length < need) continue
    const miss = Math.abs(bestTour(m, start, out, goal).len - want)
    if (!best || miss < best.miss) best = { items: out, miss }
    if (miss === 0) break
  }
  return best ? best.items : null
}

/** 兩格的直線距離（格） */
const apart = (cols: number, a: number, b: number) => Math.hypot((a % cols) - (b % cols), Math.floor(a / cols) - Math.floor(b / cols))

/**
 * 每種外形在哪幾級出（T-180）。格子大小不變（平板上不比方形小），列數又被平板的高度卡住，形狀裡的格子比方形少；
 * 只列出「排得出來、而且跟這一級方形差不多難」的級：每一級每種外形用 200 個種子出，全部排得出來，
 * 而且平均的路長 ≥ 方形的 85%、岔路數跟方形差 ≤ max(0.5, 25%)、轉彎數是方形的 80%～125%、
 * 收完東西再走到終點的總步數 ≥ 方形的 85%（scripts/test-puzzle-maze.ts 再驗一次）。
 * 圓、愛心比較「空」，在列數剛升上去之前的那幾級（例如 5 列的第 7、8 級）放不下，那幾級跳過，輪到它就換下一個。
 * 第 10～12 級（7 列、星星 3～5 顆）：總步數有上限（形狀裡 n 格的樹，收完再到終點最多 2(n−1) − 路長），方形 70 格，
 * 外形要有約 47 格以上才排得到方形的 85%。圓（34 格）、愛心（37 格）怎麼畫都放不到那麼多（總步數只有方形的 0.6～0.75），這幾級跳過
 * （PM 2026-12-15 同意）；恐龍、車子、房子為了這個畫胖了（47、58、54 格），魚、雲 47 格。
 */
export const SHAPE_LEVELS: Record<ShapeId, readonly MazeLevel[]> = {
  square: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  heart: [3, 4, 5, 6],
  fish: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  house: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  dino: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  circle: [5, 6],
  car: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  cloud: [1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
}
export const shapeFits = (level: MazeLevel, shape: ShapeId) => SHAPE_LEVELS[shape]?.includes(level) ?? false
/** 要出的外形這一級放不下：照輪替的順序往後找第一個放得下的（方形一定放得下） */
export function shapeFor(level: MazeLevel, want: ShapeId): ShapeId {
  const i = Math.max(0, SHAPE_ORDER.indexOf(want))
  for (let k = 0; k < SHAPE_ORDER.length; k++) {
    const s = SHAPE_ORDER[(i + k) % SHAPE_ORDER.length]
    if (shapeFits(level, s)) return s
  }
  return 'square'
}
/** 輪替的下一個外形 */
export const nextShape = (s: ShapeId): ShapeId => SHAPE_ORDER[(Math.max(0, SHAPE_ORDER.indexOf(s)) + 1) % SHAPE_ORDER.length]

/** 東西很多時的路長（先去最近的）：跟 targetOf 的走法一樣 */
function greedyLen(m: Pick<Maze, 'cols' | 'rows' | 'links'>, from: number, items: readonly number[], goal: number): number {
  const left = [...items]
  const order: number[] = []
  let c = from
  while (left.length) {
    const d = distances(m, c)
    const i = left.reduce((a, _, k) => (d[left[k]] < d[left[a]] ? k : a), 0)
    c = left.splice(i, 1)[0]
    order.push(c)
  }
  return orderLen(m, from, order, goal)
}

/**
 * 手指（或點的那一格）在 target：從 at 沿著通的路走過去要經過哪幾格（不含 at）。走不過去（隔著牆、不在同一條直路上）：空陣列。
 * - 相鄰而且通：走一步。
 * - 同一列／同一欄、中間每一格都通：一路走過去（手指拖得快、一下跨過兩格）。
 * - 斜對角：先橫再直或先直再橫，有一條通就走（手指在轉角切過去）。
 */
export function walkTo(m: Pick<Maze, 'cols' | 'rows' | 'links'>, at: number, target: number): number[] {
  if (at === target || target < 0) return []
  const ax = at % m.cols
  const ay = Math.floor(at / m.cols)
  const tx = target % m.cols
  const ty = Math.floor(target / m.cols)
  const line = (from: number, fx: number, fy: number, gx: number, gy: number): number[] | null => {
    const out: number[] = []
    let c = from
    let x = fx
    let y = fy
    while (x !== gx || y !== gy) {
      const nx = x + Math.sign(gx - x)
      const ny = y + (nx === x ? Math.sign(gy - y) : 0)
      const nb = ny * m.cols + nx
      if (!linked(m, c, nb)) return null
      out.push(nb)
      c = nb
      x = nx
      y = ny
    }
    return out
  }
  if (ax === tx || ay === ty) return line(at, ax, ay, tx, ty) ?? []
  if (Math.abs(ax - tx) === 1 && Math.abs(ay - ty) === 1) {
    for (const [cx, cy] of [
      [tx, ay],
      [ax, ty],
    ]) {
      const corner = cy * m.cols + cx
      if (linked(m, at, corner) && linked(m, corner, target)) return [corner, target]
    }
  }
  return []
}

// ── 進度 ─────────────────────────────────────────────────────

export interface MazeState extends LevelState {
  /** 最近走過的迷宮（sigOf） */
  sigs: string[]
  theme?: string
  goal?: string
  /** 下一個出哪一種（T-171：plain → numbers → letters 輪流）。舊的進度沒有：已經走過迷宮的從數字小路開始（新東西先來），新的從一般的開始 */
  mode?: MazeMode
  /** 已經示範過的玩法（數字小路、字母迷宮第一次各示範一次） */
  modes?: MazeMode[]
  /** 上一次字母迷宮撿的字母 */
  letters?: string[]
  /** 下一個一般迷宮出什麼外形（T-180：方形、愛心、魚…輪流；沒有：方形） */
  shape?: ShapeId
}

export function normalizeMaze(raw: unknown): MazeState {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Partial<MazeState>
  const level = Number.isInteger(o.level) ? Math.min(MAZE_MAX, Math.max(1, o.level as number)) : 1
  const recent = Array.isArray(o.recent) ? o.recent.filter((x) => x && typeof x.date === 'string').map((x) => ({ date: x.date, ok: !!x.ok })) : []
  const taught = Array.isArray(o.taught) ? o.taught.filter((x) => Number.isInteger(x)) : []
  const sigs = Array.isArray(o.sigs) ? o.sigs.filter((x) => typeof x === 'string').slice(-RECENT_MAZES) : []
  const isMode = (x: unknown): x is MazeMode => MAZE_MODES.includes(x as MazeMode)
  const mode: MazeMode = isMode(o.mode) ? o.mode : sigs.length ? 'numbers' : 'plain'
  const modes = Array.isArray(o.modes) ? [...new Set(o.modes.filter(isMode))] : []
  const letters = Array.isArray(o.letters) ? o.letters.filter((x) => typeof x === 'string' && MAZE_LETTERS.includes(x) && x.length === 1) : []
  const shape = SHAPE_ORDER.includes(o.shape as ShapeId) ? (o.shape as ShapeId) : undefined
  return {
    level,
    recent,
    taught,
    sigs,
    ...(typeof o.theme === 'string' ? { theme: o.theme } : {}),
    ...(typeof o.goal === 'string' ? { goal: o.goal } : {}),
    mode,
    modes,
    ...(letters.length ? { letters } : {}),
    ...(shape ? { shape } : {}),
  }
}

/** 這一種的下一種（輪流） */
export const nextMode = (m: MazeMode): MazeMode => MAZE_MODES[(MAZE_MODES.indexOf(m) + 1) % MAZE_MODES.length]

/**
 * 走完一個：記住這個迷宮、照結果升降級。
 * T-158（家長 2026-11-16：孩子覺得太簡單）：自己走、順利走完（smooth：第一次就對、而且沒有走很久）直接升一級；
 * 其他照邏輯遊戲同一套（最近 8 個 7 個對、分 3 天升一級；最近 6 個 ≤ 3 個對退一級）。已經有的進度照用，不重設。
 */
export function afterMaze(s: MazeState, m: Pick<Maze, 'sig' | 'theme' | 'goalId'> & Partial<Pick<Maze, 'mode' | 'labels' | 'shape'>>, r: { date: string; ok: boolean; counted: boolean; smooth?: boolean }): MazeState {
  const sigs = [...s.sigs.filter((x) => x !== m.sig), m.sig].slice(-RECENT_MAZES)
  const lv = r.counted && r.ok && r.smooth && s.level < MAZE_MAX ? { ...s, level: s.level + 1, recent: [] } : stepLevel(s, { date: r.date, first: r.ok, counted: r.counted }, MAZE_MAX)
  // T-171：走完一個就換下一種（中途離開的不換，下次還是同一種）
  const mode = nextMode(m.mode ?? 'plain')
  // T-180：一般的迷宮走完換下一個外形（從這一個實際出的外形往後輪；數字小路、字母迷宮不換）
  const shape = (m.mode ?? 'plain') === 'plain' ? { shape: nextShape(m.shape ?? 'square') } : {}
  return { ...s, ...lv, sigs, theme: m.theme, goal: m.goalId, mode, ...shape, ...(m.mode === 'letters' && m.labels ? { letters: [...m.labels].sort() } : {}) }
}

/** 孩子在「再一個」那裡自己選「難一點」：往上跳一級（最高 MAZE_MAX），這一級的紀錄重新算 */
export function harderMaze(s: MazeState): MazeState {
  return s.level >= MAZE_MAX ? s : { ...s, level: s.level + 1, recent: [] }
}

/** 「再一個」外面那一圈黃光（呼吸時最大 18px，draw/tools.css 的 draw-next-glow）：上下各留這麼多，才不會碰到旁邊的鈕 */
export const DONE_RING = 18
const clampTo = (lo: number, v: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * 走完停著、還能「難一點」的時候，右邊那一欄由上往下三顆：難一點、再一個、回首頁（家長平板錄影：以前「再一個／回首頁」那一欄
 * 從上到下整欄都是它的盒子，蓋在「難一點」上面，點了沒反應；而且那一欄只往下挪固定的 170px，畫面矮一點最下面的回首頁就出界）。
 * h 是作答區的高（.mz-play，已經扣掉最下面 2 cm，TOUCH-5）。三顆照 h 縮放（各有最小值，三歲的手點得到），間距平均分、整組上下置中。
 * 回傳的都是 px，從作答區的上緣算：harderTop 是「難一點」的上緣，colTop 是「再一個」的上緣，gap 是「再一個」下緣到「回首頁」上緣（含黃光）。
 */
export function doneStack(h: number) {
  const harder = Math.round(clampTo(96, h * 0.22, 140))
  const again = Math.round(clampTo(104, h * 0.27, 176))
  const home = Math.round(clampTo(88, h * 0.2, 136))
  const body = harder + again + DONE_RING * 2 + home
  const gap = Math.round(clampTo(16, (h - body) / 4, 48))
  const harderTop = Math.round(Math.max(0, (h - body - gap * 2) / 2))
  return { harder, again, home, harderTop, colTop: harderTop + harder + gap + DONE_RING, gap: gap + DONE_RING }
}

/** 這一個算不算「第一次就對」：沒靠提示、走的步數 ≤ 最短的 ＋ detour（第 1～5 級是 DETOUR） */
export const mazeOk = (r: { steps: number; shortest: number; led: boolean; detour?: number }) => !r.led && r.steps <= r.shortest + (r.detour ?? DETOUR)

/** 順利走完不算「走很久」：15 秒 ＋ 最短的每一步 2.5 秒（3×3 約 25 秒、10×7 拿星星約 1.5 分鐘）。畫面上不計時，只拿來決定要不要直接升級 */
export const SMOOTH_BASE_MS = 15_000
export const SMOOTH_STEP_MS = 2_500
export const mazeSmooth = (r: { ok: boolean; ms: number; shortest: number }) => r.ok && r.ms <= SMOOTH_BASE_MS + SMOOTH_STEP_MS * r.shortest

/**
 * 示範（手帶著恐龍走一步）只在新的玩法第一次出現時做：一般的迷宮教過一次就好（T-158 以前每一級都示範一次，示範的那一個不算升級），
 * 第 9 級的鑰匙、第 10 級的星星第一次各示範一次（第 11、12 級也是星星，不再示範）。
 * T-171：數字小路、字母迷宮第一次各示範一次（記在 modes）。
 */
export const demoKind = (level: MazeLevel) => MAZE_LEVELS[level].extra ?? 'plain'
export const needsDemo = (taught: readonly number[], level: MazeLevel, mode: MazeMode = 'plain', modes: readonly MazeMode[] = []) =>
  mode !== 'plain' ? !modes.includes(mode) : !taught.some((l) => l >= 1 && l <= MAZE_MAX && demoKind(l as MazeLevel) === demoKind(level))

// ── 遊戲角：先選小迷宮、大迷宮（T-184，T-181 設計稿第二節 G2、G4）────────────

/**
 * 遊戲角只出一般的迷宮（G2：遊戲角回到純玩）。數字小路、字母迷宮的程式和進度留著（mode 照舊輪流記），
 * 只是遊戲角不出；課裡用的是各課自己的迷宮（english/LetterMaze、math/Path），不受影響。
 */
export const CORNER_MAZE_MODE: MazeMode = 'plain'

/** 小迷宮：5×4、兩個岔路（累的晚上自己選小的，G4） */
export const SMALL_MAZE: MazeLevel = 4

/** 他現在的等級比小迷宮大兩級以上才先問大小（差不多大就直接出他的等級，不多一步） */
export const asksSize = (level: MazeLevel) => level >= SMALL_MAZE + 2

/** 這一次出哪一級：小迷宮是 SMALL_MAZE（他的等級更小就用他的），大迷宮是他自己的等級 */
export const sizedLevel = (level: MazeLevel, small: boolean): MazeLevel => (small ? (Math.min(level, SMALL_MAZE) as MazeLevel) : level)

/**
 * 走完一個小迷宮：記住這個迷宮、換下一個外形，但**不動他的等級**（不升也不降，大迷宮照樣是他自己按到的那一級）。
 */
export function afterSmallMaze(s: MazeState, m: Parameters<typeof afterMaze>[1], r: Parameters<typeof afterMaze>[2]): MazeState {
  const next = afterMaze(s, m, { ...r, counted: false })
  return { ...next, level: s.level, recent: s.recent }
}
