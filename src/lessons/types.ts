// 三堂課的共用介面（給 App.tsx、Home.tsx 和三個課的資料夾用）。這個檔定好就不改：三堂課各自只改自己的資料夾。
import type { JSX } from 'react'
import type { Speaker } from '../content/lines'
import type { Picker } from '../lib/variety'
import type { ZhFree } from './chinese/free'
import type { Lesson as MathPlan } from './math/plan'

export type Subject = 'english' | 'chinese' | 'math'

export const SUBJECTS: readonly Subject[] = ['english', 'chinese', 'math']

/** 每一課的名字和守門的恐龍（首頁的門、佔位畫面用；登記表 ./index.ts 再接上每一課的元件） */
export const INFO: Record<Subject, { title: string; host: Speaker }> = {
  english: { title: '英文字母', host: 'dodo' },
  chinese: { title: '中文課文', host: 'momo' },
  math: { title: '數學數字', host: 'bobo' },
}

export interface LessonProps {
  /** 上完一堂：停一下再回朋友卡或首頁（App 的 LessonScreen 處理）。只叫一次；叫第二次不會再算一堂 */
  onDone: () => void
  /**
   * 恐龍朋友圖鑑的「認識新朋友」（T-203，src/lessons/friend/）：英文、數學課變成認識朋友的一段。
   * 有給的時候：英文的代表字只念一個（word：朋友本身）；
   * 今天已經上完的那一科直接 onDone（不進字母遊戲時間）。玩一玩、做出來、描字、熟練判斷都照舊。
   */
  friend?: FriendMode
  /**
   * 每次進來都換的一堂（T-210）：首頁的三個入口，和朋友卡、認識完朋友後的中文「一起讀」。
   * 內容進來之前就挑好了（./free/store.ts）；每一段跟平常一樣，但不讀寫每天的課的進度。
   */
  free?: FreeMode
}

export interface FreeMode {
  /** 這一堂的玩法：每進來一次換一種 */
  pick: Picker
  /** 上哪個字母；字母迷宮的大小（入口自己記） */
  english?: { L: string; mz: number; saveMz: (mz: number) => void }
  /** 上哪個數字；firm：1～5 熟練了 */
  math?: { lesson: MathPlan; firm: boolean }
  chinese?: ZhFree
}

export interface FriendMode {
  /** 朋友就是這個代表字（英文課的單字只念它；不是今天字母的字就照原本的第一個） */
  word?: string
  /** 朋友的字母（孵蛋時定的）：從入口先上過別的字母，今天的字母也不會跟著換 */
  letter?: string
}

export type Lesson = (props: LessonProps) => JSX.Element

export interface LessonDef {
  subject: Subject
  /** 首頁大門上的字（給大人看；孩子看門上的圖和恐龍） */
  title: string
  /** 守這個門的恐龍：門上站的、課裡說話的 */
  host: Speaker
  Lesson: Lesson
}
