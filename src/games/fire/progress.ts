import { getKV, setKV } from '../../lib/db'
import { FRESH, PLACES, type FireState } from './plan'

/** 上次去哪裡（換著出用；不是進度，沒有級數） */
export const FIRE_KEY = 'fire.state'
export async function loadFire(): Promise<FireState> {
  const s = await getKV<Partial<FireState> | null>(FIRE_KEY, null)
  if (!s || typeof s !== 'object') return FRESH
  return { place: PLACES.find((p) => p === s.place) ?? null, rounds: typeof s.rounds === 'number' && s.rounds > 0 ? Math.floor(s.rounds) : 0 }
}
export const saveFire = (s: FireState) => setKV(FIRE_KEY, s)
