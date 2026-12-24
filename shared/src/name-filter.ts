import type { Language } from './names.ts'

/**
 * Basic three-language filter table for public trainer cards.
 * Names matching any entry are masked as a localized "Trainer XXXX" without forcing a rename.
 */
export const BLOCKED_NAME_TERMS: readonly string[] = [
  // English
  'fuck', 'shit', 'bitch', 'asshole', 'bastard', 'cunt', 'dick', 'pussy', 'slut', 'whore',
  'nigger', 'nigga', 'faggot', 'retard', 'nazi', 'hitler', 'rape', 'porn', 'hentai',
  // Traditional Chinese
  '幹你', '靠北', '靠腰', '雞掰', '機掰', '操你', '肏你', '他媽', '你媽', '媽的',
  '王八', '賤人', '婊子', '智障', '白痴', '低能', '腦殘', '去死', '色情', '約炮',
  // Japanese
  '死ね', 'しね', '殺す', 'ころす', 'くそ', 'クソ', 'ばか', 'バカ', 'あほ', 'アホ',
  'きちがい', 'キチガイ', 'まんこ', 'マンコ', 'ちんこ', 'チンコ', 'セックス', 'レイプ', 'エロ',
  // Contact / URL spam
  'http', 'www', 'dotcom', 'lineid', 'discord', 'telegram',
] as const

const LEET: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  '$': 's',
}

function normalizeForFilter(input: string): string {
  const nfkc = input.normalize('NFKC').toLowerCase()
  let out = ''
  for (const ch of nfkc) {
    if (/[\s\p{P}\p{S}\p{C}]/u.test(ch) && !(ch in LEET)) continue
    out += LEET[ch] ?? ch
  }
  return out
}

const DOMAIN_PATTERN = /\.(?:com|net|org|tw|jp|io|gg|me|xyz|co)\b/i

/** True when a trainer name is safe to display publicly on a trainer card. */
export function isPublicNameAllowed(name: string): boolean {
  const trimmed = name.trim()
  if (!trimmed) return false
  if (DOMAIN_PATTERN.test(trimmed)) return false
  const normalized = normalizeForFilter(trimmed)
  if (!normalized) return false
  return !BLOCKED_NAME_TERMS.some((term) => normalized.includes(term))
}

const FALLBACK_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

/** Deterministic 4-character public tag derived from cardId (never playerId). */
export function cardFallbackCode(cardId: string): string {
  let code = ''
  for (let i = 0; i < 4; i++) {
    const ch = cardId.charCodeAt(i % Math.max(1, cardId.length)) || 65 + i
    const mix = (ch * 31 + i * 17 + (cardId.charCodeAt((i + 7) % Math.max(1, cardId.length)) || 0)) >>> 0
    code += FALLBACK_ALPHABET[mix % FALLBACK_ALPHABET.length]!
  }
  return code
}

const FALLBACK_PREFIX: Record<Language, string> = {
  'zh-TW': '訓練家',
  en: 'Trainer',
  ja: 'トレーナー',
}

export function formatCardName(name: string | null, fallbackCode: string, language: Language): string {
  return name ?? `${FALLBACK_PREFIX[language]} ${fallbackCode}`
}
