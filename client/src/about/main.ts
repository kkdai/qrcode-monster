import { STARTERS, monsterName, speciesOf, type Element, type Genome, type Rarity, type Stage } from '@qrm/shared'
import { drawMonster, toImageData } from '../sprites/monster.ts'
import { SIZE } from '../sprites/raster.ts'
import { genomeOf } from './genome.ts'
import { SAMPLES, sampleText } from './samples.ts'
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
  canvas.setAttribute('aria-label', `怪獸 ${monsterName(genome, stage === 1 ? 1 : stage === 2 ? 10 : 25, 'zh-TW')}`)
}

function monster(genome: Genome) {
  const { element, rarity } = speciesOf(genome)
  const canvas = el('canvas', 'sprite')
  paint(canvas, genome)
  return [
    canvas,
    el('p', 'name', monsterName(genome, 1, 'zh-TW')),
    el('p', 'tags', el('span', `chip ${element}`, `${ELEMENT[element]}屬性`), el('span', `chip ${rarity}`, RARITY[rarity])),
  ]
}

async function sampleCard({ slug, place }: (typeof SAMPLES)[number]) {
  const qr = el('img', 'qr')
  qr.src = `/about/qr/${slug}.png`
  qr.alt = `範例 QR Code：${place}`
  qr.loading = 'lazy'
  qr.width = qr.height = 600
  return el('li', 'panel card', el('h3', '', place), qr, ...monster(await genomeOf(sampleText(slug))))
}

for (const canvas of document.querySelectorAll<HTMLCanvasElement>('canvas[data-starter]')) {
  paint(canvas, STARTERS[canvas.dataset.starter as keyof typeof STARTERS])
}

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
