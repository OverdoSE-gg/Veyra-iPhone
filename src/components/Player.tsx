import { own } from '../store/files'
import { waveform } from '../store/envelope'
import { tr } from '../store/i18n'
import { Notes, NowNote } from './Notes'
import {
  type CSSProperties,
  useRef,
  useId,
  useState,
  useLayoutEffect,
  type TouchEvent,
  useMemo,
} from 'react'
import {
  ListMusic,
  Maximize2,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
  Ellipsis,
  X,
} from 'lucide-react'
import { Cover, IconButton, Like, PlayGlyph } from './ui'
import { useApp } from '../store/app'
import { catalog, time } from '../store/catalog'
import {
  mute,
  repeat,
  seek,
  setVolume,
  shuffle,
  step,
  toggle,
  usePlayback,
  usePosition,
} from '../store/player'

function Controls() {
  const { playing, loading, shuffled, repeat: mode } = usePlayback()
  return (
    <div className="controls flex items-center justify-center">
      <IconButton
        label={tr('Перемешать')}
        aria-pressed={shuffled}
        className={shuffled ? 'accent' : ''}
        onClick={shuffle}
      >
        <Shuffle />
      </IconButton>
      <IconButton label={tr('Предыдущий трек')} onClick={() => step(-1)}>
        <SkipBack fill="currentColor" />
      </IconButton>
      <IconButton
        label={loading ? tr('Отменить загрузку') : playing ? tr('Пауза') : tr('Воспроизвести')}
        className={loading ? 'main-play waiting' : 'main-play'}
        onClick={toggle}
      >
        <PlayGlyph size={21} playing={playing || loading} />
      </IconButton>
      <IconButton label={tr('Следующий трек')} onClick={() => step(1)}>
        <SkipForward fill="currentColor" />
      </IconButton>
      <IconButton
        label={
          mode === 'off'
            ? tr('Повторить очередь')
            : mode === 'all'
              ? tr('Повторить трек')
              : tr('Выключить повтор')
        }
        className={mode !== 'off' ? 'accent' : ''}
        onClick={repeat}
      >
        {mode === 'one' ? <Repeat1 /> : <Repeat />}
      </IconButton>
    </div>
  )
}

function Bars({ peaks, played }: { peaks: number[]; played: number }) {
  const [count, set] = useState(96)
  const ref = useRef<SVGSVGElement>(null)
  const fillId = useId().replace(/[^a-z0-9_-]/gi, '')
  useLayoutEffect(() => {
    if (!ref.current) return
    const watch = new ResizeObserver(([e]) =>
      set(Math.max(12, Math.round(e.contentRect.width / 4.4))),
    )
    watch.observe(ref.current)
    return () => watch.disconnect()
  }, [])
  const heights = useMemo(() => waveform(peaks, count), [peaks, count])
  const path = useMemo(
    () => heights.map((h, i) => 'M' + (i * 5 + 2.5) + ' ' + (50 - h / 2) + 'v' + h).join(''),
    [heights],
  )
  return (
    <svg
      aria-hidden="true"
      ref={ref}
      className="soundBars"
      viewBox={'0 0 ' + heights.length * 5 + ' 100'}
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id={fillId}>
          <stop offset={played} stopColor="var(--brand)" />
          <stop offset={played} stopColor="var(--dim)" stopOpacity=".82" />
        </linearGradient>
      </defs>
      <path
        d={path}
        stroke={'url(#' + fillId + ')'}
        strokeWidth="2.95"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  )
}
function useSwipe() {
  const point = useRef<[number, number] | null>(null)
  return {
    onTouchStart: (e: TouchEvent) => {
      point.current = [e.touches[0].clientX, e.touches[0].clientY]
    },
    onTouchEnd: (e: TouchEvent) => {
      if (!point.current) return
      const [x, y] = point.current
      point.current = null
      const touch = e.changedTouches[0],
        dx = touch.clientX - x
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(touch.clientY - y) * 1.6)
        step(dx < 0 ? 1 : -1)
    },
  }
}
export function Progress() {
  const duration = usePlayback((s) => s.duration)
  usePlayback((s) => s.signal)
  const id = usePlayback((s) => s.id)
  const { peaks } = catalog[id]
  const notes = useApp((s) => s.prefs.comments)

  const position = usePosition()
  const played = duration ? Math.min(1, Math.max(0, position / duration)) : 0
  return (
    <div className="progress flex items-center">
      <time>{time(position)}</time>
      <div className="timeline">
        {peaks.length > 0 ? (
          <Bars peaks={peaks} played={played} />
        ) : (
          <div className="flatTrack">
            <i style={{ width: played * 100 + '%' }} />
          </div>
        )}
        {!!duration &&
          notes
            .filter((c) => c.track === id)
            .map((c) => (
              <i
                className="note-tick"
                key={c.id}
                style={{ left: Math.min((c.at / duration) * 100, 100) + '%' }}
              />
            ))}
        <input
          aria-label={tr('Позиция воспроизведения')}
          aria-valuetext={time(position)}
          type="range"
          min={0}
          max={duration || 1}
          disabled={!duration}
          step={0.1}
          value={position}
          onChange={(e) => seek(+e.target.value)}
        />
      </div>
      <time>{duration ? time(duration) : '–:––'}</time>
    </div>
  )
}
function Volume() {
  const volume = useApp((s) => s.prefs.volume)
  const muted = usePlayback((s) => s.muted) || volume === 0
  const Icon = muted ? VolumeX : volume < 0.5 ? Volume1 : Volume2
  return (
    <div className="volume flex items-center">
      <IconButton label={muted ? tr('Включить звук') : tr('Выключить звук')} onClick={mute}>
        <Icon />
      </IconButton>
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        aria-label={tr('Громкость')}
        aria-valuetext={Math.round((muted ? 0 : volume) * 100) + '%'}
        value={muted ? 0 : volume}
        style={{ '--value': (muted ? 0 : volume) * 100 + '%' } as CSSProperties}
        onChange={(e) => setVolume(+e.target.value)}
      />
    </div>
  )
}
export function Player() {
  const { id, widget, showWidget, playing, loading } = usePlayback()
  const [used, setUsed] = useState(false)
  useLayoutEffect(() => {
    if (playing || loading) setUsed(true)
  }, [playing, loading])
  const open = useApp((s) => s.open)
  const t = catalog[id]
  useLayoutEffect(() => {
    if (!playing || !navigator.mediaSession?.metadata) return
    const el = document.querySelector('.player .now-title')
    function attach() {
      const img = el?.querySelector('img')
      if (!img?.naturalWidth || usePlayback.getState().id !== id) return
      try {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 480
        const frame = Number(img.dataset.frame)
        const w = img.naturalWidth / (frame >= 0 ? 2 : 1)
        canvas
          .getContext('2d')!
          .drawImage(
            img,
            frame >= 0 ? (frame % 2) * w : 0,
            frame >= 0 ? Math.floor(frame / 2) * w : 0,
            w,
            w,
            0,
            0,
            480,
            480,
          )
        navigator.mediaSession.metadata!.artwork = [
          { src: canvas.toDataURL('image/jpeg', 0.84), sizes: '480x480', type: 'image/jpeg' },
        ]
      } catch {
        /* Some versions of WebKit control lock-screen artwork. */
      }
    }
    attach()
    el?.addEventListener('load', attach, true)
    return () => el?.removeEventListener('load', attach, true)
  }, [id, playing])
  return (
    <>
      <div
        className={'widget-box glass ' + (widget && showWidget ? 'shown' : '')}
        aria-hidden={!showWidget}
      >
        <div className="flex justify-between items-center">
          <b>SoundCloud</b>
          <IconButton
            label={tr('Свернуть SoundCloud')}
            onClick={() => usePlayback.setState({ showWidget: false })}
          >
            <X />
          </IconButton>
        </div>
        <div id="sc-host" />
      </div>
      {!own(t.id) && <NowNote />}
      <footer aria-label={tr('Плеер')} data-used={used} className="player glass v-frost">
        <div {...useSwipe()} className="now flex items-center min-w-0">
          <button
            aria-label={tr('Открыть плеер · ') + t.title}
            className="now-title flex items-center min-w-0 text-left"
            onClick={() => open({ kind: 'player' })}
          >
            <Cover cover={t.cover} />
            <span className="metadata">
              <b>{t.title}</b>
              <small>{t.artist}</small>
            </span>
          </button>
          <Like id={id} />
        </div>
        <div className="middle">
          <Controls />
          <Progress />
        </div>
        <div className="utility flex items-center justify-end">
          <IconButton label={tr('Очередь')} onClick={() => open({ kind: 'queue' })}>
            <ListMusic />
          </IconButton>
          <Volume />
          <IconButton
            className="expand"
            label={tr('Развернуть плеер')}
            onClick={() => open({ kind: 'player' })}
          >
            <Maximize2 />
          </IconButton>
        </div>
      </footer>
    </>
  )
}
export function BigPlayer() {
  const t = catalog[usePlayback((s) => s.id)]
  const open = useApp((s) => s.open)
  return (
    <div className="big-player">
      <div className="playerDeck">
        <div className="swipe" {...useSwipe()}>
          <Cover cover={t.cover} />
          {!own(t.id) && <NowNote large />}
        </div>
        <div className="flex items-center gap-3">
          <div className="metadata flex-1">
            <b>{t.title}</b>
            <small>{t.artist}</small>
          </div>
          <Like id={t.id} />
          <IconButton
            label={tr('Действия с треком')}
            onClick={() => open({ kind: 'options', id: t.id })}
          >
            <Ellipsis />
          </IconButton>
        </div>
        <Progress />
        <Controls />
        <div className="flex justify-between items-center mt-5">
          <Volume />
          <IconButton label={tr('Очередь')} onClick={() => open({ kind: 'queue' })}>
            <ListMusic />
          </IconButton>
        </div>
      </div>
      {!own(t.id) && <Notes key={t.id} id={t.id} />}
    </div>
  )
}
