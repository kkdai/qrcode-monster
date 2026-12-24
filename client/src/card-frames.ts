import type { CardFrameId } from '@qrm/shared'

export interface CardFrameStyle {
  outer: number
  inner: number
  accent: number
  bg: number
  hexOuter: string
  hexInner: string
  hexAccent: string
  bgTop: string
  bgMid: string
  bgBottom: string
}

/** Pure palette table for seasonal card frames (Phaser-free so card.ts & Node tests can import directly). */
export const CARD_FRAME_STYLES: Record<CardFrameId, CardFrameStyle> = {
  default: {
    outer: 0x1b1630,
    inner: 0xc8bca0,
    accent: 0xf5c542,
    bg: 0xfdf6e3,
    hexOuter: '#f5c542',
    hexInner: '#b5e3ff',
    hexAccent: '#d8e8ff',
    bgTop: '#2a3c74',
    bgMid: '#1d2450',
    bgBottom: '#121530',
  },
  bronze: {
    outer: 0x9b5418,
    inner: 0xd98a44,
    accent: 0xf4c28e,
    bg: 0xfff6ec,
    hexOuter: '#d98a44',
    hexInner: '#f4c28e',
    hexAccent: '#ffdcb8',
    bgTop: '#5c2e14',
    bgMid: '#3a1d0f',
    bgBottom: '#221008',
  },
  silver: {
    outer: 0x4c6e91,
    inner: 0x9fc2de,
    accent: 0xe6f4ff,
    bg: 0xf4f9ff,
    hexOuter: '#b8d6ec',
    hexInner: '#ffffff',
    hexAccent: '#78b2de',
    bgTop: '#244162',
    bgMid: '#1a2f48',
    bgBottom: '#101d2e',
  },
  gold: {
    outer: 0xb87600,
    inner: 0xf5c542,
    accent: 0xfff2a6,
    bg: 0xfffbec,
    hexOuter: '#ffd038',
    hexInner: '#fff4b8',
    hexAccent: '#f28b30',
    bgTop: '#5e3c08',
    bgMid: '#3c2506',
    bgBottom: '#221404',
  },
  master: {
    outer: 0x6f28b8,
    inner: 0xd088ff,
    accent: 0xffd84d,
    bg: 0xfaf2ff,
    hexOuter: '#d088ff',
    hexInner: '#ffd84d',
    hexAccent: '#ff70c8',
    bgTop: '#471878',
    bgMid: '#2a104c',
    bgBottom: '#16082c',
  },
}
