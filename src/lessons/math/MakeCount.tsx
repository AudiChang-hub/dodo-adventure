// 數學課 T-174 A2「做出來」（主 repo docs/T-173-課程好玩與真的懂-設計稿.md 第五節、第五之二節）：
// - 拿給波波的第 4、5 種玩法：積木蓋 N 層（StackPart）、賽跑棋走 N 步（HopPart），記成 give:N，跟拿給波波同一個概念；
// - 今天的小主題的做出來：積木比一比（TowerPart，比一比）、積木排長長（TrainLenPart，長短）。
// 四種都是同一個流程（useMake）：現在有 k 塊／k 步，點來源 +1、點最上面那塊（走過的格子）退回去，按綠色勾勾交出去，judge(k) 判斷。
// 流程（示範、聽完才算、搶點、發呆、答錯、記錄）照 Load.tsx（小火車、種花）。
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Emoji } from '../../art/Emoji'
import { Hand } from '../../games/Demo'
import { WaitShield, firstFinger, localPoint, nearest, useNotYet } from '../../games/NotYet'
import { onBlank, sayRevealing, useFlow, useListenGate, wiggle } from '../../games/barge'
import { wait } from '../../games/lines'
import { useIdle } from '../../games/idle'
import { PACE } from '../../games/pace'
import { BrickShape } from '../../games/blocks/BrickArt'
import type { ColorId } from '../../games/blocks/bricks'
import { db } from '../../lib/db'
import { logAttempt, logTeach } from '../../lib/record'
import { heardSince, say, sfx } from '../../lib/audio'
import { FADE } from '../../ui/motion'
import { giveRounds, range } from './plan'
import { PLAY_GAME, giveOptions, needsGiveDemo, noteGive } from './plays'
import { MAKE_CAP, TOPIC_GAME, topicOptions, type TopicQ } from './topic-plan'
import { COUNT_GAP_MS } from './warmup'
import { pointIn, useLive, type PartCtx } from './kit'
import './make.css'

type Pt = { x: number; y: number }
type MakeKind = 'stack' | 'hop' | 'tower' | 'trainlen'
/** 交出去的結果：剛好、還要多一點、太多了 */
type Verdict = 'ok' | 'more' | 'less'

interface MakeCfg {
  kind: MakeKind
  /** 最多能做到幾（托盤有幾塊、跑道有幾格） */
  cap: number
  /** 題目：第一句是關鍵字（Three!、Taller!），第一次按勾勾時念完了沒記成 heard */
  askLines: string[]
  /** 題目之前先說的（積木比一比：This is my tower.）；說的時候也算「還在聽」 */
  intro?: string
  /** 要不要先示範（小主題要讀資料庫） */
  demo: () => boolean | Promise<boolean>
  judge: (k: number) => Verdict
  /** 手幫忙、發呆提示要往哪裡調（離現在最近的對的數量） */
  goal: (k: number) => number
  /** 示範的時候做到幾 */
  demoGoal: number
  /** 加一塊、跳一格就念數字（做出來）；比一比、排長長不數（看得出高矮長短就好），只有輕輕一聲 */
  counting: boolean
  /** 錯第一次：重問題目之前先說的 */
  wrong: (k: number, v: Verdict) => string[]
  /** 做對了：先說的（說完才出下一步）、接著說的 */
  right: string
  after?: string
  /** 錯第二次、手幫他調好以後說的 */
  helpLine?: string
  record: { game: string; skill: string; itemId: string; options: string[]; answer: string; metrics: Record<string, number> }
  /** 做完（不管示範、手幫、自己做） */
  onFinish?: () => void
  /** 手要指的東西：加一個（下一塊積木、小恐龍）；退到剩 j 個（塔頂那一塊、後面第 j 格） */
  add: (stack: readonly number[]) => HTMLElement | null
  back: (j: number, stack: readonly number[]) => HTMLElement | null
}

/** 勾勾的位置（上緣中間，百分比） */
type DonePos = Pt

/**
 * 四種做出來共用的流程（照 Load.tsx）：
 * - 題目關鍵字先念，能點的東西在關鍵字開始念的時候才出來；題目整句念完才算（聽完才算 T-173：念完以前點的晃一下、Listen first! 再念一次）。
 * - 要示範的：波波先用手做一次（做出來邊做邊數）、點勾勾，再 Your turn! 歸零讓他做；示範中點了東西就停掉、換他做（搶點 T-108）。
 * - 按勾勾：空的 → 再說一次題目，不算錯；對了 → 勾勾變綠、說結果；錯第一次 → 說他做了幾個／More, please!／Too many!，再問一次；
 *   錯第二次 → 手幫他調好（加的加、拿的拿），再指勾勾讓他自己按。
 * - 閒置：15 秒再說一次題目 → 再 15 秒手指下一步（還不夠：下一塊、小恐龍；太多：塔頂那一塊、後面的格子；剛好：勾勾）。
 * - stack 是現在做出來的東西（積木：托盤的第幾塊，照疊上去的順序；賽跑棋：0…k−1），k = stack.length。
 */
function useMake(ctx: PartCtx, cfg: MakeCfg) {
  const c = useRef(cfg).current
  const [stack, setStackState] = useState<number[]>([])
  const stackRef = useRef<number[]>([])
  const setStack = (s: number[]) => {
    stackRef.current = s
    setStackState(s)
  }
  const count = () => stackRef.current.length
  const [hold, setHold] = useState(true)
  const [hand, setHand] = useState<{ x: number; y: number; tap: number } | null>(null)
  const [glad, setGlad] = useState<false | 'full' | 'plain'>(false)
  const [gone, setGone] = useState(false)
  /** 結果說完了（交出去以後）：要幾個的數字收起來 */
  const [said, setSaid] = useState(false)
  const [want, setWant] = useState(0)
  const [poke, setPoke] = useState(0)
  const [things, setThings] = useState(false)
  const reveal = () => setThings(true)
  const box = useRef<HTMLDivElement | null>(null)
  const doneRef = useRef<HTMLButtonElement | null>(null)
  const since = useRef(performance.now())
  const heard = useRef(false)
  const live = useLive()
  const phase = useRef<'demo' | 'intro' | 'fb' | 'help' | 'turn' | 'done'>('intro')
  const armed = useRef(false)
  const flow = useFlow()
  /** 聽完才算（T-173，games/barge.ts）：波波整句說完才收，說完以前動手的不算 */
  const lg = useListenGate()
  const notYet = useNotYet()
  const checks = useRef<{ pick: string; ms: number }[]>([])
  const t0 = useRef(0)
  const helped = useRef(false)
  const led = useRef(false)
  /** 這一回合有示範（示範完他自己做的那一次記成一起做，跟 Load.tsx 一樣） */
  const shown = useRef(false)
  const idle = useIdle()
  const demoing = useRef(false)
  const showing = (on: boolean) => {
    demoing.current = on
    ctx.demo(on)
  }
  const askKey = c.askLines[0]
  /** 這一下點到的東西（聽完才算擋下來時晃它） */
  const hit = useRef<Element | null>(null)

  const point = async (el: HTMLElement | null, ms = 420) => {
    const p = pointIn(el, box.current, 0.5, 0.55)
    if (p) setHand((h) => ({ x: p.x, y: p.y, tap: (h?.tap ?? 0) + 1 }))
    await wait(ms)
  }

  const ask = () => {
    setWant((w) => w + 1)
    return sayRevealing(reveal, ...c.askLines)
  }

  /** 加一個（積木：托盤的第 id 塊，沒給就拿下一塊沒用到的）：回傳加了以後有幾個，加不了回傳 0 */
  const put = (id?: number) => {
    const i = id ?? range(0, c.cap - 1).find((x) => !stackRef.current.includes(x))
    if (i === undefined || stackRef.current.includes(i) || count() >= c.cap) return 0
    const s = [...stackRef.current, i]
    setStack(s)
    return s.length
  }
  /** 退到剩 j 個：回傳 j，退不了回傳 −1 */
  const cutTo = (j: number) => {
    if (j < 0 || j >= count()) return -1
    setStack(stackRef.current.slice(0, j))
    return j
  }
  /** 加了、退了以後的聲音：做出來念現在有幾個（Load.tsx 一樣）；比一比只有輕輕一聲 */
  const sound = (k: number, up: boolean) => {
    if (up && c.counting) sfx.count(k)
    else sfx.pop()
    return c.counting && k > 0 ? say(`m.num.${k}`) : wait(260)
  }

  /** 手調到 goal 個，邊做邊數（示範、錯兩次的時候） */
  const adjust = async (ok: () => boolean, goal: number) => {
    for (let guard = 0; count() !== goal && guard < 20; guard++) {
      if (!ok()) return
      const up = count() < goal
      // 賽跑棋往回退：手直接點要退到的那一格；積木一次拿掉最上面一塊
      const to = c.kind === 'hop' ? goal : count() - 1
      await point(up ? c.add(stackRef.current) : c.back(to, stackRef.current), count() === 0 ? 520 : 360)
      if (!ok()) return
      const k = up ? put() : cutTo(to)
      if (up ? !k : k < 0) return
      await sound(k, up)
    }
  }

  const open = () => {
    phase.current = 'turn'
    lg.wake()
    setThings(true)
    if (!t0.current) t0.current = performance.now()
    idle.start({ repeat: () => live.current && void ask(), hint: nudge })
  }

  const takeOver = () => {
    const was = phase.current
    flow.cut()
    setThings(true)
    if (was === 'demo' || was === 'help') {
      setHand(null)
      setGlad(false)
      if (was === 'demo') setStack([])
      showing(false)
      ctx.mood('idle')
    }
    open()
  }

  const start = async () => {
    const ok = flow.begin(live)
    const demoNow = await c.demo()
    if (!ok()) return
    shown.current = demoNow
    phase.current = demoNow ? 'demo' : 'intro'
    if (demoNow) {
      const s = performance.now()
      showing(true)
      ctx.mood('happy')
      if (c.intro) {
        await say(c.intro)
        if (!ok()) return
      }
      await ask()
      if (!ok()) return
      await say('teach.watch.bobo')
      if (!ok()) return
      await adjust(ok, c.demoGoal)
      if (!ok()) return
      await point(doneRef.current, 500)
      if (!ok()) return
      setHand(null)
      setGlad('full')
      await say(c.right)
      if (!ok()) return
      await wait(PACE.DEMO_HOLD)
      if (!ok()) return
      setGlad(false)
      setStack([])
      showing(false)
      ctx.mood('idle')
      phase.current = 'intro'
      void logTeach({ station: 'math', game: c.record.game, itemId: c.record.itemId, skill: c.record.skill, level: 1, ms: Math.round(performance.now() - s) })
      await say('teach.turn.bobo')
    } else {
      setWant((w) => w + 1)
      if (c.intro) {
        // 題目前面還有要聽的（This is my tower.）：先睡著，說的時候點的也不算
        lg.hold()
        await say(c.intro)
        if (!ok()) return
      }
      await lg.ask(reveal, c.askLines, ok)
    }
    if (!ok()) return
    open()
    if (demoNow) void point(c.add(stackRef.current), 0)
  }

  /** 閒置第二段、點波波：手指著下一步 */
  const nudge = () => {
    if (phase.current !== 'turn') return
    helped.current = true
    const k = count()
    if (k && c.judge(k) === 'ok') return void point(doneRef.current, 0)
    const g = c.goal(k)
    void point(g > k ? c.add(stackRef.current) : c.back(c.kind === 'hop' ? g : k - 1, stackRef.current), 0)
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
      void ask()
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

  const blank = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!armed.current || phase.current === 'done' || !onBlank(e.target) || !box.current) return
    if (phase.current === 'turn') {
      if (!firstFinger(e.nativeEvent)) return
      if (nearest([[true, doneRef.current]], e.clientX, e.clientY)) return void check()
      if (count()) setPoke((p) => p + 1)
      return
    }
    const p = localPoint(box.current, e.clientX, e.clientY)
    notYet.ping(p.x, p.y)
    // 波波還在說題目（聽完才算）：點空白只有圈圈，不停掉
    if (lg.listening) return
    takeOver()
    nudge()
  }

  /** 開始動手之前的共同檢查；回傳 false 是這一下不算 */
  const touch = () => {
    if (!armed.current || phase.current === 'done') return false
    if (lg.early(hit.current, 'bobo', flow, live, reveal, c.askLines, open)) return false
    if (phase.current !== 'turn') takeOver()
    idle.poke()
    setHand(null)
    return true
  }

  /** 點來源（托盤的積木、小恐龍、前面的格子）：加一個；都用完了（跑到終點）晃一下 */
  const tapAdd = (el: Element, id?: number) => {
    hit.current = el
    if (!touch()) return
    const k = put(id)
    if (!k) {
      sfx.tap()
      return wiggle(el)
    }
    void sound(k, true)
  }

  /** 點塔頂那一塊、後面的格子：退到剩 j 個 */
  const tapBack = (el: Element, j: number) => {
    hit.current = el
    if (!touch()) return
    const k = cutTo(j)
    if (k >= 0) void sound(k, false)
  }

  const finish = async (firstTry: boolean) => {
    const shownHere = shown.current
    const ledHere = !shownHere && led.current
    const r = c.record
    void logAttempt({
      station: 'math',
      game: r.game,
      itemId: r.itemId,
      skill: r.skill,
      phase: shownHere || ledHere ? 'guided' : 'quiz',
      level: 1,
      options: r.options,
      answer: r.answer,
      taps: checks.current,
      firstTryCorrect: firstTry,
      attempts: checks.current.length,
      responseMs: Math.round(performance.now() - t0.current),
      hintUsed: helped.current,
      heard: heard.current,
      metrics: { lesson: ctx.lesson.n, ...r.metrics, ...lg.gate.metrics(), ...(checks.current.length > 1 ? { retaught: 1 } : {}), ...(shownHere ? { shown: 1 } : ledHere ? { led: 1 } : {}) },
    })
    const full = firstTry && heard.current && !led.current
    c.onFinish?.()
    if (full) {
      ctx.mood('cheer')
      sfx.correct()
    }
    setGlad(full ? 'full' : 'plain')
    // 交出去以後畫面上不留看起來還要做的東西（T-139）：勾勾跳一下就收起來、沒用到的積木淡掉
    window.setTimeout(() => live.current && setGone(true), 520)
    await say(c.right)
    if (!live.current) return
    setSaid(true)
    if (c.after) void say(c.after)
    ctx.done(heard.current ? 1 : 0, heard.current && !firstTry ? 1 : 0, { cue: true })
  }

  const check = async () => {
    if (!armed.current || phase.current === 'done') return
    // 波波還在說題目（聽完才算）：勾勾晃一下，不停掉
    if (lg.listening) return wiggle(doneRef.current)
    if (phase.current !== 'turn') {
      takeOver()
      return nudge()
    }
    idle.poke()
    const have = count()
    if (!have) {
      sfx.gentle()
      return void ask()
    }
    if (!checks.current.length) {
      heard.current = heardSince(askKey, since.current)
      led.current = helped.current
    }
    checks.current.push({ pick: String(have), ms: Math.round(performance.now() - t0.current) })
    setHand(null)
    idle.stop()
    const v = c.judge(have)
    if (v === 'ok') {
      phase.current = 'done'
      setHold(true)
      return void finish(checks.current.length === 1)
    }
    sfx.gentle()
    const ok = flow.begin(live)
    if (checks.current.length < 2) {
      phase.current = 'fb'
      await say(...c.wrong(have, v), ...c.askLines)
      if (!ok()) return
      return open()
    }
    // 錯第二次：手幫他調好、再指勾勾，讓他自己按
    phase.current = 'help'
    helped.current = true
    showing(true)
    await adjust(ok, c.goal(have))
    if (!ok()) return
    if (c.helpLine) {
      await say(c.helpLine)
      if (!ok()) return
    }
    showing(false)
    await point(doneRef.current, 0)
    phase.current = 'turn'
    idle.start({ repeat: () => void point(doneRef.current, 0), hint: () => void point(doneRef.current, 0) })
  }

  return {
    stack,
    k: stack.length,
    things,
    glad,
    gone,
    said,
    want,
    poke,
    hold,
    hand,
    listening: lg.listening,
    box,
    doneRef,
    blank,
    check,
    tapAdd,
    tapBack,
    notYet: notYet.view,
  }
}

type Make = ReturnType<typeof useMake>

/** 外框：勾勾、手、等一下的圈圈都一樣 */
function Frame({ m, kind, done, data, children }: { m: Make; kind: MakeKind; done: DonePos; data?: Record<string, string | number | undefined>; children: ReactNode }) {
  return (
    <div className={`mk mk-${kind}${m.glad ? ' is-glad' : ''}`} ref={m.box} onPointerDown={m.blank} data-make-kind={kind} data-make-count={m.k} data-make-done-state={m.glad || undefined} {...data}>
      {children}
      <button
        key={`done-${m.poke}`}
        ref={m.doneRef}
        type="button"
        data-make-done=""
        data-poke={m.poke || undefined}
        className={`ma-give-done${m.glad ? ` is-done${m.glad === 'plain' ? ' is-plain' : ''}${m.gone ? ' is-gone' : ''}` : !m.hold && m.k > 0 ? ` on${m.poke ? ' poke' : ''}` : ''}`}
        style={{ left: `${done.x}%`, top: `${done.y}%` }}
        aria-label="好了"
        onPointerDown={(e) => firstFinger(e.nativeEvent) && m.check()}
      >
        <svg viewBox="0 0 48 48" aria-hidden="true">
          <path d="M12 25 L21 34 L37 15" fill="none" stroke="currentColor" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <AnimatePresence>{m.hand && <Hand key="hand" x={m.hand.x} y={m.hand.y} tap={m.hand.tap} size="11cqmin" cuff="#F0B088" />}</AnimatePresence>
      {m.notYet}
      <WaitShield on={m.hold} />
    </div>
  )
}

/** 要幾個：大大的數字和點點（跟拿給波波一樣；只是要的數量，不是 n 個空格） */
function Want({ m, n }: { m: Make; n: number }) {
  return (
    <motion.div
      key={m.want}
      className="ma-give-want"
      aria-label={`波波要 ${n} 個`}
      animate={m.said ? { opacity: 0 } : m.want ? { scale: [1, 1.08, 1] } : {}}
      transition={m.said ? FADE : { duration: 0.45 }}
    >
      <span className="ma-give-num">{n}</span>
      <span className="ma-give-dots" aria-hidden="true">
        {Array.from({ length: n }, (_, i) => (
          <i key={i} />
        ))}
      </span>
    </motion.div>
  )
}

/** 一塊 2 格寬的積木（遊戲角積木同一套畫法，games/blocks/BrickArt）。viewBox 的底就是積木本體的底，凸點往上凸 */
function Block({ color }: { color: ColorId }) {
  return (
    <svg viewBox="-2 -50 84 50" aria-hidden="true">
      <BrickShape b={{ x: 0, z: 0, y: 0, w: 2, d: 1, color, shape: 'brick' }} v="flat" />
    </svg>
  )
}

/** 他的積木的顏色（波波的一律橘色，不靠顏色分：波波的在左邊／上排） */
const PAL: ColorId[] = ['R', 'Y', 'B', 'G', 'K', 'P', 'C']
const BOBO: ColorId = 'O'

/**
 * 托盤裡的積木（他的）：點了飛上去（塔的第 at 層、火車的第 at 節），點最上面（最後面）那一塊拿回托盤。
 * spot(at)：疊上去的位置（left、top 的 CSS 值）；tray：托盤的位置。
 */
function Bricks({ m, tray, spot, label }: { m: Make; tray: readonly Pt[]; spot: (at: number) => { left: string; top: string }; label: (id: number, at: number) => string }) {
  return (
    <>
      {tray.map((p, id) => {
        const at = m.stack.indexOf(id)
        const on = at >= 0
        const last = on && at === m.stack.length - 1
        // 交出去以後：沒用到的淡掉（T-139）
        const show = m.things && !(m.glad && !on)
        const pos = on ? spot(at) : { left: `${p.x}%`, top: `${p.y}%` }
        return (
          <button
            key={id}
            type="button"
            className={`mk-block lg-wakeable${m.listening ? ' lg-listening' : ''}${on ? ' is-on' : ''}${last ? ' is-top' : ''}`}
            data-make-block={on ? 'made' : 'tray'}
            data-make-id={id}
            aria-label={label(id, at)}
            style={{ ...pos, zIndex: on ? 3 + at : 2, opacity: show ? 1 : 0, pointerEvents: show && (!on || last) ? undefined : 'none' }}
            onPointerDown={(e) => {
              if (!firstFinger(e.nativeEvent)) return
              if (on) m.tapBack(e.currentTarget, at)
              else m.tapAdd(e.currentTarget, id)
            }}
          >
            <Block color={PAL[id % PAL.length]} />
          </button>
        )
      })}
    </>
  )
}

/** 托盤裡第 id 塊積木的按鈕（給手指；找不到就不指） */
const brickEl = (box: HTMLElement | null, id: number | undefined) => (id === undefined || !box ? null : box.querySelector<HTMLElement>(`[data-make-id="${id}"]`))
const firstFree = (cap: number, s: readonly number[]) => range(0, cap - 1).find((x) => !s.includes(x))

// ── 積木蓋 N 層 ───────────────────────────────────────────

/** 托盤：兩排（上 4、下 3），左下角留給波波；y 是積木本體的底 */
const STACK_TRAY: Pt[] = [
  { x: 26, y: 42 },
  { x: 37, y: 42 },
  { x: 48, y: 42 },
  { x: 59, y: 42 },
  { x: 31.5, y: 66 },
  { x: 42.5, y: 66 },
  { x: 53.5, y: 66 },
]
/** 塔蓋在右邊的底板上 */
const STACK_AT = { x: 77, y: 88 }

/**
 * 做出來①：積木蓋 N 層（拿給波波的第 4 種玩法）。「Three! Build three!」左邊托盤有 min(7, N+2) 塊積木，
 * 點一塊就飛到右邊底板上疊一層、波波數一聲；點塔頂那一塊拿回托盤。畫面上沒有 N 個空格（要自己數出來）。
 * 按勾勾：剛好 → Three blocks! What a tower!；少了 → Two blocks! More, please! 再問；多了 → Too many! 再問；第二次錯 → 手幫他調到 N。
 */
export function StackPart({ ctx }: { ctx: PartCtx }) {
  const [round] = useState(() => giveRounds(ctx.lesson)[0])
  const { n, supply } = round
  const [demo] = useState(() => needsGiveDemo('stack', n))
  const box = useRef<HTMLDivElement | null>(null)
  const m = useMake(ctx, {
    kind: 'stack',
    cap: supply,
    askLines: [`m.ask.num.${n}`, `ma.stack.${n}`],
    demo: () => demo,
    judge: (k) => (k === n ? 'ok' : k < n ? 'more' : 'less'),
    goal: () => n,
    demoGoal: n,
    counting: true,
    wrong: (k, v) => [`ma.blocks.${k}`, v === 'more' ? 'ma.make.more' : 'ma.make.less'],
    right: `ma.blocks.${n}`,
    after: 'ma.stack.go',
    helpLine: `ma.blocks.${n}`,
    record: { game: PLAY_GAME.stack, skill: `give:${n}`, itemId: String(n), options: giveOptions(n), answer: String(n), metrics: { supply } },
    onFinish: () => noteGive('stack', n),
    add: (s) => brickEl(box.current, firstFree(supply, s)),
    back: (j, s) => brickEl(box.current, s[j]),
  })
  return (
    <div className="mk-host" ref={box}>
      <Frame m={m} kind="stack" done={{ x: 91, y: 40 }} data={{ 'data-make-n': n }}>
        <Want m={m} n={n} />
        <div className="mk-tray" style={{ left: '19%', top: '22%', width: '47%', height: '50%' }} aria-hidden="true" />
        <div className="mk-plate" style={{ left: `${STACK_AT.x}%`, top: `${STACK_AT.y}%` }} aria-hidden="true" />
        <Bricks
          m={m}
          tray={STACK_TRAY.slice(0, supply)}
          spot={(at) => ({ left: `${STACK_AT.x}%`, top: `calc(${STACK_AT.y}% - ${at} * var(--lu))` })}
          label={(id, at) => (at >= 0 ? `拿掉第 ${at + 1} 層積木` : `第 ${id + 1} 塊積木`)}
        />
      </Frame>
    </div>
  )
}

// ── 賽跑棋走 N 步 ─────────────────────────────────────────

/** 跑道：起點＋7 格 */
const CELLS = 8

/**
 * 做出來②：賽跑棋走 N 步（拿給波波的第 5 種玩法）。一條直線跑道 8 格（第 0 格是起點，格子上沒有數字），小恐龍站在起點。
 * 「Three! Hop three!」點小恐龍（或點前面的格子）跳一格、波波念那一格是第幾；點後面走過的格子（起點也可以）退回那一格。
 * 不擲骰子。按勾勾：剛好 → You hopped three! Hop, hop! You made it!；錯的處理跟積木一樣。
 * 兩下之間至少隔 COUNT_GAP_MS（連點、多指壓下去只算一下，跟數字小路一樣）。
 */
export function HopPart({ ctx }: { ctx: PartCtx }) {
  const [round] = useState(() => giveRounds(ctx.lesson)[0])
  const { n } = round
  const [demo] = useState(() => needsGiveDemo('hop', n))
  const dino = useRef<HTMLButtonElement | null>(null)
  const cells = useRef<(HTMLButtonElement | null)[]>([])
  const last = useRef(0)
  const m = useMake(ctx, {
    kind: 'hop',
    cap: CELLS - 1,
    askLines: [`m.ask.num.${n}`, `ma.hop.${n}`],
    demo: () => demo,
    judge: (k) => (k === n ? 'ok' : k < n ? 'more' : 'less'),
    goal: () => n,
    demoGoal: n,
    counting: true,
    wrong: (_k, v) => [v === 'more' ? 'ma.make.more' : 'ma.make.less'],
    right: `ma.hopped.${n}`,
    after: 'ma.hop.go',
    record: { game: PLAY_GAME.hop, skill: `give:${n}`, itemId: String(n), options: giveOptions(n), answer: String(n), metrics: { cells: CELLS - 1 } },
    onFinish: () => noteGive('hop', n),
    add: () => dino.current,
    back: (j) => cells.current[j] ?? null,
  })
  const k = m.k
  const tap = (el: Element, j?: number) => {
    const now = performance.now()
    if (now - last.current < COUNT_GAP_MS) return
    last.current = now
    if (j !== undefined && j < k) m.tapBack(el, j)
    else m.tapAdd(el)
  }
  /** 小恐龍站的那一欄（0 是起點）的中心：8 欄、欄距 --g（make.css 的 .mk-track） */
  const dinoX = `calc((100% - ${CELLS - 1} * var(--g)) / ${CELLS} * ${k + 0.5} + var(--g) * ${k})`
  const can = m.things ? undefined : ('none' as const)
  return (
    <Frame m={m} kind="hop" done={{ x: 90, y: 70 }} data={{ 'data-make-n': n }}>
      <Want m={m} n={n} />
      <div className={`mk-track lg-wakeable${m.listening ? ' lg-listening' : ''}`}>
        {range(0, CELLS - 1).map((j) => (
          <button
            key={j}
            ref={(el) => {
              cells.current[j] = el
            }}
            type="button"
            className={`mk-cell${j === 0 ? ' is-start' : ''}${j > 0 && j <= k ? ' on' : ''}${j === k ? ' here' : ''}`}
            data-make-cell={j}
            aria-label={j === 0 ? '起點' : j < k ? `退回第 ${j} 格` : `第 ${j} 格`}
            style={{ pointerEvents: can }}
            onPointerDown={(e) => firstFinger(e.nativeEvent) && tap(e.currentTarget, j)}
          />
        ))}
        <button
          ref={dino}
          type="button"
          className="mk-dino"
          data-make-dino=""
          aria-label="小恐龍，往前跳一格"
          style={{ left: dinoX, pointerEvents: can }}
          onPointerDown={(e) => firstFinger(e.nativeEvent) && tap(e.currentTarget)}
        >
          <span key={k} className={`mk-dino-in${k ? ' is-hop' : ''}`}>
            <Emoji name="sauropod" />
          </span>
        </button>
      </div>
    </Frame>
  )
}

// ── 小主題：積木比一比、積木排長長 ────────────────────────

/** 這種玩法在資料庫裡還沒有任何作答（示範也算）：先示範一次。讀不到就當沒有 */
const firstTime = (game: string) => async () => {
  try {
    return (await db.attempts.where('game').equals(game).count()) === 0
  } catch {
    return true
  }
}

/** 比較高（長）：base+1；比較矮（短）：base−1（至少 1）；一樣：base。手幫忙時往最近的對的數量調 */
const nearOk = (want: 'more' | 'less' | 'same', base: number, k: number) => (want === 'same' ? base : want === 'more' ? Math.max(k, base + 1) : k >= base ? base - 1 : Math.max(1, k))
const judgeTo = (want: 'more' | 'less' | 'same', base: number) => (k: number): Verdict => {
  if (want === 'more') return k > base ? 'ok' : 'more'
  if (want === 'less') return k >= base ? 'less' : k >= 1 ? 'ok' : 'more'
  return k === base ? 'ok' : k < base ? 'more' : 'less'
}

/** 積木比一比：他的托盤 4＋3（右邊），y 是積木本體的底 */
// 托盤（右邊）兩排都在右下角大箭頭的上面：做完時托盤裡剩下的積木不會被大箭頭蓋住（T-177：原本第二排在 77%，壓到大箭頭）
const TOWER_TRAY: Pt[] = [
  { x: 66, y: 48 },
  { x: 76, y: 48 },
  { x: 86, y: 48 },
  { x: 96, y: 48 },
  { x: 71, y: 70 },
  { x: 81, y: 70 },
  { x: 91, y: 70 },
]
/** 兩座塔：波波的在左、他的在右，同一條底線、一塊對一塊 */
const TOWER = { bobo: 37, mine: 49, y: 90 }

/**
 * 小主題「比一比」的做出來：積木比一比。左邊是波波的塔（base 塊，「This is my tower.」），右邊是他的空地，托盤有 7 塊。
 * 「Taller! Make yours taller!」（Shorter!／Same!）他點托盤的積木蓋自己的塔；兩座塔一塊對一塊並排在同一條底線上，不用數也比得出來。
 * 按勾勾：對了 → Yours is taller!；錯第一次 → 再問一次；錯第二次 → 手幫他調到一個對的高度。
 * 這種玩法第一次出現（資料庫沒有 m-tower 的作答）先示範一次。
 */
export function TowerPart({ ctx, q }: { ctx: PartCtx; q: Extract<TopicQ, { kind: 'tower' }> }) {
  const { ask, base } = q
  const box = useRef<HTMLDivElement | null>(null)
  const answer = `${ask}:${base}`
  const m = useMake(ctx, {
    kind: 'tower',
    cap: MAKE_CAP,
    askLines: [`ma.kw.${ask}`, `ma.tower.${ask}`],
    intro: 'ma.tower.watch',
    demo: firstTime(TOPIC_GAME.tower),
    judge: judgeTo(ask, base),
    goal: (k) => nearOk(ask, base, k),
    demoGoal: ask === 'more' ? base + 1 : ask === 'less' ? base - 1 : base,
    counting: false,
    wrong: () => [],
    right: `ma.tower.ok.${ask}`,
    record: { game: TOPIC_GAME.tower, skill: q.concept, itemId: answer, options: topicOptions(q), answer, metrics: { base } },
    add: (s) => brickEl(box.current, firstFree(MAKE_CAP, s)),
    back: (j, s) => brickEl(box.current, s[j]),
  })
  return (
    <div className="mk-host" ref={box}>
      <Frame m={m} kind="tower" done={{ x: 81, y: 6 }} data={{ 'data-make-ask': ask, 'data-make-base': base }}>
        <div className="mk-tray" style={{ left: '60%', top: '32%', width: '39.5%', height: '41%' }} aria-hidden="true" />
        <div className="mk-plate is-wide" style={{ left: `${(TOWER.bobo + TOWER.mine) / 2}%`, top: `${TOWER.y}%` }} aria-hidden="true" />
        {range(0, base - 1).map((i) => (
          <div key={i} className="mk-block is-bobo" data-make-block="bobo" style={{ left: `${TOWER.bobo}%`, top: `calc(${TOWER.y}% - ${i} * var(--lu))`, zIndex: 3 + i }} aria-hidden="true">
            <Block color={BOBO} />
          </div>
        ))}
        <Bricks
          m={m}
          tray={TOWER_TRAY}
          spot={(at) => ({ left: `${TOWER.mine}%`, top: `calc(${TOWER.y}% - ${at} * var(--lu))` })}
          label={(id, at) => (at >= 0 ? `拿掉我的塔第 ${at + 1} 層` : `第 ${id + 1} 塊積木`)}
        />
      </Frame>
    </div>
  )
}

/** 積木排長長：他的托盤在最下面一排 */
// 下面一排托盤：夾在左下角波波和右下角大箭頭中間（T-177：原本 30%～84%，最右邊兩塊壓到大箭頭）
const TRAIN_TRAY: Pt[] = range(0, MAKE_CAP - 1).map((i) => ({ x: 26 + i * 8, y: 95 }))
/** 兩列火車：左邊對齊，波波的在上排、他的在下排；y 是積木本體的底（鐵軌） */
const TRAIN = { x: 22, bobo: 40, mine: 66 }
const carAt = (row: number, i: number) => ({ left: `calc(${TRAIN.x}% + ${i + 0.5} * var(--bu))`, top: `${row}%` })

/**
 * 小主題「大小長短」的做出來：積木排長長。上排是波波排好的 base 節積木火車，下排是他的（左邊對齊）。
 * 「Long! Make a longer train!」（Short!）他點下面托盤的積木一節一節接上去；點最後一節拿回托盤。
 * 按勾勾：對了 → Yours is longer!（shorter）；錯的處理跟積木比一比一樣。第一次出現先示範一次。
 */
export function TrainLenPart({ ctx, q }: { ctx: PartCtx; q: Extract<TopicQ, { kind: 'trainlen' }> }) {
  const { word, base } = q
  const want = word === 'long' ? 'more' : 'less'
  const box = useRef<HTMLDivElement | null>(null)
  const answer = `${word}:${base}`
  const m = useMake(ctx, {
    kind: 'trainlen',
    cap: MAKE_CAP,
    askLines: [`ma.kw.${word}`, `ma.trainlen.${word}`],
    demo: firstTime(TOPIC_GAME.trainlen),
    judge: judgeTo(want, base),
    goal: (k) => nearOk(want, base, k),
    demoGoal: want === 'more' ? base + 1 : base - 1,
    counting: false,
    wrong: () => [],
    right: `ma.trainlen.ok.${word}`,
    record: { game: TOPIC_GAME.trainlen, skill: q.concept, itemId: answer, options: topicOptions(q), answer, metrics: { base } },
    add: (s) => brickEl(box.current, firstFree(MAKE_CAP, s)),
    back: (j, s) => brickEl(box.current, s[j]),
  })
  return (
    <div className="mk-host" ref={box}>
      <Frame m={m} kind="trainlen" done={{ x: 89, y: 46 }} data={{ 'data-make-word': word, 'data-make-base': base }}>
        <div className="mk-rail" style={{ left: `${TRAIN.x - 2}%`, top: `${TRAIN.bobo}%` }} aria-hidden="true" />
        <div className="mk-rail" style={{ left: `${TRAIN.x - 2}%`, top: `${TRAIN.mine}%` }} aria-hidden="true" />
        {range(0, base - 1).map((i) => (
          <div key={i} className="mk-block is-bobo" data-make-block="bobo" style={{ ...carAt(TRAIN.bobo, i), zIndex: 3 }} aria-hidden="true">
            <Block color={BOBO} />
          </div>
        ))}
        <Bricks m={m} tray={TRAIN_TRAY} spot={(at) => carAt(TRAIN.mine, at)} label={(id, at) => (at >= 0 ? `拿掉我的火車第 ${at + 1} 節` : `第 ${id + 1} 塊積木`)} />
      </Frame>
    </div>
  )
}
