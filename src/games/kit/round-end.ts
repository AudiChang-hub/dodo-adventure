// 「這一局玩完了」：停在再玩一次／回首頁的時候（draw/DoneChoices.tsx）通知一下，今天的夥伴會拍手（logic/GameBuddy.tsx）
const subs = new Set<() => void>()
export const roundEnd = () => subs.forEach((f) => f())
export function onRoundEnd(f: () => void) {
  subs.add(f)
  return () => void subs.delete(f)
}
