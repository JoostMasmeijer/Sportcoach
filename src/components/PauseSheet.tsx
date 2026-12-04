import { useState } from 'react'
import { startHealthEvent } from '../lib/queries'
import { todayLocal } from '../lib/ui'

/** "Blessure of ziek melden" as a bottom sheet. */
export function PauseSheet({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [kind, setKind] = useState<'blessure' | 'ziek'>('blessure')
  const [part, setPart] = useState('')
  const [since, setSince] = useState(todayLocal())
  const [note, setNote] = useState('')
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle')
  return (
    <>
      <div className="sheet-dim" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Blessure of ziek melden">
        <div className="sheet-grip" />
        <h2>Blessure of ziek melden</h2>
        <div className="stack">
          <div className="yesno">
            <button type="button" className={kind === 'blessure' ? 'on' : ''} onClick={() => setKind('blessure')}>Blessure</button>
            <button type="button" className={kind === 'ziek' ? 'on' : ''} onClick={() => setKind('ziek')}>Ziek</button>
          </div>
          {kind === 'blessure' && <label className="field"><span>Waar?</span><input value={part} placeholder="bijv. knie links" onChange={(e) => setPart(e.target.value)} /></label>}
          <label className="field"><span>Sinds</span><input type="date" value={since} max={todayLocal()} onChange={(e) => setSince(e.target.value)} /></label>
          <label className="field"><span>Notitie (optioneel)</span><input value={note} placeholder="bijv. pijn bij traplopen, fysio dinsdag" onChange={(e) => setNote(e.target.value)} /></label>
          <p className="muted small" style={{ margin: 0 }}>Zolang dit aanstaat geeft Coach herstel-advies in plaats van trainingsadvies. Je coach in Claude ziet het ook.</p>
          {state === 'error' && <p className="error">Opslaan lukte niet.</p>}
          <button className="btn primary" disabled={state === 'busy'} onClick={async () => {
            setState('busy')
            try { await startHealthEvent({ kind, body_part: kind === 'blessure' ? part.trim() || null : null, started_on: since, note: note.trim() || null }); onSaved(); onClose() }
            catch { setState('error') }
          }}>{state === 'busy' ? 'Opslaan…' : 'Melden'}</button>
          <button className="btn ghost" onClick={onClose}>Annuleren</button>
        </div>
      </div>
    </>
  )
}
