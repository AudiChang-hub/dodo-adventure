import { useEffect, useId, useState } from 'react'
import { DEFAULT_EN, DEFAULT_ZH, EN_MAX, ZH_MAX, cleanEn, cleanZh, saveChildName, skipChildName, useChildName } from '../../lib/child-name'
import './child-name.css'

/**
 * 孩子的稱呼（T-176）：只存在這台裝置，不上傳、不進打包。
 * - first：家長第一次進家長區時擺在最上面，可以填，也可以先跳過（之後在「設定與同步」改）。
 * - 設定與同步裡的那一張：隨時可以改。
 * 語音是預先產生的，一律叫孩子 buddy；這裡填的名字只用在家長區的文字、和新帳號英文課的字母順序。
 */
export function ChildNameCard({ first = false }: { first?: boolean }) {
  const saved = useChildName()
  const [zh, setZh] = useState(saved.zh)
  const [en, setEn] = useState(saved.en)
  const [done, setDone] = useState(false)
  const id = useId()
  useEffect(() => {
    setZh(saved.zh)
    setEn(saved.en)
  }, [saved.zh, saved.en])

  const dirty = cleanZh(zh) !== saved.zh || cleanEn(en) !== saved.en
  const save = (e: React.FormEvent) => {
    e.preventDefault()
    saveChildName({ zh, en })
    setDone(true)
  }

  return (
    <form className={`card name-card${first ? ' is-first' : ''}`} data-setting="childName" onSubmit={save} aria-labelledby={`${id}-h`}>
      <h3 id={`${id}-h`}>{first ? '先認識一下孩子' : '孩子的稱呼'}</h3>
      <p className="name-note">
        {first ? '家長區的說明會用這個稱呼。' : ''}
        名字只存在這台裝置，不會上傳到雲端，也不會放進公開的網站。恐龍的語音一律叫孩子「buddy」，不念名字。
      </p>
      <div className="name-fields">
        <label className="name-field">
          <span>中文稱呼</span>
          <input
            type="text"
            lang="zh-Hant"
            autoComplete="off"
            maxLength={ZH_MAX}
            value={zh}
            placeholder={DEFAULT_ZH}
            onChange={(e) => {
              setZh(e.target.value)
              setDone(false)
            }}
          />
        </label>
        <label className="name-field">
          <span>英文名字</span>
          <input
            type="text"
            lang="en"
            autoComplete="off"
            autoCapitalize="words"
            spellCheck={false}
            maxLength={EN_MAX}
            value={en}
            placeholder={DEFAULT_EN}
            onChange={(e) => {
              setEn(e.target.value)
              setDone(false)
            }}
          />
        </label>
      </div>
      <p className="name-hint">英文名字裡的字母，英文課會先上（只影響還沒開始上英文課的時候）。都可以空著，空著就叫「{DEFAULT_ZH}」。</p>
      <div className="name-actions">
        <button type="submit" className="btn primary" disabled={!first && !dirty}>
          {first ? '好了' : '儲存'}
        </button>
        {first && (
          <button type="button" className="btn" onClick={skipChildName}>
            先跳過
          </button>
        )}
        <span className="name-saved" role="status">
          {done && !dirty ? '已儲存在這台裝置' : ''}
        </span>
      </div>
    </form>
  )
}
