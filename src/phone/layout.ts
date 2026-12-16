import { useSyncExternalStore } from 'react'
// Include landscape on phones, leave desktop and tablets unchanged.
const query = '(max-width: 700px), (pointer: coarse) and (max-width: 980px) and (max-height: 520px)'
export function phone() {
  return window.matchMedia(query).matches
}
function watch(fn: () => void) {
  const q = window.matchMedia(query)
  q.addEventListener('change', fn)
  return () => q.removeEventListener('change', fn)
}
export const usePhone = () => useSyncExternalStore(watch, phone)
