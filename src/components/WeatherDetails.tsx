import { aqiLabel, pollenSummary, type AirAt } from '../../supabase/functions/_shared/core/weather'

export interface WeatherJson {
  temp_c?: number | null; feels_like_c?: number | null; humidity_pct?: number | null; dew_point_c?: number | null
  wind_kmh?: number | null; precip_mm?: number | null; air?: AirAt | null; unavailable?: boolean
}

const r = (v: number | null | undefined) => (v == null ? '–' : String(Math.round(v)))

/** Weather + air quality + pollen as a compact grid of tiles. */
export function WeatherDetails({ w }: { w: WeatherJson | null }) {
  if (!w || w.unavailable || w.temp_c == null) return <p className="muted small">Geen weergegevens.</p>
  const pol = pollenSummary(w.air?.pollen)
  const aqi = w.air?.european_aqi
  return (
    <div className="stats">
      <div className="stat"><b>{r(w.temp_c)} °C</b><span>voelt als {r(w.feels_like_c)}</span></div>
      <div className="stat"><b>{r(w.humidity_pct)} %</b><span>luchtvochtigheid</span></div>
      <div className="stat"><b>{r(w.dew_point_c)} °C</b><span>dauwpunt</span></div>
      <div className="stat"><b>{r(w.wind_kmh)}</b><span>wind km/u</span></div>
      <div className="stat"><b style={{ fontSize: '1rem' }}>{aqi != null ? aqiLabel(aqi) : '–'}</b><span>luchtkwaliteit{w.air?.pm2_5 != null ? ` · PM2.5 ${r(w.air.pm2_5)}` : ''}</span></div>
      <div className="stat"><b style={{ fontSize: '1rem' }}>{pol ? (pol.level === 'geen' ? 'geen' : `${pol.type} ${pol.level}`) : '–'}</b><span>pollen</span></div>
    </div>
  )
}
