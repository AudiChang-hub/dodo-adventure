import { useEffect, useState } from 'react'
import { freeRuns, type FreeRun } from '../../lessons/free/store'

const SHOW = 12
const NAME = { english: '英文', math: '數字', chinese: '中文' } as const
const what = (r: FreeRun) => (r.subject === 'english' ? `字母 ${r.what}` : r.subject === 'math' ? `數字 ${r.what}` : `第 ${r.what} 篇`)
const time = (ts: number) => {
  const d = new Date(ts)
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** 總覽：最近從首頁三個入口上的課（T-210）。只給家長看上了什麼，不算次數、不比較 */
export function FreeLessons() {
  const [runs, setRuns] = useState<FreeRun[]>([])
  useEffect(() => {
    void freeRuns().then(setRuns)
  }, [])
  return (
    <div className="card" data-free-lessons="">
      <h3>從首頁點進去的課</h3>
      <p className="sub">中文、英文、數字每次點進去內容都不同，跟今天的朋友分開算；中途離開，下次也是換新的。</p>
      {runs.length ? (
        <table>
          <tbody>
            {[...runs]
              .reverse()
              .slice(0, SHOW)
              .map((r) => (
                <tr key={r.start}>
                  <td>
                    {r.date.slice(5).replace('-', '/')} {time(r.start)}
                  </td>
                  <td>{NAME[r.subject]}</td>
                  <td>{what(r)}</td>
                  <td>{r.done ? '上完' : '中途離開'}</td>
                </tr>
              ))}
          </tbody>
        </table>
      ) : (
        <p className="empty">還沒有。</p>
      )}
    </div>
  )
}
