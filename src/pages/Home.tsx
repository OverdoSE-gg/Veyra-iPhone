import { tr } from '../store/i18n'
import { Ribbon } from '../components/Ribbon'
import { useEffect, useState } from 'react'
import { useCloud } from '../store/service'
import { useStore } from 'zustand'
import { Feed } from '../store/discovery'
import { rejected } from '../store/wave'
import { RotateCw } from 'lucide-react'
import { pickFeed } from '../store/player'
import { ThumbsDown, SkipForward } from 'lucide-react'
import { Link } from 'react-router-dom'
import { genres, all, catalog } from '../store/catalog'
import { useApp } from '../store/app'
import { startWave, toggle, usePlayback, useStarting, dislike, step, jump } from '../store/player'
import { Cover, Covers, Section, TrackList, PlayGlyph, Like, IconButton } from '../components/ui'

import { Rail, OnDevice } from '../phone/Shelves'
import { usePhone, phone } from '../phone/layout'
export function Hero() {
  const { wave, playing, id, loading } = usePlayback()
  const { open, prefs } = useApp()
  const starting = useStarting()
  const cloud = useCloud((s) => s.available) && prefs.online
  const active = wave && playing
  const mobileLayout = usePhone()
  const wideWave = wave && !mobileLayout

  const track = catalog[id]
  return (
    <section className={'hero ' + (wideWave ? 'with-song' : '')}>
      <Ribbon />

      <div className="hero-text">
        <h1>{tr('Моя волна')}</h1>
        <p>
          {wave ? (
            <button className="track-label" onClick={() => open({ kind: 'player' })}>
              <b>{track.title}</b>
              <small>{track.artist}</small>
            </button>
          ) : cloud ? (
            tr('Музыка по вашему вкусу')
          ) : (
            tr('Персональный микс на устройстве')
          )}
        </p>
        <div className="hero-actions flex items-center">
          <button
            className="primary"
            disabled={starting}
            onClick={async () => {
              if (wave) {
                toggle()
                if (phone() && !active && !loading) open({ kind: 'player' })
                return
              }
              const before = location.hash
              await startWave()
              if (
                phone() &&
                usePlayback.getState().wave &&
                location.hash === before &&
                !useApp.getState().panel
              )
                open({ kind: 'player' })
            }}
          >
            <PlayGlyph playing={active || (wave && loading)} size={21} />
            {starting
              ? tr('Подбираю…')
              : wave && loading
                ? tr('Загрузка…')
                : active
                  ? tr('Пауза')
                  : wave
                    ? tr('Продолжить')
                    : tr('Слушать')}
          </button>
          {wideWave && (
            <div className="wave-reactions">
              <Like id={id} />
              <IconButton label={tr('Не нравится')} onClick={dislike}>
                <ThumbsDown />
              </IconButton>
              <IconButton label={tr('Пропустить')} onClick={() => step(1)}>
                <SkipForward fill="currentColor" />
              </IconButton>
            </div>
          )}
        </div>
      </div>
      {wideWave && (
        <button key={id} className="wave-song" onClick={() => open({ kind: 'player' })}>
          <Cover cover={track.cover} />
          <span className="metadata">
            <b>{track.title}</b>
            <small>{track.artist}</small>
          </span>
        </button>
      )}
    </section>
  )
}
export function Genres() {
  return (
    <Section title={tr('По жанрам')}>
      <div className="genres">
        {genres.map((g) => (
          <Link key={tr(g.name)} to={'/genre/' + g.name}>
            <i
              className="genreInk"
              aria-hidden="true"
              style={{ maskImage: 'url(/marks/' + g.cover + '.svg)' }}
            />
            <span>{tr(g.name)}</span>
          </Link>
        ))}
      </div>
    </Section>
  )
}
export function Selection({ genre, full = false }: { genre?: string; full?: boolean }) {
  const available = useCloud((s) => s.available)
  const online = useApp((s) => s.prefs.online)
  return online && available ? (
    <Discovery key={genre || 'personal'} genre={genre} full={full} />
  ) : null
}
function Discovery({ genre, full }: { genre?: string; full: boolean }) {
  const [feed] = useState(() => new Feed(genre || '', () => useApp.getState().prefs))
  const { ids, busy, empty } = useStore(feed.state)
  const dislikes = useApp((s) => s.prefs.dislikes)
  const [cursor, setCursor] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const count = full ? 20 : 6
  const mobile = usePhone()
  const blocked = rejected(useApp.getState().prefs)
  const visible = ids
    .slice(cursor)
    .filter((id) => !blocked(id))
    .slice(0, count)
  async function reload() {
    setRefreshing(true)
    const n = ids.length
    feed.rotate()
    try {
      for (let i = 0; i < 5 && feed.state.getState().ids.length - n < count; i++) {
        await feed.more()
        if (feed.state.getState().empty) break
      }
      if (feed.state.getState().ids.length > n) setCursor(n)
      else useApp.getState().notify(tr('Пока нет новых треков'))
    } finally {
      setRefreshing(false)
    }
  }
  useEffect(() => {
    if (!busy && !refreshing && !empty && visible.length < count && ids.length) void feed.more()
  }, [cursor, busy, empty, refreshing, count, feed, ids.length, visible.length, dislikes])
  useEffect(() => {
    const resume = () => {
      if (feed.state.getState().empty) void feed.more()
    }
    void feed.more()
    window.addEventListener('online', resume)
    return () => window.removeEventListener('online', resume)
  }, [feed])

  return (
    <Section
      title={full ? '' : genre || tr(mobile ? 'Вам понравится' : 'Вам может понравиться')}
      to={full ? undefined : '/trends'}
    >
      {full && (
        <button className="secondary-btn refresh5" onClick={reload} disabled={busy || refreshing}>
          <RotateCw size={17} />
          {tr('Обновить')}
        </button>
      )}
      <div className="discovery">
        {!!visible.length &&
          (mobile && !full ? (
            <Rail ids={visible} select={(id) => pickFeed(feed, id)} />
          ) : (
            <TrackList ids={visible} numbered={!full} select={(id) => pickFeed(feed, id)} />
          ))}
        {(busy || refreshing) && visible.length < count ? (
          <div role="status" aria-label={tr('Загружаю треки')} className="sc-pending" />
        ) : (
          empty &&
          visible.length < count && (
            <div className="feedNext">
              {empty && <span>{tr('Не нашлось новых треков. Попробуйте ещё раз.')}</span>}
              <button className="secondary-btn" onClick={() => void feed.more()}>
                {tr(empty ? 'Повторить' : 'Показать ещё')}
              </button>
            </div>
          )
        )}
      </div>
    </Section>
  )
}
import { Mixes } from '../components/Community'
export function Home() {
  const mobile = usePhone()
  const liveCatalog = useCloud((s) => s.available)
  const online = useApp((s) => s.prefs.online)
  const recent = useApp((s) => s.prefs.recent)
  const [rotation] = useState(() => [...all].sort(() => Math.random() - 0.5))
  const { queue, id, wave, playing, loading } = usePlayback()
  const index = queue.indexOf(id)
  const active = (wave || playing || loading) && index >= 0 && queue.length > 1
  const start = wave ? index : Math.floor(index / 24) * 24
  const blocked = rejected(useApp((s) => s.prefs))
  const visible = queue
    .slice(start)
    .filter((i) => !wave || !blocked(i))
    .slice(0, 24)
  if (mobile)
    return (
      <>
        <Hero />
        {online && liveCatalog ? (
          <>
            <Selection />
            <Mixes />
          </>
        ) : (
          <OnDevice />
        )}
        {!!recent.length && <Covers ids={recent.slice(0, 24)} />}
        <Genres />
      </>
    )
  return (
    <>
      <Hero />
      {active ? (
        <Covers ids={visible} queue />
      ) : (
        (!liveCatalog || !online || !!recent.length) && (
          <Covers
            ids={recent.length ? recent.slice(0, 24) : rotation.filter((id) => !blocked(id))}
            demo={!recent.length}
          />
        )
      )}
      {active && recent.length > 0 && <Covers ids={recent.slice(0, 24)} />}
      <Genres />
      <Mixes />
      <Selection />
    </>
  )
}
export function Wave() {
  const wave = usePlayback((s) => s.wave)
  const queue = usePlayback((s) => s.queue)
  return (
    <>
      <Hero />
      <Section title={wave ? tr('В очереди') : tr('Подборка для вас')}>
        <p className="secondary mb-4">
          {tr(
            'Волна учитывает любимые треки и дослушивания. Если часто пропускать песню, она будет звучать реже.',
          )}
        </p>
        {wave && <TrackList ids={queue} select={jump} />}
      </Section>
      {!wave && <Selection full />}
    </>
  )
}
