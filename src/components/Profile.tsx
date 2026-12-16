import { tr } from '../store/i18n'
import { Picker } from './Picker'
import { submitProfile, useSession } from '../store/account'
import { useEffect, useRef } from 'react'
import { useState, type CSSProperties } from 'react'
import { Badges } from './Badges'
import {
  Camera,
  ImagePlus,
  Trash2,
  Undo2,
  Pencil,
  Check,
  Moon,
  Sun,
  ChevronDown,
  X,
} from 'lucide-react'
import { acceptProfile, useApp } from '../store/app'
import type { Preferences } from '../store/persistence'
type User = Preferences['user']
const palette = ['#ff8247', '#ffb648', '#e292ff', '#64d2e1', '#ef6b91', '#8fa0ff', '#70dfad']
export function foxColor(name: string) {
  const hash = Array.from(name.trim().toLowerCase()).reduce(
    (a, c) => (Math.imul(a, 31) + c.codePointAt(0)!) >>> 0,
    0,
  )
  return palette[(hash + 4) % palette.length]
}
export function Mark() {
  const role = useSession((s) => s.role)
  return <Role role={role} />
}
export function Role({ role }: { role: string }) {
  return (
    <i
      className="roleMark"
      role="img"
      aria-label={tr(
        (
          {
            user: 'Слушатель',
            dev: 'Команда Veyra',
            active: 'Активный слушатель',
            support: 'Поддержал Veyra',
          } as Record<string, string>
        )[role] || 'Veyra',
      )}
      style={{
        maskImage:
          'url(/chalk/' +
          (['dev', 'active', 'support', 'user'].includes(role) ? role : 'user') +
          '.svg)',
      }}
    />
  )
}
function useFox(user: User) {
  const [photoColor, setPhoto] = useState('')
  useEffect(() => {
    setPhoto('')
    if (!user.avatar) return
    let cancelled = false
    const im = new Image()
    im.onload = () => {
      if (cancelled) return
      const c = document.createElement('canvas')
      c.width = c.height = 1
      const ctx = c.getContext('2d')!
      ctx.drawImage(im, 0, 0, 1, 1)
      const rgb = Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3))
      const light = Math.max(0, 198 - Math.max(...rgb))
      setPhoto('rgb(' + rgb.map((n) => n + light).join(',') + ')')
    }
    im.src = user.avatar
    return () => {
      cancelled = true
    }
  }, [user.avatar])
  return photoColor || foxColor(user.name)
}
export function Identity({ user, change }: { user: User; change?: () => void }) {
  const fox = useFox(user)
  const nick = user.color === 'custom' ? user.custom : user.color === 'fox' ? fox : undefined
  const photo = user.avatar ? (
    <img src={user.avatar} alt="" className="fox-pic" />
  ) : (
    <svg className="fox-pic" viewBox="0 0 48 48" aria-hidden style={{ color: fox }}>
      <circle cx="24" cy="24" r="24" fill="currentColor" />
      <path d="M9 10 20 17H28L39 10 36 29 24 39 12 29Z" fill="#171521" />
      <path d="M13 25Q21 25 24 33Q27 25 35 25L24 35Z" fill="currentColor" />
    </svg>
  )
  return (
    <>
      {change ? (
        <button
          type="button"
          className="portrait"
          aria-label={tr('Сменить фото')}
          title={tr('Сменить фото')}
          onClick={change}
        >
          {photo}
          <span>
            <Camera size={14} />
          </span>
        </button>
      ) : (
        photo
      )}
      <span
        className={'username ' + user.color + ' nick-' + user.style}
        style={{ '--nick': nick, '--end': user.end } as CSSProperties}
      >
        <Mark />
        <b>{user.name}</b>
      </span>
    </>
  )
}
async function picture(file: File, wide = false) {
  if (file.size > 6000000 || !/^image\/(png|jpeg|webp)$/.test(file.type)) throw Error()
  const bitmap = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  canvas.width = wide ? 800 : 160
  canvas.height = wide ? 240 : 160
  const n = Math.min(bitmap.width, (bitmap.height * canvas.width) / canvas.height),
    h = (n * canvas.height) / canvas.width
  canvas
    .getContext('2d')!
    .drawImage(
      bitmap,
      (bitmap.width - n) / 2,
      (bitmap.height - h) / 2,
      n,
      h,
      0,
      0,
      canvas.width,
      canvas.height,
    )
  bitmap.close()
  const data = canvas.toDataURL('image/webp', 0.85)
  if (data.startsWith('data:image/webp;')) return data
  // Safari may silently encode PNG instead. Keep existing WebP-only account format.
  const { default: encode } = await import('@jsquash/webp/encode.js')
  const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
  const bytes = new Uint8Array(await encode(pixels, { quality: 82 }))
  let text = ''
  for (let i = 0; i < bytes.length; i += 8192)
    text += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return 'data:image/webp;base64,' + btoa(text)
}
export function ProfileEditor({ next }: { next?: () => void }) {
  const { prefs, update, open } = useApp()
  const [draft, set] = useState<User>(() => ({
    ...prefs.user,
    color: prefs.user.color === 'custom' ? 'custom' : 'fox',
  }))
  const [error, warn] = useState('')
  const [pending, busy] = useState(false)
  const [pick, picking] = useState(false)
  const banner = useRef<HTMLInputElement>(null),
    avatar = useRef<HTMLInputElement>(null)
  const picker = useRef<HTMLDialogElement>(null)
  const fox = useFox(draft)
  const dark = prefs.theme === 'dark'
  const nick = draft.name.trim()
  const file = (wide: boolean) => (
    <input
      type="file"
      hidden
      ref={wide ? banner : avatar}
      accept="image/png,image/jpeg,image/webp"
      onChange={async (e) => {
        const f = e.target.files?.[0]
        e.target.value = ''
        if (!f) return
        busy(true)
        warn('')
        try {
          const data = await picture(f, wide)
          if (data.length > (wide ? 260000 : 90000)) throw Error()
          set((old) => ({ ...old, [wide ? 'banner' : 'avatar']: data }))
        } catch {
          warn(tr('Выберите PNG, JPEG или WebP до 6 МБ.'))
        } finally {
          busy(false)
        }
      }}
    />
  )
  function showPicker() {
    picking(true)
    picker.current?.showModal()
  }
  async function save() {
    if (pending) return
    if (!/^[\p{L}\p{N}_.-]{3,26}$/u.test(nick)) {
      warn(tr('Ник от 3 до 26 символов. Разрешены буквы, цифры, точка, дефис и подчёркивание.'))
      return
    }
    const snapshot = { ...useApp.getState().prefs, user: { ...draft, name: nick } }
    busy(true)
    warn('')
    try {
      await submitProfile(snapshot, () => acceptProfile(snapshot))
      if (next) next()
      else open(null)
    } catch (e) {
      warn((e as Error).message)
    } finally {
      busy(false)
    }
  }
  return (
    <div className="profileColumns">
      <fieldset disabled={pending} className="profileFields">
        <div className="profileCard">
          <div
            className={draft.banner ? 'profileBanner' : 'profileBanner sketch5'}
            style={{ backgroundImage: draft.banner ? 'url(' + draft.banner + ')' : undefined }}
          >
            {file(true)}
            <button
              title={tr('Баннер')}
              aria-label={tr('Баннер')}
              onClick={() => banner.current?.click()}
            >
              <ImagePlus size={16} />
              {tr('Баннер')}
            </button>
            {draft.banner && (
              <button
                aria-label={tr('Убрать баннер')}
                title={tr('Убрать баннер')}
                onClick={() => set({ ...draft, banner: '' })}
              >
                <Trash2 size={16} />
              </button>
            )}
          </div>
          <div className="profileName">
            {file(false)}
            <Identity
              user={{ ...draft, name: nick || prefs.user.name }}
              change={() => avatar.current?.click()}
            />
            {draft.avatar && (
              <button
                className="resetPhoto"
                aria-label={tr('Вернуть лису')}
                title={tr('Вернуть лису')}
                onClick={() => set({ ...draft, avatar: '' })}
              >
                <Undo2 size={17} />
              </button>
            )}
          </div>
        </div>
        <div className="accountFields6">
          <label className="editNick">
            {tr('Ник')}
            <span>
              <input
                maxLength={26}
                className="text-field"
                autoComplete="off"
                value={draft.name}
                onChange={(e) => {
                  set({ ...draft, name: e.target.value })
                  warn('')
                }}
              />
              <Pencil size={16} />
            </span>
          </label>
          <label className="editBio">
            {tr('О себе')}
            <input
              className="text-field"
              maxLength={140}
              value={draft.bio || ''}
              onChange={(e) => set({ ...draft, bio: e.target.value })}
            />
          </label>
        </div>
        <div className="designLine">
          <span>{tr('Цвет ника')}</span>
          <div className="choicePair">
            <button
              aria-pressed={draft.color === 'fox'}
              onClick={() => set({ ...draft, color: 'fox' })}
            >
              <i style={{ background: fox }} />
              {tr('Как аватар')}
            </button>
            <button
              aria-pressed={draft.color === 'custom'}
              onClick={() => {
                set({ ...draft, color: 'custom' })
                showPicker()
              }}
            >
              <i style={{ background: draft.custom }} />
              {tr('Свой')}
              <ChevronDown size={14} />
            </button>
          </div>
        </div>
        <div className="nickTabs" role="group" aria-label={tr('Стиль ника')}>
          {(['solid', 'gradient', 'glow'] as const).map((style, i) => (
            <button
              key={style}
              aria-pressed={draft.style === style}
              onClick={() => {
                set({ ...draft, style })
                if (style === 'gradient') showPicker()
              }}
            >
              {[tr('Обычный'), tr('Градиент'), tr('Свечение')][i]}
            </button>
          ))}
        </div>
        <dialog
          className="nickDialog"
          ref={picker}
          onClick={(e) => {
            if (e.target === picker.current) picker.current.close()
          }}
          onClose={() => picking(false)}
          onCancel={(e) => e.stopPropagation()}
        >
          <div>
            <header>
              <h3>{tr('Палитра')}</h3>
              <button aria-label={tr('Закрыть')} onClick={() => picker.current?.close()}>
                <X size={19} />
              </button>
            </header>
            {pick && (
              <div className="pickerRow">
                {draft.color === 'custom' && (
                  <Picker
                    label={tr('Цвет ника')}
                    value={draft.custom}
                    onChange={(custom) => set({ ...draft, custom })}
                  />
                )}
                {draft.style === 'gradient' && (
                  <Picker
                    label={tr('Второй цвет')}
                    value={draft.end}
                    onChange={(end) => set({ ...draft, end })}
                  />
                )}
              </div>
            )}
            <div className="nickSample">
              <Identity user={draft} />
              <button className="primary" onClick={() => picker.current?.close()}>
                {tr('Готово')}
              </button>
            </div>
          </div>
        </dialog>
        <div className="profileToggles">
          {next && (
            <div className="locale5">
              <span>{tr('Язык')}</span>
              <div>
                {(['ru', 'en'] as const).map((v) => (
                  <button
                    key={v}
                    aria-pressed={prefs.locale === v}
                    onClick={() => update({ locale: v })}
                  >
                    {v === 'ru' ? 'Русский' : 'English'}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div>
            <span>{tr('Тема')}</span>
            <button className="modeKey" onClick={() => update({ theme: dark ? 'light' : 'dark' })}>
              {dark ? <Moon size={16} /> : <Sun size={16} />}
              {tr(dark ? 'Тёмная' : 'Светлая')}
            </button>
          </div>
          {(['likesPublic', 'hideLists'] as const).map((key, i) => {
            const checked = i === 0 ? !draft.likesPublic : !!draft.hideLists
            const label = i === 0 ? tr('Скрывать лайки') : tr('Скрывать плейлисты')
            return (
              <div key={key}>
                <span>{label}</span>
                <button
                  role="switch"
                  aria-label={label}
                  aria-checked={checked}
                  className="switch"
                  onClick={() => set({ ...draft, [key]: !draft[key] })}
                >
                  <span />
                </button>
              </div>
            )
          })}
        </div>
        <div className="profileBottom">
          {error ? (
            <p role="alert">{error}</p>
          ) : (
            nick !== prefs.user.name && (
              <small>{tr('После сохранения вход будет по новому нику.')}</small>
            )
          )}
          <button className="primary w-full" disabled={pending || !nick} onClick={save}>
            <Check size={18} />
            {tr(pending ? 'Сохраняю…' : 'Сохранить профиль')}
          </button>
        </div>
      </fieldset>
      <Badges />
    </div>
  )
}
