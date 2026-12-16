import { tr } from '../store/i18n'
import { Artwork } from './Artwork'
import { useRef, useState, useEffect, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Heart, Pause, Play, Ellipsis, ChevronLeft, ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { artwork, catalog, time } from '../store/catalog'
import { useApp } from '../store/app'
import { jump, pick, usePlayback } from '../store/player'

export function IconButton({
  label,
  children,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      className={'icon-btn ' + className}
      aria-label={label}
      title={label}
      {...rest}
    >
      {children}
    </button>
  )
}
export function Brand() {
  return (
    <Link className="brand" to="/" aria-label={tr('Veyra — Главная')}>
      <svg width="38" height="38" viewBox="0 0 128 128" aria-hidden>
        <path
          d="M14 60v18M39 39v52M64 16v96M89 37v52M114 51v18"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth="15"
          transform="translate(14) skewX(-12)"
        />
      </svg>
      Veyra
    </Link>
  )
}
export function Like({ id }: { id: number }) {
  const liked = useApp((s) => s.prefs.favorites.includes(id))
  const toggle = useApp((s) => s.toggleLike)
  return (
    <IconButton
      label={liked ? tr('Убрать из любимых') : tr('Добавить в любимые')}
      className={liked ? 'liked' : ''}
      aria-pressed={liked}
      onClick={() => toggle(id)}
    >
      <Heart fill={liked ? 'currentColor' : 'none'} />
    </IconButton>
  )
}
export function Cover({ cover, className = '' }: { cover?: number; className?: string }) {
  if (cover && cover >= 101 && cover <= 104) {
    const frame = cover - 101
    return (
      <span className={'cover v-frame ' + className}>
        <img
          draggable={false}
          alt=""
          data-frame={frame}
          src="/session.png"
          style={{ left: frame % 2 ? '-100%' : '0', top: frame > 1 ? '-100%' : '0' }}
        />
      </span>
    )
  }
  const item = cover && cover < 0 ? catalog[cover]?.remote : undefined
  if (item?.path.startsWith('/sona-file/'))
    return (
      <span className={'cover fileCover ' + className}>
        <i className="disc6" aria-hidden="true" />
      </span>
    )
  if (item) return <Artwork key={item.path} track={item} className={className} />
  return cover && cover > 0 ? (
    <img src={artwork(cover)} alt="" className={'cover ' + className} draggable={false} />
  ) : (
    <span className={'cover placeholder ' + className}>
      <i className="disc6" aria-hidden="true" />
    </span>
  )
}
export function PlayGlyph({ playing = false, size = 19 }: { playing?: boolean; size?: number }) {
  const Glyph = playing ? Pause : Play
  return (
    <Glyph
      size={size}
      strokeWidth={1.6}
      fill="currentColor"
      className={playing ? '' : 'play-glyph'}
    />
  )
}
export function Section({
  title,
  to,
  children,
  controls,
}: {
  controls?: ReactNode
  title: string
  to?: string
  children: ReactNode
}) {
  return (
    <section className="shelf">
      <div className="section-title flex items-center justify-between">
        <h2>{title}</h2>
        {controls}
        {to && (
          <Link to={to} aria-label={tr('Все · ') + title}>
            {tr('Все')}
            <ChevronRight size={17} />
          </Link>
        )}
      </div>
      {children}
    </section>
  )
}
export function Covers({
  ids,
  demo = false,
  queue = false,
}: {
  ids: number[]
  demo?: boolean
  queue?: boolean
}) {
  const strip = useRef<HTMLDivElement>(null)
  const [back, setBack] = useState(false)
  const [forward, setForward] = useState(false)
  function measure() {
    const e = strip.current
    if (!e) return
    setBack(e.scrollLeft > 2)
    setForward(e.scrollWidth - e.clientWidth - e.scrollLeft > 2)
  }
  useEffect(() => {
    const ro = new ResizeObserver(measure)
    ro.observe(strip.current!)
    measure()
    return () => ro.disconnect()
  }, [ids.length])
  function slide(sign: number) {
    const stripEl = strip.current!
    stripEl.scrollBy({
      left: sign * stripEl.clientWidth * 0.85,
      behavior:
        useApp.getState().prefs.motion && !matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'smooth'
          : 'instant',
    })
  }
  const now = usePlayback((s) => (s.playing ? s.id : -1))
  const firstVisible = ids[0]
  useEffect(() => {
    if (queue && strip.current) strip.current.scrollLeft = 0
  }, [queue, firstVisible])
  return (
    <Section
      title={queue ? tr('В очереди') : demo ? tr('Подборка Veyra') : tr('Недавно слушали')}
      to={queue ? undefined : demo ? '/search' : '/history'}
      controls={
        <div className="shelf-controls">
          <IconButton
            label={tr('Листать обложки назад')}
            disabled={!back}
            onClick={() => slide(-1)}
          >
            <ChevronLeft />
          </IconButton>
          <IconButton
            label={tr('Листать обложки вперёд')}
            disabled={!forward}
            onClick={() => slide(1)}
          >
            <ChevronRight />
          </IconButton>
        </div>
      }
    >
      <div className="covers" ref={strip} onScroll={measure}>
        {ids.map((id) => {
          const t = catalog[id]
          return (
            <button
              key={id}
              className={'album min-w-0 text-left ' + (now === id ? 'is-playing' : '')}
              onClick={() => (queue ? jump(id) : pick(id, ids))}
              aria-label={
                (now === id ? tr('Приостановить ') : tr('Слушать ')) + t.title + ' — ' + t.artist
              }
            >
              <span className="art">
                <Cover cover={t.cover} />
                {id === 0 && <span className="art-lettering">AFTERGLOW</span>}
                {id === 2 && (
                  <span className="art-lettering neon">
                    NEON
                    <br />
                    DREAMS
                  </span>
                )}
                <span className="album-play">
                  <PlayGlyph playing={now === id} />
                </span>
              </span>
              <b className="truncate">{t.title}</b>
              <span className="secondary truncate">{t.artist}</span>
            </button>
          )
        })}
      </div>
    </Section>
  )
}
export function TrackRow({
  id,
  ids,
  rank,
  select,
  options = true,
  listId,
}: {
  id: number
  ids: number[]
  rank?: number
  select?: (id: number) => void
  options?: boolean
  listId?: string
}) {
  const t = catalog[id]
  const playing = usePlayback((s) => s.playing && s.id === id)
  const open = useApp((s) => s.open)
  return (
    <div className={'track flex items-center ' + (playing ? 'is-playing' : '')}>
      <button
        className="row-main flex flex-1 items-center min-w-0 text-left"
        onClick={() => (select ? select(id) : pick(id, ids, listId))}
      >
        {rank && <span className="rank">{rank}</span>}
        <span className="relative shrink-0">
          <Cover cover={t.cover} />
          <span className="hover-play">
            <PlayGlyph playing={playing} size={17} />
          </span>
        </span>
        <span className="metadata">
          <b>{t.title}</b>
          <small>{t.artist}</small>
        </span>
      </button>
      <Like id={id} />
      <span className="duration">{t.duration ? time(t.duration) : '—'}</span>
      {options && (
        <IconButton label={tr('Ещё · ') + t.title} onClick={() => open({ kind: 'options', id })}>
          <Ellipsis />
        </IconButton>
      )}
    </div>
  )
}
export function TrackList({
  ids,
  numbered = false,
  listId,
  select,
}: {
  ids: number[]
  numbered?: boolean
  listId?: string
  select?: (id: number) => void
}) {
  return (
    <div className={numbered ? 'trend-grid' : ''}>
      {ids.map((id, i) => (
        <TrackRow
          listId={listId}
          select={select}
          key={id}
          id={id}
          rank={numbered ? i + 1 : undefined}
          ids={ids}
        />
      ))}
    </div>
  )
}
export function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="empty">
      <span>
        <i className="disc6" aria-hidden="true" />
      </span>
      <h2>{title}</h2>
      <p>{text}</p>
      <Link to="/search" className="secondary-btn">
        {tr('Открыть поиск')}
      </Link>
    </div>
  )
}
