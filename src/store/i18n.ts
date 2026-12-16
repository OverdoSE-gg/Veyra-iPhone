import en from './en.json' with { type: 'json' }
let english = false
export function setLanguage(locale: 'en' | 'ru') {
  english = locale === 'en'
  document.documentElement.lang = locale
  document.title = english ? 'Veyra — Music player' : 'Veyra — музыкальный плеер'
}
export function tr(text: string): string {
  return english ? ((en as Record<string, string>)[text] ?? text) : text
}
