// Draws a shareable result image on a canvas (no libraries). Only measured numbers are printed.

const W = 1200
const H = 630

function css(name, fallback) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return v || fallback
}

/**
 * @param {{wpm:number, accuracy:number|null, consistency:number|null, durationMs:number, tracking?:object|null}} r
 * @returns {Promise<Blob>} PNG
 */
export async function makeShareCard(r) {
  try {
    await Promise.all([
      document.fonts.load('600 150px "Newsreader Variable"'),
      document.fonts.load('400 28px "Geist Variable"'),
    ])
  } catch {
    /* fall back to the system fonts */
  }
  const serif = '"Newsreader Variable", Georgia, serif'
  const sans = '"Geist Variable", system-ui, sans-serif'
  const bg = css('--n-950', '#0f1119')
  const panel = css('--n-900', '#161927')
  const line = css('--n-800', '#1f2335')
  const dim = css('--n-500', '#737a9c')
  const text = css('--n-100', '#e8eaf6')
  const accent = css('--accent', '#8fa0ff')

  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')
  g.fillStyle = bg
  g.fillRect(0, 0, W, H)
  g.fillStyle = panel
  g.beginPath()
  g.roundRect(40, 40, W - 80, H - 80, 28)
  g.fill()

  // logo
  g.textBaseline = 'alphabetic'
  g.font = `600 44px ${serif}`
  g.fillStyle = text
  g.fillText('touchtype', 90, 120)
  const lw = g.measureText('touchtype').width
  g.fillStyle = accent
  g.fillText('.', 90 + lw, 120)

  // big numbers
  g.fillStyle = dim
  g.font = `400 26px ${sans}`
  g.fillText('words per minute', 90, 230)
  g.fillText('accuracy', 520, 230)
  g.fillStyle = accent
  g.font = `600 190px ${serif}`
  g.fillText(String(Math.round(r.wpm)), 84, 390)
  g.fillText(r.accuracy == null ? '–' : `${Math.round(r.accuracy)}%`, 514, 390)

  // small stats
  const stats = []
  if (r.consistency != null) stats.push(['consistency', `${Math.round(r.consistency)}%`])
  stats.push(['time', `${Math.round(r.durationMs / 1000)} s`])
  const t = r.tracking
  if (t?.status === 'measured' && t.discipline != null) {
    stats.push(['eyes on screen', `${Math.round(t.discipline)}%`])
    if (t.longestEyesUpMs != null) stats.push(['longest eyes-up', `${Math.round(t.longestEyesUpMs / 1000)} s`])
  }
  let x = 90
  for (const [label, value] of stats) {
    g.fillStyle = dim
    g.font = `400 22px ${sans}`
    g.fillText(label, x, 470)
    g.fillStyle = text
    g.font = `500 40px ${sans}`
    g.fillText(value, x, 518)
    x += Math.max(g.measureText(label).width, g.measureText(value).width) + 70
  }

  // footer
  g.strokeStyle = line
  g.lineWidth = 2
  g.beginPath()
  g.moveTo(90, 548)
  g.lineTo(W - 90, 548)
  g.stroke()
  g.fillStyle = dim
  g.font = `400 20px ${sans}`
  g.fillText(`${new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })} · stats by Monkeytype's open-source engine`, 90, 582)
  g.textAlign = 'right'
  g.fillText(location.host, W - 90, 582)

  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create the image'))), 'image/png'))
}

export async function downloadShareCard(r) {
  const blob = await makeShareCard(r)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `touchtype-${Math.round(r.wpm)}wpm.png`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
