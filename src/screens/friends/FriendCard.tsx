import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { BackButton } from '../../ui/Back'
import { HomeIcon } from '../../games/Shell'
import { ArtSticker } from '../../ui/StickerArt'
import { PalSticker } from '../../ui/PalSticker'
import { Emoji } from '../../art/Emoji'
import { ANSWER_TAP, useTaps } from '../../ui/tap'
import { go, type FriendGame } from '../../lib/nav'
import { say, sfx } from '../../lib/audio'
import { getKV, today } from '../../lib/db'
import { friendByKey, friendDates } from '../../lib/achievements'
import { ASK_KEY, loadStamps, reviewDue, stampOf, todayFriend, type FriendToday, type Stamp } from '../../lib/friend-dex'
import { cardGames } from '../../lib/friend-games'
import { catOfArt, palSeed, personaOf } from '../../lib/pals'
import { babyToday, currentBuddy, getPal, setAcc, setBuddy, usePals } from '../../lib/pals-store'
import { ACCS } from '../../content/pal-look'
import { Mimic, wobbly, type Act } from './Mimic'
import { BedArt, safeCorner } from './Corner'
import { friendStage4 } from '../../lessons/friend/stage4'
import { sleepTap } from './sleep-tap'
import { useLive } from '../../games/logic/kit'
import '../../games/coplay.css'
import './friends.css'

/**
 * 朋友卡（T-203 A3／A4）：前面是朋友（點了跳一下、念名字），旁邊是「跟這位朋友學會的」印章（只畫蓋了的，沒有空格），
 * 下面是今天可以一起玩的 3 個小遊戲（每位朋友每天一組，lib/friend-games.ts 的 cardGames）。
 * - 蓋過字母的舊朋友，隔 1、3、7 天會冒出一個問號：點了出來問一題（C 在哪裡？），複習學過的字母。
 * - 今天的新朋友認識完了：多一本書，和大人一起讀今天的課文（中文課，大人念）。
 * - 朋友會長大（T-206）：朋友學他做（Mimic：點幾下跳幾下、摸、畫圈）。今天的夥伴下面多三個照顧：飯碗、泡泡、枕頭；
 *   不是夥伴的是一個小背包（Come with me!）。大朋友多兩個：換配件、床邊小角落；今天的寶寶坐旁邊跟著學（大朋友教寶寶）。
 * - 中文的 4 歲內容開了：多一個「詞的組合」（大人念）。
 */
export function FriendCard({ k }: { k: string }) {
  const s = friendByKey(k)
  const [stamp, setStamp] = useState<Stamp | null>(null)
  const [games, setGames] = useState<FriendGame[]>([])
  const [due, setDue] = useState(false)
  const [mine, setMine] = useState<FriendToday | null>(null)
  const [act, setAct] = useState<Act | null>(null)
  const [pillow, setPillow] = useState(0)
  const nap = useRef(sleepTap())
  const joinedAt = useRef(-Infinity)
  const tap = useTaps()
  usePals()
  const live = useLive()

  useEffect(() => {
    let on = true
    void (async () => {
      const d = today()
      const [all, s4, t, asks] = await Promise.all([loadStamps(), friendStage4(), todayFriend(), getKV<Record<string, number>>(ASK_KEY, {}).catch(() => ({}) as Record<string, number>)])
      if (!on || !live.current) return
      const st = stampOf(all, k)
      setStamp(st)
      setGames(cardGames(k, d, s4.zh))
      setMine(t && t.id === k ? t : null)
      setDue(reviewDue(st, friendDates()[k] ?? d, d, asks[k] ?? 0))
    })()
    void say('fd.card.hi')
    return () => {
      // 停語音由 App 換畫面時統一做：這裡是舊畫面淡出完才跑，再停一次會切掉新畫面的第一句
      on = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k])

  if (!s)
    // 找不到這位朋友（例如重置了）：回圖鑑
    return (
      <div className="screen fc">
        <div className="fc-back">
          <BackButton label="回圖鑑">
            <HomeIcon />
          </BackButton>
        </div>
      </div>
    )

  const pal = getPal(k)
  const buddy = currentBuddy() === k
  const babyKey = babyToday()
  const baby = pal.shownStage === 2 && babyKey && babyKey !== k ? friendByKey(babyKey) : null
  const care = (c: 'feed' | 'wash' | 'corner') => {
    if (performance.now() - joinedAt.current < JOIN_ARM_MS) return
    sfx.pop()
    go({ name: 'friend-care', key: k, care: c })
  }
  /** 換配件：點一下換下一個（不用另外開一頁） */
  const nextAcc = () => {
    const i = ACCS.findIndex((a) => a === pal.acc)
    setAcc(k, ACCS[(i + 1) % ACCS.length])
    sfx.chime(4)
  }
  /** 哄睡：跟月亮一樣點兩下才去；連點不算（./sleep-tap.ts） */
  const sleep = () => {
    if (performance.now() - joinedAt.current < JOIN_ARM_MS) return
    const hit = nap.current()
    if (hit === 'wait') return
    if (hit === 'go') {
      sfx.pop()
      return go({ name: 'bedtime' })
    }
    setPillow((n) => n + 1)
    sfx.tap()
    void say('pal.sleep.ask')
  }
  const play = (g: FriendGame) => {
    sfx.pop()
    go({ name: 'friend-play', key: k, game: g })
  }
  const read = !!mine && (mine.seg === 'stamp' || mine.seg === 'done')

  return (
    <div className="screen fc" data-key={k} data-due={due ? '1' : undefined}>
      <div className="fc-back">
        <BackButton label="回圖鑑">
          <HomeIcon />
        </BackButton>
      </div>
      <div className="fc-card">
        <div className="fc-left">
          <Mimic
            stage={pal.shownStage}
            label={s.def.zh}
            onName={() => void say(...s.def.lines)}
            onAct={(x) => {
              if (!baby) return
              if (!act) void say('pal.teach')
              setAct(x)
            }}
          >
            <PalSticker k={k} def={s.def} />
          </Mimic>
          {due && (
            // 舊朋友想問一題複習：一個問號泡泡（點朋友不會出題，點問號才會，第一下永遠純玩）
            <span className="fc-ask-dot" aria-hidden="true">
              <Emoji name="red-question-mark" />
            </span>
          )}
          {/* 大朋友教寶寶：寶寶慢半拍、歪歪地跟著做 */}
          {baby && (
            <span className="fc-baby" aria-hidden="true" data-copy={act?.k}>
              <motion.span key={act?.k ?? 0} className="fc-friend-art" animate={act ? wobbly(act).a : {}} transition={{ duration: act ? act.dur * 1.25 : 0, delay: 0.7 }}>
                <PalSticker k={baby.key} def={baby.def} />
              </motion.span>
            </span>
          )}
          {pal.shownStage === 2 && (
            <>
              <button type="button" className="fc-mini is-acc" data-mini="acc" aria-label="換配件" {...tap('acc', nextAcc, ANSWER_TAP)}>
                <Emoji name={ACCS.find((a) => a === pal.acc) ?? ACCS[0]} />
              </button>
              <button type="button" className="fc-mini is-corner" data-mini="corner" aria-label="床邊小角落" {...tap('corner', () => care('corner'))}>
                <svg viewBox="0 20 240 140" width="100%" height="100%" aria-hidden="true">
                  <BedArt kind={safeCorner(pal.corner, personaOf(palSeed(k, s.def.seed), catOfArt(s.def.art))).bed} />
                </svg>
              </button>
            </>
          )}
        </div>
        <div className="fc-back-side">
          {stamp && (stamp.L.length > 0 || stamp.n.length > 0) && (
            <div className="fc-marks" aria-label="學會的">
              {stamp.L.map((L) => (
                <span key={L} className="fm-mark is-letter" data-mark={L}>
                  {L}
                </span>
              ))}
              {stamp.n.map((n) => (
                <span key={n} className="fm-mark is-number" data-mark={n}>
                  {n}
                </span>
              ))}
            </div>
          )}
          <div className="fc-games">
            {due && <GameButton g="review" art={s.def.art} seed={s.def.seed} tap={tap} onPlay={play} />}
            {games.map((g) => (
              <GameButton key={g} g={g} art={s.def.art} seed={s.def.seed} tap={tap} onPlay={play} />
            ))}
            {read && (
              <button
                type="button"
                className="fc-game is-read"
                data-game="read"
                aria-label="和大人一起讀"
                {...tap('read', () => {
                  sfx.pop()
                  go({ name: 'lesson', subject: 'chinese', via: k })
                })}
              >
                <Emoji name="open-book" />
              </button>
            )}
          </div>
          <div className="fc-care">
            {buddy ? (
              <>
                <button type="button" className="fc-game is-care" data-care-btn="feed" aria-label="請它吃飯" {...tap('feed', () => care('feed'))}>
                  <Emoji name="bowl-with-spoon" />
                </button>
                <button type="button" className="fc-game is-care" data-care-btn="wash" aria-label="幫它洗澡" {...tap('wash', () => care('wash'))}>
                  <Emoji name="bubbles" />
                </button>
                <button type="button" className="fc-game is-care" data-care-btn="sleep" data-asked={pillow ? '1' : undefined} aria-label="哄它睡覺" {...tap('sleep', sleep, ANSWER_TAP)}>
                  <Pillow />
                </button>
              </>
            ) : (
              <button
                type="button"
                className="fc-game is-come"
                data-care-btn="come"
                aria-label="帶它一起"
                {...tap('come', () => {
                  sfx.chime(3)
                  joinedAt.current = performance.now()
                  setBuddy(k)
                  void say('pal.come', 'pal.coming')
                })}
              >
                <Emoji name="backpack" />
              </button>
            )}
          </div>
        </div>
      </div>
      <p className="coplay-hint fc-coplay" aria-hidden="true">
        <span className="coplay-tag">陪玩</span>
        {due
          ? '問號：這位朋友想問他一個學過的字母'
          : read
            ? '小遊戲他自己就能玩；大人在的話，再點書本一起讀一篇新的課文（大人念，不讀也可以）'
            : buddy
              ? '點朋友幾下，它就跳幾下；飯碗、泡泡、枕頭是照顧它（不照顧也沒關係，它不會餓）'
              : '小遊戲可以跟它一起玩；小背包：帶它一起，它就是今天的夥伴'}
      </p>
    </div>
  )
}

/** 點了小背包，飯碗就冒在手指正下方：停一下才收點擊，同一下、連點不會被帶走 */
const JOIN_ARM_MS = 800

function Pillow() {
  return (
    <svg viewBox="0 0 100 80" width="100%" height="100%" aria-hidden="true">
      <path d="M12 14Q50 4 88 14Q96 40 88 66Q50 76 12 66Q4 40 12 14Z" fill="#C9D9EC" stroke="#7D9CC0" strokeWidth={5} strokeLinejoin="round" />
      <path d="M30 34q7 7 14 0M56 34q7 7 14 0" fill="none" stroke="#5B7A9E" strokeWidth={4.5} strokeLinecap="round" />
      <path d="M44 50q6 5 12 0" fill="none" stroke="#5B7A9E" strokeWidth={4} strokeLinecap="round" />
    </svg>
  )
}

/** 小遊戲的按鈕：用這位朋友的樣子畫（記憶：兩張牌；分組：籃子；躲貓貓：樹；排隊：腳印；影子：黑影；複習：問號；詞的組合：書） */
function GameButton({ g, art, seed, tap, onPlay }: { g: FriendGame; art?: string; seed?: number; tap: ReturnType<typeof useTaps>; onPlay: (g: FriendGame) => void }) {
  const icon: Record<FriendGame, string | null> = { flip: null, sort: 'basket', hide: 'evergreen-tree', order: 'footprints', shadow: null, review: 'red-question-mark', 'zh-word': 'open-book' }
  return (
    <button type="button" className={`fc-game is-${g}`} data-game={g} aria-label={LABEL[g]} {...tap(`g:${g}`, () => onPlay(g))}>
      {g === 'flip' && (
        <span className="fc-game-flip" aria-hidden="true">
          <i />
          <i>{art && <ArtSticker art={art} seed={seed ?? 0} />}</i>
        </span>
      )}
      {g === 'shadow' && art && (
        <span className="fc-game-shadow" aria-hidden="true">
          <Emoji name={art} />
        </span>
      )}
      {icon[g] && <Emoji name={icon[g]!} />}
      {g === 'zh-word' && <b className="fc-game-zh">火</b>}
    </button>
  )
}

const LABEL: Record<FriendGame, string> = { flip: '翻翻牌', sort: '幫朋友分組', hide: '誰躲起來了', order: '排朋友的隊', shadow: '影子配對', review: '複習', 'zh-word': '詞的組合' }
