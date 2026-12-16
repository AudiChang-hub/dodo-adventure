// 不重疊檢查（T-177）：在瀏覽器裡量畫面上重要元素的外框，找出「固定位置的東西壓到要點、要看的東西」。
// scripts/check-overlap.mjs（npm run verify 的「不重疊」）和 scripts/overlap-audit.mjs（三堂課、遊戲角整套拍照）共用。
//
// 元素分三類：
//   - 框（固定位置、每個畫面都有的）：返回鍵、星星列（進度）、陪玩提示、下一步按鈕（含外面一圈白邊）、下一步的提示手指、
//     主持的恐龍、恐龍的名牌、跳過舊篇。框和框不能疊、框不能壓到內容。
//   - 記號（貼在某個東西上的回饋）：打勾、腳印、終點旗、星星挑戰的星。可以貼在自己那一格（祖先）的邊上，
//     但不能壓到任何字，也不能壓到別的內容、別的框。
//   - 內容（孩子要點、要看的）：作答區（.stage-main 或課自己的根）裡看得到的按鈕、選項、格子、畫布，和每一段字。
//     內容和內容不能疊（互相包含的不算）；字不能被不是自己祖先的按鈕蓋住。
// 示範用的手（.demo-hand，不在下一步按鈕裡的）本來就是要指著東西，不算。
// 外框超出畫面（只看框和內容）也算問題。
// 內容和字放在會捲動的容器裡（那一個方向的 overflow 是 auto、scroll），只算捲進來看得到的部分（T-189）：
// 貼貼樂的口袋一排貼紙左右捲，捲到右邊外面的貼紙要滑過去才看得到，不會跟旁邊的場景鍵疊在一起、也不算超出畫面。
// overflow: hidden、clip 的容器不裁：body、#root、.screen、各課的根都是滿版又 hidden，照它們裁的話，
// 超出畫面的東西都會先被裁進畫面，「超出畫面」就量不到了（被切掉一半的泡泡正是要抓的問題）。
//
// opts.skipChrome：這個畫面不量的框（名稱），例如整頁蓋版底下看不到的字幕。
// 用法：await page.evaluate(measureOverlap, { root?: '選擇器', ignore?: ['選擇器'] })，回傳 { boxes, problems }。
// 這個函式會被序列化送進瀏覽器：裡面不能用外面的變數。

export function measureOverlap(opts = {}) {
  const TOL = opts.tol ?? 2
  const W = innerWidth
  const H = innerHeight
  const CHROME = [
    { name: '返回鍵', sel: '[data-back], .lesson-end-back' },
    { name: '星星列', sel: '.stage-top .progress, .en-top .progress, .progress[aria-label]' },
    { name: '陪玩提示', sel: '.coplay-hint', text: true },
    { name: '下一步按鈕', sel: '.next-step', grow: 8 },
    { name: '下一步的手', sel: '.next-step-hand .demo-hand svg' },
    { name: '主持恐龍', sel: '.stage-host > svg, .stage-host > * > svg, .en-host svg' },
    { name: '恐龍名牌', sel: '.stage-host-name' },
    { name: '跳過舊篇', sel: '.zh-skip-old' },
    // 字幕（念台詞時才出來）：只跟陪玩提示比（字幕底下那一條本來就是留給字幕的）
    { name: '字幕', sel: '.subtitle .sub-pill', only: ['陪玩提示'] },
    ...(opts.chrome ?? []),
  ].filter((c) => !(opts.skipChrome ?? []).includes(c.name))
  const MARKS = [
    { name: '打勾', sel: '.zh-yes, .en-yes, .yes-mark, [data-mark="yes"]' },
    { name: '腳印', sel: '.zh-maze-me' },
    { name: '終點旗', sel: '.zh-maze-flag' },
    { name: '星星記號', sel: '.zh-star-mark, .en-star-mark' },
    ...(opts.marks ?? []),
  ]
  const ignoreSel = ['.wait-shield', '.scenery', '.sparkles', '.demo-hand', '.subtitle', '.parent-corner', ...(opts.ignore ?? [])].join(', ')

  const visible = (el) => {
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const cs = getComputedStyle(e)
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return false
    }
    return true
  }
  const R = (r, grow = 0) => ({ left: r.left - grow, top: r.top - grow, right: r.right + grow, bottom: r.bottom + grow })
  const area = (r) => Math.max(0, r.right - r.left) * Math.max(0, r.bottom - r.top)
  const inter = (a, b) => ({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) })
  /** 被會捲動的祖先（那一個方向的 overflow 是 auto、scroll）裁掉以後還看得到的部分；整個捲到外面回傳 null。hidden、clip 不裁（見檔頭） */
  const scrolls = (v) => v === 'auto' || v === 'scroll' || v === 'overlay'
  const clipped = (el, r) => {
    let out = r
    for (let e = el.parentElement; e && e !== document.documentElement; e = e.parentElement) {
      const cs = getComputedStyle(e)
      const cx = scrolls(cs.overflowX)
      const cy = scrolls(cs.overflowY)
      if (!cx && !cy) continue
      const b = e.getBoundingClientRect()
      out = { left: cx ? Math.max(out.left, b.left) : out.left, right: cx ? Math.min(out.right, b.right) : out.right, top: cy ? Math.max(out.top, b.top) : out.top, bottom: cy ? Math.min(out.bottom, b.bottom) : out.bottom }
      if (out.right - out.left <= 1 || out.bottom - out.top <= 1) return null
    }
    return out
  }
  const hit = (a, b) => {
    const i = inter(a, b)
    return i.right - i.left > TOL && i.bottom - i.top > TOL
  }
  const textRects = (el, own = false) => {
    const out = []
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    const range = document.createRange()
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!(n.textContent ?? '').trim()) continue
      const p = n.parentElement
      // own：框自己的字（陪玩提示）——框在忽略清單裡也要量（忽略清單是給內容用的）
      if (!p || !visible(p) || (!own && p.closest(ignoreSel))) continue
      range.selectNodeContents(n)
      // 字的外框只算字級那麼高（行高多出來的上下空白不算：大字卡 line-height 不是 1 的時候，外框會比字高很多）
      const fs = parseFloat(getComputedStyle(p).fontSize) || 0
      for (const r of range.getClientRects()) {
        if (r.width <= 1 || r.height <= 1) continue
        const mid = (r.top + r.bottom) / 2
        const h = fs && r.height > fs ? fs : r.height
        const c = clipped(p, { left: r.left, right: r.right, top: mid - h / 2, bottom: mid + h / 2 })
        if (c) out.push({ r: c, host: p, text: n.textContent.trim().slice(0, 12) })
      }
    }
    return out
  }
  const label = (el) => {
    const a = el.getAttribute?.('aria-label')
    const c = (el.getAttribute?.('class') ?? '').split(' ')[0]
    const t = (el.textContent ?? '').trim().slice(0, 8)
    return a || (c ? `.${c}${t ? `「${t}」` : ''}` : el.tagName.toLowerCase())
  }

  const boxes = []
  const used = new Set()
  // 課還沒做完、大箭頭還沒出來：放一個看不見的假箭頭量它會占的地方（做完那一刻畫面上的東西大多還在原位）
  if (opts.phantomNext && !document.querySelector('.next-step') && !(opts.phantomSkip && document.querySelector(opts.phantomSkip))) {
    const b = document.createElement('button')
    b.className = 'next-step'
    b.style.visibility = 'hidden'
    document.body.appendChild(b)
    const r = b.getBoundingClientRect()
    b.remove()
    const s = r.width
    // 提示手指（ui/NextStep.tsx：Hand x 52%、y 54%、寬 62%；指尖在手的 34%、7%）
    const hw = s * 0.62
    const hh = (hw * 84) / 64
    const hx = r.left + s * 0.52 - hw * 0.34
    const hy = r.top + s * 0.54 - hh * 0.07
    // 不在畫面上的元素：跟誰都不是祖先、子孫
    const fake = document.createElement('i')
    boxes.push({ kind: 'chrome', name: '下一步按鈕（做完才出來）', el: fake, r: R(r, 8), phantom: true })
    boxes.push({ kind: 'chrome', name: '下一步的手（做完才出來）', el: fake, r: { left: hx, top: hy, right: hx + hw, bottom: Math.min(innerHeight, hy + hh) }, phantom: true })
  }
  for (const spec of CHROME)
    for (const el of document.querySelectorAll(spec.sel)) {
      if (used.has(el) || !visible(el)) continue
      used.add(el)
      if (spec.text) {
        for (const t of textRects(el, true)) boxes.push({ kind: 'chrome', name: spec.name, el, r: t.r, only: spec.only })
        continue
      }
      const r = R(el.getBoundingClientRect(), spec.grow ?? 0)
      if (area(r) > 16) boxes.push({ kind: 'chrome', name: spec.name, el, r, only: spec.only })
    }
  for (const spec of MARKS)
    for (const el of document.querySelectorAll(spec.sel)) {
      if (used.has(el) || !visible(el)) continue
      used.add(el)
      const r = R(el.getBoundingClientRect())
      if (area(r) > 16) boxes.push({ kind: 'mark', name: spec.name, el, r })
    }
  const chromeEls = boxes.filter((b) => b.kind === 'chrome').map((b) => b.el)
  const markEls = boxes.filter((b) => b.kind === 'mark').map((b) => b.el)
  const inChromeOrMark = (el) => chromeEls.some((c) => c.contains(el) || el.contains(c)) || markEls.some((m) => m.contains(el))

  // 內容：作答區裡看得到、點得到的東西
  const roots = opts.root ? [...document.querySelectorAll(opts.root)] : [...document.querySelectorAll('.stage-main')]
  const contentSel = opts.content ?? 'button, [role=button], .tile, canvas, .zh-maze-cell, .zh-flip-card, [data-content]'
  const content = []
  for (const root of roots)
    for (const el of root.querySelectorAll(contentSel)) {
      if (used.has(el) || el.closest(ignoreSel) || inChromeOrMark(el) || !visible(el)) continue
      if (el.closest('.next-step')) continue
      // 關掉的透明點擊區（裡面沒東西、沒底色、點不到）：畫面上看不到，不算
      if (!el.children.length && !(el.textContent ?? '').trim()) {
        const cs = getComputedStyle(el)
        if (cs.pointerEvents === 'none' && /rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor) && cs.borderStyle === 'none') continue
      }
      const r = clipped(el, R(el.getBoundingClientRect()))
      if (!r || r.right - r.left < 6 || r.bottom - r.top < 6) continue
      used.add(el)
      content.push({ kind: 'content', name: label(el), el, r })
    }
  const texts = roots.flatMap((root) => textRects(root).filter((t) => !inChromeOrMark(t.host)))
  for (const t of texts) boxes.push({ kind: 'text', name: `字「${t.text}」`, el: t.host, r: t.r })
  boxes.push(...content)

  const problems = []
  const add = (a, b, what) => problems.push({ a: a.name, b: b.name, what, ar: a.r, br: b.r })
  const related = (a, b) => a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)
  const chrome = boxes.filter((b) => b.kind === 'chrome')
  const marks = boxes.filter((b) => b.kind === 'mark')
  const textBoxes = boxes.filter((b) => b.kind === 'text')
  // 框 × 框（同一個元素的幾段字不算；下一步的手本來就在下一步按鈕上）
  for (let i = 0; i < chrome.length; i++)
    for (let j = i + 1; j < chrome.length; j++) {
      const a = chrome[i]
      const b = chrome[j]
      if (a.name === b.name || related(a, b) || (a.phantom && b.phantom)) continue
      if ((a.only && !a.only.includes(b.name)) || (b.only && !b.only.includes(a.name))) continue
      const pair = new Set([a.name, b.name].map((x) => x.replace('（做完才出來）', '')))
      // 下一步的手本來就在按鈕上；名牌本來就站在恐龍腳邊（T-137）
      if ((pair.has('下一步按鈕') && pair.has('下一步的手')) || (pair.has('主持恐龍') && pair.has('恐龍名牌'))) continue
      if (hit(a.r, b.r)) add(a, b, '框疊在一起')
    }
  // 框 × 內容、字
  // 假的大箭頭不跟「做完以前就會收起來」的東西比（opts.phantomIgnore：數學的「好了」勾勾、飛走的小動物原本站的地方）
  const gone = (c, x) => c.phantom && opts.phantomIgnore && x.el.closest?.(opts.phantomIgnore)
  for (const c of chrome)
    if (!c.only) for (const x of [...content, ...textBoxes]) if (!related(c, x) && !gone(c, x) && hit(c.r, x.r)) add(c, x, x.kind === 'text' ? '框壓到字' : '框壓到內容')
  // 記號 × 框、內容、字
  for (const m of marks) {
    for (const c of chrome) if (!c.only && hit(m.r, c.r)) add(m, c, '記號壓到框')
    for (const x of content) if (!x.el.contains(m.el) && !m.el.contains(x.el) && hit(m.r, x.r)) add(m, x, '記號壓到別的內容')
    for (const t of textBoxes) if (!m.el.contains(t.el) && hit(m.r, t.r)) add(m, t, '記號壓到字')
  }
  // 內容 × 內容（互相包含的不算）
  for (let i = 0; i < content.length; i++)
    for (let j = i + 1; j < content.length; j++) {
      const a = content[i]
      const b = content[j]
      // 畫布疊畫布是同一張畫的幾層（墨水、筆跡）
      if (a.el.tagName === 'CANVAS' && b.el.tagName === 'CANVAS') continue
      // 本來就疊著放的（opts.together 的一對對選擇器：盤子裡擠在一起的東西、疊高的積木、坐在車廂裡的乘客）
      if ((opts.together ?? []).some(([x, y]) => (a.el.matches(x) && b.el.matches(y)) || (a.el.matches(y) && b.el.matches(x)))) continue
      if (!related(a, b) && hit(a.r, b.r)) add(a, b, '內容疊在一起')
    }
  // 字 × 不是自己祖先的內容
  for (const t of textBoxes) for (const x of content) if (!x.el.contains(t.el) && !t.el.contains(x.el) && hit(t.r, x.r)) add(x, t, '內容蓋到字')
  // 超出畫面
  const view = { left: 0, top: 0, right: W, bottom: H }
  for (const b of [...chrome, ...content, ...marks]) {
    // 恐龍站在地上（腳本來就在畫面外）、下一步的手腕本來就伸出畫面下緣
    if (b.name.startsWith('主持恐龍') || b.name.startsWith('下一步的手')) continue
    const r = b.r
    if (r.left < -TOL || r.top < -TOL || r.right > W + TOL || r.bottom > H + TOL) problems.push({ a: b.name, b: '畫面', what: '超出畫面', ar: r, br: view })
  }
  // 同一對只列一次
  const seen = new Set()
  const uniq = problems.filter((p) => {
    const k = `${p.a}|${p.b}|${p.what}`
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
  const round = (r) => ({ x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.right - r.left), h: Math.round(r.bottom - r.top) })
  return {
    boxes: boxes.filter((b) => b.kind !== 'text').map((b) => ({ kind: b.kind, name: b.name, ...round(b.r) })),
    problems: uniq.map((p) => ({ a: p.a, b: p.b, what: p.what, ar: round(p.ar), br: round(p.br) })),
  }
}

/** 一個問題寫成一行 */
export const problemLine = (p) => `${p.what}：${p.a}（${p.ar.x},${p.ar.y} ${p.ar.w}×${p.ar.h}） × ${p.b}（${p.br.x},${p.br.y} ${p.br.w}×${p.br.h}）`
