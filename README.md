# Plain Screens

[![CI](https://github.com/Marc-Dvci/plain-screens/actions/workflows/ci.yml/badge.svg)](https://github.com/Marc-Dvci/plain-screens/actions/workflows/ci.yml)
![axe](https://img.shields.io/badge/axe_WCAG_2.2_AA-0_violations-2ea44f)
![tests](https://img.shields.io/badge/tests-375_unit_and_server_%2B_103_browser-2ea44f)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**Plain Screens turns a letter into simple screens, for people who find letters hard to read.** Each screen has one
idea, a big picture and the buttons that idea needs. The model writes the screens in OpenUI Lang, and code checks them
against the letter before any number or button works.

<p align="center">
  <img src="docs/choice.png" width="250" alt="The first screen of a parking fine. It says that paying ends the right to appeal, and asks: pay the fine, appeal the fine, or help me choose.">
  <img src="docs/appeal.png" width="250" alt="The appeal path, where to send it: the fine number, the address, and the last day the app counted, Thursday 7 January, in 23 days, each with Show source, then Add to my calendar.">
  <img src="docs/resume.png" width="250" alt="My letters, the next day: Appeal the fine. Next: the step that is still open.">
</p>

Some letters give you two paths, and taking one ends the other. This notice says that paying closes the case, so the
first screen asks the reader to choose, before any payment button exists. Pick **Appeal the fine** and the model writes
that path: the steps, the address, the last day. The notice only says "within 28 days of the date of issue". The app
counts to Thursday 7 January, offers to add it to the calendar, and **Show source** highlights the sentence it comes from.
Come back tomorrow and the home page shows the next open step.
[See it in 22 seconds](docs/appeal.gif).

[**Try the parking fine**](https://plain-screens.pages.dev/read?example=brookside&demo=1) on a phone or a computer, with
no key and no account. Press **Make it simple**, choose a path, tick a step, then open **My letters**.

[**Read a letter of your own**](https://plain-screens.pages.dev/key) with your model key: OpenUI Gateway, OpenAI, Gemini,
OpenRouter, Alibaba Model Studio, or any OpenAI-compatible service. One short call checks the key, then a photo or pasted
text becomes screens. Your browser keeps the key, the server passes it on without storing it, and **Forget my key** removes
it.

[Hosted demo](https://plain-screens.pages.dev) · [Run it](#run-it) · [For judges](#for-judges) ·
[How it works](#how-it-works) · [Evidence](#evidence) · [Film](https://youtu.be/NEMXTlTKbIg) (1 min 5 s)

## For judges

| Criterion     | Try this                                                                                                                                                                                                                                                                                      |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Usefulness    | Choose **Appeal the fine**, tick one step, close the tab and come back: [the home page](web/src/pages/Home.tsx) shows the next open step. **Ask a helper** writes a note with the choice, the fine number and the steps left, ready to change and send.                                       |
| Interface fit | The answer to a fine is a [`Decision`](shared/library-spec.ts), the answer to a bill is an amount, a date and **Pay now**, the answer to an appointment is a day, a room and a calendar button. Each path is [written by the model](server/functions/api/choose.ts) when the reader picks it. |
| UX polish     | Watch a letter stream: words appear at once and [numbers wait behind a bar](web/src/library/Checked.tsx) until the check passes. Read a screen aloud, open **Show source** beside a fact, swipe, use the keyboard, or enlarge the text in your browser.                                       |

| An energy bill streams in                                                                                                                                                                                   | A question becomes a new screen                                                                                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| <img src="docs/letter.gif" width="300" alt="The energy bill streams in. Words show first, numbers wait behind grey bars, then the amount, the date and Pay now appear. The reader turns two more screens."> | <img src="docs/ask.gif" width="300" alt="The reader taps What happens if I pay late? and a new screen with the answer from the letter opens."> |

The four example letters, in English, replay recorded model answers at their original timing, repairs included, through the same code
as a live answer. They were recorded with qwen3.8-flash: the parking fine on 15 December 2026, the other three on
10 December. With a model key, the app reads a photo or pasted text of any letter, in eight languages, and the examples
take any question. Without one, a pasted notice opens in [a local reader](web/src/lib/local.ts) that shows it in short
pieces on the device.

## How it works

<img src="docs/architecture.png" width="640" alt="A letter goes to extract, where code keeps only what the letter prints. Screens are written in OpenUI Lang and rendered while they stream. The checker sends violations to repair in edit mode. Clean screens go to the reader, whose questions and choices of a path bring new screens through the same check.">

1. The model copies the facts. [Code](shared/facts.ts) keeps a fact only when the letter prints it:
   amounts with their currency and cents, dates, phone numbers, references, and addresses over one line or several.
   When the letter gives a period instead of a date, [code counts the last day](shared/periods.ts), in English, French,
   German, Spanish and Portuguese. It counts only from the letter's own date, and the way the letter itself counts. The
   model also copies the sentence that says one path closes another, word for word. A photo becomes text first, and the
   reader checks that text before the screens are written.
2. The system prompt is generated from [ten Easy Read components](shared/library-spec.ts) with
   `generateSystemPrompt`. OpenUI's `Renderer` draws each screen as the answer arrives.
3. [`checkEasyRead`](shared/easyread.ts) parses the answer with `createParser` and reports each
   broken rule with its statement. Up to two rounds in [edit mode](server/functions/api/repair.ts) return only the
   statements to change, and `mergeStatements` swaps each one in as it completes.
4. When the letter has paths that exclude each other, the first screen is a `Decision`. The
   reader's pick goes to [`/api/choose`](server/functions/api/choose.ts), which writes the screens of that path as an
   edit of the program. [`pathProgram`](shared/decision.ts) keeps only the new screens, and each path keeps its own ticks.
5. [One function](shared/tasks.ts) decides whether the letter backs a button. The checker uses it
   to send a wrong button back to the model, and the screen uses it again at the moment of the tap.

### What a button needs

| Button             | The letter must print                                                                                                                                                                                                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Pay                | The amount and its own deadline ([read from the letter's sentences](shared/offers.ts), so a discount never gets the full price's date), and one of: the payment reference, the bank account, the web address. An IBAN must pass its check digits. A reduced amount ends with its deadline. |
| Call               | The number, written or named as a phone number                                                                                                                                                                                                                                             |
| Add to my calendar | The date, or a period counted from the letter's own date. The time and the room go with it when the letter ties them to that date                                                                                                                                                          |

A letter that makes the reader choose has a payment button on the path that pays, and nowhere else. Example letters show
their payment and phone steps as a preview.

## The Easy Read rules, in code

| Code                   | Rule                                                                                                                   |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `line-too-long`        | A line, a question or a checklist item has at most 15 words                                                            |
| `one-sentence`         | A line, a question or a checklist item is one sentence; a second idea gets its own line                                |
| `title-too-long`       | A screen title has at most 6 words                                                                                     |
| `too-many-lines`       | A screen has at most 5 lines                                                                                           |
| `missing-picture`      | Every screen has a picture                                                                                             |
| `too-many-choices`     | A choice has at most 3 options                                                                                         |
| `too-many-buttons`     | A screen has at most 2 big buttons                                                                                     |
| `abbreviation`         | No dotted short forms or initials ("Doctor", not "Dr.")                                                                |
| `all-caps`             | No words in capitals in reader-facing text (postcodes and references are data and pass)                                |
| `number-not-in-letter` | Every number on a screen is one of the letter's facts                                                                  |
| `date-format`          | Dates are real calendar days in a date fact, never inside a sentence; a period is shown as its last day                |
| `relative-day`         | No "today", "tomorrow" or "yesterday": the reader may open the screens any day, and the app writes the time left       |
| `wrong-language`       | Every screen is in the language the reader picked                                                                      |
| `decide-first`         | When one path of the letter closes another, the reader chooses before any path is shown, and an appeal says until when |
| `button-not-backed`    | A button does one thing, and what it pays, calls or saves is printed in the letter                                     |

The app formats dates, counts the days to a date ahead, and says "late" only for a deadline of the letter. Statements
that still hold an unknown number after the repairs are removed, and the reader is told.

## Safety and privacy

The app never moves money: **Pay now** opens a helper with the amount, the reference and the account to copy, and the
words of the letter beside them. Saved letters live in the browser's own storage, and **Remove** deletes them. The local
reader works on the device. In live mode, after the reader agrees, the letter goes to the model provider through a server
that stores only a count of calls. [Request limits](server/lib/guards.ts) cover image size, text length and requests per
network address, which the server keeps in memory for ten minutes.

A visitor's own key is kept in the browser tab, or on the device when they tick that box. Each request carries it to the
server, which [uses it for that request](server/lib/env.ts) and keeps nothing.

## Evidence

| Check                    | Result                                                                                                                                                                                                                                                                      | Reproduce                 |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Unit and component tests | 333 pass: every recorded answer, path and repair, the last day of a period in five languages, payment deadlines in six languages, addresses over several lines, phone numbers, IBAN check digits, the language of a screen                                                  | `npm run check`           |
| Server tests             | 42 pass: request limits, original text, model requests, a visitor's own key, budgets, and the reason given for each failure                                                                                                                                                 | `npm run check`           |
| Browser tests            | 103 pass on a phone and a desktop: [the choice, each path, saved steps, an ended discount, an interrupted repair](tests/e2e/decision.spec.ts), [streaming, questions, read aloud](tests/e2e/letters.spec.ts), [a letter read with the visitor's key](tests/e2e/key.spec.ts) | `npm run e2e`             |
| Accessibility            | axe reports no WCAG 2.2 AA violations on [the tested screens](tests/e2e/a11y.spec.ts), the decision, the overlays and the key page                                                                                                                                          | Included in `npm run e2e` |

Run a letter of your own through the whole pipeline from the command line, with every screen, path and repair printed:

```bash
MODEL_API_KEY=... npx tsx scripts/try-letter.mjs scripts/example-letter.txt scripts/example-letter.txt=fr
```

It takes text files and PNG photos. `=fr` after a name asks for the screens in French. The browser tests need Chromium
once: `npx playwright install chromium`.

## Run it

Use Node 22 or later to run from source. The [release](https://github.com/Marc-Dvci/plain-screens/releases/tag/v1.3.0) also includes a static build and a local preview script.

```bash
npm ci
npm run dev          # http://localhost:5173, demo mode, no key needed
```

For local live mode, copy `server/.dev.vars.example` to `server/.dev.vars`, set a private model key and run
`npm run pages:dev`. Open http://localhost:8788. Leave secrets out of the web bundle and version control.
A loopback host can run with only a key when both budget settings are absent.

| Variable            | Default                        | Meaning                                                                     |
| ------------------- | ------------------------------ | --------------------------------------------------------------------------- |
| `MODEL_BASE_URL`    | `https://api.thesys.dev/v1`    | OpenUI Gateway, or any OpenAI-compatible Chat Completions endpoint          |
| `MODEL_NAME`        | `google/gemini-3.6-flash-free` | the model that writes the screens                                           |
| `MODEL_VISION_NAME` | same as `MODEL_NAME`           | the model that reads the letter, as a photo or pasted text                  |
| `MODEL_API_KEY`     | none                           | the site's own key; without it, examples replay and visitors can add theirs |

### Public live mode

With no key on the site, every visitor can still read their own letters with theirs, on the **Model key** page. The server
accepts any public `https` address that speaks Chat Completions and keeps the limit on requests per network address.

To offer live calls on the site's own key, set the provider key as a server secret, bind a D1 database named `MODEL_BUDGET`, initialize it with [budget.sql](server/budget.sql)
and set `MODEL_CALL_LIMIT` to a positive integer. Deploy with `npm run pages:deploy` from an authenticated account.

[Each provider call](server/lib/env.ts) reserves one place in the shared lifetime limit. Retries and failed calls
use a place too. The app declines the call if the reservation fails. Responses are limited to 4,096 tokens per call.
Set a separate spending limit at the provider since the price varies with the model and input. Use `?demo=1`
to try recorded examples independently of live availability.

Other commands include `npm run render-examples` for example letter images and `npm run record` for new recordings.
Recording calls the provider and can incur costs.

## Layout

```
shared/       code the browser and the server share: library spec, checker, facts, offers, decision, prompts, 8 languages
web/src/      the app: pages, the OpenUI component library, pay and helper overlays, read aloud, storage
server/       Cloudflare Pages Functions: extract, screens, repair, choose, ask, key, config, and their tests
tests/e2e/    Playwright and axe on the example letters
web/public/   the example letters (HTML and PNG) and their recorded runs
```

## License and attribution

MIT, see [LICENSE](LICENSE). Pictographic symbols are the property of the Government of Aragón and have been
created by Sergio Palao for ARASAAC (https://arasaac.org), distributed under Creative Commons License BY-NC-SA.
