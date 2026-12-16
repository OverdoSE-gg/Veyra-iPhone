import { tr } from '../store/i18n'

import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../store/app'
import { links, type transfer } from '../store/transfer'
import { useCloud, ingest } from '../store/service'
import { transferYM, yandex } from '../store/match'
export function ImportList({ path }: { path?: string }) {
  const [url, input] = useState(path ? (yandex(path) ? path : 'https://soundcloud.com' + path) : '')
  const [result, show] = useState<Awaited<ReturnType<typeof transfer>> & { missing?: string[] }>()
  const [pending, busy] = useState(false),
    [status, say] = useState('')
  const [name, rename] = useState('')
  const { prefs, open, update } = useApp()
  const online = useCloud((s) => s.available) && prefs.online
  const go = useNavigate()
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  async function read() {
    const task = new AbortController()
    controller.current = task
    busy(true)
    say(tr('Читаю список треков…'))
    try {
      if (yandex(url) || !url.trim().startsWith('https://')) {
        const data = await transferYM(url, task.signal, (n, total) =>
          say(tr('Проверено') + ' ' + n + ' / ' + total),
        )
        if (!task.signal.aborted) {
          show(data)
          rename(data.title)
          say('')
        }
        return
      }
      const data = await links(url, task.signal, (n, total) =>
        say(tr('Получено ') + n + tr(' из ') + total),
      )
      if (task.signal.aborted) return
      show(data)
      rename(data.title)
      say('')
    } catch (err) {
      if (!task.signal.aborted) say(String(err).replace(/^Error: /, ''))
    } finally {
      busy(false)
    }
  }
  function save() {
    if (!result || !name.trim()) return
    if (prefs.lists.length >= 120) return say(tr('Достигнут лимит плейлистов'))
    if (prefs.lists.some((l) => l.name.toLowerCase() === name.trim().toLowerCase()))
      return say(tr('Имя занято. Выберите другое.'))
    const id = crypto.randomUUID?.() || String(Date.now())
    const tracks = ingest(result.items)
    update({ lists: [{ id, name: name.trim(), tracks }, ...prefs.lists] })
    open(null)
    go('/playlists/' + id)
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!pending && online) result ? save() : void read()
      }}
    >
      <p className="secondary mb-4">SoundCloud · Яндекс Музыка</p>
      <label>
        {tr('Ссылка или список песен')}
        <textarea
          rows={3}
          className="text-field"
          required
          disabled={pending}
          value={url}
          onChange={(e) => {
            input(e.target.value)
            show(undefined)
            say('')
          }}
          placeholder={tr('Плейлист, ссылки на треки SoundCloud или строки «Артист — Трек»')}
        />
      </label>
      {pending && (
        <button
          type="button"
          className="secondary-btn"
          onClick={() => {
            controller.current?.abort()
            say('')
          }}
        >
          {tr('Отменить')}
        </button>
      )}
      {pending && <div className="sc-pending" />}
      {result && (
        <>
          <label>
            {tr('Название')}
            <input
              value={name}
              onChange={(e) => rename(e.target.value)}
              required
              maxLength={60}
              className="text-field"
            />
          </label>
          <p>
            {tr('Доступно треков —')}
            {result.items.length}
            {result.total ? tr(' из ') + result.total : ''}
          </p>
          {(!result.total || result.items.length < result.total) && (
            <p role="alert" className="accent">
              {tr(
                'Состав может быть неполным. Будут перенесены только доступные записи без повторов.',
              )}
            </p>
          )}
          {!!result.missing?.length && (
            <details>
              <summary>
                {tr('Не найдены')} · {result.missing.length}
              </summary>
              {result.missing.map((x, i) => (
                <p key={i}>{x}</p>
              ))}
            </details>
          )}
          <ol className="import-tracks">
            {result.items.map((t) => (
              <li key={t.path} className="truncate">
                {t.artist} · {t.title}
              </li>
            ))}
          </ol>
        </>
      )}
      {result && result.items.length < result.total && !pending && (
        <button
          type="button"
          className="secondary-btn"
          onClick={() => {
            show(undefined)
            void read()
          }}
        >
          {tr('Проверить ещё раз')}
        </button>
      )}
      <p className="mb-4" role="status">
        {status}
      </p>
      <button className="primary w-full" disabled={pending || !online}>
        {result
          ? tr('Перенести в медиатеку')
          : pending
            ? tr('Получаю треки…')
            : tr('Проверить плейлист')}
      </button>
    </form>
  )
}
