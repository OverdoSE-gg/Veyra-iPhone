import { tr } from '../store/i18n'
import { scheduleSave, useSession } from './account'
import { awards } from './awards'
import { create } from 'zustand'
import { defaults, saveSettings, type Preferences } from './persistence'

export type Panel =
  | { kind: 'queue' | 'player' | 'add' | 'profile' }
  | { kind: 'import'; path?: string }
  | { kind: 'choose'; id: number }
  | { kind: 'options' | 'lyrics'; id: number }
  | { kind: 'new'; track?: number }

type UI = {
  prefs: Preferences
  update: (patch: Partial<Preferences>) => void
  panel: Panel | null
  open: (panel: Panel | null) => void
  toggleLike: (id: number) => void
  toast: string
  notify: (text: string) => void
}
export const useApp = create<UI>((set, get) => ({
  prefs: defaults,
  update: (patch) =>
    set((state) => {
      const prefs = { ...state.prefs, ...patch }
      if ('volume' in patch) return { prefs }
      const earned = awards(prefs).filter(
        (a) => a.progress >= a.goal && !prefs.badges.includes(a.id),
      )
      if (!earned.length) return { prefs }
      prefs.badges = [...prefs.badges, ...earned.map((a) => a.id)]
      return { prefs, toast: tr('Открыт значок «') + earned.at(-1)!.name + '»' }
    }),
  panel: null,
  open: (panel) => set({ panel }),
  toggleLike: (id) => {
    const { favorites } = get().prefs
    get().update({
      dislikes: get().prefs.dislikes.filter((x) => x !== id),
      favorites: favorites.includes(id) ? favorites.filter((t) => t !== id) : [id, ...favorites],
    })
  },
  toast: '',
  notify: (toast) => set({ toast }),
}))

let confirmed: Preferences | undefined
// A successful pull should never change the revision of a remote library.
export function installSnapshot(prefs: Preferences) {
  confirmed = prefs
  useApp.setState({ prefs, panel: null })
  confirmed = undefined
}
export function acceptProfile(sent: Preferences) {
  const now = useApp.getState().prefs
  const merged = { ...now, user: sent.user }
  // A concurrent play, like or volume change still needs to be saved.
  if (
    Object.keys(now).every(
      (k) => k === 'user' || now[k as keyof Preferences] === sent[k as keyof Preferences],
    )
  )
    confirmed = merged
  useApp.setState({ prefs: merged })
  confirmed = undefined
}
export async function hydrate() {
  try {
    useApp.setState({ prefs: defaults })
  } catch {
    useApp
      .getState()
      .notify(tr('Не удалось прочитать настройки. Изменения действуют до перезапуска.'))
    return
  }
  // Serialize writes so a slower IPC call cannot overwrite a newer setting.
  let pending = Promise.resolve()
  let delay: ReturnType<typeof setTimeout>
  function persist(prefs: Preferences) {
    pending = pending
      .then(() => saveSettings(prefs))
      .catch(() => {
        useApp.getState().notify(tr('Не удалось сохранить изменения на устройстве'))
      })
  }
  useApp.subscribe(({ prefs }, previous) => {
    if (prefs === previous.prefs || prefs === confirmed) return
    if (useSession.getState().token) {
      scheduleSave(prefs)
      return
    }
    clearTimeout(delay)
    if (prefs.volume !== previous.prefs.volume) delay = setTimeout(() => persist(prefs), 150)
    else persist(prefs)
  })
}
