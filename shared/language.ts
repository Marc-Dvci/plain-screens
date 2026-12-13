import type { Language } from './types'

/**
 * Which language a screen is written in, from its small words ("the", "vous", "nicht"). A model asked for French
 * sometimes answers an English letter in English, or a French one too; the reader picked a language, so the checker
 * sends such a screen back.
 */
const SMALL_WORDS: Partial<Record<Language, string>> = {
  en: 'the you your and to of is are for this that with if by not can must will have from on at in we it or before after no us our pay call letter',
  fr: 'le la les vous votre vos et de du des est sont pour ce cette avec si ne pas un une au aux avant être sur nous ou dans que qui devez pouvez lettre',
  es: 'el la los las usted su sus y de del es son para este esta con si no un una al antes por en que puede debe nosotros o le carta',
  de: 'der die das sie ihr ihre ihren und zu zum ist sind für diesen diese mit wenn nicht ein eine einen bis auf wir oder im den dem von vor müssen können brief uns',
  pl: 'i w we na do jest są z ze nie się to ten ta jeśli lub proszę musi musisz możesz może przed ma pan pani za od list oraz dla czy',
  pt: 'o a os as você seu sua e de do da dos é são para este esta com se não um uma ao até antes por em no na que pode deve ou carta',
}
const SETS = Object.entries(SMALL_WORDS).map(
  ([language, words]) => [language as Language, new Set(words!.split(' '))] as const,
)
const SCRIPTS: Partial<Record<Language, RegExp>> = {
  ar: /\p{Script=Arabic}/gu,
  uk: /\p{Script=Cyrillic}/gu,
}

/** The language this text is clearly written in, when it is not the one asked for. Short or mixed text gives null. */
export function otherLanguage(text: string, expected: Language): Language | 'other' | null {
  const letters = text.match(/\p{L}/gu)?.length ?? 0
  if (letters < 20) return null
  const share = (script: RegExp): number => (text.match(script)?.length ?? 0) / letters
  for (const [language, script] of Object.entries(SCRIPTS) as [Language, RegExp][]) {
    if (language === expected) {
      if (share(script) >= 0.5) return null
    } else if (share(script) >= 0.5) return language
  }
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? []
  const score = (set: Set<string>): number => words.filter((word) => set.has(word)).length
  const ranked = SETS.map(([language, set]) => ({ language, hits: score(set) })).sort(
    (a, b) => b.hits - a.hits,
  )
  const best = ranked[0]!
  if (expected in SCRIPTS) return best.hits >= 2 ? best.language : 'other'
  const own = ranked.find((r) => r.language === expected)!.hits
  return best.language !== expected && best.hits >= 3 && best.hits >= own * 2 ? best.language : null
}
