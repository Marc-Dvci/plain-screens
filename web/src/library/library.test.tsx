// @vitest-environment jsdom
import { Renderer } from '@openuidev/react-lang'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearPictogramCache } from './arasaac'
import { LetterContext, library, type LetterContextValue } from './index'

function ctx(overrides: Partial<LetterContextValue> = {}): LetterContextValue {
  return {
    language: 'en',
    currentIndex: 0,
    checklist: {},
    toggleChecklist: () => {},
    activeLineId: null,
    isStreaming: false,
    ...overrides,
  }
}

function renderProgram(program: string, value: LetterContextValue, onAction = vi.fn()) {
  render(
    <LetterContext.Provider value={value}>
      <Renderer response={program} library={library} isStreaming={false} onAction={onAction} />
    </LetterContext.Provider>,
  )
  return onAction
}

beforeEach(() => {
  // Keep the pictogram fetch pending by default so no async state update lands
  // outside act(); the image test below overrides this with a resolving fetch.
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise(() => {})),
  )
})

afterEach(() => {
  cleanup()
  clearPictogramCache()
  vi.unstubAllGlobals()
})

describe('Screen rendering', () => {
  const program = `root = Screens([s1])
s1 = Screen(Picture("doctor"), "Your appointment", [l1, f1, f2])
l1 = Line("Come to the hospital.", Picture("hospital"))
f1 = Fact("date", "2026-01-13", "Your appointment")
f2 = Fact("phone", "020 912 4630", "Phone to cancel")`

  it('shows the title and the line', () => {
    renderProgram(program, ctx())
    expect(screen.getByRole('heading', { name: 'Your appointment' })).toBeTruthy()
    expect(screen.getByText('Come to the hospital.')).toBeTruthy()
  })

  it('writes the date for the reader', () => {
    renderProgram(program, ctx())
    expect(screen.getByText('Tuesday 13 January')).toBeTruthy()
  })

  it('makes the phone a tappable tel link', () => {
    renderProgram(program, ctx())
    const link = screen.getByRole('link', { name: '020 912 4630' })
    expect(link.getAttribute('href')).toBe('tel:0209124630')
  })

  it('sets a long address at reading size and keeps a number on one line', () => {
    renderProgram(
      `root = Screens([s1])
s1 = Screen(Picture("post"), "Where to send it", [f1, f2])
f1 = Fact("place", "Brookside Parking Services, PO Box 4471, Brookside, W23 P8K5", "Appeal address")
f2 = Fact("reference", "88421376", "Your number")`,
      ctx(),
    )
    const address = screen.getByText(/PO Box 4471/)
    expect(address.getAttribute('data-long')).toBe('true')
    expect(screen.getByText('88421376').getAttribute('data-fit')).toBe('true')
  })

  it('loads an ARASAAC pictogram for the picture', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => [{ id: 12345 }] })),
    )
    renderProgram(program, ctx())
    await waitFor(() => {
      const images = document.querySelectorAll('img.ps-pictogram')
      expect(images.length).toBeGreaterThan(0)
      expect(images[0]?.getAttribute('src')).toContain('static.arasaac.org/pictograms/12345')
    })
  })
})

describe('numbers on a screen', () => {
  const program = `root = Screens([s1])
s1 = Screen(Picture("pay"), "Your bill", [l1, f1])
l1 = Line("Pay 84 euros before the date.")
f1 = Fact("date", "2026-01-13", "Pay by")`

  it('wait behind a bar until the program has been checked, and the words do not', () => {
    renderProgram(program, ctx({ unchecked: true, isStreaming: true }))
    expect(document.querySelectorAll('.ps-mask')).toHaveLength(2)
    expect(document.body.textContent).toContain('euros before the date.')
    expect(document.body.textContent).toContain('January')
    expect(document.body.textContent).not.toMatch(/84|13/)
  })

  it('stay on a checked screen while a question is answered', () => {
    renderProgram(program, ctx({ isStreaming: true }))
    expect(document.querySelectorAll('.ps-mask')).toHaveLength(0)
    expect(screen.getByText('Pay 84 euros before the date.')).toBeTruthy()
  })

  it('call a date late only when it is a deadline of the letter', () => {
    renderProgram(program, ctx())
    expect(document.querySelector('.ps-fact-hint')).toBeNull()
    cleanup()
    renderProgram(program, ctx({ deadlines: [{ date: '2026-01-13', label: 'Pay by' }] }))
    expect(document.querySelector('.ps-fact-hint')?.textContent).toContain('late')
  })
})

describe('Decision', () => {
  const program = `root = Screens([s1])
s1 = Screen(Picture("car"), "You choose", [d1])
d1 = Decision("What do you want to do?", [Path("Pay the fine", "pay"), Path("Appeal", "appeal")])`

  it('hands the chosen path to the host', () => {
    const choosePath = vi.fn()
    renderProgram(program, ctx({ choosePath }))
    fireEvent.click(screen.getByRole('button', { name: 'Appeal' }))
    expect(choosePath).toHaveBeenCalledWith({ label: 'Appeal', kind: 'appeal' })
  })
})

describe('Checklist', () => {
  const program = `root = Screens([s1])
s1 = Screen(Picture("bag"), "What to bring", [c1])
c1 = Checklist("Bring these", ["This letter", "Your glasses"])`

  it('ticks an item through the host', () => {
    const toggleChecklist = vi.fn()
    renderProgram(program, ctx({ toggleChecklist }))
    const boxes = screen.getAllByRole('checkbox')
    fireEvent.click(boxes[0]!)
    expect(toggleChecklist).toHaveBeenCalledWith('Bring these', 0)
  })

  it('reflects saved ticks', () => {
    renderProgram(program, ctx({ checklist: { 'Bring these': [true, false] } }))
    const boxes = screen.getAllByRole('checkbox') as HTMLInputElement[]
    expect(boxes[0]!.checked).toBe(true)
    expect(boxes[1]!.checked).toBe(false)
  })
})

describe('Actions', () => {
  it('a Choice option sends its answer to the assistant', () => {
    const program = `root = Screens([s1])
s1 = Screen(Picture("question"), "Any questions?", [c1])
c1 = Choice("Need help?", ["Yes", "No"])`
    const onAction = renderProgram(program, ctx())
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }))
    expect(onAction).toHaveBeenCalled()
    const event = onAction.mock.calls[0]![0] as {
      type: string
      params: { message?: string }
      humanFriendlyMessage: string
    }
    expect(event.type).toBe('continue_conversation')
    expect(event.params.message ?? event.humanFriendlyMessage).toBe('Yes')
  })

  it('a BigButton fires its library action', () => {
    const program = `root = Screens([s1])
s1 = Screen(Picture("done"), "What to do", [l1], [b1])
l1 = Line("All finished.")
b1 = BigButton("I am done", @Done())`
    const onAction = renderProgram(program, ctx())
    fireEvent.click(screen.getByRole('button', { name: 'I am done' }))
    const event = onAction.mock.calls[0]![0] as { type: string }
    expect(event.type).toBe('Done')
  })

  it('a Pay button carries the amount and reference', () => {
    const program = `root = Screens([s1])
s1 = Screen(Picture("pay"), "Pay", [l1], [b1])
l1 = Line("Pay the bill.")
b1 = BigButton("Pay now", @Pay("84 euros", "1234567890"))`
    const onAction = renderProgram(program, ctx())
    fireEvent.click(screen.getByRole('button', { name: 'Pay now' }))
    const event = onAction.mock.calls[0]![0] as { type: string; params: Record<string, string> }
    expect(event.type).toBe('Pay')
    expect(event.params.amount).toBe('84 euros')
    expect(event.params.reference).toBe('1234567890')
  })
})

describe('Pager index', () => {
  const program = `root = Screens([s1, s2])
s1 = Screen(Picture("pay"), "First screen", [l1])
l1 = Line("One.")
s2 = Screen(Picture("done"), "Second screen", [l2])
l2 = Line("Two.")`

  it('shows only the current screen', () => {
    renderProgram(program, ctx({ currentIndex: 1 }))
    expect(screen.getByRole('heading', { name: 'Second screen' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'First screen' })).toBeNull()
  })
})
