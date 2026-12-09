import { defineComponent, type ComponentRenderProps } from '@openuidev/react-lang'
import { Picture as spec } from '@shared/library-spec'
import type { z } from 'zod'
import { Pictogram } from './Pictogram'

type Props = z.infer<typeof spec.props>

/** A pictogram found by one simple English keyword. */
export const Picture = defineComponent({
  name: spec.name,
  description: spec.description,
  props: spec.props,
  component: ({ props }: ComponentRenderProps<Props>) => (
    <Pictogram keyword={props.keyword ?? ''} label={props.label} />
  ),
})
