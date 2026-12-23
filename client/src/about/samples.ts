/** The sample QR codes on /about/. Name, element and rarity follow from the text by the game's rules. */
export const SAMPLE_BASE = 'https://qrcode-monster-7kgjeae4ka-de.a.run.app/?m='

export const SAMPLES = [
  { slug: 'forest', place: '森林' },
  { slug: 'rainbow', place: '彩虹' },
  { slug: 'aurora', place: '極光' },
  { slug: 'nightmarket', place: '夜市' },
  { slug: 'museum', place: '博物館' },
  { slug: 'star', place: '星星' },
  { slug: 'library', place: '圖書館' },
  { slug: 'bubbletea', place: '珍奶' },
  { slug: 'hotpot-57', place: '火鍋店', isNew: true },
  { slug: 'boba-129', place: '手搖飲', isNew: true },
  { slug: 'wifi-208', place: 'Wi-Fi', isNew: true },
  { slug: 'yam-6', place: '農場', isNew: true },
] as const

export const sampleText = (slug: string) => SAMPLE_BASE + slug
