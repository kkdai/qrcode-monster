import { describe, expect, it } from 'vitest'
import type { GameEvent, GameRoute } from '../../shared/src/index.ts'
import { FirestoreStore } from '../src/store/firestore.ts'

/** Just enough of Firestore: documents by path, and `merge` with numeric increments. */
function fakeDb() {
  const docs = new Map<string, Record<string, unknown>>()
  const collection = (name: string) => ({
    doc: (id: string) => ({
      set: async (data: Record<string, unknown>, options?: { merge?: boolean }) => {
        const next: Record<string, unknown> = options?.merge ? { ...docs.get(`${name}/${id}`) } : {}
        for (const [field, value] of Object.entries(data)) {
          const step = (value as { operand?: number } | null)?.operand
          next[field] = typeof step === 'number' ? ((next[field] as number | undefined) ?? 0) + step : value
        }
        docs.set(`${name}/${id}`, next)
      },
      get: async () => ({ data: () => docs.get(`${name}/${id}`) }),
    }),
    get: async () => ({ docs: [...docs].filter(([key]) => key.startsWith(`${name}/`)).map(([, value]) => ({ data: () => value })) }),
  })
  return { docs, store: new FirestoreStore({ collection } as never) }
}

const name = { 'zh-TW': '燈會', en: 'Fair', ja: 'まつり' }
const event: GameEvent = {
  eventId: '00112233445566aa',
  name,
  startsAt: 1,
  endsAt: 2,
  limit: 1,
  level: 2,
  spawns: [{ element: 'fire', family: 16, weight: 1 }],
  disabled: false,
  rotating: false,
  createdAt: 1,
}
const route: GameRoute = {
  routeId: 'abababababababab',
  name,
  title: name,
  stops: [{ eventId: event.eventId, name }],
  startsAt: 1,
  endsAt: 2,
  reward: { element: 'wood', family: 17 },
  createdAt: 1,
}

describe('FirestoreStore events and routes', () => {
  it('keeps events and their totals in separate collections, adding up totals', async () => {
    const { docs, store } = fakeDb()
    await store.putEvent(event)
    expect(await store.getEvent(event.eventId)).toEqual(event)
    expect(await store.listEvents()).toEqual([event])
    await store.addEventStats(event.eventId, { scans: 1 })
    await store.addEventStats(event.eventId, { scans: 1, captures: 1 })
    expect(await store.getEventStats(event.eventId)).toMatchObject({ scans: 2, captures: 1 })
    expect([...docs.keys()]).toEqual([`events/${event.eventId}`, `eventStats/${event.eventId}`])
  })

  it('does the same for routes', async () => {
    const { docs, store } = fakeDb()
    await store.putRoute(route)
    expect(await store.getRoute(route.routeId)).toEqual(route)
    expect(await store.listRoutes()).toEqual([route])
    expect(await store.getRouteStats(route.routeId)).toEqual({})
    await store.addRouteStats(route.routeId, { [event.eventId]: 1 })
    await store.addRouteStats(route.routeId, { [event.eventId]: 1, done: 1 })
    expect(await store.getRouteStats(route.routeId)).toEqual({ [event.eventId]: 2, done: 1 })
    expect([...docs.keys()]).toEqual([`routes/${route.routeId}`, `routeStats/${route.routeId}`])
  })

  it('never turns a bad id into a document path', async () => {
    const { docs, store } = fakeDb()
    expect(await store.getEvent('../escape')).toBeNull()
    expect(await store.getRoute('../escape')).toBeNull()
    await expect(store.addRouteStats('../escape', { done: 1 })).rejects.toThrow()
    expect(docs.size).toBe(0)
  })
})
