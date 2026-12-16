import { Lyrics } from './Lyrics'
import { own } from '../store/files'
import { Hours } from './Community'
import { tr } from '../store/i18n'
import { Account } from './Account'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ThumbsDown, X, Check, Plus, Settings, Heart, AudioLines, ListMusic } from 'lucide-react'
import { useApp, type Panel } from '../store/app'
import { catalog } from '../store/catalog'
import { usePlayback, dislike, jump, playNext } from '../store/player'
import { ProfileEditor } from './Profile'
import { ImportList } from './Import'
import { BigPlayer } from './Player'
import { Cover, IconButton, TrackRow } from './ui'

function AddList() {
  const open = useApp((s) => s.open)
  return (
    <>
      <button className="action" onClick={() => open({ kind: 'new' })}>
        <Plus /> {tr('Создать плейлист')}
      </button>
      <button className="action" onClick={() => open({ kind: 'import' })}>
        <ListMusic /> {tr('Перенести плейлист')}
      </button>
    </>
  )
}
function NewList({ track }: { track?: number }) {
  const [name, set] = useState('')
  const {
    open,
    update,
    prefs: { lists },
    notify,
  } = useApp()
  const go = useNavigate()
  const exists = lists.some((l) => l.name.toLowerCase() === name.trim().toLowerCase())
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (exists || !name.trim()) return
        if (lists.length >= 120) {
          open(null)
          notify(tr('Доступно до 120 плейлистов'))
          return
        }
        const id = crypto.randomUUID?.() ?? Date.now().toString(36)
        update({
          lists: [{ id, name: name.trim(), tracks: track === undefined ? [] : [track] }, ...lists],
        })
        open(null)
        go('/playlists/' + id)
      }}
    >
      <label htmlFor="playlist-name">{tr('Название')}</label>
      <input
        id="playlist-name"
        autoFocus
        placeholder={tr('Мой плейлист')}
        className="text-field"
        required
        maxLength={60}
        value={name}
        onChange={(e) => set(e.target.value)}
      />
      {exists && <p className="secondary mb-4">{tr('Такой плейлист уже есть')}</p>}
      <button className="primary w-full" disabled={!name.trim() || exists}>
        {tr('Создать')}
      </button>
    </form>
  )
}
function membership(id: number, listId: string) {
  const { prefs, open, update, notify } = useApp.getState()
  const list = prefs.lists.find((l) => l.id === listId)!
  const has = list.tracks.includes(id)
  if (!has && list.tracks.length >= 3000) {
    open(null)
    notify(tr('В плейлисте уже 3000 треков'))
    return
  }
  update({
    lists: prefs.lists.map((l) =>
      l.id === listId
        ? { ...l, tracks: has ? l.tracks.filter((i) => i !== id) : [...l.tracks, id] }
        : l,
    ),
  })
  open(null)
  if (!useApp.getState().toast.startsWith('Открыт значок'))
    notify((has ? tr('Убрано из «') : tr('Добавлено в «')) + list.name + '»')
}
function Choose({ id }: { id: number }) {
  const {
    prefs: { lists },
    open,
  } = useApp()
  return (
    <>
      {lists.map((list) => (
        <button
          className="action"
          key={list.id}
          aria-pressed={list.tracks.includes(id)}
          onClick={() => membership(id, list.id)}
        >
          <Cover cover={list.cover ?? catalog[list.tracks[0]]?.cover} />
          <span className="truncate">{list.name}</span>
          {list.tracks.includes(id) && <Check className="ml-auto accent" />}
        </button>
      ))}
      <button className="action" onClick={() => open({ kind: 'new', track: id })}>
        <Plus />
        {tr('Создать плейлист')}
      </button>
    </>
  )
}
function Options({ id }: { id: number }) {
  const {
    open,
    prefs: { lists, favorites },
    toggleLike,
  } = useApp()
  const liked = favorites.includes(id)
  const current = usePlayback((s) => s.id)
  const inWave = usePlayback((s) => s.wave)
  const track = catalog[id]
  return (
    <>
      <button
        className="action"
        onClick={() => {
          if (!lists.length) open({ kind: 'new', track: id })
          else if (lists.length === 1) membership(id, lists[0].id)
          else open({ kind: 'choose', id })
        }}
      >
        <Plus />
        {lists.length === 1 && lists[0].tracks.includes(id)
          ? tr('Убрать из плейлиста')
          : tr('Добавить в плейлист')}
      </button>
      <button className="action" onClick={() => toggleLike(id)}>
        <Heart className={liked ? 'accent' : ''} fill={liked ? 'currentColor' : 'none'} />
        {liked ? tr('Убрать из любимых') : tr('Добавить в любимые')}
      </button>
      <button
        className="action"
        onClick={() => {
          if (current === id) {
            open(null)
            dislike()
            return
          }
          const { prefs, update } = useApp.getState()
          update({
            favorites: prefs.favorites.filter((t) => t !== id),
            dislikes: [id, ...prefs.dislikes.filter((t) => t !== id)].slice(0, 500),
          })
          open(null)
        }}
      >
        <ThumbsDown />
        {tr('Не интересно')}
      </button>
      {current !== id && (!inWave || !!track.remote === !!catalog[current].remote) && (
        <button
          className="action"
          onClick={() => {
            playNext(id)
            open(null)
          }}
        >
          <ListMusic />
          {tr('Играть следующим')}
        </button>
      )}
      <button className="action" onClick={() => open({ kind: 'lyrics', id })}>
        <AudioLines />
        {tr('Текст песни')}
      </button>
      {track.remote && !own(id) && (
        <button
          className="action"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText('https://soundcloud.com' + track.remote!.path)
              open(null)
              useApp.getState().notify(tr('Ссылка скопирована'))
            } catch {
              useApp.getState().notify(tr('Не удалось скопировать ссылку'))
            }
          }}
        >
          <AudioLines />
          {tr('Скопировать ссылку SoundCloud')}
        </button>
      )}
    </>
  )
}
function Profile() {
  return (
    <>
      <Link className="v-social" to="/friends" onClick={() => useApp.getState().open(null)}>
        {tr('Друзья')}
      </Link>
      <ProfileEditor />
      <div className="accountFoot">
        <Hours />
      </div>
      <Account />
    </>
  )
}
export function Panels({ panel }: { panel: Panel }) {
  const go = useNavigate()
  const { queue, wave } = usePlayback()
  const ref = useRef<HTMLDialogElement>(null)
  const open = useApp((s) => s.open)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    if (panel.kind === 'new') dialog.querySelector('input')?.focus()
    return () => dialog.close()
  }, [panel])
  const title =
    panel.kind === 'options'
      ? catalog[panel.id].title
      : {
          lyrics: tr('Текст песни'),
          queue: tr('Очередь'),
          new: tr('Новый плейлист'),
          choose: tr('Выберите плейлист'),
          add: tr('Новый плейлист'),
          import: tr('Перенос музыки'),
          profile: tr('Профиль'),
          player: wave ? tr('Моя волна') : tr('Сейчас играет'),
        }[panel.kind]
  return (
    <dialog
      ref={ref}
      aria-labelledby="sheet-title"
      className={'sheet sheet-' + panel.kind}
      onCancel={(e) => {
        e.preventDefault()
        open(null)
      }}
      onClick={(e) => {
        if (e.target === ref.current) open(null)
      }}
    >
      <div className="sheet-inner">
        <div className="sheet-head flex items-center gap-4 justify-between">
          {panel.kind === 'profile' && (
            <IconButton
              label={tr('Настройки')}
              onClick={() => {
                open(null)
                go('/settings')
              }}
            >
              <Settings />
            </IconButton>
          )}
          <h2 id="sheet-title" className="truncate">
            {title}
          </h2>
          <IconButton label={tr('Закрыть')} onClick={() => open(null)}>
            <X />
          </IconButton>
        </div>
        {panel.kind === 'add' && <AddList />}
        {panel.kind === 'import' && <ImportList path={panel.path} />}
        {panel.kind === 'choose' && <Choose id={panel.id} />}
        {panel.kind === 'profile' && <Profile />}
        {panel.kind === 'new' && <NewList track={panel.track} />}
        {panel.kind === 'options' && <Options id={panel.id} />}
        {panel.kind === 'lyrics' && <Lyrics id={panel.id} />}
        {panel.kind === 'player' && <BigPlayer />}
        {panel.kind === 'queue' &&
          queue.map((id) => (
            <TrackRow key={id} id={id} ids={queue} options={false} select={jump} />
          ))}
      </div>
    </dialog>
  )
}
