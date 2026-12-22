import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { NEXT_HINT, cancelNextStep, nextStep, useNextPending } from '../../ui/NextStep'
import { Shell } from '../../games/Shell'
import { WaitShield } from '../../games/NotYet'
import { wait } from '../../games/lines'
import { useFlow } from '../../games/barge'
import { PACE } from '../../games/pace'
import { Sparkles } from '../../ui/Sparkles'
import { say, sfx, stopSpeech } from '../../lib/audio'
import { DUR, EASE } from '../../ui/motion'
import type { Mood } from '../../art/Dino'
import { leaveLesson } from '../LessonScreen'
import type { LessonProps } from '../types'
import { firmSaved, hasStar, openLesson, partDone, PARTS, skipStar, type CompareAsk, type Lesson } from './plan'
import { pickStarDay } from '../star-day'
import { openToy, type ToyChoice, type ToyPlan } from '../toy/plan'
import { ToyAsk } from '../toy/ToyAsk'
import { ToyLine, lineCount } from '../toy/ToyLine'
import { askTip, lineTip } from '../toy/coplay'
import { Fade, useLive, type PartCtx } from './kit'
import { loadFormats } from '../formats'
import { CountPart } from './Count'
import { GivePart } from './Give'
import { WritePart } from './Write'
import { GamePart, fewer, playKinds } from './Game'
import { StarPart } from './Star'
import { HopPart, StackPart } from './MakeCount'
import { pickTopic, type TopicQ } from './topic-plan'
import { justMastered, masteredNow } from '../../lib/just-mastered'
import { WarmPart } from './Warm'
import { homeTip, pickWarmPlay, warmFor, type WarmPlay } from './warmup'
import { PathPart } from './Path'
import { loadStage4, pickBaseSet, pickCompareAsk, pickGameSet } from './stage4-store'
import { NO_STAGE4, gameKinds, subAllowed, type BaseSet, type GameKind, type GameSet, type MathToday } from './stage4'
import { TrainPart } from './Train'
import { PlantPart } from './Plant'
import { loadPlays, pickGivePlay, type GivePlay } from './plays'
import { getTodayWorld } from '../../lib/today-world'
import { Scene } from '../../art/storybook/scenes'
import './math.css'

const PART_VIEW = { count: CountPart, star: StarPart, write: WritePart }
/** 開場「玩著數數」今天的玩法（T-147，warmup.ts）的陪玩小字 */
const WARM_HINT: Record<WarmPlay, (n: number) => string> = {
  hop: (n) => `請他點青蛙，一下跳一片荷葉，一起數到 ${n}`,
  fingers: () => '跟他一起舉手指（從食指開始比）',
  find: () => '請他一個一個點出波波要找的，點過的不用再點',
  // 數字小路（T-150 M）：研究的做法是大人和孩子輪流擲、孩子大聲念數字；App 只有一隻小恐龍
  path: () => '請他點骰子、點小恐龍一格一格走；你也擲一次，輪流走，邊走邊說數字',
}
/** 小遊戲今天出的那兩題（T-150 M：一眼看出的門開了，三種輪兩種）的陪玩小字 */
const GAME_HINT: Record<GameKind, string> = {
  compare: '請他聽完波波問「多」「少」還是「一樣多」（跟波波泡泡裡的一樣多），再點那艘船；還沒聽完就點，波波會說 Listen first! 再問一次',
  find: '氣球是點波波說的那個數字',
  sub: '點點只亮一下就蓋起來，請他點一樣多的那一張（不用數）',
  howmany: '請他一個一個指著數上面那一堆，再點那個數字',
}
/** 今天的小主題（T-174 A2，topic-plan.ts）的陪玩小字：位置詞只有英文，請大人用中文說一次（設計稿第五之二節） */
const TOPIC_HINT: Record<TopicQ['kind'], (q: TopicQ) => string> = {
  boat: () => GAME_HINT.compare,
  tower: () => '請他看波波的塔，蓋自己的：比較高、比較矮或一樣高，好了按綠色勾勾（一塊對一塊比，不用數）',
  place: () => '請他把小動物放到波波說的位置；可以用中文說一次「上面、下面、裡面、前面、後面」',
  where: () => '請他點波波說的那一張；可以用中文說一次「上面、下面、裡面、前面、後面」',
  sort: () => '請他只撿波波說的那種球（大的或小的）放進箱子；可以說「這個比較大」',
  tapsize: () => '請他點波波說的那一個（大／小、長／短、高／矮）；可以用中文說一次「這個比較長」',
  trainlen: () => '請他看波波的火車，排一列比較長或比較短的，好了按綠色勾勾',
  pickshape: () => '請他只撿波波說的那種形狀；可以說「圓圓的」「三個角」',
  tapshape: () => '請他點波波說的那個形狀；可以說「圓圓的」「四個邊」「三個角」',
}
const gameHint = (kinds: readonly (GameKind | 'topic')[], topic?: TopicQ | null) => kinds.map((k) => (k === 'topic' ? (topic ? TOPIC_HINT[topic.kind](topic) : '') : GAME_HINT[k])).join('；')
/** 「拿給波波」那一段今天的玩法（T-127，plays.ts） */
const GIVE_VIEW: Record<GivePlay, typeof GivePart> = { give: GivePart, train: TrainPart, plant: PlantPart, stack: StackPart, hop: HopPart }
const GIVE_HINT: Record<GivePlay, (n: number) => string> = {
  give: () => '請他把東西拖到波波那裡，拿夠了按綠色勾勾',
  train: (n) => `請他點東西坐上火車，${n} 節車廂坐滿了按綠色勾勾`,
  plant: (n) => `請他點洞種花，${n} 個洞都種好了按綠色勾勾`,
  stack: (n) => `請他點托盤上的積木蓋到 ${n} 層（點最上面那塊可以拿掉），好了按綠色勾勾`,
  hop: (n) => `請他點小恐龍一格一格跳，跳 ${n} 格，邊跳邊一起數，好了按綠色勾勾`,
}

/** 今天的世界的背景（T-127）：淡淡的一層，鋪滿整個舞台；世界關掉（null）就不畫，照舊是原本的底色 */
function WorldBackdrop() {
  const [world] = useState(() => getTodayWorld())
  if (!world) return null
  return (
    <div className="ma-world" data-world={world.id} aria-hidden="true">
      <svg viewBox="0 0 960 600" preserveAspectRatio="xMidYMax slice">
        <Scene id={world.scene} />
      </svg>
    </div>
  )
}

/** 給大人看的一行陪玩提示（角落小字，孩子看不懂也不需要懂） */
const HINT: Record<(typeof PARTS)[number] | 'open', (n: number) => string> = {
  open: (n) => `今天的數字是 ${n}`,
  warm: (n) => `一起數到 ${n}`,
  // 數完問有幾個（T-173 A1）：波波不先說總數，等他自己點數字
  count: (n) => (n === 1 ? '請他點一下畫面上那個東西，一起說「one」' : `請他一個一個點，邊點邊一起數到 ${n}；數完波波問 How many?，等他自己點數字，不用幫他說`),
  make: () => '請他把東西拖到波波那裡，拿夠了按綠色勾勾',
  game: () => gameHint(['compare', 'find']),
  star: () => '比較難的一題，答錯沒關係（不算進度）；請他慢慢看，跟他一起數或一起找',
  write: () => '請他從綠點開始，沿著發亮的路描到星星',
}

/** 數量點點：今天的數字旁邊一顆一顆的點（數字和數量放在一起看） */
function Dots({ n }: { n: number }) {
  return (
    <span className={`ma-dots${n > 5 ? ' two' : ''}`} aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <i key={i} />
      ))}
    </span>
  )
}

/**
 * 數學課（波波帶，約 4.5～5 分鐘）：開場「Today's number is three!」→ 玩著數數（動作、手指、找找看每天輪一種，warmup.ts）→ 數數 1 回合、數完問 How many?
 * → 玩一玩（數字 1 題＋今天的小主題 1 題：比一比、位置、大小長短高矮、形狀輪流，topic-plan.ts）→ 做出來（拿給波波、小火車、種花、積木蓋 N 層、賽跑棋走 N 步輪流）
 * → 星星挑戰題（答錯不算；T-197 起隔天一次，../star-day.ts，沒有的那天做出來直接接寫數字）→ 寫數字（描兩次，不縮）。T-174 A2 新骨架，設計稿第五節、第五之二節
 * → 下課（onDone，LessonScreen 放下課畫面、不定時給貼紙；下課畫面右上角給大人一句在家可以做的事，C1）。
 * T-147 遊戲為主：家長 2026-11-14 不做童謠，開場改成三種玩著數數（主 repo docs/T-149-熱門幼兒App參考.md 第 3 節 M1～M3、C1）。
 * 進度（一天一個新數字、同一天再進來複習、錯很多隔天重上）在 ./plan.ts。
 * 每一段原地淡入淡出（不縮放、沒有整頁的段落卡片）；右上角一直掛著「今天的數字」。中途離開，同一天再進來從下一段接著上。
 */
export function MathLesson({ onDone, friend }: LessonProps) {
  const [lesson, setLesson] = useState<Lesson | null>(null)
  const [play, setPlay] = useState<GivePlay>('give')
  const [warm, setWarm] = useState<WarmPlay>('hop')
  /** 這一堂的 4 歲內容（T-150 M，./stage4.ts）和小遊戲今天的那一組 */
  const [today4, setToday4] = useState<MathToday>(NO_STAGE4)
  const [gameSet, setGameSet] = useState<GameSet | null>(null)
  /** 3 歲的小遊戲今天那一組（T-172：船、氣球、數一數三種輪兩種） */
  const [baseSet, setBaseSet] = useState<BaseSet>('boat+balloon')
  /** 小遊戲的比多少今天問什麼（T-172：多、少、一樣多輪流） */
  const [cmpAsk, setCmpAsk] = useState<CompareAsk>('more')
  /** 玩一玩的第 2 題：今天的小主題（T-174 A2，topic-plan.ts）；讀不到就照原本的兩題 */
  const [topic, setTopic] = useState<TopicQ | null>(null)
  /** 上課前已經熟練的數量、數字（T-174 A3 小驚喜：下課前亮剛學會的那一個） */
  const known = useRef<Set<string> | null>(null)
  /** 這一堂有沒有星星挑戰題（T-197：隔天一次，../star-day.ts） */
  const star = useRef(true)
  /**
   * 去拿你的恐龍來（T-194，../toy/plan.ts）：今天第一堂從頭上的課，開場說今天的數字以前先請他拿玩具（asking）；
   * 玩一玩前面多一段把玩具排在平板前面數（toyDone 以前），玩一玩少一題
   */
  const [toy, setToy] = useState<ToyPlan | null>(null)
  const [asking, setAsking] = useState(false)
  const [toyDone, setToyDone] = useState(false)
  /** 下課時亮的數字（今天剛學會的）；null 是照舊亮今天的數字 */
  const [knowN, setKnowN] = useState<number | null>(null)
  /** -1 是開場；PARTS.length 是下課 */
  const [part, setPart] = useState(-1)
  const [mood, setMood] = useState<Mood>('idle')
  const [demo, setDemo] = useState(false)
  const [ping, setPing] = useState(0)
  const host = useRef<(() => void) | null>(null)
  const partRef = useRef(-1)
  /** 開場中點波波：重說的那一次（開場要等它說完） */
  const replay = useRef<Promise<void> | null>(null)
  const live = useLive()
  const flow = useFlow()
  const pending = useNextPending()
  /** 開場時點大數字：停掉語音，直接開始第一段（T-108） */
  const skipOpen = useRef<(() => void) | null>(null)

  useEffect(() => {
    void (async () => {
      const [l, , , p] = await Promise.all([openLesson(), loadFormats(), loadPlays(), pickGivePlay()])
      // 4 歲內容（T-150 M）：門開了才有數字小路、一眼看出；讀不到就照 3 歲的上
      const t4 = await loadStage4(firmSaved())
      const w = warmFor(await pickWarmPlay(undefined, t4.path), l.n)
      const set = subAllowed(t4, w) ? await pickGameSet() : null
      const base = await pickBaseSet()
      const ask = await pickCompareAsk()
      const tq = await pickTopic(ask).catch(() => null)
      known.current = await masteredNow('math', ['qty:', 'num:'])
      // 朋友圖鑑（T-203，家長 2026-12-22 第 6 題）：不出星星挑戰題（不算熟練），也不動星星日的輪替
      star.current = friend ? false : hasStar(l, await pickStarDay('math'))
      const tp = await openToy('math', l.part === 0)
      if (!live.current) return
      setToy(tp)
      setAsking(tp.ask)
      setTopic(tq)
      setBaseSet(base)
      setCmpAsk(ask)
      setPlay(p)
      setWarm(w)
      setToday4(t4)
      setGameSet(set)
      setLesson(l)
    })()
    return () => stopSpeech()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const go = (to: number) => {
    // 沒有挑戰題的那一堂（T-197）：跳過 star，記成做完了（同一天回來不會停在那裡）
    const p = skipStar(to, star.current)
    if (p !== to) void partDone(to, 0, 0)
    partRef.current = p
    setPart(p)
  }

  // 開場：波波說今天的數字，數字和點點在中間；說完就開始數數（中途離開過的從那一段接著上）。
  // 只說一句（T-108：以前複習、混合複習還先說 Let's practice again! 等等，輪到孩子之前話太多）；
  // 開場時點大數字：停掉語音、直接開始（三歲等不及）
  useEffect(() => {
    // 先請他拿玩具（T-194）：點了「拿來了」或畫面上的恐龍才開場
    if (!lesson || asking) return
    const ok = flow.begin(live)
    const at = performance.now()
    let went = false
    const proceed = () => {
      if (went || !live.current) return
      went = true
      host.current = null
      setMood('idle')
      go(lesson.part)
    }
    let atGate = false
    skipOpen.current = () => {
      // 剛進課的 0.5 秒：從首頁一直連點進來的手指先不算
      if (performance.now() - at < PACE.BARGE_ARM) return
      // 開場說完、停著等「下一步」：點別的地方不算開始（T-118：只有點大箭頭才往下，大箭頭會跳一下提醒）
      if (atGate) return
      flow.cut()
      replay.current = null
      cancelNextStep()
      proceed()
    }
    const t = window.setTimeout(async () => {
      setMood('happy')
      sfx.pop()
      // 先叫自己的名字 Hi! I'm Bobo!（T-137）；同一串念，開場時點大數字照舊整串停掉（T-108）。點波波重說的只有今天的數字
      // T-174 A3：今天的數字之後預告今天做出來的玩法（Today: blocks!），每天一樣的順序、知道今天玩什麼
      await say('hi.bobo', `ma.today.${lesson.n}`, `ma.preview.${play}`)
      // 開場中點波波會從頭再說一次：等這一次說完才往下，不要被「Let's count!」切掉
      const replayed = async () => {
        while (live.current && replay.current) {
          const r = replay.current
          replay.current = null
          await r
        }
      }
      await replayed()
      if (!ok()) return
      await wait(400)
      if (!ok()) return
      host.current = null
      await replayed()
      if (!ok()) return
      // 開場說完：停在今天的數字上，等孩子點「下一步」才開始數（T-118：不自己換；開場念的時候點畫面照舊直接開始）
      atGate = true
      if (!(await nextStep()) || !ok()) return
      proceed()
    }, 0)
    host.current = () => {
      replay.current = say(`ma.today.${lesson.n}`)
    }
    return () => {
      clearTimeout(t)
      skipOpen.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson, asking])

  const finish = async () => {
    skipOpen.current = null
    go(PARTS.length)
    setMood('cheer')
    sfx.done()
    host.current = null
    // 小驚喜（T-174 A3，設計稿 2-6）：今天剛學會的數量或數字，亮那個數字、說 You know three now!（今天的數字優先）
    if (known.current) {
      const after = await masteredNow('math', ['qty:', 'num:'])
      const fresh = justMastered(known.current, after, `qty:${lesson!.n}`) ?? justMastered(known.current, after, `num:${lesson!.n}`)
      const k = fresh ? Number(fresh.split(':')[1]) : NaN
      if (Number.isFinite(k) && live.current) {
        setKnowN(k)
        await say(`ma.know.${k}`)
      }
    }
    if (!live.current) return
    // Great job today! 念著的時候就出下課畫面（T-113：以前念完再等 0.6 秒，最後一題打勾到下課 3.3 秒）
    void say('ma.bye')
    await wait(1100)
    if (live.current) onDone()
  }

  if (!lesson)
    return (
      <Shell station="math" mood="idle" onExit={leaveLesson} hint={false}>
        <div />
      </Shell>
    )

  const ctx: PartCtx = {
    lesson,
    done: (asked, missed, opts) => {
      const p = partRef.current
      if (p < 0 || p >= PARTS.length) return
      void partDone(p, asked, missed)
      if (skipStar(p + 1, star.current) >= PARTS.length) void finish()
      // 這一段做完：停在做完的樣子，等孩子點「下一步」才換下一段（T-118，家長：每一段都要自己點下一步）。進度已經記下了
      else
        void nextStep({ cue: opts?.cue }).then((ok) => {
          if (ok && live.current && partRef.current === p) go(p + 1)
        })
    },
    mood: setMood,
    demo: setDemo,
    host,
    ping: () => setPing((k) => k + 1),
  }

  const name = part >= 0 && part < PARTS.length ? PARTS[part] : null
  const View = name === 'make' ? GIVE_VIEW[play] : name && name !== 'warm' && name !== 'game' ? PART_VIEW[name] : null
  const opening = part < 0
  const over = part >= PARTS.length
  const asked = opening && asking && !!toy
  /** 玩一玩前面用玩具排一排的那一段（T-194） */
  const toyNow = name === 'game' && !!toy?.active && !toy.done && !toyDone
  const toyChoice: ToyChoice = toy?.choice ?? 'dino'
  /** 排好了：照舊停住等「下一步」，點了才開始玩一玩 */
  const toyLined = () =>
    void nextStep().then((ok) => {
      if (ok && live.current) setToyDone(true)
    })
  return (
    <Shell
      station="math"
      mood={mood}
      progress={
        // 朋友圖鑑（T-203）沒有星星挑戰題：那一顆點點不畫（舊首頁照舊）
        friend
          ? { total: PARTS.length - 1, done: Math.max(0, Math.min(part > PARTS.indexOf('star') ? part - 1 : part, PARTS.length - 1)) }
          : { total: PARTS.length, done: Math.max(0, Math.min(part, PARTS.length)) }
      }
      onExit={leaveLesson}
      onHost={() => host.current?.()}
      demo={demo}
      hintText={
        pending
          ? NEXT_HINT
          : asked
            ? askTip(toy!.kind)
            : toyNow
              ? lineTip(toy!.kind, lineCount(lesson.n), toyChoice)
              : name === 'make'
            ? GIVE_HINT[play](lesson.n)
            : name === 'warm'
              ? WARM_HINT[warm](lesson.n)
              : name === 'game'
                ? gameHint(fewer(playKinds(gameKinds(lesson.max >= 3, today4.sub ? gameSet : null, baseSet), topic), !!toy?.active), topic)
                : HINT[name ?? 'open'](lesson.n)
      }
    >
      <div className={`ma-lesson ma-${name ?? (over ? 'over' : 'open')}`} data-lesson-part={name ?? (over ? 'over' : 'open')} data-give-play={play} data-warm-play={warm} data-topic-kind={topic?.kind} data-toy={asked ? 'ask' : toyNow ? 'line' : undefined}>
        <WorldBackdrop />
        {/* 右上角：今天的數字（開場在正中間，開始上課就掛到這裡；數到最後一個、寫好一次就跳一下） */}
        <AnimatePresence>
          {!opening && !over && (
            <motion.div className="ma-today" aria-hidden="true" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: DUR.fadeIn, ease: EASE.out } }} exit={{ opacity: 0 }}>
              <motion.span key={ping} className="ma-today-num" animate={ping ? { y: [0, -10, 0] } : {}} transition={{ duration: 0.45, ease: EASE.out }}>
                {lesson.n}
              </motion.span>
              <Dots n={lesson.n} />
            </motion.div>
          )}
        </AnimatePresence>
        <Fade id={asked ? 'toy-ask' : toyNow ? 'toy-line' : (name ?? (over ? 'over' : 'open'))}>
          {asked ? (
            <ToyAsk
              subject="math"
              host="bobo"
              kind={toy!.kind}
              demo={toy!.demo}
              onDone={(c) => {
                if (!live.current) return
                setToy((x) => (x ? { ...x, choice: c } : x))
                setAsking(false)
              }}
            />
          ) : toyNow ? (
            <ToyLine ctx={ctx} kind={toy!.kind} choice={toyChoice} demo={toy!.lineDemo} onDone={toyLined} />
          ) : name === 'warm' ? (
            warm === 'path' ? (
              <PathPart ctx={ctx} />
            ) : (
              <WarmPart ctx={ctx} play={warm} />
            )
          ) : name === 'game' ? (
            <GamePart ctx={ctx} today4={today4} set={gameSet} base={baseSet} ask={cmpAsk} topic={topic} few={!!toy?.active} />
          ) : View ? (
            <View ctx={ctx} />
          ) : (
            <div className="ma-hero">
              <span className="ma-hero-num" data-know={over && knowN ? knowN : undefined}>{over && knowN ? knowN : lesson.n}</span>
              <Dots n={over && knowN ? knowN : lesson.n} />
              {over && (
                <div className="ma-hero-burst">
                  <Sparkles count={18} />
                </div>
              )}
              <WaitShield on onTap={opening ? () => skipOpen.current?.() : undefined} />
            </div>
          )}
        </Fade>
      </div>
      {over && createPortal(<HomeTip n={lesson.n} />, document.body)}
    </Shell>
  )
}

/**
 * 下課畫面給大人的一句「今天在家可以做的事」（C1，主 repo docs/T-149-熱門幼兒App參考.md）：右上角、跟陪玩小字同一種樣子，
 * 疊在下課畫面（LessonScreen 的遮罩）上面、挑貼紙的畫面下面（挑貼紙有自己的陪玩小字）。不念、不能點。
 * 放在數學課自己這裡，不改三堂課共用的 LessonBye.tsx。
 */
function HomeTip({ n }: { n: number }) {
  const [tip] = useState(() => homeTip(n))
  return (
    <p className="coplay-hint ma-home-tip" aria-hidden="true" data-home-tip="">
      <span className="coplay-tag">在家</span>
      {tip}
    </p>
  )
}
