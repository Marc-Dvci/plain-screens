import { defineComponent, type ComponentRenderProps } from '@openuidev/react-lang'
import { Screens as spec } from '@shared/library-spec'
import type { z } from 'zod'
import { useLetter } from './context'

type Props = z.infer<typeof spec.props>

/**
 * The root: all screens in reading order. One screen fills the viewport; the
 * host owns the pager and tells us which index to show. While streaming, the
 * parts that have arrived render, and the next screen appears as soon as it
 * exists. The slide replays only when the index changes, not on every chunk.
 */
export const Screens = defineComponent({
  name: spec.name,
  description: spec.description,
  props: spec.props,
  component: ({ props, renderNode }: ComponentRenderProps<Props>) => {
    const { currentIndex } = useLetter()
    const screens = props.screens ?? []
    const screen = screens[currentIndex]
    if (!screen) {
      return <div className="ps-screen-loading" aria-hidden="true" />
    }
    return (
      <div key={currentIndex} className="ps-slide">
        {renderNode(screen)}
      </div>
    )
  },
})
