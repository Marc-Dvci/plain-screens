import { defineComponent, type ComponentRenderProps } from '@openuidev/react-lang'
import { isElementNode } from '@openuidev/lang-core'
import { pathsOf } from '@shared/decision'
import { Decision as spec, Path as pathSpec } from '@shared/library-spec'
import type { z } from 'zod'
import { useLetter } from './context'

type Props = z.infer<typeof spec.props>

/** A path has no look of its own: the Decision that holds it draws it as a button. */
export const Path = defineComponent({
  name: pathSpec.name,
  description: pathSpec.description,
  props: pathSpec.props,
  component: () => null,
})

/** The choice the letter puts to the reader. Picking a path asks for its screens. */
export const Decision = defineComponent({
  name: spec.name,
  description: spec.description,
  props: spec.props,
  component: ({ props, statementId }: ComponentRenderProps<Props>) => {
    const { activeLineId, isStreaming, choosePath } = useLetter()
    const nodes = (props.paths ?? []) as unknown[]
    const paths = pathsOf({
      type: 'element',
      typeName: 'Decision',
      props: { paths: nodes.filter(isElementNode) },
      partial: false,
    })
    return (
      <div className="ps-choice" data-active={statementId != null && statementId === activeLineId}>
        <p className="ps-choice-question">{props.question ?? ''}</p>
        <div className="ps-choice-options">
          {paths.map((path) => (
            <button
              key={path.label}
              type="button"
              className="ps-choice-option ps-tap"
              data-kind={path.kind}
              disabled={isStreaming}
              onClick={() => choosePath?.(path)}
            >
              {path.label}
            </button>
          ))}
        </div>
      </div>
    )
  },
})
