import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Dino } from '../art/Dino'
import { Hand } from '../games/Demo'
import { ArtSticker } from './StickerArt'
import { AlbumPage, PER_PAGE } from './Album'
import { album, eggPick, nextPick, placeSticker, type OwnedSticker } from '../lib/achievements'
import type { Stk } from '../lib/sticker-pick'
import { isSpeaking, say, sfx, hushSpeech, stopSpeech } from '../lib/audio'
import { wait } from '../games/lines'
import { PACE } from '../games/pace'
import { FADE, overlay } from './motion'
import { ANSWER_TAP, useTaps } from './tap'
import './sticker-ui.css'

/**
 * 挑貼紙（2026-10-28 家長：「跳出很多的樣式讓他選，然後歸戶到貼紙本上」）。
 * T-184（T-181 設計稿 5-3 S2，家長 2026-12-15 同意）改成敲恐龍蛋：
 * - 豆豆先說他這堂做了什麼（did：You traced B, buddy!，lessons/did-line.ts），再請他敲蛋（Tap the egg!）。
 * - 蛋一出來就點得動：點一下裂一條、兩下裂開、三下蛋殼掀開，跳出 3 張（至少 2 張是恐龍、車子、動物，lib/sticker-pick.ts 的 eggOptions）。
 *   以前的「翻開蓋著的那一張、攤開 6 張、再看別的」拿掉了：驚喜在蛋裡，不換一批。
 * - 收下以後貼紙本那一頁滑上來、啪地貼上，接著**直接**到下課畫面（晚安道別；今天最後一堂是去遊戲角，LessonBye），不用再點箭頭。
 * - 「等一下再選」照舊。下面是 T-184 以前的說明，挑、收下、示範的手、很久沒選的部分照舊。
 * 1. 蓋著的那一張翻開（集滿的卡片上就是它）→ 2. 攤開 6 張隨機的貼紙 → 3. 點一下聽名字、再點一下（或按打勾）收下
 * → 4. 貼紙飛到中間，貼紙本的那一頁滑上來，貼紙「啪」地貼上去。還有沒挑的就再來一次。
 * - 「再看別的」：換一批隨機的 6 張。
 * - 「等一下再選」：留著這一張，貼紙本、今日回顧都可以再挑；不會卡住流程。
 * - 很久沒選：20 秒、40 秒豆豆溫和地鼓勵，**不會替他選**，也**不會自己收起來**（T-118，家長：不要自己離開；以前 90 秒沒碰就收起來回首頁）。
 * - 示範的手（AI 小男生測試 #5：說明是英文句子，孩子只能猜）：攤開後手在一張貼紙上「點一下、再點一下」（只是示範，不會選）；
 *   點了一張：豆豆說名字和「Tap it again!」的同時，手馬上在那一張上再點一下給他看（T-90，家長選 1A：聽不懂英文也看得懂）；
 *   4 秒沒再點，手再示範一次；很久沒選時鼓勵的同時也再示範一次。
 * - 收進貼紙本以後（T-90，家長選 2A）：本子停在那一頁，新的那張貼上去；右下角出現「下一步」的大箭頭（ui/NextStep，T-118），
 *   孩子點了才到下課的晚安道別（LessonBye）。不會自己走（以前 20 秒沒碰就自己回首頁，孩子回頭時課已經不見了）。
 * - 貼紙和右邊的按鈕跟首頁的門一樣（ui/tap.ts）：手指按下、放開就算，不等瀏覽器產生 click。
 *   三歲常常按住半秒多才放開，觸控按超過約 0.5 秒瀏覽器當成長按、不產生 click，以前就是「第一下沒反應、要連點」（T-84）。
 *   發牌時一張一出現就可以點，不用等「Pick a sticker you like」念完（挑貼紙不是教學示範，沒有要等的答案）。
 *   連點：同一下的放開和 click 只算一次；同一張 0.7 秒內再點一下當成同一下（不會一下就收下），點別張只是換選哪一張，一次只會選一張。
 */
const IDLE_1_MS = 20_000
const IDLE_2_MS = 40_000
/** 點了一張以後多久沒再點，手示範「再點一下」 */
const AGAIN_HAND_MS = 4000
/** 一張張攤開的間隔 */
const DEAL_S = 0.07
/** 點了一張以後，手多久出現在那一張上示範「再點一下」（跟豆豆說話同時） */
const FIRST_AGAIN_HAND_MS = 450

/** egg：敲蛋；choose：蛋裡的 3 張；place：收進貼紙本；done：最後一張貼好了，接著去下課畫面 */
type Phase = 'egg' | 'choose' | 'place' | 'done'
/** 敲幾下蛋殼掀開 */
const EGG_TAPS = 3
/** 蛋出來多久，手來示範敲一下；之後沒敲每隔多久再示範 */
const EGG_HAND_MS = 1200
const EGG_HAND_AGAIN_MS = 8000
/** 最後一張貼好、說完，再停多久才去下課畫面（讓他看一眼貼上去的那一張） */
const LAND_HOLD_MS = 900

const keyOf = (s: Stk) => `${s.art}:${s.seed}`
/** 每個位置固定一點點歪，像攤在桌上 */
const TILT = [-4, 3, -2, 4, -3, 2]

export function StickerPicker({ did, onDone }: { did?: string; onDone: () => void }) {
  const [pick, setPick] = useState(nextPick)
  const [phase, setPhase] = useState<Phase>('egg')
  /** 敲了幾下（0～EGG_TAPS） */
  const [cracks, setCracks] = useState(0)
  /** 示範的手在蛋上點了幾下（null：沒有手） */
  const [eggHand, setEggHand] = useState<number | null>(null)
  const still = useReducedMotion()
  const [batch, setBatch] = useState<Stk[]>([])
  const [deal, setDeal] = useState(0)
  const [sel, setSel] = useState<number | null>(null)
  const [placed, setPlaced] = useState<{ stk: Stk; page: OwnedSticker[]; key: string } | null>(null)
  const [nudge, setNudge] = useState(0)
  /** 示範的手：在第幾張、點了幾下（點一下、再點一下） */
  const [hand, setHand] = useState<{ i: number; tap: number } | null>(null)
  const handRun = useRef(0)
  const tap = useTaps()
  const seenArts = useRef(new Set<string>())
  const toldAgain = useRef(false)
  const first = useRef(true)
  const live = useRef(true)
  const lastTouch = useRef(performance.now())
  const done = useRef(false)
  /** 這顆蛋出來的時間：剛出來 0.5 秒內的點不算（上一個畫面連點的手指，PACE.BARGE_ARM） */
  const eggAt = useRef(performance.now())
  const finish = () => {
    if (done.current) return
    done.current = true
    onDone()
  }

  // 掛上時設回 true：開發模式（StrictMode）會先卸載再掛一次，只在卸載時改成 false 的話，翻牌之後就永遠停住
  useEffect(() => {
    live.current = true
    return () => {
      live.current = false
      stopSpeech()
    }
  }, [])

  // 沒有待選的貼紙（例如從別的地方挑完了）：直接收起來
  useEffect(() => {
    if (!pick) finish()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pick])

  /** 手在第 i 張上點 taps 下（不會真的選）；孩子一碰畫面就收起來 */
  const showHand = async (i: number, taps: number, delay: number) => {
    const my = ++handRun.current
    const same = () => live.current && handRun.current === my
    await wait(delay)
    if (!same()) return
    setHand({ i, tap: 0 })
    for (let k = 1; k <= taps; k++) {
      await wait(k === 1 ? 650 : 750)
      if (!same()) return
      setHand({ i, tap: k })
      sfx.tap()
    }
    await wait(900)
    if (same()) setHand(null)
  }
  const hideHand = () => {
    handRun.current++
    setHand(null)
  }

  const newBatch = (feature?: Stk) => {
    const b = eggPick(feature)
    b.forEach((s) => seenArts.current.add(s.art))
    setBatch(b)
    setDeal((d) => d + 1)
    setSel(null)
  }

  // 1. 蛋出來：第一顆先說他這堂做了什麼，再請他敲蛋；之後的蛋說 One more sticker for you!。手來示範敲一下
  useEffect(() => {
    if (phase !== 'egg' || !pick) return
    let alive = true
    eggAt.current = performance.now()
    setCracks(0)
    sfx.pop()
    if (first.current) void say(did ?? 'stk.did.any', 'stk.egg.tap')
    else void say('stk.pick.another', 'stk.egg.tap')
    first.current = false
    let my = 0
    const demo = async () => {
      const k = ++my
      setEggHand(0)
      await wait(650)
      if (!alive || k !== my) return
      setEggHand(1)
      sfx.tap()
      await wait(900)
      if (alive && k === my) setEggHand(null)
    }
    const t = window.setTimeout(() => void demo(), EGG_HAND_MS)
    const again = window.setInterval(() => {
      if (performance.now() - lastTouch.current > EGG_HAND_AGAIN_MS) void demo()
    }, EGG_HAND_AGAIN_MS)
    return () => {
      alive = false
      clearTimeout(t)
      clearInterval(again)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, pick])

  /** 敲蛋：一下裂一條，第三下蛋殼掀開、跳出 3 張 */
  const knock = () => {
    if (phase !== 'egg' || !pick || cracks >= EGG_TAPS) return
    if (performance.now() - eggAt.current < PACE.BARGE_ARM) return
    setEggHand(null)
    const c = cracks + 1
    setCracks(c)
    if (c < EGG_TAPS) return void sfx.tap()
    sfx.pop()
    sfx.chime(4)
    window.setTimeout(() => {
      if (!live.current) return
      newBatch(pick.feature)
      setPhase('choose')
      lastTouch.current = performance.now()
      // 說他做了什麼的那一句還在說就不切掉；說完了才說 Pick one!
      if (!isSpeaking()) void say('stk.egg.open')
      // 跳出來：手在第一張上點一下、再點一下
      void showHand(0, 2, 3 * DEAL_S * 1000 + 700)
    }, 420)
  }

  // 很久沒選：溫和地鼓勵兩次，不替他選；很久很久都沒碰才收起來（留著下次再選）
  useEffect(() => {
    if (phase !== 'choose') return
    const said = new Set<number>()
    const t = window.setInterval(() => {
      const idle = performance.now() - lastTouch.current
      if (idle > IDLE_2_MS && !said.has(2)) {
        said.add(2)
        setNudge((n) => n + 1)
        void say('stk.pick.idle.1')
        void showHand(0, 2, 0)
      } else if (idle > IDLE_1_MS && !said.has(1)) {
        said.add(1)
        setNudge((n) => n + 1)
        void say('stk.pick.idle.0')
        void showHand(0, 2, 0)
      } else if (idle < IDLE_1_MS) said.clear()
    }, 1000)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase])

  // 點了一張、4 秒沒再點：手在那一張上再點一下
  useEffect(() => {
    if (phase !== 'choose' || sel == null) return
    const t = window.setTimeout(() => void showHand(sel, 1, 0), AGAIN_HAND_MS)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, phase])

  const tapOption = (i: number) => {
    if (phase !== 'choose') return
    hideHand()
    if (sel === i) return keep()
    sfx.tap()
    setSel(i)
    hushSpeech()
    const name = `stk.art.${batch[i].art}`
    void say(...(toldAgain.current ? [name] : [name, 'stk.pick.again']))
    // 第一次選：說「Tap it again!」的同時，手馬上在這一張上再點一下（不等 4 秒）
    if (!toldAgain.current) void showHand(i, 1, FIRST_AGAIN_HAND_MS)
    toldAgain.current = true
  }

  const later = () => {
    if (phase !== 'choose') return
    hideHand()
    sfx.tap()
    hushSpeech()
    setPhase('place')
    void say('stk.pick.later').then(finish)
  }

  // 3–4. 收下：貼紙飛到中間 → 貼紙本的那一頁滑上來 → 啪地貼上去
  const keep = async () => {
    if (sel == null || phase !== 'choose') return
    const stk = batch[sel]
    hushSpeech()
    sfx.correct()
    const m = placeSticker(stk)
    if (!m) return finish()
    const all = album()
    const idx = all.findIndex((x) => x.key === m.id)
    const page = all.slice(Math.floor(idx / PER_PAGE) * PER_PAGE, Math.floor(idx / PER_PAGE) * PER_PAGE + PER_PAGE)
    setPhase('place')
    setPlaced({ stk, page, key: m.id })
    await say(`stk.art.${stk.art}`, 'stk.pick.keep')
    await wait(600)
    if (!live.current) return
    const next = nextPick()
    if (next) {
      setPlaced(null)
      seenArts.current = new Set()
      setBatch([])
      setPick(next)
      setPhase('egg')
      return
    }
    // 最後一張：看一眼貼上去的那一張，直接去下課畫面（T-184 S2：不用再點箭頭；晚安道別、最後一堂是去遊戲角）
    setPhase('done')
    await wait(LAND_HOLD_MS)
    if (live.current) finish()
  }

  if (!pick) return null
  return (
    // 疊加層：整個挑貼紙的畫面一次淡入、一次淡出（ui/motion.ts 的 overlay）
    <motion.div
      className={`picker${phase === 'done' ? ' is-done' : ''}`}
      variants={overlay}
      initial="initial"
      animate="enter"
      exit="exit"
      onPointerDown={() => {
        lastTouch.current = performance.now()
        if (hand) hideHand()
      }}
    >
      <div className="pk-glow" aria-hidden="true" />

      {/* 1. 恐龍蛋：敲三下蛋殼掀開（一出來就點得動） */}
      <AnimatePresence>
        {phase === 'egg' && (
          <motion.button
            key={`egg${keyOf(pick.feature)}`}
            type="button"
            className="pk-egg"
            data-egg={cracks}
            aria-label="敲恐龍蛋"
            initial={{ scale: 0.6, opacity: 0, y: 30 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 1.15, opacity: 0, transition: { duration: 0.35 } }}
            transition={{ type: 'spring', stiffness: 240, damping: 18 }}
            // 敲蛋的每一下都算（連敲三下就開，不會被當成同一下）
            {...tap(`egg:${keyOf(pick.feature)}`, knock, ANSWER_TAP)}
          >
            {/* 敲一下晃一下（減少動態時不晃） */}
            <motion.span key={cracks} className="pk-egg-art" style={{ transformOrigin: '50% 90%' }} animate={cracks && !still ? { rotate: [0, -8, 7, -4, 0] } : {}} transition={{ duration: 0.4 }}>
              <EggArt cracks={cracks} />
            </motion.span>
            <AnimatePresence>
              {eggHand != null && (
                <span className="pk-hand" aria-hidden="true">
                  <Hand x={62} y={60} tap={eggHand} size="40%" cuff="#F2C9A8" />
                </span>
              )}
            </AnimatePresence>
          </motion.button>
        )}
      </AnimatePresence>

      {/* 2. 蛋裡跳出來的 3 張 */}
      {batch.length > 0 && (
        <div className={`pk-grid${sel != null ? ' has-sel' : ''}${phase === 'place' || phase === 'done' ? ' is-placing' : ''}`}>
          <AnimatePresence mode="popLayout">
            {batch.map((s, i) => (
              <motion.button
                data-fx={s.fx === 1 ? '' : undefined}
                key={`${deal}:${keyOf(s)}`}
                className={`pk-opt${sel === i ? ' is-sel' : ''}`}
                aria-label={`貼紙 ${i + 1}`}
                style={{ '--tilt': `${TILT[i]}deg` } as CSSProperties}
                initial={{ scale: 0.3, opacity: 0, y: 60, rotate: TILT[i] * 4 }}
                animate={
                  phase === 'place' || phase === 'done'
                    ? sel === i
                      ? { scale: 0, opacity: 0, transition: { duration: 0.25 } }
                      : { scale: 0.8, opacity: 0, transition: { duration: 0.25 } }
                    : { scale: sel === i ? 1.12 : sel != null ? 0.92 : 1, opacity: sel != null && sel !== i ? 0.5 : 1, y: sel === i ? -10 : 0, rotate: sel === i ? 0 : TILT[i] }
                }
                exit={{ scale: 0.4, opacity: 0, y: -20, transition: { duration: 0.22, delay: i * 0.03 } }}
                transition={{ type: 'spring', stiffness: 280, damping: 20, delay: sel == null && phase === 'choose' ? i * DEAL_S : 0, opacity: FADE }}
                {...tap(`opt:${deal}:${i}`, () => tapOption(i))}
              >
                {sel === i && <span className="pk-halo" aria-hidden="true" />}
                <ArtSticker art={s.art} seed={s.seed} fx={s.fx === 1} />
                <AnimatePresence>
                  {hand?.i === i && phase === 'choose' && (
                    <span className="pk-hand" aria-hidden="true">
                      <Hand x={58} y={56} tap={hand.tap} size="46%" cuff="#F2C9A8" />
                    </span>
                  )}
                </AnimatePresence>
              </motion.button>
            ))}
          </AnimatePresence>
        </div>
      )}

      {/* 4. 收進貼紙本：那一頁滑上來，新的那張啪地貼上 */}
      <AnimatePresence>
        {placed && (
          <motion.div key="place" className="pk-place" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div className="pk-hero" initial={{ scale: 1.2, y: 0, opacity: 1 }} animate={{ scale: [1.2, 1.35, 0.5], y: ['0vh', '-4vh', '18vh'], opacity: [1, 1, 0] }} transition={{ duration: 0.9, times: [0, 0.45, 1], ease: 'easeInOut' }}>
              <ArtSticker art={placed.stk.art} seed={placed.stk.seed} fx={placed.stk.fx === 1} />
            </motion.div>
            <motion.div className="pk-book" initial={{ y: '70vh', rotate: 3 }} animate={{ y: 0, rotate: -1 }} transition={{ type: 'spring', stiffness: 120, damping: 18, delay: 0.35 }}>
              <AlbumPage items={placed.page} landing={placed.key} />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 右邊一排按鈕：收下（選了才出現）、等一下再選（T-184 拿掉「再看別的」） */}
      {phase === 'choose' && (
        <div className="pk-side">
          <AnimatePresence>
            {sel != null && (
              <motion.button key="ok" className="pk-btn is-ok" aria-label="就選這張" initial={{ scale: 0 }} animate={{ scale: [1, 1.06, 1] }} exit={{ scale: 0 }} transition={{ scale: { duration: 0.9, repeat: Infinity, repeatDelay: 3, ease: 'easeInOut' } }} {...tap('ok', () => void keep())}>
                <svg viewBox="0 0 48 48" width="52%" aria-hidden="true">
                  <path d="M11 25 L20 34 L37 15" fill="none" stroke="#FBF8F2" strokeWidth={6.5} strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </motion.button>
            )}
          </AnimatePresence>
          <motion.button key={`later${nudge}`} className="pk-btn is-later" aria-label="等一下再選" whileTap={{ scale: 0.92 }} animate={nudge > 1 ? { scale: [1, 1.1, 1] } : {}} transition={{ duration: 0.8 }} {...tap('later', later)}>
            <svg viewBox="0 0 48 48" width="46%" aria-hidden="true">
              <path d="M17 11 L31 24 L17 37" fill="none" stroke="#FBF8F2" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </motion.button>
        </div>
      )}

      <div className="pk-host">
        <Dino who="dodo" mood={phase === 'place' || phase === 'done' ? 'cheer' : 'happy'} size="100%" />
      </div>
      {/* 收進貼紙本的那一下（2 秒內就去下課畫面）不放陪玩小字：Hooray! Into your sticker book! 的字幕比較長，會碰到它 */}
      {phase !== 'place' && phase !== 'done' && (
        <p className="coplay-hint pk-hint" aria-hidden="true">
          <span className="coplay-tag">陪玩</span>
          {phase === 'egg'
            ? '請他敲三下恐龍蛋，裡面有貼紙'
            : '讓他自己挑：點一下聽名字，再點一下（或按打勾）就收進貼紙本。下面的箭頭是等一下再選（貼紙會留著）。'}
        </p>
      )}
    </motion.div>
  )
}

/** 恐龍蛋（T-184 S2）：淺色蛋殼、綠色斑點；敲一下一條裂縫、兩下裂開、三下上半截掀開 */
/** 恐龍蛋（敲三下裂開）。朋友圖鑑首頁今天的蛋也用它（T-203） */
export function EggArt({ cracks }: { cracks: number }) {
  const INK = '#2E2A25'
  const shell = '#FBF5E6'
  const body = 'M60 8 C86 8 102 52 102 74 C102 100 84 114 60 114 C36 114 18 100 18 74 C18 52 34 8 60 8 Z'
  return (
    <svg viewBox="0 0 120 124" width="100%" height="100%" aria-hidden="true">
      <ellipse cx={60} cy={117} rx={36} ry={5} fill="rgba(46,42,37,0.16)" />
      <g strokeLinejoin="round" strokeLinecap="round">
        <path d={body} fill={shell} stroke={INK} strokeWidth={4} />
        <circle cx={44} cy={52} r={7} fill="#9FC7A6" />
        <circle cx={76} cy={80} r={9} fill="#9FC7A6" />
        <circle cx={70} cy={34} r={5} fill="#9FC7A6" />
        <circle cx={40} cy={90} r={5} fill="#9FC7A6" />
        {cracks >= 1 && <path d="M58 16 L52 30 L62 38 L54 50" fill="none" stroke={INK} strokeWidth={3} />}
        {cracks >= 2 && <path d="M22 66 L34 58 L44 68 L56 58 L66 68 L78 58 L88 68 L99 62" fill="none" stroke={INK} strokeWidth={3.2} />}
      </g>
    </svg>
  )
}
