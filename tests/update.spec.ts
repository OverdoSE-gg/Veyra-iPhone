import { test, expect, type Page } from '@playwright/test'
import { defaults } from '../src/store/persistence'
import { waveform, dynamics } from '../src/store/envelope'

test('Шкала сохраняет перепады в громкой записи, паузы и ширину выборки', () => {
  const loud = Array.from({ length: 1800 }, (_, i) =>
    i % 3 === 0 ? 100 : 70 + Math.floor(20 * Math.sin(i * 0.06)),
  )
  const bars = waveform(loud, 90)
  expect(bars).toHaveLength(90)
  expect(new Set(bars).size).toBeGreaterThan(12)
  expect(Math.min(...bars)).toBeGreaterThanOrEqual(8)
  expect(Math.max(...bars)).toBeLessThanOrEqual(90)
  expect(waveform([0, 0, 0], 999)).toEqual([8, 8, 8])
  expect(waveform([], 90)).toEqual([])
  const pulse = dynamics()
  for (let i = 0; i < 130; i++) pulse(0.8, 0.033)
  const steady = pulse(0.8, 0.033)
  expect(pulse(0.85, 0.033)).toBeGreaterThan(steady + 0.24)
  for (let i = 0; i < 28; i++) pulse(0, 0.033)
  expect(pulse(0, 0.033)).toBeLessThan(0.002)
})
async function setup(page: Page, onboard = true) {
  await page.addInitScript(
    (prefs) => {
      Object.assign(window, {
        isTauri: true,
        __TAURI_INTERNALS__: {
          invoke: async (_cmd: string, { body }: any) => {
            if (!body) return []
            const session = { token: 'test-only', nick: prefs.user.name, role: 'user', rev: 1 }
            if (body.action === 'signup') return { error: 'reserved' }
            if (body.action === 'signin') {
              if (body.nick === 'TlsCase') throw 'tls'
              return { ...session, data: prefs }
            }
            if (body.action === 'sync') {
              if (!navigator.onLine) throw 'network'
              if (body.data.user.name === 'TakenName') return { error: 'taken' }
              localStorage.setItem('test-prefs', JSON.stringify(body.data))
              return { ...session, nick: body.data.user.name, rev: body.rev + 1 }
            }
            return { rows: [], role: 'user' }
          },
        },
      })
    },
    { ...defaults, online: false, onboard },
  )
  await page.goto('/')
  await page.fill('[name=nick]', 'Listener')
  await page.fill('[name=password]', 'test-fixture')
}
test('Понятная ошибка HTTPS, занятый ник и повторное сохранение без потери правок', async ({
  page,
}) => {
  await setup(page, false)
  await page.fill('[name=nick]', 'TlsCase')
  await page.click('form .primary')
  await expect(page.getByRole('alert')).toContainText('сертификат')
  await page.fill('[name=nick]', 'Listener')
  await page.click('form .primary')
  await page.locator('.editNick input').fill('TakenName')
  await page.locator('.profileBottom button').click()
  await expect(page.getByRole('alert')).toContainText('занят')
  await expect(page.locator('.editNick input')).toHaveValue('TakenName')
  await page.locator('.editNick input').fill('NewName')
  await page.locator('.profileBottom button').click()
  await page.locator('.setupActions .primary').click()
  await expect(page.locator('.avatar b')).toHaveText('NewName')
})
test('Профиль с фото и баннером, достижения и палитра в разных окнах', async ({ page }) => {
  await setup(page, false)
  await page.click('form .primary')
  await page.locator('.profileBanner input').setInputFiles('public/covers/15.jpg')
  await expect(page.locator('.profileBanner button')).toHaveCount(2)
  await page.locator('.profileName input').setInputFiles('public/covers/11.jpg')
  await expect(page.locator('.resetPhoto')).toBeEnabled()
  await page.fill('.editNick input', 'Alex1234567890123456789012')
  for (const [width, height] of [
    [360, 520],
    [390, 844],
    [760, 640],
    [801, 680],
    [982, 879],
    [1024, 720],
    [1366, 768],
    [1440, 930],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height })
    const bad = await page
      .locator(
        '.entry,.profileColumns,.editNick,.badge,.meter,.achieve,.profileName,.profileBanner,.nickTabs,.profileFields',
      )
      .evaluateAll((els) =>
        els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.className),
      )
    expect(bad).toEqual([])
    const rect = await page.locator('.profileBanner button').last().boundingBox()
    const avatar = await page.locator('.portrait').boundingBox()
    expect(rect!.y + rect!.height).toBeLessThan(avatar!.y)
    if (width >= 982)
      expect((await page.locator('.entry').boundingBox())!.height).toBeLessThanOrEqual(height)
  }
  await page.getByRole('button', { name: 'Градиент' }).click()
  await expect(page.locator('.nickDialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.nickDialog')).toBeHidden()
  await page.locator('.profileBanner button').last().click()
  await expect(page.locator('.profileBanner button')).toHaveCount(1)
})
test('После восстановления сети отправляется последняя редакция медиатеки', async ({
  page,
  context,
}) => {
  await setup(page)
  await page.click('form .primary')
  await page.waitForSelector('.hero')
  await context.setOffline(true)
  await page.click('.now [aria-pressed]')
  await page.waitForTimeout(660)
  expect(await page.evaluate(() => localStorage.getItem('test-prefs'))).toBeNull()
  await context.setOffline(false)
  await expect
    .poll(() =>
      page.evaluate(() => JSON.parse(localStorage.getItem('test-prefs') || '{}').favorites),
    )
    .toEqual([0])
})
test('Волна движется до запуска и после паузы, реагирует на звук и на отключение анимации', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await setup(page)
  await page.click('form .primary')
  const canvas = page.locator('.ribbon canvas')
  const snapshot = () => canvas.evaluate((el) => (el as HTMLCanvasElement).toDataURL())
  const idle = await snapshot()
  await expect.poll(snapshot).not.toBe(idle)
  await page.click('.hero .primary')
  await expect(page.locator('.hero .primary')).toHaveText('Пауза')
  const power = await page.locator('.ribbon').evaluate(async (el) => {
    const levels: number[] = []
    for (let i = 0; i < 25; i++) {
      await new Promise((r) => setTimeout(r, 70))
      levels.push(+(el as HTMLElement).style.getPropertyValue('--lit'))
    }
    return Math.max(...levels) - Math.min(...levels)
  })
  expect(power).toBeGreaterThan(0.05)
  await page.click('.hero .primary')
  await page.waitForTimeout(750)
  const paused = await snapshot()
  await expect.poll(snapshot).not.toBe(paused)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.waitForTimeout(350)
  const still = await snapshot()
  await page.waitForTimeout(320)
  expect((await snapshot()) === still).toBeTruthy()
})
test('Перемотка в плеере не оставляет рамку при щелчке', async ({ page }) => {
  await setup(page)
  await page.click('form .primary')
  await page.click('.now-title')
  const slider = page.locator('.big-player .timeline')
  await slider.locator('input').click()
  await expect(slider).toHaveCSS('outline-style', 'none')
  await expect
    .poll(async () => Number(await slider.locator('input').inputValue()))
    .toBeGreaterThan(15)
  await page.keyboard.press('ArrowLeft')
  await expect(slider).toHaveCSS('outline-style', 'solid')
})

test('Поле кода появляется только после ответа о зарезервированном имени', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await setup(page)
  await page.locator('.gate .options button').nth(1).click()
  await page.fill('[name=password]', 'test-fixture')
  await expect(page.locator('[name=invite]')).toHaveCount(0)
  await page.locator('form .primary').click()
  await expect(page.locator('[name=invite]')).toBeVisible()
  await page.fill('[name=nick]', 'AnotherListener')
  await expect(page.locator('[name=invite]')).toHaveCount(0)
})
