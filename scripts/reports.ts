/** Prints moderation reports from the configured Store (read-only; never prints reporter identities). */
import { pathToFileURL } from 'node:url'
import { cardFallbackCode, formatCardName, isPublicNameAllowed, type ReportReason } from '../shared/src/index.ts'
import { openStore } from '../server/src/app.ts'
import { loadConfig } from '../server/src/config.ts'
import type { Store } from '../server/src/store/types.ts'

const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000

export interface ReportRow {
  createdAt: number
  time: string
  reason: ReportReason
  target: string
  count: number
}

function formatTaipeiTime(ts: number): string {
  return new Date(ts + TAIPEI_OFFSET_MS).toISOString().slice(0, 19).replace('T', ' ')
}

function displayWidth(text: string): number {
  let width = 0
  for (const ch of text) width += ch.codePointAt(0)! > 0x7f ? 2 : 1
  return width
}

function padEndDisplay(text: string, width: number): string {
  const pad = Math.max(0, width - displayWidth(text))
  return text + ' '.repeat(pad)
}

export async function loadReportRows(store: Store): Promise<ReportRow[]> {
  const reports = await store.listReports()
  if (reports.length === 0) return []
  const sorted = [...reports].sort((a, b) => b.createdAt - a.createdAt)

  const counts = new Map<string, number>()
  for (const report of sorted) {
    counts.set(report.targetPlayerId, (counts.get(report.targetPlayerId) ?? 0) + 1)
  }

  const targetIds = [...counts.keys()]
  const loadedTargets = await Promise.all(targetIds.map((id) => store.get(id)))
  const targets = new Map(targetIds.map((id, i) => [id, loadedTargets[i]]))

  return sorted.map((report) => {
    const owner = targets.get(report.targetPlayerId)
    let target = '(deleted)'
    if (owner) {
      if (isPublicNameAllowed(owner.name)) target = owner.name
      else target = formatCardName(null, cardFallbackCode(owner.card.id ?? report.cardId), 'zh-TW')
    }
    return {
      createdAt: report.createdAt,
      time: formatTaipeiTime(report.createdAt),
      reason: report.reason,
      target,
      count: counts.get(report.targetPlayerId) ?? 1,
    }
  })
}

export function formatReportsTable(rows: readonly ReportRow[]): string {
  if (rows.length === 0) return 'No reports.'
  const timeW = 19
  const reasonW = Math.max(6, ...rows.map((r) => r.reason.length))
  const targetW = Math.max(6, ...rows.map((r) => displayWidth(r.target)))
  const countW = Math.max(5, ...rows.map((r) => String(r.count).length))

  const line = (time: string, reason: string, target: string, count: string) =>
    [
      time.padEnd(timeW),
      reason.padEnd(reasonW),
      padEndDisplay(target, targetW),
      count.padStart(countW),
    ].join('  ')

  const header = line('Time (Taipei)', 'Reason', 'Target', 'Count')
  const rule = '-'.repeat(timeW + reasonW + targetW + countW + 6)
  const body = rows.map((row) => line(row.time, row.reason, row.target, String(row.count)))
  return [header, rule, ...body].join('\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = loadConfig(process.env)
  const store = openStore(config)
  const rows = await loadReportRows(store)
  console.log(formatReportsTable(rows))
}
