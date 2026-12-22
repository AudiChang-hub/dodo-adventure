import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { BackButton } from '../../ui/Back'
import { HomeIcon } from '../../games/Shell'
import { Sticker, ArtSticker } from '../../ui/StickerArt'
import { Emoji } from '../../art/Emoji'
import { useTaps } from '../../ui/tap'
import { go, type FriendGame } from '../../lib/nav'
import { say, sfx, stopSpeech } from '../../lib/audio'
import { getKV, today } from '../../lib/db'
import { friendByKey, friendDates } from '../../lib/achievements'
import { ASK_KEY, loadStamps, reviewDue, stampOf, todayFriend, type FriendToday, type Stamp } from '../../lib/friend-dex'
import { cardGames } from '../../lib/friend-games'
import { friendStage4 } from '../../lessons/friend/stage4'
import '../../games/coplay.css'
import './friends.css'

/**
 * 朋友卡（T-203 A3／A4）：前面是朋友（點了跳一下、念名字），旁邊是「跟這位朋友學會的」印章（只畫蓋了的，沒有空格），
 * 下面是今天可以一起玩的 3 個小遊戲（每位朋友每天一組，lib/friend-games.ts 的 cardGames）。
 * - 蓋過字母的舊朋友，隔 1、3、7 天會冒出一個問號：點了出來問一題（C 在哪裡？），複習學過的字母。
 * - 今天的新朋友認識完了：多一本書，和大人一起讀今天的課文（中文課，大人念）。
 * - 中文的 4 歲內容開了：多一個「詞的組合」（大人念）。
 */
export function FriendCard({ k }: { k: string }) {
  const s = friendByKey(k)
  const [stamp, setStamp] = useState<Stamp | null>(null)
  const [games, setGames] = useState<FriendGame[]>([])
  const [due, setDue] = useState(false)
  const [mine, setMine] = useState<FriendToday | null>(null)
  const [hop, setHop] = useState(0)
  const tap = useTaps()
  const still = useReducedMotion()
  const live = useRef(true)

  useEffect(() => {
    live.current = true
    void (async () => {
      const d = today()
      const [all, s4, t, asks] = await Promise.all([loadStamps(), friendStage4(), todayFriend(), getKV<Record<string, number>>(ASK_KEY, {}).catch(() => ({}) as Record<string, number>)])
      if (!live.current) return
      const st = stampOf(all, k)
      setStamp(st)
      setGames(cardGames(k, d, s4.zh))
      setMine(t && t.id === k ? t : null)
      setDue(reviewDue(st, friendDates()[k] ?? d, d, asks[k] ?? 0))
    })()
    void say('fd.card.hi')
    return () => {
      live.current = false
      stopSpeech()
    }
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

  const poke = () => {
    setHop((h) => h + 1)
    sfx.pop()
    void say(...s.def.lines)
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
        <button type="button" className="fc-friend" aria-label={s.def.zh} {...tap('friend', poke)}>
          <motion.span key={hop} className="fc-friend-art" animate={hop && !still ? { rotate: [0, -9, 8, -4, 0], scale: [1, 1.1, 1] } : {}} transition={{ duration: 0.55 }}>
            <Sticker def={s.def} />
          </motion.span>
          {due && (
            // 舊朋友想問一題複習：一個問號泡泡（點朋友不會出題，點問號才會，第一下永遠純玩）
            <span className="fc-ask-dot" aria-hidden="true">
              <Emoji name="red-question-mark" />
            </span>
          )}
        </button>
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
        </div>
      </div>
      <p className="coplay-hint fc-coplay" aria-hidden="true">
        <span className="coplay-tag">陪玩</span>
        {due
          ? '問號：這位朋友想問他一個學過的字母'
          : read
            ? '小遊戲他自己就能玩；大人在的話，再點書本一起讀今天的課文（大人念，不讀也可以）'
            : '下面是可以跟這位朋友一起玩的小遊戲；點朋友會念它的名字'}
      </p>
    </div>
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
