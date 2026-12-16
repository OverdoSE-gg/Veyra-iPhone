import { tr } from '../store/i18n'
import { startMeter, releaseMeter } from './level'
import { enrich } from './service'
import { create } from 'zustand'
import { invoke } from '@tauri-apps/api/core'
import { all, catalog } from './catalog'
import { useApp } from './app'
import { useCloud, similar, ingest } from './service'
import { mountWidget } from './widget'
import { audioBlob, own } from './files'
import { candidates, rejected } from './wave'
import type { Feed } from './discovery'

type Playback = {
  signal: number
  id: number
  queue: number[]
  playing: boolean
  loading: boolean
  wave: boolean
  shuffled: boolean
  repeat: 'off' | 'all' | 'one'
  muted: boolean
  widget: boolean
  showWidget: boolean
  duration: number
}
export const usePlayback = create<Playback>(() => ({
  signal: 0,
  id: 0,
  queue: all,
  playing: false,
  loading: false,
  wave: false,
  shuffled: false,
  repeat: 'off',
  muted: false,
  widget: false,
  showWidget: false,
  duration: catalog[0].duration,
}))
export const usePosition = create<number>(() => 0)
const read = usePlayback.getState,
  set = usePlayback.setState,
  app = useApp.getState
let audio = new Audio(),
  widget: ReturnType<typeof mountWidget> | undefined,
  hls: { destroy: () => void } | undefined
let generation = 0,
  session = 0,
  round = 0,
  refillTask: Promise<void> | undefined,
  originalOrder = all,
  failed = new Set<number>()
let last = 0,
  heard = 0,
  credited = false,
  started = false,
  wantsPlay = false
let timer: ReturnType<typeof setTimeout>, stall: ReturnType<typeof setTimeout>
let playlist: string | undefined
let listening: Feed | undefined
let stopFeed: (() => void) | undefined
function releaseFeed() {
  stopFeed?.()
  stopFeed = undefined
  listening = undefined
}
export function pickFeed(feed: Feed, id: number) {
  if (listening === feed && read().queue.includes(id)) {
    jump(id)
    return
  }
  const items = feed.state.getState().ids.filter((i) => !app().prefs.dislikes.includes(i))
  playList(items, id, false, undefined, feed)
}
function trackFeed(feed: Feed) {
  listening = feed
  stopFeed = feed.state.subscribe((now, before) => {
    if (now.ids.length === before.ids.length) return
    const queue = read().queue
    const added = now.ids
      .slice(before.ids.length)
      .filter((i) => !queue.includes(i) && !app().prefs.dislikes.includes(i))
    if (!added.length) return
    originalOrder = originalOrder.concat(added)
    set({ queue: queue.concat(read().shuffled ? mix(added) : added) })
  })
}

let resumeAt = 0,
  awaitingNetwork = false
function waitForConnection() {
  const position = usePosition.getState()
  dispose()
  awaitingNetwork = true
  resumeAt = position
  set({ loading: true, playing: false, widget: false, showWidget: false })
  app().notify(tr('Сеть пропала. Продолжу с этого места после подключения.'))
}

const volume = () => (read().muted ? 0 : app().prefs.volume)
function syncVolume() {
  audio.volume = volume()
  widget?.volume(volume())
}
function taste(action: 'plays' | 'finish' | 'skip') {
  const id = read().id,
    { prefs, update } = app()
  const item = prefs.taste[id] ?? { plays: 0, finish: 0, skip: 0, last: 0 }
  const entries = Object.entries(prefs.taste)
  const next = { ...item, [action]: item[action] + 1, last: Date.now() }
  update({
    taste:
      entries.length >= 1000
        ? {
            ...Object.fromEntries(entries.sort((a, b) => b[1].last - a[1].last).slice(0, 950)),
            [id]: next,
          }
        : { ...prefs.taste, [id]: next },
  })
}
function progress(seconds: number) {
  if (!Number.isFinite(seconds)) return
  const delta = seconds - last
  if (delta > 0 && delta < 2 && read().playing) heard += delta
  last = seconds
  usePosition.setState(seconds)
  if (!credited && heard >= Math.min(30, (read().duration || 60) / 2)) {
    credited = true
    taste('plays')
    if (read().wave) app().update({ waveCount: app().prefs.waveCount + 1 })
    const { prefs, update } = app(),
      id = read().id
    if (playlist && prefs.lists.some((l) => l.id === playlist && l.tracks.includes(id))) {
      const before = prefs.listens[playlist] ?? []
      if (!before.includes(id)) {
        update({ listens: { ...prefs.listens, [playlist]: [...before, id] } })
      }
    }
  }
}
function startedPlaying() {
  clearTimeout(stall)
  if (!read().playing || read().loading) set({ playing: true, loading: false, showWidget: false })
  wantsPlay = true
  if (resumeAt > 0 && read().duration > 0) {
    const target = resumeAt
    resumeAt = 0
    seek(target)
  }
  if (started) return
  started = true
  failed.clear()
  const id = read().id,
    { prefs, update } = app()
  if (prefs.recent[0] !== id)
    update({ recent: [id, ...prefs.recent.filter((i) => i !== id)].slice(0, 150) })
  if ('mediaSession' in navigator && typeof MediaMetadata !== 'undefined') {
    const t = catalog[id]
    navigator.mediaSession.metadata = new MediaMetadata({
      title: t.title,
      artist: t.artist,
      album: t.remote ? 'SoundCloud' : 'Veyra',
    })
  }
}
function duration(s: number) {
  if (!Number.isFinite(s) || s <= 0) return
  const t = catalog[read().id]
  t.duration = s
  if (t.remote) t.remote.duration = s
  if (read().duration !== s) set({ duration: s })
}
let fileUrl = ''
function dispose() {
  if (fileUrl) {
    URL.revokeObjectURL(fileUrl)
    fileUrl = ''
  }
  awaitingNetwork = false
  resumeAt = 0
  releaseMeter()
  generation++
  clearTimeout(stall)
  clearTimeout(timer)
  widget?.destroy()
  widget = undefined
  hls?.destroy()
  hls = undefined
  audio.pause()
  audio.removeAttribute('src')
  audio.load()
}
function onFailure(gen: number) {
  if (gen !== generation) return
  const { queue, id } = read()
  if (catalog[id].remote && !navigator.onLine && wantsPlay) return waitForConnection()
  const next = queue.indexOf(id) + 1
  failed.add(id)
  dispose()
  set({ playing: false, loading: false, widget: false })
  if (next < queue.length && failed.size < 4 && wantsPlay) {
    app().notify(tr('Трек недоступен. Перехожу к следующему.'))
    timer = setTimeout(() => load(queue[next]), 320)
  } else {
    wantsPlay = false
    app().notify(tr('Не удалось запустить трек. Проверьте соединение или выберите другой.'))
  }
}
function playAudio(gen: number) {
  startMeter(audio)
  audio.play().catch((e: DOMException) => {
    if (gen !== generation || e.name === 'AbortError') return
    if (e.name === 'NotAllowedError') {
      wantsPlay = false
      set({ loading: false, playing: false })
      app().notify(tr('Нажмите воспроизведение ещё раз'))
      return
    }
    onFailure(gen)
  })
}
function localAudio(gen: number) {
  const a = new Audio()
  a.setAttribute('playsinline', '')
  audio = a
  a.volume = volume()
  a.onplaying = () => {
    if (gen === generation) {
      startMeter(a)
      startedPlaying()
    }
  }
  a.onpause = () => {
    if (gen === generation && a.paused) set({ playing: false })
  }
  a.ontimeupdate = () => {
    if (gen === generation) progress(a.currentTime)
  }
  a.ondurationchange = () => {
    if (gen === generation) duration(a.duration)
  }
  a.onended = () => {
    if (gen === generation) step(1, true)
  }
  a.onerror = () => onFailure(gen)
  return a
}
function load(id: number, recover = false) {
  const pos = usePosition.getState()
  dispose()
  if (recover) resumeAt = pos
  const t = catalog[id],
    remote = t.remote,
    gen = generation
  started = false
  wantsPlay = true
  if (!recover) {
    heard = last = 0
    credited = false
    usePosition.setState(0)
  }
  const embedded =
    !!remote && !own(id) && !(useCloud.getState().api && remote.key.startsWith('soundcloud:'))
  set({
    id,
    playing: false,
    loading: true,
    duration: t.duration,
    widget: embedded,
    showWidget: false,
  })
  if (listening && read().queue.length - read().queue.indexOf(id) <= 6) void listening.more()
  if (read().wave && read().queue.length - read().queue.indexOf(id) <= 11) void refill()
  if (own(id)) {
    void audioBlob(id)
      .then((blob) => {
        if (gen !== generation) return
        fileUrl = URL.createObjectURL(blob)
        localAudio(gen).src = fileUrl
        playAudio(gen)
      })
      .catch(() => onFailure(gen))
    return
  }
  if (!remote) {
    localAudio(gen).src = '/audio/' + id + '.mp3'
    playAudio(gen)
    return
  }
  // On rapid skips only the last selected track gets a new webview frame.
  timer = setTimeout(async () => {
    if (gen !== generation) return
    void enrich(id)
      .then(() => {
        if (gen === generation)
          set({ signal: read().signal + 1, duration: read().duration || t.duration })
      })
      .catch(() => {})
    const fail = () => onFailure(gen)
    if (embedded) {
      widget = mountWidget(remote.path, volume(), {
        play: () => {
          if (gen === generation) startedPlaying()
        },
        pause: () => {
          if (gen === generation) {
            wantsPlay = false
            set({ playing: false, loading: false })
          }
        },
        time: (seconds) => {
          if (gen === generation) progress(seconds)
        },
        duration: (seconds) => {
          if (gen === generation) duration(seconds)
        },
        fail,
        finish: () => step(1, true),
        blocked: () => {
          set({ showWidget: true, loading: false, playing: false })
          app().notify(tr('Для запуска нажмите ▶ в плеере SoundCloud'))
        },
      })
      if (!wantsPlay) widget.pause()
    } else {
      try {
        stall = setTimeout(fail, 22000)
        const [uri, mod] = await Promise.all([
          invoke<string>('sc_stream', { key: remote.key }),
          import('./hls'),
        ])
        if (gen !== generation) return
        hls = mod.mountHls(
          localAudio(gen),
          uri,
          () => {
            if (gen === generation && wantsPlay) playAudio(gen)
          },
          fail,
        )
      } catch {
        fail()
      }
    }
  }, 125)
}
export function setupPlayer() {
  window.addEventListener('online', () => {
    if (!wantsPlay || !catalog[read().id].remote || own(read().id)) return
    if (awaitingNetwork) {
      load(read().id, true)
      return
    }
    // Give a still-playing buffered stream a chance to continue without a reload.
    const g = generation,
      at = usePosition.getState()
    setTimeout(() => {
      if (
        g === generation &&
        wantsPlay &&
        navigator.onLine &&
        at === usePosition.getState() &&
        !read().showWidget
      )
        load(read().id, true)
    }, 2600)
  })
  try {
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
    if (session) session.type = 'playback'
  } catch {
    /* iOS manages system audio focus. */
  }
  const initialTrack = localAudio(generation)
  initialTrack.preload = 'none'
  initialTrack.src = '/audio/0.mp3'
  useApp.subscribe((now, prev) => {
    if (now.prefs.volume !== prev.prefs.volume) syncVolume()
  })
  if ('mediaSession' in navigator) {
    usePlayback.subscribe((now, prev) => {
      if (now.playing === prev.playing) return
      try {
        navigator.mediaSession.playbackState = now.playing ? 'playing' : 'paused'
      } catch {
        /* Optional */
      }
    })
    let tick = -1
    usePosition.subscribe((pos) => {
      if (Math.floor(pos) === tick) return
      tick = Math.floor(pos)
      const duration = read().duration
      if (duration > 0 && pos >= 0 && pos <= duration)
        try {
          navigator.mediaSession.setPositionState?.({ duration, playbackRate: 1, position: pos })
        } catch {
          /* Optional */
        }
    })
    const actions: Partial<Record<MediaSessionAction, MediaSessionActionHandler>> = {
      nexttrack: () => step(1),
      previoustrack: () => step(-1),
      pause: () => {
        if (read().playing) toggle()
      },
      play: () => {
        if (!read().playing) toggle()
      },
      seekto: (d) => seek(d.seekTime ?? 0),
    }
    for (const [name, handler] of Object.entries(actions))
      try {
        navigator.mediaSession.setActionHandler(name as MediaSessionAction, handler)
      } catch {
        /* Unsupported on some WebViews */
      }
  }
}
function mix(ids: number[]) {
  const q = [...ids]
  for (let i = q.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[q[i], q[j]] = [q[j], q[i]]
  }
  return q
}
function append(ids: number[]) {
  const { queue, id } = read()
  const keep = queue.slice(Math.max(0, queue.indexOf(id) - 48))
  const extra = ids.filter((t) => !keep.includes(t) && !app().prefs.dislikes.includes(t))
  if (!extra.length) return false
  originalOrder = [...keep, ...extra]
  set({ queue: originalOrder })
  return true
}
export function playList(ids: number[], id = ids[0], wave = false, listId?: string, feed?: Feed) {
  if (!ids.includes(id)) return
  const ticket = ++session
  releaseFeed()
  if (feed) trackFeed(feed)
  playlist = listId
  refillTask = undefined
  failed.clear()
  const auto = ids.length === 1 && !listId && !wave && !feed
  originalOrder = auto && id >= 0 ? [id, ...all.filter((i) => i !== id)] : [...new Set(ids)]
  set({
    queue:
      read().shuffled && !wave
        ? [id, ...mix(originalOrder.filter((i) => i !== id))]
        : originalOrder,
    wave,
    shuffled: wave ? false : read().shuffled,
  })
  load(id)
  if ((auto || !!listId) && ids.length === 1 && id < 0 && !own(id) && app().prefs.online)
    similar(id)
      .then((items) => {
        if (ticket === session) append(ingest(items))
      })
      .catch(() => {})
}
export function pick(id: number, ids: number[], listId?: string) {
  if (read().id === id && (read().playing || read().loading)) toggle()
  else if (
    read().id === id &&
    started &&
    playlist === listId &&
    ids.includes(id) &&
    read().queue.every((i) => ids.includes(i))
  )
    toggle()
  else playList(ids, id, false, listId)
}
export function toggle() {
  if (read().playing || read().loading) {
    wantsPlay = false
    clearTimeout(stall)
    if (awaitingNetwork || (read().loading && !started)) {
      dispose()
      set({ widget: false, showWidget: false })
    } else if (widget) widget.pause()
    else audio.pause()
    set({ playing: false, loading: false })
  } else {
    wantsPlay = true
    if (widget) {
      if (!started) set({ loading: true })
      widget.play()
      return
    }
    if (!audio.src && !hls) {
      failed.clear()
      load(read().id, usePosition.getState() > 0)
      return
    }
    playAudio(generation)
  }
}
export function seek(to: number) {
  if (!read().duration) return
  last = Math.max(0, Math.min(to, read().duration))
  if (widget) widget.seek(last)
  else if (audio.readyState) audio.currentTime = last
  usePosition.setState(last)
}
export function step(direction: 1 | -1, ended = false, attempted = false) {
  const { id, queue, repeat, wave } = read()
  if (wave && app().prefs.online && id < 0 && direction === 1 && repeat !== 'one') {
    const blocked = rejected(app().prefs)
    if (queue.slice(queue.indexOf(id) + 1).every(blocked)) {
      if (!attempted) {
        const g = generation
        void refill().then(() => {
          if (g === generation && read().wave && (!ended || wantsPlay)) step(1, ended, true)
        })
      } else {
        if (ended && started) taste('finish')
        dispose()
        wantsPlay = false
        set({ playing: false, wave: false, loading: false, widget: false })
        app().notify(tr('Не нашлось новых треков. Попробуйте ещё раз.'))
      }
      return
    }
  }
  if (listening && direction === 1 && !attempted && queue.at(-1) === id && repeat === 'off') {
    const g = generation
    void listening.more().then(() => {
      if (g !== generation || !listening || (!wantsPlay && ended)) return
      if (read().queue.at(-1) === id && !ended) {
        app().notify(tr('Не нашлось новых треков. Попробуйте ещё раз.'))
        return
      }
      step(1, ended, true)
    })
    return
  }
  if (queue.length === 1 && !ended) {
    app().notify(tr('В очереди пока один трек'))
    return
  }
  if (ended && started) taste('finish')
  else if (direction === 1 && started && heard < 30) taste('skip')
  if (ended && repeat === 'one') {
    load(id)
    return
  }
  const i = queue.indexOf(id) + direction
  if (ended && i === queue.length && !wave && repeat === 'off') {
    seek(0)
    set({ playing: false })
    wantsPlay = false
    return
  }
  let index = (i + queue.length) % queue.length
  if (wave || listening) {
    const blocked = rejected(app().prefs)
    for (let n = 0; n < queue.length && blocked(queue[index]); n++)
      index = (index + direction + queue.length) % queue.length
    if (blocked(queue[index])) {
      dispose()
      set({ playing: false, wave: false, widget: false, loading: false })
      app().notify(tr('Все треки пропущены. Запустите волну снова.'))
      return
    }
  }
  load(queue[index])
}
export function playNext(id: number) {
  const state = read()
  if (state.id === id) return
  const insert = (items: number[]) => {
    const order = items.filter((i) => i !== id)
    order.splice(order.indexOf(state.id) + 1, 0, id)
    return order
  }
  originalOrder = insert(originalOrder)
  set({ queue: insert(state.queue) })
  app().notify(tr('Следующим прозвучит «') + catalog[id].title + '»')
}
export function shuffle() {
  const { id, queue, shuffled } = read()
  if (read().wave) {
    app().notify(tr('Волна уже перемешивает треки автоматически'))
    return
  }
  set({
    shuffled: !shuffled,
    queue: shuffled ? originalOrder : [id, ...mix(queue.filter((i) => i !== id))],
  })
}
export function repeat() {
  const m = read().repeat
  set({ repeat: m === 'off' ? 'all' : m === 'all' ? 'one' : 'off' })
}
function refill() {
  if (refillTask) return refillTask
  const ticket = session
  refillTask = extendWave().finally(() => {
    if (ticket === session) refillTask = undefined
  })
  return refillTask
}
async function extendWave() {
  if (!read().wave || read().id >= 0 || !app().prefs.online) return

  const ticket = session
  try {
    for (let i = 0; i < 3 && ticket === session; i++) {
      const ids = await candidates(app().prefs, read().queue, ++round, true)
      if (ticket !== session) return
      append(ids)
      if (read().queue.length - read().queue.indexOf(read().id) > 11) return
    }
  } catch {
    if (ticket === session)
      app().notify(tr('Не удалось пополнить волну. Продолжаю текущую очередь.'))
  }
}
export const useStarting = create<boolean>(() => false)
export async function startWave() {
  if (useStarting.getState()) return
  const ticket = ++session
  useStarting.setState(true)
  round = 0
  const p = app().prefs
  const online = p.online && useCloud.getState().available
  try {
    const ids = await candidates(p, [], 0, online)
    if (ticket !== session) return
    if (!ids.length) {
      app().notify(
        tr('Нет доступных треков. Проверьте подключение или сбросьте дизлайки в настройках.'),
      )
      return
    }
    if (started && ids.length > 1 && ids[0] === read().id) ids.push(ids.shift()!)
    playList(ids, ids[0], true)
  } catch (e) {
    if (ticket === session) app().notify(e instanceof Error ? e.message : String(e))
  } finally {
    useStarting.setState(false)
  }
}
export function dislike() {
  const { id } = read(),
    { prefs, update } = app()
  update({
    dislikes: [id, ...prefs.dislikes.filter((i) => i !== id)].slice(0, 500),
    favorites: prefs.favorites.filter((i) => i !== id),
  })
  if (read().queue.length > 1) step(1)
  else {
    dispose()
    set({ playing: false, loading: false, wave: false, widget: false })
  }
}
export function jump(id: number) {
  if (id === read().id) toggle()
  else load(id)
}
export function setVolume(volume: number) {
  set({ muted: false })
  app().update({ volume })
  syncVolume()
}
export function mute() {
  if (!app().prefs.volume) {
    setVolume(0.65)
    return
  }
  set({ muted: !read().muted })
  syncVolume()
}
export function resetPlayer() {
  releaseFeed()
  session++
  dispose()
  playlist = undefined
  started = false
  wantsPlay = false
  refillTask = undefined
  originalOrder = all
  usePosition.setState(0)
  set({
    id: 0,
    queue: all,
    playing: false,
    loading: false,
    wave: false,
    widget: false,
    showWidget: false,
    duration: catalog[0].duration,
    shuffled: false,
  })
  const initialTrack = localAudio(generation)
  initialTrack.preload = 'none'
  initialTrack.src = '/audio/0.mp3'
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = null
}
