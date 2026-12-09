import { del, get, keys, set } from 'idb-keyval'
import type { Letter } from '@shared/types'

/** The reader's letters live on their device, newest first. Nothing is stored on the server. */

const PREFIX = 'plain-screens:letter:'

export async function saveLetter(letter: Letter): Promise<void> {
  await set(PREFIX + letter.id, letter)
}

export async function loadLetter(id: string): Promise<Letter | undefined> {
  return get<Letter>(PREFIX + id)
}

export async function deleteLetter(id: string): Promise<void> {
  await del(PREFIX + id)
}

export async function listLetters(): Promise<Letter[]> {
  const all = await keys()
  const letters: Letter[] = []
  for (const key of all) {
    if (typeof key === 'string' && key.startsWith(PREFIX)) {
      const letter = await get<Letter>(key)
      if (letter) letters.push(letter)
    }
  }
  return letters.sort((a, b) => b.createdAt - a.createdAt)
}

/** A short id that is stable enough for a letter on one device. */
export function newLetterId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}
