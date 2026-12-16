import { tr } from '../store/i18n'
import type { Remote } from './catalog'
import { invoke } from '@tauri-apps/api/core'
import { browse, details, useCloud } from './service'

export function playlistPath(text: string) {
  try {
    const url = new URL(text.trim())
    if (
      url.protocol !== 'https:' ||
      !['soundcloud.com', 'www.soundcloud.com', 'm.soundcloud.com'].includes(url.host) ||
      url.username ||
      url.password
    )
      return ''
    const path = url.pathname.replace(/\/$/, '')
    return /^\/[\w-]+\/sets\/[\w-]+$/.test(path) ? path : ''
  } catch {
    return ''
  }
}
type Row = {
  id?: number
  policy?: string
  title?: string
  permalink_url?: string
  user?: { username?: string }
  artwork_url?: string
  duration?: number
  genre?: string
  playback_count?: number
  streamable?: boolean
  sharing?: string
  access?: string
}
export function cleanRows(rows: Row[]) {
  const tracks = new Map<string, Remote>()
  for (const r of rows) {
    if (
      !r?.permalink_url ||
      typeof r.title !== 'string' ||
      r.sharing === 'private' ||
      r.streamable === false ||
      r.access === 'blocked' ||
      r.policy === 'BLOCK' ||
      r.policy === 'SNIP' ||
      r.access === 'preview'
    )
      continue
    const path = /^https:\/\/soundcloud\.com(\/[\w-]+\/[\w-]+)$/.exec(
      r.permalink_url.split(/[?#]/)[0].replace(/\/$/, ''),
    )?.[1]
    if (!path || tracks.has(path)) continue
    tracks.set(path, {
      path,
      key: Number.isSafeInteger(r.id) ? 'soundcloud:tracks:' + r.id : path,
      title: r.title.slice(0, 180),
      artist: String(r.user?.username || path.split('/')[1]),
      duration: (Number(r.duration) || 0) / 1000,
      genre: String(r.genre || ''),
      plays: Number(r.playback_count) || 0,
      artwork: typeof r.artwork_url === 'string' ? r.artwork_url : undefined,
    })
  }
  return [...tracks.values()]
}
export function mergeTracks(a: Remote[], b: Remote[]) {
  const seen = new Set<string>()
  return a.concat(b).filter((t) => !seen.has(t.path) && !!seen.add(t.path))
}
// A SoundCloud playlist can initially contain ID-only stubs. Wait for Widget API hydration.
function widgetTracks(
  path: string,
  signal: AbortSignal,
  report: (n: number, total: number) => void,
) {
  const single = /^\d+$/.test(path)
  return new Promise<{ items: Remote[]; count: number }>((resolve) => {
    const frame = document.createElement('iframe'),
      origin = 'https://w.soundcloud.com'
    frame.title = tr('Чтение плейлиста')
    frame.setAttribute('aria-hidden', 'true')
    frame.tabIndex = -1
    frame.className = 'import-frame'
    frame.src =
      origin +
      '/player/?' +
      new URLSearchParams({
        url: single ? 'https://api.soundcloud.com/tracks/' + path : 'https://soundcloud.com' + path,
        auto_play: 'false',
        show_comments: 'false',
      })
    let items: Remote[] = [],
      count = 0,
      interval: ReturnType<typeof setInterval>
    const done = () => {
      clearTimeout(timeout)
      clearInterval(interval)
      window.removeEventListener('message', receive)
      signal.removeEventListener('abort', done)
      frame.remove()
      resolve({ items, count })
    }
    const timeout = setTimeout(done, single ? 7500 : 16000)
    const ask = () =>
      frame.contentWindow?.postMessage(JSON.stringify({ method: 'getSounds' }), origin)
    function receive(e: MessageEvent) {
      if (e.origin !== origin || e.source !== frame.contentWindow || typeof e.data !== 'string')
        return
      let data
      try {
        data = JSON.parse(e.data)
      } catch {
        return
      }
      if (data?.method === 'error') {
        done()
        return
      }
      if (data?.method === 'ready') {
        clearInterval(interval)
        ask()
        interval = setInterval(ask, 850)
      }
      if (data?.method !== 'getSounds' || !Array.isArray(data.value)) return
      const rows: Row[] = data.value
      count = Math.max(count, rows.length)
      const full = cleanRows(rows)
      items = full.length >= items.length ? mergeTracks(full, items) : mergeTracks(items, full)
      report(items.length, count)
      if (
        rows.length &&
        rows.length >= count &&
        rows.every((r) => r?.permalink_url || r?.access === 'blocked')
      )
        done()
    }
    window.addEventListener('message', receive)
    signal.addEventListener('abort', done, { once: true })
    if (signal.aborted) done()
    else document.body.append(frame)
  })
}
const trackID = (t: Remote) => Number(/^soundcloud:tracks:(\d+)$/.exec(t.key)?.[1] || 0)
export function orderedTracks(rows: Remote[], ids: (number | null)[], blocked: number[]) {
  const rejected = new Set(blocked)
  const index = new Map(ids.map((id, i) => [id, i]))
  return mergeTracks(rows, [])
    .filter((t) => !rejected.has(trackID(t)))
    .sort((a, b) => (index.get(trackID(a)) ?? Infinity) - (index.get(trackID(b)) ?? Infinity))
}

type Report = (n: number, total: number) => void
function check(signal: AbortSignal) {
  if (signal.aborted) throw Error(tr('Отменено'))
}

export async function transfer(path: string, signal: AbortSignal, report: Report) {
  check(signal)
  const meta = await details(path).catch(() => null)
  check(signal)
  const api = useCloud.getState().api
  const ids = meta?.ids || [],
    blocked = meta?.blocked || []
  const count = Math.max(meta?.count || 0, ids.length)
  const auth =
    api && meta?.playlist_key
      ? browse('playlist', meta.playlist_key).catch(() => [])
      : Promise.resolve([])
  const [html, official] = await Promise.all([browse('playlist', path).catch(() => []), auth])
  check(signal)
  let items = mergeTracks(official, html)
  let total = Math.max(count, items.length)
  if (!count || items.length < count) {
    report(items.length, total)
    const result = await widgetTracks(path, signal, (n, m) =>
      report(Math.max(items.length, n), Math.max(total, m)),
    )
    check(signal)
    items = mergeTracks(mergeTracks(official, result.items), html)
    total = Math.max(total, result.count, items.length)
  }
  const known = new Set(items.map(trackID))
  const pending = [
    ...new Set(ids.filter((id): id is number => !!id && !known.has(id) && !blocked.includes(id))),
  ]
  let cursor = 0,
    misses = 0
  async function fill() {
    while (cursor < pending.length && items.length < total && misses < 6) {
      check(signal)
      const id = pending[cursor++]
      let rows: Remote[] = api
        ? await browse('track', 'soundcloud:tracks:' + id).catch(() => [])
        : []
      check(signal)
      if (!rows.length) rows = (await widgetTracks(String(id), signal, () => {})).items
      check(signal)
      const found = rows.find((t) => trackID(t) === id)
      if (found) {
        items.push(found)
        misses = 0
        report(items.length, total)
      } else misses++
    }
  }
  await Promise.all([fill(), fill()])
  check(signal)
  items = orderedTracks(items, ids, blocked)
  if (!items.length) throw Error(tr('Не удалось получить треки. Проверьте доступ к плейлисту.'))
  const loaded = new Set(items.map(trackID))
  const missing =
    items.length < total
      ? ids.flatMap((id, i) => (!id || !loaded.has(id) ? ['№ ' + (i + 1)] : []))
      : []
  return {
    items: items.slice(0, 3000),
    total,
    missing,
    title: (meta?.title || path.split('/').at(-1)!).slice(0, 60),
  }
}

export async function links(text: string, signal: AbortSignal, report: Report) {
  const urls = [...new Set(text.trim().split(/\s+/))]
  if (urls.length > 3000) throw Error(tr('Слишком большой плейлист.'))
  const resolve = async (s: string) =>
    playlistPath(s) || (await invoke<string>('sc_share', { url: s }))
  let first: string | undefined
  if (urls.length === 1) {
    const path = (first = await resolve(urls[0]))
    if (path.includes('/sets/')) return transfer(path, signal, report)
  }
  let cursor = 0,
    done = 0
  const rows: (Remote | undefined)[] = Array(urls.length).fill(undefined)
  async function worker() {
    while (cursor < urls.length) {
      check(signal)
      const i = cursor++
      try {
        const path = first || (await resolve(urls[i]))
        if (path.includes('/sets/')) continue
        check(signal)
        const [record, metadata] = await Promise.all([
          browse('track', path),
          details(path).catch(() => null),
        ])
        if (record[0]?.path === path)
          rows[i] = {
            ...record[0],
            artist: metadata?.artist || record[0].artist,
            genre: metadata?.genre || record[0].genre,
            duration: metadata?.duration || record[0].duration,
          }
      } catch {
        check(signal)
      } finally {
        if (!signal.aborted) report(++done, urls.length)
      }
    }
  }
  await Promise.all([worker(), worker(), worker()])
  check(signal)
  const items = mergeTracks(
    rows.filter((r): r is Remote => !!r),
    [],
  )
  if (!items.length) throw Error(tr('Проверьте ссылки на треки SoundCloud'))
  return {
    items,
    total: urls.length,
    missing: urls.filter((_, i) => !rows[i]),
    title: tr('Новый плейлист'),
  }
}
