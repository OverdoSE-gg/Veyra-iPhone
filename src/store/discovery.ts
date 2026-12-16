import { browse, ingest, similar, useCloud } from './service'
import { catalog, type Remote } from './catalog'
import type { Preferences } from './persistence'
import { rank, identity, rejected, suitable } from './wave'
import { createStore } from 'zustand/vanilla'

type Browse = typeof browse
const latin = 'a b v g d e zh z i y k l m n o p r s t u f h ts ch sh sch - y - e yu ya'.split(' ')
const clean = (v: string) =>
  v
    .normalize('NFKC')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-z0-9\p{L}]+/gu, ' ')
    .trim()
export const fold = (v: string) =>
  clean(v)
    .replace(/[а-я]/g, (c) => latin[c.charCodeAt(0) - 1072])
    .replace(/[- ]/g, '')
export function distinct(rows: Remote[]) {
  const seen = new Set<string>()
  return rows.filter((t) => {
    const tag =
      t.path.split('/').length !== 3
        ? t.path
        : t.isrc
          ? 'isrc:' + t.isrc
          : clean(t.artist) + '|' + clean(t.title)
    if (seen.has(tag) || seen.has(t.path)) return false
    seen.add(tag)
    seen.add(t.path)
    return true
  })
}
export function byMatch(rows: Remote[], q: string) {
  const words = clean(q).split(' ').map(fold)
  const term = fold(q)
  function score(t: Remote) {
    const title = fold(t.title),
      artist = fold(t.artist)
    return (
      (artist + title === term || title + artist === term ? 32 : 0) +
      (words.every((w) => title.includes(w) || artist.includes(w)) ? 10 : 0) +
      (title === term ? 12 : title.includes(term) ? 5 : 0) +
      (artist === term ? 7 : 0) +
      (clean(t.artist) === clean(q) ? 10 : 0) +
      (clean(t.title) === clean(q) ? 8 : 0) +
      (fold(t.path) === term ? 5 : 0) +
      words.filter((w) => title.includes(w) || artist.includes(w)).length * 2
    )
  }
  return distinct(rows).sort((a, b) => score(b) - score(a) || (b.plays || 0) - (a.plays || 0))
}

// Public result pages have no reliable offset. Enrich them with actual releases
// by matching artists and tracks from matching sets, without changing the first page.
export async function expandTracks(q: string, lookup: Browse = browse, valid = () => true) {
  const term = fold(q)
  if (term.length < 3) return []
  const words = clean(q).split(' ')
  const requests = [lookup('users', q), lookup('playlists', q)]
  if (words.length > 1) requests.push(lookup('tracks', words.slice(0, -1).join(' ')))
  const [users, sets, alternate] = await Promise.all(requests.map((p) => p.catch(() => [])))
  if (!valid()) return []
  function priority(t: Remote) {
    return (
      Number(clean(t.title) === clean(q)) * 8 +
      Number(fold(t.path) === term) * 5 +
      Number(fold(t.title) === term) * 3 +
      Number(fold(t.title).includes(term))
    )
  }
  const get = (v: Remote[], kind: string, limit: number) =>
    v
      .filter((t) => priority(t) > 0)
      .sort((a, b) => priority(b) - priority(a) || (b.plays || 0) - (a.plays || 0))
      .slice(0, limit)
      .map(async (item) => {
        const rows = await lookup(kind, item.key).catch(() => [])
        return rows.filter(
          (t) =>
            fold(t.artist) === term ||
            fold(t.title).includes(term) ||
            (kind === 'artist' && fold(item.title) === term),
        )
      })
  const exact = [...users]
    .sort((a, b) => priority(b) - priority(a))
    .find((t) => fold(t.title) === term || fold(t.path) === term)
  async function releases(user: Remote) {
    const albums = await lookup('artistSets', user.path).catch(() => [])
    if (!valid()) return []
    const tracks = await Promise.all(
      distinct(albums)
        .slice(0, 3)
        .map((a) => lookup('playlist', a.path).catch(() => [])),
    )
    return tracks
      .flat()
      .filter((t) => fold(t.artist) === term || t.path.startsWith(user.path + '/'))
  }
  const more = await Promise.all([
    ...get(users, 'artist', 3),
    ...get(sets, 'playlist', 3),
    ...(exact ? [lookup('popular', exact.path).catch(() => []), releases(exact)] : []),
  ])
  const close = (alternate || []).filter(
    (t) =>
      words.filter((w) => fold(t.title + ' ' + t.artist).includes(fold(w))).length >=
      Math.max(1, words.length - 1),
  )
  return byMatch(more.flat().concat(close), q)
}

const styles = [
  'indie pop',
  'hip hop',
  'electronic',
  'alternative rock',
  'ambient',
  'lofi',
  'dance',
  'rnb',
  'soul',
  'garage',
  'house',
  'synthwave',
]
const modifiers = [
  '',
  'new music',
  'radio edit',
  'live',
  'indie',
  'favorites',
  'mix',
  'vocal',
  'instrumental',
]
const safe = (t: Remote) =>
  suitable(t) && !/porn|nsfw|xxx|onlyfans|18\+|sex tape/i.test(t.title + ' ' + t.artist)
type FeedState = { ids: number[]; busy: boolean; empty: boolean }
export class Feed {
  readonly state = createStore<FeedState>(() => ({ ids: [], busy: false, empty: false }))
  private cursor = 0
  private epoch = 0
  rotate() {
    this.epoch++
    this.cursor += 2
  }
  private used = new Set<string>()
  private expanded = new Set<number>()
  private request?: Promise<void>
  constructor(
    private genre: string,
    private prefs: () => Preferences,
  ) {}
  more() {
    if (this.request) return this.request
    this.state.setState({ busy: true, empty: false })
    this.request = this.load()
      .catch(() => {
        this.state.setState({ empty: true })
      })
      .finally(() => {
        this.request = undefined
        this.state.setState({ busy: false })
      })
    return this.request
  }
  private async load() {
    const prior = this.state.getState().ids
    for (let attempt = 0; attempt < 3; attempt++) {
      const p = this.prefs()
      if (!p.online) return
      const round = this.cursor++
      const hidden = rejected(p)
      const personal = [...p.favorites, ...p.recent].filter(
        (i) =>
          catalog[i]?.remote && !catalog[i].remote!.path.startsWith('/sona-file/') && !hidden(i),
      )
      const seeds = [
        ...new Set([
          ...(this.genre
            ? []
            : personal.slice(this.epoch % Math.max(1, personal.length)).concat(personal)),
          ...prior.slice(-30).reverse(),
          ...prior,
        ]),
      ]
        .filter((i) => !this.expanded.has(i) && !p.dislikes.includes(i))
        .slice(0, 2)
      const tastes = personal.map((id) => catalog[id].genre).filter(Boolean)
      const taste =
        tastes[round % tastes.length] || catalog[personal[round % personal.length]]?.artist
      const term =
        this.genre ||
        (round === 0
          ? taste || 'top charts pop hits'
          : taste
            ? taste
            : styles[round % styles.length])
      const extra =
        modifiers[(this.genre ? round : Math.floor(round / styles.length)) % modifiers.length]
      const query = (
        term +
        ' ' +
        (this.epoch && taste ? modifiers[(round + this.epoch) % modifiers.length] : extra)
      ).trim()
      const tasks = [
        browse('tracks', query, useCloud.getState().api ? round * 25 : 0),
        ...seeds.map(similar),
      ]
      const results = await Promise.allSettled(tasks)
      if (results.every((x) => x.status === 'rejected')) {
        this.cursor--
        throw Error('offline')
      }
      const parts = results.map((v, i) => {
        if (v.status !== 'fulfilled') return []
        if (i > 0) this.expanded.add(seeds[i - 1])
        return v.value.filter(safe)
      })
      const liked = new Set(
        parts
          .slice(1)
          .flat()
          .map((t) => t.path),
      )
      const pool = ingest(parts.flat()).filter(
        (i) =>
          !identity(i).some((k) => this.used.has(k)) && !this.used.has(catalog[i].remote!.path),
      )
      const current = this.prefs()
      const preferred = new Set(pool.filter((id) => liked.has(catalog[id].remote!.path)))
      const batch = rank(pool, prior.slice(-60), current, Math.random, preferred)
      if (!batch.length) continue
      for (const id of batch) {
        this.used.add(catalog[id].remote!.path)
        identity(id).forEach((key) => this.used.add(key))
      }
      this.state.setState({ ids: prior.concat(batch) })
      return
    }
    // Preserve the loaded list if no unseen tracks are available on this round.
    this.state.setState({ empty: true })
  }
}
