import { invoke, isTauri } from '@tauri-apps/api/core'
import { z } from 'zod'
import { catalog, moods, register } from './catalog'

const ids = z.array(z.number().int().max(11)).max(3000)
const hex = z.string().regex(/^#[0-9a-f]{6}$/i)
const user = z.object({
  bio: z.string().max(140).optional(),
  banner: z
    .string()
    .max(260000)
    .regex(/^$|^data:image\/webp;base64,[A-Za-z0-9+/=]+$/)
    .optional(),
  likesPublic: z.boolean().optional(),
  hideLists: z.boolean().optional(),
  style: z.enum(['solid', 'gradient', 'glow']).default('solid'),
  custom: hex.default('#ff7744'),
  end: hex.default('#f78be5'),
  name: z.string().trim().min(1).max(26),
  color: z.enum(['amber', 'lilac', 'mint', 'fox', 'custom']),
  avatar: z
    .string()
    .max(90000)
    .regex(/^$|^data:image\/webp;base64,[A-Za-z0-9+/=]+$/),
})
const base = user.parse({ name: 'Listener', color: 'fox', avatar: '' })
const taste = z.object({
  skip: z.number(),
  finish: z.number(),
  plays: z.number(),
  last: z.number(),
})
const cache = z.array(
  z.object({
    key: z.string(),
    artwork: z.string().optional(),
    plays: z.number().optional(),
    isrc: z.string().optional(),
    path: z.string().regex(/^\/[\w-]+\/[\w-]+$/),
    title: z.string(),
    artist: z.string(),
    genre: z.string(),
    duration: z.number(),
  }),
)
const settings = z.object({
  version: z.literal(1),
  onboard: z.boolean().optional(),
  background: z.preprocess(
    (v) => (v === 'image' ? 'plain' : v),
    z.enum(['plain', 'gradient']).default('plain'),
  ),
  gradientEnd: hex.default('#8f72ff'),
  wallpaper: z
    .string()
    .max(840000)
    .regex(/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/)
    .optional()
    .transform(() => undefined),
  discord: z.boolean().default(false),
  accent: hex.default('#ff713b'),
  locale: z.enum(['ru', 'en']).default('ru'),
  shade: z.enum(['night', 'graphite', 'ink', 'cocoa', 'fog', 'navy', 'plum']).default('night'),
  comments: z
    .array(
      z.object({
        id: z.string(),
        track: z.number().int(),
        at: z.number().nonnegative(),
        text: z.string().max(200),
        name: z.string(),
      }),
    )
    .max(1000)
    .default([]),
  badges: z.array(z.string()).default([]),
  waveCount: z.number().default(0),
  user: user.default(base),
  dislikes: ids.default([]),
  online: z.boolean().default(true),
  language: z.string().max(32).default(''),
  genre: z.string().max(64).default(''),
  artist: z.string().max(64).default(''),
  novelty: z.number().min(0).max(1).default(0.6),
  listens: z.record(z.string(), ids).default({}),
  taste: z.record(z.string(), taste).default({}),
  theme: z.enum(['dark', 'light']),
  motion: z.boolean(),
  volume: z.number().min(0).max(1),
  mood: z.enum(moods),
  favorites: ids,
  recent: ids,
  lists: z
    .array(
      z.object({
        id: z.string(),
        name: z.string().trim().min(1).max(60),
        tracks: ids,
        shared: z.boolean().optional(),
        cover: z.number().int().optional(),
      }),
    )
    .max(120),
})
export type Preferences = z.infer<typeof settings>
export const defaults = settings.parse({
  version: 1,
  theme: 'dark',
  motion: true,
  volume: 0.7,
  mood: 'Любое',
  favorites: [],
  recent: [],
  lists: [],
})
const key = 'sona.ui.v1'
export async function loadSettings() {
  const value = isTauri() ? await invoke<string | null>('read_ui') : localStorage.getItem(key)
  if (!value) return defaults
  return restore(JSON.parse(value))
}
export function restore(raw: unknown) {
  const data = raw as Record<string, unknown>
  for (const item of cache.parse(data.remote ?? [])) register(item)
  const prefs = settings.parse(data)
  // Remove only untouched example playlists. Preserve edited and listened-to lists.
  const examples: Record<string, string> = {
    night: '6,2,0,10',
    focus: '4,9,10,7',
    road: '3,1,8,11',
  }
  prefs.lists = prefs.lists.filter(
    (l) => examples[l.id] !== l.tracks.join(',') || prefs.listens[l.id]?.length,
  )
  if (
    !data.badges &&
    prefs.recent.join(',') === '0,1,2,3,4,5,6,7' &&
    !Object.keys(prefs.taste).length
  )
    prefs.recent = []
  const known = (id: number) => !!catalog[id]
  prefs.favorites = prefs.favorites.filter(known)
  prefs.recent = prefs.recent.filter(known)
  for (const l of prefs.lists) l.tracks = l.tracks.filter(known)
  return prefs
}
export function snapshot(prefs: Preferences) {
  const used = new Set([
    ...prefs.recent,
    ...prefs.dislikes,
    ...prefs.comments.map((c) => c.track),
    ...prefs.favorites,
    ...prefs.lists.flatMap((l) => l.tracks),
  ])
  return {
    ...settings.parse(prefs),
    remote: [...used].flatMap((i) => catalog[i]?.remote ?? []),
  }
}
export async function saveSettings(prefs: Preferences) {
  const value = JSON.stringify(snapshot(prefs))
  if (isTauri()) await invoke('save_ui', { value })
  else localStorage.setItem(key, value)
}
