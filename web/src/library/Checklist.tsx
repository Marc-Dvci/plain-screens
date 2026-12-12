import { defineComponent, type ComponentRenderProps } from '@openuidev/react-lang'
import { Checklist as spec } from '@shared/library-spec'
import type { z } from 'zod'
import { useLetter } from './context'

type Props = z.infer<typeof spec.props>

/** Things to bring or do. The reader ticks them; the host keeps the state in the letter. */
export const Checklist = defineComponent({
  name: spec.name,
  description: spec.description,
  props: spec.props,
  component: ({ props, statementId }: ComponentRenderProps<Props>) => {
    const { checklist, toggleChecklist, activeLineId, isStreaming } = useLetter()
    const name = props.name ?? ''
    const items = props.items ?? []
    const state = checklist[name] ?? []
    return (
      <fieldset
        className="ps-checklist"
        data-active={statementId != null && statementId === activeLineId}
      >
        <legend>{name}</legend>
        {items.map((item, index) => (
          <label key={index} className="ps-check-row">
            <input
              type="checkbox"
              disabled={isStreaming}
              checked={state[index] ?? false}
              onChange={() => toggleChecklist(name, index)}
            />
            <span>{item}</span>
          </label>
        ))}
      </fieldset>
    )
  },
})
