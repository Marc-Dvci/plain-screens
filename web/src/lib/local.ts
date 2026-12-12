import { t } from '@shared/i18n'
import type { Language, Letter } from '@shared/types'

const copy: Record<Language, [string, string, string, string, string, string]> = {
  en: [
    'Show source',
    'Read a short pasted notice one part at a time. The words stay on this device.',
    'Find words in this letter',
    'No matching words. Check the letter.',
    'The examples are in English.',
    'Only send a letter you can share with the model provider. Check the text before continuing.',
  ],
  fr: [
    'Voir la source',
    'Collez un texte court pour le lire par étapes sur cet appareil.',
    'Chercher dans la lettre',
    'Aucun résultat. Vérifiez la lettre.',
    'Les exemples sont en anglais.',
    'Envoyez uniquement un texte que vous pouvez partager avec le service du modèle. Vérifiez le texte.',
  ],
  es: [
    'Ver el texto',
    'Pegue un aviso breve para leerlo por partes en este dispositivo.',
    'Buscar en la carta',
    'Sin resultados. Revise la carta.',
    'Los ejemplos están en inglés.',
    'Envíe solo lo que pueda compartir con el proveedor del modelo. Revise el texto.',
  ],
  de: [
    'Quelle zeigen',
    'Kurze Mitteilung einfügen und auf diesem Gerät in Teilen lesen.',
    'Im Brief suchen',
    'Kein Treffer. Bitte Brief prüfen.',
    'Die Beispiele sind auf Englisch.',
    'Senden Sie nur Briefe, die der Modellanbieter lesen darf. Prüfen Sie den Text.',
  ],
  ar: [
    'عرض المصدر',
    'الصق رسالة قصيرة لقراءتها على أجزاء على هذا الجهاز.',
    'ابحث في الرسالة',
    'لا توجد نتائج. راجع الرسالة.',
    'الأمثلة باللغة الإنجليزية.',
    'أرسل فقط ما يمكنك مشاركته مع مزود النموذج. راجع النص.',
  ],
  uk: [
    'Показати джерело',
    'Вставте короткий лист і читайте частинами на цьому пристрої.',
    'Пошук у листі',
    'Нічого не знайдено. Перевірте лист.',
    'Приклади англійською мовою.',
    'Надсилайте лише те, чим можете поділитися з постачальником моделі. Перевірте текст.',
  ],
  pl: [
    'Pokaż źródło',
    'Wklej krótkie pismo i czytaj je po części na tym urządzeniu.',
    'Szukaj w liście',
    'Brak wyników. Sprawdź list.',
    'Przykłady są po angielsku.',
    'Wyślij tylko to, co możesz udostępnić dostawcy modelu. Sprawdź tekst.',
  ],
  pt: [
    'Ver fonte',
    'Cole um aviso curto e leia por partes neste dispositivo.',
    'Pesquisar na carta',
    'Sem resultados. Verifique a carta.',
    'Os exemplos estão em inglês.',
    'Envie apenas o que pode partilhar com o fornecedor do modelo. Verifique o texto.',
  ],
}
export const sourceLabel = (lang: Language) => copy[lang][0]
export const localCopy = (lang: Language) => copy[lang]

/** Keep the original phrasing and punctuation. This route never generates actions. */
export function localNotice(text: string, language: Language, id: string): Letter {
  const pieces = text
    .trim()
    .split(/\r?\n+|(?<=[.!?؟])\s+/u)
    .filter(Boolean)
  const screens = pieces.flatMap((piece) => {
    const words = piece.trim().split(/\s+/)
    const rows: string[] = []
    for (let i = 0; i < words.length; i += 14) rows.push(words.slice(i, i + 14).join(' '))
    return rows
  })
  const lines = screens.map(
    (line, i) =>
      `part${i} = Screen(Picture("letter"), ${JSON.stringify(t(language, 'theLetter'))}, [Line(${JSON.stringify(line)})])`,
  )
  const program =
    `root = Screens([${screens.map((_, i) => 'part' + i).join(', ')}])\n` + lines.join('\n')
  return {
    id,
    createdAt: Date.now(),
    language,
    kind: 'other',
    sender: text.trim().split(/\r?\n/)[0]!.slice(0, 55),
    text,
    local: true,
    facts: [],
    deadlines: [],
    program,
    checklist: {},
    done: false,
  }
}

export function searchNotice(text: string, query: string) {
  const words = (query.toLocaleLowerCase().match(/[\p{L}\d]+/gu) ?? []).filter(
    (w) => w.length > 2 || /\d/.test(w),
  )
  const ranked = text
    .split(/\r?\n+|(?<=[.!?؟])\s+/u)
    .map((line) => ({
      line,
      score: words.filter((w) => line.toLocaleLowerCase().includes(w)).length,
    }))
    .sort((a, b) => b.score - a.score)
  const match = ranked[0]
  if (!match?.score) return
  const start = text.indexOf(match.line)
  return { start, end: start + match.line.length }
}
