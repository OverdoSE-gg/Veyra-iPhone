import { tr } from './i18n'
import { create } from 'zustand'
import { invoke, isTauri } from '@tauri-apps/api/core'
import { snapshot, restore, type Preferences } from './persistence'

interface Session {
  discordId?: string
  libraryKey?: string
  token: string
  nick: string
  role: 'user' | 'dev' | 'active' | 'support'
  rev: number
  status: 'idle' | 'saving' | 'saved' | 'failed' | 'conflict'
  issue: string
}
const guest: Session = { token: '', nick: '', role: 'user', rev: 0, status: 'idle', issue: '' }
export const useSession = create<Session>(() => guest)
export const apiMessages: Record<string, string> = {
  storage: 'Закончилось место для загрузок.',
  trackSize: 'Файл больше 24 МБ',
  format: 'Формат не поддерживается',
  network: 'Нет связи с Veyra. Проверьте подключение и повторите попытку.',
  timeout: 'Сервер долго не отвечает. Попробуйте ещё раз или смените узел VPN.',
  dns: 'Не удалось найти overdoze.su. Проверьте DNS и подключение VPN.',
  tls: 'Не удалось проверить сертификат overdoze.su. Проверьте дату и время устройства и настройки VPN.',
  proxy: 'Прокси не отвечает или требует входа. Проверьте настройки устройства.',
  redirect: 'Вместо Veyra пришло перенаправление. Проверьте подключение к сети.',
  denied: 'Сеть или хостинг отклонили запрос. Попробуйте другой узел VPN.',
  endpoint: 'Служба аккаунтов не найдена на сайте Veyra.',
  response:
    'Вместо данных Veyra получен неожиданный ответ. Проверьте подключение и версию сервера.',
  data: 'Сервер не принял данные профиля.',
  action: 'Обновите сервер Veyra.',
  offline: 'Нет подключения к сети. Повторите попытку после подключения.',
  server: 'Ошибка сервера Veyra.',
  setup: 'Сервер Veyra ещё не настроен.',
  nickname: 'Ник от 3 до 26 символов. Разрешены буквы, цифры, точка, дефис и подчёркивание.',
  password: 'Выберите пароль от 10 символов.',
  reserved: 'Это имя зарезервировано.',
  taken: 'Этот ник уже занят.',
  credentials: 'Проверьте ник и данные для входа.',
  rate: 'Слишком много попыток. Попробуйте позже.',
  code: 'Код неверный или устарел.',
  session: 'Войдите заново.',
  size: 'Медиатека превышает 4 МБ.',
  conflict: 'Есть изменения с другого устройства.',
  spotify: 'Поиск Spotify пока доступен через сайт сервиса.',
  missing: 'Плейлист больше недоступен.',
}
export type Answer = {
  discordId?: string
  error?: string
  version?: number
  libraryKey?: string
  token: string
  role: Session['role']
  data: unknown
  nick: string
  rev: number
}
export async function api<T = Answer>(action: string, fields: object = {}): Promise<T> {
  try {
    const r = await invoke<T & { error?: string }>('sona_account', { body: { ...fields, action } })
    if (r.error) throw r.error
    return r
  } catch (e) {
    const code = String(e)
    throw Object.assign(
      Error(
        tr(
          code === 'network' && !navigator.onLine
            ? apiMessages.offline
            : apiMessages[code] || apiMessages.network,
        ),
      ),
      { code },
    )
  }
}
export const hasNative = isTauri()
let guestData: Preferences,
  dirty: Preferences | undefined,
  timer: ReturnType<typeof setTimeout>,
  current: Promise<void> | undefined
export function enter(result: Answer, local: Preferences, copy: boolean) {
  const data = result.data
    ? restore(result.data)
    : {
        ...(copy
          ? local
          : restore({
              version: 1,
              lists: [],
              favorites: [],
              recent: [],
              mood: 'Любое',
              volume: 0.7,
              motion: true,
              theme: 'dark',
            })),
        user: {
          ...(copy
            ? local.user
            : {
                color: 'fox' as const,
                avatar: '',
                custom: '#ff7744',
                end: '#f78be5',
                style: 'solid' as const,
              }),
          name: result.nick,
        },
        locale: local.locale,
      }
  if (result.libraryKey) data.online = true
  guestData = local
  useSession.setState({
    ...guest,
    token: result.token,
    libraryKey: result.libraryKey,
    nick: result.nick,
    role: result.role,
    discordId: result.discordId,
    rev: result.rev,
    status: 'saved',
  })
  return data
}
export function scheduleSave(p: Preferences) {
  dirty = p
  clearTimeout(timer)
  if (useSession.getState().status === 'conflict') return
  useSession.setState({ status: 'saving' })
  timer = setTimeout(() => void flush(), 440)
}
export async function flush(): Promise<void> {
  if (current) {
    await current
    if (dirty && useSession.getState().status === 'saving') return flush()
    return
  }
  const { token, rev, status } = useSession.getState()
  if (!token || !dirty || status === 'conflict') return
  clearTimeout(timer)
  const prefs = dirty
  dirty = undefined
  current = (async () => {
    try {
      const r = await api('sync', { token, rev, data: snapshot(prefs) })
      if (useSession.getState().token === token)
        useSession.setState({
          rev: r.rev,
          role: r.role,
          nick: r.nick,
          status: dirty ? 'saving' : 'saved',
          issue: '',
        })
    } catch (e) {
      if (useSession.getState().token === token) {
        dirty ??= prefs
        const issue = (e as Error).message
        useSession.setState({
          status: (e as { code?: string }).code === 'conflict' ? 'conflict' : 'failed',
          issue,
        })
      }
    }
  })()
  await current
  current = undefined
}
// Sync the edited nickname and images before changing the signed-in identity.
export async function submitProfile(prefs: Preferences, commit: () => void) {
  await flush()
  const session = useSession.getState()
  if (!session.token || session.status === 'conflict')
    throw Error(session.issue || tr(apiMessages.session))
  if (current || dirty) throw Error(session.issue || tr('Сохраняю…'))
  const { token, rev } = session
  useSession.setState({ status: 'saving', issue: '' })
  let error: Error | undefined
  current = (async () => {
    try {
      const r = await api('sync', { token, rev, data: snapshot(prefs) })
      if (useSession.getState().token !== token) throw Error(tr(apiMessages.session))
      useSession.setState({
        rev: r.rev,
        nick: r.nick,
        role: r.role,
        status: dirty ? 'saving' : 'saved',
        issue: '',
      })
      commit()
    } catch (e) {
      error = e as Error
      if (useSession.getState().token === token) {
        const conflict = (e as { code?: string }).code === 'conflict'
        useSession.setState({
          status: conflict ? 'conflict' : dirty ? 'saving' : 'saved',
          issue: conflict ? error.message : '',
        })
      }
    }
  })()
  await current
  current = undefined
  if (error) throw error
}
if (typeof window !== 'undefined')
  window.addEventListener('online', () => {
    if (dirty && useSession.getState().status === 'failed') {
      useSession.setState({ status: 'saving' })
      void flush()
    }
  })
export async function refresh() {
  const { token } = useSession.getState()
  const r = await api('pull', { token })
  if (token !== useSession.getState().token || !r.data) throw Error(tr(apiMessages.network))
  const data = restore(r.data)
  dirty = undefined
  clearTimeout(timer)
  useSession.setState({ rev: r.rev, nick: r.nick, status: 'saved', role: r.role, issue: '' })
  return data
}
export async function leave() {
  const { token } = useSession.getState()
  clearTimeout(timer)
  dirty = undefined
  await clearSaved()
  useSession.setState({ ...guest, libraryKey: undefined, discordId: undefined })
  await api('logout', { token }).catch(() => {})
  return guestData
}

const saved = (operation: 'load' | 'save' | 'clear', token?: string) =>
  invoke<string | null>('saved_login', { operation, token: token || null })
export const clearSaved = () => saved('clear')
export const remember = (token: string) => saved('save', token)
export async function resumeSession(local: Preferences) {
  if (!hasNative) return
  const token = await saved('load').catch(() => null)
  if (typeof token !== 'string' || !token) return
  try {
    const answer = await api('pull', { token })
    if (!answer.nick || !answer.role) throw new Error(tr(apiMessages.response))
    return enter({ ...answer, token }, local, false)
  } catch (e) {
    if ((e as { code: string }).code === 'session') {
      await clearSaved()
      return
    }
    throw e
  }
}
