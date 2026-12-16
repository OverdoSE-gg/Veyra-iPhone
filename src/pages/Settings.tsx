import { useSession } from '../store/account'
import { Radio } from 'lucide-react'
import { tr } from '../store/i18n'
import { Moon, Sun, Sparkles } from 'lucide-react'
import { useApp } from '../store/app'
import { Reset } from '../components/Community'

import { usePhone } from '../phone/layout'
export function SettingsPage({ setup = false }: { setup?: boolean }) {
  const {
    prefs: { theme, motion, accent, shade, dislikes, background, gradientEnd, discord },
    update,
  } = useApp()
  const mobile = usePhone()
  const connected = useSession((s) => !!s.discordId)
  return (
    <div className="preferences">
      {!setup && <h1>{tr('Настройки')}</h1>}
      <section className="setting-group">
        <h2>{tr('Оформление')}</h2>
        <div className="themeDemo">
          <div>
            <i />
            <i />
            <i />
          </div>
          <span className="miniInk" />
          <span className="miniLines" />
          <b>▶</b>
        </div>
        <div className="options flex gap-3">
          <button aria-pressed={theme === 'dark'} onClick={() => update({ theme: 'dark' })}>
            <Moon />
            {tr('Тёмная')}
          </button>
          <button aria-pressed={theme === 'light'} onClick={() => update({ theme: 'light' })}>
            <Sun />
            {tr('Светлая')}
          </button>
        </div>
        <h3 className="my-4">{tr('Цвет акцента')}</h3>
        <div className="swatches">
          {[
            '#ff573b',
            '#ff713b',
            '#ff8632',
            '#ff9e32',
            '#ffb64b',
            '#ff495e',
            '#f38f6d',
            '#ffe079',
            '#ee98ff',
            '#998aff',
            '#79ceff',
            '#58d6b4',
            '#ffffff',
          ].map((v, i) => (
            <button
              key={v}
              aria-pressed={v === accent}
              aria-label={
                [
                  tr('Коралл'),
                  tr('Мандарин'),
                  tr('Апельсин'),
                  tr('Мёд'),
                  tr('Янтарь'),
                  tr('Клубника'),
                  tr('Персик'),
                  tr('Лимон'),
                  tr('Орхидея'),
                  tr('Лаванда'),
                  tr('Небо'),
                  tr('Мята'),
                  tr('Белый'),
                ][i]
              }
              onClick={() => update({ accent: v })}
              style={{ background: v }}
            />
          ))}
        </div>
        {theme === 'dark' && (
          <>
            <h3 className="my-4">{tr('Фон')}</h3>
            <div className="options flex gap-2 flex-wrap">
              {(['graphite', 'night', 'ink', 'cocoa', 'navy', 'plum', 'fog'] as const).map(
                (v, i) => (
                  <button key={v} aria-pressed={v === shade} onClick={() => update({ shade: v })}>
                    {
                      [
                        tr('Графит'),
                        tr('Ночь'),
                        tr('Чёрный'),
                        tr('Кофе'),
                        tr('Океан'),
                        tr('Слива'),
                        tr('Туман'),
                      ][i]
                    }
                  </button>
                ),
              )}
            </div>
          </>
        )}
        <h3 className="my-4">{tr('Заливка')}</h3>
        <div className="options flex gap-2 flex-wrap items-center">
          <button
            aria-pressed={background === 'plain'}
            onClick={() => update({ background: 'plain' })}
          >
            {tr('Однотонная')}
          </button>
          <button
            aria-pressed={background === 'gradient'}
            onClick={() => update({ background: 'gradient' })}
          >
            {tr('Градиент')}
          </button>
          {background === 'gradient' && (
            <input
              aria-label={tr('Второй цвет')}
              className="tone6"
              type="color"
              value={gradientEnd}
              onChange={(e) => update({ gradientEnd: e.target.value })}
            />
          )}
        </div>
        <div className="setting-line">
          <Sparkles />
          {tr('Анимации')}
          <button
            aria-label={tr('Анимации')}
            role="switch"
            aria-checked={motion}
            className="switch"
            onClick={() => update({ motion: !motion })}
          >
            <span />
          </button>
        </div>
        {!setup && !mobile && (
          <div className="setting-line">
            <Radio />
            {tr('Трек в Discord')}
            {!connected && <small className="secondary">{tr('Не подключён')}</small>}
            <button
              disabled={!connected}
              className="switch"
              aria-label={tr('Трек в Discord')}
              role="switch"
              aria-checked={connected && discord}
              onClick={() => update({ discord: !discord })}
            >
              <span />
            </button>
          </div>
        )}
      </section>
      {!setup && dislikes.length > 0 && (
        <button className="secondary-btn mt-4" onClick={() => update({ dislikes: [] })}>
          {tr('Сбросить дизлайки (')}
          {dislikes.length})
        </button>
      )}
      {!setup && (
        <section className="settingsFoot">
          <Reset />
          <span>Veyra {mobile ? '0.7.0' : '0.6.1'}</span>
        </section>
      )}
    </div>
  )
}
