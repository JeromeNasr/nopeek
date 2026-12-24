const mq = (q) => typeof matchMedia === 'function' && matchMedia(q).matches

/** A phone or tablet with nothing but a touch screen (no mouse, so most likely no real keyboard either). */
export const isTouchOnly = () => mq('(pointer: coarse)') && !mq('(any-pointer: fine)')

/** Share sheet on touch devices, clipboard elsewhere. Resolves to 'shared' | 'copied' | 'cancelled' | 'failed'. */
export async function shareLink({ url, text }) {
  if (isTouchOnly() && navigator.share) {
    try {
      await navigator.share({ url, text })
      return 'shared'
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled'
    }
  }
  try {
    await navigator.clipboard.writeText(text ? `${text} ${url}` : url)
    return 'copied'
  } catch {
    return 'failed'
  }
}
