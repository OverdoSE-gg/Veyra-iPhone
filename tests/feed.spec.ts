import { test, expect } from '@playwright/test'
import { defaults } from '../src/store/persistence'

test('6 и 20 рекомендаций, повторный лайк не меняет порядок и прокрутку, поиск дополняется', async ({
  page,
}) => {
  await page.addInitScript(
    (prefs) => {
      let batch = 0
      const artist = {
        path: '/avtosport',
        key: '/avtosport',
        title: 'автоспорт',
        artist: 'автоспорт',
      }
      const track = (i: number) => ({
        path: '/artist-' + i + '/song-' + i,
        key: '/artist-' + i + '/song-' + i,
        genre: 'indie',
        duration: 160,
        artist: 'Artist ' + i,
        title: 'Song ' + i,
      })
      Object.assign(window, {
        isTauri: true,
        __TAURI_INTERNALS__: {
          invoke: async (cmd: string, a: any) => {
            if (cmd === 'sona_account') {
              if (a.body.action === 'signin' || a.body.action === 'sync')
                return {
                  token: 'test-only',
                  nick: prefs.user.name,
                  role: 'user',
                  rev: (a.body.rev || 0) + 1,
                  data: prefs,
                }
              return { rows: [] }
            }
            if (cmd === 'sc_browse') {
              if (a.kind === 'users')
                return [...Array.from({ length: 6 }, (_, i) => track(i)), artist]
              if (a.kind === 'artist' && a.q === artist.key)
                return Array.from({ length: 18 }, (_, i) => ({
                  ...track(i),
                  artist: artist.artist,
                }))
              if (a.kind === 'tracks' && a.q === 'автоспорт')
                return Array.from({ length: 10 }, (_, i) => ({
                  ...track(i + 10),
                  artist: artist.artist,
                }))
              if (a.kind === 'tracks' || a.kind === 'related')
                return Array.from({ length: 12 }, () => track(++batch + 200))
              return []
            }
            if (cmd === 'sc_artwork') throw Error('no artwork')
            return null
          },
        },
      })
    },
    { ...defaults, online: true, onboard: true },
  )
  await page.goto('/')
  await page.fill('[name=nick]', 'Listener')
  await page.fill('[name=password]', 'test-fixture')
  await page.click('form .primary')
  const rows = page.locator('.discovery .track')
  await rows.first().waitFor()
  const scroller = page.locator('#page')
  await expect(rows).toHaveCount(6)
  await page.locator('[href="#/trends"]').first().click()
  await expect(rows).toHaveCount(20)
  await rows.nth(18).evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const state = async () => ({
    titles: await rows.locator('b').allTextContents(),
    top: await scroller.evaluate((el) => el.scrollTop),
  })
  const initial = await state()
  expect(initial.titles.length).toBe(20)
  expect(new Set(initial.titles).size).toBe(initial.titles.length)
  const like = rows.nth(18).locator('[aria-pressed]').first()
  for (const pressed of ['true', 'false', 'true']) {
    await like.click()
    await expect(like).toHaveAttribute('aria-pressed', pressed)
    await page.waitForTimeout(350)
    expect(await state()).toEqual(initial)
  }
  await page.click('.refresh5')
  await expect(rows).toHaveCount(20)
  await expect
    .poll(async () => (await state()).titles.every((t) => !initial.titles.includes(t)))
    .toBeTruthy()
  await page.fill('#quick-search', 'автоспорт')
  await expect(page.locator('.cloud .row-main')).toHaveCount(20)
  await expect(page.locator('.cloud .select-tool')).toHaveCSS(
    'background-color',
    'rgba(0, 0, 0, 0)',
  )
})
