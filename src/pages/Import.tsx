import { useState } from 'react'
import { Link } from 'react-router-dom'
import { unzip, type Unzipped } from 'fflate'
import { supabase } from '../lib/supabase'
import { BottomLine, type Tone } from '../components/BottomLine'
import {
  DEFAULT_EXPORT_SPORTS, EXPORT_FILE_RE, mapExportSession, summarizeExport, type ExportSummary,
} from '../../supabase/functions/_shared/core/polarExport'
import type { Sport } from '../../supabase/functions/_shared/core/types'
import { fmtKm } from '../../supabase/functions/_shared/core/format'

type Choice = Sport | 'skip'
interface Item { name: string; bytes: Uint8Array; summary: ExportSummary }
interface SportGroup { sportId: string; count: number; km: number; first: string; last: string; avgMin: number }

const BATCH = 5
const decoder = new TextDecoder()
const CHOICE_LABEL: Record<Choice, string> = { running: 'Hardlopen', football: 'Voetbal', cycling: 'Fietsen', walking: 'Wandelen', other: 'Overig', skip: 'Overslaan' }

function unzipAsync(data: Uint8Array): Promise<Unzipped> {
  return new Promise((resolve, reject) =>
    unzip(data, { filter: (f) => EXPORT_FILE_RE.test(f.name) }, (err, out) => (err ? reject(err) : resolve(out))))
}

async function readFiles(files: FileList): Promise<Item[]> {
  const items: Item[] = []
  const add = (name: string, bytes: Uint8Array) => {
    try {
      const summary = summarizeExport(JSON.parse(decoder.decode(bytes)))
      if (summary) items.push({ name, bytes, summary })
    } catch { /* not a training file */ }
  }
  for (const f of Array.from(files)) {
    const bytes = new Uint8Array(await f.arrayBuffer())
    if (/\.zip$/i.test(f.name)) {
      const out = await unzipAsync(bytes)
      for (const [name, b] of Object.entries(out)) add(name, b)
    } else if (EXPORT_FILE_RE.test(f.name)) {
      add(f.name, bytes)
    }
  }
  return items.sort((a, b) => a.summary.startLocal.localeCompare(b.summary.startLocal))
}

function groupBySport(items: Item[]): SportGroup[] {
  const m = new Map<string, SportGroup>()
  for (const { summary: s } of items) {
    const g = m.get(s.sportId) ?? { sportId: s.sportId, count: 0, km: 0, first: s.startLocal, last: s.startLocal, avgMin: 0 }
    g.count++; g.km += (s.distanceM ?? 0) / 1000; g.avgMin += s.durationS / 60
    if (s.startLocal < g.first) g.first = s.startLocal
    if (s.startLocal > g.last) g.last = s.startLocal
    m.set(s.sportId, g)
  }
  return [...m.values()].map((g) => ({ ...g, avgMin: Math.round(g.avgMin / g.count) })).sort((a, b) => b.count - a.count)
}

const d = (iso: string) => new Date(iso.slice(0, 10)).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' })

export function Import() {
  const [items, setItems] = useState<Item[] | null>(null)
  const [choices, setChoices] = useState<Record<string, Choice>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number; counts: Record<string, number> } | null>(null)
  const [line, setLine] = useState<[Tone, string]>(['info', 'Kies het zip-bestand van je Polar Flow-export. Je browser leest het zelf; alleen je trainingen gaan naar je database.'])

  async function pick(files: FileList | null) {
    if (!files?.length) return
    setBusy('Bestand lezen…'); setItems(null); setProgress(null)
    try {
      const found = await readFiles(files)
      setItems(found)
      const ch: Record<string, Choice> = {}
      for (const g of groupBySport(found)) ch[g.sportId] = DEFAULT_EXPORT_SPORTS[g.sportId] ?? 'other'
      setChoices(ch)
      setLine(found.length
        ? ['info', `${found.length} trainingen gevonden. Controleer hieronder welke sport wat is en klik op Importeren.`]
        : ['warn', 'Geen trainingen gevonden. Kies het zip-bestand van de Polar Flow-export, of de losse training-session-bestanden.'])
    } catch {
      setLine(['alert', 'Het bestand kon niet gelezen worden. Is het een zip-bestand van Polar Flow?'])
    }
    setBusy(null)
  }

  async function run() {
    if (!items) return
    const todo = items.filter((i) => (choices[i.summary.sportId] ?? 'other') !== 'skip')
    const counts: Record<string, number> = {}
    setProgress({ done: 0, total: todo.length, counts })
    setBusy('Importeren…')
    for (let i = 0; i < todo.length; i += BATCH) {
      const batch = todo.slice(i, i + BATCH).map((it) => mapExportSession(JSON.parse(decoder.decode(it.bytes)), choices[it.summary.sportId] as Sport)).filter(Boolean)
      let results: { status: string }[] = []
      for (let attempt = 0; attempt < 3; attempt++) {
        const { data, error } = await supabase.functions.invoke('polar-import', { body: { sessions: batch } })
        if (!error) { results = data.results; break }
        if (attempt === 2) results = batch.map(() => ({ status: 'fout' }))
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)))
      }
      for (const r of results) counts[r.status] = (counts[r.status] ?? 0) + 1
      setProgress({ done: Math.min(todo.length, i + BATCH), total: todo.length, counts: { ...counts } })
    }
    setBusy(null)
    const failed = (counts['fout'] ?? 0) + (counts['ongeldig'] ?? 0)
    setLine(failed
      ? ['warn', `Klaar, maar ${failed} trainingen lukten niet. Je kunt de import gerust opnieuw doen: dubbele trainingen worden overgeslagen.`]
      : ['ok', `Klaar: ${counts['toegevoegd'] ?? 0} toegevoegd, ${counts['al aanwezig'] ?? 0} waren er al, ${counts['bijgewerkt'] ?? 0} bijgewerkt.`])
  }

  const groups = items ? groupBySport(items) : []

  return (
    <section>
      <h1>Historische import</h1>
      <BottomLine tone={line[0]}>{line[1]}</BottomLine>

      <div className="card stack">
        <h2>1. Bestand kiezen</h2>
        <p className="muted small">Doe dit op je computer. Kies het zip-bestand uit Downloads (of de uitgepakte training-session-bestanden). Grote bestanden kunnen even duren.</p>
        <input type="file" accept=".zip,.json,application/zip,application/json" multiple disabled={!!busy}
          onChange={(e) => pick(e.target.files)} />
        {busy && !progress && <p className="muted">{busy}</p>}
      </div>

      {items && items.length > 0 && (
        <div className="card stack">
          <h2>2. Sporten controleren</h2>
          <p className="muted small">Polar noemt sporten met een nummer. De bekende nummers staan al goed (1 hardlopen, 2 fietsen, 3 wandelen, 39 voetbal); controleer de rest aan de hand van datums en afstanden.</p>
          {groups.map((g) => (
            <div key={g.sportId} className="import-row">
              <div>
                <strong>Sport {g.sportId}</strong> · {g.count}×
                <div className="muted small">{d(g.first)} – {d(g.last)} · gem. {g.avgMin} min{g.km > 0 ? ` · ${fmtKm(g.km * 1000 / g.count)} km per keer` : ''}</div>
              </div>
              <select value={choices[g.sportId]} disabled={!!busy} aria-label={`Sport ${g.sportId}`}
                onChange={(e) => setChoices({ ...choices, [g.sportId]: e.target.value as Choice })}>
                {(Object.keys(CHOICE_LABEL) as Choice[]).map((c) => <option key={c} value={c}>{CHOICE_LABEL[c]}</option>)}
              </select>
            </div>
          ))}
          <button className="btn primary" disabled={!!busy} onClick={run}>Importeren</button>
        </div>
      )}

      {progress && (
        <div className="card stack">
          <h2>3. Voortgang</h2>
          <progress max={progress.total} value={progress.done} />
          <p className="muted">{progress.done} van {progress.total}{busy ? ' – laat dit venster open' : ''}</p>
          <p className="small">{Object.entries(progress.counts).map(([k, v]) => `${v} ${k}`).join(' · ')}</p>
          {!busy && <Link className="btn" to="/training?tab=sessies">Naar je trainingen</Link>}
        </div>
      )}
    </section>
  )
}
