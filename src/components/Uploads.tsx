import { useState, useEffect, useRef } from 'react'
import { Upload, Trash2 } from 'lucide-react'
import { tr } from '../store/i18n'
import { library, upload, removeFile } from '../store/files'
import { useApp } from '../store/app'
import { catalog } from '../store/catalog'
import { TrackRow, IconButton } from './ui'
import { pick, resetPlayer, usePlayback } from '../store/player'
export function Uploads() {
  const [ids, set] = useState<number[]>([]),
    [msg, say] = useState(''),
    [busy, wait] = useState(false)
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    library()
      .then(set)
      .catch(() => {})
  }, [])
  return (
    <section className="uploads5">
      <div>
        <h2>{tr('Мои загрузки')}</h2>
        <input
          type="file"
          hidden
          multiple
          ref={ref}
          accept="audio/*"
          onChange={async (e) => {
            const files = Array.from(e.currentTarget.files || [])
            e.currentTarget.value = ''
            wait(true)
            try {
              for (const file of files) {
                await upload(file, say)
                set(await library())
              }
              say('')
            } catch (e) {
              say((e as Error).message)
            } finally {
              wait(false)
            }
          }}
        />
        <button className="secondary-btn" disabled={busy} onClick={() => ref.current?.click()}>
          <Upload size={16} />
          {tr('Загрузить трек')}
        </button>
      </div>
      {msg && <p role="status">{msg}</p>}
      {ids.map((id) => (
        <div key={id} className="uploadRow">
          <TrackRow ids={ids} id={id} select={() => pick(id, ids)} />
          <IconButton
            label={tr('Удалить загрузку')}
            onClick={async () => {
              if (!confirm(tr('Удалить загрузку') + ' «' + catalog[id].title + '»?')) return
              try {
                await removeFile(id)
                const { prefs, update } = useApp.getState()
                const omit = (i: number) => i !== id
                if (usePlayback.getState().queue.includes(id)) resetPlayer()
                update({
                  favorites: prefs.favorites.filter(omit),
                  recent: prefs.recent.filter(omit),
                  lists: prefs.lists.map((l) => ({ ...l, tracks: l.tracks.filter(omit) })),
                })
                set(ids.filter(omit))
              } catch (e) {
                say((e as Error).message)
              }
            }}
          >
            <Trash2 size={16} />
          </IconButton>
        </div>
      ))}
    </section>
  )
}
