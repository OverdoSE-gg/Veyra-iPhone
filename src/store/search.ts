import { browse, details } from './service'
import type { Remote } from './catalog'
import { byMatch, fold, distinct } from './discovery'

export async function collect<T, R>(
  items: T[],
  task: (t: T) => Promise<R[]>,
  valid = () => true,
  width = 3,
) {
  let cursor = 0
  const groups: R[][] = []
  async function next() {
    while (valid() && cursor < items.length) {
      const i = cursor++
      groups[i] = await task(items[i]).catch(() => [])
    }
  }
  await Promise.all(Array.from({ length: Math.min(width, items.length) }, next))
  return groups.flat()
}

function parts(q: string) {
  const chunks = q.trim().split(/\s+[—–-]\s+/)
  if (chunks.length === 2) return [chunks, chunks.slice().reverse()]
  const words = q.trim().split(/\s+/)
  if (words.length < 2) return []
  const options = Array.from(new Set([1, words.length - 1, 2, words.length - 2])).filter(
    (n) => n > 0 && n < words.length,
  )
  return options
    .map((n) => [words.slice(0, n).join(' '), words.slice(n).join(' ')])
    .flatMap((a) => [a, a.slice().reverse()])
}

export function artistMatch(users: Remote[], artist: string) {
  const key = fold(artist)
  return byMatch(users, artist).filter((x) => fold(x.title) === key || fold(x.path) === key)
}

export async function recordings(
  user: Remote,
  get: typeof browse,
  valid: () => boolean,
  limit = Infinity,
  title = '',
) {
  const [recent, top, albums] = await Promise.all(
    [get('artist', user.key), get('popular', user.path), get('artistSets', user.path)].map((p) =>
      p.catch(() => []),
    ),
  )
  const sets = byMatch(albums, title).slice(0, limit)
  const tracks = await collect(sets, (a) => get('playlist', a.path), valid, 2)
  return [...recent, ...top, ...tracks].filter(
    (t) => t.path.startsWith(user.path + '/') || fold(t.artist) === fold(user.title),
  )
}

export async function combined(q: string, get: typeof browse = browse, valid = () => true) {
  const pairs = parts(q)
  const choices = Array.from(new Map(pairs.map(([a, b]) => [fold(a), [a, b]])).values()).filter(
    ([a]) => fold(a).length > 1,
  )
  if (!choices.length) return []
  const matches = await collect(
    choices,
    async ([a, b]) => {
      const users = artistMatch(await get('users', a), a)
      return users.slice(0, 4).map((user) => ({ user, title: b }))
    },
    valid,
  )
  const top = await collect(
    matches.slice(0, 4),
    async ({ user, title }) => {
      const found = await recordings(user, get, valid, 6, title)
      const words = title.split(/\s+/).map(fold).filter(Boolean)
      return found.filter((t) => words.every((s) => fold(t.title).includes(s)))
    },
    valid,
    2,
  )
  const fromTitles = await collect(
    [...new Set([pairs[0][0], pairs[0][1], ...matches.map((x) => x.title)])],
    async (term) =>
      (await get('tracks', term)).filter((t) =>
        q
          .split(/\s+/)
          .map(fold)
          .every((w) => fold(t.artist + t.title).includes(w)),
      ),
    valid,
  )
  return byMatch(top.concat(fromTitles), q)
}

export async function albumsFor(q: string, valid: () => boolean, offset = 0) {
  const get = (k: string, s: string) => browse(k, s, offset).catch(() => [])
  const [users, lists] = await Promise.all([get('users', q), get('playlists', q)])
  const authors = artistMatch(users, q)
  if (!offset && !authors.length) {
    const candidates = await collect(
      parts(q).slice(0, 4),
      async ([name]) => artistMatch(await browse('users', name), name),
      valid,
    )
    authors.push(...distinct(candidates))
  }
  const albums = await collect(authors.slice(0, 5), (a) => browse('artistSets', a.path), valid)
  const byTitle = await collect(
    byMatch(lists, q).filter(
      (l) => fold(l.title).includes(fold(q)) || fold(q).includes(fold(l.title)),
    ),
    async (l) => ((await details(l.path)).album ? [l] : []),
    valid,
  )
  return {
    rows: byMatch(albums.concat(byTitle), q),
    more: users.length === 25 || lists.length === 25,
  }
}

// Once the public search view ends, continue through the matching artist's remaining releases.
export async function moreReleases(q: string, seen: Set<string>, valid: () => boolean) {
  const users = artistMatch(await browse('users', q), q)
  const sets = distinct(await collect(users, (u) => browse('artistSets', u.path), valid))
  for (const s of sets.slice(0, 3)) seen.add(s.path)
  const pending = sets.filter((s) => !seen.has(s.path))
  const slice = pending.slice(0, 5)
  const rows = await collect(slice, (s) => browse('playlist', s.path), valid)
  if (valid()) slice.forEach((s) => seen.add(s.path))
  return { rows: byMatch(rows, q), more: pending.length > slice.length }
}
