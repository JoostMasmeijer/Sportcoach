import { useEffect, useState } from 'react'
import { deleteShoe, getShoes, saveShoe, type ShoeRow } from '../lib/queries'
import { shoeStatus } from '../../supabase/functions/_shared/core/shoes'

type Draft = { id?: string; name: string; started_on: string; start_km: string; max_km: string; is_default: boolean; active: boolean; assign: boolean }
const blank: Draft = { name: '', started_on: '', start_km: '0', max_km: '700', is_default: true, active: true, assign: true }
const n = (v: string, d: number) => { const x = Number(v.replace(',', '.')); return Number.isFinite(x) ? x : d }

export function ShoesSection({ warnPct, onMessage }: { warnPct: [number, number]; onMessage: (ok: boolean, t: string) => void }) {
  const [shoes, setShoes] = useState<ShoeRow[] | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const load = () => getShoes().then(setShoes).catch(() => setShoes([]))
  useEffect(() => { load() }, [])
  const set = (p: Partial<Draft>) => setDraft({ ...draft!, ...p })

  async function save() {
    if (!draft?.name.trim()) return onMessage(false, 'Geef de schoen een naam.')
    try {
      await saveShoe({
        id: draft.id, name: draft.name.trim(), started_on: draft.started_on || null, start_km: n(draft.start_km, 0),
        max_km: n(draft.max_km, 700), active: draft.active, is_default: draft.is_default,
      }, draft.assign && draft.is_default ? (draft.started_on || null) : undefined)
      setDraft(null); load(); onMessage(true, 'Schoen opgeslagen.')
    } catch { onMessage(false, 'Opslaan lukte niet.') }
  }

  return (
    <div className="card"><h2>Schoenen</h2><div className="stack">
      {shoes?.length === 0 && !draft && <p className="muted small" style={{ margin: 0 }}>Nog geen schoenen. Voeg je huidige hardloopschoen toe; elke nieuwe run krijgt dan automatisch de standaardschoen.</p>}
      {shoes?.map((s) => {
        const st = shoeStatus({ name: s.name, startKm: s.start_km, maxKm: s.max_km, loggedKm: s.logged_km }, warnPct)
        return (
          <div key={s.id} className="shoe">
            <div className="row-between">
              <strong>{s.name}{s.is_default ? ' · standaard' : ''}{!s.active ? ' · met pensioen' : ''}</strong>
              <span className="small">{Math.round(st.km)} / {s.max_km} km</span>
            </div>
            <div className="meter"><span className={st.level} style={{ width: `${Math.min(100, st.pct)}%` }} /></div>
            {st.message && <p className={`small ${st.level === 'alert' ? 'error' : ''}`} style={{ margin: '4px 0 0' }}>{st.message}</p>}
            <div className="seg" style={{ marginTop: 6 }}>
              <button onClick={() => setDraft({ id: s.id, name: s.name, started_on: s.started_on ?? '', start_km: String(s.start_km), max_km: String(s.max_km), is_default: s.is_default, active: s.active, assign: false })}>Wijzigen</button>
              {!s.is_default && s.active && <button onClick={async () => { await saveShoe({ ...s, is_default: true }); load() }}>Maak standaard</button>}
              {s.active && <button onClick={async () => { await saveShoe({ ...s, active: false, is_default: false }); load() }}>Met pensioen</button>}
            </div>
          </div>
        )
      })}
      {draft ? (
        <div className="stack">
          <label className="field"><span>Naam</span><input value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder="bijv. merk + model" /></label>
          <div className="two">
            <label className="field"><span>In gebruik sinds</span><input type="date" value={draft.started_on} onChange={(e) => set({ started_on: e.target.value })} /></label>
            <label className="field"><span>Km bij start</span><input inputMode="decimal" value={draft.start_km} onChange={(e) => set({ start_km: e.target.value })} /></label>
          </div>
          <label className="field"><span>Maximaal (km)</span><input inputMode="numeric" value={draft.max_km} onChange={(e) => set({ max_km: e.target.value })} /></label>
          <label className="check"><input type="checkbox" checked={draft.is_default} onChange={(e) => set({ is_default: e.target.checked })} /><span>Standaardschoen voor hardlopen</span></label>
          {draft.is_default && <label className="check"><input type="checkbox" checked={draft.assign} onChange={(e) => set({ assign: e.target.checked })} />
            <span>Ook koppelen aan eerdere runs zonder schoen{draft.started_on ? ' vanaf de startdatum' : ''}</span></label>}
          <button className="btn primary" onClick={save}>Opslaan</button>
          <div className="row-between">
            <button className="btn ghost" onClick={() => setDraft(null)}>Annuleren</button>
            {draft.id && <button className="btn ghost" onClick={async () => { if (confirm('Schoen verwijderen? Runs houden geen schoen meer.')) { await deleteShoe(draft.id!); setDraft(null); load() } }}>Verwijderen</button>}
          </div>
        </div>
      ) : <button className="btn" onClick={() => setDraft({ ...blank, is_default: !(shoes ?? []).some((s) => s.is_default) })}>+ Schoen toevoegen</button>}
    </div></div>
  )
}
