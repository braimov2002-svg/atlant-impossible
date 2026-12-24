// The sample was written on one day and has to look the same on every other: its rounds are as near, as open or as long
// over today as they were then. For the demo (demo.mjs) and the browser tests (test/browser).
const WRITTEN = Date.parse('2026-12-22');
const DAY = 86_400_000;
/** One day for the whole run, also when it goes on past midnight: what was moved at its start is compared with what is moved later. */
const NOW = Date.now();

/** '2027-01-15' of the sample, seen from today. */
export const moved = (day, today = NOW) => new Date(Date.parse(day) + Math.floor((today - WRITTEN) / DAY) * DAY).toISOString().slice(0, 10);
/** '2027-03', the month in which studies begin: the one its first days have moved to. */
export const movedTerm = (term, today) => moved(`${term}-02`, today).slice(0, 7);
/** A file of the sample with all its days, those in the quotes too. */
export const movedFile = (file, today) =>
  JSON.parse(
    JSON.stringify(file)
      .replace(/\b20\d\d-\d\d-\d\d\b/g, (day) => moved(day, today))
      .replace(/"term":"(20\d\d-\d\d)"/g, (_, term) => `"term":"${movedTerm(term, today)}"`)
      .replace(/"year":(20\d\d)\b/g, (_, year) => `"year":${movedTerm(`${year}-03`, today).slice(0, 4)}`),
  );
/** 'March 2027', as the pages say it. */
export const monthOf = (term) => new Date(`${term}-01`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
/** The year in which somebody has left school who wants to begin in the next round. */
export const LEFT_SCHOOL = Number(moved('2026-06-15').slice(0, 4));
