# Plain Screens

[![CI](https://github.com/Marc-Dvci/plain-screens/actions/workflows/ci.yml/badge.svg)](https://github.com/Marc-Dvci/plain-screens/actions/workflows/ci.yml)
![axe](https://img.shields.io/badge/axe-0_violations_WCAG_2.2_AA-2ea44f)
![tests](https://img.shields.io/badge/tests-129_unit_%2B_39_browser-2ea44f)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

<p align="center">
  <img src="docs/letter.gif" width="270" alt="On a phone, an energy bill is chosen and Make it simple is pressed. Screens stream in one at a time: Pay your energy bill, You must pay 84 euros, Pay by Friday 8 January, in 30 days, and Pay now; then Need help? with the customer care number; then What to do, with Ask a helper and I am done.">
  <img src="docs/ask.gif" width="270" alt="Under the screens, the reader taps the question What happens if I pay late? and new screens appear after the current one, the first with a red warning band: If you pay late, you may have to pay extra money; they may send your bill to collections.">
  <img src="docs/pay.gif" width="270" alt="Pay now opens the pay helper: 84 euros, Pay by Friday 8 January in 30 days, the IBAN and payment number with large Copy buttons, and Open my bank.">
</p>

**Plain Screens turns a letter into simple screens, one idea per screen, with big pictures and buttons to pay, call
or ask a helper, for people who find reading hard.**

[Run it](#run-it) · [For judges](#for-judges) · [How it works](#how-it-works) · [The rules](#the-easy-read-rules-in-code) ·
[Evidence](#evidence)

|               |                                                                                                                                              |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Track         | Application (Slow Burn)                                                                                                                      |
| Built with    | OpenUI (`@openuidev/react-lang` Renderer, `@openuidev/lang-core` parser, edit mode, `mergeStatements`), React 19, Cloudflare Pages Functions |
| Who it is for | people with a learning disability, low literacy, dyslexia or aphasia, older people, people reading a second language                         |
| Headline      | every number on a screen is checked against the letter by code before the reader sees the finished screens                                   |

> [!TIP]
> Try it with no key: `npm install && npm run dev`, then open one of the four example letters. Demo mode replays
> recorded model answers with their original timing, through the same code path as live answers: the screens, two
> questions per letter, and "I do not understand this" on every screen.

## For judges

| Criterion         | Where to look                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Usefulness**    | Letters about bills, appointments, school trips and fines come every week, and a missed date costs money. On average across OECD countries, 26% of adults read at or below the lowest level of the [Survey of Adult Skills 2023](https://www.oecd.org/en/publications/2024/12/do-adults-have-the-skills-they-need-to-thrive-in-a-changing-world_4396f1f1/full-report/literacy-numeracy-and-adaptive-problem-solving-among-adults-in-2023_10f6782f.html). The home page keeps the reader's letters with their next step ("Pay 84 euros by Friday 8 January", overdue in red), so the app is the place they come back to ([`pages/Home.tsx`](web/src/pages/Home.tsx)) |
| **Interface fit** | The answer is not a chat: it is a stack of full screens in a pager, built from an Easy Read component library whose schemas are the rules ([`shared/library-spec.ts`](shared/library-spec.ts)). A date is a signage band with "in 30 days" computed by code; a phone number is a tap-to-call link; Pay opens a helper with Copy buttons; a checklist keeps its ticks; a question comes back as new screens answered from the letter ([`web/src/library`](web/src/library))                                                                                                                                                                                          |
| **UX polish**     | One visual identity, Wayfinding (station signage: white ground, night-blue ink, signal yellow, Atkinson Hyperlegible), read aloud with the line being read highlighted, 8 languages including right-to-left Arabic, 56 px targets, keyboard and swipe; on a phone the first screen fits without scrolling; zero axe violations at WCAG 2.2 AA on every screen of the four letters ([`tests/e2e`](tests/e2e))                                                                                                                                                                                                                                                        |

## Who it is for, and why screens

Easy Read is how organisations write for people who find reading hard: one idea per page, short sentences, a picture
beside every idea, numbers as digits, no jargon (Inclusion Europe, _Information for all_). Very few letters arrive
that way. Plain Screens rewrites any letter into Easy Read on the spot, and goes further than a page: each screen is
a sign the reader can act on, by paying, calling, saving the date or asking someone to help.

## How it works

<img src="docs/architecture.png" width="760" alt="Six steps: a photo or text of the letter; /api/extract, where the model copies the facts and code keeps a fact only if its digits are in the letter; /api/screens, where the model answers in OpenUI Lang with the Easy Read library and the Renderer draws each screen as it streams; checkEasyRead, twelve rules in code; on violations, /api/repair sends back only the broken statements in edit mode and mergeStatements fixes the screens in place; when clean, the reader turns the screens and the actions run in the browser; a question or I do not understand this goes to /api/ask with the letter's words and comes back as new screens, checked the same way.">

The model writes the screens; code decides what is true. A fact is kept only if its digits appear in the letter's
text, every number on a screen must be one of those facts, and dates, relative hints ("2 days late") and amounts
are formatted by code. A question is answered from the letter's own words, which stay on the device with the letter;
when the letter does not say, the answer says so and shows who to ask.

### How OpenUI is used

1. **The component library is the Easy Read rulebook.** The model can only answer with eight components whose
   schemas carry the rules (a `Line` is one sentence, a `Screen` needs a `Picture`, a `Choice` has at most three
   options). The system prompt is generated from the library with `generateSystemPrompt`
   ([`shared/library-spec.ts`](shared/library-spec.ts), [`shared/prompts.ts`](shared/prompts.ts)).
2. **Streaming.** OpenUI's `Renderer` draws the screens while the answer arrives; the first screen is readable while
   the next ones are written, and Next turns on as soon as the next screen exists ([`pages/Letter.tsx`](web/src/pages/Letter.tsx)).
3. **Checked before the reader trusts it.** When the stream ends, the program is parsed with `createParser` from
   `@openuidev/lang-core` and walked by [`shared/easyread.ts`](shared/easyread.ts); each violation is an OpenUI-style
   error `{ code, statementId, message }`.
4. **Repair in edit mode.** Violations go back to the model with `editMode: true`; it answers only the statements to
   change, `mergeStatements` applies them while they stream, and the screen says what changed, for example
   "2 sentences were made shorter" ([`server/functions/api/repair.ts`](server/functions/api/repair.ts),
   [`web/src/lib/pipeline.ts`](web/src/lib/pipeline.ts)). On the parking fine below, the first answer wrote "PCN" in
   capitals and a date inside a sentence; edit mode rewrote those statements only.
5. **Actions belong to the app.** `defineAction` declares `@Pay`, `@Call`, `@Remind`, `@AskHelper` and `@Done`; the
   built-in `@ToAssistant` powers "I do not understand this", which asks for an even simpler screen.

## The Easy Read rules, in code

| Code                   | Rule                                                                                                             |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `line-too-long`        | A line, a choice question or a checklist item has at most 15 words                                               |
| `one-sentence`         | A line, a choice question or a checklist item is one sentence; a second idea gets its own line                   |
| `title-too-long`       | A screen title has at most 6 words                                                                               |
| `too-many-lines`       | A screen has at most 5 lines                                                                                     |
| `missing-picture`      | Every screen has a picture                                                                                       |
| `too-many-choices`     | A choice has at most 3 options                                                                                   |
| `too-many-buttons`     | A screen has at most 2 big buttons                                                                               |
| `abbreviation`         | No short forms or dotted initials ("Doctor", not "Dr.")                                                          |
| `all-caps`             | No words in capitals in reader-facing text (postcodes and references are data and pass)                          |
| `number-not-in-letter` | Every number on a screen is one of the letter's facts                                                            |
| `date-format`          | Dates are real calendar days in a date fact, never inside a sentence; the app writes them for the reader         |
| `relative-day`         | No "today", "tomorrow" or "yesterday": the reader may open the screens any day, and the app writes the time left |

A button the model puts among the lines counts as a button. Words are counted on whitespace, and scripts without
spaces as characters divided by two. Numbers are compared as digit sequences after removing spaces, dots and dashes,
so a number that is not in the letter never passes.

<p align="center">
  <img src="docs/fine.gif" width="270" alt="A parking fine is made simple. While the screens stream, the status reads Making the screens simpler: the first answer wrote PCN in capitals and a date inside a sentence, and edit mode rewrites only those statements. The status then reads The screens were made simpler, and the reader turns to Pay 30 euros by this day, Do you want to appeal?, How to appeal with the appeal address, and What to do.">
</p>

## What it will not do

- **It never takes or moves money.** The pay helper shows the amount and the bank details, each with a Copy button,
  and opens the payer's own bank link when the letter gave one.
- **It never shows a number the letter does not contain.** See `number-not-in-letter` above.
- **It never answers beyond the letter.** A question goes to the model with the letter's own words; when the letter
  does not answer it, the first screen says so and shows the sender's phone number.
- **It keeps letters on the device.** Letters and their words live in the browser's IndexedDB, and photos are resized
  to 1600 px in the browser and sent once. The server stores nothing and never logs letter content; it validates every request
  with zod, caps images at 8 MB and text at 20,000 characters, and allows 30 requests per address every 10 minutes
  ([`server/lib/guards.ts`](server/lib/guards.ts)).

## Evidence

| Measure                                                 | Result                                                                                                                                                                                                                                                                                                                             | Reproduce                                    |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Unit tests (vitest, random order in CI)                 | 129 pass: the checker's twelve rules in eight languages, fact matching, dates, the calendar file, the library and prompts, the merge pipeline, the demo transport, the components, and every recorded run replayed through the checker                                                                                             | `npm run check`                              |
| Browser tests (Playwright, Pixel 7 and 1280 px desktop) | 39 pass: each example letter from photo to the last screen, the pay helper, asking a question, "I do not understand this", a question the demo does not hold, the parking fine's repair, marking a letter done, opening a letter at its top, the first screen fitting a phone                                                      | `npm run e2e`                                |
| Accessibility (axe-core)                                | 0 violations at WCAG 2.2 AA on home, read, how, every screen of the four letters and the pay helper                                                                                                                                                                                                                                | part of `npm run e2e`                        |
| Recorded runs                                           | the four example letters through the real pipeline with `qwen3.8-flash`: extract, screens, check, repair, two questions, and a simpler version of every screen; first characters 0.8 to 1.0 s after the request; every recorded answer passes the twelve rules as written ([`recordings.test.ts`](web/src/lib/recordings.test.ts)) | `npm run record` (needs `MODEL_*` variables) |

The screens in demo mode are the model's own output on the four example letters (letterhead, address block, dense
paragraphs, small print), recorded with their timing. Demo mode answers the questions it holds; with a key on the
server, any other question goes to the model.

## Run it

```bash
npm install
npm run dev          # http://localhost:5173, demo mode, no key needed
```

Live mode runs the web app and the API together on Cloudflare Pages Functions. Copy `server/.dev.vars.example` to
`server/.dev.vars`, set a key, then:

```bash
npm run build
npm run pages:dev    # web and API on http://localhost:8788
```

| Variable            | Default                        | Meaning                                                            |
| ------------------- | ------------------------------ | ------------------------------------------------------------------ |
| `MODEL_BASE_URL`    | `https://api.thesys.dev/v1`    | OpenUI Gateway, or any OpenAI-compatible Chat Completions endpoint |
| `MODEL_NAME`        | `google/gemini-3.6-flash-free` | the model that writes the screens                                  |
| `MODEL_VISION_NAME` | same as `MODEL_NAME`           | the model that reads a photo                                       |
| `MODEL_API_KEY`     | none                           | required for live mode; without it the app runs in demo mode       |

Alibaba Model Studio also works and reads images: `MODEL_BASE_URL=https://dashscope-intl.aliyuncs.com/compatible-mode/v1`,
`MODEL_NAME=qwen3.8-flash`. Deploy with `npm run pages:deploy`. Node 22 or later.

Other commands: `npm run e2e` (browser tests), `npm run render-examples` (example letters to PNG),
`npm run record` (record the example runs).

## Layout

```
shared/       code the browser and the server share: library spec, Easy Read checker, facts, dates, prompts, 8 languages
web/src/      the app: pages, the OpenUI component library, pay and helper overlays, read aloud, storage
server/       Cloudflare Pages Functions: extract, screens, repair, ask, config
tests/e2e/    Playwright and axe on the example letters
web/public/   the example letters (HTML and PNG) and their recorded runs
```

## License and attribution

MIT, see [LICENSE](LICENSE). Pictographic symbols are the property of the Government of Aragón and have been
created by Sergio Palao for ARASAAC (https://arasaac.org), distributed under Creative Commons License BY-NC-SA.
