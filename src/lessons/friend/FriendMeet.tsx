import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { EnglishLesson } from '../english'
import { MathLesson } from '../math'
import { ArtSticker } from '../../ui/StickerArt'
import { PalSticker } from '../../ui/PalSticker'
import { friendByKey } from '../../lib/achievements'
import { STAY_MS } from '../../lib/pals'
import { together } from '../../lib/pals-store'
import { Sparkles } from '../../ui/Sparkles'
import { BackButton, HoldBack } from '../../ui/Back'
import { HomeIcon } from '../../games/Shell'
import { Emoji } from '../../art/Emoji'
import { go, useBack } from '../../lib/nav'
import { say, sfx } from '../../lib/audio'
import { today } from '../../lib/db'
import { finishRun, lessonRuns, startRun } from '../../lib/lesson-log'
import { holdBedtime } from '../../lib/session'
import { markOpenAnnounced } from '../../lib/play-gate'
import { loadStamps, stampOf, type FriendToday, type Stamp } from '../../lib/friend-dex'
import { useTaps } from '../../ui/tap'
import { StepInside, useEntryRoute, useLive } from '../../games/logic/kit'
import { ensureToday, hatch, moveTo, stampLetter, stampNumber } from './today'
import '../../games/coplay.css'
import './friend.css'

/**
 * 認識今天的新朋友（T-203，T-202 規劃方案 A 的「每天一輪」）：
 * 英文段（今天的字母：認字母 → 描大寫、小寫 → 代表字 1 個＝朋友本身 → 玩一玩 2 題 → 做出來 → 寫寫看）
 * → 數字段（數數 → 做出來 → 小主題 → 描數字 2 次）→ 朋友卡蓋上字母和數字的印章 → 要不要和大人一起讀。
 * 英文、數字兩段就是原本的英文課、數學課（friend 模式），
 * 熟練判斷、做出來、描字都不改；每段照舊記 lesson-log（家長區的準備度、遊戲角的門檻都看它）。
 * 中途離開：朋友已經在圖鑑裡；做完的那一段的印章已經蓋了，同一天回來從還沒做的那一段接著上（課自己也會接著上）。
 * 它是寶寶（T-206）：英文段說「Help baby find C!」、他描完寶寶歪歪地跟著描一次，數字段說「Help baby count!」；
 * 兩段各算一次陪伴（答對答錯、做到一半都一樣）。題目、描字、熟練判斷都不變。
 * 整個認識的過程擋著睡覺畫面（跟一堂課一樣，準則 TIME-2）。
 */
export function FriendMeet() {
  const [t, setT] = useState<FriendToday | null>(null)
  const [stamps, setStamps] = useState<Stamp | null>(null)
  const run = useRef<Promise<number> | null>(null)
  const live = useRef(true)
  /** 進來時的路由（換段的 0.3 秒裡按返回，下一段不掛上來，T-208） */
  const entry = useEntryRoute()
  const busy = useRef(false)

  useEffect(() => holdBedtime(), [])

  useEffect(() => {
    live.current = true
    void (async () => {
      let x = await ensureToday()
      // 沒孵就直接進來（例如更新後回到這一頁）：在這裡孵
      if (!x.id) x = await hatch(x)
      // 今天英文、數學已經上完的（更新前上過、或認識到一半）：那一段算做完，印章照蓋
      const runs = await lessonRuns().catch(() => [])
      const d = today()
      const did = (s: 'english' | 'math') => runs.some((r) => r.subject === s && r.date === d && r.done)
      if (x.seg === 'en' && did('english')) {
        await stampLetter(x)
        x = await moveTo(x, 'math')
      }
      if (x.seg === 'math' && did('math')) {
        await stampNumber(x)
        x = await moveTo(x, 'stamp')
      }
      if (!live.current) return
      setT(x)
    })()
    return () => {
      live.current = false
    }
  }, [])

  // 每一段開始：記開始（上完時記上完）
  useEffect(() => {
    if (t?.seg === 'en') run.current = startRun('english').catch(() => 0)
    else if (t?.seg === 'math') run.current = startRun('math').catch(() => 0)
    else run.current = null
  }, [t?.seg])

  // 陪伴（T-206）：這一段待滿一會兒就算一次（答對答錯、上完沒有都一樣；同一段一天只算一次）。
  // 待滿的當下就記，不等離開（T-207）：上到一半直接關 App，來不及跑離開的程式
  useEffect(() => {
    const id = t?.id
    const seg = t?.seg
    if (!id || (seg !== 'en' && seg !== 'math')) return
    const timer = window.setTimeout(() => together(id, seg), STAY_MS)
    return () => clearTimeout(timer)
  }, [t?.id, t?.seg])

  const closeRun = async () => {
    const start = await run.current
    if (start) await finishRun(start).catch(() => {})
    run.current = null
  }

  const enDone = async () => {
    if (!t || busy.current) return
    busy.current = true
    await closeRun()
    await stampLetter(t)
    // 讓英文課的 You did it! 念完再換段（換段時課會 stopSpeech）
    await new Promise((r) => setTimeout(r, 1200))
    const x = await moveTo(t, 'math')
    busy.current = false
    if (live.current) setT(x)
  }

  const mathDone = async () => {
    if (!t || busy.current) return
    busy.current = true
    await closeRun()
    await stampNumber(t)
    const x = await moveTo(t, 'stamp')
    busy.current = false
    if (live.current) setT(x)
  }

  useEffect(() => {
    if (t?.seg !== 'stamp' && t?.seg !== 'done') return
    void loadStamps().then((all) => live.current && t.id && setStamps(stampOf(all, t.id)))
  }, [t?.seg, t?.id])

  return (
    <div className="screen fm" data-seg={t?.seg ?? 'load'} data-friend={t?.art}>
      <AnimatePresence initial={false} mode="wait">
        {t && (
          <motion.div
            key={t.seg === 'done' ? 'stamp' : t.seg}
            className="fm-pane"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.45 } }}
            exit={{ opacity: 0, transition: { duration: 0.3 } }}
          >
            <StepInside at={entry}>
              {/* 返回鍵在每一段自己裡面：按住的時候剛好換段，放開照樣算（T-211） */}
              <HoldBack.Provider value={true}>
                {t.seg === 'en' && <EnglishLesson friend={{ word: t.word, letter: t.L }} onDone={() => void enDone()} />}
                {t.seg === 'math' && <MathLesson friend={{}} onDone={() => void mathDone()} />}
                {(t.seg === 'stamp' || t.seg === 'done') && stamps && <StampPart t={t} stamp={stamps} onShown={() => void moveTo(t, 'done').then((x) => live.current && setT(x))} />}
              </HoldBack.Provider>
            </StepInside>
          </motion.div>
        )}
      </AnimatePresence>
      {/* 今天的朋友在旁邊陪著（認識的兩段都看得到它；點了念它的名字） */}
      {t && (t.seg === 'en' || t.seg === 'math') && <Buddy t={t} />}
    </div>
  )
}

/** 今天的朋友現在的樣子（剛孵出來是寶寶） */
function Baby({ t }: { t: FriendToday }) {
  const s = t.id ? friendByKey(t.id) : null
  return s ? <PalSticker k={s.key} def={s.def} /> : <ArtSticker art={t.art} seed={t.seed} fx={t.fx === 1} />
}

/** 兩段上課時角落的朋友：點了跳一下、念名字（純玩，不打斷課；課在念的時候只跳不念） */
function Buddy({ t }: { t: FriendToday }) {
  const [hop, setHop] = useState(0)
  const [peek, setPeek] = useState(false)
  const tap = useTaps()
  // 偶爾的小事件（T-206 第五節 #8）：很少出現，寶寶蹲下去、再探頭看一眼。不出聲、不打斷
  useEffect(() => {
    if (Math.random() >= 0.2) return
    const id = window.setTimeout(() => setPeek(true), 25_000 + Math.random() * 40_000)
    return () => clearTimeout(id)
  }, [])
  return (
    <button type="button" className={`fm-buddy is-${t.seg}`} aria-label="今天的朋友" data-buddy="" {...tap('buddy', () => setHop((h) => h + 1))}>
      <motion.span key={hop} className="fm-buddy-art" animate={hop ? { rotate: [0, -10, 8, -4, 0], scale: [1, 1.12, 1] } : {}} transition={{ duration: 0.5 }}>
        <motion.span className="fm-buddy-art" animate={peek ? { y: ['0%', '92%', '92%', '40%', '40%', '0%'] } : {}} transition={{ duration: 3.4, times: [0, 0.18, 0.4, 0.55, 0.8, 1] }}>
          <Baby t={t} />
        </motion.span>
      </motion.span>
    </button>
  )
}

/**
 * 蓋印章（規劃「約 8:00」）：朋友跳進卡片，卡背蓋上今天的字母和數字（做到哪蓋到哪：只畫蓋了的，沒有空格）。
 * 蓋完問 Read with a grown-up?：書本（和大人一起讀今天的課文）和房子（回圖鑑）兩個都可以，不點也行。
 */
function StampPart({ t, stamp, onShown }: { t: FriendToday; stamp: Stamp; onShown: () => void }) {
  /** 印章一個一個蓋上去：0 還沒、1 字母、2 數字、3 都蓋完（問要不要讀） */
  const [at, setAt] = useState(0)
  const tap = useTaps()
  const live = useLive()
  const L = stamp.L.includes(t.L) ? t.L : stamp.L[stamp.L.length - 1]
  const n = stamp.n[stamp.n.length - 1]

  useEffect(() => {
    let on = true
    const here = () => on && live.current
    void (async () => {
      sfx.pop()
      await new Promise((r) => setTimeout(r, 700))
      if (!here()) return
      if (L) {
        setAt(1)
        sfx.chime(3)
        await say(`fd.stamp.L.${L}`).catch(() => {})
      }
      if (!here()) return
      if (n) {
        setAt(2)
        sfx.chime(4)
        await say(`fd.stamp.n.${n}`).catch(() => {})
      }
      if (!here()) return
      setAt(3)
      onShown()
      await new Promise((r) => setTimeout(r, 500))
      if (here()) void say('fd.read')
    })()
    return () => {
      on = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const home = () => {
    // 回圖鑑：今天的遊戲角打開了，回首頁不用再說 Play corner is open!（這裡已經說了 Into your friend book!）
    void markOpenAnnounced()
    go({ name: 'home' }, { back: true })
  }
  useBack(() => {
    home()
  })

  return (
    <div className="fm-stamp" data-at={at}>
      <div className="fm-back">
        <BackButton label="回圖鑑" onTap={home}>
          <HomeIcon />
        </BackButton>
      </div>
      <div className="fm-card">
        <div className="fm-card-friend">
          <Baby t={t} />
          <div className="fm-card-spark" aria-hidden="true">
            <Sparkles count={14} />
          </div>
        </div>
        <div className="fm-card-stamps" aria-label="學會的">
          <AnimatePresence>
            {at >= 1 && L && (
              <motion.span key="L" className="fm-mark is-letter" data-mark={L} initial={{ scale: 2.2, opacity: 0, rotate: -18 }} animate={{ scale: 1, opacity: 1, rotate: -6 }} transition={{ type: 'spring', stiffness: 260, damping: 16 }}>
                {L}
              </motion.span>
            )}
            {at >= 2 && n && (
              <motion.span key="n" className="fm-mark is-number" data-mark={n} initial={{ scale: 2.2, opacity: 0, rotate: 18 }} animate={{ scale: 1, opacity: 1, rotate: 5 }} transition={{ type: 'spring', stiffness: 260, damping: 16 }}>
                {n}
              </motion.span>
            )}
          </AnimatePresence>
        </div>
      </div>
      <AnimatePresence>
        {at >= 3 && (
          <motion.div className="fm-next" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
            <button
              type="button"
              className="fm-big is-read"
              data-next="read"
              aria-label="和大人一起讀"
              {...tap('read', () => {
                sfx.pop()
                go({ name: 'lesson', subject: 'chinese', via: t.id })
              })}
            >
              <Emoji name="open-book" />
            </button>
            <button type="button" className="fm-big is-home" data-next="home" aria-label="回圖鑑" {...tap('home', () => (sfx.pop(), home()))}>
              <HomeIcon />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <p className="coplay-hint fm-coplay" aria-hidden="true">
        <span className="coplay-tag">陪玩</span>
        {at < 3 ? '今天學會的蓋在朋友卡上：跟他一起說出字母和數字' : '大人在的話，點書本一起讀一篇課文（大人念，每次都是新的一篇）；不讀也可以，點房子回圖鑑'}
      </p>
    </div>
  )
}
