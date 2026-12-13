import { createLibrary } from '@openuidev/react-lang'
import { libraryActions } from '@shared/library-spec'
import { Screens } from './Screens'
import { Screen } from './Screen'
import { Picture } from './Picture'
import { Line } from './Line'
import { Fact } from './Fact'
import { Choice } from './Choice'
import { Checklist } from './Checklist'
import { Decision, Path } from './Decision'
import { BigButton } from './BigButton'

/**
 * The Easy Read library with its React renderers. It reuses the exact schemas,
 * descriptions and actions from shared/library-spec, so the prompt the server
 * generates and the program this renders are the same rulebook.
 */
export const library = createLibrary({
  components: [Screens, Screen, Picture, Line, Fact, Choice, Decision, Path, Checklist, BigButton],
  actions: libraryActions,
  root: 'Screens',
  id: 'easy-read',
})

export { LetterContext, useLetter, type LetterContextValue } from './context'
