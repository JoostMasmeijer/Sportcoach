// Copies the pdf.js helper files (fonts, wasm image decoders, colour profile)
// into public/pdfjs so they are served from our own origin and work offline.
import { cpSync, mkdirSync, rmSync } from 'node:fs'
const src = 'node_modules/pdfjs-dist'
const dst = 'public/pdfjs'
rmSync(dst, { recursive: true, force: true })
mkdirSync(dst, { recursive: true })
for (const dir of ['standard_fonts', 'wasm', 'iccs']) {
  cpSync(`${src}/${dir}`, `${dst}/${dir}`, {
    recursive: true,
    // QuickJS is only for PDF form scripting, which we disable.
    filter: (p) => !/quickjs/i.test(p),
  })
}
console.log('copy-pdfjs: done')
