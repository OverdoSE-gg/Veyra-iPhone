import { Artwork } from './Artwork'
import { tr } from '../store/i18n'
import { useEffect, useState, useRef } from 'react'
import { ChevronLeft } from 'lucide-react'
import { browse, useCloud, ingest } from '../store/service'
import { catalog, type Remote } from '../store/catalog'
import { useApp } from '../store/app'
import { Selectable } from './LibraryTools'
import { byMatch, distinct, expandTracks, fold } from '../store/discovery'
import { useNearEnd } from '../hooks/useNearEnd'

import { combined, albumsFor, moreReleases } from '../store/search'
type Group = 'albums' | 'tracks' | 'users' | 'playlists'
export function CloudSearch({ query, kind }: { query: string; kind: Group }) {
  const { api, available } = useCloud()
  const online = useApp((s) => s.prefs.online)
  const open = useApp((s) => s.open)
  const [filter, filterBy] = useState('')
  const [selected, select] = useState<Remote>()
  const [result, show] = useState<Remote[]>([])
  const [ids, setIds] = useState<number[]>([])
  const [pending, busy] = useState(true),
    [error, warn] = useState('')
  const [hasNext, setHasNext] = useState(false)
  const [page, more] = useState(0),
    [reload, retry] = useState(0)
  useEffect(() => {
    const resume = () => retry((n) => n + 1)
    window.addEventListener('online', resume)
    return () => window.removeEventListener('online', resume)
  }, [])
  const [visible, reveal] = useState(25)
  const checked = useRef(new Set<string>())
  const loaded = useRef(new Set<string>())
  const hidden = Math.max(ids.length, result.length) > visible
  const next = () => (hidden ? reveal((v) => v + 25) : more((n) => n + 1))
  const end = useNearEnd((hidden || hasNext) && !pending && !error, next, page + visible)
  useEffect(() => {
    reveal(25)
  }, [query, selected])
  const q = query.trim()
  const direct = /^https:\/\/soundcloud\.com\/(?:[\w-]+)(?:\/(?:sets\/)?[\w-]+)?\/?$/.test(
    q.split('?')[0],
  )
  useEffect(() => {
    select(undefined)
    filterBy('')
    more(0)
  }, [q])
  useEffect(() => {
    if (!online || !available || !q) return
    let valid = true
    busy(true)
    warn('')
    if (page === 0) {
      show([])
      setIds([])
      setHasNext(false)
      checked.current.clear()
      loaded.current.clear()
    }
    const id = setTimeout(
      async () => {
        try {
          let action: string = selected ? (kind === 'users' ? 'artist' : 'playlist') : kind,
            term = selected?.key ?? q
          if (direct) {
            term = new URL(q).pathname.replace(/\/$/, '')
            action = term.includes('/sets/')
              ? 'playlist'
              : term.split('/').length === 2
                ? 'artist'
                : 'track'
          }
          const expand = action === 'tracks' && !page && term.length >= 3
          let publicMore = false
          const fast =
            expand && /\s/.test(term)
              ? Promise.all(
                  [...new Set([term.split(/\s/)[0], term.split(/\s+(?:—|–|-)\s+/).at(-1)!])].map(
                    (x) => browse('tracks', x).catch(() => []),
                  ),
                ).then((groups) =>
                  groups.flat().filter((x) =>
                    term
                      .split(/\s+/)
                      .map(fold)
                      .every((w) => fold(x.artist + x.title).includes(w)),
                  ),
                )
              : null
          const extra = expand
            ? Promise.all([
                !api ? expandTracks(term, browse, () => valid) : [],
                combined(term, browse, () => valid),
              ])
                .then((g) => g.flat())
                .catch(() => [])
            : action === 'artist' && !api
              ? browse('popular', term).catch(() => [])
              : null
          let initial: Remote[] = []
          if (action === 'albums') {
            const batch = await albumsFor(term, () => valid, page * 25)
            initial = batch.rows
            publicMore = api && batch.more
          } else if (page && !api) {
            const batch = await moreReleases(term, checked.current, () => valid)
            initial = batch.rows
            publicMore = batch.more
          } else {
            try {
              initial = await browse(action, term, page * 25)
            } catch (err) {
              if (!extra) throw err
              initial = await extra
              if (!initial.length) throw err
            }
            publicMore = api
              ? !selected && !direct && initial.length === 25
              : expand && !term.includes(' ')
          }
          if (!valid) return
          const songs = kind === 'tracks' || selected || direct
          const publish = (data: Remote[]) => {
            if (!valid) return
            const rows =
              action === 'tracks' || action === 'users' ? byMatch(data, term) : distinct(data)
            const added = rows.filter((x) => !loaded.current.has(x.path))
            if (page && !added.length && api) publicMore = false
            added.forEach((x) => loaded.current.add(x.path))
            if (songs) {
              const values = ingest(rows)
              setIds((prev) => (page ? [...new Set(prev.concat(values))] : values))
            }
            show((prev) => (page ? distinct(prev.concat(rows)) : rows))
            setHasNext(publicMore)
          }
          publish(initial)
          if (fast) {
            const quick = await fast
            if (!valid) return
            if (quick.length) {
              initial = initial.concat(quick)
              publish(initial)
            }
          }
          if (extra) {
            let rows = initial.concat(await extra)
            if (!valid) return
            if (expand && !rows.length && term.length > 4)
              rows = await browse('tracks', term.slice(0, -1).trim()).catch(() => [])
            publish(rows)
          }
        } catch (err) {
          if (valid) warn(String(err))
        } finally {
          if (valid) busy(false)
        }
      },
      selected ? 0 : 420,
    )
    return () => {
      valid = false
      clearTimeout(id)
    }
  }, [q, kind, selected, page, api, online, available, reload, direct])
  if (!available || !online || !q) return null
  return (
    <section className="cloud">
      {selected && (
        <button
          className="secondary-btn"
          onClick={() => {
            select(undefined)
            more(0)
            filterBy('')
          }}
        >
          <ChevronLeft size={16} />
          {tr('Назад')}
        </button>
      )}

      {ids.length > 0 && (
        <>
          {((selected && kind !== 'users') || (direct && q.includes('/sets/'))) && (
            <button
              className="accent mb-4"
              onClick={() => open({ kind: 'import', path: selected?.path || new URL(q).pathname })}
            >
              {tr('Перенести плейлист')}
            </button>
          )}
          {selected && kind === 'users' && (
            <>
              <h2>{selected.title}</h2>
              <input
                className="text-field"
                placeholder={tr('Поиск у артиста')}
                value={filter}
                onChange={(e) => filterBy(e.target.value)}
              />
            </>
          )}
          <Selectable
            showPlay
            key={q + kind}
            ids={ids
              .slice(0, visible)
              .filter(
                (i) =>
                  !selected ||
                  kind !== 'users' ||
                  catalog[i].title.toLowerCase().includes(filter.toLowerCase()),
              )}
          />
        </>
      )}
      {kind !== 'tracks' &&
        !selected &&
        !direct &&
        result.slice(0, visible).map((v, i) => (
          <button
            className="action"
            key={i}
            onClick={() => {
              more(0)
              select(v)
            }}
          >
            <Artwork track={v} className={kind === 'users' ? 'personArt' : 'mixArt'} />
            <span className="metadata">
              <b>{v.title}</b>
              <small>{v.artist}</small>
            </span>
          </button>
        ))}
      {pending ? (
        <div className="sc-pending" role="status" aria-label={tr('Ищу в SoundCloud')} />
      ) : error ? (
        <div role="alert" className="mt-4">
          {error}{' '}
          <button className="accent" onClick={() => retry(reload + 1)}>
            {tr('Повторить')}
          </button>
        </div>
      ) : !result.length && !hasNext ? (
        <p className="secondary mt-3">{tr('По запросу ничего не найдено')}</p>
      ) : (
        (hidden || hasNext) && (
          <button ref={end} className="secondary-btn" onClick={next}>
            {tr('Показать ещё')}
          </button>
        )
      )}
    </section>
  )
}
