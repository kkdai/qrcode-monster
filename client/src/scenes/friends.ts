import {
  MAX_FRIENDS,
  TOTAL_FAMILIES,
  dexTitleOf,
  formatCardName,
  seasonTierDef,
  type PublicFriend,
} from '@qrm/shared'
import { app } from '../app.ts'
import { monsterImage } from '../art/monsters.ts'
import { sound } from '../audio.ts'
import { errorText, getLanguage, t } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { BOTTOM, BaseScene, SAFE, WIDTH } from '../ui/base.ts'
import { drawFramedPanel } from '../ui/card-frame.ts'
import { confirm, say, toast } from '../ui/dialog.ts'
import { encounterTransition } from '../ui/fx.ts'
import { backdrop, fadeIn, goTo, header, loading } from '../ui/screen.ts'
import { COLORS, button, label, panel } from '../ui/widgets.ts'

function fitSingleLine(textObj: Phaser.GameObjects.Text, raw: string, maxWidth: number) {
  textObj.setText(raw)
  if (textObj.width <= maxWidth) return
  const chars = [...raw]
  while (chars.length > 1) {
    chars.pop()
    textObj.setText(`${chars.join('')}…`)
    if (textObj.width <= maxWidth) return
  }
}

/** Mutual friends list and one-way pending scans ("waiting for them to scan you"), paginated server-side. */
export class FriendsScene extends BaseScene {
  private friends: PublicFriend[] = []
  private acceptInvites = true
  private friendCount = 0
  private pendingCount = 0
  private total = 0
  private tab: 'friend' | 'pending' = 'friend'
  private page = 0
  private busy = false
  private parts: Array<{ destroy(): void }> = []

  constructor() {
    super('friends')
  }

  private get pageSize() {
    return this.tab === 'friend' ? 2 : 3
  }

  create() {
    fadeIn(this)
    this.friends = []
    this.acceptInvites = app.player?.friends.acceptInvites ?? true
    this.friendCount = app.player?.friends.count ?? 0
    this.pendingCount = app.player?.friends.pendingCount ?? 0
    this.total = 0
    this.tab = 'friend'
    this.page = 0
    this.busy = false
    this.parts = []
    backdrop(this, 0x26416c, 0x121530)
    header(this, t('friendsTitle'), () => goTo(this, 'menu'))
    if (!app.player) {
      goTo(this, 'title', { signedIn: false })
      return
    }
    app.onLobby = (problem) => {
      if (problem) {
        this.busy = false
        toast(this, problem === 'network' ? t('networkError') : errorText(problem))
      } else if (app.lobby.waiting) {
        this.busy = false
        goTo(this, 'lobby')
      }
    }
    this.onShutdown(() => {
      app.onLobby = () => {}
    })
    void this.fetchPage()
  }

  private clearParts() {
    for (const part of this.parts.splice(0)) part.destroy()
  }

  private async fetchPage(showSpinner = true) {
    this.busy = true
    const stop = showSpinner ? loading(this) : () => {}
    try {
      const data = await app.getFriends(this.tab, this.page, this.pageSize)
      this.friends = data.friends
      this.acceptInvites = data.acceptInvites
      this.friendCount = data.friendCount
      this.pendingCount = data.pendingCount
      this.total = data.total
      this.page = data.page
      stop()
      this.busy = false
      if (!this.scene.isActive()) return
      this.draw()
    } catch (error) {
      stop()
      this.busy = false
      if (!this.scene.isActive()) return
      await say(this, errorText(error instanceof ApiError ? error.code : 'network'))
      goTo(this, 'menu')
    }
  }

  private draw() {
    this.clearParts()
    const lang = getLanguage()

    const barY = SAFE.top + 62
    this.parts.push(
      label(this, 14, barY + 14, t('friendsCount', { n: this.friendCount, max: MAX_FRIENDS }), {
        size: 14,
        color: 0xfff4d0,
      }),
      button(this, {
        id: 'toggle-invites',
        x: 156,
        y: barY,
        w: 194,
        h: 48,
        size: 14,
        fill: this.acceptInvites ? COLORS.panel : 0xd8d0e4,
        text: t(this.acceptInvites ? 'friendInvitesOn' : 'friendInvitesOff'),
        onPress: () => void this.toggleInvites(),
      }),
    )

    const tabY = barY + 54
    this.parts.push(
      button(this, {
        id: 'tab-friends',
        x: 10,
        y: tabY,
        w: 166,
        h: 48,
        size: 14,
        fill: this.tab === 'friend' ? COLORS.gold : COLORS.panel,
        text: t('friendsTabMutual', { n: this.friendCount }),
        onPress: () => {
          if (this.busy || this.tab === 'friend') return
          this.tab = 'friend'
          this.page = 0
          void this.fetchPage(false)
        },
      }),
      button(this, {
        id: 'tab-pending',
        x: 184,
        y: tabY,
        w: 166,
        h: 48,
        size: 14,
        fill: this.tab === 'pending' ? COLORS.gold : COLORS.panel,
        text: t('friendsTabPending', { n: this.pendingCount }),
        onPress: () => {
          if (this.busy || this.tab === 'pending') return
          this.tab = 'pending'
          this.page = 0
          void this.fetchPage(false)
        },
      }),
    )

    const listTop = tabY + 56
    if (this.friends.length === 0) {
      this.parts.push(panel(this, 16, listTop + 20, WIDTH - 32, 136))
      this.parts.push(
        label(this, WIDTH / 2, listTop + 88, t(this.tab === 'friend' ? 'friendsEmpty' : 'friendsPendingEmpty'), {
          size: 14,
          color: 0x4a4262,
          align: 'center',
          wrap: WIDTH - 64,
        }).setOrigin(0.5),
      )
      return
    }

    const totalPages = Math.max(1, Math.ceil(this.total / this.pageSize))

    this.friends.forEach((friend, index) => {
      const displayName = formatCardName(friend.name, friend.fallbackCode, lang)
      const dexLine = t('cardDexLine', { n: friend.dexCount, total: TOTAL_FAMILIES })
      if (this.tab === 'friend') {
        const cardH = 190
        const cardY = listTop + index * (cardH + 8)
        this.parts.push(drawFramedPanel(this, 10, cardY, WIDTH - 20, cardH, friend.frame ?? 'default'))

        const nameLbl = label(this, 20, cardY + 10, '', { size: 15 })
        fitSingleLine(nameLbl, displayName, 198)
        const dexLbl = label(this, WIDTH - 20, cardY + 11, dexLine, { size: 14, color: 0x3f5f8a, align: 'right' })
        this.parts.push(nameLbl, dexLbl)

        const titles: string[] = []
        if (friend.seasonTitle) titles.push(seasonTierDef(friend.seasonTitle).title[lang])
        if (friend.heroTitle) titles.push(t('heroTitle'))
        const dexTitle = dexTitleOf(friend.dexCount)?.[lang]
        if (dexTitle) titles.push(dexTitle)
        if (titles.length > 0) {
          const titleLbl = label(this, 20, cardY + 32, '', { size: 14, color: 0x8a6400 })
          fitSingleLine(titleLbl, titles.join(' ・ '), WIDTH - 44)
          this.parts.push(titleLbl)
        } else if (friend.paused) {
          this.parts.push(label(this, 20, cardY + 32, t('friendPausedTag'), { size: 14, color: 0x6a6080 }))
        }

        const count = Math.max(1, friend.party.length)
        const span = Math.floor((WIDTH - 64) / count)
        friend.party.forEach((member, mIndex) => {
          const cx = 32 + span * mIndex + Math.floor(span / 2)
          this.parts.push(monsterImage(this, cx, cardY + 122, member.genome, member.level, 1.15))
        })

        const btnY = cardY + 134
        this.parts.push(
          button(this, {
            id: `friend-clone-${index}`,
            x: 18,
            y: btnY,
            w: 104,
            h: 48,
            size: 14,
            fill: COLORS.gold,
            enabled: !friend.paused,
            text: t('friendCloneBtn'),
            onPress: () => void this.challengeClone(friend),
          }),
          button(this, {
            id: `friend-invite-${index}`,
            x: 128,
            y: btnY,
            w: 104,
            h: 48,
            size: 14,
            fill: 0xcfe8ff,
            text: t('friendInviteBtn'),
            onPress: () => this.inviteFriend(friend),
          }),
          button(this, {
            id: `friend-remove-${index}`,
            x: 238,
            y: btnY,
            w: 104,
            h: 48,
            size: 14,
            fill: 0xffd8d8,
            text: t('friendRemoveBtn'),
            onPress: () => void this.removeFriend(friend, displayName),
          }),
        )
      } else {
        const cardH = 122
        const cardY = listTop + index * (cardH + 8)
        this.parts.push(drawFramedPanel(this, 10, cardY, WIDTH - 20, cardH, friend.frame ?? 'default'))

        const nameLbl = label(this, 20, cardY + 10, '', { size: 15 })
        fitSingleLine(nameLbl, displayName, 198)
        const dexLbl = label(this, WIDTH - 20, cardY + 11, dexLine, { size: 14, color: 0x3f5f8a, align: 'right' })
        const waitLbl = label(this, 20, cardY + 34, t('friendPendingNote'), { size: 14, color: 0x5a5078 })
        this.parts.push(nameLbl, dexLbl, waitLbl)

        friend.party.forEach((member, mIndex) => {
          this.parts.push(monsterImage(this, 44 + mIndex * 54, cardY + 114, member.genome, member.level, 0.95))
        })

        this.parts.push(
          button(this, {
            id: `friend-remove-${index}`,
            x: 226,
            y: cardY + 64,
            w: 114,
            h: 48,
            size: 14,
            fill: 0xffd8d8,
            text: t('friendRemoveBtn'),
            onPress: () => void this.removeFriend(friend, displayName),
          }),
        )
      }
    })

    if (totalPages > 1) {
      const footY = BOTTOM - 56
      this.parts.push(
        button(this, {
          id: 'prev-page',
          x: 16,
          y: footY,
          w: 108,
          h: 48,
          size: 14,
          enabled: this.page > 0,
          text: t('prevPage'),
          onPress: () => {
            if (this.busy || this.page <= 0) return
            this.page -= 1
            void this.fetchPage(false)
          },
        }),
        label(this, WIDTH / 2, footY + 14, `${this.page + 1} / ${totalPages}`, {
          size: 14,
          color: 0xffffff,
          align: 'center',
        }),
        button(this, {
          id: 'next-page',
          x: WIDTH - 124,
          y: footY,
          w: 108,
          h: 48,
          size: 14,
          enabled: this.page + 1 < totalPages,
          text: t('nextPage'),
          onPress: () => {
            if (this.busy || this.page + 1 >= totalPages) return
            this.page += 1
            void this.fetchPage(false)
          },
        }),
      )
    }
  }

  private async toggleInvites() {
    if (this.busy) return
    const next = !this.acceptInvites
    this.busy = true
    try {
      await app.setAcceptInvites(next)
      this.acceptInvites = next
      this.busy = false
      this.draw()
      toast(this, t(next ? 'friendInvitesOnToast' : 'friendInvitesOffToast'))
    } catch (error) {
      this.busy = false
      toast(this, errorText(error instanceof ApiError ? error.code : 'network'))
    }
  }

  private async challengeClone(friend: PublicFriend) {
    if (this.busy) return
    this.busy = true
    const close = this.openModal()
    const stop = loading(this)
    try {
      await app.startBattle({ type: 'friend', handle: friend.handle })
      stop()
      sound.play('confirm')
      await encounterTransition(this)
      this.scene.start('battle')
    } catch (error) {
      stop()
      close()
      this.busy = false
      await say(this, errorText(error instanceof ApiError ? error.code : 'network'))
    }
  }

  private inviteFriend(friend: PublicFriend) {
    if (this.busy) return
    this.busy = true
    if (!app.inviteFriend(friend.handle)) {
      this.busy = false
      toast(this, t('networkError'))
    }
  }

  private async removeFriend(friend: PublicFriend, displayName: string) {
    if (this.busy) return
    const askKey = friend.status === 'friend' ? 'friendRemoveAsk' : 'friendRemovePendingAsk'
    if (!(await confirm(this, t(askKey, { name: displayName })))) return
    this.busy = true
    try {
      await app.removeFriend(friend.handle)
      await this.fetchPage(false)
      toast(this, t('friendRemovedToast'))
    } catch (error) {
      this.busy = false
      toast(this, errorText(error instanceof ApiError ? error.code : 'network'))
    }
  }
}
