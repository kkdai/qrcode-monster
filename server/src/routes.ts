import {
  EVENT_SURE_AFTER,
  MAX_ROUTE_STOPS,
  MAX_ROUTE_TITLES,
  MIN_ROUTE_STOPS,
  ELEMENTS,
  dayOf,
  emptyRouteProgress,
  emptyFestivalSave,
  familyAt,
  pruneRoutes,
  festivalDone,
  festivalOfDay,
  type Element,
  type GameRoute,
  type PlayerSave,
  type PublicFestival,
  type RoutesResponse,
  type Stamp,
} from '@qrm/shared'
import type { Tally } from './encounters.ts'
import { GameError } from './errors.ts'
import type { Store } from './store/types.ts'

/**
 * Stamps every running route that has this event as a stop. Safe to repeat: a stamp already there,
 * and so its completion, its title and its totals, is never counted twice.
 */
export async function stampStop(store: Store, playerId: string, eventId: string, now: number): Promise<Stamp[]> {
  const routes = (await store.listRoutes()).filter(
    (route) => now >= route.startsAt && now < route.endsAt && route.stops.some((stop) => stop.eventId === eventId),
  )
  if (routes.length === 0) return []
  const added = await store.update(playerId, (draft) => {
    pruneRoutes(draft.routes, now)
    return routes.flatMap((route) => {
      const progress = (draft.routes[route.routeId] ??= emptyRouteProgress(route.endsAt))
      if (progress.stamps.includes(eventId)) return []
      progress.stamps.push(eventId)
      const count = route.stops.filter((stop) => progress.stamps.includes(stop.eventId)).length
      const completed = !progress.completed && count === route.stops.length
      if (completed) {
        progress.completed = true
        if (!draft.titles.some((entry) => entry.routeId === route.routeId)) {
          draft.titles = [...draft.titles, { routeId: route.routeId, title: route.title }].slice(-MAX_ROUTE_TITLES)
        }
      }
      return [{ route, count, completed }]
    })
  })
  for (const { route, completed } of added) {
    await store
      .addRouteStats(route.routeId, { [eventId]: 1, ...(completed ? { done: 1 } : {}) })
      .catch((error) => console.error('failed to count a route stamp', error))
  }
  return added.map(({ route, count, completed }) => ({
    route: route.name,
    stop: route.stops.find((stop) => stop.eventId === eventId)!.name,
    count,
    total: route.stops.length,
    completed: completed ? route.title : null,
  }))
}

/** Running routes, plus finished ones whose encounter is still waiting. */
export async function routesFor(store: Store, player: PlayerSave, now: number): Promise<RoutesResponse> {
  const routes = (await store.listRoutes())
    .filter((route) => {
      const progress = player.routes[route.routeId]
      return (now >= route.startsAt && now < route.endsAt) || (progress?.completed && !progress.claimed)
    })
    .sort((a, b) => a.endsAt - b.endsAt)
  return {
    routes: routes.map((route) => {
      const progress = player.routes[route.routeId]
      return {
        routeId: route.routeId,
        name: route.name,
        endsAt: route.endsAt,
        stops: route.stops.map((stop) => ({ name: stop.name, stamped: progress?.stamps.includes(stop.eventId) ?? false })),
        title: route.title,
        reward: route.reward,
        completed: progress?.completed ?? false,
        claimed: progress?.claimed ?? false,
      }
    }),
    titles: player.titles,
  }
}

export function festivalFor(player: PlayerSave, now: number): PublicFestival | null {
  const festival = festivalOfDay(dayOf(now))
  if (!festival) return null
  const { def } = festival
  const save = player.festival.key === festival.key ? player.festival : emptyFestivalSave(festival.key)
  return {
    id: def.id,
    name: def.name,
    from: festival.from,
    to: festival.to,
    story: def.story,
    quests: def.quests.map(({ kind, target }, index) => ({ kind, target, progress: Math.min(target, save.progress[index] ?? 0) })),
    featured: def.featured,
    unlocked: festivalDone(def, save),
    claimed: save.claimed,
    sure: save.misses >= EVENT_SURE_AFTER,
  }
}

const capture = (record: { misses: number; claimed: boolean }): Tally => ({
  open: () => !record.claimed,
  miss: () => void (record.misses += 1),
  capture: () => {
    record.claimed = true
  },
})

/** The one encounter a finished festival or route has earned, if it is still waiting. */
export async function bonusOffer(store: Store, player: PlayerSave, bonus: string, now: number) {
  if (bonus === 'festival') {
    const festival = festivalOfDay(dayOf(now))
    if (!festival || player.festival.key !== festival.key || player.festival.claimed || !festivalDone(festival.def, player.festival)) {
      throw new GameError('bonus_unavailable')
    }
    const { key } = festival
    return {
      ...festival.def.featured,
      misses: player.festival.misses,
      // A battle that outlasts its festival still settles against the festival it began in.
      tally: (draft: PlayerSave) => capture(draft.festival.key === key ? draft.festival : emptyFestivalSave(key)),
    }
  }
  const progress = Object.hasOwn(player.routes, bonus) ? player.routes[bonus] : undefined
  const route = progress?.completed && !progress.claimed ? await store.getRoute(bonus) : null
  if (!progress || !route) throw new GameError('bonus_unavailable')
  return {
    ...route.reward,
    misses: progress.misses,
    tally: (draft: PlayerSave) => capture(draft.routes[bonus] ?? emptyRouteProgress(route.endsAt)),
  }
}

const named = (name: Record<string, string>) =>
  Object.values(name).length === 3 && Object.values(name).every((text) => text.trim() && [...text].length <= 40 && !/\p{C}/u.test(text))

/** Rejects a route the tool should never store. */
export async function assertValidRoute(store: Pick<Store, 'getEvent'>, route: GameRoute) {
  if (![route.name, route.title, ...route.stops.map((stop) => stop.name)].every(named)) {
    throw new Error('every name needs 1 to 40 visible characters in all three languages')
  }
  if (!(route.startsAt < route.endsAt)) throw new Error('the route must start before it ends')
  if (route.stops.length < MIN_ROUTE_STOPS || route.stops.length > MAX_ROUTE_STOPS) {
    throw new Error(`a route has ${MIN_ROUTE_STOPS} to ${MAX_ROUTE_STOPS} stops`)
  }
  if (new Set(route.stops.map((stop) => stop.eventId)).size !== route.stops.length) throw new Error('each stop needs its own event')
  for (const { eventId } of route.stops) if (!(await store.getEvent(eventId))) throw new Error(`no event ${eventId}`)
  const { element, family } = route.reward
  if (!ELEMENTS.includes(element as Element) || !Number.isInteger(family) || familyAt(element, family) === undefined) {
    throw new Error(`no such family: ${element}-${family}`)
  }
}
