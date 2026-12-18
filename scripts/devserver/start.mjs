// 畫面檢查（scripts/check-*.mjs）開關 vite 的共用寫法（T-199）。
//
// 以前每個檢查各自 `spawn('npx.cmd', ['vite', '--port', 固定埠, '--strictPort'], { shell: true, stdio: 'ignore' })`，在 npm run verify 裡會互相弄死：
//   1. 固定埠會撞：check-sticker-fx 和 check-together 都是 4627；別的工作階段、別的 worktree 同時跑同一項也是同一個埠。
//      「埠有沒有人用」是在 vite 真的聽埠以前查的，兩邊都以為沒人用；--strictPort 讓晚到的 vite 直接結束，兩項檢查連到同一個 vite，
//      先跑完的那項把它關掉，另一項就 ERR_CONNECTION_RESET／REFUSED。
//   2. node_modules 是 junction 到主 repo 的，node_modules/.vite 大家共用；vite 的快取 hash 含 root，主 repo 和每個 worktree 的 hash 都不一樣，
//      每次啟動都先刪掉別人寫的 deps 再重新打包。好幾個 vite 同時刪同一個資料夾，Windows 上要十幾秒到一分鐘才開始聽埠；
//      重新打包會把正在用的 deps 換掉（504 Outdated Optimize Dep、optimized dependencies changed. reloading）。
//   3. 經過 shell＋npx 開，記下的 PID 是 cmd.exe，不是 vite；檢查被硬停時 exit 的清理不會跑，vite 留下來一直佔著埠。
//
// 現在：
//   - 埠：沒有指定（<名字>_PORT）就跟系統要空埠，不會撞；有指定照舊用指定的，有人在用就停下來
//   - 快取：每項檢查自己一份 test-results/vite-cache/<名字>（在自己的 repo 或 worktree 底下，不經過 junction）
//   - 直接用 node 開 vite（scripts/devserver/child.mjs），PID 就是 vite 自己；結束時只關這個 PID；父行程不見了 vite 也會自己結束
//   - vite 的輸出寫到 test-results/vite/<名字>.log；vite 不是檢查關的卻停了，會印一行說明
//   - 不監看檔案、等依賴掃描完而且首頁回 200 才開始測（原因見 child.mjs）
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

/**
 * 開一個這項檢查自己用的 vite，等它好了才回來。
 * @param {{ name: string, portEnv: string, tail: string }} o
 *   name：log、快取資料夾的名字；portEnv：可以指定埠的環境變數；tail：開不起來時接在說明後面的那句（verify 看得懂的「? 項」）
 * @returns {Promise<{ origin: string, port: number, watched: number, kill: () => void }>} origin 像 http://localhost:54321；watched 是 vite 監看的檔案數（應該是 0）
 */
export async function startVite({ name, portEnv, tail }) {
  const fixed = Number(process.env[portEnv] || 0)
  const fail = (why) => {
    console.log(`${why}。${tail}`)
    process.exit(1)
  }
  if (fixed) {
    let used = false
    try {
      await fetch(`http://localhost:${fixed}/`)
      used = true
    } catch {
      /* 沒人用，好 */
    }
    // 量到的會是別人的程式（上一次沒關掉的 vite、別的工作階段），直接停下來
    if (used) fail(`埠 ${fixed} 已經有程式在用：換 ${portEnv} 再跑（或不要設，自動找空的埠）`)
  }

  const logDir = path.join(root, 'test-results', 'vite')
  fs.mkdirSync(logDir, { recursive: true })
  const logFile = path.join(logDir, `${name}.log`)
  const rel = path.relative(root, logFile).replaceAll('\\', '/')
  const fd = fs.openSync(logFile, 'w')
  const cacheDir = path.join(root, 'test-results', 'vite-cache', name)
  const child = spawn(process.execPath, [path.join(root, 'scripts', 'devserver', 'child.mjs'), JSON.stringify({ port: fixed, cacheDir })], {
    cwd: root,
    stdio: ['ignore', fd, fd, 'ipc'],
    // log 不要顏色碼（picocolors 看到 FORCE_COLOR 不管值是什麼都會上色，verify 會傳 FORCE_COLOR=0 進來）
    env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'FORCE_COLOR')), NO_COLOR: '1' },
    windowsHide: true,
  })
  fs.closeSync(fd)

  let stopping = false
  /** 關掉自己開的 vite：只關這個 PID（和它底下的） */
  const kill = () => {
    if (stopping || child.exitCode != null || child.signalCode != null) return
    stopping = true
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    else child.kill()
  }
  process.on('exit', kill)
  child.on('exit', (code, signal) => {
    try {
      fs.appendFileSync(logFile, `[devserver] vite 結束：exit ${code} signal ${signal}${stopping ? '（檢查跑完關掉的）' : '（不是檢查關的）'}\n`)
    } catch {
      /* 寫不進去也沒關係 */
    }
    if (!stopping) console.log(`vite 自己停了（exit ${code ?? signal}），見 ${rel}`)
  })

  // 卡住時說得出卡在哪一關：還沒聽埠／聽埠了但依賴還沒掃完／掃完了但首頁還沒回 200
  let stage = '還沒開始聽埠'
  const msg = await new Promise((res) => {
    const timer = setTimeout(() => res({ error: `等了 5 分鐘還沒好（${stage}）` }), 300_000)
    child.on('message', (m) => {
      if (m?.listening) stage = `已經聽埠 ${m.port}，依賴還沒掃完`
      if (m?.scanned) stage = `依賴掃完了，首頁還沒回 200`
      if (m?.ready || m?.error) {
        clearTimeout(timer)
        res(m)
      }
    })
    child.on('exit', (code) => {
      clearTimeout(timer)
      res({ error: `還沒好就結束了（exit ${code}）` })
    })
  })
  if (msg.error) fail(`vite 沒有起來：${msg.error}，見 ${rel}`)
  // 不要讓 vite 撐著檢查不結束（檢查自己 process.exit 或跑完時 kill）
  child.unref()
  child.channel?.unref()
  return { origin: `http://localhost:${msg.port}`, port: msg.port, watched: msg.watched, kill }
}
