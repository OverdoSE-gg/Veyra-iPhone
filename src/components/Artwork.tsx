import { useRef, useState, useEffect } from 'react'
import { invoke } from '@tauri-apps/api/core'

import { useApp } from '../store/app'
import { catalog, type Remote } from '../store/catalog'
// Only read a thumbnail of the current cover. Blob URLs are served by Rust.
function sampleTint(img: HTMLImageElement, path: string) {
  if (!img.closest('.player,.wave-song,.big-player')) return
  const song = Object.values(catalog).find((t) => t.remote?.path === path)
  if (!song) return
  const sample = document.createElement('canvas')
  sample.width = sample.height = 9
  const ctx = sample.getContext('2d')
  if (!ctx) return
  ctx.drawImage(img, 0, 0, 9, 9)
  const rgb = ctx.getImageData(0, 0, 9, 9).data
  let sum = 0,
    r = 0,
    g = 0,
    b = 0
  for (let i = 0; i < rgb.length; i += 4) {
    const high = Math.max(rgb[i], rgb[i + 1], rgb[i + 2])
    const contrast = high - Math.min(rgb[i], rgb[i + 1], rgb[i + 2])
    const weight = contrast ** 2 * rgb[i + 3]
    r += rgb[i] * weight
    g += rgb[i + 1] * weight
    b += rgb[i + 2] * weight
    sum += weight
  }
  if (!sum) return
  const bright = Math.max(r, g, b)
  if (bright <= 0) return
  song.color =
    '#' +
    [r, g, b]
      .map((v) =>
        Math.round(40 + (208 * v) / bright)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
}
const pending = new Map<string, Promise<Blob>>()
const recent = new Map<string, Blob>()
function image(path: string, hint: string | undefined, online: boolean) {
  const key = path + '|' + (hint || '')
  const found = recent.get(key)
  if (found) return Promise.resolve(found)
  const existing = pending.get(key)
  if (existing) return existing
  const task = invoke<ArrayBuffer>('sc_artwork', { path, hint: hint || null, online })
    .then((data) => {
      const blob = new Blob([data])
      if (recent.size >= 48) recent.delete(recent.keys().next().value!)
      recent.set(key, blob)
      return blob
    })
    .finally(() => pending.delete(key))
  pending.set(key, task)
  return task
}
export function Artwork({ track, className }: { track: Remote; className: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [src, setSrc] = useState('')
  const online = useApp((s) => s.prefs.online)
  const { path, artwork } = track
  useEffect(() => {
    let valid = true,
      url = '',
      timer: ReturnType<typeof setTimeout>
    setSrc('')
    const view = ref.current!
    const observe = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || !valid) return
        observe.disconnect()
        timer = setTimeout(
          () =>
            image(path, artwork, online)
              .then((blob) => {
                if (valid) {
                  url = URL.createObjectURL(blob)
                  setSrc(url)
                }
              })
              .catch(() => {}),
          view.closest('.player,.big-player,.wave-song') ? 0 : 125,
        )
      },
      { rootMargin: '70px' },
    )
    observe.observe(view)
    return () => {
      valid = false
      clearTimeout(timer)
      observe.disconnect()
      if (url) URL.revokeObjectURL(url)
    }
  }, [path, artwork, online])
  return (
    <span ref={ref} className={'cover placeholder sc-image ' + className} data-path={path}>
      {src ? (
        <img
          alt=""
          draggable={false}
          src={src}
          decoding="async"
          onError={() => setSrc('')}
          onLoad={(e) => sampleTint(e.currentTarget, path)}
        />
      ) : (
        <i className="disc6" aria-hidden="true" />
      )}
    </span>
  )
}
