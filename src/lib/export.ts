// Full data export (JSON + CSV per table) as one zip, built in the browser.
import { zipSync, strToU8 } from 'fflate'
import { supabase } from './supabase'

const TABLES = [
  'settings', 'rules', 'polar_link', 'shoes', 'goals', 'sessions', 'session_metrics', 'session_log', 'session_laps',
  'session_samples', 'recovery_daily', 'week_plans', 'planned_sessions', 'coach_profile', 'coach_profile_versions', 'coach_notes', 'coach_agreements', 'health_events',
] as const

async function fetchAll(table: string): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from(table).select('*').range(from, from + 999)
    if (error) throw new Error(`${table}: ${error.message}`)
    out.push(...(data ?? []))
    if (!data || data.length < 1000) return out
  }
}

function csvCell(v: unknown): string {
  if (v == null) return ''
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v)
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return ''
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))]
  return [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\n') + '\n'
}

export async function exportAll(onProgress: (t: string) => void): Promise<void> {
  const files: Record<string, Uint8Array> = {}
  const all: Record<string, unknown> = { exported_at: new Date().toISOString(), format: 'coach-export-v1' }
  for (const t of TABLES) {
    onProgress(`${t}…`)
    const rows = await fetchAll(t)
    all[t] = rows
    files[`csv/${t}.csv`] = strToU8(toCsv(rows))
  }
  files['coach-export.json'] = strToU8(JSON.stringify(all, null, 1))
  files['LEESMIJ.txt'] = strToU8('Export van je Coach-app.\n\ncoach-export.json: alle gegevens in één bestand (handig om te verhuizen).\ncsv/: per tabel een CSV-bestand (te openen in Excel of Numbers).\n')
  const zip = zipSync(files, { level: 6 })
  const url = URL.createObjectURL(new Blob([zip as unknown as BlobPart], { type: 'application/zip' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `coach-export-${new Date().toISOString().slice(0, 10)}.zip`
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
