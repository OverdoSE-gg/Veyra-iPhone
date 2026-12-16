import { tr, setLanguage } from './store/i18n'
import { createRoot } from 'react-dom/client'
import { HashRouter, Navigate, Routes, Route, useLocation } from 'react-router-dom'
import { MotionConfig, motion, useReducedMotion } from 'framer-motion'
import { useLayoutEffect, useEffect, type CSSProperties } from 'react'
import { Home, Wave } from './pages/Home'
import { Library, SearchPage, Collection } from './pages/Library'
import { SettingsPage } from './pages/Settings'
import { Player } from './components/Player'
import { Navigation, Header } from './components/Navigation'
import { Panels } from './components/Panels'
import { useKeys } from './hooks/useKeys'
import { useApp, hydrate, installSnapshot } from './store/app'
import { configureCatalog } from './store/service'
import { catalog } from './store/catalog'
import { setupPlayer, usePlayback } from './store/player'
import '@fontsource-variable/manrope'
import './styles.css'
import './responsive.css'
import './fox.css'
import './release.css'
import './studio.css'
import './four.css'
import './profile.css'
import './music.css'
import './five.css'
import './six.css'
import './phone/phone.css'
import { usePhone } from './phone/layout'
import { Deck } from './phone/Deck'
import { Tabs, PocketLibrary } from './phone/Shelves'
import { Gate, Friends, Social } from './components/Community'
import { useSession, resumeSession } from './store/account'

function Screens() {
  const mobile = usePhone()
  useKeys()
  const location = useLocation()
  const animation = useApp((s) => s.prefs.motion)
  const reduce = useReducedMotion()
  useLayoutEffect(() => {
    const page = document.getElementById('page')!
    page.scrollTop = 0
    if (location.pathname !== '/search') document.getElementById('quick-search')?.blur()
  }, [location.pathname])
  return (
    <motion.div
      key={location.pathname}
      initial={animation && !reduce ? { opacity: 0, y: 8 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.23 }}
      className="content"
    >
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/friends" element={<Friends />} />
        <Route path="/wave" element={<Wave />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/library" element={mobile ? <PocketLibrary /> : <Library />} />
        <Route path="/playlists" element={<Library onlyLists />} />
        <Route path="/playlists/:id" element={<Collection kind="playlist" />} />
        <Route path="/genre/:id" element={<Collection kind="genre" />} />
        <Route path="/favorites" element={<Collection kind="favorites" />} />
        <Route path="/history" element={<Collection kind="history" />} />
        <Route path="/trends" element={<Collection kind="trends" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </motion.div>
  )
}
function App() {
  const mobile = usePhone()
  const {
    prefs: { motion: animate, theme, accent, shade, locale, background, gradientEnd },
    panel,
    toast,
    notify,
  } = useApp()
  setLanguage(locale)
  const tint = usePlayback((s) => catalog[s.id].color)
  const token = useSession((s) => s.token),
    ready = useApp((s) => s.prefs.onboard)
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => notify(''), 4200)
    return () => clearTimeout(timer)
  }, [toast, notify])
  return (
    <MotionConfig reducedMotion={animate ? 'user' : 'always'}>
      <div
        className={mobile ? 'shell iphone' : 'shell'}
        data-theme={theme}
        data-shade={shade}
        data-wall={background}
        data-motion={animate}
        style={
          {
            '--tint': tint,
            '--brand': accent,
            '--endTone': gradientEnd,
          } as CSSProperties
        }
      >
        <div className="wallpaper6" aria-hidden="true" />
        <a
          className="skip"
          href="#page"
          onClick={(e) => {
            e.preventDefault()
            document.getElementById('page')?.focus()
          }}
        >
          {tr('К содержанию')}
        </a>
        {!token || !ready ? (
          <Gate />
        ) : (
          <>
            <Social />
            {mobile ? <Tabs /> : <Navigation />}
            <div className="workspace">
              <Header />
              <main id="page" tabIndex={-1}>
                <Screens />
              </main>
            </div>
            <Player />
            {panel &&
              (mobile && panel.kind === 'player' ? (
                <Deck />
              ) : (
                <Panels key={panel.kind} panel={panel} />
              ))}
          </>
        )}
        {toast && (
          <div role="status" className="toast">
            {toast}
          </div>
        )}
      </div>
    </MotionConfig>
  )
}
const root = createRoot(document.getElementById('root')!)
root.render(
  <div aria-label={tr('Загрузка')} role="status" className="skeleton">
    <div />
    <div />
    <div />
  </div>,
)
hydrate().then(async () => {
  try {
    const prefs = await resumeSession(useApp.getState().prefs)
    if (prefs) installSnapshot(prefs)
  } catch (e) {
    useApp.getState().notify((e as Error).message)
  }

  void configureCatalog()
  setupPlayer()
  root.render(
    <HashRouter>
      <App />
    </HashRouter>,
  )
})
