import { invoke } from '@tauri-apps/api/core'
import { Search, UserPlus, Check, X, UserMinus, ArrowLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  api,
  enter,
  remember,
  clearSaved,
  flush,
  useSession,
  submitProfile,
  type Answer,
} from '../store/account'
import { installSnapshot, useApp } from '../store/app'
import { defaults } from '../store/persistence'
import { catalog, register, type Remote } from '../store/catalog'
import { playList, usePlayback, usePosition, resetPlayer } from '../store/player'
import { browse, ingest } from '../store/service'
import { tr } from '../store/i18n'
import { ProfileEditor, Role, foxColor } from './Profile'
import { SettingsPage } from '../pages/Settings'
import { rejected, suitable } from '../store/wave'
import { cacheLikes } from '../store/files'
import { Artwork } from './Artwork'
import { Section, TrackList } from './ui'
import { useNavigate } from 'react-router-dom'
export const request = <T,>(action: string, fields: object = {}) =>
  api<T>(action, { ...fields, token: useSession.getState().token })
export const trackKey = (i: number) => catalog[i].remote?.path || 'local:' + i
export function Gate() {
  const session = useSession(),
    go = useNavigate()
  const [mode, set] = useState('signin'),
    [err, warn] = useState(''),
    [busy, wait] = useState(false),
    [step, next] = useState(1),
    [reservation, setReservation] = useState(''),
    [nick, name] = useState('')
  return (
    <main className="gate">
      <section className={'entry ' + (session.token ? 'expanded phase' + step : 'loginCard')}>
        {!session.token && (
          <strong className="word">
            <img src="/sona.svg" width="40" /> Veyra
          </strong>
        )}
        {session.token ? (
          <>
            <header className="setupTitle">
              <img src="/sona.svg" alt="Veyra" width={38} />
              <h2>{step === 1 ? tr('Настройка профиля') : tr('Настройка приложения')}</h2>
              <span>{step} / 2</span>
            </header>
            {step === 1 ? (
              <ProfileEditor next={() => next(2)} />
            ) : (
              <>
                <SettingsPage setup />
                <div className="setupActions">
                  <button className="secondary-btn" onClick={() => next(1)}>
                    {tr('Назад')}
                  </button>
                  <button
                    className="primary w-full"
                    disabled={busy}
                    onClick={async () => {
                      wait(true)
                      warn('')
                      try {
                        await flush()
                        if (useSession.getState().status !== 'saved') return
                        const prefs = { ...useApp.getState().prefs, onboard: true }
                        await submitProfile(prefs, () => {
                          go('/')
                          installSnapshot(prefs)
                        })
                      } catch (e) {
                        warn((e as Error).message)
                      } finally {
                        wait(false)
                      }
                    }}
                  >
                    {tr('Готово')}
                  </button>
                </div>
              </>
            )}
            {step === 2 && (session.issue || err) && <p role="alert">{session.issue || err}</p>}
          </>
        ) : (
          <>
            <div className="gateDrawing" aria-hidden="true">
              <span />
            </div>
            <div className="options flex gap-2">
              {['signin', 'signup'].map((m, i) => (
                <button
                  key={m}
                  disabled={busy}
                  aria-pressed={mode === m}
                  onClick={() => {
                    set(m)
                    setReservation('')
                    warn('')
                  }}
                >
                  {[tr('Войти'), tr('Регистрация')][i]}
                </button>
              ))}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                if (busy) return
                wait(true)
                warn('')
                try {
                  const r = await api<Answer>(
                    mode,
                    Object.fromEntries(new FormData(e.currentTarget)),
                  )
                  if (!r.token) throw Error('Обновите сервер Veyra')
                  await remember(r.token).catch(() =>
                    useApp.getState().notify(tr('Не удалось сохранить вход на устройстве')),
                  )
                  resetPlayer()
                  go('/')
                  installSnapshot(enter(r, defaults, false))
                } catch (e) {
                  if (mode === 'signup' && (e as { code?: string }).code === 'reserved') {
                    setReservation(nick.trim().toLowerCase())
                  }
                  warn((e as Error).message)
                } finally {
                  wait(false)
                }
              }}
            >
              <label>
                {tr('Ник')}
                <input
                  className="text-field"
                  name="nick"
                  required
                  autoComplete="username"
                  minLength={3}
                  maxLength={26}
                  value={nick}
                  onChange={(e) => name(e.target.value)}
                />
              </label>
              <label>
                {tr('Пароль')}
                <input
                  className="text-field"
                  name="password"
                  required
                  minLength={mode === 'signup' ? 10 : 1}
                  placeholder={mode === 'signup' ? tr('От 10 символов') : undefined}
                  type="password"
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                />
              </label>
              {mode === 'signup' && reservation && nick.trim().toLowerCase() === reservation && (
                <input
                  className="text-field"
                  name="invite"
                  type="password"
                  required
                  placeholder="Код владельца"
                />
              )}
              {err && <p role="alert">{err}</p>}
              <button disabled={busy} className="primary w-full">
                {busy ? tr('Подключение…') : mode === 'signup' ? tr('Регистрация') : tr('Войти')}
              </button>
            </form>
          </>
        )}
      </section>
    </main>
  )
}
export function Hours() {
  const [n, set] = useState<number>()
  useEffect(() => {
    request<{ rows: { seconds: number }[] }>('stats')
      .then((r) => set(r.rows.reduce((a, b) => a + Number(b.seconds), 0)))
      .catch(() => {})
  }, [])
  return n === undefined ? null : (
    <p className="accountTime">
      {tr('Прослушано')} · {Math.floor(n / 3600)} {tr('ч')} {Math.floor(n / 60) % 60} {tr('мин')}
    </p>
  )
}
export function Reset() {
  const { prefs, notify } = useApp()
  return (
    <button
      className="secondary-btn"
      onClick={async () => {
        if (
          !confirm(
            tr(
              'Удалить лайки, дизлайки, историю, достижения, рекомендации и плейлисты? Профиль, друзья, статистика и публичные комментарии останутся.',
            ),
          )
        )
          return
        resetPlayer()
        await flush()
        if (useSession.getState().status !== 'saved')
          return notify(tr('Сначала сохраните изменения'))
        useApp.setState({
          prefs: { ...defaults, user: prefs.user, onboard: true, locale: prefs.locale },
        })
        await flush()
        if (useSession.getState().status === 'saved') location.reload()
        else notify(useSession.getState().issue)
      }}
    >
      {tr('Сбросить медиатеку')}
    </button>
  )
}
export function Social() {
  const clientId = useSession((s) => s.discordId)
  const enabled = useApp((s) => s.prefs.discord)
  const track = usePlayback((s) => (s.playing ? s.id : null))
  useEffect(() => {
    if (!enabled || !clientId || track === null) return
    const t = catalog[track]
    if (!t?.remote || t.remote.path.startsWith('/sona-file/')) return
    const send = (title: string, artist: string) =>
      void invoke('discord_presence', { clientId, title, artist }).catch(() => {})
    const show = () => send(t.title, t.artist)
    show()
    const retry = setInterval(show, 45000)
    return () => {
      clearInterval(retry)
      send('', '')
    }
  }, [clientId, enabled, track])

  const likes = useApp((s) => s.prefs.favorites)
  useEffect(() => {
    const cache = () => {
      void cacheLikes(likes).catch(() => {})
    }
    cache()
    window.addEventListener('online', cache)
    return () => window.removeEventListener('online', cache)
  }, [likes])

  useEffect(() => {
    let i = -100,
      prev = 0,
      n = 0
    const beat = setInterval(() => {
      const { id, playing } = usePlayback.getState(),
        t = usePosition.getState()
      if (id !== i) {
        i = id
        n = 0
      } else if (playing && t > prev && t - prev < 2.2) n += Math.min(t - prev, 1)
      prev = t
      if (n >= 19) {
        const song = catalog[id]
        request('listen', {
          track: trackKey(id),
          artist: song.artist,
          genre: song.genre,
          seconds: Math.round(n),
        }).catch(() => {})
        n = 0
      }
    }, 1000)
    const poll = setInterval(() => {
      const token = useSession.getState().token
      request<Answer>('me')
        .then((r) => {
          if (token === useSession.getState().token)
            useSession.setState({ role: r.role, discordId: r.discordId })
        })
        .catch((err) => {
          if (err.code === 'session' && token === useSession.getState().token)
            void clearSaved().finally(() => location.reload())
        })
    }, 12000)
    return () => {
      clearInterval(beat)
      clearInterval(poll)
    }
  }, [])
  return null
}
type Card = {
  bio?: string
  nick: string
  role: string
  avatar: string
  banner: string
  likes: (Remote | number)[]
  lists: { title: string; pid: string }[]
}
type Friend = { role?: string; nick: string; incoming: boolean; sent: boolean }
const ids = (rows: Card['likes']) => rows.map((t) => (typeof t === 'number' ? t : register(t)))
export function Face({ nick, avatar }: { nick: string; avatar: string }) {
  return avatar?.startsWith('data:image/webp;base64,') ? (
    <img className="face" src={avatar} alt="" />
  ) : (
    <svg width="38" height="38" viewBox="0 0 48 48" style={{ color: foxColor(nick) }}>
      <circle cx="24" cy="24" r="24" fill="currentColor" />
      <path d="M9 10 20 17H28L39 10 36 29 24 39 12 29Z" fill="#171521" />
      <path d="M13 25Q21 25 24 33Q27 25 35 25L24 35Z" fill="currentColor" />
    </svg>
  )
}
export function Friends() {
  const [q, set] = useState('')
  const [people, list] = useState<Friend[]>([])
  const [person, show] = useState<Card>()
  const [version, retry] = useState(0)
  const [loading, busy] = useState(true)
  const [working, lock] = useState(false)
  const [error, warn] = useState('')
  const fail = (e: Error) => warn(e.message)
  const term = q.trim().replace(/^@/, '').toLowerCase()
  useEffect(() => {
    let live = true
    busy(true)
    warn('')
    const timer = setTimeout(
      () =>
        request<{ rows: Friend[] }>('people', { query: term })
          .then((r) => {
            if (live) list(r.rows.filter((f) => f.nick.toLowerCase().startsWith(term)))
          })
          .catch((e) => {
            if (live) fail(e)
          })
          .finally(() => {
            if (live) busy(false)
          }),
      term ? 260 : 0,
    )
    const refresh = () => retry((n) => n + 1)
    window.addEventListener('online', refresh)
    return () => {
      live = false
      clearTimeout(timer)
      window.removeEventListener('online', refresh)
    }
  }, [term, version])
  async function change(f: Friend) {
    if (working) return
    lock(true)
    try {
      await request('friend', { query: f.nick, remove: f.sent })
      retry((v) => v + 1)
    } catch (e) {
      fail(e as Error)
    } finally {
      lock(false)
    }
  }
  const card = (f: Friend) => {
    const action = f.sent
      ? f.incoming
        ? 'Удалить из друзей'
        : 'Отозвать заявку'
      : f.incoming
        ? 'Принять'
        : 'Добавить в друзья'
    const Icon = f.sent ? (f.incoming ? UserMinus : X) : f.incoming ? Check : UserPlus
    return (
      <button className="secondary-btn" disabled={working} onClick={() => change(f)}>
        <Icon size={16} />
        {tr(action)}
      </button>
    )
  }
  const selected = people.find((f) => f.nick === person?.nick)
  return (
    <section className="people">
      <h1>{tr('Друзья')}</h1>
      {person ? (
        <button
          className="secondary-btn goBack"
          onClick={() => {
            show(undefined)
            warn('')
          }}
        >
          <ArrowLeft size={16} />
          {tr('Назад')}
        </button>
      ) : (
        <div className="peopleSearch">
          <Search size={18} />
          <input
            aria-label={tr('Поиск по нику')}
            value={q}
            maxLength={27}
            disabled={working}
            className="text-field"
            placeholder={tr('Поиск по нику')}
            onChange={(e) => {
              set(e.target.value)
              warn('')
            }}
          />
          {q && (
            <button aria-label={tr('Очистить поиск')} onClick={() => set('')}>
              <X size={17} />
            </button>
          )}
        </div>
      )}
      {error && (
        <p role="alert">
          {error}{' '}
          <button className="accent" onClick={() => retry((v) => v + 1)}>
            {tr('Повторить')}
          </button>
        </p>
      )}
      {!person &&
        (!loading && !people.length && !error ? (
          <div className="quiet">
            <i
              className="chalk7"
              aria-hidden="true"
              style={{ maskImage: 'url(/chalk/trail.png)' }}
            />
            <b>{tr(term ? 'Ник не найден' : 'Найдите друзей в Veyra')}</b>
            <p>
              {tr(
                term
                  ? 'Проверьте написание или введите начало ника.'
                  : 'Введите ник, чтобы найти друзей',
              )}
            </p>
          </div>
        ) : loading ? (
          <div className="sc-pending" />
        ) : (
          people.map((f) => (
            <div className="friend" key={f.nick}>
              <button
                disabled={working}
                onClick={async () => {
                  lock(true)
                  try {
                    show(await request<Card>('person', { query: f.nick }))
                  } catch (e) {
                    fail(e as Error)
                  } finally {
                    lock(false)
                  }
                }}
              >
                <Face nick={f.nick} avatar="" />
                <Role role={f.role || 'user'} />
                <b>@{f.nick}</b>
              </button>
              {card(f)}
            </div>
          ))
        ))}
      {person && (
        <section className="person">
          {person.banner?.startsWith('data:image/webp;base64,') && (
            <img className="publicBanner" src={person.banner} alt="" />
          )}
          <div className="publicName">
            <h2>
              <Face {...person} />
              <span>{person.nick}</span>
              <Role role={person.role} />
            </h2>
            {selected && card(selected)}
          </div>
          {person.bio && <p className="bio6">{person.bio}</p>}
          {person.lists.length > 0 && (
            <Section title={tr('Плейлисты')}>
              {person.lists.map((l) => (
                <button
                  className="action"
                  key={l.pid}
                  onClick={() =>
                    request<{ items: Card['likes'] }>('playlist', {
                      query: person.nick,
                      pid: l.pid,
                    })
                      .then((r) => playList(ids(r.items)))
                      .catch(fail)
                  }
                >
                  ▶ {l.title}
                </button>
              ))}
            </Section>
          )}
          {!!person.likes.length && (
            <Section title={tr('Любимые треки')}>
              <TrackList ids={ids(person.likes)} />
            </Section>
          )}
          {!person.lists.length && !person.likes.length && (
            <p className="secondary">{tr('Нет открытых плейлистов и лайков')}</p>
          )}
        </section>
      )}
    </section>
  )
}
export function Mixes() {
  const p = useApp((s) => s.prefs)
  const [round, rotate] = useState(0)
  const [full, expand] = useState(false)
  const [sets, show] = useState<Remote[]>([])
  const [busy, wait] = useState(false)
  useEffect(() => {
    let live = true
    if (!p.online) return
    const blocked = rejected(p)
    const seeds = [...new Set([...p.favorites, ...p.recent])].filter(
      (i) =>
        catalog[i]?.remote &&
        !catalog[i].remote!.path.startsWith('/sona-file/') &&
        !blocked(i) &&
        suitable(catalog[i]) &&
        !(p.taste[i]?.skip > p.taste[i]?.finish),
    )
    const topics = [
      ...new Set(seeds.flatMap((i) => [catalog[i].genre, catalog[i].artist]).filter(Boolean)),
    ]
    if (!topics.length) topics.push('top hits', 'popular music', 'charts')
    const queries = topics.map((_, i) => topics[(i + round) % topics.length]).slice(0, 2)
    if (round)
      queries.push(
        topics[round % topics.length] + ' ' + ['hits', 'mix', 'favorites', 'new'][round % 4],
      )
    const jobs = queries.map((q) => browse('playlists', q))
    for (let i = 0; i < Math.min(3, seeds.length); i++)
      jobs.unshift(browse('sets', catalog[seeds[(round + i) % seeds.length]].remote!.path))
    wait(true)
    Promise.all(jobs.map((job) => job.catch(() => []))).then((groups) => {
      if (!live) return
      const map = new Map<string, Remote>()
      for (let i = 0; i < Math.max(...groups.map((g) => g.length)); i++) {
        for (const rows of groups) {
          const r = rows[(i + round * 3) % rows.length]
          if (r && suitable(r) && !/18\+|porn|xxx/i.test(r.title)) map.set(r.path, r)
        }
      }
      const used = new Set(sets.map((t) => t.path))
      const options = [...map.values()].sort(
        (a, b) => Number(used.has(a.path)) - Number(used.has(b.path)),
      )
      if (options.length) show(options.slice(0, 20))
      else if (round) useApp.getState().notify(tr('Не нашлось новых треков. Попробуйте ещё раз.'))
      wait(false)
    })
    return () => {
      live = false
    }
    // Keep this shelf stable on likes until explicitly refreshed.
  }, [p.online, round])
  if (!sets.length || !p.online) return null
  return (
    <Section
      title={tr('Плейлисты для вас')}
      controls={
        <div className="mixActions6">
          {full && (
            <button disabled={busy} onClick={() => rotate(round + 1)}>
              {tr('Обновить')}
            </button>
          )}
          <button aria-expanded={full} onClick={() => expand(!full)}>
            {tr(full ? 'Свернуть' : 'Все')}
          </button>
        </div>
      }
    >
      <div className="mixRail">
        {sets.slice(0, full ? 20 : 6).map((s) => (
          <button
            key={s.path}
            className="action"
            onClick={async () => {
              try {
                const blocked = rejected(useApp.getState().prefs)
                const items = ingest(await browse('playlist', s.key)).filter((i) => !blocked(i))
                if (!items.length) throw Error()
                playList(items)
              } catch {
                useApp.getState().notify(tr('Подборка недоступна.'))
              }
            }}
          >
            <Artwork track={s} className="mixArt" />
            <span className="metadata">
              <b>{s.title}</b>
              <small>{s.artist}</small>
            </span>
          </button>
        ))}
      </div>
    </Section>
  )
}
