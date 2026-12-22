import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Dino } from '../art/Dino'
import { GatePanel, ParentCorner } from '../ui/ParentGate'
import { overlay, overlayPanel } from '../ui/motion'
import { go } from '../lib/nav'
import { say } from '../lib/audio'
import { grantExtra } from '../lib/session'
import { homeStyleOf, useSettings } from '../lib/settings'
import { album } from '../lib/achievements'
import { ArtSticker } from '../ui/StickerArt'

/** 每日時間到：豆豆睡著了。家長按住右上角 3 秒可以延長 */
export function Bedtime() {
  const [gate, setGate] = useState(false)
  const [menu, setMenu] = useState(false)
  const settings = useSettings()
  /** 恐龍朋友圖鑑（T-203）：最新的幾位朋友跟豆豆一起睡（一天一次的晚安，家長 2026-12-22 第 4 題） */
  const [friends] = useState(() => (homeStyleOf(settings) === 'friends' ? album().filter((s) => s.def.art).slice(-5) : []))

  useEffect(() => {
    void say('bedtime')
  }, [])

  return (
    <div className="screen bedtime">
      <svg viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} aria-hidden="true">
        {Array.from({ length: 26 }, (_, i) => (
          <circle key={i} cx={(i * 137) % 1200} cy={(i * 89) % 420} r={(i % 3) + 2} fill="#F3EEE4" opacity={0.25 + (i % 4) * 0.15} />
        ))}
        <circle cx={960} cy={160} r={70} fill="#F6DE95" />
        <circle cx={990} cy={140} r={62} fill="#3b4560" />
        <path d="M0 640 Q600 590 1200 640 V800 H0 Z" fill="#2F374D" />
        <rect x={360} y={560} width={480} height={90} rx={30} fill="#A3C4E4" opacity={0.55} />
      </svg>
      {/* 睡覺的畫面整個靜止：恐龍不起伏，z 飄上去一次就停在那裡（不一直淡入淡出） */}
      <div style={{ position: 'absolute', left: '50%', bottom: '18vh', width: '34vmin', marginLeft: '-17vmin' }}>
        <Dino who="dodo" mood="sleep" size="100%" />
      </div>
      {friends.length > 0 && (
        <div className="bed-friends" aria-hidden="true">
          {friends.map((s) => (
            <span key={s.key} className="bed-friend">
              <ArtSticker art={s.def.art!} seed={s.def.seed ?? 0} />
            </span>
          ))}
        </div>
      )}
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          style={{ position: 'absolute', left: '58%', top: '34%', fontFamily: 'Fredoka', fontSize: 40 + i * 10, color: '#F3EEE4' }}
          initial={{ y: 0, x: 0, opacity: 0 }}
          animate={{ y: -40 - i * 40, x: 14 + i * 13, opacity: 1 - i * 0.25 }}
          transition={{ duration: 2.4, delay: 0.6 + i * 0.7, ease: 'easeOut' }}
          aria-hidden="true"
        >
          z
        </motion.span>
      ))}
      {!gate && !menu && <ParentCorner onOpen={() => setGate(true)} color="rgba(243,238,228,0.5)" />}
      <div className="note">家長：按住右上角 3 秒可以延長時間</div>
      {/* 閘門 → 延長時間的選單：同一層遮罩，只換面板（遮罩不會淡出又淡入） */}
      <AnimatePresence>
        {(gate || menu) && (
          <motion.div key="gate" className="gate-backdrop" variants={overlay} initial="initial" animate="enter" exit="exit" onPointerDown={(e) => gate && e.target === e.currentTarget && setGate(false)}>
            {gate ? (
              <GatePanel
                key="q"
                title="延長遊戲時間"
                onCancel={() => setGate(false)}
                onPass={() => {
                  setGate(false)
                  setMenu(true)
                }}
              />
            ) : (
              <motion.div key="menu" className="gate" variants={overlayPanel} initial="initial" animate="enter">
                <h2>要怎麼做呢？</h2>
                <p>今天的時間已經用完了</p>
                <div className="row stack">
                  {[10, 20].map((m) => (
                    <button
                      key={m}
                      className="primary"
                      onClick={() => {
                        grantExtra(m)
                        go({ name: 'home' })
                      }}
                    >
                      再玩 {m} 分鐘
                    </button>
                  ))}
                  <button onClick={() => go({ name: 'parent' })}>進入家長區</button>
                  <button onClick={() => setMenu(false)}>維持休息</button>
                </div>
              </motion.div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
