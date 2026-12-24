import { ITEM_IDS, ITEM_PRICES, itemUnlocked, type ItemId } from '@qrm/shared'
import { app } from '../app.ts'
import { personTexture } from '../art/people.ts'
import { blob, canvasTexture, rect } from '../art/pixel.ts'
import { sound } from '../audio.ts'
import { errorText, t, type TextKey } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { BaseScene, EXTRA, SAFE, WIDTH } from '../ui/base.ts'
import { toast } from '../ui/dialog.ts'
import { backdrop, fadeIn, goTo, header } from '../ui/screen.ts'
import { COLORS, button, label, panel } from '../ui/widgets.ts'

const ITEM_DESC: Record<ItemId, TextKey> = {
  potion: 'potionDesc',
  potionBig: 'potionBigDesc',
  tonic: 'tonicDesc',
  capsule: 'capsuleDesc',
  capsulePlus: 'capsulePlusDesc',
}

export class ShopScene extends BaseScene {
  private buying = false

  constructor() {
    super('shop')
  }

  create(data: { thanks?: boolean }) {
    if (!data?.thanks) fadeIn(this)
    this.buying = false
    backdrop(this, 0x3a6b4a, 0x122818)
    header(this, t('shop'), () => goTo(this, 'town'))
    this.icons()

    const barY = SAFE.top + 64
    panel(this, 8, barY, WIDTH - 16, 54)
    this.add.sprite(34, barY + 46, personTexture(this, 'clerk'), 'down:0').setOrigin(0.5, 1).setScale(2)
    label(this, 60, barY + 17, t(data?.thanks ? 'bought' : 'shop'), { size: 14 })
    label(this, WIDTH - 20, barY + 17, t('coins', { n: app.player!.coins }), {
      size: 14,
      color: 0x8a6400,
      align: 'right',
    })

    const spread = Math.min(10, Math.floor(EXTRA / 6))
    const startY = SAFE.top + 126 + spread
    const step = 98 + spread
    ITEM_IDS.forEach((item, index) => this.row(item, startY + index * step))
  }

  private row(item: ItemId, y: number) {
    const player = app.player!
    const price = ITEM_PRICES[item]
    const open = itemUnlocked(player, item)
    panel(this, 8, y, WIDTH - 16, 92, open ? COLORS.panel : COLORS.panelShade)
    this.add.image(34, y + 46, `item:${item}`).setScale(2).setAlpha(open ? 1 : 0.45)
    label(this, 62, y + 10, t(item), { size: 16, color: open ? COLORS.ink : 0x6a6080 })
    label(this, 62, y + 36, t(ITEM_DESC[item]), { size: 14, color: 0x5a5078, wrap: 160 })
    label(
      this,
      62,
      y + 64,
      open ? t('owned', { n: player.items[item] }) : t('shopLocked'),
      { size: 14, color: open ? COLORS.ink : COLORS.red, wrap: 164 },
    )
    button(this, {
      id: `buy-${item}`,
      x: 228,
      y: y + 21,
      w: 114,
      h: 50,
      size: 14,
      fill: 0xffd860,
      text: `${t('buy')} ${price}`,
      enabled: open && player.coins >= price,
      onPress: () => void this.buy(item),
    })
  }

  private async buy(item: ItemId) {
    if (this.buying) return
    this.buying = true
    try {
      await app.post('/api/shop', { item, qty: 1 })
      sound.play('buy')
      this.scene.restart({ thanks: true })
    } catch (error) {
      this.buying = false
      toast(this, errorText(error instanceof ApiError ? error.code : 'network'))
    }
  }

  private icons() {
    canvasTexture(this, 'item:potion', 20, 20, (ctx) => {
      blob(ctx, '#2a2240', 10, 13, 7, 7)
      blob(ctx, '#e8f4ff', 10, 13, 6, 6)
      blob(ctx, '#f0607a', 10, 14, 5, 4)
      rect(ctx, '#2a2240', 7, 2, 6, 6)
      rect(ctx, '#c89058', 8, 2, 4, 3)
      rect(ctx, '#e8f4ff', 8, 5, 4, 3)
      rect(ctx, '#ffffff', 6, 10, 2, 3)
    })
    canvasTexture(this, 'item:potionBig', 20, 20, (ctx) => {
      blob(ctx, '#2a2240', 10, 12, 8, 7)
      blob(ctx, '#fff3d0', 10, 12, 7, 6)
      blob(ctx, '#e84870', 10, 13, 6, 5)
      rect(ctx, '#2a2240', 7, 1, 6, 6)
      rect(ctx, '#f5c542', 8, 2, 4, 3)
      rect(ctx, '#ffffff', 6, 9, 2, 4)
    })
    canvasTexture(this, 'item:tonic', 20, 20, (ctx) => {
      rect(ctx, '#2a2240', 5, 6, 10, 12)
      rect(ctx, '#d8fff0', 6, 7, 8, 10)
      rect(ctx, '#38c890', 6, 10, 8, 7)
      rect(ctx, '#2a2240', 7, 2, 6, 5)
      rect(ctx, '#f5c542', 8, 3, 4, 3)
      rect(ctx, '#ffffff', 7, 8, 2, 5)
    })
    canvasTexture(this, 'item:capsule', 20, 20, (ctx) => {
      rect(ctx, '#2a2240', 2, 2, 16, 16)
      rect(ctx, '#ffd23c', 3, 3, 14, 14)
      rect(ctx, '#2a2240', 6, 6, 8, 8)
      rect(ctx, '#58d8f4', 8, 8, 4, 4)
      for (const [x, y] of [[3, 3], [13, 3], [3, 13]] as const) {
        rect(ctx, '#2a2240', x, y, 4, 4)
        rect(ctx, '#fff4c0', x + 1, y + 1, 2, 2)
      }
    })
    canvasTexture(this, 'item:capsulePlus', 20, 20, (ctx) => {
      rect(ctx, '#2a2240', 2, 2, 16, 16)
      rect(ctx, '#58b8ff', 3, 3, 14, 14)
      rect(ctx, '#2a2240', 6, 6, 8, 8)
      rect(ctx, '#ffe26a', 8, 8, 4, 4)
      for (const [x, y] of [[3, 3], [13, 3], [3, 13]] as const) {
        rect(ctx, '#2a2240', x, y, 4, 4)
        rect(ctx, '#ffffff', x + 1, y + 1, 2, 2)
      }
    })
  }
}
