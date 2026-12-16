import { tr } from '../store/i18n'
import { Heart, History, Plus, ChevronRight } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Cover, Empty, Section, PlayGlyph } from '../components/ui'
import { all, catalog, countLabel, trends } from '../store/catalog'
import { useApp } from '../store/app'
import { FindMore, Manage, Selectable } from '../components/LibraryTools'
import { useCloud } from '../store/service'
import { playList } from '../store/player'
import { Uploads } from '../components/Uploads'
import { Genres, Selection } from './Home'

function PlaylistGrid({ query = '' }: { query?: string }) {
  const lists = useApp((s) => s.prefs.lists)
  return (
    <div className="playlist-grid">
      {lists
        .filter((l) => l.name.toLowerCase().includes(query))
        .map((list) => (
          <Link key={list.id} to={'/playlists/' + list.id}>
            <Cover cover={list.cover ?? catalog[list.tracks[0]]?.cover} />
            <span className="metadata">
              <b>{list.name}</b>
              <small>{countLabel(list.tracks.length)}</small>
            </span>
            <ChevronRight size={18} />
          </Link>
        ))}
    </div>
  )
}

export function Library({ onlyLists = false }: { onlyLists?: boolean }) {
  const {
    prefs: { favorites, recent },
    open,
  } = useApp()
  return (
    <>
      {!onlyLists && <h1>{tr('Медиатека')}</h1>}
      {!onlyLists && (
        <div className="playlist-grid quick-links">
          <Link to="/favorites">
            <Heart />
            <span className="metadata">
              <b>{tr('Любимые треки')}</b>
              <small>{countLabel(favorites.length)}</small>
            </span>
            <ChevronRight />
          </Link>
          <Link to="/history">
            <History />
            <span className="metadata">
              <b>{tr('История')}</b>
              <small>{countLabel(recent.length)}</small>
            </span>
            <ChevronRight />
          </Link>
        </div>
      )}
      <div className="list-title flex flex-wrap items-center justify-between gap-4">
        {onlyLists ? <h1>{tr('Плейлисты')}</h1> : <h2>{tr('Плейлисты')}</h2>}
        <button className="secondary-btn" onClick={() => open({ kind: 'add' })}>
          <Plus size={18} />
          {tr('Создать плейлист')}
        </button>
      </div>
      {useApp.getState().prefs.lists.length === 0 && (
        <div className="quiet">
          <i className="chalk7" aria-hidden="true" style={{ maskImage: 'url(/chalk/disc.png)' }} />
          <b>{tr('Здесь появятся ваши плейлисты')}</b>
          <p>{tr('')}</p>
          <button className="accent" onClick={() => open({ kind: 'import' })}>
            {tr('Перенести плейлист')}
          </button>
        </div>
      )}
      <PlaylistGrid />
      <Uploads />
    </>
  )
}
export function Collection({
  kind,
}: {
  kind: 'history' | 'favorites' | 'playlist' | 'genre' | 'trends'
}) {
  const { id } = useParams()
  const { recent, favorites, lists } = useApp((s) => s.prefs)
  const list = lists.find((l) => l.id === id)
  const [name, ids]: [string, number[]] = {
    favorites: [tr('Любимые треки'), favorites],
    history: [tr('История'), recent],
    playlist: [list?.name ?? tr('Плейлист'), list?.tracks ?? []],
    genre: [id ? tr(id) : tr('Жанр'), all.filter((i) => catalog[i].genre === id)],
    trends: [tr('Вам может понравиться'), trends],
  }[kind] as [string, number[]]
  return (
    <>
      <div className="collection-title flex items-center justify-between flex-wrap gap-4">
        <h1>{name}</h1>
        {ids.length > 0 && kind !== 'genre' && kind !== 'trends' && (
          <button className="primary" onClick={() => playList(ids, ids[0], false, list?.id)}>
            <PlayGlyph />
            {tr('Слушать')}
          </button>
        )}
      </div>
      {list && <Manage key={list.id} list={list} />}
      {(kind === 'genre' || kind === 'trends') && (
        <>
          <Selection
            full
            genre={
              kind === 'genre'
                ? { Электроника: 'electronic', Инди: 'indie', Поп: 'pop', 'Хип-хоп': 'hip hop' }[
                    id!
                  ] || id
                : undefined
            }
          />
        </>
      )}
      {(kind === 'genre' || kind === 'trends') &&
      useApp.getState().prefs.online ? null : ids.length > 0 ? (
        <Selectable ids={ids} listId={list?.id} />
      ) : (
        <Empty
          title={tr('Здесь пока тихо')}
          text={
            kind === 'favorites'
              ? tr('Нажмите на сердце рядом с треком, чтобы сохранить его.')
              : tr('Добавьте трек через меню «Ещё» рядом с его названием.')
          }
        />
      )}
    </>
  )
}

export function SearchPage() {
  const [params] = useSearchParams()
  const cloud = useCloud((s) => s.available)
  const online = useApp((s) => s.prefs.online)
  const q = (params.get('q') ?? '').toLowerCase().trim()
  const lists = useApp((s) => s.prefs.lists)
  const found = lists.some((l) => l.name.toLowerCase().includes(q))
  const ids = all.filter((i) =>
    [catalog[i].title, catalog[i].artist, catalog[i].genre].some((v) =>
      v.toLowerCase().includes(q),
    ),
  )
  return (
    <>
      <h1>{q ? tr('Результаты поиска') : tr('Поиск')}</h1>
      <FindMore
        key={String(params.get('q')?.trim().startsWith('@') ?? false)}
        query={params.get('q') ?? ''}
      />
      {!q && cloud && online && (
        <p className="secondary mt-4">{tr('Введите название или вставьте ссылку.')}</p>
      )}
      {!q && (
        <>
          <Genres />
          <Selection />
        </>
      )}
      {q && found && (
        <Section title={tr('Плейлисты')}>
          <PlaylistGrid query={q} />
        </Section>
      )}
      {ids.length > 0 && (!online || !!q) ? (
        <Section title={q ? tr('Ещё треки') : tr('Случайная подборка')}>
          <Selectable ids={ids} />
        </Section>
      ) : (
        !found &&
        !(cloud && online) && (
          <div className="empty">
            <span>
              <i className="disc6" aria-hidden="true" />
            </span>
            <h2>{tr('Ничего не найдено')}</h2>
            <p>{tr('Проверьте название или попробуйте другой запрос в демокаталоге.')}</p>
          </div>
        )
      )}
    </>
  )
}
