import { createContext, useContext } from 'react'
import type { Language } from '@shared/types'

/**
 * What the host (the Letter page) gives the library components: the screens
 * language, which screen is showing, the reader's checklist ticks, and which
 * line is being read aloud. The components stay presentational; the host owns
 * navigation, speech and persistence.
 */
export interface LetterContextValue {
  language: Language
  currentIndex: number
  checklist: Record<string, boolean[]>
  toggleChecklist: (name: string, index: number) => void
  /** statementId of the line currently spoken, for highlighting. */
  activeLineId: string | null
  isStreaming: boolean
  example?: boolean
  canCall?: (phone: string) => boolean
  allowed?: (label: string) => boolean
  showSource?: (kind: string, value: string) => void
  pick?: (index: number) => void
}

const fallback: LetterContextValue = {
  language: 'en',
  currentIndex: 0,
  checklist: {},
  toggleChecklist: () => {},
  activeLineId: null,
  isStreaming: false,
}

export const LetterContext = createContext<LetterContextValue>(fallback)

export function useLetter(): LetterContextValue {
  return useContext(LetterContext)
}
