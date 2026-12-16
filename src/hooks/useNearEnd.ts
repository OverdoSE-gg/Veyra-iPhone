import { useEffect, useRef } from 'react'
export function useNearEnd(ready: boolean, more: () => void, revision: number) {
  const target = useRef<HTMLButtonElement>(null)
  const latest = useRef(more)
  latest.current = more
  useEffect(() => {
    if (!ready || !target.current) return
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        watch.disconnect()
        latest.current()
      },
      { root: document.getElementById('page'), rootMargin: '0px 0px 460px' },
    )
    watch.observe(target.current)
    return () => watch.disconnect()
  }, [ready, revision])
  return target
}
