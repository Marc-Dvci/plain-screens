import { defineComponent, useTriggerAction, type ComponentRenderProps } from '@openuidev/react-lang'
import { Choice as spec } from '@shared/library-spec'
import type { z } from 'zod'
import { useLetter } from './context'

type Props = z.infer<typeof spec.props>

/** A question with at most three short options. Choosing one sends it with @ToAssistant. */
export const Choice = defineComponent({
  name: spec.name,
  description: spec.description,
  props: spec.props,
  component: ({ props, statementId }: ComponentRenderProps<Props>) => {
    const triggerAction = useTriggerAction()
    const { activeLineId, isStreaming, pick } = useLetter()
    const options = props.options ?? []
    return (
      <div className="ps-choice" data-active={statementId != null && statementId === activeLineId}>
        <p className="ps-choice-question">{props.question ?? ''}</p>
        <div className="ps-choice-options">
          {options.map((option, index) => (
            <button
              key={index}
              type="button"
              className="ps-choice-option ps-tap"
              disabled={isStreaming}
              onClick={() =>
                pick && statementId === 'decision' ? pick(index) : triggerAction(option)
              }
            >
              {option}
            </button>
          ))}
        </div>
      </div>
    )
  },
})
