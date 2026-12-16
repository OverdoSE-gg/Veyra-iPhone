import { tr } from '../store/i18n'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { flush, leave, refresh, useSession } from '../store/account'
import { installSnapshot } from '../store/app'
import { resetPlayer } from '../store/player'
export function Account() {
  const s = useSession(),
    go = useNavigate()
  const [error, warn] = useState(''),
    [confirm, ask] = useState('')
  if (s.token)
    return (
      <section className="account">
        <h3>@{s.nick}</h3>
        <p className={s.issue ? 'issue5' : ''}>
          {s.status === 'saving' ? tr('Сохраняю…') : s.issue || tr('Медиатека синхронизирована')}
        </p>
        <div className="flex gap-3 flex-wrap my-2">
          {s.status === 'failed' && (
            <button className="accent" onClick={() => void flush()}>
              {tr('Повторить')}
            </button>
          )}
          <button onClick={() => ask('pull')}>{tr('Загрузить с сервера')}</button>
          <button
            onClick={async () => {
              await flush()
              ask('logout')
            }}
          >
            {tr('Выйти')}
          </button>
        </div>
        {confirm && (
          <div>
            <p>
              {s.status !== 'saved'
                ? tr('Несохранённые изменения будут потеряны. Продолжить?')
                : confirm === 'pull'
                  ? tr('Заменить данные на этом устройстве серверной версией?')
                  : tr('Выйти из аккаунта?')}
            </p>
            <div className="flex gap-3">
              <button
                className="accent"
                onClick={async () => {
                  try {
                    const p = confirm === 'pull' ? await refresh() : await leave()
                    resetPlayer()
                    installSnapshot(p)
                    go('/')
                  } catch (e) {
                    warn((e as Error).message)
                  }
                }}
              >
                {tr('Подтвердить')}
              </button>
              <button onClick={() => ask('')}>{tr('Отмена')}</button>
            </div>
          </div>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
    )
  return null
}
