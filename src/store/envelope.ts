// Preserve the quiet passages and short transients of a heavily mastered song.
// A second maximum over a bucket of waveform peaks makes most bars equally tall.
const clamp = (v: number) => Math.max(0, Math.min(1, v))
export function waveform(peaks: number[], bins: number) {
  if (!peaks.length) return []
  const count = Math.min(Math.max(1, Math.floor(bins)), peaks.length)
  const groups = Array.from({ length: count }, (_, i) => {
    const from = Math.floor((i * peaks.length) / count),
      to = Math.floor(((i + 1) * peaks.length) / count)
    let sum = 0
    for (let j = from; j < to; j++) sum += clamp((peaks[j] || 0) / 100) ** 2
    return Math.sqrt(sum / (to - from))
  })
  const sorted = groups.slice().sort((a, b) => a - b)
  const high = sorted[Math.floor((count - 1) * 0.97)] || sorted[count - 1] || 1
  const low = Math.min(high * 0.94, sorted[Math.floor((count - 1) * 0.12)])
  return groups.map((v, i) => {
    const neighbors = groups.slice(Math.max(0, i - 3), i + 4)
    const local = neighbors.reduce((a, b) => a + b, 0) / neighbors.length
    const amplitude = clamp(v / high)
    const contrast = clamp((v - low) / Math.max(0.05, high - low))
    const detail = Math.tanh((v - local) * 7)
    const mix = clamp(0.28 * amplitude + 0.61 * contrast + 0.17 * detail)
    return Math.round(8 + mix * 82)
  })
}

// Adaptive high pass over the amplitude envelope. Quiet recordings and
// compressed masters have different offsets and different dynamic ranges.
export function dynamics() {
  let center = 0,
    spread = 0.06,
    prev = 0,
    amount = 0
  return (x: number, dt: number) => {
    const sample = clamp(x)
    const delta = sample - center
    center += delta * (1 - Math.exp(-dt / 0.52))
    spread += (Math.abs(delta) - spread) * (1 - Math.exp(-dt / 0.88))
    const gain = 1 / Math.max(0.022, spread)
    const rising = Math.max(0, sample - prev)
    const beat = Math.tanh((delta * 0.93 + 2.9 * rising) * gain)
    prev = sample
    const level = clamp(Math.sqrt(sample) * 0.43 + beat * 0.55) * clamp(sample * 20)
    amount += (level - amount) * (1 - Math.exp(-dt / (level > amount ? 0.026 : 0.135)))
    return amount
  }
}
