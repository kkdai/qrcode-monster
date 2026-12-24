import type { Localized } from './family.ts'
import type { Element } from './species.ts'

export const MIN_ROUTE_STOPS = 5
export const MAX_ROUTE_STOPS = 10
export const MAX_ROUTE_RECORDS = 20
export const MAX_ROUTE_TITLES = 100

export interface RouteStop {
  name: Localized
  eventId: string
}

export interface GameRoute {
  routeId: string
  name: Localized
  stops: RouteStop[]
  startsAt: number
  endsAt: number
  /** Granted for good on completion. */
  title: Localized
  /** The family met once after completion. */
  reward: { element: Element; family: number }
  createdAt: number
}

export interface RouteProgress {
  /** eventIds of the stops already stamped. */
  stamps: string[]
  endsAt: number
  completed: boolean
  misses: number
  claimed: boolean
}

export interface RouteTitle {
  routeId: string
  title: Localized
}

export interface PublicRoute {
  routeId: string
  name: Localized
  endsAt: number
  stops: Array<{ name: Localized; stamped: boolean }>
  title: Localized
  reward: { element: Element; family: number }
  completed: boolean
  claimed: boolean
}

/** What a scan did to one route. */
export interface Stamp {
  route: Localized
  stop: Localized
  count: number
  total: number
  /** The route was finished by this stamp. */
  completed: Localized | null
}

export const emptyRouteProgress = (endsAt: number): RouteProgress => ({ stamps: [], endsAt, completed: false, misses: 0, claimed: false })

/** Ended routes go once there is nothing left to collect from them; titles are kept elsewhere. */
export function pruneRoutes(routes: Record<string, RouteProgress>, now: number) {
  for (const [id, progress] of Object.entries(routes)) {
    if (progress.endsAt <= now && (!progress.completed || progress.claimed)) delete routes[id]
  }
  const ids = Object.keys(routes)
  // Claimed ones hold the least, so they are the first to make room.
  ids.sort((a, b) => Number(routes[b]!.claimed) - Number(routes[a]!.claimed) || routes[a]!.endsAt - routes[b]!.endsAt)
  for (const id of ids.slice(0, Math.max(0, ids.length - MAX_ROUTE_RECORDS))) delete routes[id]
}
