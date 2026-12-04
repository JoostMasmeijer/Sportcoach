import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

// After the build, write the full list of app files into dist/sw.js, so the
// service worker caches the whole app on the very first visit. Without this,
// the app would only work offline after the second visit.
function precacheList(): Plugin {
  return {
    name: 'precache-list',
    apply: 'build',
    closeBundle() {
      const dist = 'dist'
      const files: string[] = []
      const walk = (dir: string) => {
        for (const name of readdirSync(dir)) {
          const full = join(dir, name)
          if (statSync(full).isDirectory()) walk(full)
          else files.push(relative(dist, full).split('\\').join('/'))
        }
      }
      walk(dist)
      const list = files
        .filter((f) => f !== 'sw.js' && !f.endsWith('.map') && !/LICENSE/i.test(f))
        .sort()
      const hash = createHash('sha256')
      for (const f of list) hash.update(f).update(readFileSync(join(dist, f)))
      const swPath = join(dist, 'sw.js')
      const template = readFileSync(swPath, 'utf8')
      hash.update(template)
      const version = hash.digest('hex').slice(0, 10)
      const sw = template
        .replace('__PRECACHE_VERSION__', version)
        .replace('[/*__PRECACHE_FILES__*/]', JSON.stringify(['./', ...list.map((f) => './' + f)]))
      writeFileSync(swPath, sw)
      console.log(`precache-list: ${list.length} files, version ${version}`)
    },
  }
}

// Relative paths: works on <user>.github.io/<repo>/ and on an own domain.
export default defineConfig({
  base: './',
  plugins: [react(), precacheList()],
  define: { __APP_VERSION__: JSON.stringify(process.env.GITHUB_SHA?.slice(0, 7) || 'dev') },
  build: { sourcemap: false, chunkSizeWarningLimit: 1500 },
  test: { include: ['tests/**/*.test.ts'] },
} as never)
