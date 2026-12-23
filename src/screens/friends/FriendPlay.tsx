import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { BackButton } from '../../ui/Back'
import { ArtSticker } from '../../ui/StickerArt'
import { PalSticker } from '../../ui/PalSticker'
import { together } from '../../lib/pals-store'
import { Emoji } from '../../art/Emoji'
import { Sparkles } from '../../ui/Sparkles'
import { ANSWER_TAP, useTaps } from '../../ui/tap'
import { go, type FriendGame } from '../../lib/nav'
import { say, sfx } from '../../lib/audio'
import { getKV, setKV, today } from '../../lib/db'
import { logAttempt } from '../../lib/record'
import { holdBedtime } from '../../lib/session'
import { album, friendByKey } from '../../lib/achievements'
import { STAY_MS } from '../../lib/pals'
import { ASK_KEY, STAMP_KEY, loadStamps, stamp, stampOf, type Stamps } from '../../lib/friend-dex'
import {
  SORT_COLORS,
  catOf,
  flipDeck,
  flipPairs,
  friendPool,
  hideRound,
  orderRound,
  reviewOptions,
  shadowRound,
  sortRight,
  sortRound,
  zhRound,
  type SortItem,
} from '../../lib/friend-games'
import { useLive } from '../../games/logic/kit'
import { friendStage4 } from '../../lessons/friend/stage4'
import type { ArtCat } from '../../content/sticker-art'
import '../../games/coplay.css'
import './friends.css'

/** 一局玩完的結果（作答紀錄的 metrics） */
interface Out {
  misses: number
}
interface GameProps {
  me: string
  seed: number
  pool: string[]
  s4: boolean
  onDone: (o: Out) => void
}

/** 小遊戲給大人看的一句（陪玩小字） */
const HINT: Record<FriendGame, string> = {
  flip: '翻翻牌：一次翻兩張，找出兩張一樣的朋友；翻開時跟他一起說名字',
  sort: '分組：點一個朋友，再點它該去的籃子；規則換了（中班）就照顏色放',
  hide: '誰躲起來了：先一起看看有誰，樹擋起來以後，請他找出不見的那一個',
  order: '排隊：一起念「這個、那個、這個……」，請他接下一個',
  shadow: '影子：請他找出影子是誰',
  review: '複習：這位朋友問他一個學過的字母，請他點出來；答錯沒關係',
  'zh-word': '詞的組合（大人念，App 不出聲）：念三張圖的詞，請他找出哪兩個有一樣的字',
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * 朋友卡的小遊戲（T-203 A3；家長 2026-12-22 第 7 題：翻翻牌、分組、躲貓貓、排隊、影子都可以用）。
 * 用他自己的朋友當圖；沒有分數、沒有計時、答錯再試一次。玩完停在玩完的樣子，點「再玩一次」或朋友回卡片（不自己換頁，T-118）。
 * 作答紀錄 phase explore（不進熟練判斷，lib/concept.ts）；複習題另外記 quiz、game fd-review（不在 forms 裡，不算進字母熟練）。
 * 玩完在朋友卡背面蓋一個「一起玩過」的小章（舊朋友的印章從這裡開始蓋，規劃「對舊資料的影響」）。
 */
export function FriendPlay({ k, game }: { k: string; game: FriendGame }) {
  const s = friendByKey(k)
  const [s4, setS4] = useState<boolean | null>(null)
  const [round, setRound] = useState(0)
  const [over, setOver] = useState(false)
  const started = useRef(performance.now())
  /** 這一局的作答記過了：一局只記一次 */
  const logged = useRef(false)
  /** 這一局的陪伴算過了：一局只算一次 */
  const counted = useRef(false)
  const live = useLive()
  const tap = useTaps()
  const me = s?.def.art ?? 't-rex'
  const pool = useMemo(() => friendPool(album().map((x) => x.def.art ?? '').filter(Boolean), 8), [])

  useEffect(() => holdBedtime(), [])
  useEffect(() => {
    void friendStage4().then((x) => setS4(x.any))
  }, [])

  const back = () => go({ name: 'friend-card', key: k }, { back: true })

  const record = (o: Out, done: boolean) => {
    if (logged.current) return
    logged.current = true
    void logAttempt({
      station: 'logic',
      game: `fd-${game}`,
      itemId: k,
      skill: `fd-${game}`,
      phase: 'explore',
      level: s4 ? 2 : 1,
      options: [],
      answer: me,
      taps: [],
      firstTryCorrect: true,
      attempts: 1,
      responseMs: Math.round(performance.now() - started.current),
      hintUsed: false,
      metrics: { misses: o.misses, done: done ? 1 : 0, stage4: s4 ? 1 : 0 },
    }).catch(() => {})
  }
  const count = () => {
    if (counted.current) return
    counted.current = true
    together(k, 'play')
  }
  // 做到一半、待了一會兒：一樣算陪伴（答對答錯、做完沒做完都一樣）。
  // 待滿的當下就記，不等離開（T-208）：玩到一半直接關 App，來不及跑離開的程式
  useEffect(() => {
    if (over) return
    const timer = window.setTimeout(count, STAY_MS)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round, over])
  // 中途離開也記一筆（done 0）
  useEffect(() => {
    // 開發模式會多掛載一次：重新開始算
    logged.current = false
    return () => {
      if (!logged.current) record({ misses: 0 }, false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const done = (o: Out) => {
    // 這一局算過了、或已經離開（離開的時候會自己記一筆）：不再算、不出聲
    if (logged.current || !live.current) return
    record(o, true)
    count()
    void stamp(k, 'g', game).catch(() => {})
    setOver(true)
    sfx.done()
    void say('fd.play.done')
  }

  const props: GameProps = { me, seed: s?.def.seed ?? 0, pool, s4: !!s4, onDone: done }

  return (
    <div className="screen fp" data-game={game} data-over={over ? '1' : undefined} data-stage4={s4 ? '1' : undefined}>
      <div className="fc-back">
        <BackButton label="回朋友卡" onTap={back}>
          <span className="fp-back-art">
            {s ? <PalSticker k={k} def={s.def} /> : <ArtSticker art={me} seed={props.seed} />}
          </span>
        </BackButton>
      </div>
      <p className="coplay-hint fc-coplay" aria-hidden="true">
        <span className="coplay-tag">陪玩</span>
        {over ? '玩完了：可以再玩一次，或點朋友回卡片' : HINT[game]}
      </p>
      <div className="fp-stage" key={round}>
        {s4 !== null && !over && (
          <>
            {game === 'flip' && <Flip {...props} />}
            {game === 'sort' && <Sort {...props} />}
            {game === 'hide' && <Hide {...props} />}
            {game === 'order' && <Order {...props} />}
            {game === 'shadow' && <Shadow {...props} />}
            {game === 'review' && <Review k={k} {...props} />}
            {game === 'zh-word' && <ZhWord {...props} />}
          </>
        )}
        {over && (
          <motion.div className="fp-over" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}>
            <div className="fp-over-spark" aria-hidden="true">
              <Sparkles count={16} />
            </div>
            {game !== 'review' && (
              <button
                type="button"
                className="fm-big is-again"
                data-next="again"
                aria-label="再玩一次"
                {...tap('again', () => {
                  sfx.pop()
                  logged.current = false
                  counted.current = false
                  started.current = performance.now()
                  setOver(false)
                  setRound((r) => r + 1)
                })}
              >
                <Emoji name="counterclockwise-arrows-button" />
              </button>
            )}
            <button type="button" className="fm-big is-card" data-next="card" aria-label="回朋友卡" {...tap('card', () => (sfx.pop(), back()))}>
              <ArtSticker art={me} seed={props.seed} />
            </button>
          </motion.div>
        )}
      </div>
    </div>
  )
}

/** 一張朋友的圖（小遊戲裡的牌、選項）：用貼紙的樣子；seed 用主角算，同一個主角同一個樣子 */
function Face({ art }: { art: string }) {
  let h = 0
  for (const c of art) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return <ArtSticker art={art} seed={h} />
}

// ── 翻翻牌 ──────────────────────────────────────────────
function Flip({ me, pool, s4, onDone }: GameProps) {
  const [deck] = useState(() => flipDeck(me, pool, flipPairs(s4)))
  const [up, setUp] = useState<number[]>([])
  const [got, setGot] = useState<Set<string>>(new Set())
  const live = useLive()
  const misses = useRef(0)
  const busy = useRef(false)
  const tap = useTaps()
  useEffect(() => void say('fd.flip.hi'), [])
  const flip = async (i: number) => {
    if (busy.current || up.includes(i) || got.has(deck[i])) return
    sfx.tap()
    const next = [...up, i]
    setUp(next)
    if (next.length < 2) return
    busy.current = true
    const [a, b] = next
    if (deck[a] === deck[b]) {
      await wait(350)
      if (!live.current) return
      const g = new Set(got).add(deck[a])
      setGot(g)
      setUp([])
      sfx.correct()
      void say('fd.flip.same')
      busy.current = false
      if (g.size === deck.length / 2) {
        await wait(900)
        onDone({ misses: misses.current })
      }
      return
    }
    misses.current++
    await wait(1000)
    if (!live.current) return
    setUp([])
    busy.current = false
  }
  return (
    <div className={`fp-flip is-${deck.length}`}>
      {deck.map((art, i) => {
        const open = up.includes(i) || got.has(art)
        return (
          <button key={i} type="button" className={`fp-card${open ? ' is-up' : ''}${got.has(art) ? ' is-got' : ''}`} data-card={i} data-art={art} aria-label="牌" {...tap(`c${i}`, () => void flip(i), ANSWER_TAP)}>
            {open ? <Face art={art} /> : <span className="fp-card-back" />}
          </button>
        )
      })}
    </div>
  )
}

// ── 幫朋友分組 ──────────────────────────────────────────
const CAT_ICON: Partial<Record<ArtCat, string>> = { dino: 'sauropod', car: 'automobile', animal: 'lion' }
function Sort({ pool, s4, onDone }: GameProps) {
  const [r] = useState(() => sortRound(pool, s4))
  const [rule, setRule] = useState<'cat' | 'color'>('cat')
  const [placed, setPlaced] = useState<Record<number, string>>({})
  const [sel, setSel] = useState<number | null>(null)
  const [shake, setShake] = useState<{ i: number; n: number } | null>(null)
  const live = useLive()
  const misses = useRef(0)
  const tap = useTaps()
  useEffect(() => void say('fd.sort.hi'), [])
  const boxes: string[] = rule === 'cat' ? r.cats : [...SORT_COLORS]
  const drop = async (box: string) => {
    if (sel === null) return void sfx.notYet()
    const x = r.items[sel]
    if (!sortRight(x, rule, box)) {
      misses.current++
      setShake((s) => ({ i: sel, n: (s?.n ?? 0) + 1 }))
      sfx.notYet()
      void say('fd.sort.no')
      return
    }
    const next = { ...placed, [sel]: box }
    setPlaced(next)
    setSel(null)
    sfx.correct()
    if (Object.keys(next).length < r.items.length) return
    await wait(900)
    if (!live.current) return
    if (rule === 'cat' && r.then === 'color') {
      // 中班：規則換了，同一批照顏色再分一次（哈佛 3～5 歲 EF 活動：先用一個規則分，再換規則）
      setPlaced({})
      setRule('color')
      await say('fd.sort.rule')
      return
    }
    onDone({ misses: misses.current })
  }
  return (
    <div className="fp-sort" data-rule={rule}>
      <div className="fp-boxes">
        {boxes.map((b) => (
          <button key={b} type="button" className={`fp-box is-${b}`} data-box={b} aria-label="籃子" {...tap(`b:${b}`, () => void drop(b), ANSWER_TAP)}>
            <span className="fp-box-sign">{rule === 'cat' ? <Emoji name={CAT_ICON[b as ArtCat] ?? 'basket'} /> : <i className={`fp-swatch is-${b}`} />}</span>
            <span className="fp-box-in">
              {r.items.map((x, i) =>
                placed[i] === b ? (
                  <span key={i} className={`fp-tile is-${x.color} is-small`}>
                    <Face art={x.art} />
                  </span>
                ) : null,
              )}
            </span>
          </button>
        ))}
      </div>
      <div className="fp-tray">
        {r.items.map((x: SortItem, i) =>
          placed[i] ? null : (
            <motion.button
              key={`${rule}-${i}-${shake?.i === i ? shake.n : 0}`}
              type="button"
              className={`fp-tile is-${x.color}${sel === i ? ' is-sel' : ''}`}
              data-item={i}
              data-cat={x.cat}
              data-color={x.color}
              aria-label="朋友"
              animate={shake?.i === i ? { x: [0, -8, 8, -5, 0] } : {}}
              transition={{ duration: 0.35 }}
              {...tap(`t${i}`, () => (sfx.tap(), setSel(i)), ANSWER_TAP)}
            >
              <Face art={x.art} />
            </motion.button>
          ),
        )}
      </div>
    </div>
  )
}

// ── 選項列（躲貓貓、排隊、影子共用） ──────────────────────
function Options({ opts, right, onRight, onWrong, label }: { opts: string[]; right: string; onRight: () => void; onWrong: () => void; label?: (a: string) => ReactNode }) {
  const [shake, setShake] = useState<{ a: string; n: number } | null>(null)
  /** 答對了就鎖住：這一題的選項不再收點擊 */
  const solved = useRef(false)
  const tap = useTaps()
  return (
    <div className="fp-opts" data-n={opts.length}>
      {opts.map((a) => (
        <motion.button
          key={`${a}-${shake?.a === a ? shake.n : 0}`}
          type="button"
          className="fp-opt"
          data-opt={a}
          data-right={a === right ? '1' : undefined}
          aria-label="選這個"
          animate={shake?.a === a ? { x: [0, -8, 8, -5, 0] } : {}}
          transition={{ duration: 0.35 }}
          {...tap(`o:${a}`, () => {
            if (solved.current) return
            if (a === right) {
              solved.current = true
              return onRight()
            }
            setShake((s) => ({ a, n: (s?.n ?? 0) + 1 }))
            onWrong()
          }, ANSWER_TAP)}
        >
          {label ? label(a) : <Face art={a} />}
        </motion.button>
      ))}
    </div>
  )
}

// ── 誰躲起來了 ──────────────────────────────────────────
function Hide({ me, pool, s4, onDone }: GameProps) {
  const [r] = useState(() => hideRound(me, pool, s4))
  /** look：一起看有誰；cover：樹擋起來；ask：一個不見了，問是誰；found：找到了 */
  const [phase, setPhase] = useState<'look' | 'cover' | 'ask' | 'found'>('look')
  const misses = useRef(0)
  const live = useLive()
  useEffect(() => {
    let on = true
    const here = () => on && live.current
    void (async () => {
      await wait(2600)
      if (!here()) return
      await say('fd.hide.eyes')
      if (!here()) return
      setPhase('cover')
      sfx.whoosh()
      await wait(1400)
      if (!here()) return
      setPhase('ask')
      void say('fd.hide.who')
    })()
    return () => {
      on = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div className="fp-hide" data-phase={phase}>
      <div className="fp-row">
        {r.shown.map((a) => (
          <span key={a} className="fp-slot" data-slot={a}>
            <AnimatePresence>
              {(phase === 'look' || phase === 'found' || (phase === 'ask' && a !== r.hidden)) && (
                <motion.span className="fp-slot-art" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}>
                  <Face art={a} />
                </motion.span>
              )}
            </AnimatePresence>
            {phase === 'cover' && (
              <motion.span className="fp-tree" initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
                <Emoji name="evergreen-tree" />
              </motion.span>
            )}
          </span>
        ))}
      </div>
      {phase === 'ask' && (
        <Options
          opts={r.options}
          right={r.hidden}
          onRight={async () => {
            setPhase('found')
            sfx.correct()
            await say('fd.hide.yes')
            if (!live.current) return
            await wait(500)
            if (!live.current) return
            onDone({ misses: misses.current })
          }}
          onWrong={() => {
            misses.current++
            sfx.notYet()
            void say('fd.try')
          }}
        />
      )}
    </div>
  )
}

// ── 排朋友的隊 ──────────────────────────────────────────
function Order({ me, pool, s4, onDone }: GameProps) {
  const [rounds] = useState(() => [orderRound(me, pool, s4), orderRound(me, pool, s4)])
  const [at, setAt] = useState(0)
  const [fill, setFill] = useState(false)
  const live = useLive()
  const misses = useRef(0)
  const r = rounds[at]
  useEffect(() => void say('fd.order.hi'), [at])
  return (
    <div className="fp-order" data-kind={r.kind} data-round={at}>
      <div className="fp-row is-line">
        {r.row.map((a, i) => (
          <span key={`${at}-${i}`} className="fp-slot is-small">
            <Face art={a} />
          </span>
        ))}
        <span className={`fp-slot is-small is-next${fill ? ' is-filled' : ''}`} data-next-slot="">
          {fill ? <Face art={r.answer} /> : <Emoji name="red-question-mark" />}
        </span>
      </div>
      {!fill && (
        <Options
          key={at}
          opts={r.options}
          right={r.answer}
          onRight={async () => {
            setFill(true)
            sfx.correct()
            await say('fd.order.yes')
            if (!live.current) return
            await wait(500)
            if (!live.current) return
            if (at + 1 < rounds.length) {
              setFill(false)
              setAt(at + 1)
              return
            }
            onDone({ misses: misses.current })
          }}
          onWrong={() => {
            misses.current++
            sfx.notYet()
            void say('fd.try')
          }}
        />
      )}
    </div>
  )
}

// ── 影子配對 ────────────────────────────────────────────
function Shadow({ me, pool, s4, onDone }: GameProps) {
  const [rounds] = useState(() => {
    const other = pool.find((a) => a !== me && catOf(a) !== catOf(me)) ?? pool.find((a) => a !== me) ?? me
    return [shadowRound(me, pool, s4), shadowRound(other, pool, s4)]
  })
  const [at, setAt] = useState(0)
  const [lit, setLit] = useState(false)
  const live = useLive()
  const misses = useRef(0)
  const r = rounds[at]
  useEffect(() => void say('fd.shadow.hi'), [at])
  return (
    <div className="fp-shadow" data-round={at}>
      <span className={`fp-shade${lit ? ' is-lit' : ''}`} data-shade={r.answer}>
        <Emoji name={r.answer} />
      </span>
      {!lit && (
        <Options
          key={at}
          opts={r.options}
          right={r.answer}
          onRight={async () => {
            setLit(true)
            sfx.correct()
            await say('fd.shadow.yes', `stk.art.${r.answer}`)
            if (!live.current) return
            await wait(400)
            if (!live.current) return
            if (at + 1 < rounds.length) {
              setLit(false)
              setAt(at + 1)
              return
            }
            onDone({ misses: misses.current })
          }}
          onWrong={() => {
            misses.current++
            sfx.notYet()
            void say('fd.try')
          }}
        />
      )}
    </div>
  )
}

// ── 複習：舊朋友出來問 C 在哪裡？ ─────────────────────────
function Review({ k, me, seed, onDone }: GameProps & { k: string }) {
  const [q, setQ] = useState<{ L: string; opts: string[] } | null>(null)
  const [hint, setHint] = useState(false)
  const live = useLive()
  const miss = useRef(0)
  const start = useRef(performance.now())
  useEffect(() => {
    let on = true
    void loadStamps().then((all: Stamps) => {
      const st = stampOf(all, k)
      const learned = [...new Set(Object.keys(all).flatMap((id) => stampOf(all, id).L))]
      const L = st.L[Math.floor(Math.random() * st.L.length)] ?? 'A'
      if (!on || !live.current) return
      setQ({ L, opts: reviewOptions(L, learned) })
      start.current = performance.now()
      void say(`fd.review.${L}`)
    })
    return () => {
      on = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k])
  const answer = async (right: boolean, pick: string) => {
    if (!q) return
    if (!right) {
      miss.current++
      sfx.notYet()
      if (miss.current >= 2) {
        setHint(true)
        void say('fd.review.look')
      } else void say('fd.try')
      return
    }
    sfx.correct()
    // 記一筆複習（quiz；game fd-review 不在 lib/forms.ts 裡，不算進字母熟練）＋記下今天問過、問過幾次（間隔複習）
    void logAttempt({
      station: 'english',
      game: 'fd-review',
      itemId: `fd-review:${q.L}`,
      skill: `fd-review:${q.L}`,
      phase: 'quiz',
      level: 1,
      options: q.opts,
      answer: q.L,
      taps: [{ pick, ms: Math.round(performance.now() - start.current) }],
      firstTryCorrect: miss.current === 0,
      attempts: miss.current + 1,
      responseMs: Math.round(performance.now() - start.current),
      hintUsed: hint,
    }).catch(() => {})
    try {
      const d = today()
      const [all, asks] = await Promise.all([loadStamps(), getKV<Record<string, number>>(ASK_KEY, {})])
      const st = stampOf(all, k)
      await setKV(STAMP_KEY, { ...all, [k]: { ...st, asked: d } })
      await setKV(ASK_KEY, { ...asks, [k]: (asks[k] ?? 0) + 1 })
    } catch {
      /* 記不下來就算了，明天可能再問一次 */
    }
    if (!live.current) return
    await say('fd.review.yes')
    if (!live.current) return
    onDone({ misses: miss.current })
  }
  return (
    <div className="fp-review">
      <span className="fp-review-friend">
        <ArtSticker art={me} seed={seed} />
      </span>
      {q && (
        <Options
          opts={q.opts}
          right={q.L}
          onRight={() => void answer(true, q.L)}
          onWrong={() => void answer(false, '')}
          label={(a) => <span className={`fp-letter${hint && a === q.L ? ' is-hint' : ''}`}>{a}</span>}
        />
      )}
    </div>
  )
}

// ── 詞的組合（中班中文，大人念；App 不出聲） ────────────────
function ZhWord({ onDone }: GameProps) {
  const [rounds] = useState(() => [zhRound(), zhRound()])
  const [at, setAt] = useState(0)
  const [sel, setSel] = useState<number[]>([])
  const [ok, setOk] = useState(false)
  const [shake, setShake] = useState(0)
  const live = useLive()
  const misses = useRef(0)
  const tap = useTaps()
  const still = useReducedMotion()
  const r = rounds[at]
  const pick = async (i: number) => {
    if (ok || sel.includes(i)) return
    sfx.tap()
    const next = [...sel, i]
    setSel(next)
    if (next.length < 2) return
    const right = next.sort((a, b) => a - b).join() === r.answer.join()
    if (!right) {
      misses.current++
      sfx.notYet()
      setShake((n) => n + 1)
      await wait(700)
      if (!live.current) return
      setSel([])
      return
    }
    setOk(true)
    sfx.correct()
    sfx.chime(4)
    await wait(1800)
    if (!live.current) return
    if (at + 1 < rounds.length) {
      setOk(false)
      setSel([])
      setAt(at + 1)
      return
    }
    onDone({ misses: misses.current })
  }
  return (
    <motion.div key={`${at}-${shake}`} className="fp-zh" data-round={at} animate={shake && !still ? { x: [0, -8, 8, -5, 0] } : {}} transition={{ duration: 0.35 }}>
      {r.cards.map((w, i) => (
        <button key={i} type="button" className={`fp-zh-card${sel.includes(i) ? ' is-sel' : ''}`} data-zh={w.zh} aria-label={w.zh} {...tap(`z${i}`, () => void pick(i), ANSWER_TAP)}>
          <span className="fp-zh-pic">
            <Emoji name={w.icon} />
          </span>
          <span className="fp-zh-word">
            {[...w.zh].map((c, j) => (
              <b key={j} className={ok && c === r.ch && r.answer.includes(i) ? 'is-red' : undefined}>
                {c}
              </b>
            ))}
          </span>
        </button>
      ))}
    </motion.div>
  )
}
