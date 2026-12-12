/**
 * ARASAAC pictograms, fetched by one simple English keyword and cached.
 * Search: api.arasaac.org/v1/pictograms/en/bestsearch/{keyword}
 * Image:  static.arasaac.org/pictograms/{id}/{id}_500.png
 * Results are cached in the Cache API and an in-memory map, so a keyword is
 * resolved once per session. On failure the caller shows the keyword in text.
 */

const SEARCH = 'https://api.arasaac.org/v1/pictograms/en/bestsearch/'
const IMAGE = 'https://static.arasaac.org/pictograms/'
const CACHE_NAME = 'plain-screens-arasaac'
const CACHE_ORIGIN = 'https://arasaac.cache.local/'

/** keyword -> image url, or null when the search failed. */
const memory = new Map<string, string | null>()

interface BestSearchItem {
  id?: number
  _id?: number
}

function cacheKey(keyword: string): string {
  return CACHE_ORIGIN + encodeURIComponent(keyword)
}

async function readCache(keyword: string): Promise<string | null | undefined> {
  if (typeof caches === 'undefined') return undefined
  try {
    const cache = await caches.open(CACHE_NAME)
    const hit = await cache.match(cacheKey(keyword))
    if (!hit) return undefined
    const data = (await hit.json()) as { url: string | null }
    return data.url
  } catch {
    return undefined
  }
}

async function writeCache(keyword: string, url: string | null): Promise<void> {
  if (typeof caches === 'undefined') return
  try {
    const cache = await caches.open(CACHE_NAME)
    await cache.put(
      cacheKey(keyword),
      new Response(JSON.stringify({ url }), { headers: { 'Content-Type': 'application/json' } }),
    )
  } catch {
    // Caching is best-effort; a private-mode browser may refuse it.
  }
}

/** Resolve a keyword to a pictogram image url, or null when none was found. */
export async function fetchPictogramUrl(keyword: string): Promise<string | null> {
  const key = keyword.trim().toLowerCase()
  if (!/^[a-z]{2,20}(?: [a-z]{2,16})?$/.test(key)) return null
  const cached = memory.get(key)
  if (cached !== undefined) return cached

  const fromCache = await readCache(key)
  if (fromCache !== undefined) {
    memory.set(key, fromCache)
    return fromCache
  }

  let url: string | null = null
  let offline = false
  for (const candidate of candidates(key)) {
    const found = await bestSearch(candidate)
    if (found === undefined) offline = true
    if (found) {
      url = found
      break
    }
  }
  memory.set(key, url)
  // A network failure is not an answer: keep it out of the persistent cache.
  if (url || !offline) await writeCache(key, url)
  return url
}

/**
 * Words a model often picks that ARASAAC's best search does not know, mapped to
 * one it does ("done" would otherwise have no pictogram).
 */
const SYNONYMS: Record<string, string> = {
  done: 'ok',
  finished: 'ok',
  complete: 'ok',
  completed: 'ok',
  tick: 'ok',
  appeal: 'complain',
  deadline: 'calendar',
  due: 'calendar',
}

/** The keyword, its synonym, then the last word of a phrase ("hospital letter" -> "letter"). */
function candidates(key: string): string[] {
  const words = key.split(/\s+/)
  const last = words.length > 1 ? words[words.length - 1] : undefined
  const list = [key, SYNONYMS[key], last, last ? SYNONYMS[last] : undefined]
  return [...new Set(list.filter((word): word is string => Boolean(word)))]
}

/** An image url, null when ARASAAC has no pictogram for the word, undefined when the request failed. */
async function bestSearch(keyword: string): Promise<string | null | undefined> {
  try {
    const response = await fetch(SEARCH + encodeURIComponent(keyword))
    if (!response.ok) return null
    const items = (await response.json()) as BestSearchItem[]
    const first = Array.isArray(items) ? items[0] : undefined
    const id = first?.id ?? first?._id
    return typeof id === 'number' ? `${IMAGE}${id}/${id}_500.png` : null
  } catch {
    return undefined
  }
}

/** Pictogram keywords for each Fact kind, so a fact reads as signage. */
export const KIND_KEYWORD: Record<string, string> = {
  amount: 'money',
  date: 'calendar',
  time: 'clock',
  place: 'map',
  phone: 'telephone',
  person: 'person',
  reference: 'document',
}

/** Test hook: forget cached resolutions. */
export function clearPictogramCache(): void {
  memory.clear()
}
