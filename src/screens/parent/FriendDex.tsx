import { useEffect, useMemo, useState } from 'react'
import { getKV } from '../../lib/db'
import { STATE_NAME, conceptReport, type ConceptState } from '../../lib/concept'
import { useChecks } from '../../lib/parent-check'
import { friendByKey, friendDates } from '../../lib/achievements'
import { ASK_KEY, loadStamps, todayFriend, type Stamps } from '../../lib/friend-dex'
import { Sticker } from '../../ui/StickerArt'
import { allPals, currentBuddy, loadPals } from '../../lib/pals-store'
import { GROW_AT, STAGE_ZH, palOf, type Pals } from '../../lib/pals'
import { friendRows } from './friend-dex-rows'
import type { ParentData } from './data'
import './friend-dex.css'

/** 每個狀態的記號（不只靠顏色，DISPLAY-2；跟「新的熟練」同一套） */
const MARK: Record<ConceptState, string> = { none: '–', seen: '·', practice: '○', almost: '◐', mastered: '✓' }

/**
 * 家長區「朋友圖鑑」（T-203 A4，規劃第五節）：每位朋友帶了哪個字母、數字，學會了沒。
 * 熟練照新的熟練規則（lib/concept.ts），跟「總覽」的試算同一套；這頁只是換成照朋友排。
 * 印章和朋友只存在這台平板（kv），看雲端資料時照樣讀這台的。
 */
export function FriendDex({ d }: { d: ParentData }) {
  const checks = useChecks()
  const [raw, setRaw] = useState<{ stamps: Stamps; asks: Record<string, number>; today?: string; pals: Pals; buddy: string | null } | null>(null)

  useEffect(() => {
    let live = true
    void Promise.all([loadStamps(), getKV<Record<string, number>>(ASK_KEY, {}).catch(() => ({}) as Record<string, number>), todayFriend(), loadPals()]).then(([stamps, asks, t]) => {
      if (live) setRaw({ stamps, asks, today: t?.id, pals: allPals(), buddy: currentBuddy() })
    })
    return () => {
      live = false
    }
  }, [])

  const rows = useMemo(() => {
    if (!raw) return null
    const views = conceptReport(d.attempts, checks).flatMap((g) => g.items)
    const dates = friendDates()
    return friendRows(raw.stamps, dates, views, raw.asks, raw.today, Object.keys(raw.pals).filter((k) => k in dates))
  }, [raw, d.attempts, checks])

  if (!rows) return <p className="empty">讀取中…</p>
  return (
    <section className="card fdx" aria-labelledby="fdx-title">
      <h3 id="fdx-title">朋友圖鑑</h3>
      <p className="sub">
        每天孵一位恐龍朋友，朋友帶著那天的字母和數字。這裡看每位朋友帶來的，照「新的熟練」的規則現在學到哪了。
        朋友是每天都會有的，不看答對幾題；熟練要另外看。
        一起學、一起玩、照顧它都算陪伴（一天最多 3 次，答對答錯都一樣），滿 {GROW_AT[0]} 次變小朋友、滿 {GROW_AT[1]} 次變大朋友，隔天打開才看到。孩子的畫面上沒有這些數字。
      </p>
      {d.source === 'cloud' && <p className="sub fdx-note">朋友和印章只存在這台平板，下面是這台的紀錄；熟練用的是雲端的作答。</p>}
      <ul className="fdx-legend" aria-label="記號的意思">
        {(['mastered', 'almost', 'practice', 'seen', 'none'] as const).map((s) => (
          <li key={s} className={`is-${s}`}>
            <span aria-hidden="true">{MARK[s]}</span>
            {STATE_NAME[s]}
          </li>
        ))}
      </ul>
      {rows.length === 0 ? (
        <p className="empty">還沒有朋友。首頁的蛋敲三下就會孵出今天的朋友。</p>
      ) : (
        <ol className="fdx-list">
          {rows.map((r) => {
            const s = friendByKey(r.key)
            const p = palOf(raw?.pals, r.key)
            return (
              <li key={r.key} className="fdx-row">
                <span className="fdx-pic" aria-hidden="true">
                  {s && <Sticker def={s.def} />}
                </span>
                <div className="fdx-who">
                  <b>{s?.def.zh ?? '（朋友）'}</b>
                  <span className="fdx-date">{r.date ? `${r.date.slice(5).replace('-', '/')} 認識` : ''}</span>
                  <span className="fdx-date" data-pal-stage={p.shownStage}>
                    {STAGE_ZH[p.shownStage]}・陪伴 {p.together} 次{raw?.buddy === r.key ? '・今天的夥伴' : ''}
                  </span>
                </div>
                <div className="fdx-marks">
                  {r.letters.length === 0 && r.nums.length === 0 && <span className="fdx-none">{r.key === raw?.today ? '還沒認識完（沒有印章）' : '以前的朋友（沒有帶字母、數字）'}</span>}
                  {r.letters.map((x) => (
                    <span key={x.L} className={`fdx-chip is-${x.state}`}>
                      <span className="fdx-big">{x.L}</span>
                      <span className="fdx-state">
                        <span aria-hidden="true">{MARK[x.state]}</span>
                        {STATE_NAME[x.state]}
                      </span>
                    </span>
                  ))}
                  {r.nums.map((x) => (
                    <span key={x.n} className="fdx-chip is-num">
                      <span className="fdx-big">{x.n}</span>
                      <span className="fdx-state">
                        數量 <span aria-hidden="true">{MARK[x.qty]}</span>
                        {STATE_NAME[x.qty]}・樣子 <span aria-hidden="true">{MARK[x.num]}</span>
                        {STATE_NAME[x.num]}
                      </span>
                    </span>
                  ))}
                </div>
                <div className="fdx-extra">
                  {r.games > 0 && <span>小遊戲玩過 {r.games} 種</span>}
                  {r.asks > 0 && <span>複習問過 {r.asks} 次</span>}
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
