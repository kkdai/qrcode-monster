/** The silhouette of one evolution stage. The sprite generator has one template per plan. */
export type Plan =
  | 'quad' | 'biped' | 'bird' | 'serpent' | 'turtle' | 'clam' | 'jelly' | 'blob' | 'fish' | 'frog'
  | 'lizard' | 'grub' | 'cocoon' | 'moth' | 'mushroom' | 'cactus' | 'lantern' | 'snail'
  | 'crab' | 'loong' | 'bat' | 'teapot' | 'beetle' | 'lion' | 'monkey' | 'pangolin'
  | 'octopus' | 'ray' | 'seahorse' | 'penguin' | 'whale' | 'shark' | 'heron' | 'boba'
  | 'robot' | 'eel' | 'spider' | 'owl' | 'hedgehog' | 'cloud' | 'dragonfly' | 'dog'
  | 'mantis' | 'flytrap' | 'pineapple' | 'panda' | 'boar' | 'pheasant' | 'mole' | 'scarecrow'
  | 'skylantern' | 'frycart' | 'bento' | 'scooter' | 'coil' | 'puffer' | 'steamer' | 'mooncake'
  | 'umbrella' | 'boots' | 'scoopbasin' | 'watertank' | 'dragonboat' | 'zongzi' | 'shavedice' | 'slippers'
  | 'neonsign' | 'transbox' | 'metro' | 'busstop' | 'shutter' | 'streetlamp' | 'mailbox' | 'clawbooth'
  | 'banyan' | 'arecapalm' | 'grille' | 'pomelo' | 'pigeonloft' | 'wicker' | 'stonelion' | 'lotus'

export type Ears = 'none' | 'pointed' | 'long' | 'round' | 'floppy' | 'fin'
export type Tail = 'none' | 'flame' | 'bushy' | 'tufts' | 'curl' | 'stub' | 'plug' | 'bolt' | 'leaf' | 'long' | 'paddle'

/** Parts a family always has, whatever the individual genome says. */
export type Part =
  | 'beak' | 'wings' | 'shell' | 'wool' | 'ramHorns' | 'antlers' | 'leafSprout' | 'rockPlates' | 'droplet'
  | 'magnet' | 'whiskers' | 'buckTeeth' | 'mane' | 'crest' | 'flameHead' | 'garden' | 'rock' | 'pearl'
  | 'petals' | 'cap' | 'gills' | 'claws' | 'backFin' | 'spikes' | 'boltMarks' | 'acorn'

export interface Form {
  plans: readonly [Plan, Plan, Plan]
  ears: Ears
  tail: Tail
  parts: readonly Part[]
}

const form = (plans: Plan | [Plan, Plan, Plan], ears: Ears, tail: Tail, ...parts: Part[]): Form => ({
  plans: typeof plans === 'string' ? [plans, plans, plans] : plans,
  ears,
  tail,
  parts,
})

export const quad = (ears: Ears, tail: Tail) => form('quad', ears, tail, 'whiskers')
export const fox = form('quad', 'pointed', 'tufts', 'mane')
export const ram = form('quad', 'floppy', 'stub', 'wool', 'ramHorns')
export const deer = form('quad', 'pointed', 'leaf', 'antlers')
export const golem = form(['blob', 'biped', 'biped'], 'none', 'none', 'rockPlates')
export const beast = form(['blob', 'quad', 'biped'], 'round', 'bolt', 'boltMarks', 'claws')
export const sprout = form(['biped', 'quad', 'quad'], 'long', 'leaf', 'leafSprout')
export const squirrel = form('biped', 'pointed', 'curl', 'buckTeeth', 'crest')
export const weasel = form('biped', 'round', 'long', 'boltMarks', 'whiskers')
export const otter = form('biped', 'round', 'paddle', 'whiskers')
export const rabbit = form('biped', 'long', 'stub', 'buckTeeth')
export const bear = form('biped', 'round', 'stub', 'claws', 'acorn')
export const magnet = form(['blob', 'biped', 'biped'], 'none', 'bolt', 'magnet')
export const droplet = form(['blob', 'blob', 'biped'], 'fin', 'none', 'droplet')
export const bird = (tail: 'flame' | 'bolt') => form('bird', 'none', tail, 'beak', 'wings', 'crest')
export const lizard = (tail: 'flame' | 'bolt') => form('lizard', 'none', tail, 'spikes', 'claws')
export const serpent = form('serpent', 'none', 'leaf', 'leafSprout')
export const turtle = (top: 'rock' | 'garden') => form('turtle', 'none', 'stub', 'shell', top)
export const clam = form('clam', 'none', 'none', 'shell', 'pearl')
export const jelly = form('jelly', 'none', 'none', 'cap')
export const fish = form('fish', 'fin', 'paddle', 'backFin', 'gills')
export const frog = form('frog', 'none', 'none')
export const moth = form(['grub', 'cocoon', 'moth'], 'none', 'none', 'boltMarks')
export const butterfly = form(['grub', 'moth', 'moth'], 'none', 'none', 'petals')
export const mushroom = form('mushroom', 'none', 'none', 'cap')
export const cactus = form('cactus', 'none', 'none', 'spikes', 'petals')
export const lantern = form('lantern', 'none', 'none', 'flameHead')
export const snail = form('snail', 'none', 'none', 'shell')
/** A family whose template draws everything itself, with no shared parts. */
export const own = (plan: Plan) => form(plan, 'none', 'none')
