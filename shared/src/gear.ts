import type { Localized } from './family.ts'
import { ELEMENTS, type Element } from './species.ts'

export const GEAR_IDS = [
  'stickyNote',
  'powerBank',
  'bubbleWrap',
  'helmet',
  'coupon',
  'plug',
  'spikyCase',
  'bandaid',
  'alarmClock',
  'sparkler',
] as const
export type GearId = (typeof GEAR_IDS)[number]

export interface Gear {
  name: Localized
  description: Localized
  /** Pixel shards spent to craft one. */
  cost: Partial<Record<Element, number>>
}

const n = (zh: string, en: string, ja: string): Localized => ({ 'zh-TW': zh, en, ja })

export const GEARS: Record<GearId, Gear> = {
  stickyNote: {
    name: n('便利貼', 'Sticky Note', 'ふせん'),
    description: n('一次：異常只持續 1 回合。', 'Once: an ailment lasts 1 turn.', '一度だけ状態異常が1ターンに。'),
    cost: { water: 10, wood: 10 },
  },
  powerBank: {
    name: n('行動電源', 'Power Bank', 'モバイル電源'),
    description: n('首發出戰時多 1 能量。', 'Leads with +1 energy.', '先頭で出るとエナジー+1。'),
    cost: { electric: 30 },
  },
  bubbleWrap: {
    name: n('泡泡紙', 'Bubble Wrap', 'プチプチ'),
    description: n('第一次受到的傷害少四分之一。', 'First hit taken hurts 25% less.', '最初のダメージ25%減。'),
    cost: { water: 30 },
  },
  helmet: {
    name: n('安全帽', 'Hard Hat', 'ヘルメット'),
    description: n('不會被爆擊。', 'Cannot be critically hit.', '急所に当たらない。'),
    cost: { fire: 10, wood: 10 },
  },
  coupon: {
    name: n('集點卡', 'Stamp Card', 'スタンプカード'),
    description: n('打倒對手時回復少量 HP。', 'A knockout restores a little HP.', '相手を倒すとHP少し回復。'),
    cost: { fire: 30 },
  },
  plug: {
    name: n('節能插頭', 'Eco Plug', 'エコプラグ'),
    description: n('使用撞擊時多回 1 能量。', 'Tackle also gives 1 energy.', 'ぶつかりでエナジー+1。'),
    cost: { electric: 15, wood: 15 },
  },
  spikyCase: {
    name: n('防摔殼', 'Spiky Case', 'トゲケース'),
    description: n('被剋制招式打中時反彈傷害。', 'Hurts whoever hits a weak point.', '弱点を突いた相手に反撃。'),
    cost: { wood: 30 },
  },
  bandaid: {
    name: n('OK 繃', 'Bandage', 'ばんそうこう'),
    description: n('一次：HP 剩不到兩成時回 1 能量。', 'Once: +1 energy under 20% HP.', '一度だけHP2割未満で+1。'),
    cost: { wood: 15, water: 15 },
  },
  alarmClock: {
    name: n('鬧鐘', 'Alarm Clock', 'めざまし時計'),
    description: n('一次：第 15 回合起回 1 能量。', 'Once: +1 energy from round 15.', '一度だけ15ターン目以降+1。'),
    cost: { electric: 15, fire: 15 },
  },
  sparkler: {
    name: n('仙女棒', 'Sparkler', 'せんこう花火'),
    description: n('倒下時讓對手灼燒 1 回合。', 'Fainting burns the foe 1 turn.', '倒れると相手を1ターンやけど。'),
    cost: { fire: 15, water: 15 },
  },
}

/** Every copy the player has, in the bag or worn. Only crafting ever raises it. */
export function gearOwned(
  player: { gear: Partial<Record<GearId, number>>; monsters: Record<string, { gear?: GearId }> },
  gear: GearId,
): number {
  return (player.gear[gear] ?? 0) + Object.values(player.monsters).filter((monster) => monster.gear === gear).length
}

/** The shards still missing to craft one, or null when the player can pay. */
export function gearShortfall(shards: Record<Element, number>, gear: GearId): Partial<Record<Element, number>> | null {
  const { cost } = GEARS[gear]
  const missing = ELEMENTS.filter((element) => (cost[element] ?? 0) > shards[element])
  return missing.length === 0 ? null : Object.fromEntries(missing.map((element) => [element, cost[element]! - shards[element]]))
}
