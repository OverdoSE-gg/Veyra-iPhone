import { tr } from '../store/i18n'
// Public Widget API messages, never execute remote scripts in Tauri's privileged frame.
const origin = 'https://w.soundcloud.com'
type Events = {
  play: () => void
  pause: () => void
  finish: () => void
  fail: () => void
  time: (s: number) => void
  duration: (s: number) => void
  blocked: () => void
}
export function mountWidget(path: string, volume: number, events: Events) {
  const frame = document.createElement('iframe')
  frame.title = tr('Плеер SoundCloud')
  frame.allow = 'autoplay; encrypted-media'
  frame.referrerPolicy = 'strict-origin-when-cross-origin'
  const params = new URLSearchParams({
    url: 'https://soundcloud.com' + path,
    auto_play: 'false',
    show_comments: 'false',
    show_reposts: 'false',
    show_teaser: 'false',
    visual: 'false',
    color: '#ff662e',
  })
  frame.src = origin + '/player/?' + params
  let ready = false,
    wantsPlay = true,
    started = false,
    lastUpdate = -1000
  const send = (method: string, value?: unknown) =>
    frame.contentWindow?.postMessage(JSON.stringify({ method, value }), origin)
  let grace: ReturnType<typeof setTimeout>
  const timeout = setTimeout(events.fail, 18000)
  function message(e: MessageEvent) {
    if (e.origin !== origin || e.source !== frame.contentWindow || typeof e.data !== 'string')
      return
    let packet
    try {
      packet = JSON.parse(e.data)
    } catch {
      return
    }
    if (!packet) return
    const { method, value } = packet
    if (method === 'ready' && !ready) {
      ready = true
      for (const event of ['error', 'play', 'pause', 'finish', 'playProgress', 'seek'])
        send('addEventListener', event)
      send('setVolume', volume * 100)
      send('getDuration')
      if (wantsPlay) send('play')
      grace = setTimeout(() => {
        if (!started && wantsPlay) events.blocked()
      }, 6500)
    }
    if (method === 'getDuration' && Number.isFinite(value) && value > 0)
      events.duration(value / 1000)
    if (method === 'error') events.fail()
    if (method === 'finish') events.finish()
    if (method === 'pause' && started) events.pause()
    if (method === 'play') {
      send('getDuration')
      events.play()
    }
    if (method === 'playProgress' || method === 'seek') {
      if (!started && method === 'playProgress' && wantsPlay) {
        started = true
        clearTimeout(timeout)
        events.play()
      }
      const now = performance.now()
      if (
        (method === 'seek' || now - lastUpdate > 200) &&
        Number.isFinite(value?.currentPosition)
      ) {
        lastUpdate = now
        events.time(value.currentPosition / 1000)
      }
    }
  }
  window.addEventListener('message', message)
  document.querySelector('#sc-host')!.replaceChildren(frame)
  return {
    play() {
      wantsPlay = true
      if (ready) send('play')
    },
    pause() {
      wantsPlay = false
      clearTimeout(timeout)
      send('pause')
    },
    volume(n: number) {
      volume = n
      send('setVolume', n * 100)
    },
    seek(s: number) {
      send('seekTo', Math.round(1000 * s))
    },
    destroy() {
      clearTimeout(timeout)
      clearTimeout(grace)
      window.removeEventListener('message', message)
      frame.remove()
    },
  }
}
