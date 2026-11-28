import { useState } from 'react'
import { saveLog, type LogRow, type SessionRow } from '../lib/queries'
import { SPORT_LABEL, fmtDay } from '../lib/ui'

const EMPTY: LogRow = { feeling: null, breathing: null, inhaler_before: null, complaint: null, complaint_location: null, note: null }

function Scale({ label, value, onChange, low, high }: { label: string; value: number | null; onChange: (v: number) => void; low: string; high: string }) {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="scale">
        {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" className={value === n ? 'on' : ''} aria-pressed={value === n} onClick={() => onChange(n)}>{n}</button>)}
      </div>
      <span className="muted small row-between"><span>1 = {low}</span><span>5 = {high}</span></span>
    </div>
  )
}

/** The session log as a form: breathing, inhaler, complaints first (3 taps), feeling and note optional. */
export function LogFields({ log, set }: { log: LogRow; set: (p: Partial<LogRow>) => void }) {
  const [hasComplaint, setHasComplaint] = useState<boolean | null>(log.complaint ? true : log.complaint === null && log.breathing != null ? false : null)
  return (
    <div className="stack">
      <Scale label="Ademhaling" value={log.breathing} onChange={(v) => set({ breathing: v })} low="benauwd" high="vrij" />
      <div className="field"><span>Pufje vooraf?</span>
        <div className="yesno">{[[true, 'Ja'], [false, 'Nee']].map(([v, l]) => (
          <button key={String(v)} type="button" className={log.inhaler_before === v ? 'on' : ''} onClick={() => set({ inhaler_before: v as boolean })}>{l as string}</button>
        ))}</div>
      </div>
      <div className="field"><span>Klachten of pijn?</span>
        <div className="yesno">
          <button type="button" className={hasComplaint === false ? 'on' : ''} onClick={() => { setHasComplaint(false); set({ complaint: null, complaint_location: null }) }}>Geen</button>
          <button type="button" className={hasComplaint === true ? 'on' : ''} onClick={() => setHasComplaint(true)}>Wel</button>
        </div>
      </div>
      {hasComplaint && <>
        <label className="field"><span>Wat voel je?</span><input value={log.complaint ?? ''} placeholder="bijv. stijve kuit" onChange={(e) => set({ complaint: e.target.value || null })} /></label>
        <label className="field"><span>Waar?</span><input value={log.complaint_location ?? ''} placeholder="bijv. kuit links" onChange={(e) => set({ complaint_location: e.target.value || null })} /></label>
      </>}
      <Scale label="Hoe zwaar voelde het?" value={log.feeling} onChange={(v) => set({ feeling: v })} low="zwaar" high="licht" />
      <label className="field"><span>Notitie (optioneel)</span><textarea rows={2} value={log.note ?? ''} onChange={(e) => set({ note: e.target.value || null })} /></label>
    </div>
  )
}

/** Quick log as a bottom sheet (opened from the push notification or Today). */
export function LogSheet({ session, onClose, onSaved }: { session: SessionRow; onClose: () => void; onSaved: () => void }) {
  const [log, setLog] = useState<LogRow>(session.session_log ?? EMPTY)
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle')
  return (
    <>
      <div className="sheet-dim" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Sessielog">
        <div className="sheet-grip" />
        <h2 style={{ marginBottom: 2 }}>Hoe ging het?</h2>
        <p className="muted small" style={{ marginTop: 0 }}>{SPORT_LABEL[session.sport]} · {fmtDay(session.local_date, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <LogFields log={log} set={(p) => setLog({ ...log, ...p })} />
        {state === 'error' && <p className="error">Opslaan lukte niet. Probeer het opnieuw.</p>}
        <button className="btn primary wide" style={{ marginTop: 12 }} disabled={state === 'busy'} onClick={async () => {
          setState('busy')
          try { await saveLog(session.id, log); onSaved(); onClose() } catch { setState('error') }
        }}>{state === 'busy' ? 'Opslaan…' : 'Klaar'}</button>
        <button className="btn ghost wide" onClick={onClose}>Later</button>
      </div>
    </>
  )
}
