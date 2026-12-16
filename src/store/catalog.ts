import { tr } from './i18n'
import audio from './audio.json' with { type: 'json' }

export const moods = ['Любое', 'Бодрое', 'Спокойное', 'Грустное', 'Для фокуса'] as const
export type Mood = (typeof moods)[number]
export const genres = [
  { name: 'Электроника', cover: 1 },
  { name: 'Инди', cover: 38 },
  { name: 'Поп', cover: 3 },
  { name: 'Хип-хоп', cover: 31 },
  { name: 'Lo-fi', cover: 4 },
  { name: 'R&B', cover: 5 },
  { name: 'Ambient', cover: 6 },
  { name: 'Rock', cover: 7 },
]

// The fixture IDs are local to this demo and never sent to a provider.
const entries: [string, string, number, string, number, number][] = [
  ['Afterglow', 'Northbound', 101, '#bb486f', 0, 4],
  ['Slow Motion', 'Mira Lane', 102, '#6368de', 2, 3],
  ['Neon Dreams', 'Kairo', 52, '#e75079', 0, 2],
  ['Солнечный свет', 'Летний шум', 71, '#f59329', 2, 1],
  ['Drift', 'Aven', 15, '#288ba7', 1, 2],
  ['Out of Time', 'The Hollows', 14, '#9364b6', 1, 3],
  ['Miami Nights', 'Kairo', 20, '#14b3bf', 0, 1],
  ['Orbit', 'Mira Lane', 42, '#f98433', 2, 4],
  ['В моменте', 'Юг', 35, '#e57729', 3, 1],
  ['Stargazing', 'Aven', 22, '#8b67fc', 1, 3],
  ['Ultraviolet', 'Northbound', 75, '#cd38ab', 0, 4],
  ['На повторе', 'Юг', 28, '#618780', 3, 2],
]
export type Remote = {
  artwork?: string
  plays?: number
  isrc?: string
  key: string
  path: string
  title: string
  artist: string
  genre: string
  duration: number
}
export type Track = {
  id: number
  title: string
  artist: string
  cover: number
  color: string
  genre: string
  mood: Mood
  duration: number
  peaks: number[]
  remote?: Remote
}
export const catalog: Record<number, Track> = entries.map(
  ([title, artist, cover, color, genre, mood], id) => ({
    title,
    artist,
    cover,
    color,
    genre: genres[genre].name,
    mood: moods[mood],
    id,
    ...audio[id],
  }),
)
export const all = entries.map((_, i) => i)
export function register(remote: Remote) {
  const id =
    -1 -
    Array.from(remote.path).reduce(
      (hash, ch) => Math.imul(hash ^ ch.charCodeAt(0), 16777619) >>> 0,
      2166136261,
    )
  const prior = catalog[id]?.remote
  const item = {
    ...remote,
    plays: remote.plays || prior?.plays || 0,
    isrc: remote.isrc || prior?.isrc,
    genre: remote.genre || prior?.genre || '',
    artwork: remote.artwork ?? prior?.artwork,
    duration: remote.duration || prior?.duration || 0,
  }
  // Positive cover numbers identify bundled photos. A remote cover follows the track.
  catalog[id] = {
    cover: id,
    mood: 'Любое',
    color: catalog[id]?.color || '#e7683b',
    id,
    remote: item,
    peaks: catalog[id]?.peaks || [],
    title: item.title,
    artist: item.artist,
    genre: item.genre,
    duration: item.duration,
  }
  return id
}
export const trends = [6, 7, 9, 8, 10, 11]
export const artwork = (id: number) => '/covers/' + id + '.jpg'
export const time = (s: number) =>
  Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')
export const countLabel = (n: number) =>
  n +
  ' ' +
  tr(
    n % 100 >= 11 && n % 100 <= 14
      ? 'треков'
      : n % 10 === 1
        ? 'трек'
        : n % 10 >= 2 && n % 10 <= 4
          ? 'трека'
          : 'треков',
  )
export const byMood = (m: Mood) => all.filter((id) => m === 'Любое' || catalog[id].mood === m)
