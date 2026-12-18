// 畫面檢查用的 vite（T-199）：由 scripts/devserver/start.mjs 用 IPC 開起來，不要直接跑。
//
// - 埠：有指定就用指定的（strictPort）；沒指定就跟系統要一個空的，佔不到就換一個再試
// - 依賴快取：用 start.mjs 給的 cacheDir（每項檢查自己一份），不跟別的檢查、別的 worktree 搶 node_modules/.vite
// - 開好以後先等依賴掃描完，再告訴父行程可以開始測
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
    server = await createServer({ cacheDir, clearScreen: false, server: { port, strictPort: true } })
    await server.listen()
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
  console.log(`[devserver] ready port=${port} cacheDir=${cacheDir}`)
  send({ ready: true, port })
  break
}
