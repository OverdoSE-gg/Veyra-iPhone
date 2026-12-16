import { invoke, isTauri } from '@tauri-apps/api/core'
import { create } from 'zustand'
import { type Remote, register, catalog } from './catalog'

export const useCloud = create(() => ({ api: false, available: isTauri() }))
const cache = new Map<string, { at: number; data: Promise<Remote[]> }>()
export async function configureCatalog() {
  if (!isTauri()) return
  const api = await invoke<boolean>('sc_configured').catch(() => false)
  if (api === true) {
    cache.clear()
    useCloud.setState({ api: true })
  }
}
export function browse(kind: string, q: string, offset = 0) {
  const key = JSON.stringify([kind, q, offset])
  const old = cache.get(key)
  if (kind !== 'playlist' && old && Date.now() - old.at < 180000) return old.data
  const data = invoke<Remote[]>('sc_browse', { kind, q, offset }).catch((error) => {
    cache.delete(key)
    throw error
  })
  if (cache.size > 60) cache.delete(cache.keys().next().value!)
  cache.set(key, { at: Date.now(), data })
  return data
}
export function ingest(items: Remote[]) {
  return [...new Set(items.map(register))]
}
export function similar(id: number) {
  const remote = catalog[id].remote!
  return browse('related', useCloud.getState().api ? remote.key : remote.path)
}

export type Details = {
  ids?: (number | null)[]
  blocked?: number[]
  playlist_key?: string
  album?: boolean
  samples: number[]
  genre: string
  artist: string
  duration: number
  plays: number
  isrc: string
  count: number
  title: string
}
const signals = new Map<string, Promise<Details>>()
export function details(path: string) {
  const old = signals.get(path)
  if (old && !path.includes('/sets/')) return old
  const task = invoke<Details>('sc_details', { path }).catch((e) => {
    signals.delete(path)
    throw e
  })
  if (signals.size >= 56) signals.delete(signals.keys().next().value!)
  signals.set(path, task)
  return task
}
export async function enrich(id: number) {
  const path = catalog[id].remote?.path
  if (!path) return
  const v = await details(path)
  const t = catalog[id]
  if (!t.remote || t.remote.path !== path) return
  if (v.samples?.length) t.peaks = v.samples
  if (v.genre) t.remote.genre = t.genre = v.genre
  if (v.artist) t.remote.artist = t.artist = v.artist
  if (v.duration) t.remote.duration = t.duration = v.duration
  t.remote.plays = v.plays
  t.remote.isrc = v.isrc
}

if (typeof window !== 'undefined')
  window.addEventListener('online', () => {
    cache.clear()
    signals.clear()
  })
