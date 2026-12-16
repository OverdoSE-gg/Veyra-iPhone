import { useEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { catalog } from '../store/catalog'
import { usePosition, usePlayback, seek, playList } from '../store/player'
import { tr } from '../store/i18n'
import { own } from '../store/files'
import { parseLrc } from '../store/lrc'
export function Lyrics({ id }: { id: number }) {
  const song = catalog[id]
  const [loaded, set] = useState<{ synced?: string; plain?: string }>()
  const [rows, lines] = useState<ReturnType<typeof parseLrc>>([])
  const pos = usePosition(),
    current = usePlayback((s) => s.id)
  const active = rows.reduce((last, r, i) => (current === id && r.at <= pos + 0.08 ? i : last), -1)
  const playing = usePlayback((s) => s.playing)
  const pending = useRef<number | null>(null)
  useEffect(() => {
    if (current === id && playing && pending.current !== null) {
      seek(pending.current)
      pending.current = null
    }
  }, [current, id, playing])
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let live = true
    if (own(id)) {
      set({})
      return
    }
    invoke<{ synced?: string; plain?: string }>('directory', {
      kind: 'lyrics',
      query: song.title,
      artist: song.artist,
    })
      .then((v) => {
        if (live) {
          set(v || {})
          lines(parseLrc(v?.synced || ''))
        }
      })
      .catch(() => {
        if (live) set({})
      })
    return () => {
      live = false
    }
  }, [id, song])
  useEffect(() => {
    const el = root.current
    const row = el?.children[active] as HTMLElement | undefined
    if (el && (row || active === -1))
      el.scrollTo({
        top: row ? row.offsetTop - (el.clientHeight - row.offsetHeight) * 0.44 : 0,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      })
  }, [active])
  return (
    <>
      <h3>{song.title}</h3>
      <p className="secondary">{song.artist}</p>
      {!loaded ? (
        <div className="sc-pending" />
      ) : rows.length ? (
        <div ref={root} className="lyric5">
          {rows.map((r, i) => (
            <button
              key={i}
              aria-current={active === i}
              onClick={() => {
                if (current !== id) {
                  pending.current = r.at
                  playList([id])
                } else seek(r.at)
              }}
            >
              {r.line}
            </button>
          ))}
        </div>
      ) : (
        <p className="plainLyrics">{loaded.plain || tr('Текст пока недоступен')}</p>
      )}
      {!!(loaded?.synced || loaded?.plain) && <small> LRCLIB</small>}
    </>
  )
}
