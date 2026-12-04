import { lazy, Suspense } from 'react'
import { useRoute } from './lib/route'
import { Home } from './pages/Home'
import { Catalog } from './pages/Catalog'
import { Storage } from './pages/Storage'
import { Logo } from './components/Logo'

// The reader brings pdf.js (large); load it only when a booklet is opened.
const Reader = lazy(() => import('./pages/Reader').then((m) => ({ default: m.Reader })))

export function App() {
  const route = useRoute()
  if (route.name === 'book') {
    return <Suspense fallback={<div className="reader-msg"><p>Boekje openen…</p></div>}><Reader key={route.id} id={route.id} startPage={route.page} /></Suspense>
  }
  return (
    <div className="shell">
      <header className="top">
        <div className="in">
          <a className="brand" href="#/"><Logo /><span>Bouwbox</span></a>
          <nav className="tabs">
            <a className="tab" aria-current={route.name === 'home' ? 'page' : undefined} href="#/">Mijn boekjes</a>
            <a className="tab" aria-current={route.name === 'catalog' ? 'page' : undefined} href="#/zoeken">Zoeken</a>
            <a className="tab icon" aria-current={route.name === 'storage' ? 'page' : undefined} href="#/opslag" aria-label="Opslag en instellingen">⚙︎</a>
          </nav>
        </div>
      </header>
      <main>
        {route.name === 'home' && <Home />}
        {route.name === 'catalog' && <Catalog />}
        {route.name === 'storage' && <Storage />}
      </main>
    </div>
  )
}
