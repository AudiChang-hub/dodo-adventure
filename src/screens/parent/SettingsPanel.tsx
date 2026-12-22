import { SCHOOL_DEFAULT, schoolLettersOf, updateSettings, useSettings, type Settings } from '../../lib/settings'
import { useSync, signIn, signOut, syncNow, syncConfigured } from '../../lib/sync'
import { setVolume } from '../../lib/audio'
import { useInstall, promptInstall } from '../../lib/install'
import { useEffect, useState } from 'react'
import { useUpdateStatus, checkForUpdate, forceUpdate, APP_VERSION, BUILD_TIME, type UpdateStatus } from '../../lib/update'
import { useAudioCache } from '../../lib/audio-cache'
import { minutesUsedToday } from '../../lib/session'
import { DEFAULT_ZH, useChildName } from '../../lib/child-name'
import { ChildNameCard } from './ChildNameCard'
import { ResetCard } from './ResetCard'
import { useUnlockToday } from '../../lib/play-gate'
import { ZhBookCard } from './ZhBookCard'
import { loadCorner, loadPin, savePin } from '../../games/logic/corner-rota'
import { nextSwapDay, type CornerGame, type CornerRota } from '../../games/logic/pick-grid'
import { LOGIC_GAME_NAME } from '../../games/logic/report'

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="field">
      <div>{label}</div>
      <div>{children}</div>
      {hint && <div className="hint">{hint}</div>}
    </div>
  )
}

const UPDATE_LABEL: Record<UpdateStatus, string> = {
  idle: '',
  checking: '檢查中…',
  downloading: '正在下載新版…（下載完，孩子不在遊戲中時會自動換）',
  latest: '已經是最新版',
  ready: '新版已下載，孩子回到首頁、地圖或收藏時會自動套用',
  applying: '正在套用新版，畫面會重新載入…',
  offline: '目前沒有網路，連上網路後會自動檢查',
  error: '檢查失敗，稍後會再自動檢查；一直不行可以按「強制更新」',
  stuck: '更新程式沒有回應，請按「強制更新」',
  unsupported: '這個瀏覽器不支援離線更新',
}

/** 強制更新：點一下變成「再按一次確認」，4 秒內再按才執行 */
function ForceUpdate() {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const t = window.setTimeout(() => setArmed(false), 4000)
    return () => clearTimeout(t)
  }, [armed])
  return (
    <button className="btn" style={{ marginLeft: 8 }} onClick={() => (armed ? void forceUpdate() : setArmed(true))}>
      {armed ? '再按一次確認' : '強制更新'}
    </button>
  )
}

function AudioCacheLine() {
  const a = useAudioCache()
  if (!a.total) return null
  const done = a.cached >= a.total
  return (
    <p className="sub" style={{ marginBottom: 0 }}>
      離線語音：已存 {a.cached}／{a.total} 個{done ? '，沒有網路也能玩' : a.running ? '，正在背景下載…' : '，連上 Wi-Fi 時會自動補齊'}
    </p>
  )
}

function InstallStep() {
  const ins = useInstall()
  if (ins.standalone) return <li>✓ 已從主畫面圖示開啟（全螢幕模式）</li>
  if (ins.installed) return <li>✓ 已安裝。之後請從主畫面的「豆豆冒險」圖示開啟，不要用瀏覽器分頁，才會全螢幕、鎖橫向</li>
  if (ins.canPrompt)
    return (
      <li>
        安裝成 App，之後都從桌面的「豆豆冒險」圖示開啟（全螢幕、鎖橫向、可離線）
        <div className="step-action">
          <button className="btn primary" onClick={() => void promptInstall()}>
            安裝成 App
          </button>
        </div>
      </li>
    )
  return <li>用 Chrome 打開這個網址 → 右上角「⋮」選單 →「安裝應用程式」（沒有的話選「加到主畫面」→「安裝」），之後都從桌面的「豆豆冒險」圖示開啟</li>
}

function VersionCard() {
  const st = useUpdateStatus()
  const built = new Date(BUILD_TIME).toLocaleString('zh-TW', { dateStyle: 'medium', timeStyle: 'short', hour12: false })
  return (
    <div className="card">
      <h3>App 版本</h3>
      <p className="sub" style={{ marginTop: 0 }}>
        目前版本 <span className="mono">{APP_VERSION}</span>（{built} 建置）。App 回到前景時和每 30 分鐘會自動檢查；有新版會在孩子不在遊戲中時自動更新，不用手動關掉重開。
      </p>
      <button className="btn" disabled={st === 'checking' || st === 'applying' || st === 'unsupported'} onClick={() => void checkForUpdate()}>
        {st === 'ready' ? '立即更新' : '檢查更新'}
      </button>
      {st !== 'unsupported' && st !== 'applying' && <ForceUpdate />}
      {UPDATE_LABEL[st] && <span className="update-status">{UPDATE_LABEL[st]}</span>}
      <p className="sub" style={{ marginBottom: 0 }}>
        「強制更新」會直接從網路重新載入最新版，學習紀錄、設定和已下載的語音都會保留。
      </p>
      <AudioCacheLine />
    </div>
  )
}

/**
 * 首頁的遊戲角（畫畫和邏輯遊戲，T-152）：認識完今天的新朋友才開（預設，家長 2026-12-22，T-203），或一直開著。
 * 認識完才開的時候多一個「今天先打開」：只算今天，隔天自動恢復（lib/play-gate.ts 的 home.unlockToday）。
 */
function PlayCornerField({ freePlay, onChange }: { freePlay: Settings['freePlay']; onChange: (v: Settings['freePlay']) => void }) {
  const [today, setToday] = useUnlockToday()
  return (
    <Field
      label="畫畫和邏輯遊戲"
      hint={
        freePlay !== 'after'
          ? '首頁的遊戲角隨時都能進去。'
          : '認識完今天的新朋友（英文、數字兩段都做完）窗簾就拉開。和大人一起讀中文不算在裡面；要先讓他玩的日子，可以今天先打開。'
      }
    >
      <select value={freePlay} onChange={(e) => onChange(e.target.value as Settings['freePlay'])} data-setting="freePlay">
        <option value="always">一直開著</option>
        <option value="after">認識完今天的新朋友才開（預設）</option>
      </select>
      {freePlay === 'after' &&
        (today ? (
          <span className="update-status" data-unlock-today="on">
            今天已打開，明天自動恢復
            <button className="btn" style={{ marginLeft: 8 }} onClick={() => setToday(false)}>
              取消
            </button>
          </span>
        ) : (
          <button className="btn" style={{ marginLeft: 8 }} onClick={() => setToday(true)} data-unlock-today="off">
            今天先打開
          </button>
        ))}
    </Field>
  )
}

/** 遊戲角的四個遊戲每兩週自動換一個（T-205，家長 2026-12-22 第 8、12 題）：這裡可以釘住一個，不會被換掉。只存在這台平板 */
function CornerPinField() {
  const [rota, setRota] = useState<CornerRota | null>(null)
  const [pin, setPin] = useState<CornerGame | null>(null)
  useEffect(() => {
    let on = true
    void Promise.all([loadCorner(), loadPin()])
      .then(([r, p]) => {
        if (!on) return
        setRota(r)
        setPin(p)
      })
      .catch(() => {})
    return () => {
      on = false
    }
  }, [])
  if (!rota) return null
  const choose = (g: CornerGame | null) => {
    setPin(g)
    void savePin(g)
  }
  const [, m, d] = nextSwapDay(rota).split('-')
  return (
    <Field label="遊戲角釘住一個" hint={`遊戲角一次四個遊戲，每兩週自動把最少玩的那個換下來休息，之後會輪回來。下次換：${Number(m)}/${Number(d)}。釘住的不會被換掉。只存在這台平板。`}>
      <select value={pin ?? ''} onChange={(e) => choose((e.target.value || null) as CornerGame | null)} data-setting="cornerPin">
        <option value="">都可以換（預設）</option>
        {[...new Set([...rota.games, ...(pin ? [pin] : [])])].map((g) => (
          <option key={g} value={g}>
            {LOGIC_GAME_NAME[`logic-${g}`] ?? g}
          </option>
        ))}
      </select>
    </Field>
  )
}

const ABC = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']

/**
 * 英文課：學校教到的字母（T-174 A3，設計稿第三節）。26 個字母一個一個點開、點關；預設 A～H。
 * 英文課先輪流上這些字母裡還沒熟練的，每堂再帶 2 個複習；全部關掉就照原本的順序一天一個新字母。
 */
function SchoolLettersCard({ value, onChange }: { value: Settings['schoolLetters']; onChange: (v: string) => void }) {
  const on = schoolLettersOf({ schoolLetters: value })
  const flip = (c: string) => onChange(ABC.filter((x) => (x === c ? !on.includes(x) : on.includes(x))).join(''))
  return (
    <div className="card" data-setting="schoolLetters">
      <h3>英文課：學校教到的字母</h3>
      <p className="sub" style={{ marginTop: 0 }}>
        點一下打開或關掉。英文課會先輪流上這些字母裡還沒熟練的（每堂再帶 2 個複習），都熟練了才照原本的順序上其他字母。預設 A～H。
      </p>
      <div role="group" aria-label="學校教到的字母" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {ABC.map((c) => {
          const lit = on.includes(c)
          return (
            <button
              key={c}
              type="button"
              className={`btn${lit ? ' primary' : ''}`}
              aria-pressed={lit}
              data-letter={c}
              style={{ minWidth: 44, minHeight: 44, padding: '0 6px', fontWeight: 600 }}
              onClick={() => flip(c)}
            >
              {c}
            </button>
          )
        })}
      </div>
      <p className="sub" style={{ marginBottom: 0 }}>
        現在：{on.length ? on.join(' ') : '都沒有（照原本的順序）'}
        {value !== undefined && value !== SCHOOL_DEFAULT && (
          <button className="btn" style={{ marginLeft: 8 }} onClick={() => onChange(SCHOOL_DEFAULT)}>
            回到預設 A～H
          </button>
        )}
      </p>
    </div>
  )
}

export function SettingsPanel({ onChanged }: { onChanged: () => void }) {
  const s = useSettings()
  const sync = useSync()
  const kid = useChildName().zh || DEFAULT_ZH
  const daily = s.dailyMinutes
  const eyeBreak = s.eyeBreakEvery
  const set = (p: Partial<Settings>) => {
    void updateSettings(p)
    onChanged()
  }

  return (
    <>
      <h2>設定與同步</h2>
      <p className="sub">
        今天已玩 {minutesUsedToday()} 分鐘。
      </p>

      <ChildNameCard />

      <div className="card">
        <h3>使用時間與內容</h3>
        <Field label="每日時間上限" hint="時間到了豆豆會說晚安，畫面進入休息模式。預設 30 分鐘。">
          <select value={daily} onChange={(e) => set({ dailyMinutes: Number(e.target.value) })}>
            {[10, 15, 20, 25, 30, 45, 60, 0].map((m) => (
              <option key={m} value={m}>
                {m ? `${m} 分鐘` : '不限制'}
              </option>
            ))}
          </select>
        </Field>
        <PlayCornerField freePlay={s.freePlay} onChange={(v) => set({ freePlay: v })} />
        <CornerPinField />
        <Field
          label="單字中文提示"
          hint="教學卡教一個英文單字時，接著用中文說一次，再用英文說一次，例如「Apple → 蘋果 → Apple」，字幕也會顯示中文。孩子學會這個字以後就只說英文；在「單字清單」勾了「他不認得」的字，會重新帶回中文。其他語音都是英文。"
        >
          <select value={s.zhBridge ? 'on' : 'off'} onChange={(e) => set({ zhBridge: e.target.value === 'on' })}>
            <option value="on">開</option>
            <option value="off">關</option>
          </select>
        </Field>
        <Field
          label="故事（試播）"
          hint="開啟後，首頁的「故事」每天先講《彩虹蛋之旅》的下一章（每週的新故事通過自動檢查就講，家長在「本週新故事」撤下的不講），每週還有一章莫莫講的故事時間；沒有新的章節時講 12 扇門的通用故事。關閉時只講通用故事。講過的都在書架上，點一本就重聽。"
        >
          <select value={s.story ? 'on' : 'off'} onChange={(e) => set({ story: e.target.value === 'on' })}>
            <option value="off">關閉</option>
            <option value="on">開啟</option>
          </select>
        </Field>
        <Field label="音量">
          <input
            type="range"
            min={0.2}
            max={1}
            step={0.1}
            value={s.volume}
            onChange={(e) => {
              const v = Number(e.target.value)
              setVolume(v)
              set({ volume: v })
            }}
            style={{ width: 240 }}
          />
        </Field>
      </div>

      <SchoolLettersCard value={s.schoolLetters} onChange={(v) => set({ schoolLetters: v })} />

      <ZhBookCard onChanged={onChanged} />

      <div className="card">
        <h3>護眼</h3>
        <Field label="恐龍動一動（休息）" hint="連續玩一段時間後，豆豆會請孩子站起來、跟大人一起學恐龍動一動 20 秒，畫面會變暗，眼睛也休息；只會在首頁出現，不打斷題目。預設每 10 分鐘。">
          <select value={eyeBreak} onChange={(e) => set({ eyeBreakEvery: Number(e.target.value) })}>
            {[5, 10, 15, 0].map((m) => (
              <option key={m} value={m}>
                {m ? `每 ${m} 分鐘` : '關閉'}
              </option>
            ))}
          </select>
        </Field>
        <Field label="夜間暖色" hint="晚上 7 點到早上 6 點，畫面自動偏暖、減少藍光。">
          <select value={s.nightWarm ? 'on' : 'off'} onChange={(e) => set({ nightWarm: e.target.value === 'on' })}>
            <option value="on">開啟</option>
            <option value="off">關閉</option>
          </select>
        </Field>
        <ol className="steps" style={{ marginTop: 10 }}>
          <li>平板側邊的 NXTPAPER 鍵或設定中開啟「NXTPAPER 護眼模式」，配合 App 的紙感配色效果最好。</li>
          <li>亮度跟室內光線差不多就好，不要比周圍亮；避免在暗處或強光直射下使用。</li>
          <li>平板放在桌上、距離眼睛 30 公分以上，坐姿端正。</li>
          <li>國健署建議 2–5 歲每天螢幕時間不超過 1 小時；目前每日上限設為 {daily || '不限'} 分鐘。</li>
        </ol>
      </div>

      <div className="card">
        <h3>雲端同步</h3>
        {!syncConfigured ? (
          <p className="empty">尚未設定 Firebase。照 README 的「啟用雲端同步」步驟設定後，這裡就會出現登入按鈕。紀錄目前存在這台平板上，可以用「作答紀錄」頁的匯出備份。</p>
        ) : sync.user ? (
          <>
            <p style={{ margin: '0 0 12px' }}>
              已登入：{sync.user.email}
              <br />
              <span className="sub">
                狀態：{{ idle: '已同步', syncing: '同步中…', error: '同步失敗', loading: '啟動中', signedOut: '未登入', off: '未設定' }[sync.status]}
                {sync.last ? `（上次 ${new Date(sync.last).toLocaleTimeString('zh-TW')}）` : ''}
              </span>
            </p>
            {sync.error && <p style={{ color: '#8a3f2a' }}>{sync.error}</p>}
            <button className="btn primary" onClick={() => void syncNow()}>
              立即同步
            </button>
            <button className="btn" onClick={() => void signOut()}>
              登出
            </button>
          </>
        ) : (
          <>
            <p className="sub" style={{ marginTop: 0 }}>用家長的 Google 帳號登入一次，之後有網路就會自動上傳。在手機上打開同一個網址、登入同一個帳號，就能看到{kid}的紀錄。</p>
            {sync.error && <p style={{ color: '#8a3f2a' }}>{sync.error}</p>}
            <button className="btn primary" onClick={() => void signIn()}>
              用 Google 登入
            </button>
          </>
        )}
      </div>

      <div className="card">
        <h3>鎖定平板（防止孩子跳出 App）</h3>
        <p className="sub" style={{ marginTop: 0 }}>App 裡的返回手勢只會回上一層，不會把 App 關掉；但回到桌面的上滑手勢網頁擋不住，真正的鎖要用 Android 內建的「應用程式固定」。設定一次就好：</p>
        <ol className="steps">
          <InstallStep />
          <li>先設定螢幕鎖定：設定 → 安全性與隱私權（或「安全性」）→ 螢幕鎖定 → PIN 碼。沒有螢幕鎖定，解除固定時就不會要 PIN</li>
          <li>設定 → 安全性與隱私權（或「安全性」）→ 更多安全性設定（或「進階」）→「應用程式固定」→ 開啟</li>
          <li>
            同一頁開啟「取消固定前要求輸入 PIN 碼」，<strong>這一項一定要開</strong>：沒開的話，孩子從底部往上滑並停住（或同時按住返回和總覽），固定就直接解除、回到桌面
          </li>
          <li>打開豆豆冒險 → 叫出最近使用的應用程式（手勢導覽：從底部往上滑到中間停住；三按鈕導覽：按「總覽」方塊鍵）→ 點豆豆冒險畫面上方的圖示 →「固定」</li>
          <li>要解除時：手勢導覽是從底部往上滑並停住；三按鈕導覽是同時按住「返回」與「總覽」；再輸入 PIN</li>
        </ol>
        <p className="sub">固定會一直維持，直到輸入 PIN 解除或平板重新開機；重新開機後要再固定一次。各家 Android 選單名稱略有不同，在設定上方的搜尋列打「固定」最快。</p>
        <p className="sub">
          <strong>多指手勢：</strong>好幾根手指（整隻手）一起壓到返回鍵、回首頁的小房子，App 已經不會跳回上一層。但下面這些是 Android／TCL 系統自己的手勢，App 收到之前就被系統接走，只能從設定關掉。
          這台平板實際的選單名稱還沒核對過，標「待核對」的請在平板上確認；在設定上方的搜尋列打括號裡的字最快：
        </p>
        <ol className="steps">
          <li>三指截圖（三根手指往下滑就截圖，角落跳出縮圖）：搜尋「截圖」或「三指」→ 關閉三指截圖。TCL 的選單名稱待家長在平板核對</li>
          <li>三指分割畫面、多工之類的多指手勢（如果這台有）：搜尋「分割」「分屏」「手勢」→ 關閉。有沒有這個功能、叫什麼，待家長在平板核對</li>
          <li>放大功能（連點三下放大、協助工具的放大按鈕）：設定 → 協助工具（或「無障礙」）→ 放大 → 關閉。開著的話孩子連點三下，畫面會放大、看起來像跳掉。名稱待家長在平板核對</li>
          <li>Chrome 的「強制啟用縮放」：Chrome → 設定 → 協助工具 → 這一項不要開。開了的話兩指捏合能把畫面放大。名稱待家長在平板核對</li>
        </ol>
      </div>

      <VersionCard />

      <ResetCard />
    </>
  )
}
