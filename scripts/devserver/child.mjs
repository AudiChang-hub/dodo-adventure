// 畫面檢查用的 vite（T-199）：由 scripts/devserver/start.mjs 用 IPC 開起來，不要直接跑。
//
// - 埠：有指定就用指定的（strictPort）；沒指定就跟系統要一個空的，佔不到就換一個再試
// - 依賴快取：用 start.mjs 給的 cacheDir（每項檢查自己一份），不跟別的檢查、別的 worktree 搶 node_modules/.vite
// - 不監看檔案（T-199 第二輪）：見下面 createServer 的說明
// - 開好以後先等依賴掃描完、首頁回 200，再告訴父行程可以開始測；每過一關都回報，卡住時父行程說得出卡在哪
// - 父行程不見了（IPC 斷了，例如 verify 被中斷、檢查被硬停）就自己結束，不會留下來佔埠
import net from 'node:net'
import { createServer } from 'vite'

const { port: fixed, cacheDir } = JSON.parse(process.argv[2])
const send = (m) => process.connected && process.send(m)
process.on('disconnect', () => process.exit(0))

/** 跟系統要一個 localhost 上的空埠（vite 預設也是聽 localhost） */
const freePort = () =>
  new Promise((res, rej) => {
    const s = net.createServer()
    s.unref()
    s.on('error', rej)
    s.listen(0, 'localhost', () => {
      const { port } = s.address()
      s.close(() => res(port))
    })
  })

for (let attempt = 1; ; attempt++) {
  const port = fixed || (await freePort())
  let server
  try {
    server = await createServer({
      cacheDir,
      clearScreen: false,
      server: {
        port,
        strictPort: true,
        // 不監看任何檔案。畫面檢查跑的時候不會改原始碼，用不到熱更新。
        // 主 repo 的 public/audio 是真的資料夾（7 千多個 mp3），vite 一開就幫每個檔案同步 fs.watch，
        // 一個 vite 卡住主執行緒 3～7 秒；verify 裡 9 個一起開，加上單元測試，依賴掃描跟著卡住，要好幾分鐘才掃完（12/18 PM 在主 repo 跑，check-toy 等 5 分鐘還沒好）。
        // worktree 不會：整個 worktree 在 .claude 底下，被 vite.config.ts 的 '**/.claude/**' 整個排除，本來就什麼都沒監看。
        // 不用 watch: null：那樣 vite 會關掉解析路徑的快取，實測 9 個一起開更慢（143 秒）。
        // 這裡的 ignored 會接在 vite.config.ts 的後面（mergeConfig），開發時 npm run dev 照舊監看 public/audio。
        watch: { ignored: [() => true] },
      },
    })
    await server.listen()
    send({ listening: true, port })
  } catch (e) {
    await server?.close().catch(() => {})
    // 剛要到的空埠被別人搶先：換一個再試；指定的埠被佔了就直接回報
    if (!fixed && attempt < 5 && /already in use|EADDRINUSE/.test(String(e?.message ?? e))) continue
    console.error(e)
    send({ error: String(e?.message ?? e).split('\n')[0], port })
    process.exit(1)
  }
  server.printUrls()
  // vite 一開好就在背景掃描、打包依賴；先等掃描完，第一個頁面才不會開到一半被「optimized dependencies changed. reloading」整頁重新載入
  await server.environments?.client?.depsOptimizer?.scanProcessing
  send({ scanned: true, port })
  // 首頁真的打得開才算好（vite 自己的請求，不經過瀏覽器）
  const home = `http://localhost:${port}${server.config.base}`
  let status = 0
  for (let i = 0; i < 30 && status !== 200; i++) {
    status = await fetch(home, { signal: AbortSignal.timeout(30_000) }).then((r) => r.status, () => 0)
    if (status !== 200) await new Promise((r) => setTimeout(r, 1000))
  }
  if (status !== 200) {
    send({ error: `首頁 ${home} 回 ${status || '連不上'}`, port })
    process.exit(1)
  }
  const watched = Object.values(server.watcher.getWatched()).reduce((n, list) => n + list.length, 0)
  console.log(`[devserver] ready port=${port} watched=${watched} cacheDir=${cacheDir}`)
  send({ ready: true, port, watched })
  break
}
