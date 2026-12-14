// 中文課一堂的每一步（T-136：一天兩篇，一舊一新）。純函式，不碰畫面、資料庫：scripts/test-zh-course.ts 直接測；Lesson.tsx 照著走。
import { longOf, questionsOf, type ZhQuestion, type ZhText } from './data'
import { glyphQuestion, glyphQuestionFor, needsDemo, type GlyphLevel, type GlyphQuestion, type GlyphState } from './match'
import { NO_STAGE4, type Stage4Plan } from './stage4'
import { flipBoard, mazeBoard, starQuestion, type PlayBoard, type ZhPlay } from './play'

/**
 * 這一堂的哪一段（T-136，家長 2026-11-11：一天兩篇，一舊一新）：舊篇（3 次前上的，跟原本的課一樣完整、大人可以跳過）、
 * 新篇（完整的一堂）、結尾小複習（前 1 次、前 7 次上的各一題）。
 */
export type Part = 'old' | 'new' | 'review'
/**
 * 這一堂的一步：念課文、一題選圖、找一樣的字、星星挑戰題。
 * 找一樣的字（T-174 A3）：play 有東西就換成翻翻牌（./ZhFlip.tsx）或迷宮（./ZhMaze.tsx），題目 q 一樣（要找的字、級數、牌面或迷宮裡的字）；
 * 沒有就是原本的字卡（./Glyph.tsx）。demo：手先示範（字卡：最初幾堂；翻翻牌、迷宮：第一次玩）。
 * 星星挑戰題（設計稿 2-5）：字卡出、有一點像的字，答錯不算（./play.ts 的 starQuestion、starAttempt）。
 */
export type Step =
  | { k: 'read'; t: ZhText; part: Part; qs: ZhQuestion[]; go: string }
  | { k: 'quiz'; t: ZhText; part: Part; q: ZhQuestion; first: boolean }
  | { k: 'glyph'; t: ZhText; part: Part; q: GlyphQuestion; demo: boolean; play?: PlayBoard }
  | { k: 'star'; t: ZhText; part: Part; q: GlyphQuestion }

/**
 * 找一樣的字這一段的選項（T-174 A3；都沒給就跟以前一模一樣）：
 * - play：今天的玩法（./play.ts，Lesson.tsx 用 lib/variety.ts 輪流挑）；
 * - seen：翻翻牌、迷宮玩過了沒（沒玩過的第一次手先示範）；
 * - book：家長填的課本的字（已經篩過有字形的，./play.ts 的 bookUsable），找一樣的字優先拿來當要找的字。
 */
export interface StepOpts {
  play?: ZhPlay
  seen?: Partial<Record<Exclude<ZhPlay, 'card'>, boolean>>
  book?: readonly string[]
}

/** 一步在上面的進度佔幾格：課文一行一格、一題一格 */
export const weight = (s: Step) => (s.k === 'read' ? s.t.lines.length : 1)

/** 聊一聊卡片上往下走的按鈕 */
const goOf = (after: Step | undefined, part: Part) =>
  !after ? '下課' : after.k === 'quiz' ? '去選圖' : after.k === 'glyph' ? '去找字' : part === 'old' ? '去上新的' : '下一步'

/** 一篇完整的一堂（舊篇、新篇一模一樣，家長 2026-11-11：「舊跟原始課文一樣就好」）：念課文 → 聊一聊 → 每個紅字一題 → 找一樣的字 */
function lessonOf(t: ZhText, part: 'old' | 'new', run: number, done: ReadonlySet<number>, lv: () => GlyphLevel, rnd: () => number, book: () => string | null): Step[] {
  const qs = questionsOf(t, done)
  const gq = glyph(t, run, lv, rnd, book())
  return [{ k: 'read', t, part, qs, go: '' }, ...qs.map((q): Step => ({ k: 'quiz', t, part, q, first: false })), ...(gq ? [{ k: 'glyph' as const, t, part, q: gq, demo: false }] : [])]
}

/**
 * 找字一題：輪到 4 選 1 但這一篇出不了（找不到有一點像的字），退回第 3 級出。
 * ch：家長填的課本的字（T-174 A3）：有的話先用它當要找的字（干擾字照舊從這一篇課文挑）；出不了再照原本的紅字出。
 */
function glyph(t: ZhText, run: number, lv: () => GlyphLevel, rnd: () => number, ch: string | null = null): GlyphQuestion | null {
  const level = lv()
  const one = (l: GlyphLevel) => (ch ? glyphQuestionFor(t, ch, ch, l, rnd) : null) ?? glyphQuestion(t, run, l, rnd)
  return (level === 4 ? one(4) : null) ?? one(level === 4 ? 3 : level)
}

/**
 * 排出這一堂的每一步（data.ts 的 questionsOf、match.ts 的 glyphQuestion，題型都是現有的）：
 * - 舊篇、新篇：一模一樣的完整一堂（lessonOf）。舊篇的找一樣的字換一個紅字考（run 2），跟第一次上的時候不一樣；
 * - 小複習：每篇一題「哪個是…？」（最後一個紅字那題）；選圖出不了就找一樣的字（run 3）。
 * 第一題選圖一出來手輪流點每一張（Quiz 的 first，T-135）；手示範找一樣的字只在這一堂第一次找字的時候。
 *
 * 4 歲的內容（T-150，s4：./stage4.ts 的 planToday；沒給就全照 3 歲）：
 * - s4.long：舊篇換成加長版（這一篇有寫的話，data.ts 的 longOf）：念的、選圖、找字都用加長版（找字的干擾字從加長版的字挑）。新篇照舊短版。
 * - s4.glyph4：最多幾題找字出 4 選 1（從這一堂第一題找字開始；'half' 是一半、至少 1 題）；其他題照第 3 級出。
 *   找字現在第 4 級，但這一堂沒輪到 4 選 1 的題目也照第 3 級出（沒有門的時候不會到第 4 級）。
 * - s4.demo4：第一題 4 選 1 手先示範。
 */
export function stepsOf(
  p: { t: ZhText; n: number; old: ZhText | null; review: ZhText[] },
  done: ReadonlySet<number>,
  g: GlyphState,
  rnd: () => number = Math.random,
  s4: Stage4Plan = NO_STAGE4,
  opts: StepOpts = {},
): Step[] {
  const old = p.old && s4.long ? (longOf(p.old) ?? p.old) : p.old
  const base = (Math.min(g.level, 3) || 1) as GlyphLevel
  // 課本的字輪流用（從哪一個開始每次不一樣）；沒填就不碰亂數，跟以前排出來的一模一樣
  const bookAt = opts.book?.length ? Math.floor(rnd() * opts.book.length) : 0
  const build = (budget: number) => {
    let left = g.level >= 4 ? budget : 0
    const lv = (): GlyphLevel => (left-- > 0 ? 4 : base)
    let bi = bookAt
    const book = () => (opts.book?.length ? opts.book[bi++ % opts.book.length] : null)
    const raw: (Step | null)[] = [...(old ? lessonOf(old, 'old', 2, done, lv, rnd, book) : []), ...lessonOf(p.t, 'new', p.n, done, lv, rnd, book)]
    for (const r of p.review) {
      const rq = questionsOf(r, done)
      const q = rq[rq.length - 1]
      const rg = q ? null : glyph(r, 3, lv, rnd, book())
      raw.push(q ? { k: 'quiz', t: r, part: 'review', q, first: false } : rg ? { k: 'glyph', t: r, part: 'review', q: rg, demo: false } : null)
    }
    return raw.filter((s): s is Step => s != null)
  }
  let steps = build(s4.glyph4 === 'half' ? 0 : s4.glyph4)
  // 一半：先排一次數有幾題找字，再照一半排（至少 1 題）
  if (s4.glyph4 === 'half') steps = build(Math.max(1, Math.floor(steps.filter((s) => s.k === 'glyph').length / 2)))
  const fq = steps.findIndex((s) => s.k === 'quiz')
  const fg = steps.findIndex((s) => s.k === 'glyph')
  const f4 = s4.demo4 ? steps.findIndex((s) => s.k === 'glyph' && s.q.level === 4) : -1
  const out = steps.map((s, i): Step =>
    s.k === 'read'
      ? { ...s, go: goOf(steps[i + 1], s.part) }
      : s.k === 'quiz'
        ? { ...s, first: i === fq }
        : s.k === 'glyph'
          ? { ...s, demo: (i === fg && needsDemo(g)) || i === f4 }
          : s,
  )
  return withStar(withPlay(out, opts, rnd), p, g, rnd)
}

/**
 * 今天的玩法是翻翻牌或迷宮（T-174 A3，設計稿第四節）：舊篇、新篇各自的找一樣的字換成那個玩法（題目一樣，牌面、迷宮裡的字就是選項）。
 * 不換的：結尾小複習那一題（很快的一題，照舊字卡）、字卡要先示範的那一題（最初幾堂先學會字卡怎麼玩）、
 * 4 歲的 4 選 1（照 T-150 不動）。翻翻牌、迷宮沒玩過的話，第一次換的那一題手先示範。
 */
function withPlay(steps: Step[], opts: StepOpts, rnd: () => number): Step[] {
  const play = opts.play ?? 'card'
  if (play === 'card') return steps
  let first = !opts.seen?.[play]
  return steps.map((s): Step => {
    if (s.k !== 'glyph' || s.part === 'review' || s.demo || s.q.level > 3) return s
    const demo = first
    first = false
    return { ...s, demo, play: play === 'flip' ? flipBoard(s.q, rnd) : mazeBoard(s.q, rnd) }
  })
}

/**
 * 星星挑戰題（設計稿 2-5）：每堂一題，放在新篇的找一樣的字後面（中文課的流程裡沒有別的好位置；舊篇上完就下課的日子沒有）。
 * 字卡自己答對過（不再示範）才出；這一篇湊不出有一點像的字就沒有。考新篇的下一個紅字（跟找一樣的字那題不同）。
 */
function withStar(steps: Step[], p: { t: ZhText; n: number }, g: GlyphState, rnd: () => number): Step[] {
  if (!g.learned) return steps
  let at = -1
  steps.forEach((s, i) => {
    if (s.k === 'glyph' && s.part === 'new') at = i
  })
  if (at < 0) return steps
  const q = starQuestion(p.t, p.n + 1, g.level, rnd)
  if (!q) return steps
  return [...steps.slice(0, at + 1), { k: 'star', t: p.t, part: 'new', q }, ...steps.slice(at + 1)]
}
