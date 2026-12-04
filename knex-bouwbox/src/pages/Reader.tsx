import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useRef, useState } from 'react'
import { attachFile, getPdfBlob } from '../lib/books'
import { enrich } from '../lib/enrich'
import { modelAt, type Model } from '../lib/contents'
import { db, type Book } from '../lib/db'
import { BookletDownloadError, downloadMessage } from '../lib/download'
import { openPdf, type PDFDocumentProxy } from '../lib/pdf'
import { go } from '../lib/route'
import { clampView, fitScale, halfView, renderRatio, splitZoom, zoomAround, type Size, type View } from '../lib/view'
import { useWakeLock } from '../lib/wakelock'

type Phase =
  | { kind: 'loading' }
  | { kind: 'downloading'; progress: number }
  | { kind: 'error'; message: string }
  | { kind: 'ready' }

export function Reader({ id, startPage }: { id: string; startPage?: number }) {
  const book = useLiveQuery(() => db.books.get(id).then((b) => b ?? null), [id])
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' })
  const [doc, setDoc] = useState<PDFDocumentProxy>()
  const [attempt, setAttempt] = useState(0)
  const fileRef = useRef<HTMLInputElement>(null)
  const hasBook = !!book

  // Load the PDF: from this device, or fetch it once from the source.
  // Runs once per booklet (and per retry); reads the booklet fresh from the database.
  useEffect(() => {
    if (!hasBook) return
    const ctrl = new AbortController()
    ;(async () => {
      try {
        const fresh = await db.books.get(id)
        if (!fresh || ctrl.signal.aborted) return
        setPhase(fresh.fileId ? { kind: 'loading' } : { kind: 'downloading', progress: 0 })
        const blob = await getPdfBlob(fresh, (p) => setPhase({ kind: 'downloading', progress: p }), ctrl.signal)
        if (ctrl.signal.aborted) return
        setPhase({ kind: 'loading' })
        const opened = await openPdf(blob)
        if (ctrl.signal.aborted) { opened.loadingTask.destroy(); return }
        setDoc(opened)
        setPhase({ kind: 'ready' })
        enrich((await db.books.get(id)) ?? fresh, opened)
      } catch (e) {
        if ((e as Error).name === 'AbortError' || ctrl.signal.aborted) return
        const message = e instanceof BookletDownloadError
          ? downloadMessage[e.kind]
          : (e as Error).message === 'no-source'
            ? 'Dit boekje is niet op dit apparaat bewaard.'
            : 'Dit boekje kan niet geopend worden. Is het wel een PDF?'
        setPhase({ kind: 'error', message })
      }
    })()
    return () => ctrl.abort()
  }, [id, hasBook, attempt])

  useEffect(() => () => { doc?.loadingTask.destroy() }, [doc])

  if (book === null) {
    return (
      <div className="reader-msg">
        <h1>Dit boekje bestaat niet (meer)</h1>
        <a className="btn pri big" href="#/">Naar mijn boekjes</a>
      </div>
    )
  }
  if (!book) return null

  if (phase.kind !== 'ready' || !doc) {
    return (
      <div className="reader-msg">
        <button className="back" onClick={() => go({ name: 'home' })} aria-label="Terug">←</button>
        <h1>{book.title}</h1>
        {phase.kind === 'downloading' && (
          <>
            <p>Boekje ophalen… daarna werkt het ook zonder internet.</p>
            <div className="progress"><div style={{ width: `${Math.round(phase.progress * 100)}%` }} /></div>
          </>
        )}
        {phase.kind === 'loading' && <p>Boekje openen…</p>}
        {phase.kind === 'error' && (
          <>
            <p className="warn">{phase.message}</p>
            <div className="actions col">
              <button className="btn pri big" onClick={() => setAttempt((a) => a + 1)}>Opnieuw proberen</button>
              <button className="btn big" onClick={() => fileRef.current?.click()}>Kies de PDF zelf</button>
              {book.sourceUrl && <a className="btn" href={book.sourceUrl} target="_blank" rel="noreferrer">Open op de website ↗</a>}
            </div>
            <p className="mute small">Tip: open het boekje op de website, deel het naar Bestanden, en kies het hier met "Kies de PDF zelf".</p>
            <input ref={fileRef} type="file" accept="application/pdf,.pdf" hidden
              onChange={async (e) => { const f = e.target.files?.[0]; if (f) { await attachFile(book, f); setAttempt((a) => a + 1) } }} />
          </>
        )}
      </div>
    )
  }

  return <PageViewer book={book} doc={doc} startPage={startPage} />
}

function PageViewer({ book, doc, startPage }: { book: Book; doc: PDFDocumentProxy; startPage?: number }) {
  const n = doc.numPages
  // Position: page, and on an upright phone also which half of the page.
  const [pos, setPos] = useState<{ page: number; half: 0 | 1 }>(() => ({ page: Math.min(n, Math.max(1, startPage ?? book.lastPage ?? 1)), half: 0 }))
  const page = pos.page
  const posRef = useRef(pos)
  posRef.current = pos
  const setPage = useCallback((p: number) => setPos({ page: Math.min(n, Math.max(1, p)), half: 0 }), [n])
  const [split, setSplit] = useState(false)
  const baseZoom = useRef(1)
  const [zoomed, setZoomed] = useState(false)
  const [showModels, setShowModels] = useState(false)
  const awake = useWakeLock()

  const stageRef = useRef<HTMLDivElement>(null)
  const holderRef = useRef<HTMLDivElement>(null)
  const stage = useRef<Size>({ w: 0, h: 0 })
  const pageSize = useRef<Size>({ w: 1, h: 1 })
  const live = useRef<View>({ zoom: 1, x: 0, y: 0 })
  const rendered = useRef<{ page: number; zoom: number }>({ page: 0, zoom: 1 })
  const token = useRef(0)
  const cache = useRef(new Map<string, HTMLCanvasElement>())
  const [stageKey, setStageKey] = useState('')

  const models = book.models ?? []
  const model = modelAt(models, page)

  // --- drawing ---------------------------------------------------------------
  const applyTransform = useCallback(() => {
    const h = holderRef.current
    if (!h) return
    const v = live.current
    const k = v.zoom / rendered.current.zoom
    h.style.transform = `translate3d(${v.x}px, ${v.y}px, 0) scale(${k})`
  }, [])

  const renderCanvas = useCallback(async (p: number, zoom: number): Promise<HTMLCanvasElement> => {
    const pg = await doc.getPage(p)
    const base = pg.getViewport({ scale: 1 })
    const s = fitScale({ w: base.width, h: base.height }, stage.current) * zoom
    const cssW = base.width * s
    const cssH = base.height * s
    const ratio = renderRatio(cssW, cssH, window.devicePixelRatio || 1)
    const viewport = pg.getViewport({ scale: s * ratio })
    const canvas = document.createElement('canvas')
    canvas.width = Math.floor(viewport.width)
    canvas.height = Math.floor(viewport.height)
    canvas.style.width = `${cssW}px`
    canvas.style.height = `${cssH}px`
    await pg.render({ canvas, viewport }).promise
    return canvas
  }, [doc])

  const show = useCallback((canvas: HTMLCanvasElement, p: number, zoom: number) => {
    const h = holderRef.current
    if (!h) return
    h.replaceChildren(canvas)
    rendered.current = { page: p, zoom }
    applyTransform()
  }, [applyTransform])

  const cacheKey = (p: number, z: number) => `${p}@${stage.current.w}x${stage.current.h}@${z.toFixed(3)}`

  /** Zoom at which page p is shown when you arrive on it. */
  const startZoom = useCallback(async (p: number) => {
    const base = (await doc.getPage(p)).getViewport({ scale: 1 })
    return splitZoom({ w: base.width, h: base.height }, stage.current) ?? 1
  }, [doc])

  const prefetch = useCallback(async (p: number) => {
    if (p < 1 || p > n) return
    try {
      const z = await startZoom(p)
      if (cache.current.has(cacheKey(p, z))) return
      const c = await renderCanvas(p, z)
      cache.current.set(cacheKey(p, z), c)
      // Keep memory low on phones: only the pages around the current one.
      for (const k of cache.current.keys()) {
        const kp = Number(k.split('@')[0])
        if (Math.abs(kp - page) > 1 || !k.includes(`@${stage.current.w}x${stage.current.h}@`)) cache.current.delete(k)
      }
    } catch { /* a later render will retry */ }
  }, [n, page, renderCanvas, startZoom])

  /** Render the current page sharp at the current zoom. */
  const sharpen = useCallback(async () => {
    const my = ++token.current
    const z = live.current.zoom
    const c = await renderCanvas(page, z)
    if (my !== token.current) return
    show(c, page, z)
  }, [page, renderCanvas, show])

  // Stage size.
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect()
      const w = Math.round(r.width)
      const h = Math.round(r.height)
      if (w && h && (w !== stage.current.w || h !== stage.current.h)) {
        stage.current = { w, h }
        setStageKey(`${w}x${h}`)
      }
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // New page (or new stage size): reset zoom, show it, remember the page.
  useEffect(() => {
    if (!stageKey) return
    let cancelled = false
    const my = ++token.current
    ;(async () => {
      const pg = await doc.getPage(page)
      const base = pg.getViewport({ scale: 1 })
      if (cancelled) return
      pageSize.current = { w: base.width, h: base.height }
      const z = splitZoom(pageSize.current, stage.current) ?? 1
      baseZoom.current = z
      setSplit(z > 1)
      live.current = halfView(pageSize.current, stage.current, z, posRef.current.half)
      setZoomed(false)
      const hit = cache.current.get(cacheKey(page, z))
      const c = hit ?? (await renderCanvas(page, z))
      if (cancelled || my !== token.current) return
      cache.current.delete(cacheKey(page, z))
      show(c, page, z)
      prefetch(page + 1).then(() => prefetch(page - 1))
    })()
    db.books.update(book.id, { lastPage: page, openedAt: Date.now() })
    history.replaceState(null, '', `#/boekje/${encodeURIComponent(book.id)}/${page}`)
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, stageKey, doc])

  /** One step forward or back: the other half of the page first, then the next page. */
  const flip = useCallback((d: 1 | -1) => {
    setPos(({ page: p, half }) => {
      if (baseZoom.current > 1) {
        if (d > 0) return half === 0 ? { page: p, half: 1 } : p < n ? { page: p + 1, half: 0 } : { page: p, half }
        return half === 1 ? { page: p, half: 0 } : p > 1 ? { page: p - 1, half: 1 } : { page: p, half }
      }
      return { page: Math.min(n, Math.max(1, p + d)), half: 0 }
    })
  }, [n])

  // --- gestures ---------------------------------------------------------------
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<{
    mode: 'none' | 'one' | 'pinch'
    start: { x: number; y: number; t: number }
    view: View
    dist0: number
    mid0: { x: number; y: number }
    moved: boolean
    pinched: boolean
  }>({ mode: 'none', start: { x: 0, y: 0, t: 0 }, view: live.current, dist0: 1, mid0: { x: 0, y: 0 }, moved: false, pinched: false })
  const lastTap = useRef({ t: 0, x: 0, y: 0 })
  const sharpenTimer = useRef<number>(0)

  const local = (e: { clientX: number; clientY: number }) => {
    const r = stageRef.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  const commit = useCallback((v: View, animate = false) => {
    live.current = clampView(v, pageSize.current, stage.current)
    const h = holderRef.current
    if (h && animate) {
      h.style.transition = 'transform .18s ease-out'
      window.setTimeout(() => { if (h) h.style.transition = '' }, 200)
    }
    applyTransform()
    setZoomed(live.current.zoom > baseZoom.current + 0.02)
    window.clearTimeout(sharpenTimer.current)
    if (Math.abs(live.current.zoom - rendered.current.zoom) > 0.01) {
      sharpenTimer.current = window.setTimeout(sharpen, 120)
    }
  }, [applyTransform, sharpen])

  const startOne = (p: { x: number; y: number }) => {
    gesture.current = { ...gesture.current, mode: 'one', start: { ...p, t: performance.now() }, view: { ...live.current }, moved: false }
  }

  const onPointerDown = (e: React.PointerEvent) => {
    stageRef.current?.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, local(e))
    if (pointers.current.size === 1) {
      gesture.current.pinched = false
      startOne(local(e))
    } else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      gesture.current = {
        ...gesture.current,
        mode: 'pinch',
        view: { ...live.current },
        dist0: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        mid0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        pinched: true,
      }
    }
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return
    const p = local(e)
    pointers.current.set(e.pointerId, p)
    const g = gesture.current
    if (g.mode === 'pinch' && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()]
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      const zoom = Math.min(6, Math.max(0.8, g.view.zoom * (dist / g.dist0)))
      const v = zoomAround(g.view, zoom, g.mid0.x, g.mid0.y)
      live.current = { zoom: v.zoom, x: v.x + mid.x - g.mid0.x, y: v.y + mid.y - g.mid0.y }
      applyTransform()
    } else if (g.mode === 'one') {
      const dx = p.x - g.start.x
      const dy = p.y - g.start.y
      if (Math.hypot(dx, dy) > 8) g.moved = true
      if (!g.moved) return
      if (g.view.zoom > baseZoom.current + 0.02) {
        live.current = clampView({ zoom: g.view.zoom, x: g.view.x + dx, y: g.view.y + dy }, pageSize.current, stage.current)
      } else {
        // Not zoomed: the page follows the finger sideways, as a hint you can swipe.
        live.current = { ...g.view, x: g.view.x + dx * 0.6 }
      }
      applyTransform()
    }
  }

  const onPointerUp = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return
    const p = local(e)
    pointers.current.delete(e.pointerId)
    const g = gesture.current
    if (pointers.current.size === 1) {
      // One finger left after a pinch: continue as a pan from here.
      startOne([...pointers.current.values()][0])
      gesture.current.view = clampView(live.current, pageSize.current, stage.current)
      return
    }
    if (pointers.current.size > 0) return

    if (g.pinched) { commit(live.current, live.current.zoom < 1); g.mode = 'none'; return }
    const dx = p.x - g.start.x
    const dy = p.y - g.start.y
    const dt = performance.now() - g.start.t
    if (!g.moved && dt < 350) {
      const lt = lastTap.current
      if (performance.now() - lt.t < 320 && Math.hypot(p.x - lt.x, p.y - lt.y) < 40) {
        lastTap.current = { t: 0, x: 0, y: 0 }
        const bz = baseZoom.current
        commit(live.current.zoom > bz + 0.02
          ? halfView(pageSize.current, stage.current, bz, posRef.current.half)
          : zoomAround(live.current, bz * 2.2, p.x, p.y), true)
      } else {
        lastTap.current = { t: performance.now(), x: p.x, y: p.y }
      }
    } else if (g.view.zoom <= baseZoom.current + 0.02 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      const d = dx < 0 ? 1 : -1
      const { page: pg, half } = posRef.current
      const atEnd = baseZoom.current > 1 ? (d > 0 ? pg >= n && half === 1 : pg <= 1 && half === 0) : (d > 0 ? pg >= n : pg <= 1)
      if (atEnd) commit(g.view, true)
      else flip(d)
    } else {
      commit(live.current, g.view.zoom <= baseZoom.current + 0.02)
    }
    g.mode = 'none'
  }

  // Other half of the same page: slide over.
  useEffect(() => {
    if (rendered.current.page !== pos.page || baseZoom.current <= 1) return
    commit(halfView(pageSize.current, stage.current, baseZoom.current, pos.half), true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos.half])

  // Trackpad / mouse wheel on a laptop.
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const p = local(e)
      if (e.ctrlKey) {
        commit(zoomAround(live.current, live.current.zoom * Math.exp(-e.deltaY * 0.01), p.x, p.y))
      } else if (live.current.zoom > baseZoom.current + 0.02) {
        commit({ ...live.current, x: live.current.x - e.deltaX, y: live.current.y - e.deltaY })
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [commit])

  // Keyboard on a laptop.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); flip(1) }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); flip(-1) }
      else if (e.key === 'Escape') { if (showModels) setShowModels(false); else go({ name: 'home' }) }
      else if (e.key === '+' || e.key === '=') commit(zoomAround(live.current, live.current.zoom * 1.5, stage.current.w / 2, stage.current.h / 2), true)
      else if (e.key === '-' || e.key === '0') commit(halfView(pageSize.current, stage.current, baseZoom.current, posRef.current.half), true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [flip, commit, showModels])

  const jump = (m: Model) => { setShowModels(false); setPage(m.page) }

  return (
    <div className="reader">
      <header className="rbar">
        <button className="back" onClick={() => go({ name: 'home' })} aria-label="Terug naar mijn boekjes">←</button>
        <div className="rtitle">
          <strong>{model && !model.ideasOnly ? model.name : book.title}</strong>
          <small>{model && !model.ideasOnly ? book.title : book.code ? `Set ${book.code}` : ''}</small>
        </div>
        {models.length > 0 && (
          <button className="btn sm" onClick={() => setShowModels(true)}>Modellen</button>
        )}
      </header>

      <div
        ref={stageRef}
        className="stage"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div ref={holderRef} className="holder" />
        {model?.ideasOnly && !zoomed && (
          <div className="hint">Deze modellen staan alleen als foto in het boekje, zonder stappen.</div>
        )}
      </div>

      <footer className="rfoot">
        <button className="btn flip" onClick={() => flip(-1)} disabled={page <= 1 && (!split || pos.half === 0)} aria-label="Terug">◀</button>
        <div className="pageinfo">
          <input type="range" min={1} max={n} value={page} aria-label="Bladzijde"
            onChange={(e) => setPage(Number(e.target.value))} />
          <span>blz. {page} / {n}{split ? (pos.half === 0 ? ' · links' : ' · rechts') : ''}{awake ? ' · ☀︎' : ''}</span>
        </div>
        <button className="btn flip pri" onClick={() => flip(1)} disabled={page >= n && (!split || pos.half === 1)} aria-label="Verder">▶</button>
      </footer>

      {showModels && (
        <div className="sheet" onClick={(e) => { if (e.target === e.currentTarget) setShowModels(false) }}>
          <div className="panel" role="dialog" aria-modal="true" aria-label="Modellen in dit boekje">
            <div className="phead">
              <h2>Modellen</h2>
              <button className="x" onClick={() => setShowModels(false)} aria-label="Sluiten">×</button>
            </div>
            <ul className="models">
              {models.map((m) => (
                <li key={m.page}>
                  <button className={'model' + (model === m ? ' here' : '')} onClick={() => jump(m)}>
                    <span>{m.name}</span>
                    <small>{m.ideasOnly ? 'alleen foto’s' : m.endPage > m.page ? `blz. ${m.page}–${m.endPage}` : `blz. ${m.page}`}</small>
                  </button>
                </li>
              ))}
            </ul>
            <p className="mute small">Gevonden in de inhoudsopgave van het boekje.</p>
          </div>
        </div>
      )}
    </div>
  )
}
