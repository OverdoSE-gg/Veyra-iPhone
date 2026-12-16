import { tr } from '../store/i18n'
import Hls, {
  LoadStats,
  type LoaderContext,
  type LoaderConfiguration,
  type LoaderCallbacks,
} from 'hls.js'
import { invoke } from '@tauri-apps/api/core'
// Each URI is a handle allocated by Rust. hls.js never fetches a SoundCloud URL.
class NativeLoader {
  context: LoaderContext | null = null
  stats = new LoadStats()
  abort() {
    this.stats.aborted = true
  }
  destroy() {
    this.abort()
    this.context = null
  }
  load(c: LoaderContext, _config: LoaderConfiguration, cb: LoaderCallbacks<LoaderContext>) {
    this.context = c
    const { stats } = this
    stats.loading.start = performance.now()
    const ticket = /^https:\/\/media\.invalid\/(\d+)$/.exec(c.url)
    const fail = () => {
      if (!stats.aborted) cb.onError({ code: 0, text: tr('Поток недоступен') }, c, null, stats)
    }
    if (!ticket) return fail()
    invoke<ArrayBuffer>('sc_media', {
      id: Number(ticket[1]),
      range: c.rangeEnd ? [c.rangeStart ?? 0, c.rangeEnd] : null,
    }).then((bytes) => {
      if (stats.aborted) return
      stats.loading.first = stats.loading.end = performance.now()
      stats.total = stats.loaded = bytes.byteLength
      const data = c.responseType === 'arraybuffer' ? bytes : new TextDecoder().decode(bytes)
      cb.onSuccess({ data, url: c.url }, stats, c, null)
    }, fail)
  }
}
export function mountHls(
  audio: HTMLAudioElement,
  uri: string,
  start: () => void,
  fail: () => void,
) {
  if (!Hls.isSupported()) throw Error(tr('HLS недоступен'))
  const hls = new Hls({ loader: NativeLoader, enableWorker: false, maxBufferLength: 28 })
  hls.on(Hls.Events.ERROR, (_, event) => {
    if (event.fatal) fail()
  })
  hls.on(Hls.Events.MANIFEST_PARSED, start)
  hls.attachMedia(audio)
  hls.loadSource(uri)
  return hls
}
