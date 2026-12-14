import { useEffect, useState } from 'react'
import { updateSettings, useSettings } from '../../lib/settings'
import { BOOK_MAX, parseBook } from '../../lessons/chinese/book'

/** 輸入框跟家長區的下拉選單同一個樣子（parent.css 的 .parent select） */
const INPUT: React.CSSProperties = {
  height: 40,
  width: 240,
  maxWidth: '100%',
  padding: '0 10px',
  borderRadius: 10,
  border: '1px solid var(--paper-edge)',
  background: 'var(--card)',
  font: 'inherit',
  fontSize: 18,
  letterSpacing: '0.12em',
}

/**
 * 設定頁的一張卡：中文課「這週課本的字」（T-174 A3，設計稿第四節、第十一節第 4 題）。選填，最多 8 個。
 * 有填、而且有字形資料的字，找一樣的字優先拿來當要找的字（lessons/chinese/steps.ts）；沒有字形資料的略過，這裡列出來給家長知道。
 * 打完離開輸入框（或按 Enter）才存：中文輸入法選字的時候不會一個注音一個注音地存。
 */
export function ZhBookCard({ onChanged }: { onChanged: () => void }) {
  const s = useSettings()
  const saved = parseBook(s.zhBook).join('')
  const [draft, setDraft] = useState(saved)
  const [missing, setMissing] = useState<string[]>([])
  useEffect(() => setDraft(saved), [saved])
  // 字形資料只有中文課用得到：要看的時候才載（家長區打開不用多下載）
  useEffect(() => {
    let on = true
    if (!saved) return void setMissing([])
    void import('../../lessons/chinese/match').then((m) => on && setMissing([...saved].filter((c) => !m.hasGlyph(c))))
    return () => {
      on = false
    }
  }, [saved])
  const save = (v: string) => {
    const next = parseBook(v)
    setDraft(next.join(''))
    if (next.join('') === saved) return
    void updateSettings({ zhBook: next })
    onChanged()
  }
  return (
    <div className="card" data-setting="zhBook">
      <h3>中文課：這週課本的字</h3>
      <div className="field">
        <div>這週課本的字</div>
        <div>
          <input
            type="text"
            lang="zh-Hant"
            value={draft}
            placeholder="例如：上下大小"
            aria-label="這週課本的字"
            style={INPUT}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={(e) => save(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur()
            }}
          />
          {saved && (
            <button type="button" className="btn" style={{ marginLeft: 8 }} onClick={() => save('')}>
              清除
            </button>
          )}
        </div>
        <div className="hint">
          選填，最多 {BOOK_MAX} 個字（只留國字，重複的、多的不算）。填了以後，中文課的「找一樣的字」先用這些字當要找的字；一樣不念、不問是什麼字，只比字的樣子。換週時記得換成新的字，不填就照課文的紅字出。
          {missing.length > 0 && ` 「${missing.join('、')}」還沒有字形資料，先不會出現。`}
        </div>
      </div>
    </div>
  )
}
