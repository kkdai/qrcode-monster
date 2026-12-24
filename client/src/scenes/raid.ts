import {
  RAID_ROUNDS,
  RAID_TITLES,
  monsterName,
  type PublicRaidStatus,
} from '@qrm/shared'
import { app } from '../app.ts'
import { raidBossImage, shadowTexture } from '../art/monsters.ts'
import { sound } from '../audio.ts'
import { errorText, getLanguage, t } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { BaseScene, SAFE, WIDTH } from '../ui/base.ts'
import { say } from '../ui/dialog.ts'
import { encounterTransition } from '../ui/fx.ts'
import { ELEMENT_COLORS } from '../ui/monster-info.ts'
import { backdrop, fadeIn, goTo, header, loading } from '../ui/screen.ts'
import { COLORS, bar, button, label, panel } from '../ui/widgets.ts'

function countdownText(endsAt: number): string {
  const leftMs = Math.max(0, endsAt - Date.now())
  const totalMin = Math.floor(leftMs / 60_000)
  const days = Math.floor(totalMin / 1440)
  const hours = Math.floor((totalMin % 1440) / 60)
  const mins = totalMin % 60
  if (days > 0) return t('raidEndsIn', { d: days, h: hours })
  return t('raidEndsHours', { h: hours, m: mins })
}

/** Weekly cooperative Titan boss: shared HP, 3 daily attempts, 8-round battles with gear & 5th move active. */
export class RaidScene extends BaseScene {
  private raid: PublicRaidStatus | null = null
  private busy = false
  private parts: Array<{ destroy(): void }> = []

  constructor() {
    super('raid')
  }

  create() {
    fadeIn(this)
    this.raid = null
    this.busy = false
    this.parts = []
    backdrop(this, 0x2c1648, 0x100820)
    header(this, t('raidTitle'), () => goTo(this, 'menu'))
    if (!app.player) {
      goTo(this, 'title', { signedIn: false })
      return
    }
    void this.fetchRaid()
  }

  private clearParts() {
    for (const part of this.parts.splice(0)) part.destroy()
  }

  private async fetchRaid() {
    this.busy = true
    const stop = loading(this)
    try {
      this.raid = await app.getRaid()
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
    const raid = this.raid!
    const lang = getLanguage()
    const bossName = monsterName(raid.genome, 30, lang)

    const top = SAFE.top + 60
    const heroH = 248
    this.parts.push(panel(this, 10, top, WIDTH - 20, heroH))

    // Boss name + element tag + weekly rotation countdown.
    const elColor = ELEMENT_COLORS[raid.element]
    const chip = this.add.rectangle(22, top + 12, 40, 24, elColor).setOrigin(0)
    const chipText = label(this, 42, top + 24, t(`element_${raid.element}`), {
      size: 13,
      color: 0xffffff,
      align: 'center',
      stroke: COLORS.ink,
    }).setOrigin(0.5)
    const nameLbl = label(this, 70, top + 14, bossName, { size: 17 })
    const timerLbl = label(this, WIDTH - 20, top + 16, countdownText(raid.endsAt), {
      size: 13,
      color: 0x5a5078,
      align: 'right',
    })
    this.parts.push(chip, chipText, nameLbl, timerLbl)

    // Enlarged noise-corrupted stage-3 boss sprite from an existing family.
    shadowTexture(this)
    const shadow = this.add.image(WIDTH / 2, top + 166, 'shadow').setScale(3.5)
    const sprite = raidBossImage(this, WIDTH / 2, top + 164, raid.genome, 2.55)
    const pulse = this.tweens.add({
      targets: sprite,
      scaleY: 2.48,
      scaleX: 2.62,
      yoyo: true,
      repeat: -1,
      duration: 900,
      ease: 'Sine.inOut',
    })
    this.parts.push(shadow, sprite, { destroy: () => pulse.remove() })

    // Shared HP bar + participants count.
    const hpRatio = raid.maxHp > 0 ? raid.hp / raid.maxHp : 0
    const gauge = bar(this, 24, top + 178, WIDTH - 48, 14, hpRatio)
    this.parts.push(gauge.g)
    this.parts.push(
      label(
        this,
        WIDTH / 2,
        top + 196,
        raid.defeated ? t('raidDefeatedBanner') : t('raidHpLine', { hp: raid.hp, max: raid.maxHp }),
        { size: 14, color: raid.defeated ? 0x247a3c : COLORS.ink, align: 'center' },
      ),
      label(this, WIDTH / 2, top + 220, t('raidParticipantsLine', { n: raid.participants }), {
        size: 13,
        color: 0x5a5078,
        align: 'center',
      }),
    )

    // Cooperative explanation + personal contribution + rules card (never shows guilt or "you fell behind").
    const infoY = top + heroH + 8
    const left = Math.max(0, raid.attemptsMax - raid.attemptsUsed)
    const coopLine = label(this, WIDTH / 2, infoY + 8, t('raidCoopNote'), {
      size: 13,
      color: 0x3b2a6e,
      align: 'center',
      wrap: WIDTH - 40,
    }).setDepth(1)
    const y1 = infoY + 12 + coopLine.height
    const line1 = label(this, WIDTH / 2, y1, t('raidMyDamage', { n: raid.myDamage }), {
      size: 15,
      color: 0x8a6400,
      align: 'center',
    }).setDepth(1)
    const y2 = y1 + line1.height + 4
    const line2 = label(this, WIDTH / 2, y2, t('raidAttemptsLine', { left, max: raid.attemptsMax }), {
      size: 14,
      color: COLORS.ink,
      align: 'center',
    }).setDepth(1)
    const y3 = y2 + line2.height + 4
    const line3 = label(this, WIDTH / 2, y3, t('raidRulesNote', { rounds: RAID_ROUNDS }), {
      size: 12,
      color: 0x4a4262,
      align: 'center',
      wrap: WIDTH - 44,
    }).setDepth(1)
    const infoH = y3 - infoY + line3.height + 10
    const infoBox = panel(this, 10, infoY, WIDTH - 20, infoH, 0xfff8e6)
    this.parts.push(infoBox, coopLine, line1, line2, line3)

    let btnY = infoY + infoH + 8
    if (raid.claimable) {
      const claim = raid.claimable
      this.parts.push(
        button(this, {
          id: 'claim-raid',
          x: 16,
          y: btnY,
          w: WIDTH - 32,
          h: 48,
          size: 14,
          fill: COLORS.gold,
          text: t('raidClaimBtn', { coins: claim.coins, shards: claim.shards }),
          onPress: () => void this.claimReward(),
        }),
      )
      btnY += 54
    }

    const canFight = !raid.defeated && left > 0
    const fightText = raid.defeated ? t('raidDefeatedBtn') : left > 0 ? t('raidChallengeBtn') : t('raidDoneTodayBtn')
    this.parts.push(
      button(this, {
        id: 'start-raid',
        x: 16,
        y: btnY,
        w: WIDTH - 32,
        h: 52,
        size: 18,
        fill: canFight ? COLORS.accent : COLORS.panel,
        color: canFight ? 0xffffff : COLORS.ink,
        enabled: canFight,
        text: fightText,
        onPress: () => void this.startRaid(),
      }),
    )
  }

  private async claimReward() {
    if (this.busy) return
    this.busy = true
    const stop = loading(this)
    try {
      const res = await app.claimRaid()
      stop()
      this.busy = false
      if (!this.scene.isActive()) return
      if (res.claimed && res.reward) {
        sound.play('level')
        const r = res.reward
        await say(
          this,
          t(r.defeated ? 'raidClaimedDefeat' : 'raidClaimedParticipate', {
            title: RAID_TITLES[r.title][getLanguage()],
            coins: r.coins,
            shards: r.shards,
            el: t(`element_${r.element}`),
          }),
        )
      }
      if (this.scene.isActive()) void this.fetchRaid()
    } catch (error) {
      stop()
      this.busy = false
      await say(this, errorText(error instanceof ApiError ? error.code : 'network'))
    }
  }

  private async startRaid() {
    if (this.busy) return
    this.busy = true
    const close = this.openModal()
    const stop = loading(this)
    try {
      await app.startBattle({ type: 'raid' })
      stop()
      sound.play('confirm')
      await encounterTransition(this)
      this.scene.start('battle')
    } catch (error) {
      stop()
      close()
      this.busy = false
      await say(this, errorText(error instanceof ApiError ? error.code : 'network'))
      if (this.scene.isActive()) void this.fetchRaid()
    }
  }
}
