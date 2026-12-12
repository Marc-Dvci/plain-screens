import { defineComponent, type ComponentRenderProps } from '@openuidev/react-lang'
import { Line as spec } from '@shared/library-spec'
import { plainAmounts } from '@shared/dates'
import type { z } from 'zod'
import { useLetter } from './context'

type Props = z.infer<typeof spec.props>

/** One short sentence, with an optional pictogram on the left. Highlights while read aloud. */
export const Line = defineComponent({
  name: spec.name,
  description: spec.description,
  props: spec.props,
  component: ({ props, renderNode, statementId }: ComponentRenderProps<Props>) => {
    const { activeLineId, isStreaming } = useLetter()
    if (isStreaming && /\d/.test(props.text ?? '')) return null
    const active = statementId != null && statementId === activeLineId
    return (
      <div className="ps-line" data-active={active}>
        {props.picture ? <span className="ps-line-pic">{renderNode(props.picture)}</span> : null}
        <p>{plainAmounts(props.text ?? '')}</p>
      </div>
    )
  },
})
