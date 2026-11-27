import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// VITE_BASE is "/" when served from a custom domain (coach.<domain>),
// or "/<repo>/" when served from <user>.github.io/<repo>.
export default defineConfig({
  base: process.env.VITE_BASE || '/',
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(process.env.GITHUB_SHA?.slice(0, 7) || 'dev') },
  build: { sourcemap: false },
  test: { include: ['tests/**/*.test.ts', 'src/**/*.test.ts', 'supabase/functions/_shared/**/*.test.ts'] },
} as any)
