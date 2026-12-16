import { tr } from '../store/i18n'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import {
  House,
  Search,
  Users,
  Heart,
  History,
  ListMusic,
  Settings,
  Plus,
  ChevronRight,
  ChevronLeft,
  Coffee,
  Moon,
  Sun,
  Library,
  X,
} from 'lucide-react'
import { Brand, Cover, IconButton } from './ui'
import { Identity } from './Profile'
import { catalog } from '../store/catalog'
import { useApp } from '../store/app'

const main = [
  ['/', 'Главная', House],
  ['/search', 'Поиск', Search],
  ['/friends', 'Друзья', Users],
] as const
const library = [
  ['/favorites', 'Любимые треки', Heart],
  ['/history', 'История', History],
  ['/playlists', 'Плейлисты', ListMusic],
] as const

export function Navigation() {
  const {
    prefs: { lists },
    open,
  } = useApp()
  const { pathname } = useLocation()
  const inLibrary = ['/library', ...library.map((l) => l[0])].some((p) => pathname.startsWith(p))
  return (
    <>
      <aside className="sidebar">
        <Brand />
        <nav aria-label={tr('Основные разделы')}>
          {main.map(([path, label, Icon]) => (
            <NavLink key={path} to={path} title={tr(label)}>
              <Icon />
              {tr(label)}
            </NavLink>
          ))}
        </nav>
        <div className="side-rule" />
        <Link className="side-heading" to="/library">
          {tr('Медиатека')}
        </Link>
        <nav aria-label={tr('Медиатека')}>
          {library.map(([path, label, Icon]) => (
            <div key={path} className="relative">
              <NavLink to={path} title={tr(label)}>
                <Icon />
                {tr(label)}
              </NavLink>
              {path === '/playlists' && (
                <IconButton
                  label={tr('Создать плейлист')}
                  className="new-btn"
                  onClick={() => open({ kind: 'add' })}
                >
                  <Plus />
                </IconButton>
              )}
            </div>
          ))}
        </nav>
        <nav aria-label={tr('Мои плейлисты')} className="my-lists">
          {lists.map((list) => (
            <NavLink key={list.id} title={list.name} to={'/playlists/' + list.id}>
              <Cover cover={list.cover ?? catalog[list.tracks[0]]?.cover} />
              <span className="truncate">{list.name}</span>
            </NavLink>
          ))}
        </nav>
        <nav className="bottom-link">
          <NavLink to="/settings" title={tr('Настройки')}>
            <Settings />
            {tr('Настройки')}
          </NavLink>
          <button className="support" disabled title={tr('Скоро')}>
            <Coffee />
            {tr('Поддержать проект')}
          </button>
        </nav>
      </aside>
      <nav aria-label={tr('Мобильная навигация')} className="mobile-nav glass">
        {main.map(([path, label, Icon]) => (
          <NavLink key={path} to={path}>
            <Icon />
            {tr(label)}
          </NavLink>
        ))}
        <Link
          to="/library"
          className={inLibrary ? 'active' : ''}
          aria-current={inLibrary ? 'page' : undefined}
        >
          <Library />
          {tr('Медиатека')}
        </Link>
      </nav>
    </>
  )
}

function HistoryButtons() {
  const move = useNavigate()
  const location = useLocation()
  const type = useNavigationType()
  const index = window.history.state?.idx ?? 0
  const last = useRef(index)
  if (type === 'PUSH') last.current = index
  return (
    <div className="history-btns flex gap-2" data-current={location.key}>
      <IconButton label={tr('Назад')} disabled={!index} onClick={() => move(-1)}>
        <ChevronLeft />
      </IconButton>
      <IconButton label={tr('Вперёд')} disabled={index >= last.current} onClick={() => move(1)}>
        <ChevronRight />
      </IconButton>
    </div>
  )
}
export const focusSearch = () => {
  const input = document.querySelector<HTMLInputElement>('#quick-search')
  input?.focus()
  input?.select()
}

export function Header() {
  const {
    prefs: { theme, user },
    update,
    open,
  } = useApp()
  const { pathname, search } = useLocation()
  const move = useNavigate()
  const searching = pathname === '/search'
  const q = new URLSearchParams(search).get('q') ?? ''
  const [draft, setDraft] = useState(q)
  const navigation = useNavigationType()
  useLayoutEffect(() => {
    if (!searching) setDraft('')
    else if (navigation === 'POP' || !q) setDraft(q)
  }, [navigation, searching, q])
  const dark = theme === 'dark'
  useEffect(() => {
    if (searching) document.getElementById('quick-search')?.focus()
  }, [searching])
  return (
    <header className={'topbar ' + (searching ? 'searching' : '')}>
      <HistoryButtons />
      <Brand />
      <form
        role="search"
        className="search-field"
        onSubmit={(e) => {
          e.preventDefault()
          if (!searching) move('/search')
          else document.getElementById('page')?.focus()
        }}
      >
        <Search size={20} />
        <input
          type="text"
          id="quick-search"
          autoComplete="off"
          aria-label={tr('Поиск музыки')}
          placeholder={tr(
            window.innerWidth < 700
              ? 'Треки, артисты, плейлисты'
              : 'Поиск треков, артистов и плейлистов',
          )}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value)
            move('/search' + (e.target.value ? '?q=' + encodeURIComponent(e.target.value) : ''), {
              replace: searching,
            })
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.currentTarget.blur()
              if (searching) move('/')
            }
          }}
        />
        {searching && q ? (
          <IconButton
            label={tr('Очистить поиск')}
            onClick={() => {
              setDraft('')
              move('/search', { replace: true })
              focusSearch()
            }}
          >
            <X />
          </IconButton>
        ) : (
          <kbd>Ctrl K</kbd>
        )}
      </form>
      <div className="top-tools flex items-center">
        <IconButton
          label={dark ? tr('Светлая тема') : tr('Тёмная тема')}
          className="theme-btn"
          onClick={() => update({ theme: dark ? 'light' : 'dark' })}
        >
          {dark ? <Sun /> : <Moon />}
        </IconButton>
        <IconButton
          label={tr('Профиль и настройки')}
          className="avatar"
          onClick={() => open({ kind: 'profile' })}
        >
          <Identity user={user} />
        </IconButton>
      </div>
    </header>
  )
}
