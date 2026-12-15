// Vite 執行時讀 import.meta.env；產生音檔的 Node 腳本則讀 process.env
// 孩子的稱呼不在這裡：T-176 起只存在裝置本機（lib/child-name.ts），不進打包。
// vite.config.ts 的 envPrefix 只讓 VITE_FIREBASE_* 進打包，.env.local 留著舊的 VITE_CHILD_NAME_* 也不會被寫進 JS。
const viteEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
const nodeEnv = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env

export function env(key: string): string | undefined {
  return viteEnv?.[key] ?? nodeEnv?.[key]
}
