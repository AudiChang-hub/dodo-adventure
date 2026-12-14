import { useEffect, useState } from 'react'
import { VisualView } from '../../ui/Visual'
import { logAttempt } from '../../lib/record'
import { pilePos, reviewQs, type Lesson, type ReviewQ } from './plan'
import { Emoji } from '../../art/Emoji'
import { mastered } from '../../lib/adaptive'
import { Balloon } from './skins'
import { Fade, Quiz, useLive, type PartCtx, type QuizResult } from './kit'
import { nextStep } from '../../ui/NextStep'

/**
 * 小複習：兩題。「Three! Where is three?」找出今天的數字（T-109 關鍵字放最前面）（找數字 m-find）、「How many?」數一數上面那一堆、點數字（有幾個 m-match）。
 * 兩題都是剛剛教過、數過、寫過的；一律 3 選 1，只教了 1、2 的那兩天沒有小複習（plan.ts 的 reviewQs）。
 * 兩種題型的泡泡樣子固定（數字／點點→數字卡）；這種題型還不會，手先做一次（kit.tsx 的 Quiz、../formats.ts）。
 */
/**
 * 有幾個的那一堆：這個數量已經熟了（count:N 熟練）就打散排（T-172，ADAPT-5），還沒熟照舊排整齊（ui/Visual 的 group）。
 * 位置在出題時就決定（plan.ts 的 pilePos），重畫不會亂跳。
 */
export function Pile({ icon, n }: { icon: string; n: number }) {
  const [pos] = useState(() => (mastered(`count:${n}`) ? pilePos(n) : null))
  if (!pos) return <VisualView v={{ t: 'group', icon, count: n }} />
  return (
    <div className="ma-pile-scatter" data-scatter="">
      {pos.map((p, k) => (
        <div key={k} style={{ left: `${p.x}%`, top: `${p.y}%`, width: `${p.size}cqw`, height: `${p.size}cqw` }}>
          <Emoji name={icon} />
        </div>
      ))}
    </div>
  )
}

/** skin：小遊戲裡的樣子（balloon：找數字的氣球；count：有幾個，T-172，數字卡照舊、上面那一堆） */
export function ReviewPart({ ctx, pick = reviewQs, skin }: { ctx: PartCtx; pick?: (l: Lesson) => ReviewQ[]; skin?: 'balloon' | 'count' }) {
  const [qs] = useState(() => pick(ctx.lesson))
  const [i, setI] = useState(0)
  const [missed, setMissed] = useState(0)
  /** 聽完才答的有幾題（沒聽完就點的是猜的，不算進「錯很多隔天重上」，T-109） */
  const [asked, setAsked] = useState(0)
  const q = qs[i]
  const live = useLive()
  // 今天沒有小複習（只教了 1、2，index.tsx 本來就會跳過）：直接下課，不留一個空的畫面
  useEffect(() => {
    if (!qs.length) ctx.done(0, 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  if (!q) return null

  const answered = async (r: QuizResult) => {
    void logAttempt({
      station: 'math',
      game: q.kind === 'find' ? 'm-find' : 'm-match',
      itemId: String(q.n),
      skill: q.kind === 'find' ? `num:${q.n}` : `count:${q.n}`,
      // 手示範過、或第一次點的時候手正指著答案（T-111）：一起練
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
      metrics: { lesson: ctx.lesson.n, ...(r.early ? { early: r.early } : {}), ...(r.hinted ? { retaught: 1 } : {}), ...(r.shown ? { shown: 1 } : r.led ? { led: 1 } : {}) },
    })
    // 一起練（手示範過）的本來就照樣算進來；沒聽完就點的不算
    const m = missed + (r.heard && !r.firstTry ? 1 : 0)
    const n = asked + (r.heard ? 1 : 0)
    setMissed(m)
    setAsked(n)
    if (i + 1 >= qs.length) return ctx.done(n, m)
    // 停在答完的這一題，等孩子點「下一步」才換題（T-118：不自己換）
    if (!(await nextStep()) || !live.current) return
    setI(i + 1)
  }

  return (
    <Fade id={i}>
      <Quiz
        host={ctx.host}
        onDone={answered}
        showing={ctx.demo}
        spec={{
          id: String(i),
          // 小遊戲（T-147）後面還有寫數字，不是這一堂的最後一題
          last: !skin && i + 1 >= qs.length,
          format: q.kind === 'find' ? 'ma-find' : 'ma-howmany',
          // 波波頭上的泡泡（T-96）：找數字＝那個數字；有幾個＝點點 → 空的數字卡（數一數、點數字）
          ask:
            q.kind === 'find' ? (
              <div className="ma-cue">
                <span className="glyph num ma-ask-num">{q.n}</span>
              </div>
            ) : (
              <div className="ma-cue">
                <span className="ma-ask-many">
                  <span className="ma-dots">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span className="ma-ask-card" />
                </span>
              </div>
            ),
          // 關鍵字放最前面（T-109）：Three! Where is three?；How many? 本來就只有關鍵字
          // 小遊戲（T-147）：Three! Pop the three!
          prompt: q.kind === 'find' ? [`m.ask.num.${q.n}`, skin === 'balloon' ? `ma.pop.${q.n}` : `m.findnum.${q.n}`] : ['m.howmany'],
          correction: [q.kind === 'find' ? `m.thisis.${q.n}` : `m.total.${q.n}`],
          // 錯第一次：「This is four.」再問一次（Where is three?／How many?）
          wrong: (picked) => [`m.thisis.${picked}`],
          answer: String(q.n),
          top:
            q.kind === 'howmany' ? (
              <div className="ma-pile">
                <Pile icon={q.icon} n={q.n} />
              </div>
            ) : undefined,
          options: q.options.map((x, k) => ({
            id: String(x),
            label: String(x),
            view: skin === 'balloon' ? <Balloon n={x} tone={k} /> : <span className="glyph num">{x}</span>,
          })),
        }}
      />
    </Fade>
  )
}
