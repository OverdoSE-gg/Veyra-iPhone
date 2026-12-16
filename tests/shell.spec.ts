import { defaults } from '../src/store/persistence'
import { test, expect, type Page } from '@playwright/test'

const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const nav = (p: Page, name: string) => p.getByRole('link', { name, exact: true })
async function login(page: Page) {
  await page.locator('[name=nick]').fill('Listener')
  await page.locator('[name=password]').fill('test-fixture')
  await page.locator('form .primary').click()
  await expect(page.locator('.sidebar, .v-tabs').first()).toBeAttached()
}
async function restart(page: Page) {
  await page.waitForTimeout(580)
  await page.reload()
  await login(page)
}
test.beforeEach(async ({ page }) => {
  // Exercise the same account gate as Windows with a disposable in-page IPC adapter.
  await page.addInitScript(
    (initial) => {
      const store = () => JSON.parse(localStorage.getItem('sona.ui.v1') || 'null') || initial
      const ipc = async (cmd: string, { body }: any) => {
        if (cmd !== 'sona_account') return []
        const session = { role: 'user', nick: store().user.name, token: 'test-only', rev: 1 }
        if (body.action === 'signin') return { ...session, data: store() }
        if (body.action === 'sync') {
          localStorage.setItem('sona.ui.v1', JSON.stringify(body.data))
          return { ...session, nick: body.data.user.name, rev: body.rev + 1 }
        }
        const comments = JSON.parse(localStorage.getItem('testNotes') || '[]')
        if (body.action === 'comment')
          comments.unshift({
            ...body,
            mine: true,
            id: String(comments.length),
            nick: session.nick,
            avatar: '',
          })
        const rows =
          body.action === 'erase' ? comments.filter((c: any) => c.id !== body.cid) : comments
        localStorage.setItem('testNotes', JSON.stringify(rows))
        return {
          rows: body.action === 'notes' || body.action === 'comment' ? rows : [],
          role: 'user',
        }
      }
      Object.assign(window, { __TAURI_INTERNALS__: { invoke: ipc }, isTauri: true })
    },
    { ...defaults, online: false, onboard: true },
  )
  await page.goto('/')
  await login(page)

  await expect(page.getByRole('heading', { name: 'Моя волна' })).toBeVisible()
})
test('Навигация, история и ввод в поле поиска с главной', async ({ page }) => {
  await page.keyboard.press('Space')
  await expect(btn(page, 'Пауза')).toBeVisible()
  const input = page.getByRole('textbox', { name: 'Поиск музыки' })
  await input.click()
  await input.pressSequentially('Mira', { delay: 60 })
  await expect(input).toHaveValue('Mira')
  await expect(page.locator('.track')).toHaveCount(2)
  await nav(page, 'История').click()
  await expect(page.locator('.track')).toHaveCount(1)
  await btn(page, 'Назад').click()
  await expect(input).toHaveValue('Mira')
  await btn(page, 'Вперёд').click()
  await expect(page).toHaveURL(/#\/history/)
  await page.keyboard.press('Control+k')
  await expect(input).toBeFocused()
  await input.fill('неизвестный артист')
  await expect(page.getByText('Ничего не найдено')).toBeVisible()
  await btn(page, 'Очистить поиск').click()
  await expect(page.locator('.track')).toHaveCount(12)
})
test('Тема, анимации и любимые треки сохраняются', async ({ page }) => {
  await btn(page, 'Светлая тема').click()
  await page.locator('.now [aria-pressed]').click()
  await nav(page, 'Настройки').click()
  await page.getByRole('switch', { name: 'Анимации' }).click()
  await restart(page)
  await expect(page.locator('.shell')).toHaveAttribute('data-theme', 'light')
  await nav(page, 'Настройки').click()
  await expect(page.getByRole('switch', { name: 'Анимации' })).not.toBeChecked()
  await nav(page, 'Любимые треки').click()
  await expect(page.locator('.track')).toHaveCount(1)
  await expect(page.locator('main .track').getByText('Afterglow', { exact: true })).toHaveCount(1)
})
test('Звук, переход между разделами, очередь и клавиши', async ({ page }) => {
  await page.keyboard.press('Space')
  await expect(btn(page, 'Пауза')).toBeVisible()
  const seek = page.getByRole('slider', { name: 'Позиция воспроизведения' })
  await expect.poll(async () => Number(await seek.inputValue())).toBeGreaterThan(0.45)
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.now b')).toHaveText('Slow Motion')
  await nav(page, 'Главная').click()
  await expect(btn(page, 'Пауза')).toBeVisible()
  await btn(page, 'Очередь').click()
  await expect(page.getByRole('dialog').locator('.track')).toHaveCount(12)
  await page.keyboard.press('Escape')
  await btn(page, 'Развернуть плеер').click()
  const slider = page.getByRole('dialog').getByRole('slider', { name: 'Позиция воспроизведения' })
  await slider.click()
  await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThan(15)
  await page.getByRole('dialog').getByRole('button', { name: 'Пауза', exact: true }).click()
  await page.keyboard.press('Escape')
  await expect(btn(page, 'Воспроизвести')).toBeVisible()
})
test('Создание и наполнение плейлиста', async ({ page }) => {
  await btn(page, 'Создать плейлист').click()
  await page.getByRole('dialog').getByText('Создать плейлист').click()
  await page.getByLabel('Название').fill('Выходные')
  await btn(page, 'Создать').click()
  await expect(page.getByText('Здесь пока тихо')).toBeVisible()
  await nav(page, 'Открыть поиск').click()
  await btn(page, 'Ещё · Afterglow').click()
  await btn(page, 'Добавить в плейлист').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await restart(page)
  await nav(page, 'Выходные').click()
  await expect(page.locator('main .track').getByText('Afterglow', { exact: true })).toBeVisible()
})
test('Автоматическая волна, обложка, смена трека и повтор', async ({ page }) => {
  await expect(btn(page, 'Настроить')).toHaveCount(0)
  await page.locator('.hero .primary').click()
  await expect(page.locator('.hero .primary')).toHaveText('Пауза')
  const first = (await page.locator('.now b').textContent())!
  await expect(page.locator('.wave-song b')).toHaveText(first)
  await expect(page.locator('.covers').first().locator('.album')).toHaveCount(12)
  await btn(page, 'Следующий трек').click()
  await expect(page.locator('.now b')).not.toHaveText(first)
  await expect(page.locator('.wave-song b')).not.toHaveText(first)
  await btn(page, 'Повторить очередь').click()
  await btn(page, 'Повторить трек').click()
  await expect(btn(page, 'Выключить повтор')).toBeVisible()
  await page.locator('.hero .primary').click()
  await expect(page.locator('.hero .primary')).toHaveText('Продолжить')
})
test('Локальный каталог работает без внешних запросов', async ({ page }) => {
  const external: string[] = []
  page.on('request', (r) => {
    if (/^http/.test(r.url()) && !r.url().startsWith('http://127.0.0.1:4173/'))
      external.push(r.url())
  })
  await restart(page)
  await page.locator('.album').first().click()
  await expect(btn(page, 'Пауза')).toBeVisible()
  expect(external).toEqual([])
})
test('Телефон, нижняя навигация и разворот плеера', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await nav(page, 'Медиатека').click()
  await expect(btn(page, 'Создать плейлист')).toBeVisible()
  await nav(page, 'Поиск').click()
  await expect(page.getByRole('textbox')).toBeFocused()
  await page.getByRole('textbox').fill('Drift')
  await page.locator('.row-main').first().click()
  await btn(page, 'Открыть плеер · Drift').click()
  await expect(page.getByRole('dialog').getByText('Сейчас играет')).toBeVisible()
  await btn(page, 'Свернуть').click()
  await btn(page, 'Профиль и настройки').click()
  await btn(page, 'Настройки').click()
  await expect(page.getByRole('heading', { name: 'Настройки' })).toBeVisible()
  await expect(page.getByRole('switch', { name: 'Анимации' })).toBeVisible()
})
test('Страницы помещаются по ширине от 320 до 1920 пикселей', async ({ page }) => {
  for (const width of [320, 360, 390, 540, 600, 760, 768, 900, 1024, 1152, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 800 })
    const overflow = await page.evaluate(() =>
      ['.topbar', '#page', '.hero', '.player'].filter((s) => {
        const el = document.querySelector(s)!
        return el.scrollWidth > el.clientWidth + 1
      }),
    )
    expect(overflow, 'width ' + width).toEqual([])
  }
})
test('Прокрутка обложек и быстрые переходы между треками', async ({ page }) => {
  await btn(page, 'Листать обложки вперёд').click()
  await expect.poll(() => page.locator('.covers').evaluate((e) => e.scrollLeft)).toBeGreaterThan(80)
  await btn(page, 'Листать обложки назад').click()
  await expect.poll(() => page.locator('.covers').evaluate((e) => e.scrollLeft)).toBeLessThan(2)
  await nav(page, 'Поиск').click()
  await page.locator('#quick-search').pressSequentially('afterglow')
  await expect(page.locator('#quick-search')).toHaveValue('afterglow')
  await page.locator('.row-main').first().click()
  await btn(page, 'Следующий трек').click({ clickCount: 2 })
  await expect(page.locator('.now b')).toHaveText('Neon Dreams')
  await btn(page, 'Предыдущий трек').click()
  await expect(page.locator('.now b')).toHaveText('Slow Motion')
  await expect(btn(page, 'Пауза')).toBeVisible()
})
test('Профиль сохраняет фото, цвет и ник', async ({ page }) => {
  await btn(page, 'Профиль и настройки').click()
  await expect(page.getByLabel('Ник', { exact: true })).toHaveValue('Listener')
  await page.getByLabel('Ник', { exact: true }).fill('Тест')
  await page.locator('.profileName input[type=file]').setInputFiles('src-tauri/icons/128x128.png')
  await expect(btn(page, 'Вернуть лису')).toBeVisible()
  await btn(page, 'Свой').click()
  await page.getByLabel('Цвет ника', { exact: true }).fill('#81fedc')
  await btn(page, 'Готово').click()
  await btn(page, 'Градиент').click()
  await expect(page.getByLabel('Второй цвет')).toBeVisible()
  await btn(page, 'Готово').click()
  await btn(page, 'Сохранить профиль').click()
  await restart(page)
  await expect(page.locator('.avatar .custom.nick-gradient b')).toHaveText('Тест')
  await expect(page.locator('.avatar img.fox-pic')).toHaveAttribute('src', /^data:image\/webp/)
})
test('Играть следующим переносит трек без дубликата', async ({ page }) => {
  await nav(page, 'Поиск').click()
  await btn(page, 'Ещё · Drift').click()
  await btn(page, 'Играть следующим').click()
  await btn(page, 'Следующий трек').click()
  await expect(page.locator('.now b')).toHaveText('Drift')
  await btn(page, 'Очередь').click()
  await expect(page.getByRole('dialog').locator('.track')).toHaveCount(12)
})
test('Лисий след — двенадцать разных треков в одном плейлисте', async ({ page }) => {
  test.setTimeout(60000)
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      this.playbackRate = 4
      return play.call(this)
    }
  })
  await page.evaluate((p) => localStorage.setItem('sona.ui.v1', JSON.stringify(p)), {
    ...defaults,
    online: false,
    onboard: true,
    lists: [{ id: 'test', name: 'Вместе', tracks: [6, 2, 0, 1, 3, 4, 5, 7, 8, 9, 10, 11] }],
    listens: { test: [1, 3, 4, 5, 7, 8, 9, 10, 11] },
  })
  await restart(page)
  await page.locator('.my-lists a').first().click()
  const tracks = page.locator('main .row-main')
  for (let i = 0; i < 3; i++) {
    await tracks.nth(i).click()
    await expect
      .poll(
        () =>
          page.evaluate(
            () => JSON.parse(localStorage.getItem('sona.ui.v1') || '{}').listens?.test?.length ?? 0,
          ),
        { timeout: 14500 },
      )
      .toBe(i + 10)
  }
  await restart(page)
  await btn(page, 'Профиль и настройки').click()
  await expect(page.locator('.badge.earned').filter({ hasText: 'Лисий след' })).toBeVisible()
})

test('Пустая библиотека, перенос и выбор плейлиста', async ({ page }) => {
  await expect(page.locator('.my-lists a')).toHaveCount(0)
  await btn(page, 'Создать плейлист').click()
  await btn(page, 'Перенести плейлист').click()
  await expect(page.getByLabel('Ссылка или список песен')).toBeVisible()
  await page.keyboard.press('Escape')
  await nav(page, 'Поиск').click()
  await btn(page, 'Ещё · Afterglow').click()
  await btn(page, 'Добавить в плейлист').click()
  await page.getByLabel('Название').fill('Раз')
  await btn(page, 'Создать').click()
  await expect(page.locator('main .track').getByText('Afterglow', { exact: true })).toBeVisible()
  await btn(page, 'Создать плейлист').click()
  await page.getByRole('dialog').getByText('Создать плейлист').click()
  await page.getByLabel('Название').fill('Два')
  await btn(page, 'Создать').click()
  await nav(page, 'Поиск').click()
  await btn(page, 'Ещё · Drift').click()
  await btn(page, 'Добавить в плейлист').click()
  await page.getByRole('dialog').getByText('Два').click()
  await page.keyboard.press('Escape')
  await nav(page, 'Два').click()
  await expect(page.getByRole('main').getByText('Drift')).toBeVisible()
  await nav(page, 'Раз').click()
  await expect(page.getByRole('main').getByText('Drift')).toHaveCount(0)
})
test('Комментарий привязан к моменту, сохраняется и удаляется', async ({ page }) => {
  await btn(page, 'Развернуть плеер').click()
  const dlg = page.getByRole('dialog')
  const seek = dlg.getByRole('slider', { name: 'Позиция воспроизведения' })
  await seek.click()
  await expect.poll(async () => Number(await seek.inputValue())).toBeGreaterThan(10)
  await page.getByLabel('Комментарий к моменту').fill('Здесь вступают барабаны')
  await btn(page, 'Сохранить комментарий').click()
  await expect(dlg.locator('.now-note')).toContainText('Здесь вступают барабаны')
  await restart(page)
  await btn(page, 'Развернуть плеер').click()
  await expect(dlg.locator('.note-row')).toContainText('Здесь вступают барабаны')
  await dlg.locator('.note-row .accent').click()
  await expect(dlg.locator('.now-note')).toBeVisible()
  await btn(page, 'Удалить комментарий').click()
  await expect(dlg.locator('.note-row')).toHaveCount(0)
})

test('English and new accent survive restart', async ({ page }) => {
  await nav(page, 'Настройки').click()
  await expect(page.getByText('Горячие клавиши')).toHaveCount(0)
  await expect(btn(page, 'English')).toHaveCount(0)
  await page.evaluate((p) => localStorage.setItem('sona.ui.v1', JSON.stringify(p)), {
    ...defaults,
    online: false,
    onboard: true,
    locale: 'en',
  })
  await restart(page)
  await nav(page, 'Settings').click()
  await btn(page, 'Ocean').click()
  await btn(page, 'Peach').click()
  await restart(page)
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.locator('.shell')).toHaveAttribute('data-shade', 'navy')
  await nav(page, 'Home').click()
  await expect(page.getByRole('heading', { name: 'My Wave' })).toBeVisible()
  await btn(page, 'Profile and settings').click()
  await expect(page.getByText('Heartbreaker')).toBeVisible()
})
test('Выбор нескольких треков, переименование, удаление', async ({ page }) => {
  await nav(page, 'Поиск').click()
  await btn(page, 'Выбрать треки').click()
  await page.locator('.multi-row').nth(0).click()
  await page.locator('.multi-row').nth(2).click()
  await page.getByLabel('Название', { exact: true }).fill('Пара')
  await page.locator('.select-tool .accent').click()
  await nav(page, 'Пара').click()
  await expect(page.locator('.track')).toHaveCount(2)
  await btn(page, 'Переименовать плейлист').click()
  await page.getByLabel('Новое название').fill('Двойка')
  await btn(page, 'Сохранить').click()
  await expect(nav(page, 'Двойка')).toBeVisible()
  await btn(page, 'Удалить плейлист').click()
  await btn(page, 'Удалить').click()
  await restart(page)
  await expect(nav(page, 'Двойка')).toHaveCount(0)
})
test('20 дизлайков, значки и палитра на узком экране', async ({ page }) => {
  await page.evaluate((p) => localStorage.setItem('sona.ui.v1', JSON.stringify(p)), {
    ...defaults,
    online: false,
    onboard: true,
    dislikes: Array.from({ length: 20 }, (_, i) => -i - 1),
  })
  await page.setViewportSize({ width: 340, height: 735 })
  await restart(page)
  await btn(page, 'Профиль и настройки').click()
  await expect(page.locator('.badge.earned').filter({ hasText: 'Серцеед' })).toBeVisible()
  await btn(page, 'Свой').click()
  await btn(page, 'Готово').click()
  await btn(page, 'Градиент').click()
  await page.getByLabel('Цвет ника', { exact: true }).fill('#93ffee')
  await expect(page.locator('.picker')).toHaveCount(2)
  expect(
    await page
      .locator('.badge, .meter, .picker, .sheet')
      .evaluateAll((els) => els.every((e) => e.scrollWidth <= e.clientWidth + 1)),
  ).toBeTruthy()
})
test('Волна на телефоне открывает плеер, свайпы переключают трек и сворачивают его', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('.hero .primary').click()
  const deck = page.locator('.v-deck')
  await expect(deck.locator('.v-head strong')).toHaveText('Моя волна')
  const label = deck.locator('.v-info b')
  const title = await label.innerText()
  const swipe = async (dx: number, dy: number) => {
    const { x, y, width, height } = (await deck.locator('.v-art').boundingBox())!
    await page.mouse.move(x + width * 0.6, y + height * 0.4)
    await page.mouse.down()
    await page.mouse.move(x + width * 0.6 + dx, y + height * 0.4 + dy, { steps: 8 })
    await page.mouse.up()
  }
  await swipe(-135, 0)
  await expect(label).not.toHaveText(title)
  const next = await label.innerText()
  await swipe(0, -100)
  await expect(deck.locator('.v-heading')).toContainText('Текст песни')
  await deck.locator('.v-heading button').click()
  await expect(deck.locator('.v-detail')).toHaveCount(0)
  await swipe(0, 180)
  await expect(deck).toHaveCount(0)
  await expect(page.locator('.now-title')).toContainText(next)
  await expect(page.locator('.hero .wave-song')).toHaveCount(0)
  await expect(page.locator('.hero .primary')).toHaveText('Пауза')
  await page.locator('.hero .primary').click()
  await expect(page.locator('.hero .primary')).toHaveText('Продолжить')
})

test('Кнопки и обложка помещаются на разных экранах телефона', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('.hero .primary').click()
  for (const [width, height] of [
    [320, 568],
    [375, 667],
    [393, 852],
    [430, 932],
    [667, 375],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(page.locator('.v-deck')).toBeVisible()
    await expect
      .poll(() =>
        page.locator('.v-head button, .v-tail button, .v-transport button,.v-sleeve').evaluateAll(
          (els) =>
            els.length >= 9 &&
            els.every((el) => {
              const r = el.getBoundingClientRect()
              return (
                r.left >= -1 &&
                r.top >= -1 &&
                r.right <= innerWidth + 1 &&
                r.bottom <= innerHeight + 1 &&
                r.width > 0 &&
                r.height > 0
              )
            }),
        ),
      )
      .toBe(true)
  }
})
