// MediaPipe reports usage counts and timings to Google every minute, with no option to turn it off.
// TouchType promises that nothing leaves the device, so those requests are refused here. (The site's
// Content-Security-Policy blocks them too; this also covers development and hosts without the headers.)
const isTelemetry = (url) => {
  try {
    return /(^|\.)googleapis\.com$/.test(new URL(url?.url ?? url, self.location.href).hostname)
  } catch {
    return false
  }
}

/** @param {typeof globalThis} scope  window or a worker's global scope */
export function blockTelemetry(scope) {
  if (scope.__touchtypeNoTelemetry) return
  scope.__touchtypeNoTelemetry = true
  const { fetch, XMLHttpRequest: XHR } = scope
  scope.fetch = (input, init) => (isTelemetry(input) ? Promise.reject(new TypeError('Telemetry is blocked')) : fetch.call(scope, input, init))
  if (!XHR) return
  const open = XHR.prototype.open
  XHR.prototype.open = function (method, url, ...rest) {
    if (isTelemetry(url)) throw new TypeError('Telemetry is blocked')
    return open.call(this, method, url, ...rest)
  }
}
