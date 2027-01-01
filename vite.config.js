import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { env } from 'node:process'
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

// Vercel tells the build its own address and repository, so link previews and the "source" link work without
// any setup. VITE_SITE_URL and VITE_SOURCE_URL override them (and are how other hosts provide them).
const siteUrl = (env.VITE_SITE_URL || (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : '')).replace(/\/+$/, '')
if (!env.VITE_SOURCE_URL && env.VERCEL_GIT_PROVIDER === 'github' && env.VERCEL_GIT_REPO_OWNER && env.VERCEL_GIT_REPO_SLUG) {
  env.VITE_SOURCE_URL = `https://github.com/${env.VERCEL_GIT_REPO_OWNER}/${env.VERCEL_GIT_REPO_SLUG}`
}

/** Preview card for shared links. Sites that show previews need absolute addresses. */
function linkPreview() {
  const meta = (key, content, attr = 'property') => ({ tag: 'meta', attrs: { [attr]: key, content }, injectTo: 'head' })
  return {
    name: 'touchtype-link-preview',
    transformIndexHtml: () => (!/^https:\/\/[\w.-]+$/.test(siteUrl) ? [] : [
      meta('og:url', `${siteUrl}/`),
      meta('og:image', `${siteUrl}/og.png`),
      meta('og:image:width', '1200'),
      meta('og:image:height', '630'),
      meta('og:image:alt', 'TouchType: learn to type without looking down'),
      meta('twitter:card', 'summary_large_image', 'name'),
    ]),
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), linkPreview(), serviceWorkerManifest()],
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
    testTimeout: 30_000, // the eye-tracking simulations take seconds, longer on a busy computer
  },
})
