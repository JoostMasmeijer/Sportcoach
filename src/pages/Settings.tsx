import { useEffect, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { BottomLine, type Tone } from '../components/BottomLine'
import {
  getPolarLink, getRules, getSettings, polarAction, saveRules, saveSettings,
  type PolarLink, type SettingsRow,
} from '../lib/data'
import { allSessionIds, recompute } from '../lib/queries'
import { PushSection } from '../components/PushSection'
import { ShoesSection } from '../components/ShoesSection'
import { GrantsSection } from '../components/GrantsSection'
import { exportAll } from '../lib/export'
import { backfillWeather } from '../lib/queries'
import { zonesFromHrMax } from '../../supabase/functions/_shared/core/zones'
import { DEFAULT_RULES, type RulesConfig } from '../../supabase/functions/_shared/core/rules'
import type { Zone } from '../../supabase/functions/_shared/core/types'

const POLAR_MSG: Record<string, [Tone, string]> = {
  gekoppeld: ['ok', 'Polar is gekoppeld. Je trainingen van de afgelopen 30 dagen worden nu opgehaald.'],
  geweigerd: ['warn', 'Koppelen is afgebroken in Polar Flow.'],
  verlopen: ['warn', 'Het koppelverzoek was verlopen. Probeer het opnieuw.'],
  mislukt: ['alert', 'Koppelen met Polar is mislukt. Probeer het later opnieuw.'],
}
const DAYS = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo']

const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleString('nl-NL', { dateStyle: 'medium', timeStyle: 'short' }) : '–')
const num = (v: string): number | null => {
  const t = v.trim().replace(',', '.')
  if (t === '' || t === '-' || t === '.') return null
  const n = Number(t.endsWith('.') ? t.slice(0, -1) : t)
  return Number.isFinite(n) ? n : null
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <div className="card"><h2>{title}</h2><div className="stack">{children}</div></div>
}

const show = (v: number | null) => (v == null ? '' : String(v).replace('.', ','))

/** Keeps the typed text (so "52," survives) and reports the parsed number. */
function NumField({ label, value, onChange, suffix, hint }: {
  label: string; value: number | null; onChange: (v: number | null) => void; step?: number; suffix?: string; hint?: string
}) {
  const [text, setText] = useState(show(value))
  useEffect(() => {
    // follow outside changes (e.g. after loading), but not while the text already means this value
    setText((t) => (num(t) === value ? t : show(value)))
  }, [value])
  return (
    <label className="field">
      <span>{label}{suffix ? <span className="muted"> ({suffix})</span> : null}</span>
      <input inputMode="decimal" value={text} onChange={(e) => {
        const t = e.target.value.replace(/[^0-9.,-]/g, '')
        setText(t)
        const n = num(t)
        if (n === null || Number.isFinite(n)) onChange(n)
      }} />
      {hint && <span className="muted small">{hint}</span>}
    </label>
  )
}

/** Returns a Dutch explanation of the first problem, or null when OK. */
export function validateSettings(s: SettingsRow): string | null {
  if (s.hr_max != null && (s.hr_max < 120 || s.hr_max > 230)) return 'HRmax moet tussen 120 en 230 liggen.'
  if (s.zones) {
    for (let i = 0; i < s.zones.length; i++) {
      const z = s.zones[i]
      if (!z.max || z.max <= z.min) return `De bovengrens van zone ${z.zone} moet hoger zijn dan ${z.min}.`
    }
  }
  if ((s.easy_hr_min == null) !== (s.easy_hr_max == null)) return 'Vul bij easy-hartslag zowel "van" als "tot" in.'
  if (s.easy_hr_min != null && s.easy_hr_max != null && s.easy_hr_min >= s.easy_hr_max) return 'Bij easy-hartslag moet "van" lager zijn dan "tot".'
  if (s.latitude != null && (s.latitude < -90 || s.latitude > 90)) return 'De breedtegraad moet tussen -90 en 90 liggen (voor Nederland rond 52).'
  if (s.longitude != null && (s.longitude < -180 || s.longitude > 180)) return 'De lengtegraad moet tussen -180 en 180 liggen (voor Nederland rond 5).'
  if ((s.latitude == null) !== (s.longitude == null)) return 'Vul zowel de breedte- als de lengtegraad in.'
  return null
}

export function Settings() {
  const { session } = useAuth()
  const [params, setParams] = useSearchParams()
  const [s, setS] = useState<SettingsRow | null>(null)
  const [rules, setRules] = useState<RulesConfig>(DEFAULT_RULES)
  const [link, setLink] = useState<PolarLink | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<[Tone, string] | null>(null)

  const polarParam = params.get('polar')
  useEffect(() => {
    if (polarParam && POLAR_MSG[polarParam]) setMsg(POLAR_MSG[polarParam])
    if (polarParam) { params.delete('polar'); setParams(params, { replace: true }) }
  }, [polarParam, params, setParams])

  const load = () => Promise.all([getSettings(), getRules(), getPolarLink()]).then(([a, b, c]) => { setS(a); setRules(b); setLink(c) })
  useEffect(() => { load().catch(() => setMsg(['alert', 'Instellingen laden lukte niet.'])) }, [])

  const [toast, setToast] = useState<[Tone, string] | null>(null)
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), toast[0] === 'ok' ? 3500 : 8000)
    return () => clearTimeout(t)
  }, [toast])

  async function run(name: string, fn: () => Promise<unknown>, ok?: string) {
    setBusy(name); setMsg(null)
    try {
      await fn()
      if (ok) { setMsg(['ok', ok]); setToast(['ok', ok]) }
      await load()
    } catch (e) {
      const m: [Tone, string] = ['alert', e instanceof Error && e.message ? e.message : 'Er ging iets mis.']
      setMsg(m); setToast(m)
    }
    setBusy(null)
  }

  if (!s) return <section><h1>Instellingen</h1><p className="muted">Laden…</p></section>

  const set = (patch: Partial<SettingsRow>) => setS({ ...s, ...patch })
  const zones: Zone[] = s.zones ?? (s.hr_max ? zonesFromHrMax(s.hr_max) : [])
  const setZoneMax = (i: number, max: number | null) => {
    const z = zones.map((x) => ({ ...x }))
    z[i].max = max ?? 0
    if (z[i + 1]) z[i + 1].min = (max ?? 0) + 1
    set({ zones: z })
  }
  const missing = !s.hr_max || s.easy_hr_min == null || s.easy_hr_max == null
  const line: [Tone, string] = msg ?? (!link?.polar_user_id
    ? ['warn', 'Polar is nog niet gekoppeld: koppel hieronder om trainingen binnen te halen.']
    : missing ? ['warn', 'Vul je HRmax, zones en easy-hartslag in, dan kloppen de analyses.']
      : ['ok', 'Alles is ingesteld.'])
  const expiresSoon = link?.token_expires_at && Date.parse(link.token_expires_at) - Date.now() < 30 * 86_400_000

  return (
    <section>
      <h1>Instellingen</h1>
      <BottomLine tone={line[0]}>{line[1]}</BottomLine>

      <Section title="Polar-koppeling">
        {link?.polar_user_id ? (
          <>
            <p className="muted small">
              Gekoppeld sinds {fmtDate(link.linked_at)}.<br />
              Laatste sync: {fmtDate(link.last_sync_at)}{link.last_sync_status ? ` (${link.last_sync_status})` : ''}.<br />
              Koppeling geldig tot {fmtDate(link.token_expires_at)}.
            </p>
            {expiresSoon && <p className="error">De koppeling verloopt binnenkort. Ontkoppel en koppel opnieuw om hem te vernieuwen.</p>}
            <button className="btn primary" disabled={!!busy} onClick={() => run('sync', () => polarAction('sync'), 'Synchronisatie klaar.')}>
              {busy === 'sync' ? 'Bezig…' : 'Nu synchroniseren'}
            </button>
            <button className="btn" disabled={!!busy} onClick={() => {
              if (confirm('Polar ontkoppelen? Je opgeslagen trainingen blijven bewaard.')) run('disc', () => polarAction('disconnect'), 'Polar is ontkoppeld.')
            }}>Ontkoppelen</button>
          </>
        ) : (
          <>
            <p className="muted small">Je logt in bij Polar Flow en geeft toestemming. Daarna komen nieuwe trainingen automatisch binnen.</p>
            <button className="btn primary" disabled={!!busy} onClick={() => run('start', async () => {
              const { url } = await polarAction<{ url: string }>('start')
              window.location.href = url
            })}>{busy === 'start' ? 'Bezig…' : 'Koppel Polar'}</button>
          </>
        )}
      </Section>

      <Section title="Hartslag">
        <NumField label="HRmax" suffix="bpm" value={s.hr_max} onChange={(v) => set({ hr_max: v })} />
        <div>
          <div className="row-between">
            <strong>Zones</strong>
            {s.hr_max ? <button className="btn ghost" onClick={() => set({ zones: zonesFromHrMax(s.hr_max!) })}>Standaard uit HRmax</button> : null}
          </div>
          {zones.length ? (
            <div className="zone-grid">
              {zones.map((z, i) => (
                <label key={z.zone} className="field zone">
                  <span>Z{z.zone}: {z.min}–</span>
                  <input inputMode="numeric" value={z.max || ''} onChange={(e) => setZoneMax(i, num(e.target.value))} aria-label={`Bovengrens zone ${z.zone}`} />
                </label>
              ))}
            </div>
          ) : <p className="muted small">Vul eerst je HRmax in.</p>}
          <p className="muted small">Je vult per zone de bovengrens in; de ondergrens van de volgende zone volgt vanzelf.</p>
        </div>
        <div className="two">
          <NumField label="Easy-hartslag van" suffix="bpm" value={s.easy_hr_min} onChange={(v) => set({ easy_hr_min: v })} />
          <NumField label="tot" suffix="bpm" value={s.easy_hr_max} onChange={(v) => set({ easy_hr_max: v })} />
        </div>
        <p className="muted small">Easy runs met een gemiddelde hartslag in deze band tellen mee voor de efficiëntie-trend.</p>
      </Section>

      <Section title="Voetbal">
        <span className="muted small">Op welke dagen voetbal je meestal?</span>
        <div className="chips">
          {DAYS.map((d, i) => {
            const on = s.football_days.includes(i + 1)
            return (
              <button key={d} className={on ? 'chip on' : 'chip'} aria-pressed={on}
                onClick={() => set({ football_days: on ? s.football_days.filter((x) => x !== i + 1) : [...s.football_days, i + 1].sort() })}>{d}</button>
            )
          })}
        </div>
      </Section>

      <Section title="Locatie (voor het weer)">
        <label className="field"><span>Plaats</span>
          <input value={s.location_name ?? ''} onChange={(e) => set({ location_name: e.target.value || null })} />
        </label>
        <div className="two">
          <NumField label="Breedtegraad" value={s.latitude} step={0.0001} onChange={(v) => set({ latitude: v })} />
          <NumField label="Lengtegraad" value={s.longitude} step={0.0001} onChange={(v) => set({ longitude: v })} />
        </div>
        <p className="muted small">Alleen deze coördinaten gaan naar Open-Meteo, verder niets.</p>
      </Section>

      <PushSection s={s} set={set} onMessage={(ok, text) => { const m: [Tone, string] = [ok ? 'ok' : 'alert', text]; setMsg(m); setToast(m) }} />

      <button className="btn primary wide" disabled={!!busy} onClick={() => run('save', async () => {
        const problem = validateSettings(s)
        if (problem) throw new Error(problem)
        try { await saveSettings(s) } catch { throw new Error('Opslaan lukte niet. Controleer je internetverbinding en probeer het opnieuw.') }
      }, 'Instellingen opgeslagen.')}>
        {busy === 'save' ? 'Opslaan…' : 'Instellingen opslaan'}
      </button>

      <Section title="Regels voor waarschuwingen">
        <NumField label="Maximale afstand per run" suffix="km, leeg = geen limiet" step={0.1} value={rules.maxRunDistanceKm} onChange={(v) => setRules({ ...rules, maxRunDistanceKm: v })} />
        <NumField label="Easy run: gem. hartslag hoogstens" suffix="bpm, leeg = bovengrens easy-band" value={rules.easyAvgHrMax} onChange={(v) => setRules({ ...rules, easyAvgHrMax: v })} />
        <NumField label="Easy run: plafond" suffix="bpm, leeg = top Z2" value={rules.easyCeilingHr} onChange={(v) => setRules({ ...rules, easyCeilingHr: v })} />
        <NumField label="Easy run: max. tijd boven plafond" suffix="%" value={Math.round(rules.easyCeilingMaxShare * 100)} onChange={(v) => setRules({ ...rules, easyCeilingMaxShare: (v ?? 10) / 100 })} />
        <NumField label="Intervallen: plafond in de blokken" suffix="bpm, leeg = top Z2" value={rules.intervalCeilingHr} onChange={(v) => setRules({ ...rules, intervalCeilingHr: v })} />
        <NumField label="Intervallen: herstel niet onder" suffix="bpm, leeg = automatisch" value={rules.intervalRecoveryMinHr} onChange={(v) => setRules({ ...rules, intervalRecoveryMinHr: v })} />
        <NumField label="Meer dan gepland vanaf" suffix="% boven plan" value={rules.overPlanPct} onChange={(v) => setRules({ ...rules, overPlanPct: v ?? 10 })} />
        <NumField label="Drift markeren boven" suffix="%" step={0.5} value={rules.decouplingMaxPct} onChange={(v) => setRules({ ...rules, decouplingMaxPct: v ?? 5 })} />
        <NumField label="80/20: minimaal laag over 4 weken" suffix="%" value={Math.round(rules.lowShareMin * 100)} onChange={(v) => setRules({ ...rules, lowShareMin: (v ?? 75) / 100 })} />
        <NumField label="Warm vanaf" suffix="°C" value={rules.heatThresholdC} onChange={(v) => setRules({ ...rules, heatThresholdC: v ?? 18 })} />
        <label className="check">
          <input type="checkbox" checked={rules.footballProximity} onChange={(e) => setRules({ ...rules, footballProximity: e.target.checked })} />
          <span>Waarschuw bij een harde sessie vlak voor of na voetbal</span>
        </label>
        <button className="btn primary" disabled={!!busy} onClick={() => run('rules', async () => {
          try { await saveRules(rules) } catch { throw new Error('Regels opslaan lukte niet. Probeer het opnieuw.') }
        }, 'Regels opgeslagen.')}>Regels opslaan</button>
      </Section>

      <ShoesSection warnPct={rules.shoeWarnPct} onMessage={(ok, text) => { const m: [Tone, string] = [ok ? 'ok' : 'alert', text]; setMsg(m); setToast(m) }} />

      <Section title="Weer bij oude trainingen">
        <p className="muted small">Haal het weer op (Open-Meteo, alleen coördinaten) voor trainingen die nog geen weer hebben. Warme dagen worden daarna gemarkeerd in je trends.</p>
        <button className="btn" disabled={!!busy || s.latitude == null} onClick={() => run('weather', async () => {
          for (let i = 0; i < 15; i++) { const r = await backfillWeather(); if (!r.remaining) break }
        }, 'Weer is opgehaald voor je trainingen.')}>{busy === 'weather' ? 'Bezig… (kan een minuut duren)' : 'Weer ophalen'}</button>
      </Section>

      <Section title="Coachprofiel">
        <p className="muted small">Je profiel voor de AI-coach (markdown). Alleen in je eigen database.</p>
        <Link className="btn" to="/instellingen/coachprofiel">Coachprofiel bewerken</Link>
      </Section>

      <Section title="Analyses opnieuw berekenen">
        <p className="muted small">Na het wijzigen van zones of regels: reken alle trainingen opnieuw door.</p>
        <button className="btn" disabled={!!busy} onClick={() => run('recalc', async () => {
          const ids = await allSessionIds()
          await recompute(ids)
        }, 'Alle trainingen zijn opnieuw berekend.')}>{busy === 'recalc' ? 'Bezig… (kan een minuut duren)' : 'Alles opnieuw berekenen'}</button>
      </Section>

      <GrantsSection />

      <Section title="Historische import">
        <p className="muted small">Haal je oudere trainingen binnen uit de account-export van Polar Flow (zip). Doe dit op je computer.</p>
        <Link className="btn" to="/import">Naar de import</Link>
      </Section>

      <Section title="Alles exporteren">
        <p className="muted small">Download al je gegevens als één zip-bestand: alles in JSON (om te verhuizen) en per tabel een CSV (voor Excel/Numbers).</p>
        <button className="btn" disabled={!!busy} onClick={() => run('export', () => exportAll(() => {}), 'Export gedownload.')}>{busy === 'export' ? 'Bezig…' : 'Exporteer alles (zip)'}</button>
      </Section>

      <Section title="Account">
        <p className="muted">{session?.user.email}</p>
        <button className="btn" onClick={async () => {
          const pw = prompt('Nieuw wachtwoord (minstens 12 tekens, hoofdletter, kleine letter, cijfer):')
          if (pw) await run('pw', async () => { const { error } = await supabase.auth.updateUser({ password: pw }); if (error) throw new Error('Wachtwoord wijzigen lukte niet.') }, 'Wachtwoord gewijzigd.')
        }}>Wachtwoord wijzigen</button>
        <button className="btn" onClick={() => supabase.auth.signOut()}>Uitloggen</button>
      </Section>
      <p className="muted small">Versie {__APP_VERSION__}</p>
      {toast && <div className={`toast tone-${toast[0]}`} role="status" onClick={() => setToast(null)}>{toast[1]}</div>}
    </section>
  )
}
