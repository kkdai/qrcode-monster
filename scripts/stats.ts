/** Prints the last 14 days of anonymous daily stats from the configured Store. */
import { pathToFileURL } from 'node:url'
import { dayOf } from '../shared/src/index.ts'
import { openStore } from '../server/src/app.ts'
import { loadConfig } from '../server/src/config.ts'
import { emptyStats, type DailyStats, type Store } from '../server/src/store/types.ts'

const DAY_MS = 86_400_000
const DAYS = 14

export interface DailyRow {
  day: string
  stats: DailyStats
  prevNewPlayers: number
}

export function retentionText(returned: number, prevNew: number): string {
  if (prevNew <= 0) return '-'
  return `${((returned / prevNew) * 100).toFixed(1)}%`
}

export async function loadRecentStats(store: Store, now = Date.now(), days = DAYS): Promise<DailyRow[]> {
  // Fetch one extra prior day so the oldest shown row still has yesterday's newPlayers denominator.
  const keys = Array.from({ length: days + 1 }, (_, i) => dayOf(now - (days - i) * DAY_MS))
  const loaded = await Promise.all(keys.map((day) => store.getStats(day)))
  const rows: DailyRow[] = []
  for (let i = 1; i <= days; i++) {
    rows.push({
      day: keys[i]!,
      stats: loaded[i] ?? emptyStats(),
      prevNewPlayers: loaded[i - 1]?.newPlayers ?? 0,
    })
  }
  return rows
}

export function formatStatsTable(rows: readonly DailyRow[]): string {
  const columns: ReadonlyArray<{ header: string; width: number; value: (row: DailyRow) => string }> = [
    { header: 'Day', width: 10, value: (r) => r.day },
    { header: 'New', width: 5, value: (r) => String(r.stats.newPlayers) },
    { header: 'Act', width: 5, value: (r) => String(r.stats.activePlayers) },
    { header: 'Ret', width: 5, value: (r) => String(r.stats.returnedNextDay) },
    { header: 'Ret%', width: 6, value: (r) => retentionText(r.stats.returnedNextDay, r.prevNewPlayers) },
    { header: 'Bat', width: 6, value: (r) => String(r.stats.battles) },
    { header: 'Scn', width: 5, value: (r) => String(r.stats.scans) },
    { header: '1Scn', width: 5, value: (r) => String(r.stats.firstScans) },
    { header: 'Cat', width: 5, value: (r) => String(r.stats.catches) },
    { header: '1Cat', width: 5, value: (r) => String(r.stats.firstCatches) },
    { header: 'QAll', width: 5, value: (r) => String(r.stats.questsAllDone) },
    { header: 'PvP', width: 5, value: (r) => String(r.stats.pvpMatches) },
    { header: 'Bkp', width: 4, value: (r) => String(r.stats.backups) },
    { header: 'Rst', width: 4, value: (r) => String(r.stats.restores) },
  ]
  const line = (cells: string[]) =>
    cells.map((cell, i) => (i === 0 ? cell.padEnd(columns[i]!.width) : cell.padStart(columns[i]!.width))).join('  ')
  const header = line(columns.map((c) => c.header))
  const rule = '-'.repeat(header.length)
  const body = rows.map((row) => line(columns.map((c) => c.value(row))))

  const totals = emptyStats()
  let totalPrevNew = 0
  for (const row of rows) {
    totalPrevNew += row.prevNewPlayers
    totals.newPlayers += row.stats.newPlayers
    totals.activePlayers += row.stats.activePlayers
    totals.returnedNextDay += row.stats.returnedNextDay
    totals.battles += row.stats.battles
    totals.scans += row.stats.scans
    totals.firstScans += row.stats.firstScans
    totals.catches += row.stats.catches
    totals.firstCatches += row.stats.firstCatches
    totals.questsAllDone += row.stats.questsAllDone
    totals.pvpMatches += row.stats.pvpMatches
    totals.backups += row.stats.backups
    totals.restores += row.stats.restores
  }
  const summary = line([
    'Total',
    String(totals.newPlayers),
    String(totals.activePlayers),
    String(totals.returnedNextDay),
    retentionText(totals.returnedNextDay, totalPrevNew),
    String(totals.battles),
    String(totals.scans),
    String(totals.firstScans),
    String(totals.catches),
    String(totals.firstCatches),
    String(totals.questsAllDone),
    String(totals.pvpMatches),
    String(totals.backups),
    String(totals.restores),
  ])
  return [header, rule, ...body, rule, summary].join('\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = loadConfig(process.env)
  const store = openStore(config)
  const rows = await loadRecentStats(store, config.now())
  console.log(formatStatsTable(rows))
}
