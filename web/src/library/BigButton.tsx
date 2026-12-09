import { defineComponent, useTriggerAction, type ComponentRenderProps } from '@openuidev/react-lang'
import { BigButton as spec } from '@shared/library-spec'
import type { z } from 'zod'

type Props = z.infer<typeof spec.props>

/** A large button wired to a library action. At most two per screen. */
export const BigButton = defineComponent({
  name: spec.name,
  description: spec.description,
  props: spec.props,
  component: ({ props, renderNode }: ComponentRenderProps<Props>) => {
    const triggerAction = useTriggerAction()
    const variant = props.variant ?? 'primary'
    return (
      <button
        type="button"
        className="ps-bigbtn"
        data-variant={variant}
        onClick={() => triggerAction(props.label ?? '', undefined, props.action)}
      >
        {props.picture ? <span className="ps-bigbtn-pic">{renderNode(props.picture)}</span> : null}
        <span>{props.label ?? ''}</span>
      </button>
    )
  },
})
