import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { blockTelemetry } from '../src/eye/telemetry.js'

vi.stubGlobal('self', { location: { href: 'https://touchtype.example/' } })

describe('face library telemetry', () => {
  const setup = () => {
    const sent = []
    class XMLHttpRequest { open(method, url) { sent.push(String(url)) } }
    const scope = { fetch: async (u) => { sent.push(String(u)); return 'ok' }, XMLHttpRequest }
    blockTelemetry(scope)
    return { scope, sent }
  }
  it('never reaches the network, while the app\'s own files still load', async () => {
    const { scope, sent } = setup()
    await expect(scope.fetch('https://odml.pa.googleapis.com/v1/log', { method: 'POST' })).rejects.toThrow('blocked')
    expect(() => new scope.XMLHttpRequest().open('POST', 'https://odml.pa.googleapis.com/v1/log')).toThrow('blocked')
    expect(sent).toEqual([])
    await scope.fetch('/models/face_landmarker.task')
    new scope.XMLHttpRequest().open('GET', '/mediapipe/wasm/x.wasm')
    expect(sent).toHaveLength(2)
  })
  it('covers every address the installed library version can send to', async () => {
    const code = readFileSync(new URL('../node_modules/@mediapipe/tasks-vision/vision_bundle.mjs', import.meta.url), 'utf8')
    const urls = [...new Set([...code.matchAll(/url:\s*["'`](https?:\/\/[^"'`]+)/g)].map((m) => m[1]))]
    expect(urls.length).toBeGreaterThan(0)
    const { scope } = setup()
    for (const u of urls) await expect(scope.fetch(u), u).rejects.toThrow('blocked')
  })
})
