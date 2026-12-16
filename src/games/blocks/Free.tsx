import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type Ref } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Shell } from '../Shell'
import { Hand } from '../Demo'
import { firstFinger, localPoint, useNotYet } from '../NotYet'
import { useIdle } from '../idle'
import { within } from '../lines'
import { DoneChoices } from '../draw/DoneChoices'
import { CheckButton, ClearButton } from '../draw/Palette'
import { saveDrawing, svgThumb } from '../draw/save'
import { say, sfx } from '../../lib/audio'
import { getKV, setKV } from '../../lib/db'
import { go } from '../../lib/nav'
import { bedtimeIfDue } from '../../lib/session'
import { useLive } from '../logic/kit'
import { COLORS, FREE_COLORS, type Brick, type ColorId, type Shape } from './bricks'
import { BrickSet, Plate, U, boxOf } from './BrickArt'
import { BrickPiece } from './Build'
import { FreeArt, PalmArt } from './art'
import { BLOCKS_COPLAY } from './coplay'
import { freeGeo, toPx, type FreeGeo } from './geometry'
import { FREE_COLS, FREE_MAX, FREE_ROWS, covered, dropFree } from './plan'
import { SnapFlash, ToppleStage } from './Topple'
import { FIRST_SIDE, HANDS, TWO_TAUGHT_KEY, afterDrop, tapHand, turnLine, type Side } from './together'
import '../draw/tools.css'
import './blocks.css'

/** 自由蓋托盤裡的積木（顏色另外選；輪子一律黑色） */
export const FREE_SHAPES: { shape: Shape; w: number }[] = [
  { shape: 'brick', w: 1 },
  { shape: 'brick', w: 2 },
  { shape: 'brick', w: 3 },
  { shape: 'brick', w: 4 },
  { shape: 'slopeR', w: 2 },
  { shape: 'slopeL', w: 2 },
  { shape: 'round', w: 1 },
  { shape: 'wheel', w: 1 },
  { shape: 'eyeL', w: 1 },
]
const DRAG_PX = 14

/**
 * 自由蓋（T-162）：沒有對錯、不評分。右邊選顏色、拖一種積木到底板上，放手就從上面掉下來疊在最高的那一塊上面。
 * 點一種積木（拿起來）再點底板也能放（TOUCH-2）。放好的積木：上面沒壓著東西的可以拖走（拖出底板就收回去）。
 * 蓋好按綠勾勾：喀嚓拍一張照存成作品（家長區的作品集看得到，跟畫畫的作品存在一起），
 * 接著恐龍走進來，他點恐龍，恐龍把塔推倒（T-185 恐龍推倒塔，./Topple.tsx），停在「再蓋一個／回首頁」。
 * 遊戲角是純玩（T-181 設計稿 G2）：蓋完不再一起數（T-172 的一起數拿掉了，./count.ts 和台詞先留著）。
 * two（T-196 你一下、我一下）：底板左右各一隻手（孩子的小手、大人的大手），輪到的那一邊亮，從托盤放一塊就換人；
 * 點到暗的那隻手輕輕一聲，不算錯、不擋（./together.ts）。蓋好恐龍說 Tap me together!，點了說 Ready... go! 推倒。
 */
export function FreeBuild({ onExit, two = false }: { onExit: () => void; two?: boolean }) {
  const [n, setN] = useState(0)
  const [resting, setResting] = useState(false)
  const [toppling, setToppling] = useState(false)
  const hint = resting ? BLOCKS_COPLAY.freeNow : toppling ? (two ? BLOCKS_COPLAY.twoTopple : BLOCKS_COPLAY.topple) : two ? BLOCKS_COPLAY.two : BLOCKS_COPLAY.free
  return (
    <Shell station="logic" mood="idle" onExit={onExit} hideHost hintText={hint}>
      <FreeView
        key={n}
        two={two}
        resting={resting}
        onTopple={setToppling}
        onDone={() => {
          setToppling(false)
          setResting(true)
        }}
        onAgain={() => {
          if (bedtimeIfDue()) return
          setResting(false)
          setN((k) => k + 1)
        }}
      />
    </Shell>
  )
}

/** 存作品用的圖：整塊底板＋積木 */
function FreePic({ bricks, svgRef }: { bricks: readonly Brick[]; svgRef?: Ref<SVGSVGElement> }) {
  const b = boxOf([...bricks, { x: 0, z: -0.32, y: 0, w: FREE_COLS, d: 1, color: 'G', shape: 'brick' }, { x: 0, z: 3, y: 0, w: 1, d: 1, color: 'G', shape: 'brick' }], 'flat', 0.3)
  return (
    <svg ref={svgRef} viewBox={`${b.x} ${b.y} ${b.w} ${b.h + 16}`} width={b.w} height={b.h + 16} aria-hidden="true">
      <Plate cols={FREE_COLS} v="flat" />
      <BrickSet bricks={bricks} v="flat" />
    </svg>
  )
}

/** 你一下、我一下的一隻手：亮的是輪到的那一邊（輕輕上下浮），暗的那一邊淡淡的；點了 poke 換一次（晃一下） */
function TurnHand({ side, cell, on, poke, onTap }: { side: Side; cell: { x: number; y: number; w: number; h: number }; on: boolean; poke: number; onTap: (e: ReactPointerEvent<HTMLDivElement>) => void }) {
  const h = HANDS[side]
  return (
    <motion.div
      className={`bk-turn${on ? ' is-on' : ''}`}
      data-turn-side={side}
      data-on={on ? '1' : undefined}
      role="button"
      aria-label={`${h.zh}的手${on ? '（輪到了）' : ''}`}
      style={{ left: cell.x - cell.w / 2, top: cell.y - cell.h / 2, width: cell.w, height: cell.h, ['--ring' as string]: h.ring }}
      initial={false}
      animate={{ opacity: on ? 1 : 0.4 }}
      transition={{ duration: 0.35 }}
      onPointerDown={onTap}
    >
      <motion.svg key={poke} className="bk-turn-art" viewBox="0 0 100 100" width={`${Math.round(h.scale * 88)}%`} height={`${Math.round(h.scale * 88)}%`} aria-hidden="true" initial={false} animate={poke ? { rotate: [0, -9, 7, -4, 0] } : { rotate: 0 }} transition={{ duration: 0.45 }}>
        <PalmArt fill={h.fill} sleeve={h.ring} />
      </motion.svg>
    </motion.div>
  )
}

function FreeView({ resting, onDone, onAgain, onTopple, two }: { resting: boolean; onDone: () => void; onAgain: () => void; onTopple: (on: boolean) => void; two: boolean }) {
  const live = useLive()
  const idle = useIdle()
  const notYet = useNotYet()
  const area = useRef<HTMLDivElement | null>(null)
  const thumbSvg = useRef<SVGSVGElement | null>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = area.current
    if (!el) return
    const measure = () => setSize({ w: el.offsetWidth, h: el.offsetHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const geo = freeGeo(size.w, size.h, FREE_COLS, FREE_ROWS, FREE_COLORS.length, FREE_SHAPES.length, two)
  const geoRef = useRef<FreeGeo | null>(geo)
  geoRef.current = geo

  const [bricks, setBricks] = useState<Brick[]>([])
  const bricksRef = useRef<Brick[]>([])
  const [color, setColor] = useState<ColorId>('R')
  const [lifted, setLifted] = useState<number | null>(null)
  const [drag, setDrag] = useState<{ b: Brick; x: number; y: number } | null>(null)
  const [hand, setHand] = useState<{ x: number; y: number; tap: number; beckon?: boolean } | null>(null)
  const [done, setDone] = useState(false)
  const [poke, setPoke] = useState(0)
  const ended = useRef(false)
  /** 恐龍推倒塔（T-185）：存好照片的那座塔、倒完要接下去的；snap 是拍照閃光的時間 */
  const [topple, setTopple] = useState<{ bricks: Brick[]; end: () => void } | null>(null)
  const [snap, setSnap] = useState(0)
  const t0 = useRef(performance.now())
  /** 你一下、我一下：輪到誰、換了幾次（記紀錄用，不顯示、不念）、點手的回應 */
  const [turn, setTurn] = useState<Side>(FIRST_SIDE)
  const turnRef = useRef<Side>(FIRST_SIDE)
  const turns = useRef(0)
  const [handPoke, setHandPoke] = useState<Record<Side, number>>({ kid: 0, big: 0 })
  /** 放了一塊（fresh：從托盤拿新的）之後換人，說輪到誰 */
  const passTurn = (placed: boolean, fresh: boolean) => {
    if (!two) return
    const next = afterDrop(turnRef.current, placed, fresh)
    if (next === turnRef.current) return
    turnRef.current = next
    turns.current++
    setTurn(next)
    void say(turnLine(next))
  }
  const tapTurn = (side: Side) => (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation()
    if (!firstFinger(e.nativeEvent) || ended.current) return
    idle.poke()
    setHand(null)
    setHandPoke((p) => ({ ...p, [side]: p[side] + 1 }))
    if (tapHand(turnRef.current, side) === 'mine') {
      sfx.tap()
      void say(turnLine(side))
    } else sfx.gentle()
  }
  /** off：抓的地方離積木正面中心多遠（底板的大小）；拖的時候這一點一直在手指下面（T-178，跟照圖蓋一樣） */
  const dragRef = useRef<{ pid: number; b: Brick; from: number | null; sx: number; sy: number; moved: boolean; off: { x: number; y: number } } | null>(null)

  const put = (list: Brick[]) => {
    bricksRef.current = list
    setBricks(list)
  }
  const pieceOf = (k: number): Brick => {
    const s = FREE_SHAPES[k]
    return { x: 0, z: 0, y: 0, w: s.w, d: 1, shape: s.shape, color: s.shape === 'wheel' ? 'D' : color }
  }

  useEffect(() => {
    const t = window.setTimeout(() => {
      void say('bk.free.intro').then(async () => {
        if (!live.current || ended.current) return
        if (two) await teachTurns()
        if (!live.current || ended.current) return
        idle.start({
          repeat: () => void say('bk.free.intro'),
          hint: () => {
            // 發呆：手在一塊積木上點一下（不說話）
            const g = geoRef.current
            if (!g || ended.current) return
            const c = g.shapes[1]
            setHand({ x: (c.x / g.w) * 100, y: (c.y / g.h) * 100, tap: Date.now(), beckon: true })
          },
        })
      })
    }, 0)
    return () => {
      clearTimeout(t)
      idle.stop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /**
   * 兩個人玩：說輪到孩子。第一次玩兩個人（kv blocks.twoTaught）先示範：手指著亮的小手（輪到他），
   * 再指一塊積木（拿一塊放上去），說完就換他做（先教、再一起做）。
   */
  const teachTurns = async () => {
    const taught = await within(getKV<boolean>(TWO_TAUGHT_KEY, false), 800, true).catch(() => true)
    if (!live.current || ended.current) return
    const g = geoRef.current
    if (!taught && g?.turn) {
      const k = g.turn.kid
      setHand({ x: (k.x / g.w) * 100, y: (k.y / g.h) * 100, tap: Date.now() })
      await say(turnLine(turnRef.current))
      if (!live.current || ended.current) return
      const c = g.shapes[1]
      setHand({ x: (c.x / g.w) * 100, y: (c.y / g.h) * 100, tap: Date.now(), beckon: true })
      void setKV(TWO_TAUGHT_KEY, true).catch(() => {})
      return
    }
    await say(turnLine(turnRef.current))
  }

  const at = (e: { clientX: number; clientY: number }) => (area.current ? localPoint(area.current, e.clientX, e.clientY) : { x: 0, y: 0 })
  const onBoard = (p: { x: number; y: number }) => {
    const g = geoRef.current
    return !!g && p.x >= g.board.x && p.x <= g.board.x + g.board.w && p.y >= g.board.y - 20 && p.y <= g.gy + g.u
  }

  /** 放手：p 是積木正面的中心。在底板上：掉下去疊好；不在：收回去 */
  const drop = (b: Brick, p: { x: number; y: number }) => {
    const g = geoRef.current
    setDrag(null)
    setHand(null)
    if (!g || !onBoard(p)) return false
    if (bricksRef.current.length >= FREE_MAX) {
      notYet.ping(p.x, p.y)
      return false
    }
    const x = Math.round((p.x - g.ox) / g.u - b.w / 2)
    const nb = dropFree(bricksRef.current, b, x)
    if (!nb) {
      notYet.ping(p.x, p.y)
      return false
    }
    put([...bricksRef.current, nb])
    sfx.pop()
    return true
  }

  // ── 托盤的積木 ──
  const downShape = (e: ReactPointerEvent<HTMLDivElement>, k: number) => {
    e.stopPropagation()
    if (!firstFinger(e.nativeEvent) || ended.current) return
    idle.poke()
    setHand(null)
    // 抓的地方：工具欄這一格裡的積木畫在 (格子中心, 往下 0.11 格)、縮成 ut/u，換成底板的大小
    const g = geoRef.current
    const c = g?.shapes[k]
    const p = at(e)
    const ut = g && c ? Math.min(g.u * 0.8, (c.w - 24) / 4) : 1
    const off = g && c ? { x: ((p.x - c.x) * g.u) / ut, y: ((p.y - (c.y + 0.11 * ut)) * g.u) / ut } : { x: 0, y: 0 }
    dragRef.current = { pid: e.pointerId, b: pieceOf(k), from: null, sx: e.clientX, sy: e.clientY, moved: false, off }
    ;(dragRef.current as { k?: number }).k = k
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* 有些瀏覽器拿不到 */
    }
  }
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current
    if (!d || d.pid !== e.pointerId) return
    if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < DRAG_PX) return
    d.moved = true
    idle.poke()
    const p = at(e)
    setDrag({ b: d.b, x: p.x - d.off.x, y: p.y - d.off.y })
  }
  const up = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current
    if (!d || d.pid !== e.pointerId) return
    dragRef.current = null
    if (!d.moved) {
      if (d.from != null) {
        // 點一下放好的積木：放回原位（沒有動）
        put([...bricksRef.current, d.b])
        setDrag(null)
        return
      }
      sfx.tap()
      const k = (d as { k?: number }).k ?? null
      setLifted((l) => (l === k ? null : k))
      return
    }
    const p = at(e)
    const q = { x: p.x - d.off.x, y: p.y - d.off.y }
    const ok = drop(d.b, q)
    if (!ok && d.from != null && !onBoard(q)) sfx.whoosh()
    passTurn(ok, d.from == null)
  }
  const cancel = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current
    if (!d || d.pid !== e.pointerId) return
    dragRef.current = null
    if (d.from != null) put([...bricksRef.current, d.b])
    setDrag(null)
  }

  /** 點到哪一塊（最上面那層的先） */
  const hitBrick = (g: FreeGeo, p: { x: number; y: number }) =>
    [...bricksRef.current]
      .map((b, i) => ({ b, i }))
      .sort((a, b) => b.b.z - a.b.z)
      .find(({ b }) => {
        const q = toPx(g, false, b.x, b.z, 0)
        return p.x >= q.x && p.x <= q.x + b.w * g.u && p.y <= q.y && p.y >= q.y - g.u
      })

  // ── 底板：拿著一種積木時點一下就放；按住上面沒壓著東西的積木可以拖走 ──
  const downBoard = (e: ReactPointerEvent<HTMLDivElement>) => {
    idle.poke()
    if (resting) setPoke((k) => k + 1)
    if (!firstFinger(e.nativeEvent) || ended.current) return
    setHand(null)
    const g = geoRef.current
    if (!g) return
    const p = at(e)
    if (!onBoard(p)) return
    const list = bricksRef.current
    const hit = hitBrick(g, p)
    if (hit) {
      if (covered(list, hit.b)) return notYet.ping(p.x, p.y)
      // 拿起來：先從底板拿掉（拖的時候畫在手指下面）
      put(list.filter((_, i) => i !== hit.i))
      const c = toPx(g, false, hit.b.x + hit.b.w / 2, hit.b.z + 0.5, 0)
      dragRef.current = { pid: e.pointerId, b: hit.b, from: hit.i, sx: e.clientX, sy: e.clientY, moved: false, off: { x: p.x - c.x, y: p.y - c.y } }
      setDrag({ b: hit.b, ...c })
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        /* 有些瀏覽器拿不到 */
      }
      return
    }
    if (lifted != null) {
      passTurn(drop(pieceOf(lifted), p), true)
      return
    }
  }

  const finish = async () => {
    if (ended.current) return
    const g = geoRef.current
    if (!bricksRef.current.length) {
      void say('bk.free.empty')
      if (g) setHand({ x: (g.shapes[1].x / g.w) * 100, y: (g.shapes[1].y / g.h) * 100, tap: Date.now() })
      return
    }
    ended.current = true
    idle.stop()
    setHand(null)
    setLifted(null)
    setDone(true)
    sfx.done()
    // 喀嚓：先拍照存起來，再讓恐龍推倒（他蓋了很久的東西不會「被弄壞就沒了」）
    setSnap(Date.now())
    sfx.crack()
    const list = bricksRef.current
    await within(
      Promise.resolve().then(async () => {
        const svg = thumbSvg.current
        if (svg) await saveDrawing('blocks-free', '積木作品', await svgThumb(svg, 480), list.map(({ x, z, w, color, shape }) => ({ x, z, w, color, shape })))
      }),
      3000,
      undefined,
    )
    if (!live.current) return
    await say('bk.free.done')
    if (!live.current || bedtimeIfDue()) return
    // 恐龍推倒塔（T-185）：倒完、說完才停在「再蓋一個／回首頁」
    onTopple(true)
    await new Promise<void>((end) => setTopple({ bricks: list, end }))
    if (!live.current || bedtimeIfDue()) return
    onDone()
  }

  const g = geo
  const handSize = g ? `${Math.round(Math.min(110, Math.max(70, g.h * 0.13)))}px` : '90px'
  return (
    <div className={`bk bk-free${done ? ' is-done' : ''}${resting ? ' is-resting' : ''}`} data-logic-game="blocks-free" data-bricks={bricks.length} data-done={done ? '1' : undefined} data-toppling={topple ? '1' : undefined} data-two={two ? '1' : undefined} data-turn={two ? turn : undefined}>
      <div className="bk-play" ref={area} onPointerDown={downBoard} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}>
        {g && (
          <>
            <svg className="bk-board" width={g.w} height={g.h} viewBox={`0 0 ${g.w} ${g.h}`} aria-hidden="true">
              <g transform={`translate(${g.ox} ${g.gy}) scale(${g.u / U})`}>
                <Plate cols={FREE_COLS} v="flat" />
                {/* 推倒塔的時候積木交給 ToppleStage 畫（每一塊自己倒） */}
                <BrickSet bricks={topple ? [] : bricks} v="flat" />
              </g>
            </svg>
            {!done && (
              <>
                {FREE_COLORS.map((c, i) => (
                  <button
                    key={c}
                    type="button"
                    className={`bk-swatch${color === c ? ' is-on' : ''}`}
                    data-color={c}
                    aria-label={`${COLORS[c].zh}色`}
                    style={{ left: g.colors[i].x - g.colors[i].w / 2, top: g.colors[i].y - g.colors[i].h / 2, width: g.colors[i].w, height: g.colors[i].h }}
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      if (!firstFinger(e.nativeEvent)) return
                      idle.poke()
                      sfx.tap()
                      setColor(c)
                    }}
                  >
                    <span style={{ background: COLORS[c].hex }} />
                  </button>
                ))}
                {FREE_SHAPES.map((s, k) => {
                  const c = g.shapes[k]
                  const b = pieceOf(k)
                  const ut = Math.min(g.u * 0.8, (c.w - 24) / 4)
                  return (
                    <div
                      key={k}
                      className={`bk-cell bk-shape${lifted === k ? ' is-lifted' : ''}`}
                      data-shape={`${s.shape}-${s.w}`}
                      role="button"
                      aria-label={`積木 ${s.shape} ${s.w}`}
                      style={{ left: c.x - c.w / 2, top: c.y - c.h / 2, width: c.w, height: c.h }}
                      onPointerDown={(e) => downShape(e, k)}
                    >
                      <div className="bk-piece" style={{ transform: `translate(${c.w / 2}px, ${c.h / 2 + 0.11 * ut}px) scale(${ut / g.u})` }}>
                        <BrickPiece b={b} v="flat" unit={g.u} />
                      </div>
                    </div>
                  )
                })}
                <div className="bk-btn" style={{ left: g.check.x - g.check.w / 2, top: g.check.y - g.check.h / 2, width: g.check.w, height: g.check.h }} onPointerDown={(e) => e.stopPropagation()}>
                  <CheckButton onPress={() => void finish()} guard={() => !!dragRef.current} />
                </div>
                <div className="bk-btn" style={{ left: g.clear.x - g.clear.w / 2, top: g.clear.y - g.clear.h / 2, width: g.clear.w, height: g.clear.h }} onPointerDown={(e) => e.stopPropagation()}>
                  <ClearButton
                    onClear={() => {
                      idle.poke()
                      put([])
                    }}
                  />
                </div>
              </>
            )}
            {!done && g.turn && (
              <>
                <TurnHand side="kid" cell={g.turn.kid} on={turn === 'kid'} poke={handPoke.kid} onTap={tapTurn('kid')} />
                <TurnHand side="big" cell={g.turn.big} on={turn === 'big'} poke={handPoke.big} onTap={tapTurn('big')} />
              </>
            )}
            {drag && (
              <div className="bk-piece is-drag" style={{ transform: `translate(${drag.x}px, ${drag.y}px)` }}>
                <BrickPiece b={drag.b} v="flat" unit={g.u} />
              </div>
            )}
          </>
        )}
        {g && topple && <ToppleStage geo={g} bricks={topple.bricks} buildMs={performance.now() - t0.current} two={two ? { turns: turns.current } : undefined} onEnd={topple.end} />}
        <SnapFlash at={snap} />
        <AnimatePresence>{hand && <Hand key="hand" x={hand.x} y={hand.y} tap={hand.tap} beckon={hand.beckon} size={handSize} cuff="#F1D27C" />}</AnimatePresence>
        {notYet.view}
        <div className="bk-thumb" aria-hidden="true">
          <FreePic bricks={bricks} svgRef={thumbSvg} />
        </div>
      </div>
      {resting && <DoneChoices again={onAgain} againArt={<FreeArt />} againLabel="再蓋一個" line="bk.free.again" home={() => go({ name: 'home' }, { back: true })} poke={poke} />}
    </div>
  )
}
