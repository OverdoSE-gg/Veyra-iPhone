import { tr } from '../store/i18n'
import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Trash2, PenLine, ListChecks, Play, Globe, Lock, Check, Plus } from 'lucide-react'
import { invoke } from '@tauri-apps/api/core'
import { api, useSession, hasNative } from '../store/account'
import { useApp } from '../store/app'
import { catalog, register, type Remote } from '../store/catalog'
import type { Preferences } from '../store/persistence'
import { Artwork } from './Artwork'
import { Cover, TrackList, IconButton } from './ui'
import { playList } from '../store/player'
type Playlist = Preferences['lists'][number]
export function Manage({ list }: { list: Playlist }) {
  const [mode, set] = useState(''),
    [title, rename] = useState(list.name)
  const { prefs, update, notify } = useApp(),
    go = useNavigate()
  const signed = useSession((s) => !!s.token)
  function apply(changes: Partial<Playlist>) {
    update({ lists: prefs.lists.map((l) => (l.id === list.id ? { ...l, ...changes } : l)) })
    set('')
  }
  return (
    <div className="manage">
      <div className="flex items-center gap-2 flex-wrap">
        <IconButton
          label={tr('Переименовать плейлист')}
          onClick={() => {
            set('name')
            rename(list.name)
          }}
        >
          <PenLine />
        </IconButton>
        <IconButton label={tr('Удалить плейлист')} onClick={() => set('delete')}>
          <Trash2 />
        </IconButton>
        <button
          className="scope"
          onClick={() => {
            if (!signed) {
              notify(tr('Войдите через профиль, чтобы открыть доступ'))
              return
            }
            if (list.shared) apply({ shared: false })
            else set('share')
          }}
        >
          {signed && list.shared ? <Globe /> : <Lock />}
          {signed && list.shared ? tr('Доступен по нику') : tr('Только я')}
        </button>
      </div>
      {mode === 'name' && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!title.trim()) return
            if (
              prefs.lists.some(
                (l) => l.id !== list.id && l.name.toLowerCase() === title.trim().toLowerCase(),
              )
            )
              return notify(tr('Имя занято. Выберите другое.'))
            apply({ name: title.trim() })
          }}
        >
          <input
            className="text-field"
            aria-label={tr('Новое название')}
            value={title}
            maxLength={60}
            autoFocus
            onChange={(e) => rename(e.target.value)}
          />
          <button className="accent">{tr('Сохранить')}</button>
        </form>
      )}
      {mode === 'delete' && (
        <div>
          <p>{tr('Удалить плейлист? Треки останутся в избранном и истории.')}</p>
          <button
            className="accent"
            onClick={() => {
              const listens = { ...prefs.listens }
              delete listens[list.id]
              update({ lists: prefs.lists.filter((l) => l.id !== list.id), listens })
              go('/playlists', { replace: true })
            }}
          >
            {tr('Удалить')}
          </button>
        </div>
      )}
      {mode === 'share' && (
        <div>
          <p>{tr('Любой сможет найти плейлист по вашему нику и сохранить копию.')}</p>
          <button className="accent" onClick={() => apply({ shared: true })}>
            {tr('Открыть доступ')}
          </button>
        </div>
      )}
      {mode && <button onClick={() => set('')}>{tr('Отмена')}</button>}
    </div>
  )
}
export function Selectable({
  ids,
  showPlay,
  listId,
  select,
}: {
  ids: number[]
  showPlay?: boolean
  listId?: string
  select?: (n: number) => void
}) {
  const [choice, mark] = useState<number[] | null>(null),
    [dest, pick] = useState(''),
    [name, change] = useState('')
  const {
    prefs: { lists },
    update,
    notify,
  } = useApp()
  const selected = new Set(choice || [])
  const add = () => {
    if (!choice?.length) return
    const target = lists.find((l) => l.id === dest)
    const tracks = Array.from(new Set([...(target?.tracks || []), ...choice]))
    if (tracks.length > 3000) return notify(tr('В плейлисте уже 3000 треков'))
    if (target) update({ lists: lists.map((l) => (l.id === dest ? { ...l, tracks } : l)) })
    else {
      if (!name.trim() || lists.some((l) => l.name.toLowerCase() === name.trim().toLowerCase()))
        return notify(tr('Введите уникальное название'))
      if (lists.length >= 120) return notify(tr('Достигнут лимит плейлистов'))
      update({ lists: [{ id: crypto.randomUUID(), name: name.trim(), tracks }, ...lists] })
    }
    mark(null)
    notify(tr('Треки добавлены'))
  }
  return (
    <>
      <div className={choice ? 'select-tool selecting' : 'select-tool'}>
        {showPlay && !choice && (
          <button disabled={!ids.length} className="quickPlay" onClick={() => playList(ids)}>
            <Play size={15} fill="currentColor" />
            {tr('Слушать всё')}
          </button>
        )}
        <button
          onClick={() => {
            mark(choice ? null : [])
            pick(lists.find((l) => l.id !== listId)?.id || '')
            change('')
          }}
        >
          <ListChecks size={18} />
          {choice ? tr('Отмена') : tr('Выбрать треки')}
        </button>
        {choice && (
          <>
            <button onClick={() => mark(choice.length === ids.length ? [] : ids)}>
              {choice.length === ids.length ? tr('Снять выбор') : tr('Выбрать все')}
            </button>
            <select
              aria-label={tr('Куда добавить')}
              value={dest}
              onChange={(e) => pick(e.target.value)}
            >
              {lists
                .filter((l) => l.id !== listId)
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              <option value="">{tr('Новый плейлист')}</option>
            </select>
            {!dest && (
              <input
                maxLength={60}
                placeholder={tr('Название')}
                aria-label={tr('Название')}
                value={name}
                onChange={(e) => change(e.target.value)}
              />
            )}
            <button className="accent" disabled={!choice.length} onClick={add}>
              <Plus size={16} />
              {tr('Добавить ·')}
              {choice.length}
            </button>
            {listId && (
              <button
                disabled={!choice.length}
                onClick={() => {
                  update({
                    lists: lists.map((l) =>
                      l.id === listId
                        ? { ...l, tracks: l.tracks.filter((i) => !selected.has(i)) }
                        : l,
                    ),
                  })
                  mark(null)
                }}
              >
                {tr('Убрать из списка')}
              </button>
            )}
          </>
        )}
      </div>
      {choice ? (
        ids.map((id) => (
          <button
            key={id}
            className="multi-row"
            aria-pressed={selected.has(id)}
            onClick={() =>
              mark(selected.has(id) ? choice.filter((i) => i !== id) : [...choice, id])
            }
          >
            <span>{selected.has(id) && <Check size={15} />}</span>
            <Cover cover={catalog[id].cover} />
            <div className="metadata">
              <b>{catalog[id].title}</b>
              <small>{catalog[id].artist}</small>
            </div>
          </button>
        ))
      ) : (
        <TrackList ids={ids} listId={listId} select={select} />
      )}
    </>
  )
}

import { FragmentSearch } from './FragmentSearch'
import { CloudSearch as SearchResults } from './SoundCloud'
import { serviceIssue, yandex } from '../store/match'
type Public = { cover?: Remote | number; title: string; nick: string; amount: number; pid: string }
type Ym = { link: string; title: string; artist: string; amount: number; image?: string }
function YCover({ image }: { image?: string }) {
  const [src, set] = useState('')
  useEffect(() => {
    if (!image) return
    let live = true,
      url = ''
    invoke<ArrayBuffer>('playlist_image', { image })
      .then((r) => {
        if (live) {
          url = URL.createObjectURL(new Blob([r]))
          set(url)
        }
      })
      .catch(() => {})
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [image])
  return src ? (
    <img alt="" src={src} className="cover mixArt" />
  ) : (
    <i className="disc6" aria-hidden="true" />
  )
}
export function FindMore({ query }: { query: string }) {
  const { prefs, notify, open } = useApp()
  const [kind, choose] = useState<'tracks' | 'users' | 'playlists' | 'albums' | 'lyrics'>(
    query.startsWith('@') || yandex(query) ? 'playlists' : 'tracks',
  )
  const q = query.trim().replace(/^@/, '')
  if (!prefs.online || !hasNative || !q) return null
  if (yandex(q))
    return (
      <button className="action" onClick={() => open({ kind: 'import', path: q })}>
        {tr('Перенести из Яндекс Музыки')}
      </button>
    )
  return (
    <>
      {!q.startsWith('https://') && (
        <div className="sources">
          {(['tracks', 'users', 'albums', 'playlists', 'lyrics'] as const).map((k, i) => (
            <button key={k} aria-pressed={kind === k} onClick={() => choose(k)}>
              {[tr('Треки'), tr('Артисты'), tr('Альбомы'), tr('Плейлисты'), tr('По тексту')][i]}
            </button>
          ))}
        </div>
      )}
      {kind === 'lyrics' ? (
        <FragmentSearch key={q} q={q} />
      ) : kind === 'playlists' ? (
        <Lists key={q} q={q} notify={notify} />
      ) : (
        <SearchResults key={kind + q} kind={kind} query={query} />
      )}
    </>
  )
}
function Lists({ q, notify }: { q: string; notify: (msg: string) => void }) {
  const [lists, found] = useState<Public[]>(),
    [ym, show] = useState<Ym[]>(),
    [songs, select] = useState<number[]>([]),
    [error, say] = useState(''),
    [localErr, warn] = useState('')
  const open = useApp((s) => s.open)
  useEffect(() => {
    let live = true
    const timer = setTimeout(() => {
      api<{ rows: Public[] }>('search', { query: q })
        .then((r) => {
          if (live) found(r.rows || [])
        })
        .catch((e) => {
          if (live) warn(e.message)
        })
      invoke<Ym[]>('directory', { kind: 'lists', query: q, artist: '' })
        .then((r) => {
          if (live) show(r || [])
        })
        .catch((e) => {
          if (live) say(serviceIssue(e))
        })
    }, 420)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [q])
  return (
    <div className="resultGroups">
      <h2>Veyra</h2>
      {localErr ||
        (!lists ? (
          <div className="sc-pending" />
        ) : !lists.length ? (
          tr('Нет совпадений')
        ) : (
          lists.map((l) => (
            <button
              className="action"
              key={l.nick + l.pid}
              onClick={async () => {
                try {
                  const r = await api<{ items: (Remote | number)[] }>('playlist', {
                    query: l.nick,
                    pid: l.pid,
                  })
                  select(
                    r.items
                      .map((t) => (typeof t === 'number' ? t : register(t)))
                      .filter((i) => !!catalog[i]),
                  )
                } catch (e) {
                  notify((e as Error).message)
                }
              }}
            >
              {typeof l.cover === 'number' && catalog[l.cover] ? (
                <Cover cover={catalog[l.cover].cover} />
              ) : l.cover && typeof l.cover === 'object' ? (
                <Artwork track={l.cover} className="mixArt" />
              ) : (
                <i className="disc6" aria-hidden="true" />
              )}
              <span className="metadata">
                <b>{l.title}</b>
                <small>
                  @{l.nick} · {l.amount}
                </small>
              </span>
            </button>
          ))
        ))}
      {!!songs.length && <Selectable ids={songs} />}
      <h2>SoundCloud</h2>
      <SearchResults query={q} kind="playlists" />
      <h2>{tr('Яндекс Музыка')}</h2>
      {error ||
        (!ym ? (
          <div className="sc-pending" />
        ) : !ym.length ? (
          tr('Нет совпадений')
        ) : (
          ym.map((l) => (
            <button
              className="action"
              key={l.link}
              onClick={() => open({ kind: 'import', path: l.link })}
            >
              <YCover image={l.image} />
              <span className="metadata">
                <b>{l.title}</b>
                <small>
                  {l.artist} · {l.amount}
                </small>
              </span>
            </button>
          ))
        ))}
    </div>
  )
}
