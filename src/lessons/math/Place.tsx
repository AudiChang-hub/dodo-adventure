import { useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Hand } from '../../games/Demo'
import { WaitShield, firstFinger, localPoint, useNotYet } from '../../games/NotYet'
import { onBlank, sayRevealing, useFlow, useListenGate } from '../../games/barge'
import { praiseKey, wait } from '../../games/lines'
import { useIdle } from '../../games/idle'
import { PACE } from '../../games/pace'
import { heardSince, say, sfx } from '../../lib/audio'
import { db } from '../../lib/db'
import { logAttempt, logTeach } from '../../lib/record'
import { pointIn, useLive, type PartCtx } from './kit'
import { TOPIC_GAME, topicOptions, type PosWord, type TopicQ } from './topic-plan'
import { Animal, PLACE_SCENES, PlaceBackdrop, SpotClip, placeSet, type Rect } from './topic-art'
import './topic.css'

type Where = PosWord | 'home'

/** 小動物飛過去的時間（減少動態效果時直接到） */
const FLY_MS = 560
/** 位置詞的中文（aria-label，給大人和測試看） */
const ZH: Record<PosWord, string> = { on: '上面', under: '下面', in: '裡面', front: '前面', behind: '後面' }

const box = (r: Rect, w: number, h: number) => ({ left: `${(r.x / w) * 100}%`, top: `${(r.y / h) * 100}%`, width: `${(r.w / w) * 100}%`, height: `${(r.h / h) * 100}%` })

/**
 * 今天的小主題「位置」的做出來（T-174 A2）：放放看。
 * 中間一個大東西：上面、下面、裡面是箱子（墊高的木箱，左半邊開著、右半邊蓋著）；前面、後面（和湊 3 選 1 的上面）是一棵樹。
 * 旁邊一隻小鴨（樹那組是小兔子）。「Under! Put the duck under the box!」：
 * - 點小鴨選起來（跳一下、位置的框淡淡出來），再點位置；直接點位置也可以（小鴨飛過去）。每個位置是一大塊透明的可點區（≥ 2 公分）。
 * - 放進箱子裡只露頭、放樹後面只露耳朵、放樹前面整隻看得到（被擋住的部分用 clipPath 剪掉）。
 * - 對了：「Under the box!」（一次就對、聽完才放：叮咚＋稱讚）。
 * - 錯第一次：小鴨照放過去，波波說它現在在哪裡（On the box!），再飛回原位、重問。
 * - 錯第二次：一樣說它在哪裡、飛回來，手指著對的位置（位置亮框），他自己點了才算完（hintUsed，不是一次就對）。
 * - 第一次玩（作答紀錄沒有 m-place，讀不到就當沒有）：Watch me! → 念題目 → 手點小鴨、點對的位置 → 說出在哪裡 → 小鴨飛回來 → Your turn!，做同一題。
 * 聽完才算（T-173）：題目念完以前點的不算（晃一下、Listen first! 重念）；示範、答錯的說明可以搶（T-108）。
 * 閒置：15 秒再念一次題目 → 再 15 秒手指著對的位置（算手帶著做）。
 * 記錄：skill 是概念（pos:under）、game m-place、options 是三個位置、answer 是要的位置、taps 每次放的位置；
 * 手示範過、第一次放的時候手正指著答案 → guided。
 */
export function PlacePart({ ctx, q }: { ctx: PartCtx; q: Extract<TopicQ, { kind: 'place' }> }) {
  const set = placeSet(q.spots)
  const scene = PLACE_SCENES[set]
  const tree = set === 'tree'
  /** 樹那組的「上面」另外一句（on the tree） */
  const key = (prefix: string, w: PosWord) => (tree && w === 'on' ? `${prefix}.on.tree` : `${prefix}.${w}`)
  const prompt = [`ma.kw.${q.word}`, key('ma.place', q.word)]
  const game = TOPIC_GAME.place
  const still = useReducedMotion()
  const fly = still ? 0 : FLY_MS
  const clipId = `tp-clip-${useId().replace(/:/g, '')}`

  const [at, setAtState] = useState<Where>('home')
  const atRef = useRef<Where>('home')
  /** 飛到了沒（到了才剪掉被擋住的部分） */
  const [landed, setLanded] = useState(true)
  const flight = useRef(0)
  const [picked, setPicked] = useState(false)
  const [shown, setShownState] = useState(false)
  const [hold, setHold] = useState(true)
  const [hint, setHint] = useState(false)
  const [hand, setHand] = useState<{ x: number; y: number; tap: number } | null>(null)
  /** 手正指著答案（第一次放的時候是不是看手的，T-111） */
  const handOn = useRef(false)
  const [glad, setGlad] = useState(false)
  const live = useLive()
  const flow = useFlow()
  const lg = useListenGate()
  const idle = useIdle()
  const notYet = useNotYet()
  const layer = useRef<HTMLDivElement | null>(null)
  const spotEls = useRef(new Map<PosWord, HTMLElement>())
  const animalEl = useRef<HTMLButtonElement | null>(null)
  /** boot：讀資料庫中；demo 示範中、ask 念題目、fb 答錯的說明（這三段可以搶）；turn 輪到他；done 放對了 */
  const phase = useRef<'boot' | 'demo' | 'ask' | 'turn' | 'fb' | 'done'>('boot')
  const armed = useRef(false)
  const shownRef = useRef(false)
  const taps = useRef<{ pick: string; ms: number }[]>([])
  const t0 = useRef(0)
  const since = useRef(performance.now())
  const heard = useRef(false)
  const led = useRef(false)
  const helped = useRef(false)
  const misses = useRef(0)
  const demoing = useRef(false)
  const showing = (on: boolean) => {
    demoing.current = on
    ctx.demo(on)
  }
  const reveal = () => setShownState(true)

  /** 小動物飛到某個位置（home 是原位）；到了才剪掉被擋住的部分 */
  const move = async (to: Where) => {
    const my = ++flight.current
    atRef.current = to
    setAtState(to)
    setLanded(fly === 0)
    if (fly) sfx.whoosh()
    await wait(fly)
    if (flight.current === my && live.current) setLanded(true)
  }
  /** 馬上回原位（被搶掉的時候） */
  const snapHome = () => {
    flight.current++
    atRef.current = 'home'
    setAtState('home')
    setLanded(true)
  }

  const point = async (el: Element | null | undefined, ms = 420, onAnswer = false) => {
    const p = pointIn(el as HTMLElement | null, layer.current, 0.5, 0.5)
    handOn.current = onAnswer && !!p
    if (p) setHand((h) => ({ x: p.x, y: p.y, tap: (h?.tap ?? 0) + 1 }))
    await wait(ms)
  }
  const dropHand = () => {
    handOn.current = false
    setHand(null)
  }

  /** 閒置第二段、點波波：手指著對的位置（直接點位置也可以，不用先點小鴨） */
  const nudge = () => {
    if (phase.current !== 'turn') return
    helped.current = true
    setHint(true)
    void point(spotEls.current.get(q.word), 0, true)
  }

  const open = () => {
    phase.current = 'turn'
    lg.wake()
    setShownState(true)
    if (!t0.current) t0.current = performance.now()
    idle.start({ repeat: () => live.current && void say(...prompt), hint: nudge })
  }

  /** 孩子搶點：停掉語音、示範收起來（小動物回原位），直接輪到他 */
  const takeOver = () => {
    const was = phase.current
    flow.cut()
    setShownState(true)
    if (was === 'demo') {
      dropHand()
      setPicked(false)
      snapHome()
      showing(false)
    } else if (was === 'fb' && atRef.current !== 'home') snapHome()
    open()
  }

  const start = async () => {
    // 第一次玩這個 game（作答紀錄沒有 m-place；讀不到就當沒有）：先示範
    let first = true
    try {
      first = (await db.attempts.where('game').equals(game).count()) === 0
    } catch {
      first = true
    }
    // 讀資料庫的時候已經被搶掉（輪到他了）：不再念
    if (!live.current || phase.current !== 'boot') return
    const ok = flow.begin(live)
    if (first) {
      shownRef.current = true
      phase.current = 'demo'
      const s = performance.now()
      showing(true)
      await say('teach.watch.bobo')
      if (!ok()) return
      await sayRevealing(reveal, ...prompt)
      if (!ok()) return
      await point(animalEl.current, 520)
      if (!ok()) return
      setPicked(true)
      sfx.tap()
      await point(spotEls.current.get(q.word), 560, true)
      if (!ok()) return
      setPicked(false)
      dropHand()
      await move(q.word)
      if (!ok()) return
      await say(key('ma.is', q.word))
      if (!ok()) return
      await wait(PACE.DEMO_HOLD)
      if (!ok()) return
      await move('home')
      if (!ok()) return
      showing(false)
      phase.current = 'ask'
      void logTeach({ station: 'math', game, itemId: q.word, skill: q.concept, level: 1, ms: Math.round(performance.now() - s) })
      await say('teach.turn.bobo')
    } else {
      phase.current = 'ask'
      since.current = performance.now()
      await lg.ask(reveal, prompt, ok)
    }
    if (!ok()) return
    open()
  }

  useEffect(() => {
    const boot = window.setTimeout(() => void start(), 0)
    const arm = window.setTimeout(() => {
      if (!live.current || phase.current === 'done') return
      armed.current = true
      setHold(false)
    }, PACE.BARGE_ARM)
    const mine = () => {
      if (phase.current !== 'turn') return
      idle.poke()
      void say(...prompt)
      nudge()
    }
    ctx.host.current = mine
    return () => {
      clearTimeout(boot)
      clearTimeout(arm)
      idle.stop()
      if (ctx.host.current === mine) ctx.host.current = null
      if (demoing.current) ctx.demo(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** 開始動手之前的共同檢查；回傳 false 是這一下不算 */
  const touch = (el: Element | null | undefined, e?: ReactPointerEvent) => {
    if (!armed.current || phase.current === 'done') return false
    // 位置、小動物的可點區是透明的（晃了看不出來）：念題目的時候點，點的地方出「等一下」的圈圈
    if (lg.listening && e && layer.current) {
      const p = localPoint(layer.current, e.clientX, e.clientY)
      notYet.ping(p.x, p.y)
    }
    // 題目還沒念完（T-173 聽完才算）：晃一下；第一次再說 Listen first! 重念，不動、不算
    if (lg.early(el, 'bobo', flow, live, reveal, prompt, open)) return false
    if (phase.current !== 'turn') takeOver()
    idle.poke()
    return true
  }

  const tapAnimal = (e?: ReactPointerEvent) => {
    if (!touch(animalEl.current, e)) return
    if (atRef.current !== 'home') return
    setPicked(true)
    sfx.tap()
  }

  const finish = async () => {
    phase.current = 'done'
    setHold(true)
    idle.stop()
    setHint(false)
    dropHand()
    const firstTry = taps.current.length === 1
    const shownHere = shownRef.current
    const ledHere = !shownHere && led.current
    void logAttempt({
      station: 'math',
      game,
      itemId: q.word,
      skill: q.concept,
      phase: shownHere || ledHere ? 'guided' : 'quiz',
      level: 1,
      options: topicOptions(q),
      answer: q.word,
      taps: taps.current,
      firstTryCorrect: firstTry,
      attempts: taps.current.length,
      responseMs: Math.round(performance.now() - t0.current),
      hintUsed: helped.current,
      heard: heard.current,
      metrics: { lesson: ctx.lesson.n, ...lg.gate.metrics(), ...(misses.current >= 2 ? { retaught: 1 } : {}), ...(shownHere ? { shown: 1 } : ledHere ? { led: 1 } : {}) },
    })
    // 好玩的回饋只給「聽完才放、一次就對、不是看手的」（T-109、T-111）
    const full = firstTry && heard.current && !led.current
    await move(q.word)
    if (!live.current) return
    setGlad(true)
    if (full) {
      ctx.mood('cheer')
      sfx.correct()
    }
    await say(key('ma.is', q.word), ...(full ? [praiseKey('bobo')] : []))
    await wait(firstTry ? PACE.NEXT_REVIEW : PACE.NEXT_NEW)
    if (!live.current) return
    ctx.done(heard.current ? 1 : 0, heard.current && !firstTry ? 1 : 0)
  }

  const tapSpot = async (s: PosWord, e?: ReactPointerEvent) => {
    const el = spotEls.current.get(s)
    if (!touch(el, e)) return
    // 第一次放：題目的關鍵字念完了沒、手是不是正指著答案
    if (!taps.current.length) {
      heard.current = heardSince(prompt[0], since.current)
      led.current = handOn.current || helped.current
    }
    taps.current.push({ pick: s, ms: Math.round(performance.now() - (t0.current || since.current)) })
    setPicked(false)
    if (s === q.word) return void finish()
    // 放錯：小鴨照放過去，說它現在在哪裡，再飛回原位、重問（說的時候可以搶）
    misses.current++
    sfx.gentle()
    phase.current = 'fb'
    dropHand()
    const ok = flow.begin(live)
    await move(s)
    if (!ok()) return
    await say(key('ma.is', s))
    if (!ok()) return
    await wait(300)
    if (!ok()) return
    await move('home')
    if (!ok()) return
    if (misses.current >= 2) {
      // 錯第二次：手指著對的位置（位置亮框），他自己點了才算完
      helped.current = true
      setHint(true)
      await point(spotEls.current.get(q.word), 0, true)
    }
    await say(...prompt)
    if (!ok()) return
    phase.current = 'turn'
    idle.poke()
  }

  const blank = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!armed.current || phase.current === 'done' || !onBlank(e.target) || !layer.current) return
    if (phase.current === 'turn' || !firstFinger(e.nativeEvent)) return
    const p = localPoint(layer.current, e.clientX, e.clientY)
    notYet.ping(p.x, p.y)
    // 還在念題目（聽完才算）：點空白只有圈圈，不停掉題目
    if (lg.listening) return
    takeOver()
  }

  const spot = at === 'home' ? null : scene.spots[at]
  const pos = spot ? spot.feet : scene.home
  const clip = landed && spot?.clip
  const animalZh = scene.animal === 'duck' ? '小鴨' : '小兔子'
  return (
    <div className="tp-place" ref={layer} onPointerDown={blank} data-topic-kind="place" data-topic-word={q.word} data-place-set={set} data-place-at={at} data-place-picked={picked ? '1' : undefined}>
      <div className="tp-board-wrap">
        <div className={`tp-board lg-wakeable${lg.listening ? ' lg-listening' : ''}${picked ? ' is-picked' : ''}`} style={{ aspectRatio: `${scene.w} / ${scene.h}` }}>
          <svg className="tp-art" viewBox={`0 0 ${scene.w} ${scene.h}`} width="100%" height="100%" aria-hidden="true">
            {clip && <SpotClip id={clipId} clip={clip} />}
            <PlaceBackdrop set={set} />
            <g clipPath={clip ? `url(#${clipId})` : undefined}>
              <motion.g initial={false} animate={{ x: pos.x, y: pos.y }} transition={{ duration: fly / 1000, ease: 'easeInOut' }}>
                {/* 選起來：跳高一點、腳下一圈影子（減少動態效果時只有影子） */}
                {at === 'home' && picked && <ellipse cx={0} cy={2} rx={70} ry={12} fill="#F1D27C" opacity={0.8} />}
                <motion.g initial={false} animate={{ y: at === 'home' && picked && !still ? -16 : 0, opacity: shown ? 1 : 0 }} transition={{ duration: 0.22 }}>
                  <Animal kind={scene.animal} />
                </motion.g>
              </motion.g>
            </g>
          </svg>
          {/* 每個位置一大塊透明的可點區（選起小動物以後淡淡的框出來；提示時亮框） */}
          {q.spots.map((s) => {
            const def = scene.spots[s]
            if (!def) return null
            return (
              <button
                key={s}
                ref={(el) => {
                  if (el) spotEls.current.set(s, el)
                }}
                type="button"
                className={`tp-spot${hint && s === q.word ? ' hint' : ''}${glad && s === q.word ? ' is-right' : ''}`}
                style={{ ...box(def.hit, scene.w, scene.h), pointerEvents: shown ? undefined : 'none' }}
                aria-label={`放到${tree ? '樹' : '箱子'}${ZH[s]}`}
                data-spot={s}
                data-answer={s === q.word ? '1' : undefined}
                onPointerDown={(e) => firstFinger(e.nativeEvent) && void tapSpot(s, e)}
              />
            )
          })}
          <button
            ref={animalEl}
            type="button"
            className={`tp-animal-hit${picked ? ' is-picked' : ''}`}
            style={{ ...box(scene.homeHit, scene.w, scene.h), pointerEvents: shown && at === 'home' ? undefined : 'none' }}
            aria-label={animalZh}
            data-item={scene.animal}
            onPointerDown={(e) => firstFinger(e.nativeEvent) && tapAnimal(e)}
          />
        </div>
      </div>
      <AnimatePresence>{hand && <Hand key="hand" x={hand.x} y={hand.y} tap={hand.tap} size="11cqmin" cuff="#F0B088" />}</AnimatePresence>
      {notYet.view}
      <WaitShield on={hold} />
    </div>
  )
}
