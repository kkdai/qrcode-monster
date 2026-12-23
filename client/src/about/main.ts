import { ELEMENTS, FAMILY_NAMES, STARTERS, monsterName, speciesOf, type Element, type Genome, type Rarity, type Stage } from '@qrm/shared'
import { drawMonster, toImageData } from '../sprites/monster.ts'
import { SIZE } from '../sprites/raster.ts'
import { genomeOf } from './genome.ts'
import { SAMPLES, sampleText } from './samples.ts'
import { BOBA, RADIOPUP, showcaseGenome } from './showcase.ts'
import './style.css'

const ELEMENT: Record<Element, string> = { fire: '火', water: '水', electric: '電', wood: '木' }
const RARITY: Record<Rarity, string> = { common: '普通', rare: '稀有', epic: '史詩', legendary: '傳說' }

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, ...children: (Node | string)[]) {
  const node = document.createElement(tag)
  node.className = className
  node.append(...children)
  return node
}

function paint(canvas: HTMLCanvasElement, genome: Genome, stage: Stage = 1) {
  canvas.width = canvas.height = SIZE
  canvas.getContext('2d')!.putImageData(toImageData(drawMonster(genome, stage).pixels), 0, 0)
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', `怪獸 ${speciesOf(genome).names[stage - 1]!['zh-TW']}`)
}

function sprite(genome: Genome, stage: Stage = 1) {
  const canvas = el('canvas', 'sprite')
  paint(canvas, genome, stage)
  return canvas
}

function monster(genome: Genome) {
  const { element, rarity } = speciesOf(genome)
  return [
    sprite(genome),
    el('p', 'name', monsterName(genome, 1, 'zh-TW')),
    el('p', 'tags', el('span', `chip ${element}`, `${ELEMENT[element]}屬性`), el('span', `chip ${rarity}`, RARITY[rarity])),
  ]
}

async function sampleCard(sample: (typeof SAMPLES)[number]) {
  const { slug, place } = sample
  const qr = el('img', 'qr')
  qr.src = `/about/qr/${slug}.png`
  qr.alt = `範例 QR Code：${place}`
  qr.loading = 'lazy'
  qr.width = qr.height = 600
  const title = el('h3', '', place)
  if ('isNew' in sample) title.append(' ', el('span', 'new', '新'))
  return el('li', 'panel card', title, qr, ...monster(await genomeOf(sampleText(slug))))
}

for (const canvas of document.querySelectorAll<HTMLCanvasElement>('canvas[data-starter]')) {
  paint(canvas, STARTERS[canvas.dataset.starter as keyof typeof STARTERS])
}
const HERO_EXTRAS = { boba: BOBA, radiopup: RADIOPUP }
for (const canvas of document.querySelectorAll<HTMLCanvasElement>('canvas[data-extra]')) {
  const { element, family } = HERO_EXTRAS[canvas.dataset.extra as keyof typeof HERO_EXTRAS]
  paint(canvas, showcaseGenome(element, family))
}

/** The second eight families of every element: a grid to pick from and a panel showing the pick's three stages. */
function newcomers() {
  const panel = document.querySelector<HTMLElement>('#evolution')!
  const buttons: HTMLButtonElement[] = []
  const show = (button: HTMLButtonElement, genome: Genome) => {
    for (const other of buttons) other.setAttribute('aria-pressed', String(other === button))
    const stages = ([1, 2, 3] as const).map((stage) =>
      el('li', '', sprite(genome, stage), el('p', '', speciesOf(genome).names[stage - 1]!['zh-TW'])),
    )
    panel.replaceChildren(...stages)
  }
  const groups = ELEMENTS.map((element) => {
    const cells = FAMILY_NAMES[element].slice(8).map((family, index) => {
      const genome = showcaseGenome(element, 8 + index)
      const picture = sprite(genome)
      picture.setAttribute('aria-hidden', 'true')
      const button = el('button', 'cell', picture, el('span', '', family.names[0]['zh-TW']))
      button.type = 'button'
      button.setAttribute('aria-pressed', 'false')
      button.addEventListener('click', () => {
        show(button, genome)
        // Pinned only once someone picks, so it covers nothing while the section scrolls into view.
        panel.classList.add('pinned')
      })
      buttons.push(button)
      if (element === BOBA.element && 8 + index === BOBA.family) show(button, genome)
      return el('li', '', button)
    })
    return el('div', 'group', el('h3', '', el('span', `chip ${element}`, `${ELEMENT[element]}屬性`)), el('ul', 'grid', ...cells))
  })
  document.querySelector('#newcomers')!.replaceChildren(...groups)
}
newcomers()

const input = document.querySelector<HTMLInputElement>('#dna-input')!
const result = document.querySelector<HTMLElement>('#dna-result')!
let latest = 0

/** Trimmed like the game's manual input, so typing the same words there meets the same monster. */
async function summon() {
  const mine = ++latest
  const text = input.value.trim()
  if (!text) return result.replaceChildren(el('p', 'hint', '打幾個字，怪獸就會出現。'))
  const genome = await genomeOf(text)
  // A slower hash of older input must not overwrite a newer one.
  if (mine === latest) result.replaceChildren(...monster(genome))
}

if (crypto.subtle) {
  input.addEventListener('input', () => void summon())
  void summon()
  void Promise.all(SAMPLES.map(sampleCard)).then((cards) => document.querySelector('#samples')!.replaceChildren(...cards))
} else {
  input.disabled = true
  result.replaceChildren(el('p', 'hint', '需要用 HTTPS 開啟本頁，才能換算怪獸。'))
}
