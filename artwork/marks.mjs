// Eight original, theme-tinted stencils. Offset bands echo the supplied torn silhouettes.
import { writeFileSync } from 'node:fs'
const designs = {
  7: 'M58 32L78 12 90 8 94 14 89 24 68 42Q80 63 58 63 55 86 32 92 7 92 9 70 12 49 34 46 35 27 51 35ZM33 61l-8 8 7 7 8-8Z M58 43L41 60l4 4 18-17Z',
  5: 'M8 55C8 26 28 9 50 9S92 28 92 55L91 69 77 85 63 81 57 49 69 41 80 44C73 16 30 15 20 44L31 41 43 49 36 82 21 86 9 72Z M19 52L15 67 22 75Z M78 76L85 63 81 52Z',
  38: 'M49 90C48 63 21 61 19 39Q19 27 33 27C29 5 58 3 64 25C86 15 97 42 74 53Q55 56 55 69L79 61Q77 82 54 82L54 92Z M42 38A9 9 0 1 0 60 38A9 9 0 1 0 42 38 M43 79Q17 80 9 58 39 60 43 79',
  3: 'M24 58C10 25 56 3 76 28Q87 26 94 30L88 44C76 58 56 66 39 70L17 75Q-2 74 24 58ZM29 60L60 49Q84 36 87 33 92 41 61 54L22 69 15 67ZM43 75L74 62Q62 80 43 75 M17 9L20 17 30 20 20 22 17 31 15 22 6 20 15 17Z',
  1: 'M61 4L25 35 32 35 13 56 45 56 35 80 41 76 34 97 88 37 57 39 73 8 56 26Z',
  6: 'M4 72L27 26 41 47 59 14 79 45 88 39 98 72 78 84 28 87Z M51 43L61 28 71 47 60 41 54 50Z M15 75L43 69 77 71 43 78Z M15 16A8 8 0 1 0 31 16A8 8 0 1 0 15 16',
  31: 'M12 68L38 46Q34 12 64 10 91 11 90 34 87 63 56 60L31 83 19 84Z M46 41L55 48 80 26 72 17Z M25 68L31 74 48 56 43 52Z M13 77L20 83 12 93 5 92Z',
  4: 'M71 9Q42 50 92 60 79 98 33 85 5 75 12 40 24 7 71 9Z M21 65L34 73 26 59Z M79 10L82 25 96 28 83 31 78 46 75 32 62 28 74 24Z M4 12L11 16 18 13 15 21 18 28 10 24 5 29 7 21Z',
}
for (const [id, d] of Object.entries(designs)) {
  let strips = ''
  for (let y = 0; y < 100; y += 4) {
    const shift = Math.sin(y * 93 + Number(id)) ** 7 * (y % 3 === 0 ? 5 : 2)
    strips +=
      '<svg x="' +
      shift +
      '" y="' +
      y +
      '" width="100" height="4.2" viewBox="0 ' +
      y +
      ' 100 4.2" overflow="hidden"><use xlink:href="#ink"/></svg>'
  }
  writeFileSync(
    'public/marks/' + id + '.svg',
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 100"><defs><path id="ink" fill-rule="evenodd" d="' +
      d +
      '"/></defs>' +
      strips +
      '</svg>',
  )
}
