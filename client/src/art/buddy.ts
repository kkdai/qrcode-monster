import type Phaser from 'phaser'
import {
  TAIPEI_OFFSET_MS,
  type Genome,
  type HeartLevel,
  type Language,
  type PersonalityId,
  type Stage,
} from '@qrm/shared'
import { spriteHeadBox } from '../sprites/monster.ts'
import { SIZE } from '../sprites/raster.ts'
import { canvasTexture } from './pixel.ts'

export type BuddyEmote = 'heart' | 'note' | 'zzz' | 'sparkle' | 'food' | 'star'

/** Origin Y for buddy head accessories so their bottom edge seats 1-2px onto the head top. */
export const BUDDY_DECOR_ORIGIN_Y = 1

export interface HeadAnchor {
  /** Pixel X offset from the center of the 48×48 sprite (unflipped). */
  dx: number
  /** Pixel Y offset from the foot origin (46/48) to where the accessory bottom seats on the head. */
  dy: number
}

const anchorCache = new Map<string, HeadAnchor>()

function spanCoveringCenter(
  pixels: Int32Array,
  y: number,
  cx: number,
  winL: number,
  winR: number,
  requireBothSides: boolean,
): { span: number; center: number } | null {
  if (y < 0 || y >= SIZE) return null
  let x = 0
  let bestSpan = 0
  let bestCenter = cx
  while (x < SIZE) {
    if (pixels[y * SIZE + x]! < 0) {
      x += 1
      continue
    }
    const runStart = x
    while (x < SIZE && pixels[y * SIZE + x]! >= 0) x += 1
    const runEnd = x - 1
    const hitsCenter = requireBothSides
      ? runStart <= cx - 2 && runEnd >= cx + 2
      : runEnd >= cx - 2 && runStart <= cx + 2
    if (!hitsCenter) continue
    const clampedL = Math.max(winL, runStart)
    const clampedR = Math.min(winR, runEnd)
    const span = clampedR - clampedL + 1
    if (span > bestSpan) {
      bestSpan = span
      bestCenter = Math.round((clampedL + clampedR) / 2)
    }
  }
  return bestSpan > 0 ? { span: bestSpan, center: bestCenter } : null
}

function findCrownRow(
  pixels: Int32Array,
  cx: number,
  winL: number,
  winR: number,
  minSpan: number,
  requireSolidBelow: boolean,
  requireBothSides: boolean,
): { y: number; x: number } | null {
  for (let y = 0; y < SIZE; y++) {
    const top = spanCoveringCenter(pixels, y, cx, winL, winR, requireBothSides)
    if (!top || top.span < minSpan) continue
    if (requireSolidBelow) {
      // Skip thin leaves, water spouts, bent straws, antennas, or floating puffs that have air or a thin stem underneath.
      let solid = true
      for (let dy = 1; dy <= 3; dy++) {
        const below = spanCoveringCenter(pixels, y + dy, cx, winL, winR, requireBothSides)
        if (!below || below.span < Math.max(6, minSpan - 1)) {
          solid = false
          break
        }
      }
      if (!solid) continue
    }
    const clampedX = Math.max(cx - 3, Math.min(cx + 3, top.center))
    return { y, x: clampedX }
  }
  return null
}

/**
 * Finds the solid top of a monster's head (skipping ear tips, horns, flames, leaves, straws,
 * spouts, and sparkles) using the template head anchor + a contiguous opaque-width and
 * vertical-solidity scan, seated 2px onto the head. Shared by TownScene and MemoriesScene.
 */
export function spriteHeadAnchor(genome: Genome, stage: Stage, back: boolean): HeadAnchor {
  const key = `${genome}:${stage}:${back ? 'b' : 'f'}`
  const hit = anchorCache.get(key)
  if (hit) return hit

  const { pixels, cx, topY, rxPx } = spriteHeadBox(genome, stage, back)
  const halfWin = Math.max(8, rxPx + 1)
  const winL = Math.max(0, cx - halfWin)
  const winR = Math.min(SIZE - 1, cx + halfWin)
  const minSpan = Math.min(10, Math.max(7, Math.round(rxPx * 1.05)))

  const found =
    findCrownRow(pixels, cx, winL, winR, minSpan, true, true) ??
    findCrownRow(pixels, cx, winL, winR, Math.min(8, minSpan), true, false) ??
    findCrownRow(pixels, cx, winL, winR, 6, false, true) ??
    findCrownRow(pixels, cx, 0, SIZE - 1, 4, false, false)

  const crownY = found ? found.y : Math.max(2, Math.min(SIZE - 8, topY))
  const crownX = found ? found.x : cx
  // Seat the accessory bottom 2px into the solid top of the head so it never floats.
  const anchor: HeadAnchor = {
    dx: crownX - SIZE / 2,
    dy: crownY + 2 - 46,
  }
  if (anchorCache.size >= 512) anchorCache.clear()
  anchorCache.set(key, anchor)
  return anchor
}

/** Computes local (x, y) offset for a head accessory from the monster's foot anchor at any integer scale. */
export function buddyDecorOffset(
  genome: Genome,
  stage: Stage,
  back: boolean,
  scale: number,
  flipX = false,
): { x: number; y: number } {
  const anchor = spriteHeadAnchor(genome, stage, back)
  return {
    x: (flipX ? -anchor.dx : anchor.dx) * scale,
    y: anchor.dy * scale,
  }
}

/** Pixel-art ribbon bow unlocked at heart level 3. */
export function buddyRibbonTexture(scene: Phaser.Scene): string {
  return canvasTexture(scene, 'buddy:ribbon', 14, 9, (ctx) => {
    const px = (x: number, y: number, w: number, h: number, color: string) => {
      ctx.fillStyle = color
      ctx.fillRect(x, y, w, h)
    }
    // Dark outline
    px(1, 1, 4, 6, '#1b1630')
    px(9, 1, 4, 6, '#1b1630')
    px(5, 2, 4, 5, '#1b1630')
    px(4, 6, 2, 3, '#1b1630')
    px(8, 6, 2, 3, '#1b1630')
    // Left & right loops
    px(2, 2, 3, 4, '#f25c7a')
    px(2, 2, 2, 2, '#ff9ab0')
    px(9, 2, 3, 4, '#f25c7a')
    px(10, 2, 2, 2, '#ff9ab0')
    // Center knot & tails
    px(6, 3, 2, 3, '#c83456')
    px(6, 3, 1, 1, '#ff9ab0')
    px(5, 6, 1, 2, '#e04868')
    px(8, 6, 1, 2, '#e04868')
  })
}

/** Pixel-art flower crown unlocked at heart level 5 (replaces the ribbon). */
export function buddyCrownTexture(scene: Phaser.Scene): string {
  return canvasTexture(scene, 'buddy:crown', 18, 9, (ctx) => {
    const px = (x: number, y: number, w: number, h: number, color: string) => {
      ctx.fillStyle = color
      ctx.fillRect(x, y, w, h)
    }
    // Leafy band outline & fill
    px(1, 4, 16, 4, '#1b1630')
    px(2, 5, 14, 2, '#4ea854')
    px(3, 5, 4, 1, '#82d67a')
    px(11, 5, 4, 1, '#82d67a')
    // Three pixel flowers (pink, gold, sky)
    const flower = (cx: number, cy: number, petal: string, center: string) => {
      px(cx - 2, cy - 1, 5, 3, '#1b1630')
      px(cx - 1, cy - 2, 3, 5, '#1b1630')
      px(cx - 1, cy - 1, 3, 3, petal)
      px(cx, cy, 1, 1, center)
    }
    flower(4, 3, '#ff8eb4', '#fff29c')
    flower(9, 2, '#ffd84d', '#ffffff')
    flower(14, 3, '#88d4ff', '#fff29c')
  })
}

/** Small pixel sparkle left behind while walking at heart level 5. */
export function buddyStarTexture(scene: Phaser.Scene): string {
  return canvasTexture(scene, 'buddy:star', 7, 7, (ctx) => {
    ctx.fillStyle = '#fff4b0'
    ctx.fillRect(3, 0, 1, 7)
    ctx.fillRect(0, 3, 7, 1)
    ctx.fillStyle = '#ffd447'
    ctx.fillRect(2, 2, 3, 3)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(3, 3, 1, 1)
  })
}

/** Original pixel-art emote bubbles shown above the buddy when interacting. */
export function buddyEmoteTexture(scene: Phaser.Scene, emote: BuddyEmote): string {
  return canvasTexture(scene, `buddy:emote:${emote}`, 16, 16, (ctx) => {
    const px = (x: number, y: number, w: number, h: number, color: string) => {
      ctx.fillStyle = color
      ctx.fillRect(x, y, w, h)
    }
    // Crisp white speech bubble with dark outline
    px(2, 1, 12, 12, '#1b1630')
    px(1, 2, 14, 10, '#1b1630')
    px(2, 2, 12, 10, '#fdf6e3')
    px(6, 13, 4, 2, '#1b1630')
    px(7, 12, 2, 2, '#fdf6e3')

    if (emote === 'heart') {
      px(4, 4, 3, 3, '#e84870')
      px(9, 4, 3, 3, '#e84870')
      px(5, 5, 6, 3, '#e84870')
      px(6, 8, 4, 2, '#e84870')
      px(7, 10, 2, 1, '#e84870')
      px(5, 4, 1, 1, '#ffa8c0')
    } else if (emote === 'note') {
      px(6, 3, 6, 2, '#3d7ee0')
      px(6, 4, 2, 5, '#3d7ee0')
      px(10, 4, 2, 4, '#3d7ee0')
      px(4, 8, 3, 3, '#3d7ee0')
      px(8, 7, 3, 3, '#3d7ee0')
    } else if (emote === 'zzz') {
      px(4, 4, 4, 1, '#5852a0')
      px(6, 5, 1, 1, '#5852a0')
      px(5, 6, 1, 1, '#5852a0')
      px(4, 7, 4, 1, '#5852a0')
      px(9, 6, 3, 1, '#7872c0')
      px(10, 7, 1, 1, '#7872c0')
      px(9, 8, 3, 1, '#7872c0')
    } else if (emote === 'food') {
      px(5, 4, 6, 6, '#c87a30')
      px(4, 5, 8, 4, '#e09a4a')
      px(5, 5, 6, 4, '#f2ba6a')
      px(6, 6, 1, 1, '#5a2e10')
      px(9, 6, 1, 1, '#5a2e10')
      px(7, 8, 1, 1, '#5a2e10')
    } else if (emote === 'star') {
      px(7, 3, 2, 8, '#f0b400')
      px(4, 6, 8, 2, '#f0b400')
      px(6, 5, 4, 4, '#ffd84d')
      px(7, 6, 2, 2, '#ffffff')
    } else {
      // sparkle
      px(7, 3, 2, 8, '#f090c8')
      px(4, 6, 8, 2, '#f090c8')
      px(6, 5, 4, 4, '#ffe066')
    }
  })
}

export function heartsBar(level: HeartLevel): string {
  return '♥'.repeat(level) + '♡'.repeat(5 - level)
}

const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const

/** Formats a timestamp in Asia/Taipei calendar date according to the active UI language. */
export function formatTaipeiDate(timestamp: number, lang: Language): string {
  const iso = new Date(timestamp + TAIPEI_OFFSET_MS).toISOString().slice(0, 10)
  const [year, month, day] = iso.split('-')
  if (lang === 'en') return `${EN_MONTHS[Number(month) - 1]} ${Number(day)}, ${year}`
  return `${year}/${month}/${day}`
}

type LineTriple = readonly [string, string, string]

const PET_LINES: Record<PersonalityId, readonly [LineTriple, LineTriple, LineTriple]> = {
  cuddly: [
    ['蹭蹭～再多摸一下嘛！', 'Nuzzles in! Keep petting, please!', 'すりすり…もっとなでて！'],
    ['嘿嘿，手心好暖喔。', 'Hehe, your hand is so warm.', 'えへへ、てのひらあったかいな。'],
    ['跟你貼一起最安心了！', 'Right beside you is my favorite spot!', 'そばにいると安心するよ！'],
  ],
  shy: [
    ['哇…！嚇一跳，但好舒服。', 'Eep! Oh… that actually feels nice.', 'わっ…びっくりしたけど、きもちいい。'],
    ['臉、臉好像有點熱熱的…', 'M-my cheeks feel a little warm…', 'か、かおがあついかも…'],
    ['偷偷靠過來一點點喔。', "I'll scoot just a tiny bit closer.", 'そっと、すこしだけ近づいていい？'],
  ],
  lively: [
    ['耶！下一步要去哪裡探險？', 'Yay! Where are we exploring next?', 'やった！つぎはどこへ冒険しよう？'],
    ['好癢喔哈哈，再來再來！', 'Haha, that tickles! Do it again!', 'くすぐったいよ〜！もう一回！'],
    ['精神百倍！衝啊！', "All charged up! Let's roll!", '元気まんたん！いくぞー！'],
  ],
  foodie: [
    ['摸完等等會有點心嗎…？', 'Does a pet mean snacks are next…?', 'なでなでのあと、おやつある…？'],
    ['嗯～好像聞到好吃的味道！', 'Sniff… something smells delicious!', 'くんくん…いいにおいがする！'],
    ['肚子咕嚕叫了，嘻嘻。', 'My tummy just rumbled, hehe.', 'おなかがグーって鳴っちゃった。'],
  ],
  proud: [
    ['哼，只准你摸頭喔。', 'Hmph. Only you get to pet my head.', 'ふん、頭をなでていいのはきみだけだ。'],
    ['看吧，我的樣子是不是超帥？', 'See how sharp I look today?', 'どうだ、今日のツヤは格別だろう？'],
    ['下次對戰也交給我吧！', 'Leave the next match to me!', 'つぎの勝負もまかせておけ！'],
  ],
  sleepy: [
    ['呼啊…摸起來好催眠喔…', 'Yaaawn… those pets make me drowsy…', 'ふわぁ…なでられると眠くなる…'],
    ['再眯三秒就好…呼…', 'Just three more seconds of shut-eye…', 'あと三秒だけうとうと…すぅ…'],
    ['暖呼呼的，像曬到太陽一樣。', 'So cozy… feels like a sunny nap.', 'ぽかぽか、日なたぼっこみたい。'],
  ],
}

const SNACK_LINES: Record<PersonalityId, LineTriple> = {
  cuddly: ['哇！是你親手拿給我的點心！', 'Ooh, a treat straight from you!', 'わあ、きみからもらったおやつだ！'],
  shy: ['謝、謝謝…我慢慢吃喔。', "Th-thanks… I'll savor every bite.", 'あ、ありがとう…大事に食べるね。'],
  lively: ['一口吃光光！超好吃！', 'Gone in one gulp! So good!', 'ひとくちでペロリ！おいしい！'],
  foodie: ['啊姆啊姆！今天最棒的時刻！', 'Nom nom! Best part of the day!', 'もぐもぐ！きょう一番のしあわせ！'],
  proud: ['嗯，這點心還挺有品味的。', 'Hmm, not bad. Fine taste in snacks.', 'ふむ、なかなかの目利きだな。'],
  sleepy: ['嚼嚼…吃飽更好睡了…', 'Munch… full tummy, nap time…', 'もぐもぐ…おなかいっぱいで眠い…'],
}

export const PERSONALITY_EMOTE: Record<PersonalityId, BuddyEmote> = {
  cuddly: 'heart',
  shy: 'sparkle',
  lively: 'note',
  foodie: 'food',
  proud: 'star',
  sleepy: 'zzz',
}

const LANG_COL: Record<Language, 0 | 1 | 2> = { 'zh-TW': 0, en: 1, ja: 2 }

export function buddyReactionLine(personality: PersonalityId, kind: 'pet' | 'snack', lang: Language): string {
  const col = LANG_COL[lang]
  if (kind === 'snack') return SNACK_LINES[personality][col]
  const pool = PET_LINES[personality]
  return pool[Math.floor(Math.random() * pool.length)]![col]
}
