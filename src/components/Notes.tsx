import { Role } from './Profile'
import { tr } from '../store/i18n'
import { Face, trackKey, request } from './Community'
import { useState, useEffect } from 'react'
import { MessageCircle, Send, Trash2 } from 'lucide-react'
import { time } from '../store/catalog'
import { useApp } from '../store/app'
import { usePosition, seek, usePlayback } from '../store/player'
import { IconButton } from './ui'
export function NowNote({ large = false }: { large?: boolean }) {
  const id = usePlayback((s) => s.id)
  const [notes, setNotes] = useState<
    { role?: string; nick: string; avatar: string; at: number; text: string }[]
  >([])
  useEffect(() => {
    let live = true
    setNotes([])
    const load = () =>
      request<{ rows: typeof notes }>('notes', { track: trackKey(id) })
        .then((r) => {
          if (live) setNotes(r.rows)
        })
        .catch(() => {})
    load()
    const timer = setInterval(load, 30000)
    window.addEventListener('commentsChanged', load)
    return () => {
      live = false
      clearInterval(timer)
      window.removeEventListener('commentsChanged', load)
    }
  }, [id])
  const panel = useApp((s) => s.panel)
  const pos = usePosition((s) => Math.floor(s * 4) / 4)
  const note = notes.find((c) => pos + 0.24 >= c.at && pos < c.at + 4)
  if (!note || (!large && panel)) return null
  return (
    <div role="status" className={'now-note ' + (large ? 'inline-note' : 'floating-note')}>
      <b>
        <Face {...note} /> {time(note.at)} <Role role={note.role || 'user'} /> {note.nick}
      </b>{' '}
      {note.text}
    </div>
  )
}
export function Notes({ id }: { id: number }) {
  const { prefs, update } = useApp()
  const [text, write] = useState('')
  const [at, capture] = useState<number>()
  const pos = usePosition((s) => Math.floor(s))
  type Row = {
    id: string
    at: number
    text: string
    role?: string
    nick: string
    avatar: string
    mine: boolean
  }
  const [message, say] = useState('')
  const [waiting, loading] = useState(true)
  const [version, refresh] = useState(0)
  const [comments, rows] = useState<Row[]>([]),
    [pending, wait] = useState(false)
  const fail = (e: Error) => say(e.message)
  useEffect(() => {
    let live = true
    rows([])
    const load = () =>
      request<{ rows: Row[] }>('notes', { track: trackKey(id) })
        .then((r) => {
          if (live) {
            rows(r.rows)
            say('')
          }
        })
        .catch((e) => {
          if (live) fail(e)
        })
        .finally(() => {
          if (live) loading(false)
        })
    load()
    const t = setInterval(load, 15000)
    window.addEventListener('online', load)
    return () => {
      live = false
      clearInterval(t)
      window.removeEventListener('online', load)
    }
  }, [id, version])
  return (
    <div className="notes">
      <h3>
        {tr('Комментарии')} <span>{comments.length || ''}</span>
      </h3>
      {message && (
        <p role="alert">
          {message}{' '}
          <button className="accent" onClick={() => refresh((n) => n + 1)}>
            {tr('Повторить')}
          </button>
        </p>
      )}
      <div className="thread">
        {waiting ? (
          <div className="sc-pending" />
        ) : (
          !comments.length &&
          !message && (
            <div className="quiet">
              <i
                className="chalk7"
                aria-hidden="true"
                style={{ maskImage: 'url(/chalk/echo.png)' }}
              />
              <b>{tr('Здесь пока тихо')}</b>
              <p>{tr('Выберите момент на дорожке и оставьте первый комментарий.')}</p>
            </div>
          )
        )}
        {comments.map((c) => (
          <div key={c.id} className="note-row">
            <button className="accent" onClick={() => seek(c.at)}>
              {time(c.at)}
            </button>
            <span>
              <Face {...c} /> <Role role={c.role || 'user'} /> <b>{c.nick}</b> {c.text}
            </span>
            {c.mine && (
              <IconButton
                label={tr('Удалить комментарий')}
                onClick={() =>
                  request('erase', { cid: c.id })
                    .then(() => {
                      window.dispatchEvent(new Event('commentsChanged'))
                      rows(comments.filter((r) => r.id !== c.id))
                      update({ comments: prefs.comments.filter((n) => n.id !== c.id) })
                    })
                    .catch(fail)
                }
              >
                <Trash2 size={15} />
              </IconButton>
            )}
          </div>
        ))}
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (!text.trim() || prefs.comments.length >= 1000) return
          if (pending) return
          wait(true)
          try {
            const result = await request<{ rows: Row[] }>('comment', {
              track: trackKey(id),
              text: text.trim(),
              at: at ?? usePosition.getState(),
            })
            rows(result.rows)
            say('')
            window.dispatchEvent(new Event('commentsChanged'))
            update({
              comments: [
                {
                  id: result.rows.find((r) => r.mine)!.id,
                  track: id,
                  text: text.trim(),
                  at: at ?? usePosition.getState(),
                  name: prefs.user.name,
                },
                ...useApp.getState().prefs.comments,
              ],
            })
            write('')
            capture(undefined)
          } catch (e) {
            fail(e as Error)
          } finally {
            wait(false)
          }
        }}
      >
        <MessageCircle size={17} />
        <button
          type="button"
          className="accent"
          title={tr('Взять текущую позицию')}
          onClick={() => capture(usePosition.getState())}
        >
          {time(at ?? pos)}
        </button>
        <input
          maxLength={200}
          aria-label={tr('Комментарий к моменту')}
          placeholder={tr('Комментарий к моменту')}
          value={text}
          onChange={(e) => {
            if (!text) capture(usePosition.getState())
            write(e.target.value)
            if (!e.target.value) capture(undefined)
          }}
        />
        <button
          aria-label={tr('Сохранить комментарий')}
          disabled={pending || !text.trim() || prefs.comments.length >= 1000}
        >
          <Send size={18} />
        </button>
      </form>
      <small>
        {prefs.comments.length >= 1000
          ? tr('Достигнут лимит в 1000 комментариев.')
          : tr('Видно всем пользователям Veyra')}
      </small>
    </div>
  )
}
