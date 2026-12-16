// Web Audio cannot inspect a cross-origin SoundCloud iframe. Its public waveform
// is sampled at the widget's reported playhead instead.
let context: AudioContext | undefined,
  source: MediaElementAudioSourceNode | undefined,
  analyser: AnalyserNode | undefined
const samples = new Uint8Array(256)
export function releaseMeter() {
  source?.disconnect()
  analyser?.disconnect()
  source = undefined
  analyser = undefined
}
export function startMeter(audio: HTMLAudioElement) {
  try {
    if (!window.AudioContext) return
    context ??= new AudioContext()
    if (context.state !== 'running') {
      void context
        .resume()
        .then(() => {
          if (!audio.paused && context?.state === 'running') startMeter(audio)
        })
        .catch(() => {})
      return
    }
    if (source?.mediaElement === audio) return
    releaseMeter()
    analyser = context.createAnalyser()
    analyser.fftSize = 256
    source = context.createMediaElementSource(audio)
    source.connect(context.destination)
    source.connect(analyser)
  } catch {
    /* WebView can refuse audio analysis. Keep ordinary playback. */
  }
}
export function level(peaks: number[], time: number, duration: number) {
  if (analyser && context?.state === 'running') {
    analyser.getByteTimeDomainData(samples)
    let sum = 0
    for (const v of samples) sum += (v - 128) ** 2
    analyser.getByteFrequencyData(spectrum)
    const bass = (spectrum[0] + spectrum[1] * 2 + spectrum[2]) / 1020
    return Math.min(1, Math.sqrt(sum / samples.length) / 125 + bass ** 3 * 0.48)
  }
  if (!peaks.length || !duration) return 0
  const cursor = Math.max(0, Math.min(peaks.length - 1, (time / duration) * (peaks.length - 1)))
  const i = Math.floor(cursor)
  return ((1 - cursor + i) * peaks[i] + (cursor - i) * (peaks[i + 1] ?? peaks[i])) / 100
}
const spectrum = new Uint8Array(128)
export function bands(peaks: number[], position: number, duration: number, out: Float32Array) {
  const live = analyser && context?.state === 'running'
  if (live) analyser!.getByteFrequencyData(spectrum)
  const index = duration ? Math.floor((position / duration) * peaks.length) : 0
  for (let i = 0; i < out.length; i++) {
    const target = live
      ? spectrum[Math.floor((i / (out.length - 1)) ** 2 * 95)] / 255
      : (peaks[Math.max(0, index + (i % 13) - 6)] || 0) / 100
    out[i] += (target - out[i]) * (target > out[i] ? 0.47 : 0.18)
  }
}
