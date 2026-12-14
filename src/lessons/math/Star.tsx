import { useEffect, useState } from 'react'
import { logAttempt } from '../../lib/record'
import { say } from '../../lib/audio'
import { Emoji } from '../../art/Emoji'
import { pilePos, starQ, starSkill } from './plan'
import { Fade, Quiz, type PartCtx, type QuizResult } from './kit'

/** 星星的記號（不是獎品，是「這題比較難」的記號） */
function StarMark() {
  return (
    <svg className="ma-star-mark" viewBox="0 0 48 48" aria-hidden="true">
      <path d="M24 4l5.9 12.6 13.6 1.6-10 9.4 2.6 13.5L24 34.4 11.9 41.1l2.6-13.5-10-9.4 13.6-1.6z" fill="#F2C14E" stroke="#2E2A25" strokeWidth={3} strokeLinejoin="round" />
    </svg>
  )
}

/**
 * 星星挑戰題（T-174 A2，設計稿 2-5）：每堂一題，題目旁邊一顆星。波波先說 A tricky one!。
 * 只出 3 歲範圍裡比較難的樣子：5 個打散的數一數（How many? 4 選 1）、4 選 1 找數字（plan.ts 的 starQ）。
 * 答錯：Tricky! Let's look together.，手指出答案（kit 的 Quiz 第二次錯的做法）；不記進熟練、不影響明天上什麼
 * （skill 是 stretch: 開頭；這一段交出去的成績是 0 題，plan.ts 的 partDone 也不算 star）。
 * 教過的數字湊不出 4 選 1 的日子沒有挑戰題，直接往下。
 */
export function StarPart({ ctx }: { ctx: PartCtx }) {
  const [q] = useState(() => starQ(ctx.lesson))
  const [pos] = useState(() => (q?.kind === 'count5' ? pilePos(q.n) : null))
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (!q) {
      ctx.done(0, 0)
      return
    }
    let on = true
    void say('ma.star').then(() => on && setReady(true))
    return () => {
      on = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  if (!q) return null

  const answered = (r: QuizResult) => {
    void logAttempt({
      station: 'math',
      game: q.kind === 'find4' ? 'm-star-find' : 'm-star-count',
      itemId: String(q.n),
      skill: starSkill(q),
      phase: r.shown || r.led ? 'guided' : 'quiz',
      level: 1,
      options: q.options.map(String),
      answer: String(q.n),
      taps: r.taps,
      firstTryCorrect: r.firstTry,
      attempts: r.taps.length,
      responseMs: r.ms,
      hintUsed: r.hinted,
      heard: r.heard,
      metrics: { lesson: ctx.lesson.n, stretch: 1, ...(r.early ? { early: r.early } : {}), ...(r.shown ? { shown: 1 } : r.led ? { led: 1 } : {}) },
    })
    ctx.done(0, 0)
  }

  return (
    <div className="ma-fill ma-star" data-star={q.kind}>
      <StarMark />
      {ready && (
        <Fade id="star">
          <Quiz
            host={ctx.host}
            onDone={answered}
            showing={ctx.demo}
            spec={{
              id: 'star',
              format: q.kind === 'find4' ? 'ma-find' : 'ma-howmany',
              prompt: q.kind === 'find4' ? [`m.ask.num.${q.n}`, `m.findnum.${q.n}`] : ['m.howmany'],
              correction: [q.kind === 'find4' ? `m.thisis.${q.n}` : `m.total.${q.n}`],
              // 比較難的題目：錯第一次就一起看（Tricky! Let's look together.），再問一次
              wrong: () => ['ma.star.miss'],
              answer: String(q.n),
              top:
                q.kind === 'count5' && pos ? (
                  <div className="ma-pile">
                    <div className="ma-pile-scatter" data-scatter="">
                      {pos.map((p, k) => (
                        <div key={k} style={{ left: `${p.x}%`, top: `${p.y}%`, width: `${p.size}cqw`, height: `${p.size}cqw` }}>
                          <Emoji name={q.icon} />
                        </div>
                      ))}
                    </div>
                  </div>
                ) : undefined,
              options: q.options.map((x) => ({ id: String(x), label: String(x), view: <span className="glyph num">{x}</span> })),
            }}
          />
        </Fade>
      )}
    </div>
  )
}
