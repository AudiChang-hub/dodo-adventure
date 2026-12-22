import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { StickerPicker } from '../ui/StickerPicker'
import { overlay } from '../ui/motion'
import { currentRoute, go, useBack } from '../lib/nav'
import { friendByKey, lessonDone } from '../lib/achievements'
import { ArtSticker } from '../ui/StickerArt'
import { LESSONS } from '.'
import type { Subject } from './types'
import { extensionFor } from './extension'
import { didLineFor } from './did-line'
import { LessonBye } from './LessonBye'
import { BackButton } from '../ui/Back'
import { HomeIcon } from '../games/Shell'
import { finishRun, lessonRuns, startRun } from '../lib/lesson-log'
import { endsLessons, markOpenAnnounced } from '../lib/play-gate'
import { today } from '../lib/db'
import { holdBedtime, isTimeUp } from '../lib/session'
import { takeResumeEnd } from './resume-end'
import { isSpeaking, say, sfx, stopSpeech } from '../lib/audio'
import '../ui/celebrate.css'
import '../games/coplay.css'
import './lessons.css'
import './friend/friend.css'

/**
 * T-118（家長：課程會自己突然結束，孩子覺得「怎麼不見了」）：
 * - 下課畫面不會自己離開：沒有貼紙的那堂直接是晚安道別（LessonBye：點恐龍說晚安、恐龍睡著、點房子才回首頁）；
 *   有貼紙的那堂敲開恐龍蛋、挑完貼紙，貼進貼紙本後直接來到晚安道別（T-184 S2：以前要再點「下一步」的大箭頭）。以前 20 秒（挑貼紙 90 秒）沒碰就自己回首頁。
 * - 今天最後一堂（三堂都上完了，T-184 G1）：下課不說晚安，恐龍說 Play time!、旁邊是遊戲角的大門，點一下直接進遊戲選單（LessonBye 的 play）。
 * - 每天的時間到了，不在一堂課的中間打斷（準則 TIME-2）：整堂課（含下課畫面）擋著睡覺畫面（holdBedtime）。
 *   以前只有數學、中文課（games/Shell）擋著，英文課上到一半就被換成睡覺畫面。
 *   時間到的那一天，晚安道別的房子換成月亮，點了直接去睡覺畫面；陪玩小字先告訴大人「今天的時間到了」。
 *   放著不管超過上限 6 分鐘（lib/session 的 GRACE_MAX_SEC）照舊會結束，避免平板被丟著一直計時。
 *
 * App 的 lesson 路由：把一堂課放上來。課叫 onDone（上完了）→ 有時候挑一張貼紙、大部分是安靜的下課畫面 → 回首頁。
 * 貼紙不是每堂都有（A7，2026-11-03 家長決定）：平均每 3～4 堂一次、不固定、事先不說（lib/lesson-sticker.ts）；
 * 沒有貼紙的那堂是 LessonBye（晚安道別）。課自己的稱讚、再見兩種都一樣。
 * 兩種下課畫面都給大人一句「現在去做」（lessons/extension.ts：跟今天內容有關、離開螢幕去做的事）。
 * 每一堂記開始、上完（lib/lesson-log.ts），家長區的下一步準備度算中途離開用。
 * 下課畫面按返回（Android 的返回手勢）也回首頁；挑貼紙時按返回，貼紙留著下次有貼紙時再挑（StickerPicker 的「等一下再選」一樣）。
 * 課自己的返回鍵照路由回上一層（首頁），不用另外處理。
 * 上完了、還沒說完晚安就離開，同一天回來（英文課，T-122）：課先叫 resumeEnd() 再叫 onDone，直接回到晚安道別，
 * 不再算一堂（T-125：以前又算一次，貼紙的間隔剛好到了就變成挑貼紙）。貼紙沒挑完就離開的，貼紙照舊留著下次再挑。
 * 下課畫面的遮罩蓋住課自己左上角的房子（看起來變淡、點不到，AI 小男生盲測三次都碰到，T-99）：
 * 遮罩上同一個位置再放一顆房子，一出現就點得動（準則 NAV-1、NAV-7：看得到的返回鍵一定點得動、永遠在最上層）。
 * 晚安道別還沒說完就按返回（T-143，盲測 9231aa6：像被丟回首頁）：照樣一步回首頁，回到首頁後這堂課的恐龍說一聲
 * Bye-bye, 名字! See you soon!（莫莫不出聲，輕輕一聲音效）。同一天再進來照舊回到晚安道別（T-122）。
 */
/** 回到首頁的再見說完，字幕再留多久才收（毫秒） */
const BYE_CAPTION_HOLD_MS = 1500

/**
 * via（T-203 恐龍朋友圖鑑）：從朋友卡（或認識完新朋友）進來的「和大人一起讀」。上完直接回那張朋友卡：
 * 不出下課畫面、不敲貼紙蛋（每天的蛋已經在首頁，不看表現）、不說晚安（一天一次，家長 2026-12-22 第 4、5 題）；
 * 今天的朋友在角落陪著讀（規劃 A4：插圖裡有這位朋友）。
 */
export function LessonScreen({ subject, via }: { subject: Subject; via?: string }) {
  const { Lesson, host } = LESSONS[subject]
  /** 下課：挑貼紙（pick）或安靜的下課畫面（bye） */
  const [end, setEnd] = useState<'pick' | 'bye' | null>(null)
  const [next, setNext] = useState<string | null>(null)
  /** 敲蛋前恐龍說他這堂做了什麼（T-184 S2）：下課時讀今天的進度 */
  const [did, setDid] = useState<string | undefined>(undefined)
  /** 晚安道別：恐龍睡著了（陪玩小字從「請他跟恐龍說晚安」換成「現在去做」） */
  const [asleep, setAsleep] = useState(false)
  /** 今天的時間到了（下課時看一次） */
  const [timeUp, setTimeUp] = useState(false)
  /** 這一堂上完，今天三堂都上完了（T-184 G1）：下課不說晚安，恐龍說 Play time!、旁邊是遊戲角的大門。進這一堂時讀一次 */
  const lastOne = useRef(false)
  const done = useRef(false)
  const run = useRef<Promise<number> | null>(null)
  const home = () => go({ name: 'home' })
  /** 晚安道別還沒說完就離開：離開以後說再見（T-143） */
  const unsaid = useRef(false)
  const leave = () => {
    if (end === 'bye' && !asleep && !lastOne.current) unsaid.current = true
    home()
  }
  /** 點了遊戲角的大門：直接進遊戲選單（首頁那一句 Play corner is open! 就不用再說了） */
  const toCorner = () => {
    void markOpenAnnounced()
    go({ name: 'logic' })
  }

  // 離開這一堂（整個畫面收掉）以後才說：換畫面時 App、課自己都會 stopSpeech，在這之前說會被切掉
  useEffect(
    () => () => {
      if (!unsaid.current) return
      window.setTimeout(async () => {
        if (host === 'momo') return sfx.chime(2)
        await say(`bye.leave.${host}`)
        // 首頁不是上課，字幕不常駐：說完留一下再收（跟首頁介紹一樣，T-140⑤）；沒有別的話在說才收
        await new Promise((r) => setTimeout(r, BYE_CAPTION_HOLD_MS))
        if (currentRoute().name === 'home' && !isSpeaking()) stopSpeech()
      }, 0)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  useEffect(() => {
    run.current = startRun(subject).catch(() => 0)
    let on = true
    void lessonRuns()
      .then((runs) => {
        if (on) lastOne.current = endsLessons(runs, subject, today())
      })
      .catch(() => {})
    return () => {
      on = false
    }
  }, [subject])

  // 整堂課（含下課畫面）擋著睡覺畫面：時間到了等他道別完才去（T-118、準則 TIME-2）
  useEffect(() => holdBedtime(), [])

  const onDone = () => {
    const again = takeResumeEnd()
    if (done.current) return
    done.current = true
    if (via) {
      void run.current?.then((start) => {
        if (start) void finishRun(start)
      })
      sfx.done()
      window.setTimeout(() => go({ name: 'friend-card', key: via }, { back: true }), 900)
      return
    }
    setTimeUp(isTimeUp())
    // 回到還沒說完的晚安道別（T-125）：這一堂上完時已經算過，不再算一次、也不會變成挑貼紙
    const sticker = !again && lessonDone()
    void run.current?.then((start) => {
      if (start) void finishRun(start)
    })
    void extensionFor(subject).then(setNext)
    if (!sticker) return setEnd('bye')
    // 有貼紙：先讀他這堂做了什麼（很快；最多等 400 毫秒，讀不到就說通用的一句）
    void Promise.race([didLineFor(subject), new Promise<undefined>((r) => window.setTimeout(() => r(undefined), 400))]).then((k) => {
      setDid(k)
      setEnd('pick')
    })
  }

  useBack(() => {
    if (!end) return false
    leave()
  })

  return (
    <>
      <Lesson onDone={onDone} />
      {via && <ReadBuddy k={via} />}
      <AnimatePresence>
        {end && (
          <motion.div key="end" className="cheer-scrim" variants={overlay} initial="initial" animate="enter">
            {end === 'pick' ? (
              // 挑完貼紙（或等一下再選）：接著跟恐龍說晚安（T-118）
              <StickerPicker
                did={did}
                onDone={() => {
                  setTimeUp(isTimeUp())
                  setEnd('bye')
                }}
              />
            ) : (
              <LessonBye host={host} timeUp={timeUp} play={lastOne.current} onPlay={toCorner} onAsleep={() => setAsleep(true)} onDone={timeUp ? () => go({ name: 'bedtime' }) : home} />
            )}
            {/* 左上角的房子：跟課裡的返回鍵同一個位置；挑貼紙時點它跟按返回一樣，貼紙留著下次再挑 */}
            <div className={`lesson-end-back${subject === 'english' ? ' is-en' : ''}`}>
              <BackButton label="回首頁" onTap={leave}>
                <HomeIcon />
              </BackButton>
            </div>
            {end === 'bye' && !asleep ? (
              // 晚安道別之前：告訴大人現在要做什麼（時間到的那一天先預告）
              <p className="coplay-hint lesson-next" aria-hidden="true">
                <span className="coplay-tag">陪玩</span>
                {timeUp
                  ? '今天的時間到了。請他點恐龍說晚安，恐龍睡著後點月亮，就是睡覺畫面。'
                  : lastOne.current
                    ? '三堂課都上完了！請他點恐龍旁邊的圓窗，直接去遊戲角；不想玩就點左上角的房子回首頁。'
                    : '下課了。請他點恐龍說晚安，恐龍睡著後再點房子回首頁。'}
              </p>
            ) : (
              next && (
                // 給大人看的一句：跟陪玩小字同一個位置、同一種樣子（孩子不識字，不搶眼、不接收點擊）
                <p className="coplay-hint lesson-next" aria-hidden="true">
                  <span className="coplay-tag">現在去做</span>
                  {next.replace(/^現在去做：/, '')}
                </p>
              )
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}

/** 離開這一堂（課裡自己的「回首頁」，例如 games/Shell 的 onExit）：跟返回鍵一樣回首頁 */
export const leaveLesson = () => go({ name: 'home' }, { back: true })

/** 和大人一起讀的時候，朋友在角落陪著（點了只跳一下、不出聲：中文課 App 不出聲） */
function ReadBuddy({ k }: { k: string }) {
  const s = friendByKey(k)
  const [hop, setHop] = useState(0)
  if (!s?.def.art) return null
  return (
    <button type="button" className="zh-buddy" data-buddy="" aria-label="今天的朋友" onPointerDown={() => setHop((h) => h + 1)}>
      <motion.span key={hop} style={{ display: 'block', width: '100%', height: '100%' }} animate={hop ? { rotate: [0, -10, 8, -4, 0] } : {}} transition={{ duration: 0.5 }}>
        <ArtSticker art={s.def.art} seed={s.def.seed ?? 0} fx={s.def.fx === 1} />
      </motion.span>
    </button>
  )
}
