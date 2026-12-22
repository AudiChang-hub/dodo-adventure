// 畫路開車的台詞：全部英文、豆豆說，每句 ≤ 6 個字。「Or go home?」沿用 d.next.home。content/lines.ts import 這個檔。
import { def } from '../../content/registry'

def('drv.pick', 'dodo', 'Pick a car, buddy!')
def('drv.draw', 'dodo', 'Draw a road for the car!')
def('drv.go.ask', 'dodo', 'Ready? Tap go!')
def('drv.go', 'dodo', 'Beep beep! Here we go!')
def('drv.puddle', 'dodo', 'Splash!')
def('drv.bridge', 'dodo', 'Over the bridge!')
def('drv.ramp', 'dodo', 'Whee! Up and down!')
def('drv.cross', 'dodo', 'Stop! Let them cross.')
def('drv.ride', 'dodo', 'Hop in, little dinosaur!')
def('drv.night', 'dodo', 'Night night, car!')
def('drv.done', 'dodo', 'You made a road!')
def('drv.again', 'dodo', 'Another road?')

export const DRIVE_LINE_KEYS = ['drv.pick', 'drv.draw', 'drv.go.ask', 'drv.go', 'drv.puddle', 'drv.bridge', 'drv.ramp', 'drv.cross', 'drv.ride', 'drv.night', 'drv.done', 'drv.again'] as const
