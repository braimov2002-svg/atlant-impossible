# ApplyFuture: finding a university (design)

The product brief is the user's document "Universitet topish moduli" and, above it, the ApplyFuture brief. This page says how
both are built in `apps/applyfuture`. Where the two differ from this page, the user's documents win.

## What it does

Somebody answers a few questions. The app compares the answers with what each programme officially asks for and puts every
programme into one of three groups. It is for everybody, not only for those with an IELTS: no certificate, 4.5 or 5.0, a level one
only says oneself, only ready for an interview, Korean instead of English.

| | Shown as | Rule |
|---|---|---|
| A | You can apply now | every mandatory requirement is confirmed on the official page, not outdated, and met |
| B | Possible with a condition | the same, but the way in is an interview, the institution's own test, a language course or a foundation year |
| C | A step away | something is missing, not told, or not determined; it says what, and how to get it |
| – | Not possible for now | a requirement can no longer be met (finished average below the minimum); never hidden, always with the reason |

No percentages, no "chance". Nothing that is unsure may stand in A or B. Gender, nationality and faith decide nothing;
citizenship only selects which official requirements apply. A level somebody gives themselves is never used as a score.
The visa is shown apart from admission: the country asks for it, not the institution.

## Where the truth is

- Rows of facts in D1 (`migrations/0001_init.sql`): countries, institutions, sources, accreditations, programs, intakes,
  admission_requirements, language_routes, tuition_fees, scholarships, required_documents, country_visa_rules,
  verification_log, reports. Each fact has a source page, the day it was compared, who compared it, and a state:
  `draft` → `confirmed` | `unknown` (the page does not say) → `outdated` (six months old, or its intake is over).
- `src/shared/facts.ts` describes and cleans the rows, `src/shared/publish.ts` puts them together into one document per
  institution (`src/shared/catalog.ts`), `src/server/catalog.ts` stores it. Students read only those documents. A draft never gets
  in: the document then says "not determined".
- `src/shared/judge.ts` compares one programme with one person; `src/shared/find.ts` does it for all, filters, says which filter
  keeps how many away (`relax`), which certificate would open how many (`unlocks`) and which answers are missing (`openQuestions`).
- `src/client/say.ts` turns all of that into sentences (words in `src/client/i18n/judge.ts`). No screen writes its own.

## Who writes the catalog

1. A draft comes from a file (prepared with AI from the official pages, or typed by staff). It is never visible to students.
2. A moderator opens the official page from the desk, compares, and confirms, corrects or marks "the page does not say".
   Without opening the page (within 24 hours) nothing can be confirmed. AI cannot confirm.
3. An administrator publishes an institution once its accreditation and at least one programme are confirmed.
4. Six months later, or when its intake is over, a fact becomes outdated by itself and waits in the queue.
5. "Something is wrong here" on every card makes a report for the same desk.

## API

Public: `GET /catalog` (countries, names of institutions, exchange rates, rules), `GET /catalog/:country` (its institutions
in short, without notes: what lists, filters and verdicts need; table `briefs`), `GET /catalog/:country/:slug` (one of them with everything
there is to say), `POST /catalog/reports`. Students: `GET /catalog/notify`, `PUT|DELETE /catalog/notify/:country`. Answers: `GET|PATCH /profile`.
Desk (staff; countries, publishing and deleting only for administrators): everything under `/data`, see `src/server/routes/data.ts`;
types in `src/shared/types.ts` (`Data*`, `FactRef`, `FactsDone`, `NewReport`).

## Screens

Sizes: 360–599 phone, 600–1023 tablet, 1024+ computer (menu at the side). Every screen has a loading, an empty, an error and an
offline state. English is the main language, Uzbek (Latin) and Russian beside it.

### `/study/answers` – the questionnaire (under five minutes)
Five steps: you and your studies; what you want; languages; money; papers and experience. Every question can be answered with
"no" or "I don't know" (`extra.unsure`). Answers are kept at once (`usePerson().tell`), for guests on the device. While answering,
the three numbers A/B/C are always in sight and move. `?q=<question>` opens it at one question, for the links on other pages.
Questions only some institutions ask about (parents' citizenship, savings, date of birth, sections of a certificate) are asked
only where they change something (`openQuestions`).

### `/study` – the results
Three letters with their numbers on top, the list of the chosen group below. Filters: country, city, public/private, level, field,
language of teaching, language way, IELTS score, without IELTS, by interview, price, grant, open now / closing soon, start,
application fee, ranking; on a computer they stand at the side, on a phone in a sheet; the active ones can be taken off one by one.
Nobody leaves with nothing: when A and B are empty it says so, shows the nearest programme of C with its step, which filter would
bring how many, and what one certificate would open. Each row says why it fits, or what is missing, and the next step.
Coverage by country: "N of the M institutions on the official list". Countries not open yet: "coming soon" with a button to be told.

### `/u/:slug/:code` – the programme card
Verdict with its steps and the button to apply; requirements one by one, each with its official page and the day it was checked; ways
to show the language; price in the original currency and in dollars; application fee; grants; intakes; papers; how one applies (partner
API, cabinet here, or the institution's own portal); the visa apart from it all; accreditation, ranking; sources; last check;
"Something is wrong here".

### `/u/:slug` – the institution
What it is, its recognition, its programmes by group, its sources.

### `/staff/data…` – the catalog's desk
Overview by country with coverage and queues; a country with its official list, visa rules and institutions; an institution with its
facts grouped by source page (open the page, then confirm, correct, or "the page does not say"), programmes, publishing and what still
blocks it; the queue of drafts and of what grows old; reports; the log; import of a draft file.

## Look

Tokens, sizes and pieces are in `src/client/styles.css` and `src/client/ui/`. One blue, calm surfaces, Inter. The three letters A, B, C are
the one bold thing of this module: like the letters of bus lines they look the same everywhere (`GroupLetter`, `Verdict`).
A state is never told by colour alone. Buttons are at least 48 px high. Light and dark.
