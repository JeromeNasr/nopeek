import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const vendor = (p) => fileURLToPath(new URL(`./src/vendor/monkeytype/${p}`, import.meta.url))

/** Tells the service worker which files belong to this build, so it can drop the ones that don't. */
function serviceWorkerManifest() {
  let outDir = 'dist'
  return {
    name: 'touchtype-sw-manifest',
    apply: 'build',
    configResolved(c) { outDir = join(c.root, c.build.outDir) },
    closeBundle() {
      const sw = join(outDir, 'sw.js')
      if (!existsSync(sw)) return
      const files = readdirSync(join(outDir, 'assets')).sort().map((f) => `/assets/${f}`)
      const hash = createHash('sha256')
      for (const f of ['models/face_landmarker.task', 'mediapipe/wasm/vision_wasm_module_internal.wasm']) if (existsSync(join(outDir, f))) hash.update(readFileSync(join(outDir, f)))
      writeFileSync(sw, readFileSync(sw, 'utf8')
        .replace('[/* __BUILD_FILES__ */]', JSON.stringify(files))
        .replace('__MODEL_VERSION__', hash.digest('hex').slice(0, 10)))
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorkerManifest()],
  resolve: {
    alias: {
      // lets the unmodified, vendored Monkeytype files resolve their package imports
      '@monkeytype/util/numbers': vendor('packages/util/src/numbers.ts'),
      '@monkeytype/schemas/configs': vendor('stubs/schemas.ts'),
      '@monkeytype/schemas/util': vendor('stubs/schemas.ts'),
      '@monkeytype/schemas/languages': vendor('stubs/schemas.ts'),
      // only used for Korean text, which TouchType does not offer
      'hangul-js': vendor('stubs/hangul.ts'),
    },
  },
  worker: { format: 'es' },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
  },
})
