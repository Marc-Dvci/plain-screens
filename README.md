# Plain Screens

[![CI](https://github.com/Marc-Dvci/plain-screens/actions/workflows/ci.yml/badge.svg)](https://github.com/Marc-Dvci/plain-screens/actions/workflows/ci.yml)
![axe](https://img.shields.io/badge/axe_WCAG_2.2_AA_rules-0_violations-2ea44f)
![tests](https://img.shields.io/badge/tests-187_unit_and_server_%2B_55_browser-2ea44f)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

<p align="center">
  <a href="https://youtu.be/KCVkVst_jrE"><img src="docs/film.png" width="860" alt="The Plain Screens demo film: an energy bill becomes simple screens on a phone while the model writes them, a question becomes new screens, the pay helper opens, and a parking fine is repaired in OpenUI's edit mode. Play button: watch it on YouTube."></a>
</p>
<p align="center"><a href="https://youtu.be/KCVkVst_jrE">Watch the demo film</a> (1 min 29 s)</p>

<p align="center">
  <img src="docs/letter.gif" width="270" alt="On a phone, the energy bill is shown and Make it simple is pressed. Screens stream in while the model writes them: Your energy bill, with You must pay 84 euros, Pay by this day Friday 8 January, in 30 days, and Pay now; then Need help paying? with the customer care number to tap; then What to do, with Ask a helper and I am done.">
  <img src="docs/ask.gif" width="270" alt="Under the first screen, the reader taps the question What happens if I pay late? and new screens appear after the current one: If you pay late, in a red warning band, with You may have to pay extra money and They may send your bill to collections; then What to do, with Call them if you cannot pay on time and a Call customer care button.">
  <img src="docs/pay.gif" width="270" alt="Pay now opens the pay helper: 84 euros, Pay by Friday 8 January, in 30 days, the IBAN and the payment number with large Copy buttons, and Open the payment page.">
</p>

**Plain Screens turns a letter into simple screens, one idea per screen, with big pictures and buttons to pay, call
or ask a helper, for people who find reading hard.**

[Film](https://youtu.be/KCVkVst_jrE) · [Try it](https://plain-screens.pages.dev) · [Run it](#run-it) · [For judges](#for-judges) · [How it works](#how-it-works) · [The rules](#the-easy-read-rules-in-code) ·
[Evidence](#evidence)

|               |                                                                                                                                                                                   |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Track         | Application (Slow Burn)                                                                                                                                                           |
| Try it        | [plain-screens.pages.dev](https://plain-screens.pages.dev): the four example letters, on a phone or a computer                                                                    |
| Built with    | OpenUI (`@openuidev/react-lang` Renderer, `@openuidev/lang-core` parser, edit mode, `mergeStatements`), React 19, Cloudflare Pages Functions                                      |
| Who it is for | people with a learning disability, low literacy, dyslexia or aphasia, older people, people reading a second language                                                              |
| Headline      | every number the model writes on a screen is one the letter prints, checked by code; a statement that still shows a number the letter does not print after two repairs is removed |

> [!TIP]
> Try it at [plain-screens.pages.dev](https://plain-screens.pages.dev), or on your machine with no key:
> `npm install && npm run dev`, then open one of the four example letters. Demo mode replays
> recorded model answers with their original timing, through the same code path as live answers: the screens, two
> questions per letter, and "I do not understand this" on every screen of the first answer. A letter of your own runs in live
> mode, with a key on the server.

## For judges

| Criterion         | Where to look                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Usefulness**    | Letters about bills, appointments, school trips and fines come every week, and a missed date costs money. On average across OECD countries, 26% of adults read at or below Level 1, the lowest proficiency levels of the [Survey of Adult Skills 2023](https://www.oecd.org/en/publications/2024/12/do-adults-have-the-skills-they-need-to-thrive-in-a-changing-world_4396f1f1/full-report/literacy-numeracy-and-adaptive-problem-solving-among-adults-in-2023_10f6782f.html). The home page keeps the reader's letters with their next step ("Pay 84 euros by Friday 8 January", overdue in red), so the app is the place they come back to ([`pages/Home.tsx`](web/src/pages/Home.tsx))           |
| **Interface fit** | The answer is a stack of full screens in a pager, built from an Easy Read component library that states the rules, which code then checks: broken statements go back for repair in edit mode, and a number or date that still cannot be checked is removed ([`shared/library-spec.ts`](shared/library-spec.ts), [`shared/easyread.ts`](shared/easyread.ts)). A date is a signage band with "in 30 days" computed by code; a phone number is a tap-to-call link; Pay opens a helper with Copy buttons; a checklist keeps its ticks; a question, tapped from two suggested for the kind of letter or typed, comes back as new screens answered from the letter ([`web/src/library`](web/src/library)) |
| **UX polish**     | One visual identity, Wayfinding (station signage: white ground, night-blue ink, signal yellow, Atkinson Hyperlegible), read aloud of the title, every line, fact, checklist item and button, with the part being read highlighted, 8 languages including Arabic (right to left, pages turn leftwards), 56 px targets, keyboard and swipe; on a phone the first screen's picture, title, amount and date fit without scrolling; axe finds no violation with its WCAG 2.2 AA rules on every screen of the four letters and on both helpers ([`tests/e2e`](tests/e2e))                                                                                                                                 |

## Who it is for, and why screens

Easy Read is how organisations write for people who find reading hard: one idea per page, short sentences, a picture
beside every idea, numbers as digits, no jargon (Inclusion Europe, _Information for all_). Very few letters arrive
that way. Plain Screens rewrites any letter into Easy Read on the spot, and goes further than a page: each screen is
a sign the reader can act on, by paying, calling, saving the date or asking someone to help.

## How it works

<img src="docs/architecture.png" width="760" alt="Six steps: a photo or text of the letter; /api/extract, where the model copies the facts and code keeps a fact only if its digits are in the letter; /api/screens, where the model answers in OpenUI Lang with the Easy Read library and the Renderer draws each screen as it streams; checkEasyRead, twelve rules in code; on violations, /api/repair asks again in OpenUI edit mode, the model answers with only the statements to change, and mergeStatements fixes the screens in place; when clean, the reader turns the screens and the actions run in the browser; a question or I do not understand this goes to /api/ask with the letter's words and comes back as new screens, checked the same way.">

The model writes the screens; code checks every number in them. A fact is kept only if the letter prints its
numbers (whole numbers, never digits found inside another number; a date's day and month, and its year or, for a
date the letter prints without one, a year next to the ones it prints), every number on a screen must be
one of those facts, and dates, relative hints ("2 days late") and amounts are formatted by code. The letter's words
are kept on the device with the letter and sent with each question, so the answer comes from the letter; the prompt
asks the model to say when the letter does not answer, and to show who to ask.

### How OpenUI is used

1. **The component library is the Easy Read rulebook.** The model can only answer with eight components, and the
   library states the rules: a `Screen` does not parse without its `Picture`, and the component descriptions the
   prompt is built from say the rest (a `Line` is one sentence, a `Choice` has at most three options), which the
   checker below enforces. The system prompt is generated from the library with `generateSystemPrompt`
   ([`shared/library-spec.ts`](shared/library-spec.ts), [`shared/prompts.ts`](shared/prompts.ts)).
2. **Streaming.** OpenUI's `Renderer` draws the screens while the answer arrives; the first screen is readable while
   the next ones are written, and Next turns on as soon as the next screen exists ([`pages/Letter.tsx`](web/src/pages/Letter.tsx)).
3. **Checked before the reader trusts it.** When the stream ends, the program is parsed with `createParser` from
   `@openuidev/lang-core` and walked by [`shared/easyread.ts`](shared/easyread.ts); each violation is an OpenUI-style
   error `{ code, statementId, message }`.
4. **Repair in edit mode.** Violations go back to the model with `editMode: true`; it answers only the statements to
   change, `mergeStatements` swaps each one in as soon as it is complete, so no screen disappears while the repair
   streams, and the screen says what changed, for example
   "2 sentences were made shorter" ([`server/functions/api/repair.ts`](server/functions/api/repair.ts),
   [`web/src/lib/pipeline.ts`](web/src/lib/pipeline.ts)). On the parking fine below, the first answer wrote "PCN" in
   capitals and a date inside a sentence; edit mode rewrote those statements only.
5. **Actions belong to the app.** `defineAction` declares `@Pay`, `@Call`, `@Remind`, `@AskHelper` and `@Done`; the
   built-in `@ToAssistant` sends a `Choice` option to the model as the reader's answer. "I do not understand this"
   asks for an even simpler version of the screen the reader is on.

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
| `abbreviation`         | No dotted short forms or initials ("Doctor", not "Dr.")                                                          |
| `all-caps`             | No words in capitals in reader-facing text (postcodes and references are data and pass)                          |
| `number-not-in-letter` | Every number on a screen is one of the letter's facts                                                            |
| `date-format`          | Dates are real calendar days in a date fact, never inside a sentence; the app writes them for the reader         |
| `relative-day`         | No "today", "tomorrow" or "yesterday": the reader may open the screens any day, and the app writes the time left |

The rules apply to what the model writes: the dates and the day counts ("in 30 days", "tomorrow") the reader sees are
written by the app's own code, and a whole amount is shown without its ".00". Words are counted on whitespace. Numbers
are compared as digit sequences after removing spaces, dots and dashes, so a number that is not in the letter never
passes.

<p align="center">
  <img src="docs/fine.gif" width="270" alt="A parking fine is made simple. The screens stream in, then the status reads Making the screens simpler: the first answer wrote PCN in capitals and a date inside a sentence, and edit mode rewrites only those statements, so the label PCN number to quote becomes Parking fine number in place. The status then reads The screens were made simpler, and the reader turns to Pay the fine: Pay the discounted amount by this date, 30 euros, by Thursday 24 December.">
</p>

## Safety and privacy

- **It never takes or moves money.** The pay helper shows the amount and the bank details, each with a Copy button.
  It offers a payment link only when the letter prints that link's site, so every address the reader can open comes
  from the letter ([`linkInLetter`](shared/facts.ts)).
- **Every number on the finished screens is one the letter prints.** The checker holds each number the model writes
  to the letter's facts (`number-not-in-letter` above); day counts like "in 30 days" are worked out by code. When the check
  ends, a statement that still shows such a number after two repairs, or a date fact that is not a real day, is
  removed, and the reader is told ([`pages/Letter.tsx`](web/src/pages/Letter.tsx), `dropStatements` and
  `unreadableDateFacts` in [`lib/pipeline.ts`](web/src/lib/pipeline.ts)). While the screens are written and checked,
  the status line says so.
- **The reader can check the screens against the letter.** "Show the letter" opens the letter's own words, as they
  were read, beside its screens.
- **It answers from the letter.** A question goes to the model with the letter's own words, and the prompt asks it to
  say when the letter does not answer and to show who to ask. Asked live whether the water could be used during a
  planned cut, it answered: "The letter does not say if you can wash."
- **It keeps letters on the device.** Letters and their words live in the browser's IndexedDB. A photo is resized to
  1600 px in the browser and sent once to be read; the words go with each question to the model the server is set
  to use. The server keeps no letter and has no logging (the rate limit holds each address's request times in memory
  for 10 minutes); it validates every JSON request with zod, caps a photo at 8 MB and
  text at 20,000 characters, and allows 30 requests per address every 10 minutes on each server instance
  ([`server/lib/guards.ts`](server/lib/guards.ts)).

## Evidence

| Measure                                                 | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Reproduce                                                       |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Unit tests (vitest, random order in CI)                 | 170 pass: the checker's twelve rules (with the words and dates of the eight languages), number and date matching, the calendar file, links checked against the letter, the earliest deadline, a fallback amount only when the letter has one, unreadable date facts, the library and prompts, the merge pipeline (a repair streamed in small chunks never takes a screen away), the demo transport, the components, and every recorded run replayed through the checker          | `npm run check`                                                 |
| Server tests (vitest)                                   | 17 pass through the handlers' entry points: refusals without a key, bad bodies, size caps, the rate limit, what reaches the model, facts and deadlines filtered against the letter                                                                                                                                                                                                                                                                                               | `npm run check`                                                 |
| Browser tests (Playwright, Pixel 7 and 1280 px desktop) | 55 pass: each example letter from photo to the last screen, the pay helper, asking a question, "I do not understand this", a question the demo does not hold, the parking fine's repair, read aloud of a checklist and of an amount as shown, marking a letter done, removing one after a confirmation in the page, showing the letter's own words, a letter that cannot be opened, opening a letter at its top, the first screen fitting a phone                                | `npm run e2e`                                                   |
| Accessibility (axe-core)                                | 0 violations with axe's WCAG 2.2 AA rules (tags `wcag2a`, `wcag2aa`, `wcag22aa`) on home (empty, and with a letter and its remove confirmation open), read, how, every screen of the four letters, the pay helper, the helper screen and the letter's words                                                                                                                                                                                                                      | part of `npm run e2e`                                           |
| Recorded runs                                           | the four example letters through the real pipeline with Alibaba Model Studio's `qwen3.8-flash`: extract, screens, check, repair, two questions, and a simpler version of every screen; first characters 0.8 to 1.0 s after the request; the recorded repairs leave no violation, and every recorded answer to a question passes the twelve rules as written, and every link a recording offers is printed in its letter ([`recordings.test.ts`](web/src/lib/recordings.test.ts)) | `npm run record`, with the `MODEL_*` variables set in the shell |
| Live run                                                | a letter the app had never seen (a planned water cut), pasted as text on a phone, through OpenUI's Renderer and the Pages Functions: four screens with the date, the hours and the phone number, one edit-mode repair, and a typed question answered from the letter                                                                                                                                                                                                             | `npm run pages:dev` with a key                                  |

The screens in demo mode are the model's own output on the four example letters (letterhead, address block, dense
paragraphs, small print), recorded with their timing. Demo mode answers the questions it holds; with a key on the
server, any other question goes to the model.

## Run it

```bash
npm install
npm run dev          # http://localhost:5173, demo mode, no key needed
```

Live mode runs the web app and the API together on Cloudflare Pages Functions (Wrangler; no login is needed to run
it locally). Copy `server/.dev.vars.example` to `server/.dev.vars`, set a key, then:

```bash
npm run pages:dev    # builds, then serves the web app and the API on http://localhost:8788
```

| Variable            | Default                        | Meaning                                                            |
| ------------------- | ------------------------------ | ------------------------------------------------------------------ |
| `MODEL_BASE_URL`    | `https://api.thesys.dev/v1`    | OpenUI Gateway, or any OpenAI-compatible Chat Completions endpoint |
| `MODEL_NAME`        | `google/gemini-3.6-flash-free` | the model that writes the screens                                  |
| `MODEL_VISION_NAME` | same as `MODEL_NAME`           | the model that reads a photo                                       |
| `MODEL_API_KEY`     | none                           | required for live mode; without it the app runs in demo mode       |

Alibaba Model Studio also works and reads images: `MODEL_BASE_URL=https://dashscope-intl.aliyuncs.com/compatible-mode/v1`,
`MODEL_NAME=qwen3.8-flash`. Deploy with `npm run pages:deploy` (Wrangler asks for a Cloudflare login), and set the
same variables as secrets of the Pages project. Node 22 or later.

Other commands: `npm run e2e` (browser tests), `npm run render-examples` (example letters to PNG),
`npm run record` (record the example runs).

## Layout

```
shared/       code the browser and the server share: library spec, Easy Read checker, facts, dates, prompts, 8 languages
web/src/      the app: pages, the OpenUI component library, pay and helper overlays, read aloud, storage
server/       Cloudflare Pages Functions: extract, screens, repair, ask, config, and their tests
tests/e2e/    Playwright and axe on the example letters
web/public/   the example letters (HTML and PNG) and their recorded runs
```

## License and attribution

MIT, see [LICENSE](LICENSE). Pictographic symbols are the property of the Government of Aragón and have been
created by Sergio Palao for ARASAAC (https://arasaac.org), distributed under Creative Commons License BY-NC-SA.
