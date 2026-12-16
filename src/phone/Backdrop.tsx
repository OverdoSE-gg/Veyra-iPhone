import { useEffect, useRef, useState, type RefObject } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { catalog } from '../store/catalog'
import { level } from '../store/level'
import { dynamics } from '../store/envelope'
import { usePlayback, usePosition } from '../store/player'
import { useApp } from '../store/app'

// Take one small sample of the displayed image. Group pixels by hue and
// keep some of the original lightness contrast, even for monochrome art.
export function palette(img: HTMLImageElement) {
  const c = document.createElement('canvas')
  c.width = c.height = 24
  const ctx = c.getContext('2d')!
  const frame = Number(img.dataset.frame)
  const size = frame >= 0 ? img.naturalWidth / 2 : img.naturalWidth
  ctx.drawImage(
    img,
    frame >= 0 ? (frame % 2) * size : 0,
    frame >= 0 ? Math.floor(frame / 2) * size : 0,
    size,
    frame >= 0 ? size : img.naturalHeight,
    0,
    0,
    24,
    24,
  )
  const data = ctx.getImageData(0, 0, 24, 24).data
  const buckets = Array.from({ length: 15 }, () => [0, 0, 0, 0])
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] / 255,
      g = data[i + 1] / 255,
      b = data[i + 2] / 255,
      top = Math.max(r, g, b),
      d = top - Math.min(r, g, b)
    const hue =
      d < 0.09
        ? 12 + Math.floor(top * 2.99)
        : Math.round(
            2 * (top === r ? (g - b) / d : top === g ? 2 + (b - r) / d : 4 + (r - g) / d) + 12,
          ) % 12
    const weight = ((0.05 + d * d * 2) * data[i + 3]) / 255
    const row = buckets[hue]
    row[0] += r * weight
    row[1] += g * weight
    row[2] += b * weight
    row[3] += weight
  }
  const ordered = buckets.sort((a, b) => b[3] - a[3])
  const color = (idx: number, brightness: number) => {
    const a = ordered[idx][3] > ordered[0][3] * 0.12 ? ordered[idx] : ordered[0]
    const max = Math.max(...a.slice(0, 3), 0.28 * a[3], 0.001)
    return (
      'rgb(' +
      a
        .slice(0, 3)
        .map((v) => Math.round((brightness * v) / max))
        .join(' ') +
      ')'
    )
  }
  return [color(0, 152), color(1, 114), color(2, 80)]
}

export function Backdrop({ id, art }: { id: number; art: RefObject<HTMLDivElement | null> }) {
  const [paint, set] = useState<string[]>([])
  const layer = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion(),
    motionOn = useApp((s) => s.prefs.motion) && !reduced
  const playing = usePlayback((s) => s.playing && !s.muted)
  useEffect(() => {
    const el = art.current!
    function read() {
      const image = el.querySelector<HTMLImageElement>('[data-song="' + id + '"] img')
      if (!image) {
        set([catalog[id].color, '#321928', '#222'])
        return
      }
      if (image.naturalWidth)
        try {
          set(palette(image))
        } catch {
          set([catalog[id].color, '#302428', '#312035'])
        }
    }
    read()
    el.addEventListener('load', read, true)
    return () => el.removeEventListener('load', read, true)
  }, [id, art])
  useEffect(() => {
    const node = layer.current!
    if (!motionOn || !playing) {
      node.style.opacity = playing ? '.86' : '.5'
      node.style.transform = 'none'
      return
    }
    const meter = dynamics()
    let last = 0,
      raf = 0,
      cursor = -1,
      stamp = 0
    function paint(t: number) {
      raf = requestAnimationFrame(paint)
      if (t - last < 24 || document.hidden) return
      const pos = usePosition.getState()
      if (cursor !== pos) {
        cursor = pos
        stamp = t
      }
      const dt = Math.min(0.1, (t - last) / 1000)
      last = t
      const sample =
        t - stamp > 750
          ? 0
          : level(
              catalog[id].peaks,
              pos + Math.min(0.22, (t - stamp) / 1000),
              usePlayback.getState().duration,
            )
      const power = meter(sample, dt)
      node.style.opacity = String(0.65 + 0.34 * power)
      node.style.transform = 'scale(' + (1 + 0.11 * power) + ')'
    }
    raf = requestAnimationFrame(paint)
    return () => cancelAnimationFrame(raf)
  }, [id, motionOn, playing])
  const [a, b, c] = paint.length ? paint : [catalog[id].color, '#391f18', '#17171a']
  return (
    <div aria-hidden className="v-light" ref={layer}>
      <AnimatePresence initial={false}>
        <motion.div
          key={a + b + c}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: motionOn ? 0.63 : 0 }}
          style={{
            background:
              'radial-gradient(ellipse at 5% 40%,' +
              a +
              ', transparent 63%),radial-gradient(ellipse at 90% 34%,' +
              b +
              ',transparent 64%),linear-gradient(160deg,' +
              c +
              ',#09090d 98%)',
          }}
        />
      </AnimatePresence>
    </div>
  )
}
