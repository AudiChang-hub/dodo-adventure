import { useMemo, useState } from 'react'
import { CONCEPT_ON, GAP_DAYS, MIN_DAYS, MIN_FORMS, NEED, STATE_NAME, WINDOW, conceptReport, type ConceptGroup, type ConceptState, type ConceptView } from '../../lib/concept'
import { conceptLabel } from '../../lib/forms'
import { useChecks } from '../../lib/parent-check'
import type { ParentData } from './data'
import './concept.css'

/** 每個狀態的記號（不只靠顏色，DISPLAY-2） */
const MARK: Record<ConceptState, string> = { none: '', seen: '·', practice: '○', almost: '◐', mastered: '✓' }
const ORDER: ConceptState[] = ['mastered', 'almost', 'practice', 'seen']

/**
 * 新的熟練（試算）（T-173 A1，設計稿 2-2 節）：照新規則算每個字母、數量、數字、找字的級是「見過／練習中／快會了／熟練」，
 * 每一格點開看還差什麼。只給家長看兩週、對照上面「下一步準備度」的舊規則；孩子端的開放和進度照舊，不受影響。
 */
export function ConceptTrial({ d }: { d: ParentData }) {
  const checks = useChecks()
  const groups = useMemo(() => (CONCEPT_ON ? conceptReport(d.attempts, checks) : []), [d.attempts, checks])
  if (!groups.length) return null
  return (
    <section className="card concept-card" aria-labelledby="concept-title">
      <h3 id="concept-title">
        新的熟練<span className="concept-tag">試算</span>
      </h3>
      <p className="sub concept-sub">
        比上面的舊規則嚴：換個樣子還會（至少 {MIN_FORMS} 種玩法答對過）、自己做得出來、最近 {WINDOW} 次至少對 {NEED} 次而且分在 {MIN_DAYS} 天以上、隔 {GAP_DAYS} 天再出還對，
        題目沒聽完就點的不算。先試算兩週給你對照，<b>孩子那邊上什麼、開不開新內容都照舊</b>。
      </p>
      <p className="sub concept-sub">一開始大多是「練習中」「快會了」，不是退步，是量法變嚴；舊規則熟練過的直接當「快會了」。</p>
      <Legend />
      {groups.map((g) => (
        <Group key={g.id} g={g} />
      ))}
    </section>
  )
}

function Legend() {
  return (
    <ul className="concept-legend" aria-label="狀態的意思">
      {ORDER.map((s) => (
        <li key={s} className={`is-${s}`}>
          <span className="concept-mark" aria-hidden="true">
            {MARK[s]}
          </span>
          {STATE_NAME[s]}
        </li>
      ))}
    </ul>
  )
}

function Group({ g }: { g: ConceptGroup }) {
  const [open, setOpen] = useState<string | null>(null)
  const count = (s: ConceptState) => g.items.filter((x) => x.state === s).length
  const picked = g.items.find((x) => x.concept === open) ?? null
  return (
    <div className="concept-group">
      <div className="concept-head">
        <h4>{g.title}</h4>
        <span className="concept-count">
          {ORDER.filter((s) => count(s))
            .map((s) => `${STATE_NAME[s]} ${count(s)}`)
            .join('・') || '還沒有作答'}
        </span>
      </div>
      <p className="concept-rule">{g.rule}</p>
      <div className="concept-cells">
        {g.items.map((x) => (
          <button
            key={x.concept}
            type="button"
            className={`concept-cell is-${x.state}${open === x.concept ? ' is-open' : ''}`}
            aria-pressed={open === x.concept}
            aria-label={`${conceptLabel(x.concept)}：${STATE_NAME[x.state]}${x.old ? '（舊規則熟練過）' : ''}`}
            onClick={() => setOpen((o) => (o === x.concept ? null : x.concept))}
          >
            <span className="concept-name">{conceptLabel(x.concept)}</span>
            <span className="concept-state">
              <span className="concept-mark" aria-hidden="true">
                {MARK[x.state]}
              </span>
              {STATE_NAME[x.state]}
            </span>
          </button>
        ))}
      </div>
      {picked ? <Detail x={picked} /> : <p className="concept-hint">點一格看還差什麼。</p>}
    </div>
  )
}

function Detail({ x }: { x: ConceptView }) {
  return (
    <div className="concept-detail" aria-live="polite">
      <b>
        {conceptLabel(x.concept)}：{STATE_NAME[x.state]}
      </b>
      {x.state === 'none' ? (
        <p>還沒在課裡上過。</p>
      ) : (
        <>
          <p>
            最近能算的 {x.recent} 次對 {x.right} 次，分在 {x.days} 天{x.retained ? `；隔 ${GAP_DAYS} 天再出還對過` : ''}。
            {x.forms.length ? `答對過的玩法：${x.forms.join('、')}。` : '還沒有能算的答對。'}
          </p>
          {x.lacks.length > 0 && <p>還差：{x.lacks.join('；')}。</p>}
          {x.old && x.state !== 'mastered' && <p>舊規則（上面的下一步準備度）已經算熟練，所以這裡當「快會了」。</p>}
        </>
      )}
    </div>
  )
}
