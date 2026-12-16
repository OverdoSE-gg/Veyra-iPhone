import { api, useSession } from './account'
import { catalog, register } from './catalog'
import { tr } from './i18n'
const part = 524288
type Info = { key: string; title: string; artist: string; duration: number; size: number }
export const ownerKey = () => useSession.getState().libraryKey || useSession.getState().nick
export function own(id: number) {
  return catalog[id]?.remote?.path.startsWith('/sona-file/') === true
}
function call<T>(action: string, args: object = {}, token = useSession.getState().token) {
  return api<T>(action, { ...args, token })
}
export async function library() {
  const data = await call<{ rows: Info[] }>('files')
  return (data.rows || []).map((t) => register({ ...t, genre: '', path: '/sona-file/' + t.key }))
}
const bytes = (s: string) => Uint8Array.from(atob(s), (v) => v.charCodeAt(0))
async function chunk(file: Blob) {
  return new Promise<string>((ok, no) => {
    const reader = new FileReader()
    reader.onload = () => ok(String(reader.result).split(',')[1])
    reader.onerror = no
    reader.readAsDataURL(file)
  })
}
function meta(file: File) {
  return new Promise<number>((ok, no) => {
    const a = new Audio(),
      url = URL.createObjectURL(file)
    const end = () => URL.revokeObjectURL(url)
    a.onloadedmetadata = () => {
      end()
      ok(Number.isFinite(a.duration) ? a.duration : 0)
    }
    a.onerror = () => {
      end()
      no(Error(tr('Формат не поддерживается')))
    }
    a.preload = 'metadata'
    a.src = url
  })
}
export async function upload(file: File, status: (v: string) => void) {
  if (file.size > 24 * 1024 ** 2) throw Error(tr('Файл больше 24 МБ'))
  const token = useSession.getState().token
  const duration = await meta(file)
  const { key } = await call<{ key: string }>('file-start', { size: file.size }, token)
  if (!key) throw Error(tr('Обновите сервер Veyra'))
  const pieces = file.name.replace(/\.[^.]+$/, '').split(/\s+[—–-]\s+/)
  const artist = pieces.length > 1 ? pieces.shift()! : useSession.getState().nick
  try {
    for (let offset = 0; offset < file.size; offset += part) {
      if (useSession.getState().token !== token) throw Error(tr('Войдите заново.'))
      status(file.name + ' · ' + Math.round((offset / file.size) * 100) + '%')
      await call(
        'file-part',
        {
          key,
          duration,
          artist,
          title: pieces.join(' — '),
          offset,
          chunk: await chunk(file.slice(offset, offset + part)),
        },
        token,
      )
    }
  } catch (e) {
    void call('file-drop', { key }, token).catch(() => {})
    throw e
  }
}
function db() {
  return new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open('sona.liked.v1', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('files')
    r.onsuccess = () => ok(r.result)
    r.onerror = no
  })
}
async function store<T>(job: (s: IDBObjectStore) => IDBRequest<T>) {
  const d = await db()
  try {
    return await new Promise<T>((ok, no) => {
      const tx = d.transaction('files', 'readwrite')
      const r = job(tx.objectStore('files'))
      tx.oncomplete = () => ok(r.result)
      tx.onabort = no
    })
  } finally {
    d.close()
  }
}
let wanted = new Set<string>()
const inflight = new Map<string, Promise<Blob>>()
function cacheKey(id: number) {
  return ownerKey() + '|' + catalog[id].remote!.key
}
export async function audioBlob(id: number) {
  const key = catalog[id].remote!.key,
    slot = cacheKey(id),
    token = useSession.getState().token
  if (wanted.has(slot)) {
    const hit = await store<Blob>((s) => s.get(slot)).catch(() => null)
    if (hit) return hit
  }
  const existing = inflight.get(slot)
  if (existing) return existing
  const job = (async () => {
    const parts: BlobPart[] = []
    for (let offset = 0; offset < 24 * 1024 ** 2; offset += part) {
      if (useSession.getState().token !== token) throw Error('session')
      const r = await call<{ chunk: string; more: boolean }>('file-read', { key, offset }, token)
      const b = bytes(r.chunk)
      if (!b.length || (r.more && b.length !== part)) throw Error('size')
      parts.push(b.buffer)
      if (!r.more) {
        const data = new Blob(parts)
        if (wanted.has(slot)) await store((s) => s.put(data, slot)).catch(() => {})
        return data
      }
    }
    throw Error('size')
  })().finally(() => inflight.delete(slot))
  inflight.set(slot, job)
  return job
}
let run = 0
export async function cacheLikes(ids: number[]) {
  const likes = ids.filter(own),
    prefix = ownerKey() + '|',
    order = ++run
  wanted = new Set(likes.map(cacheKey))
  const keys = await store((s) => s.getAllKeys())
  for (const k of keys)
    if (String(k).startsWith(prefix) && !wanted.has(String(k))) await store((s) => s.delete(k))
  for (const id of likes) {
    if (order !== run || !navigator.onLine) return
    await audioBlob(id).catch(() => null)
  }
}
export async function removeFile(id: number) {
  const key = catalog[id].remote!.key
  await call('file-drop', { key })
  await store((s) => s.delete(cacheKey(id))).catch(() => {})
}
