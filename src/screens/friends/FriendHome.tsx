import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Emoji } from '../../art/Emoji'
import { MazePickArt } from '../../games/maze/art'
import { ArtSticker } from '../../ui/StickerArt'
import { EggArt } from '../../ui/StickerPicker'
import { Sparkles } from '../../ui/Sparkles'
import { ANSWER_TAP, useTaps } from '../../ui/tap'
import { useInstall } from '../../lib/install'
import { go, type Route } from '../../lib/nav'
import { isSpeaking, say, sfx, stopSpeech } from '../../lib/audio'
import { audioReady, onUnlock } from '../../lib/boot'
import { markOpenAnnounced, usePlayGate } from '../../lib/play-gate'
import { loadStamps, stampOf, type FriendToday, type Stamps } from '../../lib/friend-dex'
import { ensureToday, hatch } from '../../lessons/friend/today'
import { FriendGrid } from './FriendGrid'
import './friends.css'

/** 蛋敲幾下開（跟貼紙蛋一樣三下） */
const EGG_TAPS = 3
/** 點了月亮，多久內再點一次才去睡覺（不小心點到不會直接睡） */
const MOON_CONFIRM_MS = 8000

let greeted = false

/**
 * 恐龍朋友圖鑑首頁（T-203，T-202 規劃方案 A1；家長 2026-12-22 選定）：
 * - 一打開就是他全部的朋友（貼紙升級成朋友，最新的在最前面），點一下跟貼紙一樣會動、念名字（第一下永遠純玩）；
 *   點了旁邊冒出「一起玩」的小拼圖，點它進朋友卡（印章、小遊戲）。
 * - 左上是今天的蛋：每天一顆、打開就在、不用先上課；敲三下孵出今天的朋友，點朋友開始認識（英文段 → 數字段 → 印章）。
 *   蛋不看表現、不累積、沒有空格和「還差幾個」（規劃第四節界線）。
 * - 遊戲角（遊戲、畫畫）兩扇小窗：認識完今天的新朋友才開（家長 2026-12-22 第 3 題甲，lib/play-gate.ts 的 gateNeeds）；
 *   鎖住時點了說 Let's meet our new friend first!、今天的朋友亮一下，不晃、不打叉。
 * - 月亮：他說要睡了，點兩下去睡覺畫面（一天一次的晚安，第 4 題；時間到的晚安照舊由 lib/session 處理）。
 * 舊首頁（三扇課門，screens/Home.tsx）留著，家長區「首頁樣式」可以切回去。
 */
export function FriendHome() {
  const install = useInstall()
  const gate = usePlayGate()
  const [t, setT] = useState<FriendToday | null>(null)
  const [stamps, setStamps] = useState<Stamps>({})
  const [cracks, setCracks] = useState(0)
  /** 剛孵出來（跳出來、發亮） */
  const [born, setBorn] = useState(false)
  /** 點了鎖住的遊戲角：今天的朋友亮一下 */
  const [glow, setGlow] = useState(0)
  const [moon, setMoon] = useState(0)
  const moonAt = useRef(0)
  const tap = useTaps()
  const still = useReducedMotion()
  const live = useRef(true)
  const opened = useRef(false)

  useEffect(() => {
    live.current = true
    void ensureToday().then((x) => live.current && setT(x))
    void loadStamps().then((s) => live.current && setStamps(s))
    return () => {
      live.current = false
    }
  }, [])

  // 第一次打開：招呼一句（音效解鎖了才說）；今天的蛋還沒孵就說有新蛋
  const egg = !!t && !t.id
  useEffect(() => {
    if (greeted || !t) return
    const hello = () => {
      if (greeted) return
      greeted = true
      void say(egg ? 'fd.egg.hi' : 'fd.home.hello')
    }
    if (audioReady()) hello()
    else return onUnlock(hello)
  }, [t, egg])

  // 遊戲角剛打開（認識完今天的新朋友、回到首頁）：說一次 Play corner is open!（每天一次）
  useEffect(() => {
    if (!gate?.announce || opened.current) return
    opened.current = true
    void markOpenAnnounced()
    window.setTimeout(() => live.current && void say('home.corner.open'), 600)
  }, [gate?.announce])

  const shut = !!gate && !gate.open
  const hatched = !!t?.id

  const knock = async () => {
    if (!t || hatched || cracks >= EGG_TAPS) return
    const c = cracks + 1
    setCracks(c)
    if (c < EGG_TAPS) return void sfx.tap()
    sfx.pop()
    sfx.chime(4)
    const x = await hatch(t)
    if (!live.current) return
    setT(x)
    setBorn(true)
    stopSpeech()
    await say('fd.hatch', `stk.art.${x.art}`, 'fd.meet.go')
  }

  const meet = () => {
    if (!t) return
    sfx.pop()
    if (t.seg === 'stamp' || t.seg === 'done') return go({ name: 'friend-card', key: t.id! })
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
    const now = performance.now()
    if (moon && now - moonAt.current < MOON_CONFIRM_MS) {
      sfx.pop()
      return go({ name: 'bedtime' })
    }
    moonAt.current = now
    setMoon((m) => m + 1)
    sfx.tap()
    void say('fd.sleep.ask')
  }

  const st = t?.id ? stampOf(stamps, t.id) : null

  return (
    <div className="screen home fh" data-egg={hatched ? t?.seg : 'egg'} data-corner={shut ? 'locked' : 'open'}>
      <aside className="fh-side">
        {/* 今天的蛋／今天的朋友 */}
        <div className="fh-today" data-glow={glow || undefined}>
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
                <EggArt cracks={cracks} />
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
              initial={born ? { scale: 0.3, opacity: 0, y: 30 } : false}
              animate={glow && !still ? { scale: [1, 1.1, 1], opacity: 1, y: 0 } : { scale: 1, opacity: 1, y: 0 }}
              transition={born ? { type: 'spring', stiffness: 220, damping: 14 } : { duration: 0.6 }}
              {...tap('new', meet)}
            >
              <span className="fh-new-art">
                <ArtSticker art={t.art} seed={t.seed} fx={t.fx === 1} />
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

      <main className="fh-book">
        <FriendGrid />
      </main>

      <AnimatePresence>
        {(shut || !hatched || !install.standalone) && (
          <motion.p className="coplay-hint fh-coplay" aria-hidden="true" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <span className="coplay-tag">陪玩</span>
            {!hatched
              ? '今天的蛋在左上角：請他敲三下，孵出今天的新朋友'
              : t && (t.seg === 'en' || t.seg === 'math')
                ? '點今天的新朋友，跟它學今天的字母和數字（約 8 分鐘）；認識完遊戲角就開'
                : shut
                  ? '認識完今天的新朋友，遊戲、畫畫就開'
                  : '點朋友會念名字；點旁邊的小拼圖，可以跟它一起玩'}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  )
}

/** 窗簾：鎖住時兩邊拉上、中間留一條縫（跟舊首頁的遊戲角一樣，不用鎖頭、不變灰） */
function Curtains() {
  return (
    <span className="fh-curtains" aria-hidden="true">
      <span className="fh-curtain is-l" />
      <span className="fh-curtain is-r" />
    </span>
  )
}
