// Runs before the first paint, so the page never flashes in the wrong colours while the app is still loading.
// The app applies all preferences again when it starts (src/lib/prefs.js).
(function () {
  var prefs = {}
  try { prefs = JSON.parse(localStorage.getItem('touchtype.prefs.v2')) || {} } catch { /* no storage: defaults */ }
  var old = { ink: 'dusk', midnight: 'dusk' }
  var theme = old[prefs.theme] || prefs.theme
  if (theme !== 'paper' && theme !== 'dusk' && theme !== 'moss') theme = matchMedia('(prefers-color-scheme: light)').matches ? 'paper' : 'dusk'
  document.documentElement.dataset.theme = theme
})()
