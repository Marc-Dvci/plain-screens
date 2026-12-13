import { useLetter } from './context'

/**
 * Text whose numbers wait for the checker. While an answer streams, its words show as they arrive and every number
 * is a blank bar; the numbers appear once the whole answer has been checked against the letter.
 */
export function Checked({ text }: { text: string }): React.ReactElement {
  const { unchecked } = useLetter()
  if (!unchecked || !/\d/.test(text)) return <>{text}</>
  return (
    <>
      {text.split(/(\S*\d\S*)/).map((part, index) =>
        /\d/.test(part) ? (
          <span key={index} className="ps-mask" aria-hidden="true">
            {part.replace(/./g, '\u2007')}
          </span>
        ) : (
          part
        ),
      )}
    </>
  )
}
