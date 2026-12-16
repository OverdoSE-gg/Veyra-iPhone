import { invoke } from '@tauri-apps/api/core'
import { tr } from './i18n'
import { browse } from './service'
import { artistMatch, collect, recordings as releases } from './search'
import { fold } from './discovery'
import type { Remote } from './catalog'
type Song = { title: string; artist: string; duration?: number }
type Source = { rows: Song[]; total?: number; title?: string }
export const yandex = (s: string) =>
  /^https:\/\/music\.yandex\.(ru|com|by|kz|uz)\/(playlists\/|users\/)/i.test(s.trim())
export function serviceIssue(e: unknown) {
  const key = String(e)
  return tr(
    key === 'region'
      ? 'Яндекс Музыка недоступна в этом регионе.'
      : key === 'private'
        ? 'Плейлист закрыт или требуется вход.'
        : key === 'rate'
          ? 'Слишком много запросов. Повторите позже.'
          : key === 'size'
            ? 'Слишком большой плейлист.'
            : key === 'link'
              ? 'Проверьте ссылку на плейлист.'
              : 'Нет доступа к каталогу.',
  )
}
const simple = (s: string) =>
  fold(
    s
      .toLowerCase()
      .normalize('NFKC')
      .replace(/ё/g, 'е')
      .replace(/\b(official|video|audio|lyrics|visualizer)\b/g, '')
      .replace(/[^\p{L}\p{N}]/gu, ''),
  )
export function matchSong(s: Song, candidates: Remote[]) {
  const title = simple(s.title),
    artist = simple(s.artist.split(',')[0])
  if (!title || !artist) return
  function quality(r: Remote) {
    const t = simple(r.title),
      a = simple(r.artist)
    if (!(t.includes(title) && (a.includes(artist) || t.includes(artist)))) return 0
    if (
      t !== title &&
      t !== artist + title &&
      t !== title + artist &&
      !(s.duration && r.duration && Math.abs(r.duration - s.duration) < 5) &&
      !t.replace(title, '').startsWith('feat')
    )
      return 0
    if (
      s.duration &&
      r.duration &&
      Math.abs(s.duration - r.duration) > Math.max(9, s.duration * 0.08)
    )
      return 0
    if (
      /remix|cover|slowed|speedup|nightcore|instrumental|karaoke|remake|live/i.test(
        t.replace(title, ''),
      )
    )
      return 0
    return (
      (t === title || t === artist + title || t === title + artist ? 6 : 1) +
      (a === artist ? 3 : 0) +
      (r.duration ? 1 : 0)
    )
  }
  return candidates.filter((t) => quality(t) >= 4).sort((a, b) => quality(b) - quality(a))[0]
}
export function pasted(text: string): Source {
  const rows = text
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean)
    .map((row) => {
      const [artist, ...title] = row.split(/\s+[–—-]\s+|\t/)
      return { artist, title: title.join(' - ') }
    })
  return { rows }
}
export async function transferYM(
  text: string,
  signal: AbortSignal,
  report: (a: number, b: number) => void,
  lookup: typeof browse = browse,
) {
  let list: Source
  try {
    list = yandex(text)
      ? await invoke<Source>('directory', { kind: 'import', query: text.trim(), artist: '' })
      : pasted(text)
  } catch (e) {
    throw Error(serviceIssue(e))
  }
  if (!list?.rows?.length || !list.rows.some((x) => x.title && x.artist))
    throw Error(tr('Нужны строки «Артист — Трек».'))
  if (list.rows.length > 3000) throw Error(tr('Слишком большой плейлист.'))
  let next = 0,
    done = 0
  const result: (Remote | undefined)[] = new Array(list.rows.length).fill(undefined)
  // Public text search can omit an artist's own recordings. Reuse the artist
  // catalogue for every missing title in the same transfer, including concurrent rows.
  const artists = new Map<string, Promise<Remote[]>>()
  const get = (kind: string, key: string) =>
    signal.aborted ? Promise.resolve([] as Remote[]) : lookup(kind, key).catch(() => [])
  async function recordings(artist: string) {
    const users = artistMatch(await get('users', artist), artist)
    const primary = await collect(
      users.slice(0, 4),
      (u) => releases(u, get, () => !signal.aborted),
      () => !signal.aborted,
      2,
    )
    return primary.concat(await get('tracks', artist))
  }
  async function worker() {
    while (next < list.rows.length && !signal.aborted) {
      const i = next++,
        song = list.rows[i]
      if (song.artist && song.title) {
        const artist = song.artist.split(',')[0].trim().slice(0, 240)
        for (const q of [artist + ' ' + song.title, song.title]) {
          if (signal.aborted) return
          const possible = await get('tracks', q.slice(0, 240))
          result[i] = matchSong(song, possible)
          if (result[i]) break
        }
        if (!result[i] && artist && !signal.aborted) {
          const key = simple(artist)
          const pending = artists.get(key) ?? recordings(artist)
          artists.set(key, pending)
          result[i] = matchSong(song, await pending)
        }
        if (signal.aborted) return
      }
      report(++done, list.rows.length)
    }
  }
  await Promise.all([worker(), worker()])
  const missing = list.rows
    .filter((_, i) => !result[i])
    .map((x) => [x.artist, x.title].filter(Boolean).join(' — ') || tr('Недоступная запись'))
  const items = Array.from(
    new Map(result.filter((x): x is Remote => !!x).map((r) => [r.path, r])).values(),
  )
  if (!items.length) throw Error(tr('Нет точных совпадений. Проверьте названия и подключение.'))
  return {
    items,
    total: Math.max(list.total || 0, list.rows.length),
    title: (list.title || tr('Новый плейлист')).slice(0, 60),
    missing,
  }
}
