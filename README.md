# Plain Screens

[![CI](https://github.com/Marc-Dvci/plain-screens/actions/workflows/ci.yml/badge.svg)](https://github.com/Marc-Dvci/plain-screens/actions/workflows/ci.yml)
![axe](https://img.shields.io/badge/axe_WCAG_2.2_AA_rules-0_violations-2ea44f)
![tests](https://img.shields.io/badge/tests-219_unit_and_server_%2B_75_browser-2ea44f)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**What happens if I pay this fine?** The notice says paying closes the case. Plain Screens puts that sentence
before the payment button. Choose **Appeal** and the same letter becomes a checklist. Come back tomorrow and
the first thing you see is the step you still need to take.

<p align="center">
  <img src="docs/choice.png" width="250" alt="The parking fine says paying closes the case. Choose Pay, Appeal or Help me choose.">
  <img src="docs/appeal.png" width="250" alt="The appeal checklist has the first step ticked. Show source is beside the parking fine number.">
  <img src="docs/resume.png" width="250" alt="My letters shows Continue your appeal, the reference and the next step, Add the parking fine number.">
</p>

[Watch the 11-second loop](docs/appeal.gif) to see the source highlight, saved step and return to the same letter.

[**Try the parking notice**](https://plain-screens.pages.dev/read?example=brookside&demo=1) on a phone or computer.
Select **Make it simple**, then **Appeal**.
Use **Show source** beside the number. Tick the first step and return to **My letters**. Reopen it and try
**Change my choice**. The four English examples work without a key.

[Hosted demo](https://plain-screens.pages.dev) · [Run it](#run-it) · [For judges](#for-judges) ·
[How it works](#how-it-works) · [Evidence](#evidence) · [Version 1.0 film](https://youtu.be/KCVkVst_jrE)

## For judges

Plain Screens is an Application track entry for readers who struggle with dense letters. Each page has a picture,
a short idea and a next step. A reader can hear the words, find them in the letter or ask someone for help.

| Criterion     | Try this                                                                                                                                                                                            |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Usefulness    | Pick **Appeal**, tick one item, close the tab, then return in the same browser. [Home](web/src/pages/Home.tsx) shows the next unchecked item and reference. Opening the letter restores the choice. |
| Interface fit | Compare the three paths through the same notice. An OpenUI `Choice` and an [edit to the screen tree](web/src/lib/decision.ts) change the steps and the actions available to the reader.             |
| UX polish     | Read a highlighted source line aloud. Try the phone layout, enlarged text, keyboard navigation or swiping. Paste a short notice in Arabic to turn the pages from right to left.                     |

### Three ways to read

- **Four English examples** replay recorded model responses at their original timing. The parking example
  adds a local choice and edits after the recorded repair. The other letters include recorded questions and simpler explanations.
  Example calls and payments stay in preview.
- **A new notice without a key** can be up to 3,000 characters. Paste the words and read them in short pieces.
  Find a phrase or listen to the text. [This route](web/src/lib/local.ts) keeps the original language and creates no
  payment, call or reminder actions.
- **Live mode** uses a server key for new photographs, model rewrites and questions. Check the photo transcript
  and correct any mistakes before continuing. Choose from eight interface languages. Action checks support a
  narrower set of formats, especially for payments.

## How it works

1. **Extract.** The server checks facts against the pasted text or photo transcript. [Source spans](shared/facts.ts)
   track complete amounts with currency and cents, calendar dates with a year, phone numbers and identifiers.
   A transcript can contain mistakes. The original photograph remains the reference for review.
2. **Stream.** The model gets a prompt built from [eight Easy Read components](shared/library-spec.ts) with
   `generateSystemPrompt`. OpenUI's `Renderer` draws each screen as the answer arrives. The reader can move
   through the draft while actions and speech wait for the checked version.
3. **Repair.** `createParser` from `@openuidev/lang-core` parses the answer.
   [checkEasyRead](shared/easyread.ts) reports a code, statement ID and message. Up to two rounds in
   [edit mode](server/functions/api/repair.ts) return just the changed statements.
   [mergeStatements](web/src/lib/pipeline.ts) replaces each completed edit in place. The status shows what changed.
4. **Choose.** For the Brookside example, the app keeps the original OpenUI program and applies a local edit for
   **Pay**, **Appeal** or **Help me choose**. The decision, checklist and home screen use the same saved letter.
   Other letters can send a question to the model through `@ToAssistant`.
5. **Act.** [The parser](shared/actions.ts) finds actions reachable from the current screen tree.
   [The app](shared/tasks.ts) checks their parameters against what the reader can see and what the letter says.
   A clinic appointment exports a calendar event at the printed local time with the room. A date-only deadline
   exports an all-day event. Times have no time zone conversion.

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

The app formats dates and relative day counts, and drops the decimal zeros from whole amounts.
Word counts use whitespace. The number check flags unsupported tokens and some mismatched action values.
After repairs, the app removes statements with unresolved number errors or unreadable date facts.
These checks can miss a change in meaning. Compare the wording with the original before acting.

## Safety and privacy

- **Payments.** The app never moves money. The helper requires a matching amount, currency, deadline,
  reference and destination. The offer must follow a supported English pattern with a date that has not passed.
  The parking example requires a choice to pay. Once the discount expires the app asks the reader to check the notice.
  The app cannot authenticate the sender or the destination.
- **Sources.** Show source highlights the matching words, including the payment condition where available.
  For a photo the source shown is the transcript. A printed number by itself cannot establish what it means.
- **Data.** The browser stores saved letters in IndexedDB. Remove a letter from My letters to delete that copy.
  The local reader never sends pasted words to a model. Pictogram searches send keywords to ARASAAC.
  Speech uses the device's configured browser voices, which can use online services.
- **Live processing.** After consent, the server sends the letter or resized photograph to the configured model
  provider. Follow-up questions include the text. Only use letters you can share with that provider.
  [Request limits](server/lib/guards.ts) include 8 MB per image, 20,000 characters of text and
  30 requests per address per server instance every 10 minutes. The shared counter stores only usage.

## Evidence

| Check                    | Result                                                                                                                                                                 | Reproduce                 |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Unit and component tests | 200 pass, including the recorded answers, repairs, conflicting amounts and dates, changed destinations, cut-off references and calendar details                        | `npm run check`           |
| Server tests             | 19 pass, including request limits, original text, model request budgets and failures                                                                                   | `npm run check`           |
| Browser tests            | 75 pass on mobile and desktop, including [choice, saved progress, expiry, interrupted repair, photo correction, French and Arabic notices](tests/e2e/decision.spec.ts) | `npm run e2e`             |
| Accessibility            | No violations reported by the configured axe rules on [the tested screens](tests/e2e/a11y.spec.ts) and decision states. Reader testing is still needed.                | Included in `npm run e2e` |

The browser suite uses controlled dates, accelerated recordings, substitute pictograms and simulated API responses for
faults. The screenshots above are from the built application with the public pictograms. The tests measure the app's
response to known inputs. Accuracy on new letters and reader task completion remain unmeasured.

<details>
<summary>Version 1.0 film and screen recordings</summary>

[Watch the original demo film](https://youtu.be/KCVkVst_jrE) (1 min 29 s).
These earlier examples show streaming, follow-up questions and repairs. Version 1.1 adds the decision, source
and resume screens above, and keeps example payments and calls in preview.

<p align="center">
  <img src="docs/letter.gif" width="245" alt="An energy bill streams into short illustrated pages.">
  <img src="docs/ask.gif" width="245" alt="A question about paying late adds a page about the consequences.">
  <img src="docs/fine.gif" width="245" alt="An edit replaces PCN with Parking fine number.">
</p>
</details>

## Run it

Use Node 22 or later to run from source. The [release](https://github.com/Marc-Dvci/plain-screens/releases/tag/v1.1.0) also includes a static build and a local preview script.

```bash
npm ci
npm run dev          # http://localhost:5173, demo mode, no key needed
```

For local live mode, copy `server/.dev.vars.example` to `server/.dev.vars`, set a private model key and run
`npm run pages:dev`. Open http://localhost:8788. Leave secrets out of the web bundle and version control.
A loopback host can run with only a key when both budget settings are absent.

| Variable            | Default                        | Meaning                                                            |
| ------------------- | ------------------------------ | ------------------------------------------------------------------ |
| `MODEL_BASE_URL`    | `https://api.thesys.dev/v1`    | OpenUI Gateway, or any OpenAI-compatible Chat Completions endpoint |
| `MODEL_NAME`        | `google/gemini-3.6-flash-free` | the model that writes the screens                                  |
| `MODEL_VISION_NAME` | same as `MODEL_NAME`           | the model that reads a photo                                       |
| `MODEL_API_KEY`     | none                           | required for live mode; without it the app runs in demo mode       |

### Public live mode

Keep the public project in demo mode by leaving the key unset. To enable live calls on Pages, set the provider
key as a server secret, bind a D1 database named `MODEL_BUDGET`, initialize it with [budget.sql](server/budget.sql)
and set `MODEL_CALL_LIMIT` to a positive integer. Deploy with `npm run pages:deploy` from an authenticated account.

[Each provider call](server/lib/env.ts) reserves one place in the shared lifetime limit. Retries and failed calls
use a place too. The app declines the call if the reservation fails. Responses are limited to 4,096 tokens per call.
Set a separate spending limit at the provider since the price varies with the model and input. Use `?demo=1`
to try recorded examples independently of live availability.

Other commands include `npm run render-examples` for example letter images and `npm run record` for new recordings.
Recording calls the provider and can incur costs.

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
