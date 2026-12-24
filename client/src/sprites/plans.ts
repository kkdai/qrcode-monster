import type { Plan } from '@qrm/shared'
import { cactus, cocoon, grub, lantern, moth, mushroom, serpent } from './plans/growers.ts'
import * as fire from './plans/second-fire.ts'
import * as water from './plans/second-water.ts'
import * as electric from './plans/second-electric.ts'
import * as wood from './plans/second-wood.ts'
import * as eventElectric from './plans/third-electric.ts'
import * as eventFire from './plans/third-fire.ts'
import * as eventWater from './plans/third-water.ts'
import * as eventWood from './plans/third-wood.ts'
import type { Template } from './plans/kit.ts'
import { blob, clam, fish, frog, jelly, snail, turtle } from './plans/swimmers.ts'
import { biped, bird, lizard, quad } from './plans/walkers.ts'

export const TEMPLATES: Record<Plan, Template> = {
  quad, biped, bird, serpent, turtle, clam, jelly, blob, fish, frog, lizard, grub, cocoon, moth, mushroom, cactus,
  lantern, snail,
  ...fire, ...water, ...electric, ...wood,
  ...eventFire, ...eventWater, ...eventElectric, ...eventWood,
}
