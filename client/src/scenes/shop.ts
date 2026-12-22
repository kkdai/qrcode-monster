import { ITEM_PRICES, type ItemId } from '@qrm/shared'
import { app } from '../app.ts'
import { personTexture } from '../art/people.ts'
import { canvasTexture, rect, blob } from '../art/pixel.ts'
import { sound } from '../audio.ts'
import { errorText, t } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { BOTTOM, BaseScene, SAFE, WIDTH } from '../ui/base.ts'
import { toast } from '../ui/dialog.ts'
import { backdrop, fadeIn, goTo, header } from '../ui/screen.ts'
import { button, label, panel } from '../ui/widgets.ts'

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
    // Goods sit by the thumb; the counter and clerk are centred in what is left above.
    const rows = BOTTOM - 320
    const dy = SAFE.top + Math.round((rows - SAFE.top - 236) / 2)
    this.add.sprite(64, dy + 196, personTexture(this, 'clerk'), 'down:0').setOrigin(0.5, 1).setScale(5)
    panel(this, 120, dy + 110, 228, 62)
    label(this, 234, dy + 141, t(data?.thanks ? 'bought' : 'shop'), { align: 'center' }).setOrigin(0.5)
    panel(this, 220, dy + 184, 128, 38)
    label(this, 336, dy + 193, t('coins', { n: app.player!.coins }), { size: 14, color: 0x8a6400, align: 'right' })
    ;(['potion', 'capsule'] as const).forEach((item, i) => this.row(item, rows + i * 150))
  }

  private row(item: ItemId, y: number) {
    const price = ITEM_PRICES[item]
    panel(this, 8, y, WIDTH - 16, 138)
    this.add.image(50, y + 48, `item:${item}`).setScale(3)
    label(this, 92, y + 12, t(item), { size: 18 })
    label(this, 92, y + 42, t(item === 'potion' ? 'potionDesc' : 'capsuleDesc'), { size: 12, color: 0x5a5078, wrap: 240 })
    label(this, 24, y + 98, t('owned', { n: app.player!.items[item] }), { size: 14 })
    button(this, {
      id: `buy-${item}`,
      x: 190,
      y: y + 78,
      w: 146,
      h: 50,
      size: 14,
      fill: 0xffd860,
      text: `${t('buy')}  ${price}`,
      enabled: app.player!.coins >= price,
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
  }
}
