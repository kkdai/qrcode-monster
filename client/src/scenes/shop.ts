import { ITEM_PRICES, itemUnlocked, type ItemId } from '@qrm/shared'
import { app } from '../app.ts'
import { itemTexture } from '../art/items.ts'
import { personTexture } from '../art/people.ts'
import { sound } from '../audio.ts'
import { errorText, t, type TextKey } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { BaseScene, EXTRA, SAFE, WIDTH } from '../ui/base.ts'
import { toast } from '../ui/dialog.ts'
import { backdrop, fadeIn, goTo, header } from '../ui/screen.ts'
import { COLORS, button, label, panel, squeeze } from '../ui/widgets.ts'

type ShopTab = 'basic' | 'more'

const TABS: Record<ShopTab, readonly ItemId[]> = {
  basic: ['potion', 'pebble', 'cookie', 'capsule'],
  more: ['tonic', 'potionBig', 'capsulePlus'],
}

const ITEM_DESC: Record<ItemId, TextKey> = {
  potion: 'potionDesc',
  potionBig: 'potionBigDesc',
  tonic: 'tonicDesc',
  pebble: 'pebbleDesc',
  cookie: 'cookieDesc',
  capsule: 'capsuleDesc',
  capsulePlus: 'capsulePlusDesc',
}

export class ShopScene extends BaseScene {
  private buying = false
  private tab: ShopTab = 'basic'

  constructor() {
    super('shop')
  }

  create(data?: { thanks?: boolean; tab?: ShopTab }) {
    if (!data?.thanks && !data?.tab) fadeIn(this)
    this.buying = false
    this.tab = data?.tab === 'more' ? 'more' : 'basic'
    backdrop(this, 0x3a6b4a, 0x122818)
    header(this, t('shop'), () => goTo(this, 'town'))

    const barY = SAFE.top + 62
    panel(this, 8, barY, WIDTH - 16, 52)
    this.add.sprite(34, barY + 45, personTexture(this, 'clerk'), 'down:0').setOrigin(0.5, 1).setScale(2)
    label(this, 60, barY + 16, t(data?.thanks ? 'bought' : 'shop'), { size: 14 })
    label(this, WIDTH - 20, barY + 16, t('coins', { n: app.player!.coins }), {
      size: 14,
      color: 0x8a6400,
      align: 'right',
    })

    const tabY = SAFE.top + 120
    const tabs: Array<{ id: ShopTab; key: TextKey; x: number }> = [
      { id: 'basic', key: 'shopTabBasic', x: 8 },
      { id: 'more', key: 'shopTabMore', x: 184 },
    ]
    for (const entry of tabs) {
      const active = this.tab === entry.id
      const made = button(this, {
        id: `tab-${entry.id}`,
        x: entry.x,
        y: tabY,
        w: 168,
        h: 48,
        size: 14,
        fill: active ? COLORS.gold : COLORS.panelShade,
        text: t(entry.key),
        onPress: () => {
          if (this.tab !== entry.id) this.scene.restart({ tab: entry.id })
        },
      })
      if (made.label) squeeze(made.label, 156, 38)
    }

    const items = TABS[this.tab]
    const spread = Math.min(12, Math.floor(EXTRA / 5))
    const startY = SAFE.top + 176 + spread
    const step = 112 + spread
    items.forEach((item, index) => this.row(item, startY + index * step))
  }

  private row(item: ItemId, y: number) {
    const player = app.player!
    const price = ITEM_PRICES[item]
    const open = itemUnlocked(player, item)
    panel(this, 8, y, WIDTH - 16, 106, open ? COLORS.panel : COLORS.panelShade)
    this.add.image(34, y + 53, itemTexture(this, item)).setScale(2).setAlpha(open ? 1 : 0.45)
    const title = label(this, 62, y + 8, t(item), { size: 16, color: open ? COLORS.ink : 0x6a6080 })
    if (title.width > 160) squeeze(title, 160)
    const desc = label(this, 62, y + 32, t(ITEM_DESC[item]), { size: 14, color: 0x5a5078, wrap: 160 })
    if (desc.height > 42) squeeze(desc, 160, 40)
    const foot = label(
      this,
      62,
      y + 78,
      open ? t('owned', { n: player.items[item] }) : t('shopLocked'),
      { size: 14, color: open ? COLORS.ink : COLORS.red },
    )
    squeeze(foot, 162)
    const made = button(this, {
      id: `buy-${item}`,
      x: 228,
      y: y + 28,
      w: 114,
      h: 50,
      size: 14,
      fill: 0xffd860,
      text: `${t('buy')} ${price}`,
      enabled: open && player.coins >= price,
      onPress: () => void this.buy(item),
    })
    if (made.label) squeeze(made.label, 104, 40)
  }

  private async buy(item: ItemId) {
    if (this.buying) return
    this.buying = true
    try {
      await app.post('/api/shop', { item, qty: 1 })
      sound.play('buy')
      this.scene.restart({ thanks: true, tab: this.tab })
    } catch (error) {
      this.buying = false
      toast(this, errorText(error instanceof ApiError ? error.code : 'network'))
    }
  }
}
