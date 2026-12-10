/**
 * Month names as letters print them, in the languages the app reads and writes: full names, the forms dates
 * use (Polish and Ukrainian genitive), and the English short forms ("Sep", "Nov"). Index 0 is January.
 */
export const MONTH_NAMES: readonly (readonly string[])[] = [
  ['january', 'janvier', 'enero', 'januar', 'janeiro', 'stycznia', 'styczeń', 'січня', 'jan'],
  ['february', 'février', 'febrero', 'februar', 'fevereiro', 'lutego', 'luty', 'лютого', 'feb'],
  ['march', 'mars', 'marzo', 'märz', 'março', 'marca', 'marzec', 'березня', 'mar'],
  ['april', 'avril', 'abril', 'kwietnia', 'kwiecień', 'квітня', 'apr'],
  ['may', 'mai', 'mayo', 'maio', 'maja', 'maj', 'травня'],
  ['june', 'juin', 'junio', 'juni', 'junho', 'czerwca', 'czerwiec', 'червня', 'jun'],
  ['july', 'juillet', 'julio', 'juli', 'julho', 'lipca', 'lipiec', 'липня', 'jul'],
  ['august', 'août', 'agosto', 'sierpnia', 'sierpień', 'серпня', 'aug'],
  [
    'september',
    'septembre',
    'septiembre',
    'setembro',
    'września',
    'wrzesień',
    'вересня',
    'sep',
    'sept',
  ],
  [
    'october',
    'octobre',
    'octubre',
    'oktober',
    'outubro',
    'października',
    'październik',
    'жовтня',
    'oct',
  ],
  ['november', 'novembre', 'noviembre', 'novembro', 'listopada', 'listopad', 'листопада', 'nov'],
  [
    'december',
    'décembre',
    'diciembre',
    'dezember',
    'dezembro',
    'grudnia',
    'grudzień',
    'грудня',
    'dec',
  ],
]

/** Every month name, for a pattern that finds a written date. */
export const ALL_MONTH_NAMES: readonly string[] = MONTH_NAMES.flat()

/** Whether the text names month `index` (0 = January) as a whole word. */
export function namesMonth(text: string, index: number): boolean {
  const lower = text.toLowerCase()
  return (MONTH_NAMES[index] ?? []).some((name) =>
    new RegExp(`(?<!\\p{L})${name}(?!\\p{L})`, 'u').test(lower),
  )
}
