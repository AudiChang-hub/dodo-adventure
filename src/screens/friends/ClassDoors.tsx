import { DinoArt, DINO_BOX } from '../../art/Dino'
import { currentRoute, go } from '../../lib/nav'
import { sfx } from '../../lib/audio'
import type { useTaps } from '../../ui/tap'
import type { Subject } from '../../lessons/types'
import type { Speaker } from '../../content/lines'

/** 守門的恐龍跟課裡帶課的同一隻；下面是那一科的樣子（字母、數字、打開的書），不識字也認得 */
const DOORS: { subject: Subject; who: Speaker; name: string }[] = [
  { subject: 'chinese', who: 'momo', name: '中文' },
  { subject: 'english', who: 'dodo', name: '英文' },
  { subject: 'math', who: 'bobo', name: '數字' },
]

function Sign({ subject }: { subject: Subject }) {
  if (subject === 'english') return <>Aa</>
  if (subject === 'math') return <>123</>
  return (
    <svg viewBox="0 0 64 40" aria-hidden="true">
      <path d="M32 8C25 3 14 2 4 4v29c10-2 21-1 28 4 7-5 18-6 28-4V4C50 2 39 3 32 8z" fill="#fbf8f2" stroke="currentColor" strokeWidth="3.6" strokeLinejoin="round" />
      <path d="M32 8v29M11 13c5-.6 9 0 13 1.8M11 22c5-.6 9 0 13 1.8M53 13c-5-.6-9 0-13 1.8M53 22c-5-.6-9 0-13 1.8" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
    </svg>
  )
}

/**
 * 首頁的三個入口：中文、英文、數字（T-210，家長 2026-12-23 選方案 A）。隨時能點，不用先認識今天的朋友；
 * 每次點進去內容都換（lessons/free/），所以門上不寫今天是什麼、也沒有進度。
 */
export function ClassDoors({ tap }: { tap: ReturnType<typeof useTaps> }) {
  return (
    <nav className="fh-class" aria-label="上課">
      {DOORS.map(({ subject, who, name }) => {
        const { w, h } = DINO_BOX[who]
        return (
          <button
            key={subject}
            type="button"
            className="fh-class-door"
            data-class={subject}
            aria-label={name}
            {...tap(`class-${subject}`, () => {
              // 兩根手指同時按兩個入口（T-211）：第一下已經離開首頁了，第二下不算，不然兩堂都算用掉
              if (currentRoute().name !== 'home') return
              sfx.pop()
              go({ name: 'lesson', subject, free: Date.now() })
            })}
          >
            <svg className="fh-class-dino" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
              <DinoArt who={who} mood="idle" still />
            </svg>
            <span className="fh-class-sign" aria-hidden="true">
              <Sign subject={subject} />
            </span>
          </button>
        )
      })}
    </nav>
  )
}
