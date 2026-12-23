import { FAMILY_NAMES, ELEMENTS, createRng, randomGenome, speciesOf, type Element, type Genome, type Stage } from '@qrm/shared'
import { SIZE } from './raster.ts'
import { drawMonster, toImageData } from './monster.ts'

function sprite(genome: Genome, stage: Stage, back: boolean) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  canvas.getContext('2d')!.putImageData(toImageData(drawMonster(genome, stage, back).pixels), 0, 0)
  return canvas
}

function card(genome: Genome) {
  const { names, rarity, element } = speciesOf(genome)
  const figure = document.createElement('figure')
  figure.className = `${element} ${rarity}`
  const row = document.createElement('div')
  for (const stage of [1, 2, 3] as const) row.append(sprite(genome, stage, false))
  row.append(sprite(genome, 3, true))
  const caption = document.createElement('figcaption')
  caption.textContent = `${names.map((name) => name['zh-TW']).join(' → ')}　${rarity}`
  figure.append(row, caption)
  return figure
}

/** A genome of a chosen element and family; the remaining bytes stay random. */
function familyMember(element: Element, family: number, seed: number): Genome {
  const genome = randomGenome(createRng(seed))
  const byte = (value: number) => value.toString(16).padStart(2, '0')
  const elementByte = byte(ELEMENTS.indexOf(element))
  return elementByte + genome.slice(2, 14) + byte(family) + genome.slice(16)
}

const params = new URLSearchParams(location.search)
const byFamily = params.get('view') !== 'random'
const root = document.getElementById('gallery')!

if (byFamily) {
  const only = params.get('element')
  for (const element of ELEMENTS.filter((e) => !only || e === only)) {
    const heading = document.createElement('h2')
    heading.textContent = element
    root.append(heading)
    FAMILY_NAMES[element].forEach((_, family) => {
      const members = [1, 2].map((n) => familyMember(element, family, family * 31 + n + ELEMENTS.indexOf(element) * 997))
      for (const genome of members.slice(0, Number(params.get('each') ?? 2))) root.append(card(genome))
    })
  }
} else {
  const rng = createRng(Number(params.get('seed') ?? 1))
  for (let i = 0; i < 60; i++) {
    const genome = randomGenome(rng)
    root.append(card(genome))
  }
}
