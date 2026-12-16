import { test, expect } from '@playwright/test'
import { defaults } from '../src/store/persistence'
import { parseLrc } from '../src/store/lrc'
import { matchSong, pasted, yandex, transferYM } from '../src/store/match'
import { register } from '../src/store/catalog'
import { rejected, rank } from '../src/store/wave'

test('Текст — повторяющиеся строки, дробные секунды и смещение', () => {
  expect(parseLrc('[ar:Band]\n[offset:-500]\n[00:22.2][00:04.50]Verse\n[00:00]First')).toEqual([
    { at: 0, line: 'First' },
    { at: 4, line: 'Verse' },
    { at: 21.7, line: 'Verse' },
  ])
})
const original = {
  title: 'First song',
  artist: 'Singer',
  duration: 200,
  key: '/one/original',
  path: '/one/original',
  genre: 'folk',
}
test('Перенос проверяет исполнителя, длительность и версию трека', () => {
  expect(yandex('https://music.yandex.ru/users/someone/playlists/2')).toBe(true)
  expect(yandex('https://music.yandex.ru/playlists/abc')).toBe(true)
  expect(yandex('https://example.org/playlists/abc')).toBe(false)
  const list = pasted('Singer — First song\nSomebody - A - B')
  expect(list.rows).toEqual([
    { title: 'First song', artist: 'Singer' },
    { title: 'A - B', artist: 'Somebody' },
  ])
  const wrong = [
    { ...original, artist: 'Other' },
    { ...original, title: 'First song remix' },
    { ...original, duration: 245 },
  ]
  expect(matchSong(original, wrong)).toBeUndefined()
  expect(matchSong(original, [...wrong, original])).toEqual(original)
})
test('Дизлайк исключает копию и снижает приоритет исполнителя', () => {
  const i = register(original)
  const copy = register({
    ...original,
    title: 'First Song (Official Audio)',
    key: '/another/one',
    path: '/another/one',
  })
  const next = register({ ...original, title: 'another song', key: '/one/song', path: '/one/song' })
  const other = register({
    ...original,
    artist: 'Other',
    title: 'second song',
    key: '/two/song',
    path: '/two/song',
  })
  const p = { ...defaults, dislikes: [i], favorites: [], recent: [] }
  expect(rejected(p)(copy)).toBe(true)
  expect(rank([i, copy, next, other], [], p, () => 0.4)).toEqual([other, next])
})
test('Вход восстанавливается после перезапуска, выход удаляет сессию', async ({ page }) => {
  let saved: string | null = null
  await page.exposeFunction('testVault', (op: string, token: string | null) => {
    if (op === 'load') return saved
    saved = op === 'clear' ? null : token
    return null
  })
  await page.addInitScript(
    (prefs) => {
      Object.assign(window, {
        isTauri: true,
        __TAURI_INTERNALS__: {
          invoke: async (cmd: string, a: any) => {
            if (cmd === 'saved_login') return (window as any).testVault(a.operation, a.token)
            if (cmd === 'sona_account') {
              if (a.body.action === 'signin' || a.body.action === 'pull') {
                return { nick: 'Listener', token: 'fixture', role: 'user', rev: 3, data: prefs }
              }
              return { rows: [] }
            }
            return null
          },
        },
      })
    },
    { ...defaults, online: false, onboard: true },
  )
  await page.goto('/')
  await page.fill('[name=nick]', 'Listener')
  await page.fill('[name=password]', 'test-fixture')
  await page.click('form .primary')
  await expect(page.locator('.hero')).toBeVisible()
  expect(saved).toBe('fixture')
  await page.reload()
  await expect(page.locator('.hero')).toBeVisible()
  await page.click('.avatar')
  await page.locator('.account').getByText('Выйти', { exact: true }).click()
  await page.locator('.account').getByText('Подтвердить', { exact: true }).click()
  await expect(page.locator('[name=nick]')).toBeVisible()
  expect(saved).toBeNull()
  await page.reload()
  await expect(page.locator('[name=nick]')).toBeVisible()
})

test('Перенос находит пропущенные песни в профиле и альбоме', async () => {
  let lookups = 0
  const second = { ...original, path: '/one/second', title: 'Song Two' }
  const result = await transferYM(
    'Singer — First song\nSinger — Song Two',
    new AbortController().signal,
    () => {},
    async (kind) => {
      if (kind === 'users') {
        lookups++
        return [{ ...original, title: 'Singer', path: '/one', key: '/one' }]
      }
      if (kind === 'popular') return [original]
      if (kind === 'artistSets') return [{ ...original, path: '/one/sets/album' }]
      if (kind === 'playlist') return [second]
      return []
    },
  )
  expect(lookups).toBe(1)
  expect(result.items.map((t) => t.path)).toEqual(['/one/original', '/one/second'])
  expect(result.missing).toHaveLength(0)
})
