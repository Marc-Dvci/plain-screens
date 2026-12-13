import { defineComponent, type ComponentRenderProps } from '@openuidev/react-lang'
import { Fact as spec } from '@shared/library-spec'
import { dateHint, formatDate, isOverdue, plainAmounts } from '@shared/dates'
import type { z } from 'zod'
import { Checked } from './Checked'
import { sourceLabel } from '../lib/local'
import { useLetter } from './context'
import { Pictogram } from './Pictogram'
import { KIND_KEYWORD } from './arasaac'

type Props = z.infer<typeof spec.props>

const FIT_KINDS = new Set(['phone', 'amount', 'reference', 'time'])

/** A key fact as a signage band: pictogram, small label, huge value. Dates and phones are written by code. */
export const Fact = defineComponent({
  name: spec.name,
  description: spec.description,
  props: spec.props,
  component: ({ props, statementId }: ComponentRenderProps<Props>) => {
    const {
      language,
      activeLineId,
      isStreaming,
      example,
      canCall,
      showSource,
      deadlines,
      unchecked,
    } = useLetter()
    const kind = props.kind ?? 'reference'
    const raw = props.value ?? ''
    const keyword = KIND_KEYWORD[kind] ?? 'document'

    let value = kind === 'amount' ? plainAmounts(raw) : raw
    let hint: string | null = null
    let overdue = false
    if (kind === 'date') {
      value = formatDate(raw, language)
      hint = unchecked ? null : dateHint(raw, language, deadlines ?? [])
      overdue = hint !== null && isOverdue(raw)
    }

    // A number (phone, amount, reference, time) stays on one line, sized to fit the column:
    // "0800 123 / 4567" split over two lines is a different number to a reader.
    const fit = FIT_KINDS.has(kind) && value.length <= 18
    const style = fit
      ? {
          fontSize: `max(28px, min(var(--fact), calc(100cqi / ${(0.62 * value.length).toFixed(2)})))`,
        }
      : undefined
    // A long value (an address, a room and a building) reads at text size, not as a headline number.
    const long = !fit && value.length > 24

    return (
      <div className="ps-fact" data-active={statementId != null && statementId === activeLineId}>
        <span className="ps-fact-pic">
          <Pictogram keyword={keyword} label={props.label} />
        </span>
        <span className="ps-fact-text">
          <span className="ps-fact-top">
            <span className="ps-fact-label">{props.label ?? ''}</span>
            {showSource && !isStreaming ? (
              <button className="ps-source" type="button" onClick={() => showSource(kind, raw)}>
                {sourceLabel(language)}
              </button>
            ) : null}
          </span>
          <span className="ps-fact-value" data-fit={fit} data-long={long} style={style}>
            {kind === 'phone' && !isStreaming && !example && (!canCall || canCall(raw)) ? (
              <a href={`tel:${raw.replace(/[^\d+]/g, '')}`}>{value}</a>
            ) : (
              <Checked text={value} />
            )}
          </span>
          {hint ? (
            <span className="ps-fact-hint" data-overdue={overdue}>
              {hint}
            </span>
          ) : null}
        </span>
      </div>
    )
  },
})
