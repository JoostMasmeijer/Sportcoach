import type { RecoveryRow } from '../lib/queries'
import { fmtDay } from '../lib/ui'

const LOOK = {
  green: { title: 'Goed hersteld', icon: '✓', advice: 'Je lichaam is klaar voor de geplande training.' },
  orange: { title: 'Half hersteld', icon: '!', advice: 'Train gerust, maar houd het rustig: geen extra intensiteit.' },
  red: { title: 'Niet goed hersteld', icon: '✕', advice: 'Kies vandaag rust of een korte, rustige jog.' },
} as const
const NR_WORD = ['', 'zeer slecht', 'slecht', 'matig', 'oké', 'goed', 'zeer goed']

type Verdict = 'better' | 'normal' | 'worse'
function compare(value: number | null, norm: number | null, higherIsBetter: boolean, tolerance: number): Verdict | null {
  if (value == null || norm == null) return null
  const d = value - norm
  if (Math.abs(d) <= tolerance) return 'normal'
  return (d > 0) === higherIsBetter ? 'better' : 'worse'
}
const VERDICT_TXT: Record<Verdict, string> = { better: 'beter dan normaal', normal: 'normaal voor jou', worse: 'slechter dan normaal' }

const avg = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null)
  return v.length >= 5 ? v.reduce((a, b) => a + b, 0) / v.length : null
}
const hm = (s: number) => `${Math.floor(s / 3600)}u${String(Math.round((s % 3600) / 60)).padStart(2, '0')}`

function Metric({ label, value, unit, verdict, normText, hint }: {
  label: string; value: string; unit?: string; verdict: Verdict | null; normText: string | null; hint: string
}) {
  return (
    <div className={`metric ${verdict ?? ''}`}>
      <div className="metric-top">
        <span className="metric-label">{label}</span>
        {verdict && <span className={`vchip ${verdict}`}>{verdict === 'better' ? '▲ ' : verdict === 'worse' ? '▼ ' : '● '}{VERDICT_TXT[verdict]}</span>}
      </div>
      <div className="metric-value">{value}{unit && <small> {unit}</small>}</div>
      <div className="metric-hint">{normText ? `${normText} · ` : ''}{hint}</div>
    </div>
  )
}

/** Morning check: big verdict, plain-language advice, the three signals vs. your own normal, last 7 nights. */
export function RecoveryCard({ rows, today }: { rows: RecoveryRow[]; today: string }) {
  const rec = rows.find((r) => r.date === today) ?? null
  const history = rows.filter((r) => r.date < today)
  const norm = {
    hrv: avg(history.map((r) => r.hrv_avg_ms)),
    rhr: avg(history.map((r) => r.resting_hr)),
    sleep: avg(history.map((r) => r.sleep_duration_s)),
  }
  const last7 = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(`${today}T12:00:00`); d.setDate(d.getDate() - 6 + i)
    const iso = d.toLocaleDateString('sv-SE')
    return { iso, row: rows.find((r) => r.date === iso) ?? null }
  })

  if (!rec || !rec.status) {
    return (
      <div className="card recovery none">
        <h2>Ochtendcheck</h2>
        <p className="muted">Nog geen herstelmeting van vannacht. Synchroniseer je horloge met de Polar Flow-app; daarna verschijnt hij hier vanzelf.</p>
        <Strip days={last7} />
      </div>
    )
  }
  const look = LOOK[rec.status]
  const nr = rec.nightly_recharge_status
  return (
    <div className={`card recovery ${rec.status}`}>
      <div className="recovery-hero">
        <div className={`recovery-badge ${rec.status}`} aria-hidden="true">{look.icon}</div>
        <div>
          <div className="recovery-kicker">Ochtendcheck</div>
          <div className="recovery-title">{look.title}</div>
          <div className="recovery-advice">{look.advice}</div>
        </div>
      </div>

      {nr != null && (
        <div className="nr">
          <div className="row-between small"><span>Nightly Recharge van Polar</span><strong>{NR_WORD[nr]} ({nr}/6)</strong></div>
          <div className="nr-scale" role="img" aria-label={`Nightly Recharge ${nr} van 6`}>
            {[1, 2, 3, 4, 5, 6].map((i) => <span key={i} className={i <= nr ? `on s${nr <= 2 ? 'red' : nr === 3 ? 'orange' : 'green'}` : ''} />)}
          </div>
        </div>
      )}

      <div className="metrics">
        <Metric label="Herstel van je zenuwstelsel (HRV)" value={rec.hrv_avg_ms != null ? String(Math.round(rec.hrv_avg_ms)) : '–'} unit="ms"
          verdict={compare(rec.hrv_avg_ms, norm.hrv, true, 4)} normText={norm.hrv ? `normaal ${Math.round(norm.hrv)}` : null} hint="hoger is beter" />
        <Metric label="Hartslag tijdens je slaap" value={rec.resting_hr != null ? String(rec.resting_hr) : '–'} unit="bpm"
          verdict={compare(rec.resting_hr, norm.rhr, false, 2)} normText={norm.rhr ? `normaal ${Math.round(norm.rhr)}` : null} hint="lager is beter" />
        <Metric label="Slaap" value={rec.sleep_duration_s != null ? hm(rec.sleep_duration_s) : '–'}
          verdict={compare(rec.sleep_duration_s, norm.sleep, true, 1800)} normText={norm.sleep ? `normaal ${hm(norm.sleep)}` : null}
          hint={rec.sleep_score != null ? `slaapscore ${rec.sleep_score}/100` : 'meer is beter'} />
      </div>

      <Strip days={last7} />
    </div>
  )
}

function Strip({ days }: { days: { iso: string; row: RecoveryRow | null }[] }) {
  return (
    <div className="strip" aria-label="Herstel afgelopen 7 nachten">
      {days.map(({ iso, row }) => (
        <div key={iso} className="strip-day" title={row?.status_reason ?? 'geen meting'}>
          <span className={`strip-dot ${row?.status ?? 'none'}`}>{row?.status === 'green' ? '✓' : row?.status === 'orange' ? '!' : row?.status === 'red' ? '✕' : ''}</span>
          <span className="strip-label">{fmtDay(iso, { weekday: 'short' }).replace('.', '')}</span>
        </div>
      ))}
    </div>
  )
}
