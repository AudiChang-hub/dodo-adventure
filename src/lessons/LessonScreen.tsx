import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { currentRoute, go, parentOf, type Route } from '../lib/nav'
import { friendByKey } from '../lib/achievements'
import { ArtSticker } from '../ui/StickerArt'
import { LESSONS } from '.'
import { openFree, type Opened } from './free/store'
import { finishRun, startRun } from '../lib/lesson-log'
import { holdBedtime } from '../lib/session'
import { sfx } from '../lib/audio'
import './friend/friend.css'

/** 上完停多久才離開（讓他看一眼做完的樣子） */
const LEAVE_MS = 900

/**
 * App 的 lesson 路由，孩子端有兩條路進來：
 * - free：首頁的三個入口（T-210），隨時能點，每次內容都換，上完回首頁。記在自己的 lesson.free.log，不算今天的朋友上完了、不開遊戲角。
 * - via：從朋友卡或認識完新朋友點書本，「和大人一起讀」中文課文（也是每次換一篇）。上完直接回那位朋友的朋友卡，他在角落陪著讀（規劃 A4）。
 * 兩個都沒有（檢查腳本直接打開一堂課）：上每天的課，上完回首頁。
 * - 不出下課畫面、不敲貼紙蛋（每天的蛋在首頁，不看表現）、不說晚安（一天一次，家長 2026-12-22 第 4、5 題）。
 *   以前每堂的晚安道別（LessonBye）、下課挑貼紙、「現在去做」2026-12-22 跟著三扇課門的首頁一起拿掉。
 * - 英文、數學兩段在「認識新朋友」裡上（friend/FriendMeet.tsx），不走這條路由。
 * - 每一堂記開始、上完（lib/lesson-log.ts），家長區的下一步準備度算中途離開用。
 * - 每天的時間到了，不在一堂課的中間打斷（準則 TIME-2）：整堂課擋著睡覺畫面（holdBedtime）。
 */
export function LessonScreen({ r }: { r: Extract<Route, { name: 'lesson' }> }) {
  const { subject, via, free } = r
  const { Lesson } = LESSONS[subject]
  /** 這一堂挑好的內容（free、via）；還在挑是 null */
  const [open, setOpen] = useState<Opened | null>(null)
  const each = !!free || !!via
  const done = useRef(false)
  const run = useRef<Promise<number> | null>(null)

  useEffect(() => {
    if (!free) run.current = startRun(subject).catch(() => 0)
    if (!each) return
    let on = true
    void openFree(r, subject, !!free).then(
      (x) => on && setOpen(x),
      // 挑不出來（課文載不進來）：回上一層，不停在空白畫面
      () => on && leaveLesson(),
    )
    return () => {
      on = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => holdBedtime(), [])

  const onDone = () => {
    if (done.current) return
    done.current = true
    void run.current?.then((start) => {
      if (start) void finishRun(start)
    })
    void open?.finish()
    sfx.done()
    window.setTimeout(() => go(via ? { name: 'friend-card', key: via } : { name: 'home' }, { back: true }), LEAVE_MS)
  }

  return (
    <>
      {each && !open ? <div className="screen" /> : <Lesson onDone={onDone} free={open?.mode} />}
      {via && <ReadBuddy k={via} />}
    </>
  )
}

/** 離開這一堂（課裡自己的返回，例如 games/Shell 的 onExit）：跟返回手勢一樣回上一層（和大人一起讀 → 那張朋友卡；認識新朋友 → 首頁） */
export const leaveLesson = () => go(parentOf(currentRoute()) ?? { name: 'home' }, { back: true })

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
