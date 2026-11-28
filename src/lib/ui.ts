import type { Tone } from '../components/BottomLine'
import type { Warning } from '../../supabase/functions/_shared/core/types'
import type { SessionRow } from './queries'

export const SPORT_LABEL: Record<string, string> = {
  running: 'Hardlopen', football: 'Voetbal', cycling: 'Fietsen', walking: 'Wandelen', other: 'Overig',
}
export const TYPE_LABEL: Record<string, string> = {
  easy: 'Rustige run', long: 'Lange duurloop', interval: 'Intervallen', tempo: 'Tempoloop', race: 'Wedstrijd',
  football: 'Voetbal', rest: 'Rust', other: 'Overig',
}

export const todayLocal = () => new Date().toLocaleDateString('sv-SE') // YYYY-MM-DD in device time zone

export const fmtDay = (date: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) =>
  new Date(`${date}T12:00:00`).toLocaleDateString('nl-NL', opts)

export const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })

export function toneOf(warnings: Warning[] | undefined | null): Tone {
  if (!warnings?.length) return 'ok'
  if (warnings.some((w) => w.level === 'alert')) return 'alert'
  if (warnings.some((w) => w.level === 'warn')) return 'warn'
  return 'info'
}

export const sessionTone = (s: SessionRow): Tone => toneOf(s.session_metrics?.warnings)

/** Copies a ready-made question for the coach and opens Claude. */
export async function discussWithCoach(s: SessionRow) {
  const text = `Analyseer mijn ${SPORT_LABEL[s.sport]?.toLowerCase() ?? 'training'} van ${fmtDay(s.local_date, { weekday: 'long', day: 'numeric', month: 'long' })} en geef advies voor de volgende training.`
  try { await navigator.clipboard.writeText(text) } catch { /* clipboard blocked: user can type it */ }
  window.open('https://claude.ai/new', '_blank', 'noopener')
}
