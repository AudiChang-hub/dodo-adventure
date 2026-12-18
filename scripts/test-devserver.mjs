#!/usr/bin/env node
// 重現測試（T-199）：畫面檢查的 vite（scripts/devserver/start.mjs）同時開兩個不會互相弄死。
//
//   node scripts/test-devserver.mjs            測現在的 start.mjs，全部通過才 exit 0
//   node scripts/test-devserver.mjs --legacy   對照組：照 T-199 以前的寫法開（兩個都 npx.cmd vite --port 同一個埠 --strictPort，經過 shell），應該失敗
//
// 當初的情境：check-sticker-fx 和 check-together 在 npm run verify 裡同時開 vite、都用 4627，
// 晚到的 vite 被 --strictPort 弄掉，兩項連到同一個 vite，先跑完的關掉它，另一項就 ERR_CONNECTION_RESET／REFUSED。
// 這裡檢查（只看外面量得到的，不看 start.mjs 怎麼寫）：
//   1. 同時開兩個（不指定埠）：埠不一樣，兩個都回 200
//   2. 依賴快取（cacheDir）不一樣，也不在經過 junction 共用的 node_modules 底下（從 vite 改寫過的 import 路徑看）
//   3. 聽埠的 PID 不一樣，而且是這個測試直接開的子行程（不是經過 cmd.exe、npx 開的）
//   4. 關掉 A：A 的 PID 不在了、A 的埠沒人聽；B 的 PID 還在、B 照舊回 200
//   5. 再關掉 B：B 的 PID 也不在了
//   6. vite 沒有監看任何檔案（start.mjs 回報的 watched 是 0）。
//      第二輪的情境：主 repo 的 public/audio 是真的資料夾（7 千多個 mp3），vite 一開就每個檔案 fs.watch，主執行緒卡住，
//      verify 裡 9 個一起開，依賴掃描好幾分鐘都掃不完。改之前在主 repo 量是 8206 個；在 worktree 本來就是 0（整個 worktree 被 '**/.claude/**' 排除）
// 輸出照單元測試的格式（ok N／not ok N，最後 ALL PASS），verify 的 id 是 test-devserver。
import { spawn, spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startVite } from './devserver/start.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const legacy = process.argv.includes('--legacy')
const BASE = '/dodo-adventure/'
const win = process.platform === 'win32'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// 整個測試最多 4 分鐘，卡住就算失敗（exit 時 start.mjs 會關掉自己開的 vite）
setTimeout(() => {
  console.log('not ok 超過 4 分鐘還沒跑完')
  process.exit(1)
}, 240_000).unref()

let n = 0
let failed = 0
const check = (cond, name, detail = '') => {
  n++
  if (!cond) failed++
  console.log(`${cond ? 'ok' : 'not ok'} ${n} ${name}${detail ? `（${detail}）` : ''}`)
}

/** HTTP 狀態碼；連不上回 0 */
const status = async (url) => {
  try {
    return (await fetch(url, { signal: AbortSignal.timeout(30_000) })).status
  } catch {
    return 0
  }
}

/** 在這個埠上聽的 PID（找不到回 0） */
function listenerPid(port) {
  if (win) {
    const out = spawnSync('netstat', ['-ano', '-p', 'TCP'], { encoding: 'utf8' }).stdout ?? ''
    for (const line of out.split(/\r?\n/)) {
      const f = line.trim().split(/\s+/)
      if (f.length >= 5 && f[3] === 'LISTENING' && f[1].endsWith(`:${port}`)) return Number(f[4])
    }
    // IPv6 的 localhost 在 netstat -p TCP 看不到，再看 TCPv6
    const out6 = spawnSync('netstat', ['-ano', '-p', 'TCPv6'], { encoding: 'utf8' }).stdout ?? ''
    for (const line of out6.split(/\r?\n/)) {
      const f = line.trim().split(/\s+/)
      if (f.length >= 5 && f[3] === 'LISTENING' && f[1].endsWith(`:${port}`)) return Number(f[4])
    }
    return 0
  }
  const out = spawnSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], { encoding: 'utf8' }).stdout ?? ''
  return Number(out.trim().split(/\s+/)[0] || 0)
}

/** 父行程的 PID（找不到回 0） */
function parentPid(pid) {
  if (!pid) return 0
  if (win) {
    const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', `(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').ParentProcessId`], { encoding: 'utf8' })
    return Number((r.stdout ?? '').trim() || 0)
  }
  return Number((spawnSync('ps', ['-o', 'ppid=', '-p', String(pid)], { encoding: 'utf8' }).stdout ?? '').trim() || 0)
}

const alive = (pid) => {
  if (!pid) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return e.code === 'EPERM'
  }
}

/** 等到 PID 不在（最多 10 秒） */
async function gone(pid) {
  for (let i = 0; i < 50 && alive(pid); i++) await sleep(200)
  return !alive(pid)
}

/** 這個 vite 的依賴快取放哪：看 main.tsx 被改寫後 react 的 import 路徑（…/<cacheDir>/deps/react.js?v=…） */
async function cacheDirOf(origin) {
  try {
    const src = await (await fetch(`${origin}${BASE}src/main.tsx`, { signal: AbortSignal.timeout(60_000) })).text()
    const m = /["']([^"']+)\/deps\/react\.js\?v=/.exec(src)
    return m ? m[1] : ''
  } catch {
    return ''
  }
}

// ── 開法 ─────────────────────────────────────────────────
/** 現在的寫法：scripts/devserver/start.mjs，不指定埠 */
const startNew = (name) => startVite({ name, portEnv: `${name.toUpperCase().replaceAll('-', '_')}_PORT`, tail: 'not ok vite 開不起來' })

/** T-199 以前每項檢查自己寫的開法（照 check-together.mjs 原本的程式），兩項都是同一個固定埠 */
const LEGACY_PORT = Number(process.env.TEST_DEVSERVER_LEGACY_PORT || 4699)
async function startLegacy() {
  const PORT = LEGACY_PORT
  try {
    await fetch(`http://localhost:${PORT}/`)
    console.log(`埠 ${PORT} 已經有程式在用：換 TEST_DEVSERVER_LEGACY_PORT 再跑`)
    process.exit(1)
  } catch {
    /* 沒人用，好 */
  }
  const vite = spawn(win ? 'npx.cmd' : 'npx', ['vite', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'ignore', shell: win })
  const kill = () => {
    if (win) spawnSync('taskkill', ['/pid', String(vite.pid), '/T', '/F'], { stdio: 'ignore' })
    else vite.kill()
  }
  process.on('exit', kill)
  const origin = `http://localhost:${PORT}`
  for (let i = 0; i < 120; i++) {
    if ((await status(`${origin}${BASE}`)) === 200) break
    await sleep(500)
  }
  return { origin, port: PORT, kill }
}

// ── 測試 ─────────────────────────────────────────────────
console.log(legacy ? `對照組：T-199 以前的寫法（npx.cmd vite --port ${LEGACY_PORT} --strictPort，經過 shell），應該失敗` : '現在的寫法：scripts/devserver/start.mjs')
const t0 = Date.now()
// A 先開、B 隔 0.3 秒再開（兩個都還沒開好就同時在開，跟 verify 裡一樣）；稍微錯開是讓舊寫法固定由 A 搶到埠，
// 第 4 段「關掉 A」關的就是兩邊共用的那個 vite，跟當初先跑完的檢查關掉共用的 vite 一樣
const start = legacy ? () => startLegacy() : (name) => startNew(name)
const pa0 = start('test-devserver-a')
await sleep(300)
const [a, b] = await Promise.all([pa0, start('test-devserver-b')])
console.log(`兩個都開好了（${Math.round((Date.now() - t0) / 1000)} 秒）：A ${a.origin}、B ${b.origin}`)

// 1. 埠、200
check(a.port !== b.port, '同時開兩個，埠不一樣', `A ${a.port}、B ${b.port}`)
const [sa, sb] = await Promise.all([status(`${a.origin}${BASE}`), status(`${b.origin}${BASE}`)])
check(sa === 200 && sb === 200, '兩個都回 200', `A ${sa}、B ${sb}`)

// 2. 依賴快取
const [ca, cb] = await Promise.all([cacheDirOf(a.origin), cacheDirOf(b.origin)])
check(!!ca && !!cb && ca !== cb, '兩個的依賴快取（cacheDir）不一樣', `A ${ca || '看不到'}、B ${cb || '看不到'}`)
check(!!ca && !!cb && !/\/node_modules\//.test(ca) && !/\/node_modules\//.test(cb), '依賴快取不在共用的 node_modules 底下')

// 3. PID
const pa = listenerPid(a.port)
const pb = listenerPid(b.port)
check(!!pa && !!pb && pa !== pb, '聽埠的 PID 不一樣', `A ${pa}、B ${pb}`)
const [ppa, ppb] = [parentPid(pa), parentPid(pb)]
check(ppa === process.pid && ppb === process.pid, 'vite 是這個測試直接開的子行程（不經過 shell、npx）', `父行程 A ${ppa}、B ${ppb}，這個測試 ${process.pid}`)

// 6.（先看，關掉以前）不監看檔案
check(a.watched === 0 && b.watched === 0, 'vite 沒有監看任何檔案（主 repo 的 public/audio 有 7 千多個 mp3，每個都 fs.watch 會卡住依賴掃描）', `A ${a.watched ?? '不知道'}、B ${b.watched ?? '不知道'}`)

// 4. 關掉 A，B 照舊
a.kill()
check(await gone(pa), '關掉 A 之後，A 的 PID 不在了', `PID ${pa}`)
check((await status(`${a.origin}${BASE}`)) === 0, '關掉 A 之後，A 的埠沒有人聽')
check(alive(pb), '關掉 A 之後，B 的 PID 還在', `PID ${pb}`)
const sb2 = await status(`${b.origin}${BASE}`)
check(sb2 === 200, '關掉 A 之後，B 還回 200（當初 sticker-fx 和 together 撞 4627 的情境）', `B ${sb2 || '連不上'}`)

// 5. 關掉 B
b.kill()
check(await gone(pb), '關掉 B 之後，B 的 PID 也不在了', `PID ${pb}`)

console.log(failed ? `FAIL：${n} 項裡 ${failed} 項不合格` : 'ALL PASS')
process.exit(failed ? 1 : 0)
