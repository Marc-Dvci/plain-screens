import { describe, expect, it } from 'vitest'
import { otherLanguage } from './language'

const SAME = {
  en: 'You must contact us before this day. If you do not call, we may go to court.',
  fr: 'Vous devez envoyer votre déclaration. Si vous ne répondez pas, votre aide est suspendue.',
  es: 'Debe llamar antes de esta fecha. Si no llama, la oficina puede ir al juzgado.',
  de: 'Sie müssen sich bei uns melden. Wenn nicht, können wir vor Gericht gehen.',
  ar: 'يجب أن تتصل بنا قبل هذا اليوم. إذا لم تتصل فقد نذهب إلى المحكمة.',
  uk: 'Ви повинні зателефонувати до цього дня. Якщо ні, ми можемо піти до суду.',
  pl: 'Musisz skontaktować się z nami przed tym dniem. Jeśli nie, możemy iść do sądu.',
  pt: 'Você deve ligar antes deste dia. Se não ligar, podemos ir para o tribunal.',
} as const

describe('otherLanguage', () => {
  it.each(Object.entries(SAME))('passes %s written in %s', (language, text) => {
    expect(otherLanguage(text, language as keyof typeof SAME)).toBeNull()
  })
  it.each(Object.keys(SAME).filter((l) => l !== 'en'))(
    'flags English when %s was asked',
    (language) => {
      expect(otherLanguage(SAME.en, language as keyof typeof SAME)).toBe('en')
    },
  )
  it('flags French when English was asked', () => {
    expect(otherLanguage(SAME.fr, 'en')).toBe('fr')
  })
  it('says nothing about names and short labels', () => {
    expect(otherLanguage('Harbour Council Appeals', 'fr')).toBeNull()
    expect(otherLanguage('Pay now', 'de')).toBeNull()
  })
})
