// The app is built with relative asset paths, so it works both on a custom
// domain ("/") and on <user>.github.io/<repo>/. Derive the base path at runtime
// from where the bundle was loaded.
function computeBase(): string {
  try {
    const p = new URL(import.meta.url).pathname
    const i = p.lastIndexOf('/assets/')
    if (i >= 0) return p.slice(0, i + 1)
  } catch { /* dev server */ }
  return '/'
}
export const BASE = computeBase()
export const appUrl = (path = '') => window.location.origin + BASE + path.replace(/^\//, '')
