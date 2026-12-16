import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { focusSearch } from '../components/Navigation'
import { usePosition, seek, step, toggle, setVolume } from '../store/player'
import { useApp } from '../store/app'

export function useKeys() {
  const go = useNavigate()
  useEffect(() => {
    function handle(e: KeyboardEvent) {
      if (e.altKey || e.defaultPrevented) return
      const panel = useApp.getState().panel
      if (panel && panel.kind !== 'player') return
      if ((e.metaKey || e.ctrlKey) && e.code === 'KeyK') {
        e.preventDefault()
        useApp.getState().open(null)
        go('/search')
        requestAnimationFrame(focusSearch)
        return
      }
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        !(e.target instanceof HTMLElement) ||
        e.target.closest('input,select,textarea,[contenteditable]')
      )
        return
      if (e.code === 'Space' && !e.target.closest('button,a')) {
        e.preventDefault()
        if (!e.repeat) toggle()
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault()
        if (!e.repeat) step(e.key === 'ArrowRight' ? 1 : -1)
      }
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault()
        setVolume(
          Math.min(
            1,
            Math.max(0, useApp.getState().prefs.volume + (e.key === 'ArrowUp' ? 0.05 : -0.05)),
          ),
        )
      }
      if (e.code === 'KeyJ' || e.code === 'KeyL')
        seek(usePosition.getState() + (e.code === 'KeyL' ? 5 : -5))
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [go])
}
