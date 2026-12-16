import { tr } from '../store/i18n'
import type { Preferences } from './persistence'
export function awards(p: Preferences) {
  const tracks = Object.values(p.taste).filter((t) => t.plays > 0).length
  return [
    {
      id: 'sunrise',
      name: tr('Первый луч'),
      hint: tr('Послушать 10 разных треков'),
      goal: 10,
      progress: tracks,
    },
    {
      id: 'trail',
      name: tr('Лисий след'),
      hint: tr('Послушать 12 треков из одного плейлиста'),
      goal: 12,
      progress: Math.max(0, ...p.lists.map((l) => p.listens[l.id]?.length || 0)),
    },
    {
      id: 'heart',
      name: tr('В самое сердце'),
      hint: tr('Отметить 50 любимых треков'),
      goal: 50,
      progress: p.favorites.length,
    },
    {
      id: 'broken',
      name: tr('Серцеед'),
      hint: tr('Поставить дизлайк 20 разным трекам'),
      goal: 20,
      progress: new Set(p.dislikes).size,
    },
    {
      id: 'tide',
      name: tr('На волне'),
      hint: tr('Прослушать 100 треков в волне'),
      goal: 100,
      progress: p.waveCount,
    },
    {
      id: 'echo',
      name: tr('Эхо'),
      hint: tr('Оставить комментарии к 15 трекам'),
      goal: 15,
      progress: new Set(p.comments.map((c) => c.track)).size,
    },
    {
      id: 'disc',
      name: tr('Куратор'),
      hint: tr('Собрать 40 треков в одном плейлисте'),
      goal: 40,
      progress: Math.max(0, ...p.lists.map((l) => l.tracks.length)),
    },
  ]
}
