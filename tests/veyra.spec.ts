import { test, expect } from '@playwright/test'
import { combined, artistMatch } from '../src/store/search'
import { byMatch } from '../src/store/discovery'
import { mergeTracks } from '../src/store/transfer'
import { suitable, rank } from '../src/store/wave'
import { register, type Remote } from '../src/store/catalog'
import { defaults, restore } from '../src/store/persistence'
const artist = {
  title: 'Север',
  artist: 'North',
  path: '/sever',
  key: '/sever',
  duration: 0,
  genre: 'indie',
}
const song = {
  ...artist,
  title: 'Синие дни',
  artist: 'Север',
  path: '/sever/song',
  key: '/sever/song',
}
test('Профили с одинаковым именем, поиск в релизах и обратный порядок', async () => {
  const other = { ...artist, path: '/sever2', key: '/sever2' }
  expect(artistMatch([artist, other], 'Север')).toHaveLength(2)
  const lookup = async (kind: string, q: string) => {
    if (kind === 'users' && q === 'Север') return [artist, other]
    if (kind === 'artistSets' && q === other.path) return [{ ...artist, path: '/sever2/sets/day' }]
    if (kind === 'playlist') return [{ ...song, path: '/sever2/song' }]
    return []
  }
  for (const query of ['Север Синие дни', 'Синие дни — Север']) {
    const found = await combined(query, lookup)
    expect(found[0]?.title).toBe(song.title)
    expect(byMatch([artist, ...found], query)[0]?.title).toBe(song.title)
  }
})
test('Два частичных списка сохраняют объединение без дублей', () => {
  const row = (name: string): Remote => ({ ...song, title: name, path: '/author/' + name })
  expect(mergeTracks([row('a'), row('b')], [row('b'), row('c')]).map((x) => x.title)).toEqual([
    'a',
    'b',
    'c',
  ])
})
test('Волна исключает явные ИИ-метки и копии с другой скоростью', () => {
  expect(suitable({ ...song, title: 'SUNO song' })).toBe(false)
  expect(suitable({ ...song, genre: 'AI generated' })).toBe(false)
  const original = register(song),
    copy = register({ ...song, path: '/sever/slow', title: song.title + ' (slowed + reverb)' })
  expect(rank([copy], [original], defaults)).toHaveLength(0)
})
test('Оформление, био и приватный режим по умолчанию', () => {
  const parsed = restore({
    ...defaults,
    accent: '#ffffff',
    background: 'gradient',
    user: { ...defaults.user, bio: 'Мой текст' },
  })
  expect(parsed.discord).toBe(false)
  expect(parsed.user.bio).toBe('Мой текст')
  expect(parsed.background).toBe('gradient')
  expect(() => restore({ ...defaults, wallpaper: 'https://example.org/pic.png' })).toThrow()
})

test('Старый фон удаляется без потери профиля', () => {
  const state = restore({
    ...defaults,
    background: 'image',
    wallpaper: 'data:image/webp;base64,YWJj',
    favorites: [1, 3],
  })
  expect(state.background).toBe('plain')
  expect(state.wallpaper).toBeUndefined()
  expect(state.favorites).toEqual([1, 3])
})
