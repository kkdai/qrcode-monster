import { TAIPEI_OFFSET_MS, familyAt, type PublicRoute, type RoutesResponse } from '@qrm/shared'
import { app } from '../app.ts'
import { errorText, getLanguage, t } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { BaseScene, SAFE, WIDTH } from '../ui/base.ts'
import { say } from '../ui/dialog.ts'
import { startEncounter } from '../ui/encounter.ts'
import { backdrop, fadeIn, goTo, header, loading } from '../ui/screen.ts'
import { COLORS, button, label, panel, squeeze } from '../ui/widgets.ts'

const date = (at: number) => new Date(at + TAIPEI_OFFSET_MS).toISOString().slice(5, 10).replace('-', '/')

/** Stamp routes: each stop stamped or not, the closing date, and the encounter a full card earns. */
export class RoutesScene extends BaseScene {
  private busy = false

  constructor() {
    super('routes')
  }

  create(data?: { page?: number }) {
    fadeIn(this)
    this.busy = false
    backdrop(this, 0x2e5a4a, 0x10241e)
    header(this, t('routesTitle'), () => goTo(this, 'menu'))
    if (!app.player) {
      goTo(this, 'title', { signedIn: false })
      return
    }
    void this.fetchRoutes(data?.page ?? 0)
  }

  private async fetchRoutes(page: number) {
    const stop = loading(this)
    let response: RoutesResponse
    try {
      response = await app.getRoutes()
    } catch (error) {
      stop()
      if (!this.scene.isActive()) return
      await say(this, errorText(error instanceof ApiError ? error.code : 'network'))
      goTo(this, 'menu')
      return
    }
    stop()
    if (this.scene.isActive()) this.draw(response, page)
  }

  private draw({ routes, titles }: RoutesResponse, page: number) {
    const top = SAFE.top + 66
    const owned = titles.length > 0 ? t('routeTitles', { n: titles.length, title: titles.at(-1)!.title[getLanguage()] }) : null
    const at = Math.min(Math.max(0, page), Math.max(0, routes.length - 1))
    const route = routes[at]
    if (!route) {
      const text = label(this, WIDTH / 2, top + 24, t('routesEmpty'), { size: 16, align: 'center', wrap: WIDTH - 56 }).setDepth(1)
      panel(this, 10, top, WIDTH - 20, text.height + 48, 0xfff8e6)
      if (owned) label(this, WIDTH / 2, top + text.height + 68, owned, { size: 14, color: 0xfff3c4, align: 'center', wrap: WIDTH - 32 })
      return
    }
    const bottom = this.drawRoute(route, top)
    if (routes.length > 1) {
      button(this, { id: 'route-prev', x: 16, y: bottom, w: 64, h: 48, text: '‹', size: 20, onPress: () => this.scene.restart({ page: (at + routes.length - 1) % routes.length }) })
      button(this, { id: 'route-next', x: WIDTH - 80, y: bottom, w: 64, h: 48, text: '›', size: 20, onPress: () => this.scene.restart({ page: (at + 1) % routes.length }) })
      label(this, WIDTH / 2, bottom + 24, `${at + 1} / ${routes.length}`, { size: 14, color: 0xffffff, align: 'center' }).setOrigin(0.5)
    } else if (owned) {
      label(this, WIDTH / 2, bottom, owned, { size: 14, color: 0xfff3c4, align: 'center', wrap: WIDTH - 32 })
    }
  }

  /** Returns where the next thing can go. */
  private drawRoute(route: PublicRoute, top: number): number {
    const language = getLanguage()
    const name = label(this, WIDTH / 2, top + 10, route.name[language], { size: 16, align: 'center', wrap: WIDTH - 44 }).setDepth(1)
    squeeze(name, WIDTH - 44, 44)
    const count = route.stops.filter((stop) => stop.stamped).length
    label(this, WIDTH / 2, top + 58, `${t('routeUntil', { date: date(route.endsAt) })}　${count} / ${route.stops.length}`, { size: 14, color: 0x3f5f8a, align: 'center' }).setDepth(1)

    const rowTop = top + 82
    const row = 28
    route.stops.forEach((stop, index) => {
      const y = rowTop + index * row
      const ring = this.add.graphics().setDepth(1)
      ring.lineStyle(3, stop.stamped ? 0xc23b3b : 0x9a90b0).strokeCircle(36, y + 12, 11)
      if (stop.stamped) ring.fillStyle(0xc23b3b).fillCircle(36, y + 12, 6)
      const text = label(this, 56, y + 3, stop.name[language], { size: 14, color: stop.stamped ? COLORS.ink : 0x6a6080 }).setDepth(1)
      squeeze(text, 200)
      label(this, WIDTH - 24, y + 4, t(stop.stamped ? 'stampedYes' : 'stampedNo'), { size: 12, color: stop.stamped ? 0xc23b3b : 0x6a6080, align: 'right' }).setDepth(1)
    })
    let y = rowTop + route.stops.length * row + 4
    const prize = t('routePrize', { title: route.title[language], monster: familyAt(route.reward.element, route.reward.family).names[0][language] })
    const prizeLabel = label(this, WIDTH / 2, y, prize, { size: 12, color: 0x8a6400, align: 'center', wrap: WIDTH - 44 }).setDepth(1)
    y += prizeLabel.height + 10
    panel(this, 10, top, WIDTH - 20, y - top, 0xfff8e6)
    y += 8
    if (route.completed) {
      button(this, {
        id: 'route-meet',
        x: 16,
        y,
        w: WIDTH - 32,
        h: 48,
        size: 16,
        fill: route.claimed ? COLORS.panel : COLORS.accent,
        color: route.claimed ? COLORS.ink : 0xffffff,
        enabled: !route.claimed,
        text: t(route.claimed ? 'rewardMet' : 'rewardMeet'),
        onPress: () => void this.meet(route.routeId),
      })
      y += 56
    }
    return y
  }

  private async meet(routeId: string) {
    if (this.busy) return
    this.busy = true
    try {
      if (!(await startEncounter(this, { type: 'bonus', bonus: routeId }))) this.busy = false
    } catch (error) {
      if (!this.scene.isActive()) return
      await say(this, errorText(error instanceof ApiError ? error.code : 'network'))
      this.scene.restart()
    }
  }
}
