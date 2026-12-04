import { useEffect, useState } from 'react'
import { disablePush, enablePush, pushState, sendTestPush, type PushState } from '../lib/push'
import type { SettingsRow } from '../lib/data'

const TEXT: Record<PushState, string> = {
  unsupported: 'Deze browser ondersteunt geen meldingen.',
  'needs-homescreen': 'Op de iPhone werken meldingen alleen als je Coach vanaf je beginscherm opent. Zet de app eerst op je beginscherm (deelknop → Zet op beginscherm) en open hem daar.',
  denied: 'Meldingen zijn geblokkeerd. Zet ze aan via iPhone-instellingen → Meldingen → Coach.',
  off: 'Meldingen staan uit.',
  on: 'Meldingen staan aan op dit apparaat.',
}

export function PushSection({ s, set, onMessage }: {
  s: SettingsRow; set: (p: Partial<SettingsRow>) => void; onMessage: (ok: boolean, text: string) => void
}) {
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)
  const refresh = () => pushState().then(setState).catch(() => setState('unsupported'))
  useEffect(() => { refresh() }, [])
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true)
    try { await fn(); onMessage(true, ok) } catch (e) { onMessage(false, e instanceof Error ? e.message : 'Er ging iets mis.') }
    setBusy(false); refresh()
  }
  return (
    <div className="stack">
      <p className="muted small" style={{ margin: 0 }}>Je krijgt een melding na elke training (met de bottom line) en, als je dat wilt, een herinnering voor je pufje vóór een geplande training.</p>
      {state && <p className="small" style={{ margin: 0 }}>{TEXT[state]}</p>}
      {state === 'off' && <button className="btn primary" disabled={busy} onClick={() => act(enablePush, 'Meldingen staan aan.')}>Meldingen aanzetten</button>}
      {state === 'on' && <>
        <button className="btn" disabled={busy} onClick={() => act(async () => { const n = await sendTestPush(); if (!n) throw new Error('Er is geen melding verstuurd. Zet meldingen uit en weer aan.') }, 'Testmelding verstuurd.')}>Stuur testmelding</button>
        <button className="btn ghost" disabled={busy} onClick={() => act(disablePush, 'Meldingen staan uit op dit apparaat.')}>Meldingen uitzetten</button>
      </>}
      <label className="check">
        <input type="checkbox" checked={s.morning_check_time != null} onChange={(e) => set({ morning_check_time: e.target.checked ? '09:00' : null })} />
        <span>Ochtendcheck: seintje als je hartslag, HRV, ademhaling of slaap afwijkt van je normaal</span>
      </label>
      {s.morning_check_time != null && (
        <div className="two">
          <label className="field"><span>Hoe laat?</span>
            <select value={s.morning_check_time.slice(0, 5)} onChange={(e) => set({ morning_check_time: e.target.value })}>
              {['07:00', '07:30', '08:00', '08:30', '09:00', '09:30', '10:00'].map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label className="field"><span>Wanneer?</span>
            <select value={s.morning_check_mode} onChange={(e) => set({ morning_check_mode: e.target.value as 'changes' | 'daily' })}>
              <option value="changes">alleen bij een afwijking</option>
              <option value="daily">elke ochtend</option>
            </select>
          </label>
        </div>
      )}
      <label className="check">
        <input type="checkbox" checked={s.inhaler_reminder_enabled} onChange={(e) => set({ inhaler_reminder_enabled: e.target.checked })} />
        <span>Herinnering "pufje vóór de training"</span>
      </label>
      {s.inhaler_reminder_enabled && (
        <label className="field"><span>Hoeveel minuten vooraf?</span>
          <select value={s.inhaler_reminder_minutes} onChange={(e) => set({ inhaler_reminder_minutes: Number(e.target.value) })}>
            {[10, 15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m} minuten</option>)}
          </select>
          <span className="muted small">Werkt voor trainingen met een tijd in je weekplan. Tik daarna op Opslaan.</span>
        </label>
      )}
    </div>
  )
}
