// 請朋友吃的東西（養成設計 1-3）：id 是 Fluent Emoji 的圖示名稱，en 是念的名字（只念，不考）。
// 甜的只有一樣（杯子蛋糕），其他是一般的食物。
import type { ArtCat } from './sticker-art'

export const FOODS = [
  { id: 'red-apple', en: 'Apple', zh: '蘋果' },
  { id: 'banana', en: 'Banana', zh: '香蕉' },
  { id: 'watermelon', en: 'Watermelon', zh: '西瓜' },
  { id: 'strawberry', en: 'Strawberry', zh: '草莓' },
  { id: 'carrot', en: 'Carrot', zh: '紅蘿蔔' },
  { id: 'broccoli', en: 'Broccoli', zh: '花椰菜' },
  { id: 'bread', en: 'Bread', zh: '麵包' },
  { id: 'cheese-wedge', en: 'Cheese', zh: '起司' },
  { id: 'ear-of-corn', en: 'Corn', zh: '玉米' },
  { id: 'poultry-leg', en: 'Chicken', zh: '雞腿' },
  { id: 'cupcake', en: 'Cupcake', zh: '杯子蛋糕' },
  { id: 'hot-pepper', en: 'Hot pepper', zh: '辣椒' },
] as const
/** 給 scripts/build-emoji.ts */
export const FOOD_ICONS = FOODS.map((f) => f.id)
export type FoodId = (typeof FOODS)[number]['id']
export const foodOf = (id: string) => FOODS.find((f) => f.id === id)

/** 每一類第一樣最愛從這裡挑（第二樣隨機） */
export const FAV_FOODS_BY_CAT: Record<ArtCat, FoodId[]> = {
  dino: ['poultry-leg', 'watermelon', 'broccoli'],
  car: ['ear-of-corn', 'bread', 'cheese-wedge'],
  animal: ['carrot', 'banana', 'red-apple'],
  sea: ['broccoli', 'ear-of-corn', 'watermelon'],
  bug: ['strawberry', 'red-apple', 'watermelon'],
  fruit: ['cheese-wedge', 'bread', 'ear-of-corn'],
  treat: ['strawberry', 'banana', 'cheese-wedge'],
  sky: ['cupcake', 'bread', 'strawberry'],
  toy: ['red-apple', 'cupcake', 'banana'],
}
