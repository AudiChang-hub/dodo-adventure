// 消防車救援的台詞：全部英文、豆豆說，每句 ≤ 6 個字。語氣是「一起幫忙」，不緊張、不嚇人。content/lines.ts import 這個檔。
import { def } from '../../content/registry'

def('fr.bell', 'dodo', 'Tap the fire truck, buddy!')
def('fr.go', 'dodo', "Let's go help!")
def('fr.tree', 'dodo', 'Look! || Smoke by the tree!')
def('fr.roof', 'dodo', 'Look! || Smoke by the house!')
def('fr.cake', 'dodo', 'Look! || So many candles!')
def('fr.camp', 'dodo', 'Look! || Smoke at the camp!')
def('fr.spray', 'dodo', 'Hold to spray water!')
def('fr.clear', 'dodo', 'Hooray! || All clear!')
def('fr.ladder', 'dodo', 'Now tap the ladder!')
def('fr.up', 'dodo', 'Up, up, up!')
def('fr.thanks', 'dodo', 'Thank you, buddy!')
def('fr.cat', 'dodo', 'Ooh! || A little cat!')
def('fr.watermelon', 'dodo', 'Ooh! || A big watermelon!')
def('fr.home', 'dodo', 'Good job! Water break!')
def('fr.again', 'dodo', 'Help again?')

export const FIRE_LINE_KEYS = ['fr.bell', 'fr.go', 'fr.tree', 'fr.roof', 'fr.cake', 'fr.camp', 'fr.spray', 'fr.clear', 'fr.ladder', 'fr.up', 'fr.thanks', 'fr.cat', 'fr.watermelon', 'fr.home', 'fr.again'] as const
