import { useState } from 'react'
import { ChevronRight, Plus, Users, UserRound, Search, Library, House } from 'lucide-react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { tr } from '../store/i18n'
import { useApp } from '../store/app'
import { all, catalog, countLabel } from '../store/catalog'
import { Cover, IconButton, TrackList } from '../components/ui'
import { Uploads } from '../components/Uploads'
import { pick } from '../store/player'
import { rejected } from '../store/wave'

export function Tabs() {
  const open = useApp((s) => s.open)
  const path = useLocation().pathname
  const library = ['/library', '/favorites', '/history', '/playlists'].some((a) =>
    path.startsWith(a),
  )
  return (
    <nav className="v-tabs v-frost" aria-label={tr('Мобильная навигация')}>
      <NavLink to="/">
        <House />
        {tr('Главная')}
      </NavLink>
      <NavLink to="/search">
        <Search />
        {tr('Поиск')}
      </NavLink>
      <Link to="/library" className={library ? 'active' : ''}>
        <Library />
        {tr('Медиатека')}
      </Link>
      <button onClick={() => open({ kind: 'profile' })}>
        <UserRound />
        {tr('Профиль')}
      </button>
    </nav>
  )
}
export function Rail({ ids, select }: { ids: number[]; select?: (id: number) => void }) {
  return (
    <div className="v-rail">
      {ids.map((id) => {
        const t = catalog[id]
        return (
          <button key={id} onClick={() => (select ? select(id) : pick(id, ids))}>
            <Cover cover={t.cover} />
            <b>{t.title}</b>
            <small>{t.artist}</small>
          </button>
        )
      })}
    </div>
  )
}
export function OnDevice() {
  const p = useApp((s) => s.prefs)
  const hidden = rejected(p)
  const ids = all.filter((i) => !hidden(i))
  return (
    <>
      <section className="shelf">
        <Link className="v-heading" to="/trends">
          <h2>{tr('Вам понравится')}</h2>
          <ChevronRight />
        </Link>
        <Rail ids={ids.slice(0, 6)} />
      </section>
      <section className="shelf">
        <Link className="v-heading" to="/library">
          <h2>{tr('Плейлисты для вас')}</h2>
          <ChevronRight />
        </Link>
        <div className="v-rail">
          {[tr('До рассвета'), tr('Вечерний город')].map((title, i) => {
            const mix = ids.filter((_, j) => j % 2 === i)
            return (
              <button key={title} disabled={!mix.length} onClick={() => pick(mix[0], mix)}>
                <Cover cover={103 + i} />
                <b>{title}</b>
              </button>
            )
          })}
        </div>
      </section>
    </>
  )
}

export function PocketLibrary() {
  const {
    prefs: { lists, favorites, recent },
    open,
  } = useApp()
  const [tab, select] = useState(0)
  const ids = [...new Set([...favorites, ...recent, ...lists.flatMap((l) => l.tracks)])]
  const artists = [...new Set(ids.map((i) => catalog[i].artist))]
  return (
    <>
      <div className="v-heading">
        <h1>{tr('Медиатека')}</h1>
        <IconButton
          className="v-frost"
          label={tr('Создать плейлист')}
          onClick={() => open({ kind: 'add' })}
        >
          <Plus />
        </IconButton>
      </div>
      <div className="v-filter v-frost">
        {['Плейлисты', 'Треки', 'Артисты'].map((s, i) => (
          <button key={s} onClick={() => select(i)} aria-pressed={tab === i}>
            {tr(s)}
          </button>
        ))}
      </div>
      {tab === 0 ? (
        <div className="v-library">
          <Link to="/favorites">
            <div className="v-heart">
              <i />
            </div>
            <b>{tr('Любимые')}</b>
            <small>{countLabel(favorites.length)}</small>
          </Link>
          <Link to="/history">
            <Cover cover={catalog[recent[0]]?.cover ?? 103} />
            <b>{tr('История')}</b>
            <small>{countLabel(recent.length)}</small>
          </Link>
          {lists.map((l) => (
            <Link key={l.id} to={'/playlists/' + l.id}>
              <Cover cover={l.cover ?? catalog[l.tracks[0]]?.cover} />
              <b>{l.name}</b>
              <small>{countLabel(l.tracks.length)}</small>
            </Link>
          ))}
        </div>
      ) : tab === 1 ? (
        <TrackList ids={ids} />
      ) : (
        artists.map((name) => (
          <Link className="action" key={name} to={'/search?q=' + encodeURIComponent(name)}>
            <Cover cover={catalog[ids.find((i) => catalog[i].artist === name)!].cover} />
            {name}
          </Link>
        ))
      )}
      {tab > 0 && !ids.length && (
        <Link className="action" to="/search">
          <Search />
          {tr('Открыть поиск')}
        </Link>
      )}
      <Link className="action v-friends" to="/friends">
        <Users />
        {tr('Друзья')}
        <ChevronRight />
      </Link>
      <Uploads />
    </>
  )
}
