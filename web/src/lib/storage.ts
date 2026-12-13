import { del, get, keys, set } from 'idb-keyval'
import type { Letter } from '@shared/types'

/** The reader's letters live on their device, newest first. Nothing is stored on the server. */

const PREFIX = 'plain-screens:letter:'

export async function saveLetter(letter: Letter): Promise<void> {
  await set(PREFIX + letter.id, letter)
}

export async function loadLetter(id: string): Promise<Letter | undefined> {
  return upgrade(await get<Letter>(PREFIX + id))
}

/**
 * Letters saved by version 1.1 hold a choice written as a word, and screens the app wrote for it. They open on the
 * model's own screens, with the choice to make again.
 */
function upgrade(letter: Letter | undefined): Letter | undefined {
  const old = letter as (Letter & { originalProgram?: string }) | undefined
  if (!old || typeof old.choice === 'object' || !('choice' in old || old.originalProgram))
    return letter
  const { originalProgram, ...rest } = old
  return { ...rest, choice: undefined, program: originalProgram ?? old.program }
}

/** The saved copy of an example letter: opening the example again continues it. */
export async function savedExample(name: string): Promise<Letter | undefined> {
  return (await listLetters()).find((letter) => letter.example === name)
}

export async function deleteLetter(id: string): Promise<void> {
  await del(PREFIX + id)
}

export async function listLetters(): Promise<Letter[]> {
  const all = await keys()
  const letters: Letter[] = []
  for (const key of all) {
    if (typeof key === 'string' && key.startsWith(PREFIX)) {
      const letter = upgrade(await get<Letter>(key))
      if (letter) letters.push(letter)
    }
  }
  return letters.sort((a, b) => b.createdAt - a.createdAt)
}

/** A short id that is stable enough for a letter on one device. */
export function newLetterId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}
