import type Phaser from 'phaser'
import { canvasTexture, stamp } from './pixel.ts'

/** 16×20 walkers. H hair, S skin, E eye, T top, P trousers, B boots, k outline, C cap or accent. */
const HEAD_DOWN = [
  '................',
  '.....kkkkkk.....',
  '...kkHHHHHHkk...',
  '..kHHHHHHHHHHk..',
  '..kHHHHHHHHHHk..',
  '.kHHHSSSSSSHHHk.',
  '.kHHSSSSSSSSHHk.',
  '.kHSSESSSSESSHk.',
  '..kSSESSSSESSk..',
  '..kkSSSSSSSSkk..',
]
const HEAD_UP = [
  '................',
  '.....kkkkkk.....',
  '...kkHHHHHHkk...',
  '..kHHHHHHHHHHk..',
  '..kHHHHHHHHHHk..',
  '.kHHHHHHHHHHHHk.',
  '.kHHHHHHHHHHHHk.',
  '.kHHHHHHHHHHHHk.',
  '..kHHHHHHHHHHk..',
  '..kkSHHHHHHSkk..',
]
const HEAD_SIDE = [
  '................',
  '.....kkkkkk.....',
  '...kkHHHHHHkk...',
  '..kHHHHHHHHHHk..',
  '..kHHHHHHHHHHk..',
  '..kSSSHHHHHHHk..',
  '..kSSSSHHHHHHk..',
  '..kSESSSHHHHHk..',
  '..kSESSSSHHHk...',
  '...kSSSSSSkk....',
]
const BODY = [
  '...kkTCCCCTkk...',
  '..kTTTTCCTTTTk..',
  '.kTkTTTTTTTTkTk.',
  '.kSkTTTTTTTTkSk.',
  '..kkTTTTTTTTkk..',
  '...kPPPPPPPPk...',
]
const BODY_SIDE = [
  '....kTTTTTk.....',
  '...kTTTTTTTk....',
  '...kTTkkTTTk....',
  '...kTTkSkTTk....',
  '...kTTTkTTTk....',
  '....kPPPPPPk....',
]
const LEGS = [
  ['...kPPPkkPPPk...', '...kPPk..kPPk...', '...kBBk..kBBk...', '...kkk....kkk...'],
  ['...kPPPkkPPPk...', '...kBBk..kPPk...', '...kkk...kBBk...', '.........kkk....'],
  ['...kPPPkkPPPk...', '...kPPk..kBBk...', '...kBBk...kkk...', '....kkk.........'],
]
const LEGS_SIDE = [
  ['....kPPPPk......', '.....kPPk.......', '.....kBBk.......', '....kkkk........'],
  ['....kPPPPPk.....', '...kPPk.kPPk....', '..kBBk...kBBk...', '..kkk.....kkk...'],
  ['....kPPPPPk.....', '...kPPk.kPPk....', '..kBBk...kBBk...', '..kkk.....kkk...'],
]

export const LOOKS = {
  hero: { H: '#6b3f2a', T: '#e8553a', C: '#fff2d0', P: '#3a4a7a', B: '#2a2038' },
  professor: { H: '#c9c3d8', T: '#f4f4ff', C: '#5ac8d8', P: '#6a5a78', B: '#2a2038' },
  nurse: { H: '#e8708a', T: '#ffffff', C: '#e8556a', P: '#f2b8c6', B: '#b84860' },
  clerk: { H: '#3a3048', T: '#4a9a6a', C: '#f5c542', P: '#4a4060', B: '#2a2038' },
  rookie: { H: '#f0b040', T: '#4a90d8', C: '#ffffff', P: '#8a6a40', B: '#5a3a28' },
  ranger: { H: '#2f6fb8', T: '#5a9a48', C: '#e8d070', P: '#6a5a38', B: '#3a2a20' },
  champion: { H: '#7a3aa8', T: '#38304a', C: '#f5c542', P: '#2a2038', B: '#181028' },
  villager: { H: '#8a5030', T: '#d8a040', C: '#7a4a90', P: '#5a6a48', B: '#3a2a20' },
  child: { H: '#303858', T: '#70c8a0', C: '#f08060', P: '#4868a0', B: '#2a2038' },
  vendor: { H: '#2c1e2e', T: '#d84a3a', C: '#ffd24a', P: '#3c3448', B: '#201828' },
  chief: { H: '#422030', T: '#8c2848', C: '#f5c542', P: '#282038', B: '#1a1024' },
  sailor: { H: '#4a3828', T: '#2f6ea8', C: '#ffffff', P: '#243c5e', B: '#1e2430' },
  techie: { H: '#3a3048', T: '#f5c542', C: '#48d8ff', P: '#2c3850', B: '#181c28' },
  gamer: { H: '#d858a0', T: '#5a48b8', C: '#80f0c0', P: '#30285a', B: '#1c1838' },
  warden: { H: '#203858', T: '#e8e4f0', C: '#f5c542', P: '#384868', B: '#181c30' },
  farmer: { H: '#5a3a20', T: '#5a9a48', C: '#e8c070', P: '#6a5030', B: '#342418' },
  hiker: { H: '#7a4828', T: '#d86830', C: '#f0e0b0', P: '#506048', B: '#302820' },
  keeper: { H: '#b8c0c8', T: '#2f6a48', C: '#d8c890', P: '#403830', B: '#1c2018' },
  noise: { H: '#ff5ac8', T: '#181028', C: '#48d8ff', P: '#201838', B: '#0c0818' },
  captain: { H: '#d0d6e4', T: '#1e3a66', C: '#f5c542', P: '#1b2840', B: '#141824' },
} as const

export type LookId = keyof typeof LOOKS
export type Facing = 'down' | 'up' | 'left' | 'right'

/** Frames are named `<facing>:<0 standing | 1 | 2 walking>`. */
export function personTexture(scene: Phaser.Scene, look: LookId): string {
  const key = `person:${look}`
  if (scene.textures.exists(key)) return key
  const palette = { k: '#221830', S: '#ffd2a8', E: '#221830', ...LOOKS[look] }
  const facings: Facing[] = ['down', 'up', 'left', 'right']
  canvasTexture(scene, key, 48, 80, (ctx) => {
    facings.forEach((facing, row) => {
      const side = facing === 'left' || facing === 'right'
      const head = side ? HEAD_SIDE : facing === 'up' ? HEAD_UP : HEAD_DOWN
      for (let frame = 0; frame < 3; frame++) {
        const rows = [...head, ...(side ? BODY_SIDE : BODY), ...(side ? LEGS_SIDE : LEGS)[frame]!]
        stamp(ctx, rows, palette, frame * 16, row * 20, facing === 'right')
      }
    })
  })
  const texture = scene.textures.get(key)
  facings.forEach((facing, row) => {
    for (let frame = 0; frame < 3; frame++) texture.add(`${facing}:${frame}`, 0, frame * 16, row * 20, 16, 20)
  })
  return key
}
