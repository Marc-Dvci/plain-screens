import { Icon, type IconName } from '../components/icons'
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
    if (keyword === 'stop') return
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
  if (keyword === 'stop')
    return (
      <span className="ps-warning-symbol" role="img" aria-label={alt}>
        <Icon name="warning" />
      </span>
    )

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
    const icons: Record<string, IconName> = {
      money: 'bank',
      pay: 'bank',
      car: 'parking',
      person: 'person',
      clock: 'clock',
      telephone: 'phone',
      phone: 'phone',
      calendar: 'calendar',
      letter: 'letter',
      write: 'document',
      mail: 'letter',
      done: 'check',
      stop: 'warning',
      document: 'document',
    }
    const icon = icons[keyword]
    return (
      <span className="ps-pictogram-fallback" role="img" aria-label={alt}>
        {icon ? <Icon name={icon} /> : alt}
      </span>
    )
  }

  return (
    <img
      onError={() => setUrl(null)}
      className="ps-pictogram"
      src={url}
      alt={alt}
      loading="lazy"
      decoding="async"
    />
  )
}
