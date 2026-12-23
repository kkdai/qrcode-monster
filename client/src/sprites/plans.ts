import type { Plan } from '@qrm/shared'
import { cactus, cocoon, grub, lantern, moth, mushroom, serpent } from './plans/growers.ts'
import type { Template } from './plans/kit.ts'
import { blob, clam, fish, frog, jelly, snail, turtle } from './plans/swimmers.ts'
import { biped, bird, lizard, quad } from './plans/walkers.ts'

export const TEMPLATES: Record<Plan, Template> = {
  quad, biped, bird, serpent, turtle, clam, jelly, blob, fish, frog, lizard, grub, cocoon, moth, mushroom, cactus,
  lantern, snail,
}
