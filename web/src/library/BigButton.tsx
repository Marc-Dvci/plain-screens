import { defineComponent, useTriggerAction, type ComponentRenderProps } from '@openuidev/react-lang'
import { BigButton as spec } from '@shared/library-spec'
import type { z } from 'zod'
import { useLetter } from './context'

type Props = z.infer<typeof spec.props>

/** A large button wired to a library action. At most two per screen. */
export const BigButton = defineComponent({
  name: spec.name,
  description: spec.description,
  props: spec.props,
  component: ({ props, renderNode, statementId }: ComponentRenderProps<Props>) => {
    const triggerAction = useTriggerAction()
    const { activeLineId, isStreaming, allowed } = useLetter()
    const variant = props.variant ?? 'primary'
    if (!isStreaming && allowed && !allowed(props.label ?? '')) return null
    return (
      <button
        type="button"
        disabled={isStreaming}
        className="ps-bigbtn"
        data-variant={variant}
        data-active={statementId != null && statementId === activeLineId}
        onClick={() => triggerAction(props.label ?? '', undefined, props.action)}
      >
        {props.picture ? <span className="ps-bigbtn-pic">{renderNode(props.picture)}</span> : null}
        <span>{props.label ?? ''}</span>
      </button>
    )
  },
})
