export interface ShoeUsage { name: string; startKm: number; maxKm: number; loggedKm: number }

export function shoeStatus(s: ShoeUsage, warnPct: [number, number]) {
  const km = s.startKm + s.loggedKm
  const pct = s.maxKm > 0 ? (km / s.maxKm) * 100 : 0
  const level = pct >= warnPct[1] ? 'alert' : pct >= warnPct[0] ? 'warn' : 'ok'
  const message = level === 'alert'
    ? `${s.name} heeft ${Math.round(km)} km gelopen, boven de ${s.maxKm} km: tijd voor nieuwe schoenen.`
    : level === 'warn'
      ? `${s.name} zit op ${Math.round(pct)} % van ${s.maxKm} km: begin aan een opvolger te denken.`
      : null
  return { km: Math.round(km * 10) / 10, pct: Math.round(pct), level, message }
}
