/** The fixed monsters the site shows off, shared by the page and scripts/about-og.ts. */
import { STARTERS, withFamily, type Element, type Genome } from '@qrm/shared'

/** A common monster of one family. The fire starter's bytes roll common, and moving family keeps them. */
export const showcaseGenome = (element: Element, family: number): Genome => withFamily(STARTERS.fire, element, family)

/** Family positions in FAMILY_NAMES, which only ever grows at the end. */
export const BOBA = { element: 'water', family: 15 } as const
export const PEPPINCH = { element: 'fire', family: 8 } as const
export const RADIOPUP = { element: 'electric', family: 15 } as const
export const YAMOLE = { element: 'wood', family: 14 } as const
