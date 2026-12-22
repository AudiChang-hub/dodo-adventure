import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Dino } from '../../art/Dino'
import { BackButton } from '../../ui/Back'
import { HomeIcon } from '../../games/Shell'
import { Sparkles } from '../../ui/Sparkles'
import { say, sfx, stopSpeech } from '../../lib/audio'
import { wait } from '../../games/lines'
import type { LessonProps } from '../types'
import { lexWord, wordKey } from '../../content/lexicon'
import { type LessonLetter } from './data'
import { LESSON_STEPS, lessonGood, loadProgress, markDone, markStage, markStarted, planFor, todayL, type EnglishProgress, type LessonStage, type QuizResult, type TodayPlan } from './plan'
import { NEXT_HINT, nextStep, useNextPending } from '../../ui/NextStep'
import { Meet } from './Meet'
import { LESSON_RETRIES, Trace, type RetryBudget } from './Trace'
import { WriteChoice } from './WriteChoice'
import { BubbleParty } from './Bubbles'
import { Play, type PlayView } from './Play'
import { byeTip, wordTip } from './coplay'
import { Words } from './Words'
import { Quiz } from './Quiz'
import { type Question } from './quiz-plan'
import { loadFormats } from '../formats'
import { resumeEnd } from '../resume-end'
import { getTodayWorld } from '../../lib/today-world'
import { pickVariety } from '../../lib/variety'
import { Scene } from '../../art/storybook/scenes'
import { PAGE_H, PAGE_W } from '../../art/storybook/layout'
import { forcedLook, type QuizLook } from './QuizParts'
import { letterOf } from './abc'
import {
  MAKE_KINDS,
  MAKE_VARIETY,
  PLAY_LOOKS,
  PLAY_N,
  PLAY_VARIETY,
  chooseToday,
  frameLetters,
  knowWall,
  learnedOf,
  loadLetterCtx,
  makeKind,
  newlyKnown,
  others,
  pickReviews,
  playQs,
  previewLines,
  starQ,
  taughtPool,
  type LetterCtx,
  type MakeKind,
  type PlayLook,
} from './today-plan'
import { clampLevel, nextLevel } from './letter-maze'
import { LetterMaze, type MakeResult } from './LetterMaze'
import { Frame } from './Frame'
import { FlipMatch } from './FlipMatch'
import { KnowNow } from './KnowNow'
import { StarMark, StoneIcon, type StoneKind } from './a3-art'
import { today } from '../../lib/db'
import { pickStarDay } from '../star-day'
import { openToy, playCount, type ToyChoice, type ToyPlan } from '../toy/plan'
import { ToyAsk } from '../toy/ToyAsk'
import { ToyDraw } from '../toy/ToyDraw'
import { askTip, drawTip } from '../toy/coplay'
import '../../games/coplay.css'
import './english.css'
import './abc.css'
import './a3.css'

/**
 * know：字母牆亮起來（小驚喜，剛變成熟練的那一堂才有）；party：上完的泡泡派對（慶祝，不寫進度）；
 * abc：今天上完再進來的字母遊戲時間（T-147）
 */
type Stage = Exclude<LessonStage, 'end'> | 'know' | 'party' | 'end' | 'abc'
/**
 * 一堂的段落（T-174 A3，設計稿第三節的骨架；每天一樣的順序、每天換的玩法）：
 * 認字母（開頭打招呼：今天的字母＋今天的玩法預告）→ 描大寫、小寫 → 2 個代表字 → 玩一玩 3 題（泡泡／餵豆豆／翻翻牌輪流）
 * → 做出來 1 回合（字母迷宮／積木框輪流）→ 星星挑戰題 → 寫寫看 →（剛熟練的字母：字母牆亮起來）→ 泡泡派對 → 晚安。
 * 描字、寫寫看都不縮（家長 2026-11-14「描英文字是很重要的練習」）
 */
const STEPS = LESSON_STEPS
/** 一段做完往下一段（write 做完是上完） */
type Step = (typeof STEPS)[number]

/** 給大人看的一行陪玩小字（A10，角落、不收點擊；跟數學課的 HINT、中文課的 parentTip 一樣） */
/** 一個字的中文（陪玩小字用；單字表沒有就只寫英文） */
const zhOf = (w: string) => lexWord(wordKey(w))?.zh?.replace(/\s+/g, '')
const said = (w?: string) => (w ? (zhOf(w) ? `${zhOf(w)}（${w}）` : w) : '豆豆說的那個東西')

/** 現在這一段的樣子（陪玩小字用）：玩一玩的翻翻牌配好了沒、做出來是哪一種 */
interface HintCtx {
  flipped?: boolean
  make?: MakeKind
}

function hintOf(stage: Stage | 'quiz', x: LessonLetter, q?: Question, look: QuizLook = 'cards', pv?: PlayView | null, h: HintCtx = {}) {
  const zh = zhOf(x.words[0].w)
  switch (stage) {
    case 'meet':
      return `跟他一起用手指在空中寫 ${x.L}`
    case 'trace':
      return '請他從綠點開始，沿著發亮的路描到星星；描歪沒關係'
    case 'words':
      // 不問「家裡有沒有」：第一個字可能是 snake、volcano 這種家裡沒有的（AI 小男生測試 2026-11-02）
      // 實際上單字那一段用 coplay.ts 的 wordTip（T-149 E3）；這一句只是備用。不問「還有什麼是 A 開頭的」（家長 2026-11-14）
      return zh ? `跟他一起說：${zh}、${x.words[0].w}` : `跟他一起說：${x.words[0].w}`
    case 'write':
      return `換他自己寫：從綠點開始描一次大的 ${x.L}；描歪沒關係，不用重來`
    case 'play':
      if (look === 'flip') return h.flipped ? `點字母：請他點大的 ${q?.L ?? x.L}（豆豆說 Tap the ${q?.L ?? x.L}!）` : '翻翻牌：請他一次翻兩張，找出兩張一樣的字母；翻開時跟他一起念字母'
      return hintOf('quiz', x, q, look)
    case 'make':
      return h.make === 'frame'
        ? `積木框：請他點 ${x.L} 形狀的框，再點積木，讓積木一塊一塊飛進去蓋好`
        : `字母迷宮：請他點迷宮裡的格子，讓豆豆走過去撿起每一個 ${x.L}；走到別的字母會晃一下、不撿`
    case 'star':
      return q?.cue === 'little' ? `挑戰題（比較難，答錯沒關係）：看小的 ${x.l}，請他找大的 ${x.L}` : `挑戰題（比較難，答錯沒關係）：請他找大的 ${x.L}`
    case 'know':
      return `${x.L} 他換了好幾種玩法都會了：跟他說「你會 ${x.L} 了！」`
    case 'party':
      return `泡泡派對：讓他點破泡泡，每點一顆豆豆念一次 ${x.L}；不計分`
    case 'abc':
      // T-155：每次進來先描今天的字母（上課看過示範了，這裡不示範；發呆 10 秒筆才描一次給他看）
      if (pv?.part === 'trace') return `描字：請他從綠點開始，描一次大的 ${x.L}、一次小的 ${x.l}；描歪沒關係，不計分`
      if (pv?.part === 'pair') return `聽字找圖：請他把${said(pv.w)}拖進籃子（點一下也可以）`
      if (pv?.part === 'onset') return '聽開頭：豆豆先念每張圖，再念一個開頭的音，請他把那個音開頭的圖放進嘴巴籃子'
      if (pv?.part === 'friend') return `新朋友：跟他一起說${said(pv.w)}`
      if (pv?.part === 'flip') return '翻翻卡：請他一次翻兩張，找出兩張一樣的圖；翻開時跟他一起說出英文'
      return '字母牆：讓他點學過的字母，跟著豆豆念；不計分'
    // T-147 的選擇題（A3 的玩一玩泡泡、餵豆豆沿用這幾句）
    case 'quiz':
      // 每一題直接寫「現在請他點哪一個」（T-107 真人試玩：大人聽完英文也不知道這一段要做什麼）
      // 今天的玩法（T-127）：點卡片、點泡泡、把卡片拖給豆豆吃（點一下也算餵）
      if (look === 'feed') {
        if (q?.kind === 'big') return `餵豆豆：請他把大的 ${q.L} 拖給豆豆吃（點一下也可以）`
        if (q?.kind === 'little') return `餵豆豆：請他把小的 ${q.L.toLowerCase()} 拖給豆豆吃（點一下也可以）`
        if (q?.kind === 'word') return `餵豆豆：請他把${said(q.word)}拖給豆豆吃（點一下也可以）`
      }
      if (look === 'bubbles') {
        if (q?.kind === 'big') return `點泡泡：請他點大的 ${q.L}（大泡泡）`
        if (q?.kind === 'little') return `點泡泡：請他點小的 ${q.L.toLowerCase()}（小泡泡）`
        if (q?.kind === 'word') return `點泡泡：請他點${said(q.word)}`
      }
      if (q?.kind === 'big') return `找字母：請他點大的 ${q.L}（大卡片）`
      if (q?.kind === 'little') return `找字母：請他點小的 ${q.L.toLowerCase()}（小卡片）`
      if (q?.kind === 'word') return `找圖：請他點${said(q.word)}`
      return '找字母：請他點豆豆頭上泡泡裡亮的那一個'
    default:
      return `今天的字母是 ${x.L}、${x.l}`
  }
}

/**
 * 英文字母課（豆豆）：照學校的順序，一堂約 3.5～5 分鐘（T-147 英文門案 A，老師建議：字母＋簡單單字、從遊戲中學）。
 * 認字母 → 描字（大寫、小寫各一次）→ 單字範例（2 個代表字，中文三明治）→ 寫寫看（自己再描一次大寫，T-112）→ 遊戲回合（泡泡或餵豆豆每天輪，第一天 2 回合、之後 3 回合）
 * → 泡泡派對（約 10 秒，點破今天字母的泡泡）→ 上完（下課畫面、不定時的貼紙由 LessonScreen 處理）。
 * 一天一個新字母（名字的字母先、再 A→Z）；字母題錯很多就隔天重上（./plan.ts）。
 * 今天上完再進來：字母遊戲時間（./Play.tsx：先描今天的大寫、小寫（T-155）→ 字母牆＋放進籃子（聽字找圖）或翻翻卡，只用學過的字母和教過的字），不再從頭複習今天的字母。
 * 右上角一行給大人的陪玩小字（hintOf）。
 * 段落之間在原地淡入淡出，不縮放、不跳整頁卡片；下面五顆小石頭是進度。左上角返回鍵回首頁（中途離開隔天重上同一個字母）。
 * 每一段、每一輪描字、每一題做完都停在做完的樣子，右下角出「下一步」的大箭頭，孩子點了才往下（T-118，ui/NextStep）；
 * 最後一題答對直接慶祝、到下課的晚安道別（LessonScreen）。
 * 同一天中途離開又回來：從離開的那一段接著上，做過的段落石頭已經亮著，描字大寫描過了就只描小寫（T-95；./plan.ts 的 markStage）。
 * 題目都做完、還沒跟恐龍說完晚安就離開：同一天回來直接回到晚安道別（T-122），這一堂不再算一次、不會變成挑貼紙（T-125）。
 */
/**
 * T-174 A3：上面那一段是 T-147 的流程說明；骨架換成 STEPS（認字母 → 描字 → 單字 → 玩一玩 → 做出來 → 星星挑戰題 → 寫寫看），
 * 今天的字母先輪流上學校的字母（./today-plan.ts），進度格式 PV 2（./plan.ts，舊的進度換算 resumeStage）。
 * T-197（T-193D）：玩一玩改 2 題（PLAY_N）、星星挑戰題隔天一次（../star-day.ts；沒出的那天做出來直接接寫寫看），描字不縮。
 */
/** 這一題算不算「聽完才答、一次就對」（舊的進度沒有 heard，當作聽完了） */
const earnedBy = (r: QuizResult | undefined) => !!r && r.first && r.heard !== false


/** 今天這一堂出好的東西（進課時決定；同一天回來接著上：字母、複習字母、玩法照舊，選項的位置重新打散） */
interface Today {
  letter: LessonLetter
  /** 玩一玩今天的玩法（測試可以用 dodo:en-quiz 固定成 cards） */
  look: QuizLook
  make: MakeKind
  /** 積木框的三個框（出不了積木框：null） */
  frame: string[] | null
  qs: Question[]
  /** 翻翻牌的牌（3 個字母） */
  cards: string[]
  star: Question | null
  /** 字母迷宮裡別的字母 */
  mazeOthers: string[]
  /** 打招呼時的預告（Today: maze!） */
  preview: string[]
  /** 上課前每個字母的狀態（下課前比一比，剛熟練的亮起來） */
  before: LetterCtx['states']
  school: readonly string[]
}

/**
 * 星星挑戰題（T-174 A3，設計稿 2-5）：題目旁邊一顆星（「這題比較難」的記號，不是獎品），豆豆先說 A tricky one!。
 * 小寫找大寫（泡泡裡只有小的 c，Find big C!）或 4 選 1（Big C!）。不示範；答錯 Tricky! Let's look together.，手指出答案。
 * 記 en-star、skill stretch: 開頭、metrics.stretch：不算熟練、不影響明天上什麼（不算進 lessonGood）
 */
function StarPart({ q, onDone }: { q: Question; onDone: () => void }) {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let on = true
    void say('en.star').then(() => on && setReady(true))
    return () => {
      on = false
    }
  }, [])
  return (
    <div className="en-star" data-star={q.cue === 'little' ? 'case' : 'four'}>
      <StarMark />
      {ready && <Quiz qs={[q]} look="cards" noDemo lastStop={false} onDone={() => onDone()} />}
    </div>
  )
}

export function EnglishLesson({ onDone, friend }: LessonProps) {
  const [plan, setPlan] = useState<TodayPlan | null>(null)
  const [stage, setStage] = useState<Stage>('meet')
  /** 描字從第幾輪開始（同一天回來接著上） */
  const [traceFrom, setTraceFrom] = useState(0)
  /** 玩一玩：同一天回來從第幾題接著問、前面答完的（T-104） */
  const [quizAt, setQuizAt] = useState<{ from: number; answers: QuizResult[]; replay: boolean }>({ from: 0, answers: [], replay: false })
  /** 玩一玩答完幾題（那一顆石頭裡的小點） */
  const [quizDone, setQuizDone] = useState(0)
  /** 哪幾題是聽完才答、一次就對（這幾顆小點多一顆小星星，T-109；答完的都會填滿，T-124） */
  const [earned, setEarned] = useState<boolean[]>([])
  /** 答對一題：豆豆歡呼一下 */
  const [cheer, setCheer] = useState(0)
  /** 今天的世界（T-127）：背景換成這個世界的場景 */
  const [world] = useState(() => getTodayWorld())
  /** 下課畫面出來了：左下角的豆豆收起來，畫面上只有下課畫面中間那一隻（T-141） */
  const [bye, setBye] = useState(false)
  /** 翻翻牌配完了（接著問 Tap the C!） */
  const [flipped, setFlipped] = useState(false)
  /** 剛變成熟練的字母（小驚喜） */
  const [known, setKnown] = useState<string | null>(null)
  const day = useRef<Today | null>(null)
  /** 玩一玩 3 題的結果（上完時算隔天重不重上） */
  const playRs = useRef<QuizResult[]>([])
  /** 上完：交給 LessonScreen 放下課畫面 */
  const toBye = () => {
    setBye(true)
    onDone()
  }
  const live = useRef(true)
  /** 描字、寫寫看共用的重描次數（T-122 整堂最多一次；T-125 起 0 次：沒描好就由筆帶著描完） */
  const retry = useRef<RetryBudget>({ left: LESSON_RETRIES })
  /** 字母遊戲時間現在在哪一段（小石頭、陪玩小字） */
  const [pv, setPv] = useState<PlayView | null>(null)
  /** 單字那一段正在念第幾個字（陪玩小字跟著換，T-149 E3） */
  const [wordAt, setWordAt] = useState(0)
  /**
   * 去拿你的恐龍來（T-194，../toy/plan.ts）：今天第一堂從頭上的課，認字母前先請他拿玩具（asking）；
   * 玩一玩前面多一段拿著玩具在空中畫今天的字母（toyDone 以前），玩一玩照舊 2 題（T-198，不跟 T-197 疊加少一題）
   */
  const [toy, setToy] = useState<ToyPlan | null>(null)
  const [asking, setAsking] = useState(false)
  const [toyDone, setToyDone] = useState(false)

  useEffect(() => {
    live.current = true
    void Promise.all([loadProgress(), loadFormats(), loadLetterCtx()]).then(async ([p, , ctx]) => {
      const d = today()
      // 今天的字母：學校的字母還有沒熟練的先輪流（./today-plan.ts），都熟練了照原本的順序
      let pl = chooseToday(planFor(p, d), p, ctx, d)
      if (friend && pl.review) {
        // 恐龍朋友圖鑑（T-203）：今天英文已經上完了（舊首頁上過、或認識朋友時上完了）：這一段直接算做完，不進字母遊戲時間
        if (live.current) onDone()
        return
      }
      if (pl.review && pl.resume?.stage !== 'end') {
        // 今天上完了又進來（T-147）：字母遊戲時間。不寫 lesson.english（不影響隔天重不重上），進度另外記在 lesson.english.play
        setStage('abc')
        setPlan(pl)
        return
      }
      const L = todayL(pl)
      const learned = learnedOf(pl.idx, pl.seq).filter((x) => x !== L)
      const pool = taughtPool(L, ctx.school, learned)
      const reviews = pl.reviews ?? pickReviews(L, ctx, learned)
      pl = { ...pl, reviews, mz: clampLevel(pl.mz) }
      // 今天的玩法（同一天再進來沿用）：玩一玩泡泡／餵豆豆／翻翻牌；做出來字母迷宮／積木框（今天的字母是直線的字母才有積木框）
      const look: QuizLook = forcedLook() ?? (await pickVariety<PlayLook>(PLAY_VARIETY, PLAY_LOOKS).catch(() => 'bubbles' as const))
      const frame = frameLetters(L, pool)
      const make = makeKind(frame, frame ? await pickVariety<MakeKind>(MAKE_VARIETY, MAKE_KINDS).catch(() => 'maze' as const) : 'maze')
      const style: PlayLook = look === 'flip' ? 'flip' : 'bubbles'
      // T-194：今天第一堂從頭上的英文、數學課，開場請他去拿玩具；英文玩一玩已經是 2 題，有用玩具那一段的這一堂不再少一題（T-198）
      const tp = await openToy('english', !pl.resume && !pl.review)
      // T-197：玩一玩 2 題、星星挑戰題隔天一次（../star-day.ts），描字不縮
      const { qs, cards } = playQs(L, reviews, pool, learned, style, undefined, playCount(PLAY_N, tp.active))
      // 朋友圖鑑（T-203，家長 2026-12-22 第 6 題）：不出星星挑戰題（不算熟練），也不動星星日的輪替
      const starOn = friend ? false : await pickStarDay('english', d)
      day.current = {
        letter: letterOf(L),
        look,
        make,
        frame,
        qs,
        cards,
        star: starOn ? starQ(L, pool, learned) : null,
        mazeOthers: others(L, pool, learned, 3),
        preview: previewLines(style, make),
        before: ctx.states,
        school: ctx.school,
      }
      playRs.current = pl.rs ?? []
      await markStarted(pl)
      if (!live.current) return
      setToy(tp)
      setAsking(tp.ask)
      if (pl.resume?.stage === 'end') {
        // 上完了、還沒說完晚安就離開（T-122）：停在今天的字母上一下，直接回到晚安道別（不重說 You did it!、不重上）
        setStage('end')
        setPlan(pl)
        sfx.pop()
        await wait(900)
        if (!live.current) return
        // 上完時已經算過一堂：不再算一次，不會因為貼紙的間隔剛好到了直接變成挑貼紙（T-125）
        resumeEnd()
        toBye()
        return
      }
      if (pl.resume) {
        setStage(pl.resume.stage === 'star' && !day.current.star ? 'write' : pl.resume.stage)
        setTraceFrom(pl.resume.round)
        if (pl.resume.stage === 'play') {
          const from = Math.min(pl.resume.round, qs.length - 1)
          setQuizAt({ from, answers: (pl.resume.answers ?? []).slice(0, from), replay: true })
          setQuizDone(from)
          setEarned((pl.resume.answers ?? []).slice(0, from).map(earnedBy))
          // 翻翻牌：已經答過題目就不用再配一次
          setFlipped(from > 0)
        }
      }
      setPlan(pl)
    })
    return () => {
      live.current = false
      stopSpeech()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** 這一段做完了、正在等「下一步」（同一段不會等兩次） */
  const waiting = useRef<Stage | null>(null)
  /**
   * 這一段做完：先記下來（中途離開，同一天回來從下一段接著上），畫面停在做完的樣子，
   * 等孩子點「下一步」的大箭頭才換到下一段（T-118，家長：每一段都要自己點下一步，不自己換頁）
   */
  const next = async (s: Step, extra?: Partial<EnglishProgress>) => {
    if (waiting.current === s) return
    waiting.current = s
    if (plan) void markStage(plan, s, 0, undefined, today(), extra)
    const ok = await nextStep()
    waiting.current = null
    if (ok && live.current) setStage(s)
  }
  const pending = useNextPending()

  /** 玩一玩 3 題做完：留著結果（上完時算隔天重不重上），出「下一步」到做出來 */
  const playDone = (rs: QuizResult[]) => {
    playRs.current = rs
    void next('make', { rs })
  }

  /** 做出來做完：字母迷宮照撿得乾不乾淨調下一次的大小（跨天留著），出「下一步」到挑戰題（今天沒有挑戰題就到寫寫看） */
  const makeDone = (r: MakeResult) => {
    if (!plan) return
    const mz = day.current?.make === 'maze' ? nextLevel(plan.mz ?? 0, r.clean, r.led) : (plan.mz ?? 0)
    setPlan({ ...plan, mz })
    void next(day.current?.star ? 'star' : 'write', { mz })
  }

  /**
   * 寫寫看描完＝上完：記上完（錯得多不多只看玩一玩的字母題，plan.ts 的 lessonGood），
   * 這一堂練到的字母剛變成熟練的：字母牆亮起來（小驚喜）；再開泡泡派對（T-147：派對的時候離開，同一天回來直接回到晚安道別）。
   */
  const finish = async () => {
    if (!plan) return
    await markDone(plan, lessonGood(playRs.current))
    let k: string | null = null
    const t = day.current
    if (t) {
      try {
        const after = await loadLetterCtx()
        k = newlyKnown([t.letter.L, ...(plan.reviews ?? [])], t.before, after.states)
      } catch {
        k = null
      }
    }
    if (!live.current) return
    setKnown(k)
    setStage(k ? 'know' : 'party')
  }
  /** 泡泡派對完：You did it! 一開口就出下課畫面（T-143） */
  const partyDone = () => {
    if (!live.current) return
    setStage('end')
    sfx.done()
    void say('le.en.done')
    toBye()
  }
  /** 字母遊戲時間玩完：一樣 You did it!、下課畫面（晚安道別、不定時的貼紙） */
  const playOver = () => {
    if (!live.current) return
    sfx.done()
    void say('le.en.done')
    toBye()
  }

  /** 玩一玩又答完一題：聽完才答、一次就對的小點亮一顆、豆豆歡呼一下，記下來（中途離開，回來從下一題接著問） */
  const progress = (n: number, rs: QuizResult[]) => {
    setQuizDone(n)
    setEarned(rs.map(earnedBy))
    if (earnedBy(rs[rs.length - 1])) setCheer((c) => c + 1)
    if (plan && n < (day.current?.qs.length ?? 0)) void markStage(plan, 'play', n, rs)
  }

  useEffect(() => {
    if (!cheer) return
    const t = setTimeout(() => live.current && setCheer(0), 1400)
    return () => clearTimeout(t)
  }, [cheer])

  const t = day.current
  const letter = t?.letter ?? (plan ? letterOf(todayL(plan)) : null)
  const look = t?.look ?? 'bubbles'
  const qs = t?.qs ?? []
  /** 小驚喜、派對算在最後一顆石頭後面（石頭全亮） */
  /** 今天看得到的石頭：朋友圖鑑（T-203）沒有星星挑戰題，那一顆不畫（舊首頁照舊七顆） */
  const shown = friend ? STEPS.filter((s) => s !== 'star') : STEPS
  const at = stage === 'know' || stage === 'party' ? shown.length : (shown as readonly string[]).indexOf(stage)
  /** 小石頭上今天的玩法（設計稿 2-4：玩一玩、做出來那兩顆畫今天的玩法；挑戰題一顆星） */
  const stoneOf = (s: Step): StoneKind | null =>
    s === 'play' ? (look === 'flip' ? 'flip' : look === 'feed' ? 'feed' : look === 'cards' ? 'cards' : 'bubbles') : s === 'make' ? (t?.make === 'frame' ? 'frame' : 'maze') : s === 'star' ? 'star' : null
  const hintQ = stage === 'star' ? (t?.star ?? undefined) : qs[Math.min(quizDone, qs.length - 1)]
  /** 玩一玩前面用玩具在空中畫的那一段（T-194） */
  const toyNow = stage === 'play' && !!toy?.active && !toy.done && !toyDone
  const toyChoice: ToyChoice = toy?.choice ?? 'dino'
  const asked = stage === 'meet' && asking && !!toy
  /** 用玩具畫完：照舊停住等「下一步」，點了才開始玩一玩 */
  const toyDrawn = () =>
    void nextStep().then((ok) => {
      if (ok && live.current) setToyDone(true)
    })

  return (
    <div
      className={`screen en-lesson${world ? ' has-world' : ''}`}
      data-phase={stage}
      data-look={look}
      data-make={t?.make}
      data-letter={letter?.L}
      data-world={world?.id}
      data-abc={stage === 'abc' ? (pv?.part ?? 'trace') : undefined}
      data-toy={asked ? 'ask' : toyNow ? 'draw' : undefined}
    >
      {world && (
        // 今天的世界（T-127）：故事插畫的場景，淡淡的鋪在後面（紙感螢幕，不搶字母）
        <svg className="en-world" viewBox={`0 0 ${PAGE_W} ${PAGE_H}`} preserveAspectRatio="xMidYMax slice" aria-hidden="true">
          <Scene id={world.scene} />
        </svg>
      )}
      <div className="en-back">
        <BackButton label="回首頁">
          <HomeIcon />
        </BackButton>
      </div>
      {/* 進度：七顆小石頭（認字母、描字、單字、玩一玩、做出來、挑戰題、寫寫看），走過的變成今天的字母；
          玩一玩、做出來、挑戰題還沒到的時候畫今天的玩法（設計稿 2-4）；玩一玩那一顆拉長，一題一顆小點（T-104）。
          字母遊戲時間：三顆（描字、字母牆、配對遊戲；T-155 加描字），配對遊戲那一顆一回合一顆小點 */}
      <div className={`en-steps${stage === 'abc' ? '' : ' is-a3'}`} aria-hidden="true">
        {stage === 'abc' ? (
          <>
            <span className={!pv || pv.part === 'trace' ? 'is-now' : 'is-done'}>{pv && pv.part !== 'trace' && letter ? letter.l : ''}</span>
            <span className={!pv || pv.part === 'trace' ? '' : pv.part === 'wall' ? 'is-now' : 'is-done'}>
              {pv && pv.part !== 'trace' && pv.part !== 'wall' && letter ? letter.l : ''}
            </span>
            {pv?.game &&
              (pv.part === 'pair' || pv.part === 'flip' || pv.part === 'onset' ? (
                <span className="is-now is-quiz" data-done={pv.done} data-total={pv.total}>
                  {Array.from({ length: pv.total }, (_, j) => (
                    <i key={j} className={j < pv.done ? 'on' : undefined} />
                  ))}
                </span>
              ) : (
                <span className={pv.part === 'end' ? 'is-done' : ''}>{pv.part === 'end' && letter ? letter.l : ''}</span>
              ))}
          </>
        ) : (
          shown.map((s, i) => {
            if (s === 'play' && stage === 'play')
              return (
                <span key={s} className="is-now is-quiz" data-done={quizDone} data-total={qs.length} data-stone={stoneOf(s)}>
                  {qs.map((_, j) => (
                    // 答完一題就填滿、跳一下（T-124）；聽完才答、一次就對的多一顆小星星（T-109）
                    <i key={j} className={j < quizDone ? (earned[j] ? 'on is-star' : 'on') : undefined} />
                  ))}
                </span>
              )
            const done = i < at || stage === 'end'
            const icon = stoneOf(s)
            return (
              <span key={s} className={`${done ? 'is-done' : i === at ? 'is-now' : ''}${icon ? ' has-icon' : ''}`} data-step={s} data-stone={icon ?? undefined}>
                {done && letter ? letter.l : icon ? <StoneIcon kind={icon} /> : ''}
              </span>
            )
          })
        )}
      </div>
      {letter && (
        <p className="coplay-hint en-coplay" aria-hidden="true">
          <span className="coplay-tag">陪玩</span>
          {pending
            ? NEXT_HINT
            : asked
              ? askTip(toy!.kind)
              : toyNow
                ? drawTip(letter.L, toyChoice)
                : stage === 'words'
                  ? wordTip(letter, wordAt, friend ? (friend.word ?? letter.words[0].w) : undefined)
                  : hintOf(stage, letter, hintQ, look, pv, { flipped, make: t?.make })}
        </p>
      )}
      {/* 下課時給大人一句「今天在家可以做的事」（T-149 C1）：下課畫面蓋在課上面，所以放到 body 最上層。中文小字、不念、不收點擊 */}
      {bye &&
        letter &&
        createPortal(
          <p className="coplay-hint en-bye-tip" aria-hidden="true">
            <span className="coplay-tag">今天在家</span>
            {byeTip(letter)}
          </p>,
          document.body,
        )}
      {/* 下課畫面出來就收起來（T-141） */}
      <div className={`en-host${bye ? ' is-away' : ''}`} aria-hidden="true">
        <Dino who="dodo" mood={stage === 'end' || cheer ? 'cheer' : 'happy'} size="100%" />
      </div>
      <div className="en-stage">
        {/* 一段淡出、下一段再淡入（紙感螢幕上兩段疊在一起看起來很亂，不交叉淡化）；翻翻牌配完換成題目也淡一下 */}
        <AnimatePresence initial={false} mode="wait">
          {letter && (
            <motion.div
              key={asked ? 'toy-ask' : toyNow ? 'play-toy' : stage === 'play' && look === 'flip' && flipped ? 'play-ask' : stage}
              className="en-pane"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] } }}
              exit={{ opacity: 0, transition: { duration: 0.3 } }}
            >
              {asked && (
                <ToyAsk
                  subject="english"
                  host="dodo"
                  kind={toy!.kind}
                  demo={toy!.demo}
                  onDone={(c) => {
                    if (!live.current) return
                    setToy((x) => (x ? { ...x, choice: c } : x))
                    setAsking(false)
                  }}
                />
              )}
              {stage === 'meet' && !asked && <Meet letter={letter} review={plan!.review} repeat={plan!.repeat} preview={t?.preview} onDone={() => void next('trace')} />}
              {stage === 'trace' && <Trace letter={letter} from={traceFrom} retry={retry.current} onRound={(i) => i > 0 && void markStage(plan!, 'trace', i)} onDone={() => void next('words')} />}
              {stage === 'words' && <Words letter={letter} only={friend ? (friend.word ?? letter.words[0].w) : undefined} onLit={setWordAt} onDone={() => void next('play')} />}
              {toyNow && toy && <ToyDraw kind={toy.kind} letter={letter.L} choice={toyChoice} onDone={toyDrawn} />}
              {stage === 'play' && t && !toyNow && look === 'flip' && !flipped && <FlipMatch letters={t.cards} onDone={() => live.current && setFlipped(true)} />}
              {stage === 'play' && t && !toyNow && (look !== 'flip' || flipped) && (
                <Quiz qs={qs} look={look} from={quizAt.from} answers={quizAt.answers} replay={quizAt.replay} lastStop={false} onProgress={progress} onDone={playDone} />
              )}
              {stage === 'make' && t && plan && (t.make === 'frame' && t.frame ? <Frame target={letter.L} letters={t.frame} onDone={makeDone} /> : <LetterMaze target={letter.L} others={t.mazeOthers} level={plan.mz ?? 0} onDone={makeDone} />)}
              {stage === 'star' && t?.star && <StarPart q={t.star} onDone={() => void next('write')} />}
              {stage === 'write' && <WriteChoice letter={letter} retry={retry.current} onDone={() => void finish()} />}
              {stage === 'know' && known && <KnowNow letter={known} wall={knowWall(known, t?.school ?? [])} onDone={() => live.current && setStage('party')} />}
              {stage === 'party' && <BubbleParty letter={letter} onDone={partyDone} />}
              {stage === 'abc' && plan && <Play plan={plan} onView={setPv} onDone={playOver} />}
              {stage === 'end' && (
                <div className="en-end">
                  <span className="en-letter is-big is-lit">{letter.L}</span>
                  <span className="en-letter is-little is-lit">{letter.l}</span>
                  <div className="en-end-spark">
                    <Sparkles count={18} />
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
