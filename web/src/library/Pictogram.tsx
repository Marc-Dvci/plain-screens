import { useEffect, useState } from 'react'
import { fetchPictogramUrl } from './arasaac'

/**
 * The ARASAAC image with its three states: a neutral pictogram-shaped
 * placeholder while loading (same size), the pictogram when found, and the
 * keyword in large text when the search fails. Shared by Picture and Fact.
 */
export function Pictogram({
  keyword,
  label,
}: {
  keyword: string
  label?: string
}): React.ReactElement {
  // undefined = loading, null = failed, string = image url.
  const [url, setUrl] = useState<string | null | undefined>(undefined)

  useEffect(() => {
    let alive = true
    setUrl(undefined)
    void fetchPictogramUrl(keyword).then((resolved) => {
      if (alive) setUrl(resolved)
    })
    return () => {
      alive = false
    }
  }, [keyword])

  const alt = label ?? keyword

  if (url === undefined) {
    return (
      <svg className="ps-pictogram-placeholder" viewBox="0 0 100 100" role="img" aria-label={alt}>
        <rect
          x="4"
          y="4"
          width="92"
          height="92"
          rx="12"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
        />
        <circle cx="50" cy="34" r="13" fill="currentColor" />
        <path d="M28 82c0-16 10-26 22-26s22 10 22 26z" fill="currentColor" />
      </svg>
    )
  }

  if (url === null) {
    return <span className="ps-pictogram-fallback">{alt}</span>
  }

  return <img className="ps-pictogram" src={url} alt={alt} loading="lazy" decoding="async" />
}
