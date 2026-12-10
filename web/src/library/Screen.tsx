import { defineComponent, type ComponentRenderProps } from '@openuidev/react-lang'
import { Screen as spec } from '@shared/library-spec'
import { Fragment } from 'react'
import type { z } from 'zod'
import { useLetter } from './context'

type Props = z.infer<typeof spec.props>

/** One idea filling the viewport: a big picture, a short title, lines, facts and buttons. */
export const Screen = defineComponent({
  name: spec.name,
  description: spec.description,
  props: spec.props,
  component: ({ props, renderNode }: ComponentRenderProps<Props>) => {
    const tone = props.tone ?? 'info'
    const lines = props.lines ?? []
    const actions = props.actions ?? []
    const { activeLineId } = useLetter()
    return (
      <section className="ps-screen" data-tone={tone}>
        {props.picture ? <div className="ps-screen-pic">{renderNode(props.picture)}</div> : null}
        <div className="ps-screen-body">
          {/* Focus moves here when the reader turns to this screen, so a screen reader starts at the title. */}
          <h1 className="ps-title" tabIndex={-1} data-active={activeLineId === '__title'}>
            {props.title ?? ''}
          </h1>
          <div className="ps-lines">
            {lines.map((line, index) => (
              <Fragment key={index}>{renderNode(line)}</Fragment>
            ))}
          </div>
          {actions.length > 0 ? (
            <div className="ps-actions">
              {actions.map((action, index) => (
                <Fragment key={index}>{renderNode(action)}</Fragment>
              ))}
            </div>
          ) : null}
        </div>
      </section>
    )
  },
})
