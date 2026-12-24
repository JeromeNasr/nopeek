// Browser camera + MediaPipe Face Landmarker wrapper.
//
// Privacy: frames are processed entirely in this tab. The model and WASM runtime
// are served from this app's own origin. Nothing is uploaded; no frame, image
// or landmark is ever stored or transmitted. Only derived summary numbers
// (time on screen, peek counts) leave the tracker, and calibration numbers stay
// on the device.

import { extractFeatures, meanLuma } from './landmarks.js'
import { blockTelemetry } from './telemetry.js'
import { canUseWebGL } from './webgl.js'

const BASE = import.meta.env?.BASE_URL ?? '/'
const WASM_PATH = `${BASE}mediapipe/wasm`
const MODEL_PATH = `${BASE}models/face_landmarker.task`

export const CAMERA_ERRORS = {
  'permission-denied': 'Camera access was blocked. Allow the camera for this site in your browser settings, then try again.',
  'no-camera': 'No camera was found on this device.',
  'camera-busy': 'The camera is in use by another application. Close it and try again.',
  'camera-lost': 'The camera stopped providing video (unplugged or taken by another app).',
  'model-failed': 'The face-tracking model could not be loaded.',
  'no-webgl': 'Eye tracking needs WebGL, which is switched off or not supported here. Turn on hardware (graphics) acceleration in your browser settings, restart the browser and try again.',
  cancelled: 'Stopped before the camera was ready.',
  unsupported: 'This browser does not support camera access.',
}

function classifyCameraError(err) {
  const n = err?.name
  if (n === 'NotAllowedError' || n === 'SecurityError') return 'permission-denied'
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'no-camera'
  if (n === 'NotReadableError' || n === 'AbortError') return 'camera-busy'
  return 'unsupported'
}

export class FaceTracker {
  constructor({ targetFps = 24 } = {}) {
    this.targetFps = targetFps
    this.minGapMs = 1000 / targetFps
    this.video = null
    this.stream = null
    this.landmarker = null
    this.running = false
    this.stopped = false // set by stop(); a tracker is used once, so it also cancels a start in progress
    this.listeners = new Set()
    this.errorListeners = new Set()
    this.stats = { fps: 0, inferenceMs: 0, frames: 0, delegate: null, thread: 'main' }
    this._raf = null
    this._lastRun = 0
    this._lastVideoTime = -1
    this._brightness = null
    this._lastBrightness = 0
    this._canvas = null
    this._fpsWindow = []
    this._onVisibility = () => {
      if (document.hidden) this._pause()
      else if (this.stream) this._resume()
    }
  }

  onFrame(cb) {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  onError(cb) {
    this.errorListeners.add(cb)
    return () => this.errorListeners.delete(cb)
  }

  _fail(code, detail) {
    for (const cb of this.errorListeners) cb({ code, message: CAMERA_ERRORS[code] ?? String(detail), detail })
  }

  /** Call after every await in start(): if stop() ran meanwhile, release what was just opened and give up. */
  _checkCancelled() {
    if (!this.stopped) return
    this.stop()
    throw { code: 'cancelled', message: CAMERA_ERRORS.cancelled }
  }

  /** Opens the camera and loads the model. Rejects with {code, message}. */
  async start(videoEl = null) {
    if (this.running) return
    if (!navigator.mediaDevices?.getUserMedia) throw { code: 'unsupported', message: CAMERA_ERRORS.unsupported }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 }, facingMode: 'user' },
        audio: false,
      })
    } catch (err) {
      const code = classifyCameraError(err)
      throw { code, message: CAMERA_ERRORS[code], detail: err }
    }
    // the permission prompt can stay open for minutes; the page may be long gone by the time it is answered
    this._checkCancelled()

    const track = this.stream.getVideoTracks()[0]
    track?.addEventListener('ended', () => {
      this._fail('camera-lost')
      this.stop()
    })

    this.video = videoEl ?? document.createElement('video')
    this.video.muted = true
    this.video.playsInline = true
    this.video.srcObject = this.stream
    try {
      await this.video.play()
    } catch (err) {
      this._checkCancelled()
      this.stop()
      throw { code: 'camera-busy', message: CAMERA_ERRORS['camera-busy'], detail: err }
    }
    this._checkCancelled()

    try {
      await this._startWorker()
    } catch {
      this._checkCancelled()
      // Workers unsupported, or no WebGL inside them: run on the main thread instead (slower, still works)
      this._stopWorker()
      if (!canUseWebGL(document.createElement('canvas'))) {
        this.stop()
        throw { code: 'no-webgl', message: CAMERA_ERRORS['no-webgl'] }
      }
      try {
        await this._loadModel()
      } catch (err) {
        this._checkCancelled()
        this.stop()
        throw { code: 'model-failed', message: CAMERA_ERRORS['model-failed'], detail: err }
      }
    }

    this._checkCancelled()
    this.running = true
    document.addEventListener('visibilitychange', this._onVisibility)
    this._schedule()
  }

  _startWorker() {
    return new Promise((resolve, reject) => {
      if (typeof Worker === 'undefined' || typeof createImageBitmap === 'undefined' || typeof OffscreenCanvas === 'undefined') {
        reject(new Error('no worker support'))
        return
      }
      const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
      this.worker = w
      this._busy = false
      this._abortWorker = () => reject(new Error('stopped')) // so a start in progress ends at once, not at the timeout
      const timer = setTimeout(() => reject(new Error('worker init timeout')), 60000)
      w.onerror = (e) => {
        clearTimeout(timer)
        reject(e)
      }
      w.onmessage = (e) => {
        const m = e.data
        if (m.type === 'ready') {
          clearTimeout(timer)
          this.stats.delegate = m.delegate
          this.stats.thread = 'worker'
          resolve()
        } else if (m.type === 'error') {
          clearTimeout(timer)
          if (this.running) {
            this._fail('model-failed', m.message)
            this.stop()
          } else reject(new Error(m.message))
        } else if (m.type === 'result') {
          this._busy = false
          if (m.skipped) return
          const now = performance.now()
          this.stats.inferenceMs = m.ms
          this.stats.delegate = m.delegate
          this.stats.frames++
          this._fpsWindow.push(now)
          while (this._fpsWindow.length && now - this._fpsWindow[0] > 2000) this._fpsWindow.shift()
          this.stats.fps = this._fpsWindow.length / 2
          this.minGapMs = m.ms > 40 ? Math.max(1000 / this.targetFps, m.ms * 1.3) : 1000 / this.targetFps
          this._brightness = m.brightness
          for (const cb of this.listeners) cb({ t: m.t, features: m.features, brightness: m.brightness })
        }
      }
      const origin = self.location.origin
      w.postMessage({ type: 'init', wasmPath: origin + WASM_PATH, model: origin + MODEL_PATH })
    })
  }

  _stopWorker() {
    this.worker?.terminate()
    this.worker = null
    this._abortWorker?.()
    this._abortWorker = null
    this._busy = false
  }

  async _loadModel() {
    // loaded lazily so the ~100 kB JS and ~4 MB model only cost users who enable tracking
    blockTelemetry(window)
    const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision')
    const fileset = await FilesetResolver.forVisionTasks(WASM_PATH)
    const make = (delegate) =>
      FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL_PATH, delegate },
        canvas: document.createElement('canvas'), // by default it may pick an OffscreenCanvas that has no WebGL here
        runningMode: 'VIDEO',
        numFaces: 1,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
        minFaceDetectionConfidence: 0.5,
        minFacePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      })
    this.landmarker = await make('CPU')
    this.stats.delegate = 'CPU'
  }

  _schedule() {
    if (!this.running) return
    const v = this.video
    if (v && typeof v.requestVideoFrameCallback === 'function') {
      this._raf = v.requestVideoFrameCallback(() => this._tick())
      this._rvfc = true
    } else {
      this._raf = requestAnimationFrame(() => this._tick())
      this._rvfc = false
    }
  }

  _cancel() {
    if (this._raf == null) return
    if (this._rvfc && this.video?.cancelVideoFrameCallback) this.video.cancelVideoFrameCallback(this._raf)
    else cancelAnimationFrame(this._raf)
    this._raf = null
  }

  _pause() {
    this._cancel()
  }

  _resume() {
    if (this.running && this._raf == null) this._schedule()
  }

  _sampleBrightness(now) {
    if (now - this._lastBrightness < 1000) return
    this._lastBrightness = now
    try {
      this._canvas ??= Object.assign(document.createElement('canvas'), { width: 32, height: 24 })
      const ctx = this._canvas.getContext('2d', { willReadFrequently: true })
      ctx.drawImage(this.video, 0, 0, 32, 24)
      this._brightness = meanLuma(ctx.getImageData(0, 0, 32, 24).data)
    } catch {
      this._brightness = null
    }
  }

  _detect(v, now) {
    try {
      const res = this.landmarker.detectForVideo(v, now)
      const lm = res.faceLandmarks?.[0]
      const matrix = res.facialTransformationMatrixes?.[0]?.data ?? null
      this._failures = 0
      return lm ? extractFeatures(lm, matrix, v.videoWidth, v.videoHeight, res.faceBlendshapes?.[0]?.categories ?? null) : null
    } catch (err) {
      // a model that throws on every frame must be reported, not shown as "no face"
      this._failures = (this._failures ?? 0) + 1
      if (this._failures === 8) {
        this._fail('model-failed', err?.message)
        this.stop()
      }
      return null
    }
  }

  _tick() {
    this._raf = null
    if (!this.running || document.hidden) return
    const now = performance.now()
    const v = this.video
    if (this.worker) {
      // one frame in flight at a time: if the worker is busy we simply skip this frame
      if (!this._busy && now - this._lastRun >= this.minGapMs && v.readyState >= 2 && v.currentTime !== this._lastVideoTime) {
        this._lastVideoTime = v.currentTime
        this._lastRun = now
        this._busy = true
        createImageBitmap(v)
          .then((bitmap) => this.worker?.postMessage({ type: 'frame', bitmap, t: now }, [bitmap]))
          .catch(() => { this._busy = false })
      }
      this._schedule()
      return
    }
    if (!this.landmarker) {
      this._schedule()
      return
    }
    if (now - this._lastRun >= this.minGapMs && v.readyState >= 2 && v.currentTime !== this._lastVideoTime) {
      this._lastVideoTime = v.currentTime
      this._lastRun = now
      this._sampleBrightness(now)
      const t0 = performance.now()
      const features = this._detect(v, now)
      if (!this.running) return
      const dt = performance.now() - t0
      this.stats.inferenceMs = this.stats.inferenceMs ? this.stats.inferenceMs * 0.9 + dt * 0.1 : dt
      this.stats.frames++
      this._fpsWindow.push(now)
      while (this._fpsWindow.length && now - this._fpsWindow[0] > 2000) this._fpsWindow.shift()
      this.stats.fps = this._fpsWindow.length / 2
      // back off if inference is slow so typing stays responsive on modest laptops
      this.minGapMs = this.stats.inferenceMs > 40 ? Math.max(1000 / this.targetFps, this.stats.inferenceMs * 1.8) : 1000 / this.targetFps
      for (const cb of this.listeners) cb({ t: now, features, brightness: this._brightness })
    }
    this._schedule()
  }

  /** Releases the camera (LED off), model and listeners' timers. Safe to call repeatedly. */
  stop() {
    this.stopped = true
    this.running = false
    this._cancel()
    this._stopWorker()
    document.removeEventListener('visibilitychange', this._onVisibility)
    if (this.stream) {
      for (const t of this.stream.getTracks()) t.stop()
      this.stream = null
    }
    if (this.video) {
      try {
        this.video.pause()
      } catch { /* ignore */ }
      this.video.srcObject = null
      this.video = null
    }
    if (this.landmarker) {
      try {
        this.landmarker.close()
      } catch { /* ignore */ }
      this.landmarker = null
    }
    this._canvas = null
  }
}
