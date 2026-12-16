import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import {
  ChevronDown,
  ChevronUp,
  AudioLines,
  ListMusic,
  SkipBack,
  SkipForward,
  ThumbsDown,
  Ellipsis,
  MessageCircle,
  TextAlignStart,
  X,
  Repeat,
  Repeat1,
  Shuffle,
} from 'lucide-react'
import { useApp } from '../store/app'
import { catalog } from '../store/catalog'
import { tr } from '../store/i18n'
import { usePlayback, toggle, step, dislike, jump, repeat, shuffle } from '../store/player'
import { Cover, IconButton, Like, PlayGlyph, TrackRow } from '../components/ui'
import { Progress } from '../components/Player'
import { Lyrics } from '../components/Lyrics'
import { Notes, NowNote } from '../components/Notes'
import { own } from '../store/files'
import { Backdrop } from './Backdrop'

type Page = 'lyrics' | 'notes' | 'queue' | ''
export function Deck() {
  const { id, playing, loading, wave, queue, shuffled, repeat: mode, showWidget } = usePlayback()
  const song = catalog[id]
  const open = useApp((s) => s.open)
  const toast = useApp((s) => s.toast)
  const motionOn = useApp((s) => s.prefs.motion)
  const reduce = useReducedMotion() || !motionOn
  const node = useRef<HTMLDialogElement>(null),
    art = useRef<HTMLDivElement>(null)
  const [sub, panel] = useState<Page>('')
  const direction = useRef(1)
  const drag = useRef<
    { x: number; y: number; time: number; axis?: 'x' | 'y'; pointer: number } | undefined
  >(undefined)
  const busy = useRef(false)
  useEffect(() => {
    const d = node.current!
    d.showModal()
    if (!reduce)
      d.animate(
        [
          { transform: 'translateY(102%)', borderRadius: '36px' },
          { transform: 'none', borderRadius: '0px' },
        ],
        { duration: 460, easing: 'cubic-bezier(.22,.9,.25,1)' },
      )
    return () => d.close()
  }, [])
  // Keep the embedded player's consent/play control reachable on iOS.
  useEffect(() => {
    if (showWidget) open(null)
  }, [showWidget, open])
  function close() {
    if (sub) {
      panel('')
      return
    }
    const d = node.current!
    if (busy.current) return
    busy.current = true
    const done = () => {
      if (d.isConnected) open(null)
    }
    if (reduce) return done()
    d.animate(
      [
        { transform: d.style.transform || 'none' },
        { transform: 'translateY(103%)', borderRadius: '34px' },
      ],
      { duration: 290, easing: 'cubic-bezier(.38,0,.7,.5)', fill: 'forwards' },
    ).onfinish = done
  }
  function change(dir: 1 | -1) {
    direction.current = dir
    step(dir)
  }
  function start(e: PointerEvent<HTMLDivElement>) {
    if (
      !e.isPrimary ||
      busy.current ||
      sub ||
      (e.target as Element).closest('button,input,textarea,.timeline')
    )
      return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY, time: e.timeStamp, pointer: e.pointerId }
  }
  function move(e: PointerEvent) {
    const p = drag.current
    if (!p || p.pointer !== e.pointerId) return
    const x = e.clientX - p.x,
      y = e.clientY - p.y
    if (!p.axis && Math.hypot(x, y) > 7) p.axis = Math.abs(x) > Math.abs(y) ? 'x' : 'y'
    if (reduce) return
    if (p.axis === 'y') node.current!.style.transform = 'translate3d(0,' + Math.max(0, y) + 'px,0)'
    if (p.axis === 'x') art.current!.style.transform = 'translate3d(' + x * 0.66 + 'px,0,0)'
  }
  function finish(e: PointerEvent) {
    const p = drag.current
    if (!p || p.pointer !== e.pointerId) return
    drag.current = undefined
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y,
      velocity = Math.max(1, e.timeStamp - p.time)
    const ok = e.type === 'pointerup'
    if (ok && p.axis === 'y' && (dy > 105 || (dy > 36 && dy / velocity > 0.55))) return close()
    const target = p.axis === 'x' ? art.current! : node.current!
    if (!reduce && target.style.transform)
      target.animate([{ transform: target.style.transform }, { transform: 'none' }], {
        duration: 240,
        easing: 'ease-out',
      })
    target.style.transform = ''
    if (
      ok &&
      p.axis === 'x' &&
      (Math.abs(dx) > 65 || (Math.abs(dx) > 30 && Math.abs(dx) / velocity > 0.5))
    )
      change(dx < 0 ? 1 : -1)
    if (ok && p.axis === 'y' && dy < -72) panel('lyrics')
  }
  return (
    <dialog
      className="v-deck"
      ref={node}
      aria-label={wave ? tr('Моя волна') : tr('Сейчас играет')}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <Backdrop art={art} id={id} />
      <div className="v-grip" />
      <div
        ref={(el) => {
          if (el) el.inert = !!sub
        }}
        className="v-surface"
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={finish}
        onPointerCancel={finish}
      >
        <div className="v-head">
          <IconButton className="v-frost" label={tr('Свернуть')} onClick={close}>
            <ChevronDown />
          </IconButton>
          <strong>
            <AudioLines />
            {wave ? tr('Моя волна') : tr('Сейчас играет')}
          </strong>
          <IconButton className="v-frost" label={tr('Очередь')} onClick={() => panel('queue')}>
            <ListMusic />
          </IconButton>
        </div>
        <div className="v-art" ref={art}>
          <AnimatePresence initial={false} custom={direction.current}>
            <motion.div
              className="v-sleeve"
              key={id}
              data-song={id}
              custom={direction.current}
              variants={{
                in: (d: number) => ({ x: d * 80, opacity: 0 }),
                out: (d: number) => ({ x: -d * 105, opacity: 0 }),
              }}
              initial="in"
              animate={{ x: 0, opacity: 1 }}
              exit="out"
              transition={{ duration: reduce ? 0 : 0.34, ease: [0.23, 0.74, 0.3, 1] }}
            >
              <Cover cover={song.cover} />
            </motion.div>
          </AnimatePresence>
          {!own(id) && <NowNote large />}
        </div>
        <div className="v-info">
          <div key={id}>
            <b>{song.title}</b>
            <span>{song.artist}</span>
          </div>
          <IconButton label={tr('Действия с треком')} onClick={() => open({ kind: 'options', id })}>
            <Ellipsis />
          </IconButton>
        </div>
        <Progress />
        <div className="v-transport">
          <IconButton label={tr('Не нравится')} onClick={dislike}>
            <ThumbsDown />
          </IconButton>
          <IconButton label={tr('Предыдущий трек')} onClick={() => change(-1)}>
            <SkipBack fill="currentColor" />
          </IconButton>
          <IconButton
            className={'v-play' + (loading ? ' waiting' : '')}
            label={loading ? tr('Отменить загрузку') : playing ? tr('Пауза') : tr('Воспроизвести')}
            onClick={toggle}
          >
            <PlayGlyph playing={playing || loading} />
          </IconButton>
          <IconButton label={tr('Следующий трек')} onClick={() => change(1)}>
            <SkipForward fill="currentColor" />
          </IconButton>
          <Like id={id} />
        </div>
        <div className="v-tail">
          <button className="v-frost" onClick={() => panel('lyrics')}>
            <TextAlignStart />
            {tr('Текст песни')}
            <ChevronUp />
          </button>
          {!own(id) && (
            <IconButton
              className="v-frost"
              label={tr('Комментарии')}
              onClick={() => panel('notes')}
            >
              <MessageCircle />
            </IconButton>
          )}
        </div>
      </div>
      <AnimatePresence>
        {sub && (
          <motion.div
            className="v-detail"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ duration: reduce ? 0 : 0.36, ease: [0.22, 0.87, 0.24, 1] }}
          >
            <div className="v-heading">
              <h2>
                {tr(sub === 'lyrics' ? 'Текст песни' : sub === 'notes' ? 'Комментарии' : 'Очередь')}
              </h2>
              <IconButton
                className="v-frost"
                label={tr('Закрыть')}
                onClick={() => panel('')}
                autoFocus
              >
                <X />
              </IconButton>
            </div>
            {sub === 'lyrics' ? (
              <Lyrics key={id} id={id} />
            ) : sub === 'notes' ? (
              <Notes key={id} id={id} />
            ) : (
              <>
                <div className="flex gap-2">
                  <IconButton label={tr('Перемешать')} aria-pressed={shuffled} onClick={shuffle}>
                    <Shuffle />
                  </IconButton>
                  <IconButton
                    label={tr('Повторить очередь')}
                    aria-pressed={mode !== 'off'}
                    onClick={repeat}
                  >
                    {mode === 'one' ? <Repeat1 /> : <Repeat />}
                  </IconButton>
                </div>
                {queue.map((i) => (
                  <TrackRow
                    key={i}
                    id={i}
                    ids={queue}
                    options={false}
                    select={(n) => {
                      jump(n)
                      panel('')
                    }}
                  />
                ))}
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      {toast && (
        <div role="status" className="toast">
          {toast}
        </div>
      )}
    </dialog>
  )
}
