import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Relative asset paths: works on a custom domain and on <user>.github.io/<repo>/.
// The router base is derived at runtime (src/lib/base.ts).
export default defineConfig({
  base: './',
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(process.env.GITHUB_SHA?.slice(0, 7) || 'dev') },
  build: { sourcemap: false },
  test: { include: ['tests/**/*.test.ts', 'src/**/*.test.ts', 'supabase/functions/_shared/**/*.test.ts'] },
} as any)
