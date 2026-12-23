# Draft files: what the official pages say, before anybody has confirmed it

- `catalog/drafts/<country code in lower case>/<slug>.json` – one institution
- `catalog/drafts/<country code>/country.json` – the country: its official list of institutions, its visa rules
- `catalog/leads/` – older notes of ours about 64 universities, partly from other people's pages. They may tell you where to look.
  Nothing is copied from there without its official page, and the app never reads them.

A file becomes rows in the database (`src/server/drafts.ts`). Every row is a draft: a moderator opens its page, compares, and
confirms it, corrects it or writes "the page does not say". Students see nothing of it before that.
Check a file with `node scripts/check-catalog.mjs <file>`; the exact fields are in `src/shared/facts.ts`, all codes in
`src/shared/names.ts`, an example of the shape is `demo/demo-hangang.json`. With `--texts <folder>` (`<slug>/<source>.txt`, the
text of each page as it was read) it looks up every quote on its page, word for word. It also names each sum, score and day that
its own quote does not show: look at those again, and quote the place they come from.

## The rules above all others

1. **Never guess.** Students decide about their money and a year of their life with these numbers. Nothing from memory, nothing
   worked out, nothing "as last year". Every fact names the page it is from (`source`) and gives that page's own words (`quote`).
2. **Only official pages**: the institution's own site and guides (`official`), the list of a ministry or an accreditation body
   (`register`), a national portal for students (`portal`). Agencies, blogs, rankings of others and encyclopaedias are no source.
3. **Read the terms first.** No page whose `robots.txt` or terms of use forbid collecting. No signing in, no forms, no captcha.
   A few requests, not hundreds; take the facts in short quotes, never whole texts.
4. **What the page does not say is written down as such**: `"said": false` (see below). It is not the same as "not required".
5. The newest guide, for the coming intake, for international students. A guide of an older year is a source only for what has no
   year (then say the year in the `note`), never for dates, prices or minimum scores of the new one.

## A file

```json
{
  "slug": "example", "name": "Example University", "name_local": "예시대학교", "country": "KR", "city": "Busan",
  "kind": "private", "type": "university", "website": "https://www.example.ac.kr/", "aliases": ["ekzampl", "экзампл"],
  "submit": "portal",
  "about": { "en": "One plain sentence.", "uz": "Bitta sodda gap.", "ru": "Одно простое предложение." },
  "sources": {
    "guide": { "url": "https://www.example.ac.kr/guide-2027.pdf", "title": "2027 admission guide for international students", "kind": "official", "language": "en", "seen_at": "2026-12-22" }
  },
  "accreditations": [ { "body": "Ministry of Education (Republic of Korea)", "valid_until": "2028-02-29", "source": "register", "quote": "…" } ],
  "programs": [
    {
      "code": "bachelor-en", "level": "bachelor", "name": { "en": "Bachelor's in English", "uz": "Ingliz tilidagi bakalavr", "ru": "Бакалавриат на английском" },
      "teach": ["en"], "fields": ["business", "it"], "majors": ["Business Administration", "Computer Engineering"], "months": 48,
      "method": "portal", "apply_url": "https://apply.example.ac.kr/", "source": "guide", "quote": "English track: …",
      "intakes": [], "admission_requirements": [], "language_routes": [], "tuition_fees": [], "scholarships": [], "required_documents": []
    }
  ]
}
```

`slug` never changes once it is used. `aliases`: other ways people type the name, also in Uzbek and Russian letters.
`qs_rank` only together with `qs_url`, the page of the ranking itself; else leave both out.
`submit` says who submits an application: `portal`, the student on the institution's own site; `cabinet`, our team, only where the
institution is a partner of ours. `api`, straight into a partner's system, comes later: a file with it is refused.

**A programme** is one *way in*, not one major: `bachelor-ko` (taught in Korean), `bachelor-en`, `master`, `language`. Split where
requirements, prices or dates really differ for a group of majors, and only there. Its own `quote` says that it exists and in which
language it is taught. Codes: lower-case letters, digits, hyphens; they never change either.

## Every fact

| Field | |
| --- | --- |
| `source` | the short name of one of the file's `sources` |
| `quote` | the words of the page, copied, in its language: the shortest piece that proves the value (up to about 300 signs). Two places of one page are joined with ` … `. In a table: the head of the column or row and the cell. If the page is not in English, our translation follows in brackets for the moderator: `TOPIK 3급 이상 [English: TOPIK level 3 or higher]`; where the institution has the same guide in English, take that one |
| `term` | `"2027-03"`: holds for the studies that begin in that month only. Dates always have one; prices and requirements when the guide is of one intake |
| `citizenship` | `"UZ"`: holds for citizens of this country only. For everybody: leave it out |
| `note` | what a student has to know besides the value, in three languages, one or two plain sentences: `{ "en": …, "uz": …, "ru": … }`. Not a repetition of the value. Where the kind says nothing by itself (`other`, a visa `document`), the app takes the name of the row from it: the first sentence, up to 100 letters, or in a longer one what stands before its colon (34 to 100 letters). So begin with what it is about: "Proof that your name is written in two ways: a paper of a court …" |
| `said` | `false`: the page was read and does not say it. Then `kind` (or `type`, or `term`) stands with its `source` and without values or a `quote`. A `note` may say what the page does tell instead: "The page asks for a certificate and does not name the lowest score." |

Numbers are numbers (`4300000`, not `"4,300,000"`), days `YYYY-MM-DD`, months `YYYY-MM`. A day is the day in that country; an hour of
closing goes into the `note`.

### `intakes` – one row for each round of applications
`term` (start of studies), `opens`, `closes`, `docs_by` (papers have to be there), `result_on`, `starts_on`, `rolling: true` (taken all
the time), `soft: true` (`closes` is only recommended). Write only days the institution has published for that intake. If none are
published yet: `{ "term": "2027-09", "said": false, "source": … }` – students see that this start has no days yet, and the desk has the
page looked at again after a month. Rounds that are over are left out.

### `admission_requirements` – by `kind`; `"mandatory": false` when it is only recommended
| `kind` | besides |
| --- | --- |
| `education` | `need`: `school`, `bachelor` or `master`; `expected: true` those who finish before studies begin may apply, `false` they may not, left out: the page does not say; `rule`: `foundation` (the ordinary school certificate is not enough) or `lyceum` |
| `grade` | `on`: the lowest average on each scale the page names: `{ "100": 70, "4.5": 2.5 }`; scales `5 100 4 4.3 4.5 10 12 20`. The page says that no minimum is asked: `"on": {}`. The page is silent: no row at all |
| `ordinary` | nothing: a school finished by an exam for externs (GED and the like), at home or online does not count |
| `years` | `min`: years of schooling |
| `foreign` | not a citizen of that country; `parents: true`: neither may the parents be |
| `funds` | `amount`, `currency`: money to be shown to the *institution* (what the visa asks for goes into `country.json`) |
| `age`, `gap`, `work` | `min`/`max`; `max` years since the last studies; `years` |
| `exam` | `test`, `min`: another exam than the language (SAT …) |
| `interview`, `contest`, `women` | nothing: there is an interview / places are won in a contest / women only |
| `other` | `note` says what. The student answers it with yes or no ("Does this suit you?"), and as long as they have not, the programme stays out of groups A and B: so one condition in each row, worded so that a plain yes means it is met or does not concern them. What only informs and stops nobody is `"mandatory": false`. When the English words change, the student is asked again |

### `language_routes` – one row for every way to show the language; any one of them is enough
| `kind` | besides |
| --- | --- |
| `certificate` | `test`, `min_total`, `sections` (lowest parts: `listening reading writing speaking`), `to_start: true` (must still hold when studies begin). One row for each exam and each minimum. The exam is a must, but no lowest score is asked: the lowest value of its scale (`0` for IELTS); the app then says "any score", and the `note` names a recommended one |
| `own_exam` | `language`, `place`: `online` or `onsite` – the institution's own language test |
| `interview` | `language`, `place` – the language is judged in an interview, no certificate is needed |
| `moi` | `language` – a letter that earlier studies were in that language |
| `conditional` | `language`, `course` (code of the language programme here), `test` and `min_total` if a lower certificate is still needed – admitted first, a language course comes before the studies |
| `none` | the page says that no proof is asked for |

The page says nothing about the language: one row `{ "kind": "certificate", "said": false, "source": … }` – never `none`.
Another certificate that is accepted but has no code here goes into the `note` of the nearest row.
Finished courses of Korean have codes too: `ko_course` (at a university in Korea, levels 1–6) and `sejong` (King Sejong Institute: 1 Beginner 1,
2 Beginner 2, 3 Intermediate 1, 4 Intermediate 2). Whose courses count, how much attendance they ask for and whether online ones do goes into the
`note`. With a `note` nobody is told that they can apply before having read it; without one the course counts like an exam.
TOEFL iBT has two scales: `toefl` (0–120) and `toefl6` (1–6, since 21 January 2026); write a row for each the page names.
Different minimums for groups of majors: split the programme, or, when only a few majors differ, take the general minimum and name them in the `note`.

### `tuition_fees`
`kind`: `tuition application admission insurance dormitory other`; `amount_min`, `amount_max` (over all majors of the programme),
`currency`, `per`: `semester year term total month once` (`term`: the ten weeks of a language course), `year`: the study year the price
is of. Exactly what the page charges: no conversion, no adding up. No fee at all: `0`.

### `scholarships`
`name` in three languages, `covers`: `full` or `part` of the tuition (left out: something else), the `note` says how much and for whom.

### `required_documents`
`type` (codes in `names.ts`), `required`, `apostille`: `yes` or `after` (only once admitted), `translate`: any ONE of these languages, `original`: `yes`
(the paper goes there by post with the application) or `after`, `later: true` (asked for only after admission), `direct: true` (its
author sends it). `other` needs a `note`.

### `accreditations`
Who recognises the institution: `body`, `number`, `valid_from`, `valid_until`. Source: the register of the ministry or the accreditation
body, where the institution's own name stands in the quote. Where the register could not be opened the list stays empty: the file comes in
all the same, but without a confirmed proof the institution is never shown to students.

## `country.json`

```json
{
  "country": "KR",
  "list": { "name": "…official name of the list…", "url": "https://…", "count": 123 },
  "sources": { "visa": { "url": "https://…", "title": "…", "kind": "official", "language": "en", "seen_at": "2026-12-22" } },
  "country_visa_rules": [
    { "kind": "funds", "citizenship": "UZ", "levels": ["bachelor"], "amount": 20000000, "currency": "KRW", "note": { "en": "…", "uz": "…", "ru": "…" }, "source": "visa", "quote": "…" }
  ]
}
```

`kind`: `funds language interview document fee work other`; `levels` empty: for all. `list.count`: how many institutions the official
list has, counted there – the app says "N of them entered" with it.
