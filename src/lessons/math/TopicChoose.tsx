import { useEffect, useState } from 'react'
import { db } from '../../lib/db'
import { logAttempt } from '../../lib/record'
import { shuffle } from '../../lib/random'
import { Quiz, type PartCtx, type QuizResult, type QuizSpec } from './kit'
import { TOPIC_GAME, topicOptions, type PosWord, type Shape, type SizeWord, type TopicQ } from './topic-plan'
import { SHAPE_COLORS, ShapeView, SizeView, WhereView } from './topic-art'
import './topic.css'

type ChooseQ = Extract<TopicQ, { kind: 'where' | 'tapsize' | 'tapshape' }>

/** 選項的中文（aria-label，給大人和測試看） */
const ZH: Record<string, string> = {
  on: '上面',
  under: '下面',
  in: '裡面',
  front: '前面',
  behind: '後面',
  big: '大的',
  small: '小的',
  long: '長的',
  short: '短的',
  tall: '高的',
  low: '矮的',
  circle: '圓形',
  square: '正方形',
  triangle: '三角形',
}

/** 選項的 id（跟 topic-plan.ts 的 topicOptions 一樣：`${i}:${詞}`） */
const optId = (i: number, w: string) => `${i}:${w}`
const wordOf = (id: string) => id.slice(id.indexOf(':') + 1)

/**
 * 今天的小主題的點選（T-174 A2）：3 選 1，用 kit.tsx 的 Quiz（聽完才算、搶點、閒置、答錯第一次／第二次都在 Quiz 裡）。
 * - where（在哪裡）：3 張圖，同一隻貓在桌子上面／桌子下面／箱子裡面；樹那組是同一隻小兔子在樹前面／樹後面（只露耳朵）／樹上面。
 *   「Under! Where is the cat under the table?」；錯了說出他點的那張在哪裡（On the box! 這種 ma.is.*），再問一次。
 * - tapsize（點大小長短高矮）：同一種東西、差很多。大小是球（底部對齊）、長短是積木火車（三條上下排、左邊對齊）、高矮是積木塔（底部對齊）。
 *   「Big! Tap the big one!」；錯了「This one is small.」。
 * - tapshape（點形狀）：3 個形狀，正放、大小相近、顏色隨機（跟形狀沒關係）。「Circle! Tap the circle!」；錯了「Square! Four sides.」。
 * 這個 game 還沒有任何作答紀錄（第一次玩；讀不到就當第一次）：手先做一次（spec.demo，Watch me! → 念題目 → 點答案 → Your turn!）。
 * 題型示範沒有另外加 format（要改 ../formats.ts），改用「這個 game 有沒有紀錄」判斷。
 * 記錄照 Review.tsx：skill 是概念、game m-where／m-tap-size／m-tap-shape、options 是 topicOptions、answer 是要的那一個的 id。
 */
export function TopicChoosePart({ ctx, q }: { ctx: PartCtx; q: ChooseQ }) {
  /** 要不要先示範：null 是還在讀資料庫 */
  const [demo, setDemo] = useState<boolean | null>(null)
  const [colors] = useState(() => shuffle(SHAPE_COLORS))
  useEffect(() => {
    let on = true
    db.attempts
      .where('game')
      .equals(TOPIC_GAME[q.kind])
      .count()
      .then(
        (n) => on && setDemo(n === 0),
        () => on && setDemo(true),
      )
    return () => {
      on = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const words: string[] = q.options
  const answer = optId(
    words.findIndex((w) => w === q.word),
    q.word,
  )
  const tree = q.kind === 'where' && q.options.some((w) => w === 'front' || w === 'behind')
  const len = q.kind === 'tapsize' && (q.word === 'long' || q.word === 'short')
  /** 錯了、提示時說的話 */
  const say1 = (w: string): string => {
    if (q.kind === 'where') return tree && w === 'on' ? 'ma.is.on.tree' : `ma.is.${w}`
    if (q.kind === 'tapsize') return `ma.this.${w}`
    return `ma.shape.${w}`
  }
  const prompt =
    q.kind === 'where' ? [`ma.kw.${q.word}`, tree && q.word === 'on' ? 'ma.where.on.tree' : `ma.where.${q.word}`] : [`ma.kw.${q.word}`, `ma.tap.${q.word}`]

  const view = (w: string, i: number) => {
    if (q.kind === 'where') return <WhereView word={w as PosWord} tree={tree} />
    if (q.kind === 'tapsize') return <SizeView word={w as SizeWord} />
    return <ShapeView shape={w as Shape} color={colors[i % colors.length]} />
  }

  const answered = (r: QuizResult) => {
    void logAttempt({
      station: 'math',
      game: TOPIC_GAME[q.kind],
      itemId: q.word,
      skill: q.concept,
      // 手示範過、或第一次點的時候手正指著答案（T-111）：一起練
      phase: r.shown || r.led ? 'guided' : 'quiz',
      level: 1,
      options: topicOptions(q),
      answer,
      taps: r.taps,
      firstTryCorrect: r.firstTry,
      attempts: r.taps.length,
      responseMs: r.ms,
      hintUsed: r.hinted,
      heard: r.heard,
      metrics: { lesson: ctx.lesson.n, ...(r.early ? { early: r.early } : {}), ...(r.hinted ? { retaught: 1 } : {}), ...(r.shown ? { shown: 1 } : r.led ? { led: 1 } : {}) },
    })
    // 一起練（手示範過）照樣算進來；沒聽完就點的不算（跟 Review.tsx 一樣）
    ctx.done(r.heard ? 1 : 0, r.heard && !r.firstTry ? 1 : 0)
  }

  const variant = q.kind === 'where' ? 'is-where' : q.kind === 'tapshape' ? 'is-shape' : len ? 'is-len' : 'is-size'
  if (demo === null) return <div className={`tp-choose ${variant}`} data-topic-kind={q.kind} data-topic-word={q.word} />
  const spec: QuizSpec = {
    id: `${q.kind}-${q.word}`,
    demo,
    prompt,
    answer,
    correction: [say1(q.word)],
    wrong: (picked) => [say1(wordOf(picked))],
    options: words.map((w, i) => ({
      id: optId(i, w),
      label: ZH[w] ?? w,
      view: (
        <div className="tp-opt" data-option={w}>
          {view(w, i)}
        </div>
      ),
    })),
  }
  return (
    <div className={`tp-choose ${variant}`} data-topic-kind={q.kind} data-topic-word={q.word}>
      <Quiz spec={spec} host={ctx.host} onDone={answered} showing={ctx.demo} />
    </div>
  )
}
