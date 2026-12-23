const STEPS = [1, 1.2, 1.6, 2, 2.4, 3, 4, 5, 6, 8, 10]

/** Round a maximum up to a tidy axis value that still halves to a whole number. */
export function niceMax(v) {
  if (!(v > 0)) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  return STEPS.find((s) => v / p <= s + 1e-9) * p
}
