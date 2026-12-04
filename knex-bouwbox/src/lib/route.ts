import { useEffect, useState } from 'react'

// Hash routes (#/boekje/abc) work on GitHub Pages without server set-up.
export type Route =
  | { name: 'home' }
  | { name: 'catalog' }
  | { name: 'book'; id: string; page?: number }
  | { name: 'storage' }

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent)
  if (parts[0] === 'boekje' && parts[1]) {
    const page = Number(parts[2])
    return { name: 'book', id: parts[1], page: Number.isInteger(page) && page > 0 ? page : undefined }
  }
  if (parts[0] === 'zoeken') return { name: 'catalog' }
  if (parts[0] === 'opslag') return { name: 'storage' }
  return { name: 'home' }
}

export function href(r: Route): string {
  switch (r.name) {
    case 'home': return '#/'
    case 'catalog': return '#/zoeken'
    case 'storage': return '#/opslag'
    case 'book': return `#/boekje/${encodeURIComponent(r.id)}${r.page ? '/' + r.page : ''}`
  }
}

export function go(r: Route, replace = false) {
  if (replace) history.replaceState(null, '', href(r))
  else location.hash = href(r)
  if (replace) window.dispatchEvent(new HashChangeEvent('hashchange'))
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(location.hash))
  useEffect(() => {
    const on = () => setRoute(parseRoute(location.hash))
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return route
}
