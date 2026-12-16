import { test, expect } from '@playwright/test'
import { playlistPath, cleanRows, orderedTracks } from '../src/store/transfer'
test('Полные ссылки на открытые плейлисты', () => {
  expect(playlistPath('https://m.soundcloud.com/me/sets/june/?si=123')).toEqual('/me/sets/june')
  expect(playlistPath('https://soundcloud.com/me/sets/mix')).toEqual('/me/sets/mix')
  for (const input of [
    'https://example.org/me/sets/foo',
    'https://soundcloud.com/me/song',
    'http://soundcloud.com/me/sets/june',
    'https://soundcloud.com/me/sets/mix/s-abc',
  ])
    expect(playlistPath(input)).toBe('')
})
test('Перенос сохраняет порядок и обложки без дублей, приватных и демоверсий', () => {
  const f = (id: number) => ({
    permalink_url: 'https://soundcloud.com/artist/t' + id,
    title: 'Song ' + id,
    artwork_url: 'https://i1.sndcdn.com/cover' + id + '.jpg',
    duration: 147000,
  })
  const tracks = cleanRows([
    f(4),
    {},
    { ...f(3), access: 'preview' },
    f(4),
    { ...f(1), sharing: 'private' },
    f(2),
    { ...f(9), streamable: false },
  ])
  expect(tracks.map((t) => t.title)).toEqual(['Song 4', 'Song 2'])
  expect(tracks[1].artwork).toEqual(f(2).artwork_url)
  expect(tracks[0].duration).toBe(147)
})

test('Неполные ответы возвращаются в порядок оригинала, заблокированные треки не попадают в список', () => {
  const rows = cleanRows(
    [3, 7, 4, 1].map((id) => ({
      id,
      title: 'Track ' + id,
      permalink_url: 'https://soundcloud.com/test/t' + id,
    })),
  )
  expect(orderedTracks(rows, [1, 4, null, 3], [7]).map((t) => t.title)).toEqual([
    'Track 1',
    'Track 4',
    'Track 3',
  ])
})
