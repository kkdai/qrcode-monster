import { genomeByte, type Genome } from './genome.ts'
import { n, type Localized } from './family.ts'

export const TRAIT_LEVEL = 20

/** The order is part of what a QR code means: append, never reorder. */
export const TRAIT_IDS = [
  'firstStrike',
  'sturdy',
  'powerSave',
  'insulated',
  'fireproof',
  'reflector',
  'recycle',
  'zip',
  'baton',
  'breaker',
  'backup',
  'noiseGuard',
] as const
export type TraitId = (typeof TRAIT_IDS)[number]

export const TRAITS: Record<TraitId, { name: Localized; description: Localized }> = {
  firstStrike: {
    name: n('先手必勝', 'First Strike', 'せんてひっしょう'),
    description: n('上場後第一次出招更快。', 'Faster on its first move.', '登場して最初の行動がはやい。'),
  },
  sturdy: {
    name: n('不倒翁', 'Roly-Poly', 'おきあがりこぼし'),
    description: n('HP 高於約一成時不會被一擊打倒。', 'Above ~1/9 HP, survives any one hit.', 'HPが約1割超なら一撃で倒れない。'),
  },
  powerSave: {
    name: n('省電模式', 'Power Saver', 'しょうエネ'),
    description: n('候場後上場時多 1 能量。', 'Rested on the bench: +1 energy.', '控えで休むと登場時エナジー+1。'),
  },
  insulated: {
    name: n('絕緣體', 'Insulator', 'ぜつえんたい'),
    description: n('不會麻痺。', 'Cannot be paralyzed.', 'まひしない。'),
  },
  fireproof: {
    name: n('防火外套', 'Fire Coat', 'ぼうかコート'),
    description: n('不會灼燒。', 'Cannot be burned.', 'やけどしない。'),
  },
  reflector: {
    name: n('反射膜', 'Mirror Film', 'はんしゃまく'),
    description: n('一次：被剋制招式打中後張開護盾。', 'Once: shields after a weak-point hit.', '一度だけ、弱点を突かれるとシールド。'),
  },
  recycle: {
    name: n('回收再利用', 'Recycler', 'リサイクル'),
    description: n('打倒對手時回復 1 能量。', 'A knockout restores 1 energy.', '相手を倒すとエナジー+1。'),
  },
  zip: {
    name: n('壓縮檔', 'Zip File', 'あっしゅく'),
    description: n('HP 低於三分之一時少受 10% 傷害。', 'Below a third HP, takes 10% less.', 'HPが3分の1未満でダメージ10%減。'),
  },
  baton: {
    name: n('接力棒', 'Baton', 'バトン'),
    description: n('下場或倒下時，接替者多 1 能量。', 'Its replacement gains 1 energy.', '交代や気絶で次の仲間エナジー+1。'),
  },
  breaker: {
    name: n('破解者', 'Cracker', 'かいどくしゃ'),
    description: n('攻擊無視護盾。', 'Its attacks ignore shields.', '攻撃がシールドを無視する。'),
  },
  backup: {
    name: n('備用電源', 'Backup Cell', 'よびでんげん'),
    description: n('一次：能量用光時回復 1。', 'Once: refills 1 energy when empty.', '一度だけ、エナジー0で+1。'),
  },
  noiseGuard: {
    name: n('雜訊抗性', 'Noise Filter', 'ノイズたいせい'),
    description: n('異常少 1 回合，場地傷害減半。', 'Shorter ailments, half field harm.', '状態異常が1ターン短く、場の害半減。'),
  },
}

/**
 * Byte 31 decides the trait because nothing else reads it: 0 to 6 are element, rarity and stats, 7 the
 * family, 8 and 9 the moves, 10 to 15 the looks, 17, 18, 21, 25, 26, 29 and 30 the generation, and
 * 28 the personality. So a trait says nothing about what else a monster is.
 */
export function traitOf(genome: Genome): TraitId {
  return TRAIT_IDS[genomeByte(genome, 31) % TRAIT_IDS.length]!
}

/** The same genome with a chosen trait. Trainers are given ones that suit them; nothing else changes. */
export function withTrait(genome: Genome, trait: TraitId): Genome {
  return genome.slice(0, 62) + TRAIT_IDS.indexOf(trait).toString(16).padStart(2, '0') + genome.slice(64)
}

export function activeTrait(genome: Genome, level: number): TraitId | null {
  return level >= TRAIT_LEVEL ? traitOf(genome) : null
}
