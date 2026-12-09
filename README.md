# Plain Screens

**Photograph any letter and get it back as simple screens, one idea per screen, with big pictures and buttons to pay, call or ask a helper — for people who find reading hard.**

![Plain Screens demo](docs/demo.gif)

Plain Screens is for people with a learning disability, people with low literacy (about one adult in five in OECD countries), people with dyslexia or aphasia, older people, and people reading a letter's language as a second language. The screens follow Easy Read practice (Inclusion Europe _Information for all_; Mencap guidance): one idea per screen, short sentences, a picture beside every idea, numbers as digits, no jargon.

The interface is **Wayfinding**: station signage made for people who cannot or will not read — Otl Aicher's 1972 Olympic pictograms and Swiss railway signs. One message per full screen, like a platform sign. Pure white ground, night-blue ink, signal yellow for action, vermilion for warning, exit green for done. No boxed cards: whitespace, full-width hairline rules and full-bleed colour bands.

---

## How OpenUI is used

OpenUI is the heart of this app, not a decoration. Five things carry the whole product:

1. **The component library is the Easy Read rulebook.** The model can only answer with eight components whose schemas encode the rules: a `Line` is one sentence of at most 15 words, a `Screen` must have a `Picture` and at most 5 lines, a `Choice` has at most 3 options, a screen has at most 2 `BigButton`s. The system prompt is generated from the library with `generateSystemPrompt` from `@openuidev/react-lang`.
   - Schemas, names and descriptions (single source of truth): [`shared/library-spec.ts`](shared/library-spec.ts)
   - React renderers: [`web/src/library/`](web/src/library/)
   - Prompt generation: [`shared/prompts.ts`](shared/prompts.ts)

2. **Streaming.** Screens are rendered by OpenUI's `Renderer` while the answer streams; the first screen is readable while the model writes the next ones. Incomplete screens show the parts that arrived, and _Next_ enables as soon as the next screen exists.
   - [`web/src/pages/Letter.tsx`](web/src/pages/Letter.tsx), [`web/src/library/Screens.tsx`](web/src/library/Screens.tsx)
   - Server SSE: [`server/functions/api/screens.ts`](server/functions/api/screens.ts)

3. **Checked before the reader trusts it.** When the stream ends, the evaluated program is parsed with `createParser` from `@openuidev/lang-core` and walked: sentence length, title length, lines per screen, a picture per screen, at most three choices, no abbreviations, no ALL-CAPS words, and **every number on a screen must appear in the letter's extracted facts**. Each violation becomes `{ code, statementId, message }`.
   - [`shared/easyread.ts`](shared/easyread.ts), number matching in [`shared/facts.ts`](shared/facts.ts)

4. **Repair with edit mode.** If there are violations, the app asks the model to fix them with OpenUI's edit mode (`editMode: true`; the model answers only the changed statements) and merges the patch with `mergeStatements`. The screens update in place while the patch streams, and the UI says it plainly — "2 sentences were made shorter". Up to 2 repair rounds.
   - [`shared/prompts.ts`](shared/prompts.ts) (`repairSystemPrompt`), [`server/functions/api/repair.ts`](server/functions/api/repair.ts), [`web/src/lib/pipeline.ts`](web/src/lib/pipeline.ts)

5. **Actions are library actions.** `defineAction` declares `@Call`, `@Pay`, `@Remind`, `@AskHelper`, `@Done`, handled by the host; the built-ins `@ToAssistant` ("I do not understand this" asks for an even simpler screen) and `@OpenUrl` are allowed too.
   - Declarations: [`shared/library-spec.ts`](shared/library-spec.ts); host handling: [`web/src/pages/Letter.tsx`](web/src/pages/Letter.tsx)

---

## Quickstart

```bash
npm install
npm run dev          # http://localhost:5173 — demo mode, no key needed
```

Demo mode replays recorded runs of the four example letters with their original timing, through the same code path as live answers. Open an example from the home page, or add `?demo=1` to any URL.

### Live model

The server is Cloudflare Pages Functions. Copy `server/.dev.vars.example` to `server/.dev.vars` and set a key, then:

```bash
npm run build
npm run pages:dev    # wrangler pages dev, web + API together on :8788
```

Any OpenAI-compatible Chat Completions endpoint with streaming works, configured by env vars:

| Var                 | Default                        | Meaning                    |
| ------------------- | ------------------------------ | -------------------------- |
| `MODEL_BASE_URL`    | `https://api.thesys.dev/v1`    | OpenUI Gateway             |
| `MODEL_NAME`        | `google/gemini-3.6-flash-free` | text model                 |
| `MODEL_VISION_NAME` | same as `MODEL_NAME`           | model that reads the photo |
| `MODEL_API_KEY`     | —                              | required for live mode     |

Alibaba Model Studio is a documented alternative that reads images:
`MODEL_BASE_URL=https://dashscope-intl.aliyuncs.com/compatible-mode/v1`, `MODEL_NAME=qwen3.8-flash`, `MODEL_VISION_NAME=qwen3.8-flash`.

Deploy web and API together with `npx wrangler pages deploy` (run from `server/`, or `--cwd server`).

### Recordings and examples

```bash
npm run render-examples   # HTML letters → PNG (Playwright)
npm run record            # real pipeline → web/public/recordings/*.json (needs MODEL_* env)
```

The four example letters live in [`web/public/examples/`](web/public/examples/) as realistic HTML (letterhead, address block, dense paragraphs, small print) and as PNGs so the photo path can be demonstrated. `scripts/record.mjs` runs extract → screens → check → repair → ask against the configured model and saves every SSE chunk with its arrival time.

---

## Architecture

```mermaid
flowchart TD
  subgraph Browser["Browser (Vite + React 19)"]
    Home["Home / Read / How"]
    Letter["Letter page<br/>pager · read aloud · ask"]
    Renderer["OpenUI Renderer<br/>web/src/library"]
    Checker["checkEasyRead<br/>shared/easyread.ts"]
    Merge["mergeStatements / append<br/>web/src/lib/pipeline.ts"]
    IDB[("IndexedDB<br/>idb-keyval")]
  end
  subgraph Pages["Cloudflare Pages Functions"]
    Extract["/api/extract<br/>vision → facts"]
    Screens["/api/screens<br/>SSE"]
    Repair["/api/repair<br/>SSE, edit mode"]
    Ask["/api/ask<br/>SSE"]
    Config["/api/config"]
  end
  Model["OpenAI-compatible<br/>Chat Completions"]
  ARASAAC["ARASAAC pictograms"]

  Home --> Letter
  Letter --> Renderer
  Renderer --> ARASAAC
  Letter --> Checker
  Checker -->|violations| Repair
  Repair -->|patch| Merge
  Merge --> Renderer
  Letter --> IDB
  Letter -->|extract| Extract
  Letter -->|screens| Screens
  Letter -->|ask| Ask
  Config -->|demo?| Letter
  Extract --> Model
  Screens --> Model
  Repair --> Model
  Ask --> Model
```

`shared/` is TypeScript used by both the browser and the server: the library spec, the checker, fact/number matching, dates, i18n (8 languages), the calendar file and the prompts. The server never stores letter content; images are resized client side to 1600 px and sent once.

---

## The checker's rules

| Code                   | Rule                                                                                 |
| ---------------------- | ------------------------------------------------------------------------------------ |
| `line-too-long`        | A `Line` (or `Choice` question / checklist item) is one sentence of at most 15 words |
| `title-too-long`       | A `Screen` title is at most 6 words                                                  |
| `too-many-lines`       | A `Screen` has at most 5 lines                                                       |
| `missing-picture`      | Every `Screen` has a `Picture` with a simple English keyword                         |
| `too-many-choices`     | A `Choice` has at most 3 options                                                     |
| `too-many-buttons`     | A `Screen` has at most 2 `BigButton`s                                                |
| `abbreviation`         | No short forms or dotted initials (write "Doctor", not "Dr.")                        |
| `all-caps`             | No words written entirely in capitals in reader-facing prose                         |
| `number-not-in-letter` | Every number on a screen appears in the letter's extracted facts                     |
| `date-format`          | Dates are `YYYY-MM-DD`, a real calendar day (the app writes them for the reader)     |

Word counting splits on whitespace; scripts without spaces are counted as characters / 2. Number matching normalises spaces, dots and dashes and compares digit sequences, so an invented number never passes. Dates also allow their parts ("14", "2026") because a line may say "Tuesday 14 January"; the relative hint ("in 12 days") is computed by code, never by the model.

---

## Tests

```bash
npm run check    # typecheck (app + server + node) + eslint (typescript-eslint strict) + vitest
npm run e2e      # Playwright on the four example letters in replay mode, with axe
```

- **Unit (vitest):** the checker, fact/number matching, dates, i18n-backed messages, the calendar file, the library schema/prompt, the merge/append pipeline, and library behaviour (rendering, actions, checklist, fact formatting) in jsdom.
- **E2E (Playwright + @axe-core/playwright):** each example letter photo → screens → pager → actions, and zero axe violations at WCAG 2.2 AA on home, read, how, every screen and the pay helper. The palette also meets AAA contrast for the text it uses (ink 15:1, secondary 8:1).

---

## Languages

English (default), French, Spanish, German, Arabic (RTL), Ukrainian, Polish, Portuguese. The screens language sets `lang` and `dir`, dates, read-aloud voice and the UI strings.

## License

MIT. See [LICENSE](LICENSE).

## Pictogram attribution

Pictographic symbols are the property of the Government of Aragón and have been created by Sergio Palao for ARASAAC (https://arasaac.org), distributed under Creative Commons License BY-NC-SA.
