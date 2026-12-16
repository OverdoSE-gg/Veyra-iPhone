import { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { catalog } from '../store/catalog'
import { tr } from '../store/i18n'
import { useApp } from '../store/app'
import { browse, ingest } from '../store/service'
import { collect } from '../store/search'
import { matchSong } from '../store/match'
import { Selectable } from './LibraryTools'
import { useNearEnd } from '../hooks/useNearEnd'

const texts = new Map<string, string>()
const clean = (s: string) =>
  s
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\[[\d:.]+\]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
async function lookup(id: number) {
  const song = catalog[id],
    key = song.remote!.path
  if (texts.has(key)) return texts.get(key)!
  const v = await invoke<{ plain?: string; synced?: string }>('directory', {
    kind: 'lyrics',
    query: song.title,
    artist: song.artist,
  })
  const text = clean(v.plain || v.synced || '')
  if (texts.size >= 150) texts.delete(texts.keys().next().value!)
  texts.set(key, text)
  return text
}
export function FragmentSearch({ q }: { q: string }) {
  const [items, set] = useState<number[]>([]),
    [busy, wait] = useState(true),
    [page, next] = useState(0),
    [remote, hasRemote] = useState(true)
  const [ids] = useState(() => {
    const { favorites, recent, lists } = useApp.getState().prefs
    return [...new Set([...favorites, ...recent, ...lists.flatMap((l) => l.tracks)])].filter(
      (i) => catalog[i]?.remote && !catalog[i].remote!.path.startsWith('/sona-file/'),
    )
  })
  const more = remote || ids.length > (page + 1) * 10
  const end = useNearEnd(!busy && more && !!items.length, () => next((n) => n + 1), page)
  useEffect(() => {
    let valid = true
    wait(true)
    const timer = setTimeout(
      async () => {
        const fragment = clean(q)
        if (fragment.length < 3) {
          hasRemote(false)
          wait(false)
          return
        }
        const remoteRows = await invoke<{ title: string; artist: string }[]>('directory', {
          kind: 'fragment',
          query: q,
          artist: String(page + 1),
        }).catch(() => null)
        if (!valid) return
        hasRemote((remoteRows?.length || 0) >= 10)
        const [matches, local] = await Promise.all([
          collect(
            remoteRows || [],
            async (row) => {
              const song = matchSong(row, await browse('tracks', row.artist + ' ' + row.title))
              return song ? ingest([song]) : []
            },
            () => valid,
          ),
          collect(
            ids.slice(page * 10, page * 10 + 10),
            async (id) => ((await lookup(id)).includes(fragment) ? [id] : []),
            () => valid,
          ),
        ])
        if (valid) {
          set((prev) => [...new Set(prev.concat(matches, local))])
          wait(false)
        }
      },
      page ? 0 : 520,
    )
    return () => {
      valid = false
      clearTimeout(timer)
    }
  }, [q, ids, page])
  return (
    <section className="cloud">
      {!remote && <small>{tr('По текстам из медиатеки и истории')}</small>}
      {!!items.length && <Selectable ids={items} showPlay />}
      {busy ? (
        <div className="sc-pending" />
      ) : clean(q).length < 3 ? (
        <p>{tr('Введите хотя бы три символа')}</p>
      ) : (
        <>
          {!items.length && <p>{tr('Нет совпадений')}</p>}
          {more && (
            <button className="secondary-btn" ref={end} onClick={() => next(page + 1)}>
              {tr('Показать ещё')}
            </button>
          )}
        </>
      )}
    </section>
  )
}
