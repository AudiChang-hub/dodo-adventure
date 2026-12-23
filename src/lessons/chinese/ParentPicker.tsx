import { useEffect, useState } from 'react'
import { ZH_TEXTS, pieces, talkFor, type ZhText } from './data'
import { RUNS_PER_TEXT } from './course'
import { doneDays, pickToday, timesByDay } from './progress'
import { zhNext } from '../free/store'
import './parent-picker.css'

/**
 * 家長區「中文課文」（T-210 起每次進去都是還沒上過的下一篇，規則在 ../free/rules.ts 的 nextText）：最上面寫下一次進去是哪一篇。
 * 按「今天上這篇」，今天下一次進去就上那篇，之後回到原本的順序。
 * 中文課是親子共讀（2026-11-03：App 不出聲，大人念）。每一篇看得到課文、紅字、聊一聊的問題、上過幾次。
 */
export function ZhParent() {
  const [done, setDone] = useState<Set<number> | null>(null)
  const [times, setTimes] = useState<Map<number, number>>(new Map())
  const [next, setNext] = useState<Awaited<ReturnType<typeof zhNext>> | null>(null)
  const [open, setOpen] = useState<number | null>(null)

  const load = () => {
    void Promise.all([doneDays(), timesByDay(), zhNext()]).then(([d, n, x]) => {
      setDone(d)
      setTimes(n)
      setNext(x)
    })
  }
  useEffect(load, [])

  const choose = async (day: number | null) => {
    await pickToday(day)
    load()
  }

  if (!done || !next) return <p className="empty">讀取中…</p>
  // 上到的地方為止（下一篇、上過的篇裡最後面的），新的在上面
  const upTo = Math.max(next.day, ...done)
  const list = ZH_TEXTS.filter((t) => t.day <= upTo).reverse()
  const now = ZH_TEXTS.find((t) => t.day === next.day)!

  return (
    <>
      <h2>中文課文</h2>
      <p className="sub">
        中文課是親子共讀：App 不出聲，由你一行一行念給他聽。從首頁或朋友卡的書本進去，每次都是還沒上過的下一篇；中途離開，下次也直接換下一篇。180 篇都上過了才從頭再來。按「今天上這篇」，今天下一次進去就上那篇，之後回到原本的順序。
      </p>
      <div className="card zh-now">
        <div>
          <div className="zh-now-label">下一次進去</div>
          <div className="zh-now-title" data-zh-next={now.day}>
            第 {now.day} 篇〈{now.title}〉
            <small>{next.picked ? '家長挑的' : '照順序'}</small>
          </div>
        </div>
        {next.picked && (
          <button type="button" className="zh-btn ghost" onClick={() => void choose(null)}>
            改回原本那篇
          </button>
        )}
      </div>
      <h3>
        上過 {done.size} 篇
      </h3>
      <ul className="zh-list">
        {list.map((t) => (
          <Row
            key={t.day}
            t={t}
            times={times.get(t.day) ?? 0}
            now={t.day === now.day}
            open={open === t.day}
            onOpen={() => setOpen((o) => (o === t.day ? null : t.day))}
            onPick={() => void choose(t.day)}
          />
        ))}
      </ul>
    </>
  )
}

function Row({ t, times, now, open, onOpen, onPick }: { t: ZhText; times: number; now: boolean; open: boolean; onOpen: () => void; onPick: () => void }) {
  const tk = talkFor(t)
  return (
    <li className={`zh-row${now ? ' now' : ''}`}>
      <button type="button" className="zh-row-head" onClick={onOpen} aria-expanded={open}>
        <span className="zh-day">第 {t.day} 篇</span>
        <span className="zh-name">{t.title}</span>
        <span className="zh-cat">{t.category}</span>
        <span className={`zh-state${times >= RUNS_PER_TEXT ? ' done' : times ? ' some' : ''}`}>{times ? `上過 ${times} 次` : '沒上過'}</span>
      </button>
      {!now && (
        <button type="button" className="zh-btn" onClick={onPick}>
          今天上這篇
        </button>
      )}
      {now && <span className="zh-today">下一次</span>}
      {open && (
        <div className="zh-detail">
          {t.lines.map((l, i) => (
            <p key={i}>{pieces(l).map((p, j) => (p.red ? <b key={j}>{p.text}</b> : <span key={j}>{p.text}</span>))}</p>
          ))}
          <p className="zh-ask-q">
            聊一聊：{tk.q}（答不出來時：「{tk.a}」）
          </p>
          <p className="zh-tip">{t.parentTip}</p>
        </div>
      )}
    </li>
  )
}
