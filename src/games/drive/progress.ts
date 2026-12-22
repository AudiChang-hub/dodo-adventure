import { getKV, setKV } from '../../lib/db'
import { FRESH, WEATHERS, type DriveState } from './plan'

/** 最近開過的車、天氣（換著出用；不是進度，沒有級數） */
export const DRIVE_KEY = 'drive.state'
export async function loadDrive(): Promise<DriveState> {
  const s = await getKV<Partial<DriveState> | null>(DRIVE_KEY, null)
  if (!s || typeof s !== 'object') return FRESH
  return {
    cars: Array.isArray(s.cars) ? s.cars.filter((c) => typeof c === 'string') : [],
    weather: WEATHERS.find((w) => w === s.weather) ?? null,
    rounds: typeof s.rounds === 'number' && s.rounds > 0 ? Math.floor(s.rounds) : 0,
  }
}
export const saveDrive = (s: DriveState) => setKV(DRIVE_KEY, s)
