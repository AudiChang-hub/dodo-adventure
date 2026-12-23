import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Emoji } from '../../art/Emoji'
import { MazePickArt } from '../../games/maze/art'
import { PalSticker } from '../../ui/PalSticker'
import { Sparkles } from '../../ui/Sparkles'
import { ANSWER_TAP, useTaps } from '../../ui/tap'
import { useInstall } from '../../lib/install'
import { go, type Route } from '../../lib/nav'
import { isSpeaking, say, sfx, stopSpeech } from '../../lib/audio'
import { audioReady, onUnlock } from '../../lib/boot'
import { markOpenAnnounced, usePlayGate } from '../../lib/play-gate'
import { loadStamps, stampOf, type FriendToday, type Stamps } from '../../lib/friend-dex'
import { ensureToday, hatch } from '../../lessons/friend/today'
import { album, friendByKey } from '../../lib/achievements'
import { today } from '../../lib/db'
import { whoGrows, yesterdayPal } from '../../lib/pals'
import { allPals, currentBuddy, grewDay, savedBuddy, usePals } from '../../lib/pals-store'
import { useLive } from '../../games/logic/kit'
import { hasLine } from '../../content/registry'
import { ClassDoors } from './ClassDoors'
import { FriendEgg } from './FriendEgg'
import { FriendGrid } from './FriendGrid'
import { GrowUp } from './GrowUp'
import { sleepTap } from './sleep-tap'
import './friends.css'

/** 蛋敲幾下開（跟貼紙蛋一樣三下） */
const EGG_TAPS = 3
/**
 * 剛孵出來的朋友隔多久才收點擊：它出現在蛋的位置，剛好在手指下面。
 * 敲開的那一下、敲完還在連敲的都不算點朋友，他先看到新朋友，停下來再點才開始認識。
 */
const BORN_ARM_MS = 800

let greeted = false

/**
 * 恐龍朋友圖鑑首頁（T-203，T-202 規劃方案 A1；家長 2026-12-22 選定）：
 * - 一打開就是他全部的朋友（T-201 的貼紙格子，最新的在最前面），點一下永遠純玩（動一動、念名字、星星盒）；
 *   點了旁邊冒出「一起玩」的小拼圖，點它進朋友卡（印章、小遊戲）。今天的朋友認識完以後，格子才示範、亮下一張。
 * - 左上是今天的蛋：每天一顆、打開就在、不用先上課；敲三下孵出今天的朋友，點朋友開始認識（英文段 → 數字段 → 印章）。
 *   蛋不看表現、不累積、沒有空格和「還差幾個」（規劃第四節界線）。
 * - 遊戲角（遊戲、畫畫）兩扇小窗：認識完今天的新朋友才開（家長 2026-12-22 第 3 題甲，lib/play-gate.ts）；
 *   鎖住時點了說 Let's meet our new friend first!、今天的朋友亮一下，不晃、不打叉。
 * - 月亮：他說要睡了，點一下、停一下再點，去睡覺畫面，隨時能按房子回來（一天一次的晚安，第 4 題；時間到的晚安照舊由 lib/session 處理）。
 * - 朋友會長大（T-206）：睡一覺滿了的，隔天第一次打開先看它長大（GrowUp）再進首頁；月亮旁邊是今天的夥伴，點了進它的朋友卡（照顧在那裡）；
 *   昨天一起玩過的朋友會說一句昨天的事。
 * - 本子左邊三個入口：中文、英文、數字（T-210，ClassDoors.tsx），隨時能點、每次內容都不同，跟今天的朋友、遊戲角的門分開。
 * 這是唯一的首頁：舊的三扇課門首頁 2026-12-22 拿掉（家長決定一次上線，不做切回的開關）。
 */
export function FriendHome() {
  // 平板放著過了一夜再打開：換一天就整頁重來（新的蛋、昨天滿的長大）
  const [day, setDay] = useState(today)
  useEffect(() => {
    const vis = () => document.visibilityState === 'visible' && setDay(today())
    document.addEventListener('visibilitychange', vis)
    return () => document.removeEventListener('visibilitychange', vis)
  }, [])
  return <HomeOf key={day} day={day} />
}

const keysNew = () =>
  album()
    .sort((a, b) => b.ts - a.ts)
    .map((s) => s.key)

function HomeOf({ day }: { day: string }) {
  const [grow, setGrow] = useState(() => whoGrows(allPals(), keysNew(), day, grewDay(), savedBuddy()?.id))
  if (grow) return <GrowUp k={grow} onDone={() => setGrow(null)} />
  return <Home day={day} />
}

/** 昨天一起做過的事 → 台詞；沒有對應的就說一起玩過 */
function memoryLine(m: { k: string; x?: string }): string {
  const key = m.k === 'en' || m.k === 'math' ? 'pal.mem.learn' : m.k === 'play' || m.k === 'feed' ? `pal.mem.${m.k === 'feed' ? 'feed.' : ''}${m.x ?? 'play'}` : `pal.mem.${m.k}`
  return hasLine(key) ? key : 'pal.mem.play'
}

function Home({ day }: { day: string }) {
  const install = useInstall()
  const gate = usePlayGate()
  const [t, setT] = useState<FriendToday | null>(null)
  const [stamps, setStamps] = useState<Stamps>({})
  const [cracks, setCracks] = useState(0)
  /** 剛孵出來（跳出來、發亮） */
  const [born, setBorn] = useState(false)
  /** 剛孵出來、手還沒停：先不收點擊 */
  const [arming, setArming] = useState(false)
  const armAt = useRef(0)
  /** 點了鎖住的遊戲角：今天的朋友亮一下 */
  const [glow, setGlow] = useState(0)
  const [moon, setMoon] = useState(0)
  /** 招呼說完、今天的朋友也認識完了：格子示範一次（每次打開 App 一次） */
  const [demo, setDemo] = useState(false)
  /** 正在說昨天的事的朋友（坐在夥伴的位子上說） */
  const [recall, setRecall] = useState<string | null>(null)
  usePals()
  // 說昨天的事時他換了夥伴：馬上坐上新的
  const picked = savedBuddy()?.id
  useEffect(() => setRecall(null), [picked])
  const nap = useRef(sleepTap())
  const tap = useTaps()
  const still = useReducedMotion()
  // 離開首頁的那一刻就停（畫面還在淡出的時候，被打斷的招呼不能再往下說）
  const live = useLive()
  const opened = useRef(false)

  useEffect(() => {
    void ensureToday().then((x) => live.current && setT(x))
    void loadStamps().then((s) => live.current && setStamps(s))
    return () => {
      clearTimeout(armAt.current)
    }
  }, [])

  // 第一次打開：招呼一句（音效解鎖了才說）；今天的蛋還沒孵就說有新蛋
  const egg = !!t && !t.id
  /** 今天的朋友認識完了：格子才亮下一張、手指才過來（之前先看今天的蛋、今天的朋友） */
  const met = t?.seg === 'stamp' || t?.seg === 'done'
  useEffect(() => {
    if (greeted || !t) return
    const hello = () => {
      if (greeted) return
      greeted = true
      void (async () => {
        // 朋友記得昨天（第五節 #6）：昨天一起做過事的那一位先說一句，再說今天的
        const m = yesterdayPal(allPals(), keysNew(), day, savedBuddy()?.id)
        if (m) {
          setRecall(m.id)
          await say(memoryLine(m))
          if (!live.current) return
          setRecall(null)
        }
        await say(...(egg ? ['fd.egg.hi', 'pal.egg.who'] : ['fd.home.hello']))
        if (live.current && met) setDemo(true)
      })()
    }
    if (audioReady()) hello()
    else return onUnlock(hello)
  }, [t, egg, met, day])

  // 遊戲角剛打開（認識完今天的新朋友、回到首頁）：說一次 Play corner is open!（每天一次）
  useEffect(() => {
    if (!gate?.announce || opened.current) return
    opened.current = true
    void markOpenAnnounced()
    window.setTimeout(() => live.current && void say('home.corner.open'), 600)
  }, [gate?.announce])

  const shut = !!gate && !gate.open
  const hatched = !!t?.id

  /** 從這一下重新算 */
  const arm = () => {
    setArming(true)
    clearTimeout(armAt.current)
    armAt.current = window.setTimeout(() => setArming(false), BORN_ARM_MS)
  }

  const knock = async () => {
    if (!t || hatched || cracks >= EGG_TAPS) return
    const c = cracks + 1
    setCracks(c)
    if (c < EGG_TAPS) return void sfx.tap()
    sfx.pop()
    sfx.chime(4)
    const x = await hatch(t)
    // 沒有孵出來：別的分頁重置過，這一頁正在重新載入
    if (!live.current || !x.id) return
    setT(x)
    setBorn(true)
    arm()
    stopSpeech()
    await say('fd.hatch', `stk.art.${x.art}`, 'fd.meet.go')
  }

  const meet = () => {
    if (!t) return
    sfx.pop()
    if (met) return go({ name: 'friend-card', key: t.id! })
    go({ name: 'friend' })
  }

  const corner = (to: Route) => {
    if (!shut) {
      sfx.pop()
      return go(to)
    }
    sfx.tap()
    setGlow((g) => g + 1)
    if (!isSpeaking()) void say('fd.corner.first')
  }

  const sleep = () => {
    const hit = nap.current()
    if (hit === 'wait') return
    if (hit === 'go') {
      sfx.pop()
      return go({ name: 'bedtime' })
    }
    setMoon((m) => m + 1)
    sfx.tap()
    void say('fd.sleep.ask')
  }

  const st = t?.id ? stampOf(stamps, t.id) : null
  const palKey = recall ?? (t ? currentBuddy() : null)
  const pal = palKey ? friendByKey(palKey) : null
  const mine = t?.id ? friendByKey(t.id) : null

  return (
    <div className="screen home fh" data-egg={hatched ? t?.seg : 'egg'} data-corner={shut ? 'locked' : 'open'}>
      <aside className="fh-side">
        {/* 今天的蛋／今天的朋友 */}
        <div className="fh-today" data-glow={glow || undefined} onPointerDownCapture={() => arming && arm()}>
          {t && !hatched && (
            <motion.button
              key="egg"
              type="button"
              className="fh-egg"
              data-egg={cracks}
              aria-label="敲今天的蛋"
              // 剛出來搖一次（準則 MOTION-2：首頁平常靜止，不一直晃）
              animate={still || cracks ? {} : { rotate: [0, -5, 5, -3, 0] }}
              transition={{ duration: 1.2, delay: 0.8 }}
              style={{ transformOrigin: '50% 90%' }}
              {...tap('egg', () => void knock(), ANSWER_TAP)}
            >
              <motion.span key={cracks} className="fh-egg-art" animate={cracks && !still ? { rotate: [0, -8, 7, -4, 0] } : {}} transition={{ duration: 0.4 }}>
                <FriendEgg art={t.art} cracks={cracks} />
              </motion.span>
            </motion.button>
          )}
          {t && hatched && (
            <motion.button
              key={`friend-${glow}`}
              type="button"
              className="fh-new"
              data-new={t.seg}
              aria-label="今天的新朋友"
              style={{ pointerEvents: arming ? 'none' : 'auto' }}
              initial={born ? { scale: 0.3, opacity: 0, y: 30 } : false}
              animate={glow && !still ? { scale: [1, 1.1, 1], opacity: 1, y: 0 } : { scale: 1, opacity: 1, y: 0 }}
              transition={born ? { type: 'spring', stiffness: 220, damping: 14 } : { duration: 0.6 }}
              {...tap('new', meet)}
            >
              <span className="fh-new-art">
                {mine && <PalSticker k={mine.key} def={mine.def} />}
              </span>
              {born && (
                <span className="fh-new-spark" aria-hidden="true">
                  <Sparkles count={16} />
                </span>
              )}
              {st && (st.L.length > 0 || st.n.length > 0) && (
                <span className="fh-new-marks" aria-hidden="true">
                  {st.L.map((L) => (
                    <i key={L} className="is-letter">
                      {L}
                    </i>
                  ))}
                  {st.n.map((n) => (
                    <i key={n} className="is-number">
                      {n}
                    </i>
                  ))}
                </span>
              )}
              {(t.seg === 'en' || t.seg === 'math') && (
                // 還沒認識完：右下角一個「開始」的三角形（不是空格、不是倒數）
                <span className="fh-new-go" aria-hidden="true">
                  <svg viewBox="0 0 24 24">
                    <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
                  </svg>
                </span>
              )}
            </motion.button>
          )}
        </div>

        {/* 遊戲角：遊戲、畫畫（認識完今天的新朋友才開） */}
        <div className="fh-doors">
          <button type="button" className="fh-door" data-door="logic" data-shut={shut ? '1' : undefined} aria-label="遊戲" {...tap('logic', () => corner({ name: 'logic' }))}>
            <span className="fh-door-art is-maze">
              <MazePickArt />
            </span>
            <Curtains />
          </button>
          <button type="button" className="fh-door" data-door="draw" data-shut={shut ? '1' : undefined} aria-label="畫畫" {...tap('draw', () => corner({ name: 'draw' }))}>
            <span className="fh-door-art">
              <Emoji name="artist-palette" />
            </span>
            <Curtains />
          </button>
          {/* 今天的夥伴（T-206）：點了進它的朋友卡（餵、洗、哄睡在那裡） */}
          {pal && (
            <button
              type="button"
              className="fh-pal"
              data-pal={pal.key}
              data-talk={recall ? '1' : undefined}
              aria-label="今天的夥伴"
              {...tap('pal', () => {
                sfx.pop()
                go({ name: 'friend-card', key: pal.key })
              })}
            >
              <motion.span key={`${pal.key}${recall ? '-r' : ''}`} className="fh-pal-art" initial={still ? false : { scale: 0.5 }} animate={still ? {} : { scale: 1, rotate: recall ? [0, -7, 7, -5, 0] : 0 }} transition={{ duration: 0.6 }}>
                <PalSticker k={pal.key} def={pal.def} />
              </motion.span>
              <span className="fh-pal-bag" aria-hidden="true">
                <Emoji name="backpack" />
              </span>
            </button>
          )}
          <motion.button
            type="button"
            className="fh-door is-moon"
            data-door="moon"
            data-asked={moon ? '1' : undefined}
            aria-label="睡覺"
            key={`moon-${moon}`}
            animate={moon && !still ? { scale: [1, 1.12, 1] } : {}}
            transition={{ duration: 0.5 }}
            {...tap('moon', sleep, ANSWER_TAP)}
          >
            <span className="fh-door-art">
              <Emoji name="crescent-moon" />
            </span>
          </motion.button>
        </div>
      </aside>

      <ClassDoors tap={tap} />

      <main className="fh-book">
        <FriendGrid lead={met} demo={demo} events={met} />
      </main>

      <AnimatePresence>
        {(shut || !hatched || !install.standalone) && (
          <motion.p className="coplay-hint fh-coplay" aria-hidden="true" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <span className="coplay-tag">陪玩</span>
            {!hatched
              ? '蛋上面露出一點點：猜猜是誰（猜不猜都可以），敲三下孵出來'
              : t && (t.seg === 'en' || t.seg === 'math')
                ? '點今天的新朋友，跟它學今天的字母和數字（約 8 分鐘）；認識完遊戲角就開'
                : shut
                  ? '認識完今天的新朋友，遊戲、畫畫就開'
                  : '點朋友會念名字；小拼圖一起玩，小背包帶它一起去遊戲角'}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  )
}

/** 窗簾：鎖住時兩邊拉上、中間留一條縫（不用鎖頭、不變灰） */
function Curtains() {
  return (
    <span className="fh-curtains" aria-hidden="true">
      <span className="fh-curtain is-l" />
      <span className="fh-curtain is-r" />
    </span>
  )
}
