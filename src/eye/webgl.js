/** True when this canvas can give a WebGL context (old or blocked graphics drivers can't). */
export function canUseWebGL(canvas) {
  try {
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl')
    if (!gl) return false
    gl.getExtension('WEBGL_lose_context')?.loseContext() // free it: browsers allow only a few at a time
    return true
  } catch {
    return false
  }
}
