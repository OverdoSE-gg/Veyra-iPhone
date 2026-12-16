import { tr } from '../store/i18n'
import { awards } from '../store/awards'
import { useApp } from '../store/app'
import type { CSSProperties } from 'react'
const symbols: Record<string, string> = {
  sunrise: '#ffb348',
  trail: '#ff7338',
  heart: '#ff6692',
  broken: '#ff546a',
  tide: '#50deca',
  echo: '#bb8efd',
  disc: '#80baff',
}
export function Badges() {
  const p = useApp((s) => s.prefs)
  const rows = awards(p)
  return (
    <div className="achieve">
      <h3>
        {tr('Достижения')}{' '}
        <span>
          {rows.filter((a) => p.badges.includes(a.id) || a.progress >= a.goal).length}/{rows.length}
        </span>
      </h3>
      <div className="badge-grid">
        {rows.map((a) => {
          const earned = p.badges.includes(a.id) || a.progress >= a.goal
          const color = symbols[a.id]
          const progress = earned ? a.goal : Math.max(0, Math.min(a.goal, a.progress))
          return (
            <div
              key={a.id}
              className={'badge ' + (earned ? 'earned' : '')}
              style={{ '--badge': color } as CSSProperties}
            >
              <div className="coin">
                <i style={{ maskImage: 'url(/chalk/' + a.id + '.png)' }} />
              </div>
              <div className="award-info">
                <div>
                  <b>{a.name}</b>
                  <em>{earned ? tr('Получено') : progress + ' / ' + a.goal}</em>
                </div>
                <small>{a.hint}</small>
                <div
                  className="meter"
                  role="progressbar"
                  aria-label={a.name}
                  aria-valuemin={0}
                  aria-valuemax={a.goal}
                  aria-valuenow={progress}
                >
                  <i style={{ width: (100 * progress) / a.goal + '%' }} />
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
