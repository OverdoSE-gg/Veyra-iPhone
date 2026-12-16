export function parseLrc(text: string) {
  const offset = Number(/\[offset:([+-]?\d+)\]/i.exec(text)?.[1] || 0) / 1000
  return text
    .split(/\r?\n/)
    .flatMap((raw) => {
      const stamp = /\[(\d{1,3}):(\d{1,2}(?:\.\d+)?)\]/g
      const line = raw.replace(stamp, '').trim()
      return line
        ? Array.from(raw.matchAll(stamp), (m) => ({
            at: Math.max(0, Number(m[1]) * 60 + Number(m[2]) + offset),
            line,
          }))
        : []
    })
    .sort((a, b) => a.at - b.at)
}
