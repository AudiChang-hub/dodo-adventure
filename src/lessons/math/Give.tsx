import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Emoji } from '../../art/Emoji'
import { Hand } from '../../games/Demo'
import { WaitShield, firstFinger, localPoint, nearest, useNotYet } from '../../games/NotYet'
import { onBlank, sayRevealing, useFlow, useListenGate, wiggle } from '../../games/barge'
import { wait } from '../../games/lines'
import { useIdle } from '../../games/idle'
import { PACE } from '../../games/pace'
import { logAttempt, logTeach } from '../../lib/record'
import { heardSince, say, sfx } from '../../lib/audio'
import { FADE } from '../../ui/motion'
import { giveRounds, range, type GiveRound } from './plan'
import { needsGiveDemo, noteGive } from './plays'
import { useLive, type PartCtx } from './kit'

/** 左邊可以拿的東西：兩排（上 4、下 3），左下角留給波波 */
const SUPPLY = [
  { x: 23, y: 26 },
  { x: 34, y: 26 },
  { x: 45, y: 26 },
  { x: 56, y: 26 },
  { x: 34, y: 50 },
  { x: 45, y: 50 },
  { x: 56, y: 50 },
]
/** 右邊波波的盤子：一排最多 4 個 */
const PLATE = { x: 80, y: 38 }
const slot = (i: number) => ({ x: PLATE.x - 10.5 + (i % 4) * 7, y: PLATE.y - 3 + Math.floor(i / 4) * 12 })
/** 勾勾（交給波波）：盤子下面，不在畫面最下緣 2 cm（TOUCH-5：平板上按鈕底在畫面最下面 90 px 以上） */
const DONE = { x: 80, y: 57 }
/** 多拿的那一個：飛進盤子（0.35 秒）、搖一搖，多久以後自己退回原位（T-114） */
const BACK_MS = 900

type Where = { at: 'pile'; i: number } | { at: 'plate'; i: number }

/**
 * 拿給波波（Give-N，現況對照 A1 第 6 點、指引 MA-2）：「Give me three!」孩子把東西一個一個點進波波的盤子，點勾勾交出去。
 * 這是看孩子是不是真的懂「3 是多少」最好的題目（會唱數不一定拿得出 3 個）。
 * - 只用點的（TOUCH-2）：點左邊的東西 → 飛進盤子，波波念盤子裡有幾個；點盤子裡的 → 拿回去。
 * - 第一次拿這個數量：波波先示範（手一個一個點進盤子、邊點邊數、最後點勾勾）。
 * - 搶點（T-108，games/barge.ts）：示範中、說明中點了東西：停掉語音、示範收掉（盤子清空），那一下照常拿；
 *   點勾勾或空白：停掉語音，手馬上指著下一步。交出去之後的道謝不能搶。
 * - 點勾勾：剛好 → 「There are three! Yum! Thank you!」；不對（第一次）→ 說盤子裡有幾個、波波要幾個（More, please!／Too many!），
 *   東西留著讓孩子自己改；第二次 → 手把盤子改成剛好、一起數，再指勾勾，孩子點了就過。
 * - 盤子是空的就點勾勾：再說一次「Give me three!」，不算答錯。
 * - 已經放了剛好 n 個還再拿（T-114，盲測 940c8cd 數學 seed 2：「給我 1 個」他拿了第 2 個，只聽到「There are two!」，
 *   不知道是對是錯，一直拿蘋果就離開了）：多的那一個飛進盤子、搖一搖、自己退回原位（不靠語言看得出「多了」），
 *   波波再數一次盤子裡的（One!），勾勾輕輕跳一下，提示他按。多拿過的那一段不算一次就對（metrics.over）。
 * - 輪到他的時候點在勾勾旁邊一點點（NEAR_PX）也算按到；點在別的空白：盤子裡有東西就勾勾跳一下（盲測同一輪：點偏勾勾，畫面沒有提示）。
 * - 關鍵字放最前面（T-109）：「Three! Give me three!」，左邊的東西在「Three!」開始念的時候才出來。
 *   第一次點勾勾交出去的時候「Three!」念完過沒有，記成作答紀錄的 heard：沒聽完就交的是猜的，不計入熟練、也不算錯。
 */
export function GivePart({ ctx }: { ctx: PartCtx }) {
  const [round] = useState<GiveRound>(() => giveRounds(ctx.lesson)[0])
  /** 這個數量第一次出現才先示範（T-172：示範過一次就換他自己做，plays.ts 的 needsGiveDemo） */
  const [demoNow] = useState(() => needsGiveDemo('give', round.n))
  const { n, icon, supply } = round
  /** 盤子裡是哪幾個（依放進去的順序） */
  const [plate, setPlate] = useState<number[]>([])
  const [hold, setHold] = useState(true)
  const [hand, setHand] = useState<{ x: number; y: number; tap: number } | null>(null)
  /** 交出去了：full＝聽完才答、一次就對（勾勾跳一下）；plain＝平平的（勾勾變綠、不跳，T-109） */
  const [glad, setGlad] = useState<false | 'full' | 'plain'>(false)
  /** 道謝說完、要換下一段了：交出去的勾勾淡掉（T-110） */
  const [gone, setGone] = useState(false)
  /**
   * 交出去、勾勾跳完以後（T-124，盲測 f255333 數學 3/3：波波道謝的那幾秒他再按勾勾，點到擋板、看不到任何反應）：
   * 勾勾變灰，看得出「已經按過、現在不能按」；這段時間點畫面，勾勾左右晃一下（還沒好），不靠語言
   */
  const [used, setUsed] = useState(false)
  const [want, setWant] = useState(0)
  /** 多拿、正在退回去的（搖一搖那幾個） */
  const [extra, setExtra] = useState<number[]>([])
  const extraRef = useRef(new Set<number>())
  /** 多拿了幾次（第一次交出去之前多拿過，就不算一次就對） */
  const over = useRef(0)
  /** 勾勾跳一下（第幾次；換 key 重播） */
  const [poke, setPoke] = useState(0)
  const doneRef = useRef<HTMLButtonElement | null>(null)
  /** 左邊的東西出來了沒（T-109）：波波開始說要幾個、或孩子搶點的時候 */
  const [things, setThings] = useState(false)
  const reveal = () => setThings(true)
  /** 這一段什麼時候開始（關鍵字要在這之後念完才算聽完）、第一次交出去的時候聽完了沒 */
  const since = useRef(performance.now())
  const heard = useRef(false)
  const live = useLive()
  /** 聽完才算（T-173，games/barge.ts）：波波整句說完要幾個才收，說完以前拿的不算（晃一下、Listen first! 再說一次） */
  const lg = useListenGate()
  /** 交出去以後、道謝的時候點畫面：灰掉的勾勾左右晃一下（還沒好，T-124）；減少動態效果時不晃（圈圈照常出現） */
  const nope = () => {
    const el = doneRef.current
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    el.animate([{ rotate: '0deg' }, { rotate: '-9deg' }, { rotate: '8deg' }, { rotate: '-5deg' }, { rotate: '0deg' }], { duration: 420, easing: 'ease-out' })
  }
  /** demo 示範、intro 說明、fb 答錯的說明、help 錯兩次手幫忙放（這幾段可以搶）；turn 輪到孩子；done 交出去了 */
  const phase = useRef<'demo' | 'intro' | 'fb' | 'help' | 'turn' | 'done'>('intro')
  /** 剛出來的 0.5 秒過了（PACE.BARGE_ARM） */
  const armed = useRef(false)
  const flow = useFlow()
  const notYet = useNotYet()
  const box = useRef<HTMLDivElement | null>(null)
  const plateRef = useRef<number[]>([])
  const checks = useRef<{ pick: string; ms: number }[]>([])
  const t0 = useRef(0)
  const helped = useRef(false)
  /** 第一次交出去之前，手出來指過下一步（T-111：跟著手做的不算自己會） */
  const led = useRef(false)
  const idle = useIdle()
  const demoing = useRef(false)
  const showing = (on: boolean) => {
    demoing.current = on
    ctx.demo(on)
  }
  const setP = (p: number[]) => {
    plateRef.current = p
    setPlate(p)
  }

  const where = (k: number): Where => {
    const i = plate.indexOf(k)
    return i >= 0 ? { at: 'plate', i } : { at: 'pile', i: k }
  }
  const posOf = (w: Where) => (w.at === 'plate' ? slot(w.i) : SUPPLY[w.i])

  /** 手點一下某個位置（示範、提示用） */
  const point = async (p: { x: number; y: number }, ms = 420) => {
    setHand((h) => ({ x: p.x + 1.5, y: p.y + 4, tap: (h?.tap ?? 0) + 1 }))
    await wait(ms)
  }

  /** 波波說要幾個：泡泡跳一下 */
  const askKey = `m.ask.num.${n}`
  const askLines = [askKey, `ma.give.${n}`]
  const ask = () => {
    setWant((w) => w + 1)
    return sayRevealing(reveal, ...askLines)
  }

  /** 手把盤子放成剛好 n 個，邊放邊數（示範、錯兩次的時候） */
  const fillTo = async (ok: () => boolean) => {
    clearExtra()
    setP([])
    await wait(300)
    const got: number[] = []
    for (let k = 0; k < n; k++) {
      if (!ok()) return
      await point(SUPPLY[k], k === 0 ? 520 : 360)
      if (!ok()) return
      got.push(k)
      setP([...got])
      sfx.count(got.length)
      await say(`m.num.${got.length}`)
    }
  }

  /** 退回去的都收掉（手要重放盤子、示範收掉的時候） */
  const clearExtra = () => {
    extraRef.current.clear()
    setExtra([])
  }

  /** 多拿的那一個：留在盤子裡搖一搖，再自己退回原位；波波再數一次盤子裡的，勾勾跳一下 */
  const sendBack = (k: number) => {
    over.current++
    extraRef.current.add(k)
    setExtra([...extraRef.current])
    sfx.tap()
    window.setTimeout(() => {
      if (!live.current || !extraRef.current.has(k)) return
      extraRef.current.delete(k)
      setExtra([...extraRef.current])
      setP(plateRef.current.filter((x) => x !== k))
      sfx.pop()
      if (phase.current !== 'turn') return
      const left = plateRef.current.length
      if (left) void say(`m.num.${left}`)
      setPoke((n) => n + 1)
    }, BACK_MS)
  }

  /** 輪到孩子（說完、或被搶掉） */
  const open = () => {
    phase.current = 'turn'
    lg.wake()
    setThings(true)
    if (!t0.current) t0.current = performance.now()
    idle.start({ repeat: () => live.current && void ask(), hint: nudge })
  }

  /** 孩子搶點：停掉語音；示範收掉（盤子清空），手幫忙放的停在那裡，直接輪到他 */
  const takeOver = () => {
    const was = phase.current
    flow.cut()
    setThings(true)
    if (was === 'demo' || was === 'help') {
      setHand(null)
      setGlad(false)
      if (was === 'demo') {
        clearExtra()
        setP([])
      }
      showing(false)
      ctx.mood('idle')
    }
    open()
  }

  const start = async () => {
    const ok = flow.begin(live)
    phase.current = demoNow ? 'demo' : 'intro'
    if (demoNow) {
      const s = performance.now()
      showing(true)
      ctx.mood('happy')
      await ask()
      if (!ok()) return
      await say('teach.watch.bobo')
      if (!ok()) return
      await fillTo(ok)
      if (!ok()) return
      await point(DONE, 500)
      if (!ok()) return
      // 手點完勾勾就收起來，不停在勾勾上（AI 小男生測試 2026-11-02 數學-2 第 4～7 步：手最後停在勾勾，他就一直點勾勾，沒去拿東西）
      setHand(null)
      setGlad('full')
      // 示範只說總數，不再加「Yum! Thank you!」：輪到他之前少一句（T-108）
      await say(`m.total.${n}`)
      if (!ok()) return
      await wait(PACE.DEMO_HOLD)
      if (!ok()) return
      setHand(null)
      setGlad(false)
      setP([])
      showing(false)
      ctx.mood('idle')
      phase.current = 'intro'
      void logTeach({ station: 'math', game: 'm-give', itemId: String(n), skill: `give:${n}`, level: 1, ms: Math.round(performance.now() - s) })
      // 示範完只說「Your turn!」，不再重說一次 Give me three（上面的大數字一直在，15 秒沒動會再說）
      await say('teach.turn.bobo')
    } else {
      setWant((w) => w + 1)
      await lg.ask(reveal, askLines, ok)
    }
    if (!ok()) return
    open()
    // 剛示範完：手停在第一個可以拿的東西上（跟數數一樣），看得出要先「拿」
    if (demoNow) void point(SUPPLY[0], 0)
  }

  /** 閒置第二段、點波波：手指著下一步（還不夠：左邊的一個；太多：盤子裡的一個；剛好：勾勾） */
  const nudge = () => {
    if (phase.current !== 'turn') return
    helped.current = true
    const p = plateRef.current
    if (p.length < n) {
      const k = range(0, supply - 1).find((x) => !p.includes(x))
      if (k !== undefined) void point(SUPPLY[k], 0)
    } else if (p.length > n) void point(slot(p.length - 1), 0)
    else void point(DONE, 0)
  }

  useEffect(() => {
    // 排好了還沒開口就離開：不在下一個畫面開口（T-211）
    const boot = window.setTimeout(() => live.current && void start(), 0)
    // 剛出來的 0.5 秒：上一段連點的手指先不算，之後說明、示範都可以搶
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

  /** 說明、示範的時候點空白：停掉語音，手馬上指著下一步 */
  const blank = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!armed.current || phase.current === 'done' || !onBlank(e.target) || !box.current) return
    if (phase.current === 'turn') {
      if (!firstFinger(e.nativeEvent)) return
      // 點在勾勾旁邊一點點：算按到（三歲手指會偏）
      if (nearest([[true, doneRef.current]], e.clientX, e.clientY)) return void check()
      // 點在別的空白：盤子裡有東西，勾勾跳一下（按這裡交給波波）
      if (plateRef.current.length) setPoke((n) => n + 1)
      return
    }
    const p = localPoint(box.current, e.clientX, e.clientY)
    notYet.ping(p.x, p.y)
    // 波波還在說要幾個（聽完才算）：點空白只有圈圈，不停掉
    if (lg.listening) return
    takeOver()
    nudge()
  }

  const tapThing = (k: number, el?: Element) => {
    if (!armed.current || phase.current === 'done') return
    // 波波還沒說完要幾個（T-173 聽完才算）：晃一下；第一次再說 Listen first! 重說，不拿、不算
    if (lg.early(el, 'bobo', flow, live, reveal, askLines, open)) return
    if (phase.current !== 'turn') takeOver()
    idle.poke()
    setHand(null)
    const p = plateRef.current
    // 正在退回去的那一個：讓它退完
    if (extraRef.current.has(k)) return
    // 已經剛好了還再拿：多的那一個進盤子、搖一搖、自己退回去（不數「Two!」）
    if (!p.includes(k) && p.length - extraRef.current.size >= n) {
      setP([...p, k])
      return sendBack(k)
    }
    const next = p.includes(k) ? p.filter((x) => x !== k) : [...p, k]
    setP(next)
    if (!p.includes(k)) sfx.count(next.length)
    else sfx.pop()
    if (next.length) void say(`m.num.${next.length}`)
  }

  /** 交出去剛好：聽完才答、一次就對才歡呼（T-109）；沒聽完就交、改過才對的，平平地說「There are three!」就往下 */
  const finish = async (firstTry: boolean) => {
    // 手帶著做的（T-111）：這一段手剛示範過同一個數量（shown），或第一次交出去之前手出來指過下一步（led：發呆、點波波、示範中搶點）。
    // 記成一起練，不計入熟練和家長區的「聽完才答」，也不歡呼
    const shownHere = demoNow
    noteGive('give', n)
    const ledHere = !shownHere && led.current
    void logAttempt({
      station: 'math',
      game: 'm-give',
      itemId: String(n),
      skill: `give:${n}`,
      phase: shownHere || ledHere ? 'guided' : 'quiz',
      level: 1,
      // 能交出去的數量：0～supply 個（不是 2 選 1，猜中的機會很小，算進熟練判斷）
      options: range(0, supply).map(String),
      answer: String(n),
      taps: checks.current,
      firstTryCorrect: firstTry && !over.current,
      attempts: checks.current.length,
      responseMs: Math.round(performance.now() - t0.current),
      hintUsed: helped.current,
      heard: heard.current,
      metrics: { lesson: ctx.lesson.n, supply, ...lg.gate.metrics(), ...(over.current ? { over: over.current } : {}), ...(checks.current.length > 1 ? { retaught: 1 } : {}), ...(shownHere ? { shown: 1 } : ledHere ? { led: 1 } : {}) },
    })
    const full = firstTry && !over.current && heard.current && !led.current
    if (full) {
      ctx.mood('cheer')
      sfx.correct()
    }
    setGlad(full ? 'full' : 'plain')
    // 跳一下（ma-give-done 520ms）做完就變灰
    window.setTimeout(() => live.current && setUsed(true), 600)
    // 「There is one! Yum! Thank you!」就是稱讚，不再多一句 Yes!：按完打勾到下一段能動手要快（盲測三次都說「好久喔」）
    await say(...(full ? [`m.total.${n}`, 'ma.give.thanks'] : [`m.total.${n}`]))
    // 道謝說完，綠色勾勾先淡掉再換下一段（T-110，盲測 e6ecd05 數學第 6、7 步）：
    // 勾勾一直亮著，他以為還要再按一次；下一段的教學卡（整張卡就是「再聽一次」）剛好蓋在勾勾的位置，
    // 那一下就點到教學卡、把波波正在講的教學句搶掉了。勾勾不在了，就不會對著原來的位置再按。
    setGone(true)
    // 接著就是「下一步」的大箭頭（T-118），下一段要孩子點了才出來，勾勾淡掉的這 0.3 秒不用再另外等（T-124：以前多等 0.4 秒）
    // 沒聽完就交的（猜的）不算進「錯很多隔天重上」（T-109）
    if (live.current) ctx.done(heard.current ? 1 : 0, heard.current && !firstTry ? 1 : 0)
  }

  const check = async () => {
    if (!armed.current || phase.current === 'done') return
    // 波波還在說要幾個（聽完才算）：勾勾晃一下，不停掉
    if (lg.listening) return wiggle(doneRef.current)
    // 說明、示範的時候點勾勾：停掉語音，手馬上指著下一步（不算交出去）
    if (phase.current !== 'turn') {
      takeOver()
      return nudge()
    }
    idle.poke()
    // 正在退回去的不算（已經看得出是多的）
    const have = plateRef.current.length - extraRef.current.size
    // 盤子是空的：再說一次要幾個（不算答錯）
    if (!have) {
      sfx.gentle()
      return void ask()
    }
    // 第一次交出去：波波說的「Three!」念完過沒有
    if (!checks.current.length) {
      heard.current = heardSince(askKey, since.current)
      led.current = helped.current
    }
    checks.current.push({ pick: String(have), ms: Math.round(performance.now() - t0.current) })
    setHand(null)
    idle.stop()
    if (have === n) {
      phase.current = 'done'
      setHold(true)
      return void finish(checks.current.length === 1)
    }
    sfx.gentle()
    const ok = flow.begin(live)
    if (checks.current.length < 2) {
      // 錯第一次：說出盤子裡有幾個、波波要幾個（HOW-5），東西留著讓孩子自己改（說的時候可以搶）
      phase.current = 'fb'
      await say(`m.total.${have}`, have < n ? 'ma.give.more' : 'ma.give.toomany', `ma.want.${n}`)
      if (!ok()) return
      return open()
    }
    // 錯第二次：手把盤子放成剛好、一起數，再指勾勾讓孩子點（手在放的時候可以搶）
    phase.current = 'help'
    helped.current = true
    showing(true)
    await fillTo(ok)
    if (!ok()) return
    await say(`m.total.${n}`)
    if (!ok()) return
    showing(false)
    await point(DONE, 0)
    phase.current = 'turn'
    idle.start({ repeat: () => void point(DONE, 0), hint: () => void point(DONE, 0) })
  }

  return (
    <div className="ma-give" ref={box} onPointerDown={blank}>
      {/* 波波要幾個：大大的數字和點點（只說英文也看得懂要幾個） */}
      <motion.div key={want} className="ma-give-want" aria-label={`波波要 ${n} 個`} animate={want ? { scale: [1, 1.08, 1] } : {}} transition={{ duration: 0.45 }}>
        <span className="ma-give-num">{n}</span>
        <span className="ma-give-dots" aria-hidden="true">
          {Array.from({ length: n }, (_, i) => (
            <i key={i} />
          ))}
        </span>
      </motion.div>
      <div className={`ma-give-plate${glad ? ' glad' : ''}`} style={{ left: `${PLATE.x}%`, top: `${PLATE.y + 2}%` }} aria-hidden="true" />
      {range(0, supply - 1).map((k) => {
        const p = posOf(where(k))
        return (
          <motion.button
            key={k}
            type="button"
            className={`ma-thing ma-give-thing lg-wakeable${lg.listening ? ' lg-listening' : ''}${extra.includes(k) ? ' is-extra' : ''}`}
            aria-label={plate.includes(k) ? `拿回第 ${k + 1} 個` : `拿第 ${k + 1} 個給波波`}
            initial={{ opacity: 0, left: `${p.x}%`, top: `${p.y}%` }}
            animate={{ opacity: things ? 1 : 0, left: `${p.x}%`, top: `${p.y}%` }}
            style={things ? undefined : { pointerEvents: 'none' }}
            transition={{ ...FADE, left: { duration: 0.35 }, top: { duration: 0.35 } }}
            onPointerDown={(e) => firstFinger(e.nativeEvent) && tapThing(k, e.currentTarget)}
          >
            <Emoji name={icon} />
          </motion.button>
        )
      })}
      {/* 答對：勾勾變成實心綠色、跳一下，在波波道謝的這段時間佔住這個位置（不能按，下一段的東西也還沒來；T-104） */}
      <button
        key={`done-${poke}`}
        ref={doneRef}
        type="button"
        data-poke={poke || undefined}
        className={`ma-give-done${glad ? ` is-done${glad === 'plain' ? ' is-plain' : ''}${used ? ' is-used' : ''}${gone ? ' is-gone' : ''}` : !hold && plate.length > 0 ? ` on${poke ? ' poke' : ''}` : ''}`} style={{ left: `${DONE.x}%`, top: `${DONE.y}%` }} aria-label="好了，交給波波" onPointerDown={(e) => firstFinger(e.nativeEvent) && check()}>
        <svg viewBox="0 0 48 48" aria-hidden="true">
          <path d="M12 25 L21 34 L37 15" fill="none" stroke="currentColor" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <AnimatePresence>{hand && <Hand key="hand" x={hand.x} y={hand.y} tap={hand.tap} size="11cqmin" cuff="#F0B088" />}</AnimatePresence>
      {notYet.view}
      {/* 擋著的時候點畫面：「看這裡」的圈圈之外，交出去以後勾勾左右晃一下（還沒好，T-124） */}
      <WaitShield on={hold} onTap={glad ? nope : undefined} />
    </div>
  )
}
