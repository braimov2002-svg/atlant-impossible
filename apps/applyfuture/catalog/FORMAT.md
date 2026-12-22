# University catalog: one JSON file per university

`catalog/<country code in lower case>/<slug>.json`, checked by
`node scripts/check-catalog.mjs` (run it from `apps/applyfuture`). The exact shape is
`University` in `src/shared/catalog.ts`; all allowed codes are in `src/shared/names.ts`.

## The rule above all others

**Never guess.** Students decide where to spend their money and a year of their
life from these numbers. Write a value only if a source states it. What no
source states stays `null` (or out of the list) and the app says "not known".
Leave out a wrong-looking number rather than "fixing" it.

- Prefer the university's own site and its admission guide (PDF). `official: true`
  marks such sources, and government ones. Agencies, blogs, aggregators and
  Wikipedia are `official: false`.
- `confidence: "official"` only if tuition, tests and dates of that program come
  from official sources. Otherwise `"secondary"`.
- `checked_at` is the day you checked.

## Fields people get wrong

| Field | How to fill it |
| --- | --- |
| `programs` | One entry per *route a student applies through*, not per major: e.g. `bachelor-en` (English track), `bachelor-ko` (Korean track), `master-en`, `language`. Split only when requirements, price or dates differ. Usually 2–5 entries. A major with a closing day, a score or a price of its own is a route of its own, right after the general one (`bachelor-en-nursing`): the app does not look at the major a student picks. |
| `majors` | Official English names of majors in that route, the main ones (up to about 30). |
| `fields` | Codes of the fields those majors fall into. Used by the search filter. |
| `tuition` | For an international student. `min`/`max` across majors, `per` as the university charges it (`semester`, `year`, `term` for language courses, `total`). `year` is the year the price is for. |
| `fee` | Application fee. |
| `min_grade` | Percent 0–100, **only if the university publishes a minimum**. Convert linearly from its scale (e.g. 2.5 of 4.0 → 62.5) and say the original in `notes`. Uzbek 5-point marks run from 1 to 5: 4.5 → 87.5, 4.0 → 75, 3.0 → 50. |
| `min_scale` | The scale the university itself names that minimum on: `"100"` (75% of 100), `"5"` (4.5 of 5), `"4"` (a US GPA of 3.0). A student whose marks are on the same scale is then compared to the letter; between two scales a near miss shows as "hard", not as "no". Leave it out when the page names another scale (4.33) or two of them. |
| `tests` | Any ONE of them is enough. Codes in `TESTS`. CEFR as numbers: B1=3, B2=4, C1=5. |
| `tests_required` | `true` a certificate is a must; when no score is published, leave `tests` empty and say in `tests_note` what is known. `false` one can apply without (say how in `tests_note`: own test, interview, condition before graduation): with exams listed, a degree course shows as "hard" to whoever has none. `null` the source does not say. |
| `tests_to_start` | `true` only when the source says the certificate must still be valid (or no older than two years) on the day studies begin. Leave it out otherwise: then the day of applying counts. |
| `school_years` | Only when the country or university demands a number of years above 11 (Uzbek school was 11 years), e.g. Italy 12. One year short shows as "hard": our staff ask the university first. |
| `school_rule` | Bachelor's only. `foundation` when the Uzbek school certificate is not enough by itself (a foundation year, Studienkolleg or time at a university comes first); `lyceum` when a lyceum or college diploma is enough but an ordinary certificate is not. Leave it out when no such rule is published. The app reads this field, not the notes. |
| `contest` | `true` when meeting the requirements is not enough: the source speaks of a contest, a nomination or a fixed number of places, or everybody admitted studies at the expense of the university or a state. Shows as "hard". Leave it out otherwise. |
| `funds` | Balance to show in a bank account for the admission or the visa. |
| `docs` | What the applicant hands in. `required: false` for "if you have it". `apostille` (`true`: the scan must carry it to apply; `"after"`: only admitted students bring it), `translate` (any one of the languages is enough), `original` (`true`: the paper itself goes by post with the application, so our own last day is a week earlier; `"after"`: a scan is enough to apply, the paper follows once the student is admitted), `later` (not needed to submit, asked for afterwards), `earned` (`true` for what nobody can simply fetch: a result of another exam such as SAT or GMAT, years of work; the answer to "can I get in?" then names it, so its `note` is a must). For bachelor's use `school_*`, for master's `uni_*`. |
| `intakes` | Upcoming intakes only: studies starting in 2027 (and later, if announced). `sure: true` only for dates the university has announced for that very intake. If only last year's dates are known, move them by a year and set `sure: false`. If nothing is known, leave the list empty. A day named in `notes` has to stand here too: the app reads this list, not the notes. `soft: true` when `close` is only the recommended or priority day and later applications are looked at too. |
| `method` | `portal` the university's own online form (including UWAY / Jinhak), `national` a country-wide system (uni-assist, Studielink, Universitaly, OUAC, UCAS), `email`, `post`. |
| `accept.high` | `true` only with a source that shows a high admission rate (say it in `accept.note`). Otherwise `false`. |
| `flags` | Korea: `ieqas_degree` / `ieqas_language` if the school is on the Ministry of Education's current list of certified universities (degree / language course); `visa_restricted` if it is on the current list of schools with visa restrictions. Any country: `women_only` if men cannot apply. |
| `aliases` | How a student from Uzbekistan may type the name: Uzbek Latin and Cyrillic spellings, abbreviations, the local name without "University". |
| `about` | One or two plain facts (where it is, what it is known for). No praise, no advertising. |

Texts are `{ "uz": …, "ru": …, "en": … }`: Uzbek in Latin letters with plain
apostrophes (`o'qish`), Russian, English. Uzbek is a must; write all three.
Short and plain: the reader is a school leaver.
