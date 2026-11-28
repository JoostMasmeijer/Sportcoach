// Lightweight SVG charts (no external libraries). Each chart has one y-axis,
// thin marks, a recessive grid and a tap/hover readout.
import { useMemo, useState, type ReactNode } from 'react'

const W = 340
const PAD = { l: 40, r: 10, t: 10, b: 22 }

function niceTicks(min: number, max: number, count = 4): number[] {
  if (!isFinite(min) || !isFinite(max)) return []
  if (min === max) { min -= 1; max += 1 }
  const raw = (max - min) / count
  const mag = Math.pow(10, Math.floor(Math.log10(raw)))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw
  const out: number[] = []
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(Math.round(v * 1000) / 1000)
  return out
}

function Readout({ children }: { children: ReactNode }) {
  return <div className="chart-readout" aria-live="polite">{children}</div>
}

export interface LinePoint { x: number; y: number; label: string; hollow?: boolean }

/** Points over time with optional least-squares trend line. `invert` puts lower values on top (pace). */
export function LineChart({ points, yFmt, invert, trend, height = 180, emptyText, xFmt }: {
  points: LinePoint[]; yFmt: (v: number) => string; invert?: boolean; trend?: boolean; height?: number; emptyText: string
  xFmt: (x: number) => string
}) {
  const [sel, setSel] = useState<number | null>(null)
  const geo = useMemo(() => {
    if (points.length === 0) return null
    const xs = points.map((p) => p.x); const ys = points.map((p) => p.y)
    const x0 = Math.min(...xs), x1 = Math.max(...xs)
    const pad = (Math.max(...ys) - Math.min(...ys)) * 0.1 || 1
    const ticks = niceTicks(Math.min(...ys) - pad, Math.max(...ys) + pad)
    const y0 = Math.min(ticks[0], ...ys), y1 = Math.max(ticks[ticks.length - 1], ...ys)
    const sx = (x: number) => PAD.l + (x1 === x0 ? (W - PAD.l - PAD.r) / 2 : ((x - x0) / (x1 - x0)) * (W - PAD.l - PAD.r))
    const sy = (y: number) => {
      const f = (y - y0) / (y1 - y0 || 1)
      return PAD.t + (invert ? f : 1 - f) * (height - PAD.t - PAD.b)
    }
    let tr: [number, number, number, number] | null = null
    if (trend && points.length >= 3) {
      const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length
      const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0)
      const slope = sxx ? xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / sxx : 0
      tr = [sx(x0), sy(my + slope * (x0 - mx)), sx(x1), sy(my + slope * (x1 - mx))]
    }
    return { sx, sy, ticks, tr, x0, x1 }
  }, [points, invert, trend, height])

  if (!geo) return <p className="muted small">{emptyText}</p>
  const { sx, sy, ticks, tr, x0, x1 } = geo
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join('')
  const pick = (clientX: number, rect: DOMRect) => {
    const x = ((clientX - rect.left) / rect.width) * W
    let best = 0
    points.forEach((p, i) => { if (Math.abs(sx(p.x) - x) < Math.abs(sx(points[best].x) - x)) best = i })
    setSel(best)
  }
  const s = sel != null ? points[sel] : points[points.length - 1]
  return (
    <figure className="chart">
      <Readout>{s.label}</Readout>
      <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label="grafiek"
        onPointerMove={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
        onPointerDown={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}>
        {ticks.map((t) => (
          <g key={t}>
            <line className="grid" x1={PAD.l} x2={W - PAD.r} y1={sy(t)} y2={sy(t)} />
            <text className="axis" x={PAD.l - 6} y={sy(t) + 4} textAnchor="end">{yFmt(t)}</text>
          </g>
        ))}
        <text className="axis" x={PAD.l} y={height - 4}>{xFmt(x0)}</text>
        {x1 !== x0 && <text className="axis" x={W - PAD.r} y={height - 4} textAnchor="end">{xFmt(x1)}</text>}
        {tr && <line className="trend" x1={tr[0]} y1={tr[1]} x2={tr[2]} y2={tr[3]} />}
        <path className="line s1" d={path} />
        {points.map((p, i) => (
          <circle key={i} className={p.hollow ? 'dot hollow' : 'dot s1'} cx={sx(p.x)} cy={sy(p.y)} r={sel === i ? 6 : 4} />
        ))}
        {sel != null && <line className="crosshair" x1={sx(s.x)} x2={sx(s.x)} y1={PAD.t} y2={height - PAD.b} />}
      </svg>
    </figure>
  )
}

export interface Bar { key: string; label: string; value: number; readout: string; tone?: 's1' | 's2' | 'warn' }

/** Vertical bars from a zero baseline; optional horizontal reference line. */
export function BarChart({ bars, yFmt, height = 160, refLine, emptyText }: {
  bars: Bar[]; yFmt: (v: number) => string; height?: number; refLine?: { value: number; label: string }; emptyText: string
}) {
  const [sel, setSel] = useState<number | null>(null)
  if (!bars.length || bars.every((b) => !b.value)) return <p className="muted small">{emptyText}</p>
  const max = Math.max(...bars.map((b) => b.value), refLine?.value ?? 0)
  const ticks = niceTicks(0, max * 1.05, 3)
  const top = Math.max(ticks[ticks.length - 1], max)
  const plotH = height - PAD.t - PAD.b
  const sy = (v: number) => PAD.t + (1 - v / top) * plotH
  const bw = (W - PAD.l - PAD.r) / bars.length
  const s = sel != null ? bars[sel] : bars[bars.length - 1]
  return (
    <figure className="chart">
      <Readout>{s.readout}</Readout>
      <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label="staafgrafiek">
        {ticks.map((t) => (
          <g key={t}>
            <line className="grid" x1={PAD.l} x2={W - PAD.r} y1={sy(t)} y2={sy(t)} />
            <text className="axis" x={PAD.l - 6} y={sy(t) + 4} textAnchor="end">{yFmt(t)}</text>
          </g>
        ))}
        {bars.map((b, i) => {
          const x = PAD.l + i * bw + 1
          const w = Math.max(2, bw - 2)
          const h = Math.max(0, sy(0) - sy(b.value))
          const r = Math.min(4, w / 2, h)
          return (
            <g key={b.key} onPointerEnter={() => setSel(i)} onPointerDown={() => setSel(i)}>
              <rect x={x - 1} y={PAD.t} width={bw} height={plotH} fill="transparent" />
              {h > 0 && <path className={`bar ${b.tone ?? 's1'}${sel === i ? ' sel' : ''}`}
                d={`M${x},${sy(0)}V${sy(b.value) + r}Q${x},${sy(b.value)} ${x + r},${sy(b.value)}H${x + w - r}Q${x + w},${sy(b.value)} ${x + w},${sy(b.value) + r}V${sy(0)}Z`} />}
              {(bars.length <= 8 || i % Math.ceil(bars.length / 6) === 0) &&
                <text className="axis" x={x + w / 2} y={height - 4} textAnchor="middle">{b.label}</text>}
            </g>
          )
        })}
        {refLine && <>
          <line className="refline" x1={PAD.l} x2={W - PAD.r} y1={sy(refLine.value)} y2={sy(refLine.value)} />
          <text className="axis" x={W - PAD.r} y={sy(refLine.value) - 4} textAnchor="end">{refLine.label}</text>
        </>}
        <line className="baseline" x1={PAD.l} x2={W - PAD.r} y1={sy(0)} y2={sy(0)} />
      </svg>
    </figure>
  )
}

/** Time in zones as one horizontal stacked bar plus a labelled list. */
export function ZoneBar({ seconds, names }: { seconds: number[]; names?: string[] }) {
  const total = seconds.reduce((a, b) => a + b, 0)
  if (!total) return <p className="muted small">Geen hartslagdata.</p>
  const min = (s: number) => Math.round(s / 60)
  return (
    <div className="zones">
      <div className="zone-bar" role="img" aria-label="tijd per zone">
        {seconds.map((s, i) => s > 0 && <span key={i} className={`z z${i + 1}`} style={{ flexGrow: s }} />)}
      </div>
      <ul className="zone-list">
        {seconds.map((s, i) => (
          <li key={i}><span className={`swatch z${i + 1}`} /><span className="zl">Z{i + 1}{names ? <span className="muted"> {names[i]}</span> : null}</span><strong>{min(s)} min</strong><span className="muted zp">{Math.round((s / total) * 100)} %</span></li>
        ))}
      </ul>
    </div>
  )
}

/** Low vs high share per week (100 % stacked). Legend + readout; colors never alone. */
export function ShareBars({ weeks, minShare }: { weeks: { key: string; label: string; low: number | null; readout: string }[]; minShare: number }) {
  const [sel, setSel] = useState<number | null>(null)
  const H = 150, plotH = H - PAD.t - PAD.b
  const bw = (W - PAD.l - PAD.r) / Math.max(1, weeks.length)
  const s = sel != null ? weeks[sel] : weeks[weeks.length - 1]
  if (!weeks.some((w) => w.low != null)) return <p className="muted small">Nog geen hartslagdata.</p>
  const y = (f: number) => PAD.t + (1 - f) * plotH
  return (
    <figure className="chart">
      <div className="legend"><span><i className="swatch s1" />Laag (Z1–Z2)</span><span><i className="swatch s2" />Hoog (Z3–Z5, voetbal)</span></div>
      <Readout>{s?.readout}</Readout>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="80/20 per week">
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line className="grid" x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} />
            <text className="axis" x={PAD.l - 6} y={y(t) + 4} textAnchor="end">{t * 100} %</text>
          </g>
        ))}
        {weeks.map((w, i) => {
          const x = PAD.l + i * bw + 1, wd = Math.max(2, bw - 2)
          if (w.low == null) return null
          return (
            <g key={w.key} onPointerEnter={() => setSel(i)} onPointerDown={() => setSel(i)}>
              <rect className={`bar s1${sel === i ? ' sel' : ''}`} x={x} y={y(w.low)} width={wd} height={Math.max(0, w.low * plotH - 1)} />
              <rect className={`bar s2${sel === i ? ' sel' : ''}`} x={x} y={PAD.t} width={wd} height={Math.max(0, (1 - w.low) * plotH - 1)} />
              {(weeks.length <= 8 || i % Math.ceil(weeks.length / 6) === 0) &&
                <text className="axis" x={x + wd / 2} y={H - 4} textAnchor="middle">{w.label}</text>}
            </g>
          )
        })}
        <line className="refline" x1={PAD.l} x2={W - PAD.r} y1={y(minShare)} y2={y(minShare)} />
      </svg>
    </figure>
  )
}

/** One session series against elapsed time (HR or pace). Two measures → two charts, never two axes. */
export function SessionSeries({ t, values, yFmt, invert, label, refLines = [], bands = [] }: {
  t: number[]; values: (number | null)[]; yFmt: (v: number) => string; invert?: boolean; label: string
  refLines?: { value: number; label: string }[]
  /** Background bands, e.g. heart-rate zones: [from, to, css colour, label] */
  bands?: { from: number; to: number; color: string; label: string }[]
}) {
  const [sel, setSel] = useState<number | null>(null)
  const H = 150
  const pts = t.map((x, i) => [x, values[i]] as const).filter((p): p is readonly [number, number] => p[1] != null)
  if (pts.length < 2) return null
  const ys = pts.map((p) => p[1])
  const sorted = [...ys].sort((a, b) => a - b)
  // robust range: ignore the most extreme 1 % (GPS spikes)
  let lo = sorted[Math.floor(sorted.length * 0.01)], hi = sorted[Math.ceil(sorted.length * 0.99) - 1]
  for (const r of refLines) { lo = Math.min(lo, r.value); hi = Math.max(hi, r.value) }
  lo = Math.max(lo - 5, Math.min(lo, ...bands.map((b) => b.from)))
  const ticks = niceTicks(lo, hi, 3)
  const y0 = Math.min(ticks[0], lo), y1 = Math.max(ticks[ticks.length - 1], hi)
  const xMax = t[t.length - 1] || 1
  const sx = (x: number) => PAD.l + (x / xMax) * (W - PAD.l - PAD.r)
  const sy = (v: number) => {
    const f = Math.min(1, Math.max(0, (v - y0) / (y1 - y0 || 1)))
    return PAD.t + (invert ? f : 1 - f) * (H - PAD.t - PAD.b)
  }
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join('')
  const pick = (clientX: number, rect: DOMRect) => {
    const x = ((clientX - rect.left) / rect.width) * W
    const tt = ((x - PAD.l) / (W - PAD.l - PAD.r)) * xMax
    let best = 0
    pts.forEach((p, i) => { if (Math.abs(p[0] - tt) < Math.abs(pts[best][0] - tt)) best = i })
    setSel(best)
  }
  const s = sel != null ? pts[sel] : null
  const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`
  return (
    <figure className="chart">
      <Readout>{s ? `${mmss(s[0])} min · ${yFmt(s[1])}` : label}</Readout>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}
        onPointerMove={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
        onPointerDown={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}>
        {bands.map((b) => {
          const y1b = sy(Math.max(b.from, y0)), y2b = sy(Math.min(b.to, y1))
          if (b.to < y0 || b.from > y1) return null
          return <g key={b.label}>
            <rect x={PAD.l} width={W - PAD.l - PAD.r} y={Math.min(y1b, y2b)} height={Math.abs(y1b - y2b)} fill={b.color} opacity={0.16} />
            <text className="axis" x={W - PAD.r - 2} y={Math.min(y1b, y2b) + 10} textAnchor="end" style={{ fill: b.color, opacity: 0.9, fontWeight: 700 }}>{b.label}</text>
          </g>
        })}
        {ticks.map((v) => (
          <g key={v}>
            <line className="grid" x1={PAD.l} x2={W - PAD.r} y1={sy(v)} y2={sy(v)} />
            <text className="axis" x={PAD.l - 6} y={sy(v) + 4} textAnchor="end">{yFmt(v)}</text>
          </g>
        ))}
        {refLines.map((r) => (
          <g key={r.label}>
            <line className="refline" x1={PAD.l} x2={W - PAD.r} y1={sy(r.value)} y2={sy(r.value)} />
            <text className="axis" x={W - PAD.r} y={sy(r.value) - 4} textAnchor="end">{r.label}</text>
          </g>
        ))}
        <text className="axis" x={PAD.l} y={H - 4}>0</text>
        <text className="axis" x={W - PAD.r} y={H - 4} textAnchor="end">{Math.round(xMax / 60)} min</text>
        <path className="line s1" d={d} />
        {s && <line className="crosshair" x1={sx(s[0])} x2={sx(s[0])} y1={PAD.t} y2={H - PAD.b} />}
        {s && <circle className="dot s1" cx={sx(s[0])} cy={sy(s[1])} r={5} />}
      </svg>
    </figure>
  )
}
