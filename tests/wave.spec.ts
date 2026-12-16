import { test, expect } from '@playwright/test'
import { rank } from '../src/store/wave'
import { defaults } from '../src/store/persistence'
import { catalog, register } from '../src/store/catalog'

const base = { ...defaults, favorites: [], novelty: 0.5 }
const fixed = () => 0.5
function remote(index: number, artist: string) {
  const path = '/' + artist + '/song-' + index
  return register({
    path,
    key: path,
    artist,
    genre: 'electro',
    title: String(index),
    duration: 180,
  })
}
test('Волна исключает дубликаты, дизлайки и недавно добавленные треки', () => {
  expect(rank([1, 2, 3, 1, 3], [2], { ...base, dislikes: [3] }, fixed)).toEqual([1])
})
test('Волна различает ранний пропуск и дослушивание', () => {
  const t = { plays: 1, finish: 0, last: 123, skip: 0 }
  expect(
    rank(
      [0, 1, 2],
      [],
      { ...base, taste: { 0: { ...t, skip: 1 }, 2: { ...t, finish: 1 } } },
      fixed,
    ),
  ).toEqual([2, 1, 0])
  expect(rank([0, 1], [], { ...base, favorites: [1] }, fixed)).toEqual([1, 0])
  expect(rank([0, 1], [], { ...base, novelty: 1, favorites: [0] }, fixed)).toEqual([1, 0])
})
test('Не больше двух треков артиста подряд, включая границу очереди', () => {
  const prior = [remote(0, 'a'), remote(1, 'a')]
  const pool = Array.from({ length: 30 }, (_, i) => remote(i + 2, i < 20 ? 'a' : 'b'))
  const ids = rank(pool, prior, base, fixed)
  expect(ids).toHaveLength(16)
  const combined = prior.concat(ids)
  for (let i = 2; i < combined.length; i++)
    expect(
      new Set(combined.slice(i - 2, i + 1).map((t) => catalog[t].artist)).size,
    ).toBeGreaterThan(1)
})
test('При равных условиях выше трек с прослушиваниями или совпадениями в подборках', () => {
  const a = remote(60, 'north'),
    b = remote(65, 'east')
  catalog[b].remote!.plays = 5000000
  expect(rank([a, b], [], base, fixed)).toEqual([b, a])
  expect(rank([a, b, a, a], [], base, fixed)).toEqual([a, b])
})
test('Разные ссылки на один релиз и дубли по ISRC', () => {
  const a = remote(80, 'west'),
    b = remote(81, 'west'),
    c = remote(90, 'east')
  catalog[b].title = '80 [Official Audio]'
  catalog[a].remote!.isrc = catalog[c].remote!.isrc = 'US0000000001'
  expect(rank([a, b, c], [], base, fixed)).toEqual([a])
  expect(rank([b, c], [a], base, fixed)).toEqual([])
})
