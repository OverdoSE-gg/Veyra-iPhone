import { tr } from '../store/i18n'
import { useState, type CSSProperties } from 'react'
function hsv(value: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16) / 255)
  const top = Math.max(r, g, b),
    delta = top - Math.min(r, g, b)
  const pos = !delta
    ? 0
    : top === r
      ? (g - b) / delta
      : top === g
        ? 2 + (b - r) / delta
        : 4 + (r - g) / delta
  return [(60 * pos + 360) % 360, top ? delta / top : 0, top]
}
function hex(h: number, s: number, v: number) {
  return (
    '#' +
    [5, 3, 1]
      .map((n) => {
        const k = (n + h / 60) % 6
        return Math.round(255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1))))
          .toString(16)
          .padStart(2, '0')
      })
      .join('')
  )
}
export function Picker({
  value,
  label,
  onChange,
}: {
  value: string
  label: string
  onChange: (v: string) => void
}) {
  const [[h, s, v], set] = useState(() => hsv(value))
  const [input, write] = useState(value)
  function change(a: number, b: number, c: number) {
    const color = hex(a, b, c)
    set([a, b, c])
    write(color)
    onChange(color)
  }
  function point(el: HTMLElement, x: number, y: number) {
    const r = el.getBoundingClientRect()
    const bound = (n: number) => Math.min(1, Math.max(0, n))
    change(h, bound((x - r.left) / r.width), bound(1 - (y - r.top) / r.height))
  }
  return (
    <div className="picker" style={{ '--picked': value, '--hue': h } as CSSProperties}>
      <label>
        <span />
        {label}
        <input
          aria-label={label}
          value={input.toUpperCase()}
          maxLength={7}
          spellCheck={false}
          onBlur={() => write(value)}
          onChange={(e) => {
            const x = e.target.value
            write(x)
            const color = x.startsWith('#') ? x : '#' + x
            if (/^#[\da-f]{6}$/i.test(color)) {
              onChange(color)
              set(hsv(color))
            }
          }}
        />
      </label>
      <div
        className="spectrum"
        tabIndex={0}
        role="group"
        aria-label={tr('Насыщенность и яркость')}
        onKeyDown={(e) => {
          if (e.key.startsWith('Arrow')) {
            e.stopPropagation()
            e.preventDefault()
            change(
              h,
              Math.min(
                1,
                Math.max(
                  0,
                  s + 0.02 * (Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft')),
                ),
              ),
              Math.min(
                1,
                Math.max(
                  0,
                  v + 0.02 * (Number(e.key === 'ArrowUp') - Number(e.key === 'ArrowDown')),
                ),
              ),
            )
          }
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          point(e.currentTarget, e.clientX, e.clientY)
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId))
            point(e.currentTarget, e.clientX, e.clientY)
        }}
      >
        <b style={{ left: s * 100 + '%', top: (1 - v) * 100 + '%' }} />
      </div>
      <input
        type="range"
        className="hue"
        min="0"
        max="359"
        aria-label={tr('Оттенок')}
        value={h}
        onChange={(e) => change(+e.target.value, s, v)}
      />
    </div>
  )
}
