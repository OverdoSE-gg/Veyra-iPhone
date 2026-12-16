import { useEffect, useRef } from 'react'
import { usePlayback, usePosition } from '../store/player'
import { useApp } from '../store/app'
import { catalog } from '../store/catalog'
import { level } from '../store/level'
import { dynamics } from '../store/envelope'

// Isolated canvas: no layout reads, React renders or Zustand writes on the animation loop.
export function Ribbon() {
  const ref = useRef<HTMLCanvasElement>(null)
  const motion = useApp((s) => s.prefs.motion)
  const accent = useApp((s) => s.prefs.accent)
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const layer = canvas.parentElement!
    // Render the bloom once. Only its position, size and opacity change.
    const bloom = document.createElement('canvas')
    bloom.width = bloom.height = 256
    const paint = bloom.getContext('2d')!
    const fade = paint.createRadialGradient(128, 128, 0, 128, 128, 128)
    for (const [at, alpha] of [
      [0, 'ff'],
      [0.24, 'da'],
      [0.56, '78'],
      [0.82, '1b'],
      [1, '00'],
    ] as const)
      fade.addColorStop(at, accent + alpha)
    paint.fillStyle = fade
    paint.fillRect(0, 0, 256, 256)
    let frame = 0,
      visible = true,
      prev = 0,
      phase = 1.4,
      position = -1,
      sampled = 0,
      lastId = NaN,
      power = 0,
      ramp = 0
    let energy = dynamics()
    let w = 1,
      h = 1
    const animate = (now: number) => {
      frame = 0
      const enabled = motion && !reduced.matches
      const { id, playing, muted, duration } = usePlayback.getState()
      const audible = playing && !muted && useApp.getState().prefs.volume > 0
      const song = catalog[id]
      if (enabled) frame = requestAnimationFrame(draw)
      const elapsed = now - prev
      if (prev && elapsed < (audible ? 21 : 39)) return
      const dt = Math.min(0.085, elapsed / 1000)
      prev = now
      if (lastId !== id) {
        lastId = id
        position = -1
        energy = dynamics()
      }
      const cursor = usePosition.getState()
      if (position !== cursor) {
        sampled = now
        position = cursor
      }
      // Interpolate only between real widget position events. Stop on buffering.
      const time = position + Math.min(0.26, (now - sampled) / 1000)
      const sample =
        audible && enabled && now - sampled < 800 ? level(song.peaks, time, duration) : 0
      const remaining = duration > 0 ? Math.min(1, Math.max(0, (duration - time) / 1.8)) : 1
      const target = energy(sample, dt) * remaining
      ramp += ((audible ? remaining : 0) - ramp) * (1 - Math.exp(-dt / 0.42))
      power += (target - power) * (1 - Math.exp(-dt / (target > power ? 0.021 : 0.135)))
      phase += dt * (0.35 + ramp * 0.24 + power * 0.42)
      const strength = 0.28 + 0.04 * Math.sin(phase * 1.3) + 0.12 * ramp + 0.54 * power
      layer.style.setProperty('--lit', String(strength))
      ctx.clearRect(0, 0, w, h)
      const x = w * (0.74 + 0.058 * Math.sin(phase)),
        y = h * (0.52 + 0.13 * Math.cos(phase * 0.87))
      const rx = w * (0.37 + 0.13 * power),
        ry = h * (0.88 + 0.4 * power)
      ctx.globalAlpha = strength
      ctx.drawImage(bloom, x - rx, y - ry, 2 * rx, 2 * ry)
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    }
    const draw = (time: number) => animate(time)
    const resume = () => {
      cancelAnimationFrame(frame)
      prev = 0
      if (visible && !document.hidden) frame = requestAnimationFrame(draw)
    }
    const size = new ResizeObserver(([entry]) => {
      w = Math.max(1, entry.contentRect.width)
      h = Math.max(1, entry.contentRect.height)
      const ratio = Math.min(1, 550 / w)
      canvas.width = Math.round(w * ratio)
      canvas.height = Math.round(h * ratio)
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      resume()
    })
    const view = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      resume()
    })
    size.observe(canvas)
    view.observe(layer)
    reduced.addEventListener('change', resume)
    document.addEventListener('visibilitychange', resume)
    const stop = usePlayback.subscribe((state, before) => {
      if (
        state.id !== before.id ||
        state.playing !== before.playing ||
        state.muted !== before.muted
      )
        resume()
    })
    return () => {
      stop()
      view.disconnect()
      size.disconnect()
      cancelAnimationFrame(frame)
      reduced.removeEventListener('change', resume)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [motion, accent])
  return (
    <div className="ribbon" aria-hidden="true">
      <canvas ref={ref} />
    </div>
  )
}
